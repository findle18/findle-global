#!/usr/bin/env python3
"""MLS saved-search alert checker (Phase 1, Dec 14 2026).

SUPERSEDED Dec 16, 2026 (Phase 0) by lib/mls-alerts.ts +
lib/mls-alerts-server.ts + app/api/cron/mls-alerts. This script is kept
for dry-run inspection only: --send now REFUSES unconditionally (its
unsubscribe link was not a working one-click endpoint, and it emailed
price increases as "price changes"). Use the cron route instead.

Detects new / price-change / status-change events on IDX active listings
for consented mls_saved_search_alerts rows, records mls_alert_events, and
(optionally) emails via Resend.

SAFETY — gated by the EXISTING marketing automation env gates:
- DRY-RUN IS THE DEFAULT: prints what would happen, writes nothing, sends
  nothing.
- --send additionally requires MKT_AUTOMATION_ENABLED=true AND
  MKT_EMAIL_ENABLED=true AND MKT_CASL_MAILING_ADDRESS set AND
  RESEND_API_KEY set. If any gate is off, --send refuses and sends nothing.
- No cron is created by this build; run by hand or on an approved schedule.
- Test/example domains are never emailed. VOW/sold data is never read.
- First real run seeds mls_alert_snapshots without generating events, so
  existing inventory never floods subscribers as "new".
"""
import base64, hashlib, hmac, http.client, json, os, subprocess, sys, time, urllib.parse, urllib.request

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
SITE = "https://www.findle.global"
TEST_DOMAINS = ("example.invalid", "example.com", "example.org", "example.net", "test.invalid")

def service_key():
    out = subprocess.run(["python3", "/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py",
                          "GET", "/v1/projects/dtmgulknjiogxnrcutgl/api-keys"],
                         capture_output=True, text=True, timeout=30)
    lines = [l for l in out.stdout.split("\n") if not l.startswith("userConfirmation")]
    d = json.loads("\n".join(lines))
    keys = d if isinstance(d, list) else d.get("api_keys", [])
    return next(k["api_key"] for k in keys
                if k.get("name") == "service_role" and k.get("api_key", "").startswith("eyJhbGciOi"))

def rest(key, method, path, payload=None, prefer=None):
    last = None
    for attempt in range(8):  # egress proxy drops connections transiently
        req = urllib.request.Request(f"{SUPABASE_URL}{path}", method=method,
            data=json.dumps(payload).encode() if payload is not None else None,
            headers={"apikey": key, "Authorization": f"Bearer {key}",
                     "Content-Type": "application/json", **({"Prefer": prefer} if prefer else {})})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read().decode()
                return json.loads(body) if body else None
        except http.client.IncompleteRead as e:
            try:
                return json.loads(e.partial.decode())
            except Exception:
                last = e
        except Exception as e:
            last = e
        time.sleep(2 * (attempt + 1))
    raise last

def sql(query):
    """Run SQL via the Supabase Management API (sbq.py pattern). Reads are
    aggregated/joined server-side so responses stay small."""
    payload = json.dumps({"query": query})
    out = subprocess.run(["python3", "/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py",
                          "POST", "/v1/projects/dtmgulknjiogxnrcutgl/database/query", payload],
                         capture_output=True, text=True, timeout=120)
    lines = [l for l in out.stdout.split("\n") if not l.startswith("userConfirmation")]
    return json.loads("\n".join(lines))

def esc(v):
    return "'" + str(v).replace("'", "''") + "'"

def filter_sql(f, alias="m"):
    parts = [f"{alias}.listing_kind = {esc(f.get('kind', 'sale'))}"]
    if f.get("city"):
        parts.append(f"lower({alias}.city) = lower({esc(f['city'])})")
    if f.get("minPrice") is not None:
        parts.append(f"{alias}.list_price >= {float(f['minPrice'])}")
    if f.get("maxPrice") is not None:
        parts.append(f"{alias}.list_price <= {float(f['maxPrice'])}")
    if f.get("minBeds") is not None:
        parts.append(f"{alias}.beds >= {int(f['minBeds'])}")
    if f.get("homeType"):
        parts.append(f"{alias}.property_sub_type ilike {esc('%' + f['homeType'] + '%')}")
    return " and ".join(parts)

def unsub_token(key, alert_id):
    mac = hmac.new(key.encode(), f"mls-alert-unsub:{alert_id}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac).decode().rstrip("=")[:43]

def main():
    send = "--send" in sys.argv
    if send:
        print("REFUSED: this checker is superseded (Phase 0). Sending runs via "
              "POST /api/cron/mls-alerts behind ALERTS_SENDING_ENABLED + "
              "MKT_AUTOMATION_ENABLED + MKT_EMAIL_ENABLED gates. Nothing sent.")
        return 2
    gates = {
        "MKT_AUTOMATION_ENABLED": os.environ.get("MKT_AUTOMATION_ENABLED") == "true",
        "MKT_EMAIL_ENABLED": os.environ.get("MKT_EMAIL_ENABLED") == "true",
        "MKT_CASL_MAILING_ADDRESS": bool(os.environ.get("MKT_CASL_MAILING_ADDRESS")),
        "RESEND_API_KEY": bool(os.environ.get("RESEND_API_KEY")),
    }
    if send and not all(gates.values()):
        print(f"REFUSED: --send blocked, gates off: {[k for k, v in gates.items() if not v]}. Nothing sent.")
        return 2
    counts = sql("""select
      (select count(*) from mls_listings where status='Active' and synced_at > now() - interval '48 hours')::int listings,
      (select count(*) from mls_alert_snapshots)::int snapshots,
      (select count(*) from mls_saved_search_alerts where status='active' and consent)::int alerts""")[0]
    if counts["listings"] < 1000:
        print(f"ABORT: only {counts['listings']} fresh active listings — sync may be stale; no events generated.")
        return 1
    seeding = counts["snapshots"] == 0
    alerts = sql("select id, email, filters from mls_saved_search_alerts where status='active' and consent")
    events = []  # (alert, row, kind, old_price, new_price, old_status, new_status)
    if not seeding:
        for alert in alerts:
            f = alert["filters"] or {}
            rows = sql(f"""
              select m.listing_key, m.address, m.city, m.list_price, m.status, m.list_office_name,
                     s.list_price as old_price, s.status as old_status,
                     case when s.listing_key is null then 'new'
                          when s.list_price is distinct from m.list_price then 'price'
                          else 'status' end as event_type
              from mls_listings m
              left join mls_alert_snapshots s on s.listing_key = m.listing_key
              where m.status='Active' and m.synced_at > now() - interval '48 hours'
                and {filter_sql(f)}
                and (s.listing_key is null or s.list_price is distinct from m.list_price
                     or s.status is distinct from m.status)
              limit 200""")
            for r in rows:
                events.append((alert, r, r["event_type"], r["old_price"], r["list_price"],
                               r["old_status"], r["status"]))
            gone = sql(f"""
              select s.listing_key, null as address, s.city, null as list_price,
                     'No longer active' as status, null as list_office_name,
                     s.list_price as old_price, s.status as old_status, 'status' as event_type
              from mls_alert_snapshots s
              where s.status='Active' and {filter_sql(f, 's').replace('s.beds', 'null::int').replace('s.property_sub_type', "''")}
                and not exists (select 1 from mls_listings m where m.listing_key = s.listing_key
                                and m.status='Active' and m.synced_at > now() - interval '48 hours')
              limit 200""")
            for r in gone:
                events.append((alert, r, "status", r["old_price"], None, "Active", "No longer active"))
    print(f"alerts={counts['alerts']} listings={counts['listings']} snapshots={counts['snapshots']} "
          f"seeding={seeding} events={len(events)} mode={'SEND' if send else 'DRY-RUN'}")
    for alert, row, kind, op, np_, os_, ns in events[:20]:
        print(f"  {kind}: {alert['email']} <- {row['listing_key']} {row.get('address') or ''} {op}->{np_} {os_}->{ns}")
    if not send:
        print("DRY-RUN: nothing written, nothing sent.")
        return 0
    key = service_key()
    for alert, row, kind, op, np_, os_, ns in events:
        dedupe = hashlib.sha256(f"{alert['id']}:{row['listing_key']}:{kind}:{op}:{np_}:{ns}".encode()).hexdigest()
        rest(key, "POST", "/rest/v1/mls_alert_events?on_conflict=dedupe_key",
             {"alert_id": alert["id"], "listing_key": row["listing_key"], "event_type": kind,
              "old_price": op, "new_price": np_, "old_status": os_, "new_status": ns,
              "dedupe_key": dedupe}, prefer="resolution=ignore-duplicates")
    sql("""insert into mls_alert_snapshots(listing_key, listing_kind, list_price, status, city, updated_at)
           select listing_key, listing_kind, list_price, status, city, now() from mls_listings
           where status='Active' and synced_at > now() - interval '48 hours'
           on conflict (listing_key) do update set listing_kind=excluded.listing_kind,
             list_price=excluded.list_price, status=excluded.status, city=excluded.city,
             updated_at=now()""")
    sql("""update mls_alert_snapshots s set status='No longer active', updated_at=now()
           where s.status='Active' and not exists
             (select 1 from mls_listings m where m.listing_key=s.listing_key and m.status='Active'
              and m.synced_at > now() - interval '48 hours')""")
    sql("update mls_saved_search_alerts set last_checked_at=now() where status='active' and consent")
    by_alert = {}
    for alert, row, kind, *_ in events:
        by_alert.setdefault(alert["id"], (alert, []))[1].append((row, kind))
    sent = 0
    for alert, items in by_alert.items():
        email = alert["email"]
        if email.rsplit("@", 1)[-1].lower() in TEST_DOMAINS:
            print(f"  skip test domain {email}"); continue
        lines = [f"- {kind}: {row.get('address') or row['listing_key']}, {row.get('city') or ''} "
                 f"${float(row['list_price']):,.0f} (listed by {row.get('list_office_name') or 'listing brokerage'}) "
                 f"{SITE}/mls/{row['listing_key']}" if row.get("list_price") else
                 f"- {kind}: {row['listing_key']} is no longer active" for row, kind in items[:20]]
        body = ("Your Findle MLS\u00ae saved-search alert:\n\n" + "\n".join(lines) +
                "\n\nOperated by Sam Sharma, REALTOR\u00ae, Century 21 Property Zone Realty Inc., Brokerage. "
                "MLS\u00ae data under approved IDX agreement, personal non-commercial use; deemed reliable, not guaranteed."
                f"\n{os.environ['MKT_CASL_MAILING_ADDRESS']}"
                f"\nUnsubscribe: {SITE}/wahi-alternative#alerts (alert {alert['id']}, token {unsub_token(key, alert['id'])})")
        req = urllib.request.Request("https://api.resend.com/emails", method="POST",
            data=json.dumps({"from": "Findle <connect@findle.global>", "to": [email],
                             "subject": "Findle alert: homes matching your search changed",
                             "text": body}).encode(),
            headers={"Authorization": f"Bearer {os.environ['RESEND_API_KEY']}",
                     "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            r.read()
        sent += 1
    print(f"SENT {sent} alert emails; snapshots refreshed.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
