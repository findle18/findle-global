#!/usr/bin/env python3
"""Phase D (§16) — read-only geo-state inventory of c21_portal_listings.

Reports counts by geo state from the live DB via the Supabase Management
API. No writes. Reuses the phase_a_dry_run.py query pattern.

Usage: python3 geo_inventory.py
"""
import json
import os
import re
import subprocess
import sys

SB_API = os.path.expanduser(
    "~/workspace/custom-connectors/custom.supabase/bin/sb_api.py"
)


def project_ref() -> str:
    url = ""
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                            "..", ".env.local")
    if os.path.exists(env_path):
        with open(env_path) as f:
            for line in f:
                m = re.match(r"\s*NEXT_PUBLIC_SUPABASE_URL\s*=\s*(\S+)\s*$", line)
                if m:
                    url = m.group(1).strip().strip('"').strip("'")
    m = re.match(r"https://([a-z0-9]+)\.supabase\.co", url)
    if not m:
        print("cannot determine project ref from .env.local", file=sys.stderr)
        sys.exit(2)
    return m.group(1)


def run_query(ref: str, query: str):
    out = subprocess.run(
        [sys.executable, SB_API, "POST", f"/v1/projects/{ref}/database/query",
         json.dumps({"query": query})],
        capture_output=True, text=True, timeout=120,
    )
    try:
        data = json.loads(out.stdout)
    except json.JSONDecodeError:
        print(f"sb_api returned non-JSON: {out.stdout[:500]} {out.stderr[:500]}",
              file=sys.stderr)
        sys.exit(1)
    if isinstance(data, dict) and "http_error" in data:
        print(f"query failed: {data}", file=sys.stderr)
        sys.exit(1)
    return data


def main():
    ref = project_ref()
    print("== Phase D geo inventory — c21_portal_listings ==")
    print(f"project ref: {ref}")

    def q(label, sql):
        print(f"{label}:", run_query(ref, sql))

    q("total rows",
      "select count(*) as n from public.c21_portal_listings")
    q("by geo_status",
      "select coalesce(geo_status, '(null)') as s, count(*) as n "
      "from public.c21_portal_listings group by s order by n desc")
    q("by geo_status x has-coords",
      "select coalesce(geo_status, '(null)') as s, "
      "(latitude is not null and longitude is not null) as has_coords, "
      "count(*) as n from public.c21_portal_listings "
      "group by s, has_coords order by s, has_coords")
    q("by geo_status x has-address_text",
      "select coalesce(geo_status, '(null)') as s, "
      "(address_text is not null and btrim(address_text) <> '') as has_addr, "
      "count(*) as n from public.c21_portal_listings "
      "group by s, has_addr order by s, has_addr")
    q("address-only (address on file, no coords) — geocode candidates",
      "select count(*) as n from public.c21_portal_listings "
      "where address_text is not null and btrim(address_text) <> '' "
      "and (latitude is null or longitude is null)")
    q("no address on file at all",
      "select count(*) as n from public.c21_portal_listings "
      "where address_text is null or btrim(address_text) = ''")
    q("coords outside Ontario bbox (41.6..56.9, -95.2..-74.3) — defects",
      "select count(*) as n from public.c21_portal_listings "
      "where latitude is not null and longitude is not null "
      "and (latitude < 41.6 or latitude > 56.9 "
      "or longitude < -95.2 or longitude > -74.3)")
    q("verified but no coords — inconsistent state",
      "select count(*) as n from public.c21_portal_listings "
      "where geo_status = 'verified' "
      "and (latitude is null or longitude is null)")
    q("coords present but geo_status not verified — inconsistent state",
      "select count(*) as n from public.c21_portal_listings "
      "where latitude is not null and longitude is not null "
      "and coalesce(geo_status, '') <> 'verified'")
    q("by geocode_source",
      "select coalesce(geocode_source, '(null)') as s, count(*) as n "
      "from public.c21_portal_listings group by s order by n desc")
    q("verified rows missing geocode_verified_at",
      "select count(*) as n from public.c21_portal_listings "
      "where geo_status = 'verified' and geocode_verified_at is null")
    q("columns on c21_portal_listings (geo-relevant)",
      "select column_name, data_type from information_schema.columns "
      "where table_schema='public' and table_name='c21_portal_listings' "
      "and column_name in ('latitude','longitude','geo_status',"
      "'address_text','geocode_source','geocode_verified_at','city',"
      "'selling_status','slug','title') order by column_name")
    q("sample: address-only rows (first 10)",
      "select title, city, address_text from public.c21_portal_listings "
      "where address_text is not null and btrim(address_text) <> '' "
      "and (latitude is null or longitude is null) "
      "order by title limit 10")
    q("sample: verified rows (first 5)",
      "select title, city, latitude, longitude, geocode_source, "
      "geocode_verified_at from public.c21_portal_listings "
      "where geo_status = 'verified' order by title limit 5")


if __name__ == "__main__":
    main()
