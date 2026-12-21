import json, os, re, subprocess, sys
sys.path.insert(0, "/home/hatch/workspace/findle-site/audit-2026-11-10")
from geo_inventory import project_ref, run_query
ref = project_ref()
def q(label, sql):
    print(f"{label}:", run_query(ref, sql))
q("nominatim-source rows by geo_status",
  "select coalesce(geo_status,'(null)') as s, title, city, latitude, longitude, address_text, geocode_verified_at from public.c21_portal_listings where geocode_source='nominatim' and coalesce(geo_status,'')<>'verified'")
q("failed rows detail",
  "select title, city, address_text, geocode_source, geocode_verified_at from public.c21_portal_listings where geo_status='failed'")
q("missing by city top 10",
  "select city, count(*) as n from public.c21_portal_listings where geo_status='missing' group by city order by n desc limit 10")
q("unverified rows detail (30)",
  "select title, city, address_text from public.c21_portal_listings where geo_status='unverified' order by title")
q("verified by city",
  "select city, count(*) as n from public.c21_portal_listings where geo_status='verified' group by city order by n desc")
q("selling_status of verified",
  "select selling_status, count(*) as n from public.c21_portal_listings where geo_status='verified' group by selling_status")
