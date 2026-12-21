#!/usr/bin/env python3
"""Findle MLS sync: PropTx IDX (active) -> mls_listings, VOW (sold) -> mls_sold_listings.

LIVE copy (Sam go Dec 16 2026, deploy 1+2+3 merged): installed at
~/workspace/custom-connectors/custom.proptx-idx/bin/mls_sync.py; full run
every 6h (31 cities), --delta every 15 min, open houses on the full run.

Tokens live in Secure Vault (custom.proptx-idx / custom.proptx-vow); this script
only ever handles hsurr: surrogates via dynamic_credentials. Never log tokens.
Writes via Supabase Management API SQL (sbq pattern), upsert in batches.
Bounded per-city quotas, freshest first. Stale cleanup only after a full
successful run for that table, scoped to synced cities.
Delta mode (--delta): only rows whose ModificationTimestamp moved since the
stored watermark (5-min overlap, idempotent upsert, no deletes — removals
reconcile on the 6h full run). Sale/rental only; VOW sold stays full-only.
A 429 from PropTx is a HARD STOP (exit 3, no retry) in both modes.
Usage: mls_sync.py [--only idx|vow|rental] [--dry-run] [--scale 0.1]
       mls_sync.py --delta [--since-minutes 25] [--dry-run]
Cron-ready: exit 0 on success, prints one JSON summary line. Schedule separately.
"""
import argparse, fcntl, json, os, subprocess, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

SBQ = "/home/hatch/workspace/findle-qa/rls-check-2026-11-17/sbq.py"
UA = "Findle/1.0 (+https://www.findle.global)"
FIELDS = ("ListingKey,ListingId,ListPrice,OriginalListPrice,ClosePrice,CloseDate,City,"
          "BedroomsTotal,BathroomsTotalInteger,PropertyType,PropertySubType,StandardStatus,"
          "MlsStatus,UnparsedAddress,ListOfficeName,ListAgentFullName,ModificationTimestamp,"
          "PublicRemarks,PostalCode,StateOrProvince,InternetEntireListingDisplayYN,"
          "InternetAddressDisplayYN,YearBuilt,ParkingTotal,BuildingAreaTotal,"
          "LotSizeDimensions,LotSizeArea,Basement,TaxAnnualAmount,AssociationFee,DaysOnMarket,Latitude,Longitude,TransactionType,"
          "CityRegion,CrossStreet,LivingAreaRange,LotWidth,LotDepth,RoomsAboveGrade,RoomsBelowGrade,KitchensTotal,"
          "BedroomsAboveGrade,BedroomsBelowGrade,ArchitecturalStyle,ConstructionMaterials,HeatType,HeatSource,Cooling,"
          "GarageType,CoveredSpaces,ParkingFeatures,TaxYear,AssociationFeeIncludes,AssociationAmenities,BuildingName,"
          "Exposure,BalconyType,PossessionType,PossessionDetails,OccupantType,Furnished,PoolFeatures,FireplaceFeatures,"
          "LaundryFeatures,InteriorFeatures,ApproximateAge,OriginalEntryTimestamp,VirtualTourURLUnbranded,CoListOfficeName,"
          "UnitNumber,DenFamilyroomYN,EnsuiteLaundryYN")
# city -> quota (freshest first). Toronto districts come via contains().
# Raised Dec 16 2026 from PropTx $count evidence (see lib/mls-coverage.ts,
# which mirrors these tables; tests/mls-coverage.test.ts asserts the match):
# 31-city feed 22,079 sale / 16,522 rental; only Toronto binds at these
# quotas (sale 5,000/7,544, rental 4,000/8,013), expected ~19,535 sale +
# ~12,509 rentals vs 9,167 + 5,230 at the old 16-city quotas.
IDX_CITIES = {"Toronto": 5000, "Mississauga": 2200, "Brampton": 1600, "Vaughan": 1300,
              "Markham": 1000, "Oakville": 950, "Richmond Hill": 950, "Hamilton": 2000,
              "Burlington": 700, "Oshawa": 700, "Caledon": 450, "Milton": 450,
              "Whitby": 450, "Pickering": 450, "Ajax": 300, "Halton Hills": 250,
              "Georgina": 500, "Clarington": 500, "Innisfil": 450, "Guelph": 550,
              "Kitchener": 600, "Whitchurch-Stouffville": 350, "Cambridge": 350,
              "Waterloo": 300, "Aurora": 300, "Newmarket": 300, "King": 250,
              "East Gwillimbury": 250, "Bradford West Gwillimbury": 200,
              "Scugog": 150, "Uxbridge": 150}
RENTAL_CITIES = {"Toronto": 4000, "Mississauga": 1600, "Brampton": 1300, "Vaughan": 900,
              "Markham": 750, "Oakville": 600, "Richmond Hill": 600, "Hamilton": 950,
              "Oshawa": 550, "Milton": 350, "Pickering": 250, "Whitby": 250,
              "Ajax": 200, "Burlington": 200, "Caledon": 150, "Halton Hills": 100,
              "Kitchener": 500, "Newmarket": 250, "Guelph": 200, "Innisfil": 200,
              "Waterloo": 200, "Clarington": 200, "Georgina": 150, "Cambridge": 150,
              "Aurora": 150, "East Gwillimbury": 100, "Whitchurch-Stouffville": 100,
              "Bradford West Gwillimbury": 100, "King": 50, "Uxbridge": 50, "Scugog": 50}
VOW_CITIES = {"Toronto": 500, "Mississauga": 300, "Brampton": 300, "Vaughan": 150,
              "Markham": 150, "Oakville": 120, "Richmond Hill": 120, "Caledon": 80,
              "Milton": 80, "Burlington": 80, "Whitby": 60, "Pickering": 60}
DELTA_CAP = 2000          # safety bound per kind per delta run
DELTA_OVERLAP_MIN = 5     # re-check window; upserts are idempotent

class RateLimitStop(Exception):
    """PropTx 429: hard stop, never retry in this run."""

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        raise RuntimeError("redirect refused")

class SafeAmpereRedirect(urllib.request.HTTPRedirectHandler):
    """Follow PropTx redirects only within https://query.ampre.ca.

    The Authorization header carries only a vault surrogate, and it is
    forwarded solely after the target passes this allowlist check. Redirect
    targets are never logged (they may carry query strings).
    """
    max_redirections = 5

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        absolute = urllib.parse.urljoin(req.full_url, newurl)
        parsed = urllib.parse.urlparse(absolute)
        if (parsed.scheme != "https"
                or (parsed.hostname or "").lower() != "query.ampre.ca"
                or parsed.username or parsed.password
                or parsed.port not in (None, 443)):
            # Log scheme/host/port only — never path, query, or credentials.
            raise RuntimeError(
                f"redirect refused: status {code} to "
                f"{parsed.scheme}://{parsed.hostname or '<none>'}:{parsed.port}")
        return super().redirect_request(req, fp, code, msg, headers, absolute)

def fetch(conn, filt, order, quota):
    rows, skip = [], 0
    while len(rows) < quota:
        top = min(100, quota - len(rows))
        params = {"$top": str(top), "$skip": str(skip), "$filter": filt,
                  "$select": FIELDS, "$orderby": order,
                  "$expand": "Media($select=MediaURL,Order;$filter=Order le 20;$orderby=Order)"}
        q = urllib.parse.urlencode(params, quote_via=urllib.parse.quote)  # %20, '+' breaks AMPRE filters
        req = urllib.request.Request(f"https://query.ampre.ca/odata/Property?{q}",
                                     headers={"Accept": "application/json", "User-Agent": UA})
        add_surrogate_to_request(req, conn, allowed_hosts=["query.ampre.ca"])
        for attempt in range(6):
            try:
                with urllib.request.build_opener(SafeAmpereRedirect()).open(req, timeout=90) as r:
                    data = read_json_response(r)
                break
            except Exception as e:
                if getattr(e, "code", None) == 429:
                    raise RateLimitStop("PropTx 429 rate limit — hard stop, no retry")
                if attempt == 5:
                    raise
                # PropTx intermittently 301-redirects off-host (rate limit /
                # edge); back off hard instead of failing the whole sync.
                # Error text carries status + host only, never the token.
                transient = ("redirect refused" in str(e)
                             or getattr(e, "code", None) in (500, 502, 503, 504))
                wait = (5, 15, 30, 60, 90)[attempt] if transient else 2 * (attempt + 1)
                print(f"fetch retry {attempt + 1}/5 in {wait}s: {type(e).__name__} {str(e)[:160]}", flush=True)
                time.sleep(wait)
        batch = data.get("value", [])
        if not batch:
            break
        rows.extend(batch)
        skip += len(batch)
        if len(batch) < top:
            break
        time.sleep(0.3)  # polite pacing
    return rows[:quota]

def norm_city(raw):
    if not raw:
        return raw
    return "Toronto" if raw.startswith("Toronto") else raw.strip()

def to_row(x, run, sold, kind='sale'):
    media = sorted(x.get("Media") or [], key=lambda m: m.get("Order") or 999)
    urls = [m["MediaURL"] for m in media if m.get("MediaURL")][:8]
    addr = x.get("UnparsedAddress") if x.get("InternetAddressDisplayYN") is not False else None
    row = {
        "listing_key": x["ListingKey"], "listing_id": x.get("ListingId"),
        "list_price": x.get("ListPrice"), "city": norm_city(x.get("City")),
        "city_raw": x.get("City"), "address": addr, "postal_code": x.get("PostalCode"),
        "province": x.get("StateOrProvince"), "beds": x.get("BedroomsTotal"),
        "baths": x.get("BathroomsTotalInteger"), "property_type": x.get("PropertyType"),
        "property_sub_type": (x.get("PropertySubType") or "").strip() or None,
        "status": x.get("StandardStatus"), "mls_status": x.get("MlsStatus"),
        "list_office_name": x.get("ListOfficeName"), "list_agent_name": x.get("ListAgentFullName"),
        "public_remarks": (x.get("PublicRemarks") or "")[:2500] or None,
        "year_built": x.get("YearBuilt"), "parking_total": x.get("ParkingTotal"),
        "building_area_total": x.get("BuildingAreaTotal") or None,
        "lot_size_dimensions": x.get("LotSizeDimensions"), "lot_width": x.get("LotSizeArea"), "basement": ", ".join(x.get("Basement") or []) or None, "tax_annual": x.get("TaxAnnualAmount") or None, "condo_fee": x.get("AssociationFee"),
        "days_on_market": x.get("DaysOnMarket"),
        "latitude": x.get("Latitude"), "longitude": x.get("Longitude"),
        "media": urls, "photo_url": urls[0] if urls else None,
        "modification_ts": x.get("ModificationTimestamp"), "sync_run": run,
        "listing_kind": kind, "transaction_type": x.get("TransactionType"),
        "city_region": x.get("CityRegion"), "cross_street": x.get("CrossStreet"),
        "living_area_range": x.get("LivingAreaRange"), "lot_width_ft": x.get("LotWidth"),
        "lot_depth_ft": x.get("LotDepth"), "rooms_above": x.get("RoomsAboveGrade"),
        "rooms_below": x.get("RoomsBelowGrade"), "kitchens_total": x.get("KitchensTotal"),
        "beds_above": x.get("BedroomsAboveGrade"), "beds_below": x.get("BedroomsBelowGrade"),
        "style": ", ".join(x.get("ArchitecturalStyle") or []) or None,
        "construction": ", ".join(x.get("ConstructionMaterials") or []) or None,
        "heating": " ".join([t for t in [x.get("HeatSource"), x.get("HeatType")] if t]) or None,
        "cooling": ", ".join(x.get("Cooling") or []) or None,
        "garage_type": x.get("GarageType"), "covered_spaces": x.get("CoveredSpaces"),
        "parking_features": ", ".join(x.get("ParkingFeatures") or []) or None,
        "tax_year": x.get("TaxYear"),
        "condo_fee_includes": ", ".join(x.get("AssociationFeeIncludes") or []) or None,
        "amenities": ", ".join(x.get("AssociationAmenities") or []) or None,
        "building_name": x.get("BuildingName"), "exposure": x.get("Exposure"),
        "balcony": x.get("BalconyType"),
        "possession": x.get("PossessionDetails") or x.get("PossessionType"),
        "occupant": x.get("OccupantType"), "furnished": x.get("Furnished"),
        "pool": ", ".join(x.get("PoolFeatures") or []) or None,
        "fireplace": ", ".join(x.get("FireplaceFeatures") or []) or None,
        "laundry": ", ".join(x.get("LaundryFeatures") or []) or None,
        "interior_features": ", ".join(x.get("InteriorFeatures") or []) or None,
        "approx_age": x.get("ApproximateAge"), "original_entry_ts": x.get("OriginalEntryTimestamp"),
        "virtual_tour_url": x.get("VirtualTourURLUnbranded"),
        "co_list_office": x.get("CoListOfficeName"), "unit_number": x.get("UnitNumber"),
        "den": x.get("DenFamilyroomYN"), "ensuite_laundry": x.get("EnsuiteLaundryYN"),
    }
    if sold:
        row.pop("listing_kind"); row.pop("transaction_type")
        for _k in list(row):
            if _k not in ("listing_key","listing_id","list_price","city","city_raw","address","postal_code","province","beds","baths","property_type","property_sub_type","status","mls_status","list_office_name","list_agent_name","public_remarks","year_built","parking_total","building_area_total","lot_size_dimensions","lot_width","basement","tax_annual","condo_fee","days_on_market","latitude","longitude","media","photo_url","modification_ts","sync_run"): row.pop(_k)
        row["close_price"] = x.get("ClosePrice")
        row["close_date"] = x.get("CloseDate")
    else:
        row["original_list_price"] = x.get("OriginalListPrice")
    return row

def sql(query):
    # In-process Management API call (payload in body, not argv -> big batches OK).
    # Transient Supabase gateway/timeout errors (502/503/504/544, socket
    # timeout) retry with backoff: every statement here is idempotent
    # (upsert / scoped delete / state write), and a single 502 on
    # Dec 16 2026 killed a full 31-city run partway. Non-transient
    # errors still fail fast.
    body = json.dumps({"query": query}).encode()
    last = None
    for attempt in range(4):
        if attempt:
            wait = (5, 20, 45)[attempt - 1]
            print(f"sql retry {attempt}/3 after {wait}s ({last})", flush=True)
            time.sleep(wait)
        req = urllib.request.Request(
            "https://api.supabase.com/v1/projects/dtmgulknjiogxnrcutgl/database/query",
            data=body, method="POST", headers={"Content-Type": "application/json"})
        add_surrogate_to_request(req, "custom.supabase", allowed_hosts=["api.supabase.com"])
        try:
            with urllib.request.build_opener(NoRedirect()).open(req, timeout=120) as r:
                return json.dumps(read_json_response(r))
        except urllib.error.HTTPError as e:
            detail = e.read().decode()[:300]
            if e.code not in (502, 503, 504, 544):
                raise RuntimeError(f"supabase query failed {e.code}: {detail}")
            last = f"HTTP {e.code}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = type(e).__name__
    raise RuntimeError(f"supabase query failed after retries: {last}")

# Columns the feed does not own: latitude/longitude are geocoded locally
# (feed returns none) and list_agent_name is enriched from the DLA feed
# (IDX/VOW suppress it). A null from the feed must never wipe them, and
# they must not count as a "change" on their own.
PRESERVE_COLS = ("latitude", "longitude", "list_agent_name")

def _changed_where(table, cols, key_col):
    """WHERE clause for ON CONFLICT DO UPDATE: true only when a content
    column actually differs (null-safe row comparison). sync_run and
    synced_at are excluded — they change every run by construction and
    were the reason every full sync rewrote all ~32k rows (Dec 16 2026
    Supabase Disk IO saturation). Unchanged rows are not updated at all:
    no new tuple version, no index churn, no autovacuum debt. Freshness
    for unchanged rows is carried by mls_sync_state.last_full_at on the
    site (lib/mls-freshness.ts), not by touching every row."""
    cmp_cols = [c for c in cols if c not in (key_col, "sync_run")]
    lhs = ", ".join(f"{table}.{c}" for c in cmp_cols)
    rhs = ", ".join(
        f"coalesce(excluded.{c}, {table}.{c})" if c in PRESERVE_COLS
        else f"excluded.{c}" for c in cmp_cols)
    return f"({lhs}) is distinct from ({rhs})"

def upsert(table, rows):
    if not rows:
        return
    cols = list(rows[0].keys())
    for i in range(0, len(rows), 100):
        chunk = rows[i:i + 100]
        payload = json.dumps(chunk).replace("'", "''")
        coldefs = ", ".join(f"{c} {'jsonb' if c == 'media' else 'text'}" for c in cols)
        # cast text -> column types via target table column list + explicit casts
        casts = {"list_price": "numeric", "original_list_price": "numeric", "close_price": "numeric",
                 "beds": "int", "baths": "int", "year_built": "int", "days_on_market": "int",
                 "parking_total": "numeric", "lot_width": "numeric", "tax_annual": "numeric", "condo_fee": "numeric", "building_area_total": "numeric",
                 "latitude": "double precision", "longitude": "double precision",
                 "close_date": "date", "modification_ts": "timestamptz", "original_entry_ts": "timestamptz",
                 "lot_width_ft": "numeric", "lot_depth_ft": "numeric", "covered_spaces": "numeric",
                 "rooms_above": "int", "rooms_below": "int", "kitchens_total": "int", "beds_above": "int",
                 "beds_below": "int", "tax_year": "int", "den": "boolean", "ensuite_laundry": "boolean"}
        select_cols = ", ".join(
            f"nullif({c},'')::{casts[c]}" if c in casts else c for c in cols)
        # R2: address/postal change invalidates geocoded coords — a pin for
        # the OLD address must never label the new one exact. Feed coords
        # (usually null) win on change; geo_* provenance cleared (listings
        # table only; sold table has no geo columns).
        addr_changed = (f"(excluded.address is distinct from {table}.address "
                        f"or excluded.postal_code is distinct from {table}.postal_code)")
        def _upd(c):
            if c in ("latitude", "longitude"):
                return (f"{c}=case when {addr_changed} then excluded.{c} "
                        f"else coalesce(excluded.{c}, {table}.{c}) end")
            if c in PRESERVE_COLS:
                return f"{c}=coalesce(excluded.{c}, {table}.{c})"
            return f"{c}=excluded.{c}"
        updates = ", ".join(_upd(c) for c in cols if c != "listing_key")
        if table == "mls_listings":
            updates += (f", geo_source=case when {addr_changed} then null else {table}.geo_source end"
                        f", geo_provider=case when {addr_changed} then null else {table}.geo_provider end"
                        f", geo_cached_at=case when {addr_changed} then null else {table}.geo_cached_at end")
        q = (f"insert into {table} ({', '.join(cols)}, synced_at) "
             f"select {select_cols}, now() from jsonb_to_recordset('{payload}'::jsonb) as t({coldefs}) "
             f"on conflict (listing_key) do update set {updates}, synced_at=now() "
             f"where {_changed_where(table, cols, 'listing_key')};")
        sql(q)

def run_table(kind, cities, scale, dry):
    sold = kind == "vow"
    rental = kind == "rental"
    conn = "custom.proptx-vow" if sold else "custom.proptx-idx"
    table = "mls_sold_listings" if sold else "mls_listings"
    run = f"{kind}-{int(time.time())}"
    today = date.today().isoformat()
    since = (date.today() - timedelta(days=180)).isoformat()
    total, with_photo, per_city, seen = 0, 0, {}, {}
    for city, quota in cities.items():
        quota = max(1, int(quota * scale))
        city_f = f"contains(City,'{city}')" if city == "Toronto" else f"City eq '{city}'"
        if rental:
            filt = (f"StandardStatus eq 'Active' and {city_f} and InternetEntireListingDisplayYN eq true "
                    f"and contains(PropertyType,'Residential') and TransactionType eq 'For Lease' "
                    f"and ListPrice ge 500 and ListPrice le 20000")
            order = "ModificationTimestamp desc"
        elif sold:
            filt = (f"StandardStatus eq 'Closed' and {city_f} and InternetEntireListingDisplayYN eq true "
                    f"and contains(PropertyType,'Residential') and ClosePrice ge 50000 "
                    f"and CloseDate le {today} and CloseDate ge {since}")
            order = "CloseDate desc"
        else:
            filt = (f"StandardStatus eq 'Active' and {city_f} and InternetEntireListingDisplayYN eq true "
                    f"and contains(PropertyType,'Residential') and ListPrice ge 50000 "
                    f"and TransactionType ne 'For Lease'")
            order = "ModificationTimestamp desc"
        raw = fetch(conn, filt, order, quota)
        rows = [to_row(x, run, sold, 'rental' if rental else 'sale') for x in raw if x.get("ListingKey")]
        # dedupe within city (Toronto districts unique keys anyway)
        rows = list({r["listing_key"]: r for r in rows}.values())
        if not dry:
            upsert(table, rows)
        per_city[city] = len(rows)
        seen[city] = [r["listing_key"] for r in rows]
        total += len(rows)
        with_photo += sum(1 for r in rows if r["photo_url"])
        print(f"{kind} {city}: {len(rows)}", flush=True)
    if not dry and total:
        # Stale cleanup by seen-set, per city: unchanged rows no longer get
        # a fresh sync_run (changed-rows-only upsert), so sync_run cannot
        # mark what this run saw. A row in a synced city/kind whose key
        # the feed did not return this run has left the feed (sold /
        # expired / terminated / display-off) and is deleted — same scope
        # and same total>0 guard as the old sync_run delete. Runs only
        # after every city fetched + upserted successfully.
        kind_f = "" if sold else f" and listing_kind = '{'rental' if rental else 'sale'}'"
        for city in cities:
            keys = seen.get(city) or []
            city_sql = city.replace("'", "''")
            if keys:
                key_list = ",".join("'" + k.replace("'", "''") + "'" for k in keys)
                sql(f"delete from {table} where city = '{city_sql}'{kind_f} "
                    f"and listing_key not in ({key_list});")
            else:
                sql(f"delete from {table} where city = '{city_sql}'{kind_f};")
    return {"kind": kind, "run": run, "total": total, "with_photo": with_photo, "per_city": per_city}

def _state_read(kind):
    """Watermark from mls_sync_state; None if table/row absent (pre-migration)."""
    try:
        rows = json.loads(sql(
            f"select watermark_ts from mls_sync_state where kind = '{kind}'"))
        return rows[0]["watermark_ts"] if rows else None
    except Exception as e:
        print(f"state read skipped ({kind}): {str(e)[:120]}", flush=True)
        return None

def _state_write(kind, mode, watermark, counts):
    """Best-effort badge/watermark update; never fails the sync itself.

    R3 health columns (migration 20261218_mls_sync_state_health): a
    success also stamps last_attempt_at and clears last_error /
    consecutive_failures, so monitoring can tell "paused" (no attempt)
    from "failing" (attempts + errors) from "healthy". Pre-migration
    the health write fails and we fall back to the legacy columns."""
    wm = f"'{watermark}'::timestamptz" if watermark else "null"
    col = "last_full_at" if mode == "full" else "last_delta_at"
    payload = json.dumps(counts).replace("'", "''")
    legacy = ("insert into mls_sync_state (kind, last_checked_at, " + col +
              ", watermark_ts, last_counts, updated_at) values "
              f"('{kind}', now(), now(), {wm}, '{payload}'::jsonb, now()) "
              "on conflict (kind) do update set last_checked_at = now(), " +
              col + " = now(), watermark_ts = coalesce(excluded.watermark_ts, "
              "mls_sync_state.watermark_ts), last_counts = excluded.last_counts, "
              "updated_at = now()")
    try:
        sql(legacy.replace(
            "last_counts, updated_at)",
            "last_counts, updated_at, last_attempt_at, last_error, "
            "consecutive_failures)").replace(
            f"'{payload}'::jsonb, now())",
            f"'{payload}'::jsonb, now(), now(), null, 0)") +
            ", last_attempt_at = now(), last_error = null, "
            "consecutive_failures = 0;")
    except Exception:
        try:
            sql(legacy + ";")
        except Exception as e:
            print(f"state write skipped ({kind}): {str(e)[:120]}", flush=True)

def _state_error(kind, mode, err):
    """Record a failed attempt (best-effort; needs the R3 health
    columns). Never advances last_checked_at or the watermark, so the
    next delta retries the same window — that IS the retry mechanism.
    Error text is truncated and carries no tokens (fetch/sql errors
    never include credentials)."""
    msg = f"{mode}: {type(err).__name__}: {err}"[:300].replace("'", "''")
    try:
        sql("insert into mls_sync_state (kind, last_attempt_at, last_error, "
            "consecutive_failures, updated_at) values "
            f"('{kind}', now(), '{msg}', 1, now()) "
            "on conflict (kind) do update set last_attempt_at = now(), "
            f"last_error = '{msg}', "
            "consecutive_failures = mls_sync_state.consecutive_failures + 1, "
            "updated_at = now();")
    except Exception as e:
        print(f"state error write skipped ({kind}): {str(e)[:120]}", flush=True)

def city_or_clause(cities):
    return "(" + " or ".join(
        "contains(City,'Toronto')" if c == "Toronto" else f"City eq '{c}'"
        for c in cities) + ")"

def delta_filter(kind, cities, since_iso):
    base = ("StandardStatus eq 'Active' and InternetEntireListingDisplayYN eq true "
            "and contains(PropertyType,'Residential') ")
    if kind == "rental":
        base += "and TransactionType eq 'For Lease' and ListPrice ge 500 and ListPrice le 20000 "
    else:
        base += "and ListPrice ge 50000 and TransactionType ne 'For Lease' "
    return (base + f"and ModificationTimestamp ge {since_iso} "
            f"and {city_or_clause(cities)}")

def run_delta(kind, cities, dry, since_minutes):
    """Upsert only new/changed rows since watermark-overlap. No deletes:
    sold/expired/terminated removals reconcile on the 6h full run, which is
    also what reconciles deletes and stamps mls_sync_state.last_full_at,
    which carries site freshness for unchanged rows (48h window)."""
    state_kind = "rental" if kind == "rental" else "sale"
    wm = None if dry else _state_read(state_kind)
    if wm:
        since = (datetime.fromisoformat(wm.replace("Z", "+00:00"))
                 - timedelta(minutes=DELTA_OVERLAP_MIN))
    else:
        since = datetime.now(timezone.utc) - timedelta(minutes=since_minutes)
    since_iso = since.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    filt = delta_filter(kind, cities, since_iso)
    # Ascending order: if DELTA_CAP binds, the watermark only advances past
    # rows actually applied and the next run continues where this stopped.
    raw = fetch("custom.proptx-idx", filt, "ModificationTimestamp asc", DELTA_CAP)
    run = f"delta-{kind}-{int(time.time())}"
    rows = [to_row(x, run, False, "rental" if kind == "rental" else "sale")
            for x in raw if x.get("ListingKey")]
    rows = list({r["listing_key"]: r for r in rows}.values())
    if not dry:
        upsert("mls_listings", rows)
    stamps = [x["ModificationTimestamp"] for x in raw if x.get("ModificationTimestamp")]
    new_wm = max(stamps) if stamps else wm
    capped = len(raw) >= DELTA_CAP
    if not dry:
        _state_write(state_kind, "delta", new_wm,
                     {"mode": "delta", "changed": len(rows), "capped": capped})
    print(f"delta {kind}: since {since_iso} changed {len(rows)} capped {capped}", flush=True)
    return {"kind": kind, "mode": "delta", "since": since_iso,
            "changed": len(rows), "capped": capped, "watermark": new_wm}

OH_FIELDS = ("OpenHouseKey,ListingKey,OpenHouseDate,OpenHouseStartTime,"
             "OpenHouseEndTime,OpenHouseStatus,OpenHouseType,OpenHouseFormat,"
             "OpenHouseURL,ModificationTimestamp")

def fetch_open_houses(today, horizon):
    """PropTx OpenHouse resource (IDX agreement), Active, next 14 days.
    Same redirect/429 discipline as fetch(): 429 is a hard stop."""
    rows, skip = [], 0
    filt = (f"OpenHouseDate ge {today} and OpenHouseDate le {horizon} "
            "and OpenHouseStatus eq 'Active'")
    while True:
        params = {"$top": "100", "$skip": str(skip), "$filter": filt,
                  "$select": OH_FIELDS, "$orderby": "OpenHouseDate asc"}
        q = urllib.parse.urlencode(params, quote_via=urllib.parse.quote)
        req = urllib.request.Request(f"https://query.ampre.ca/odata/OpenHouse?{q}",
                                     headers={"Accept": "application/json", "User-Agent": UA})
        add_surrogate_to_request(req, "custom.proptx-idx", allowed_hosts=["query.ampre.ca"])
        for attempt in range(6):
            try:
                with urllib.request.build_opener(SafeAmpereRedirect()).open(req, timeout=90) as r:
                    data = read_json_response(r)
                break
            except Exception as e:
                if getattr(e, "code", None) == 429:
                    raise RateLimitStop("PropTx 429 rate limit — hard stop, no retry")
                if attempt == 5:
                    raise
                transient = ("redirect refused" in str(e)
                             or getattr(e, "code", None) in (500, 502, 503, 504))
                wait = (5, 15, 30, 60, 90)[attempt] if transient else 2 * (attempt + 1)
                print(f"openhouse fetch retry {attempt + 1}/5 in {wait}s: {type(e).__name__} {str(e)[:160]}", flush=True)
                time.sleep(wait)
        batch = data.get("value", [])
        rows.extend(batch)
        skip += len(batch)
        if len(batch) < 100:
            break
        time.sleep(0.3)
    return rows

def _oh_time(v):
    """Feed wall-clock time -> HH:MM:SS or None (never invented)."""
    if not v:
        return None
    t = str(v).strip()
    if "T" in t:
        t = t.split("T", 1)[1].replace("Z", "")
    parts = t.split(":")
    if len(parts) < 2 or not parts[0].isdigit():
        return None
    return f"{int(parts[0]) % 24:02d}:{int(parts[1]):02d}:{(parts[2][:2] if len(parts) > 2 else '00')}"

def run_open_houses(dry):
    today = date.today()
    horizon = today + timedelta(days=14)
    raw = fetch_open_houses(today.isoformat(), horizon.isoformat())
    run = f"openhouse-{int(time.time())}"
    rows = []
    for x in raw:
        if not x.get("OpenHouseKey") or not x.get("ListingKey") or not x.get("OpenHouseDate"):
            continue
        rows.append({
            "open_house_key": x["OpenHouseKey"], "listing_key": x["ListingKey"],
            "open_house_date": str(x["OpenHouseDate"])[:10],
            "open_house_start_time": _oh_time(x.get("OpenHouseStartTime")),
            "open_house_end_time": _oh_time(x.get("OpenHouseEndTime")),
            "open_house_status": x.get("OpenHouseStatus"),
            "open_house_type": x.get("OpenHouseType"),
            "open_house_format": x.get("OpenHouseFormat"),
            "open_house_url": x.get("OpenHouseURL") or None,
            "modification_ts": x.get("ModificationTimestamp"),
            "sync_run": run,
        })
    rows = list({r["open_house_key"]: r for r in rows}.values())
    if not dry and rows:
        cols = list(rows[0].keys())
        casts = {"open_house_date": "date", "open_house_start_time": "time",
                 "open_house_end_time": "time", "modification_ts": "timestamptz"}
        coldefs = ", ".join(f"{c} text" for c in cols)
        select_cols = ", ".join(
            f"nullif({c},'')::{casts[c]}" if c in casts else c for c in cols)
        updates = ", ".join(f"{c}=excluded.{c}" for c in cols if c != "open_house_key")
        for i in range(0, len(rows), 200):
            payload = json.dumps(rows[i:i + 200]).replace("'", "''")
            sql(f"insert into mls_open_houses ({', '.join(cols)}, synced_at) "
                f"select {select_cols}, now() from jsonb_to_recordset('{payload}'::jsonb) as t({coldefs}) "
                f"on conflict (open_house_key) do update set {updates}, synced_at=now() "
                f"where {_changed_where('mls_open_houses', cols, 'open_house_key')};")
        # Reconcile by seen-set (sync_run no longer refreshes on unchanged
        # rows): past dates and rows the feed no longer returns.
        key_list = ",".join("'" + r["open_house_key"].replace("'", "''") + "'" for r in rows)
        sql(f"delete from mls_open_houses where open_house_date < '{today.isoformat()}' "
            f"or open_house_key not in ({key_list});")
    print(f"openhouse: {len(rows)} rows {today}..{horizon}", flush=True)
    return {"kind": "openhouse", "run": run, "total": len(rows)}


def enrich_brokerage_agents(dry=False):
    """IDX/VOW suppress ListAgentFullName (verified Dec 16 2026: field omitted
    from every row); the DLA brokerage feed provides it. Enrich ONLY own-
    brokerage rows so Sam's listings are identifiable on /my-listings.
    Runs after full and delta syncs (upserts overwrite with null)."""
    rows, skip = [], 0
    filt = "StandardStatus eq 'Active' and contains(ListOfficeName,'Property Zone')"
    while True:
        params = {"$top": "100", "$skip": str(skip), "$filter": filt,
                  "$select": "ListingKey,ListAgentFullName"}
        q = urllib.parse.urlencode(params, quote_via=urllib.parse.quote)
        req = urllib.request.Request(f"https://query.ampre.ca/odata/Property?{q}",
            headers={"Accept": "application/json", "User-Agent": UA})
        add_surrogate_to_request(req, "custom.proptx-ampre", allowed_hosts=["query.ampre.ca"])
        try:
            with urllib.request.build_opener(SafeAmpereRedirect()).open(req, timeout=60) as r:
                page = read_json_response(r).get("value", [])
        except Exception as e:
            if getattr(e, "code", None) == 429:
                raise RateLimitStop("PropTx 429 rate limit — hard stop, no retry")
            raise
        rows += [x for x in page if x.get("ListAgentFullName")]
        if len(page) < 100:
            break
        skip += 100
    sam = sum(1 for x in rows if "sam sharma" in x["ListAgentFullName"].lower())
    if not dry:
        for i in range(0, len(rows), 50):
            vals = ",".join("('%s','%s')" % (x["ListingKey"].replace("'", "''"),
                            x["ListAgentFullName"].replace("'", "''")) for x in rows[i:i+50])
            # Distinct guard: with changed-rows-only upserts the enriched
            # name now survives syncs, so only write when it actually
            # differs instead of rewriting ~200 rows every run.
            sql(f"update mls_listings m set list_agent_name=v.agent from (values {vals}) "
                f"as v(key,agent) where m.listing_key=v.key and m.status='Active' "
                f"and m.list_agent_name is distinct from v.agent;")
    print(f"agent-enrich: {len(rows)} brokerage rows named, Sam Sharma {sam}", flush=True)
    return {"kind": "agent-enrich", "named": len(rows), "sam": sam}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["idx", "vow", "rental", "openhouse"])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--delta", action="store_true",
                    help="15-min delta: changed rows only (sale+rental)")
    ap.add_argument("--since-minutes", type=int, default=25,
                    help="delta lookback when no stored watermark")
    a = ap.parse_args()
    # One sync at a time: a delta landing during the full run skips
    # cleanly (exit 0) instead of interleaving upserts/deletes. R3:
    # report the lock age so monitoring can alert when a "skip" stops
    # being a normal full-run overlap (full run measured ~38 min of
    # sync + geocode/map checks Dec 18; a lock older than ~60 min is
    # a hung run, not an overlap).
    # "a+" not "w": a skipped delta must not refresh the lock mtime,
    # or lock_age_secs would always read ~0. The holder stamps it.
    lock = open("/tmp/findle-mls-sync.lock", "a+")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        lock.seek(0); lock.truncate()
        lock.write(f"{os.getpid()} {int(time.time())}\n"); lock.flush()
    except BlockingIOError:
        try:
            age = int(time.time() - os.stat("/tmp/findle-mls-sync.lock").st_mtime)
        except OSError:
            age = None
        print(json.dumps({"ok": True, "skipped": "another sync holds the lock",
                          "lock_age_secs": age}))
        return
    summary, errors = [], []

    def isolated(label, state_kind, mode, fn):
        """R3: one kind failing must not block the others. Before, a
        sale delta exception meant rental never ran that cycle (and a
        full-run sale failure skipped rental/open-house/VOW), so one
        bad feed path aged every badge. 429 stays a hard stop for the
        whole run. Failures are recorded in mls_sync_state and the
        process exits 1 after the remaining kinds finish."""
        try:
            r = fn()
            summary.append(r)
            return r
        except RateLimitStop:
            raise
        except Exception as e:
            errors.append({"kind": label, "mode": mode,
                           "error": f"{type(e).__name__}: {e}"[:300]})
            print(f"{label} {mode} FAILED: {type(e).__name__}: {str(e)[:200]}",
                  flush=True)
            if state_kind and not a.dry_run:
                _state_error(state_kind, mode, e)
            return None

    try:
        if a.delta:
            if a.only in (None, "idx"):
                isolated("idx", "sale", "delta",
                         lambda: run_delta("idx", IDX_CITIES, a.dry_run, a.since_minutes))
            if a.only in (None, "rental"):
                isolated("rental", "rental", "delta",
                         lambda: run_delta("rental", RENTAL_CITIES, a.dry_run, a.since_minutes))
        else:
            if a.only in (None, "idx"):
                r = isolated("idx", "sale", "full",
                             lambda: run_table("idx", IDX_CITIES, a.scale, a.dry_run))
                if r is not None and not a.dry_run: _state_write("sale", "full", None, r)
            if a.only in (None, "rental"):
                r = isolated("rental", "rental", "full",
                             lambda: run_table("rental", RENTAL_CITIES, a.scale, a.dry_run))
                if r is not None and not a.dry_run: _state_write("rental", "full", None, r)
            if a.only in (None, "openhouse"):
                isolated("openhouse", None, "full",
                         lambda: run_open_houses(a.dry_run))
            if a.only in (None, "vow"):
                r = isolated("vow", "vow", "full",
                             lambda: run_table("vow", VOW_CITIES, a.scale, a.dry_run))
                if r is not None and not a.dry_run: _state_write("vow", "full", None, r)
        if a.only in (None, "idx", "rental"):
            # Enrich is cosmetic (agent names); its failure must not
            # mark a completed sync as failed.
            isolated("agent-enrich", None, "enrich",
                     lambda: enrich_brokerage_agents(a.dry_run))
        print(json.dumps({"ok": not errors, "dry_run": a.dry_run,
                          "summary": summary, "errors": errors}))
        if errors:
            sys.exit(1)
    except RateLimitStop as e:
        print(json.dumps({"ok": False, "rate_limited": True, "error": str(e),
                          "summary": summary, "errors": errors}))
        sys.exit(3)

if __name__ == "__main__":
    main()
