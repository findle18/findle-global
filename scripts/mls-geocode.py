#!/usr/bin/env python3
"""Free MLS geocoder (Sam go Dec 16 2026, deploy 1+2+3; pins free only).

Replaces the old custom.proptx-idx/bin/mls_geocode.py flaws: unit-stripped
building addresses (one geocode serves every unit), house-number + street
+ FSA validation before a pin is labelled exact, misses expire after 30
days (mls_geo_building_cache), and Nominatim recurring pacing is 15s
(4 req/min policy) instead of 1.1s. 429/403 is a hard stop (exit 3).
No paid provider is used here; Google geocoding needs Sam's separate
consent + server key (see docs/map-pins-exact-plan.md).

Each run: (1) free postal-centroid fill from existing exact rows
(geo_source='postal', never exact), (2) apply unexpired building-cache
hits, (3) geocode up to --limit new buildings (default 100 = ~25 min at
15s pacing) freshest first, cache hit/miss, apply hits to every unit.
Writes via Supabase Management API SQL (sbq pattern, vault surrogate).
Usage: mls_geocode.py [--limit 100] [--dry-run]
"""
import argparse, json, re, sys, time, urllib.parse, urllib.request
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

UA = "FindleGlobal/1.0 (contact connect@findle.global)"
PACE_S = 15  # Nominatim recurring policy: max 4 req/min


class NR(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        raise RuntimeError("redirect refused")


def sql(q):
    for attempt in range(3):
        try:
            body = json.dumps({"query": q}).encode()
            req = urllib.request.Request(
                "https://api.supabase.com/v1/projects/dtmgulknjiogxnrcutgl/database/query",
                data=body, method="POST", headers={"Content-Type": "application/json"})
            add_surrogate_to_request(req, "custom.supabase", allowed_hosts=["api.supabase.com"])
            with urllib.request.build_opener(NR()).open(req, timeout=120) as r:
                return read_json_response(r)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))


STREET_SUFFIX = (r"(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Court|Ct|"
                 r"Crescent|Cres|Lane|Ln|Way|Trail|Parkway|Pkwy|Place|Pl|Circle|Cir|"
                 r"Square|Sq|Gardens|Gate|Heights|Hill|Point|Common|Esplanade|"
                 r"Golfway|Walk|Row|Terrace|Terr)")


def normalize(address, unit=None, city=None, postal=None):
    raw = (address or "").strip()
    if not raw:
        return None
    street = raw.split(",")[0].strip()
    if not re.match(r"^\d{1,6}[A-Za-z]?\s+\S", street):
        return None
    street = re.sub(r"\s+#\s*[\w-]+$", "", street)
    street = re.sub(r"\s+(?:unit|suite|ste|apt|apartment|ph|penthouse)\.?\s+[\w-]+$",
                    "", street, flags=re.I).strip()
    u = (unit or "").strip()
    if u and street.lower().endswith(" " + u.lower()):
        street = street[: -len(u)].strip()
    street = re.sub(rf"(\b{STREET_SUFFIX}\.?)\s+(?:[A-Za-z]?\d[\w-]*)$", r"\1",
                    street, flags=re.I).strip()
    c = (city or (raw.split(",")[1] if "," in raw else "")).strip()
    pc = (postal or "").strip().upper()
    if not pc:
        m = re.search(r"[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d", raw)
        pc = m.group(0).upper() if m else ""
    tail = " ".join(x for x in ["ON", pc] if x)
    return ", ".join(x for x in [street, c, tail] if x)


def building_key(normalized):
    return re.sub(r"[^A-Z0-9]", "", normalized.upper()) if normalized else None


def validate(normalized, hit):
    lat, lng = hit.get("lat"), hit.get("lng")
    if lat is None or lng is None or not (41.6 < lat < 56.9 and -95.2 < lng < -74.3):
        return "outside Ontario"
    m = re.match(r"^(\d{1,6}[A-Za-z]?)\b", normalized)
    house = m.group(1) if m else None
    street_token = re.split(r"[\s,]+", re.sub(r"^\d{1,6}[A-Za-z]?\s+", "", normalized))[0].lower()
    display = (hit.get("displayName") or "").lower()
    if hit.get("houseNumber") and house and str(hit["houseNumber"]).lower() != house.lower():
        return "house number mismatch"
    if not hit.get("houseNumber") and house and not re.search(rf"\b{re.escape(house)}\b", hit.get("displayName") or "", re.I):
        return "no house number in result"
    if street_token and display and street_token not in display:
        return "street mismatch"
    want = re.search(r"\b([A-Za-z]\d[A-Za-z])\s?\d[A-Za-z]\d\b", normalized)
    got = (hit.get("postcode") or "").replace(" ", "")[:3].upper()
    if want and got and want.group(1).upper() != got:
        return "postal FSA mismatch"
    return None


def geocode_nominatim(normalized):
    q = urllib.parse.urlencode({"q": normalized + ", Canada", "format": "jsonv2",
                                "addressdetails": "1", "limit": "3", "countrycodes": "ca"})
    req = urllib.request.Request(f"https://nominatim.openstreetmap.org/search?{q}",
                                 headers={"User-Agent": UA})
    try:
        with urllib.request.build_opener(NR()).open(req, timeout=30) as resp:
            hits = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        if e.code in (429, 403):
            print(json.dumps({"ok": False, "rate_limited": True,
                              "error": f"Nominatim {e.code} hard stop"}))
            sys.exit(3)
        return {"ok": False, "reason": f"http {e.code}", "transient": e.code >= 500}
    except Exception as e:
        return {"ok": False, "reason": type(e).__name__, "transient": True}
    for h in hits:
        addr = h.get("address") or {}
        hit = {"lat": float(h["lat"]), "lng": float(h["lon"]),
               "houseNumber": addr.get("house_number"),
               "displayName": h.get("display_name"), "postcode": addr.get("postcode"),
               "placeId": f"{h.get('osm_type')}:{h.get('osm_id')}"}
        if not validate(normalized, hit):
            return {"ok": True, **hit}
    return {"ok": False, "reason": "no validated hit" if hits else "no results"}


def esc(s):
    return str(s).replace("'", "''")


def apply_hit(keys, lat, lng):
    key_list = ",".join("'" + esc(k) + "'" for k in keys)
    sql(f"""update mls_listings set latitude={lat}, longitude={lng},
            geo_source='address', geo_provider='nominatim', geo_cached_at=now()
            where listing_key in ({key_list})
              and (latitude is null or geo_source is null or geo_source in ('postal','city'))""")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=100)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    if not a.dry_run:
        # Free mid-tier: full-postal-code centroid from existing exact rows.
        sql("""update mls_listings l set latitude=c.lat, longitude=c.lng,
                 geo_source='postal', geo_provider='postal-centroid', geo_cached_at=now()
               from (select postal_code, avg(latitude) lat, avg(longitude) lng
                     from mls_listings
                     where geo_source='address' and latitude is not null
                       and postal_code is not null and length(trim(postal_code)) >= 6
                     group by postal_code) c
               where l.postal_code = c.postal_code and l.latitude is null
                 and l.status='Active'""")

    # R2: no 48h synced_at filter (unchanged rows never re-sync, so older
    # actives were permanently starved); paginate by listing_key cursor
    # over ALL candidates: un-geocoded + postal-tier rows upgradable to
    # exact address pins.
    rows, last_key = [], ""
    while True:
        page = sql(f"""select listing_key, address, unit_number, city, postal_code
                  from mls_listings
                  where (latitude is null or geo_source is null or geo_source in ('postal','city'))
                    and address is not null and status='Active'
                    and listing_key > '{esc(last_key)}'
                  order by listing_key limit 1000""")
        if not page:
            break
        rows.extend(page)
        last_key = page[-1]["listing_key"]
        if len(page) < 1000:
            break
    buildings = {}
    for r in rows:
        n = normalize(r["address"], r.get("unit_number"), r.get("city"), r.get("postal_code"))
        k = building_key(n)
        if not k:
            continue
        buildings.setdefault(k, {"normalized": n, "keys": []})["keys"].append(r["listing_key"])

    cache = {r["building_key"]: r for r in sql(
        """select building_key, latitude, longitude, miss_reason
           from mls_geo_building_cache
           where expires_at is null or expires_at > now()""")}
    applied_cache = done = miss = 0
    todo = []
    for k, b in buildings.items():
        c = cache.get(k)
        if c and c.get("latitude") is not None:
            if not a.dry_run:
                apply_hit(b["keys"], c["latitude"], c["longitude"])
            applied_cache += len(b["keys"])
        elif c:
            continue  # unexpired miss
        else:
            todo.append((k, b))

    GTA = {"brampton","mississauga","toronto","caledon","oakville","milton",
           "vaughan","markham","richmond hill","pickering","whitby","ajax",
           "burlington","hamilton","georgetown","halton hills","bolton"}
    def prio(item):
        k, b = item
        city = b["normalized"].split(",")[1].strip().lower() if "," in b["normalized"] else ""
        return (0 if city in GTA else 1, -len(b["keys"]))
    todo.sort(key=prio)
    for k, b in todo[: a.limit]:
        if a.dry_run:
            print(f"would geocode: {b['normalized']} ({len(b['keys'])} rows)")
            continue
        r = geocode_nominatim(b["normalized"])
        if r["ok"]:
            sql(f"""insert into mls_geo_building_cache
                    (building_key, normalized_address, latitude, longitude, provider, place_id, cached_at, expires_at)
                    values ('{esc(k)}','{esc(b['normalized'])}',{r['lat']},{r['lng']},
                            'nominatim','{esc(r.get('placeId') or '')}',now(),null)
                    on conflict (building_key) do update set latitude=excluded.latitude,
                      longitude=excluded.longitude, provider='nominatim',
                      place_id=excluded.place_id, miss_reason=null, cached_at=now(), expires_at=null""")
            apply_hit(b["keys"], r["lat"], r["lng"])
            done += 1
        elif r.get("transient"):
            miss += 1  # transient failure: retry next run, never a 30-day miss
        else:
            sql(f"""insert into mls_geo_building_cache
                    (building_key, normalized_address, miss_reason, cached_at, expires_at)
                    values ('{esc(k)}','{esc(b['normalized'])}','{esc(r['reason'])}',
                            now(), now() + interval '30 days')
                    on conflict (building_key) do update set miss_reason=excluded.miss_reason,
                      cached_at=now(), expires_at=now() + interval '30 days'""")
            miss += 1
        time.sleep(PACE_S)

    try:
        cov = sql("""select geo_source, count(*) n from mls_listings
                     where status='Active' group by 1 order by 2 desc""")
    except Exception as e:
        cov = [{"coverage_query_failed": type(e).__name__}]
    print(json.dumps({"ok": True, "dry_run": a.dry_run, "pending_buildings": len(buildings),
                      "todo_buildings": len(todo), "cache_applied_rows": applied_cache,
                      "geocoded": done, "miss": miss, "coverage": cov}))


if __name__ == "__main__":
    main()
