import json, os, re, subprocess, sys
sys.path.insert(0, "/home/hatch/workspace/findle-site/audit-2026-11-10")
from geo_inventory import project_ref, run_query
ref = project_ref()
# Pre-check: the two failed rows, by title.
rows = run_query(ref, "select id, title, geo_status, address_text, latitude, longitude from public.c21_portal_listings where geo_status='failed' order by title")
print("pre:", rows)
assert len(rows) == 2, f"expected exactly 2 failed rows, got {len(rows)}"
expected = {
    "Townhomes of Little Rouge": "14 Thomas Wakeling Way, Markham, Ontario, Canada",
    "Merrydale Residences": "9810 Bathurst St, Vaughan, Ontario, Canada",
}
for r in rows:
    assert r["title"] in expected, f"unexpected failed row: {r['title']}"
    assert r["address_text"] is None, f"address_text already set on {r['title']}"
    assert r["latitude"] is None and r["longitude"] is None
# Restore the attempted address (documented in app/admin/explore/page.tsx
# FAILED_GEOCODE, transcribed from the Nov 5, 2026 geo inventory).
# geo_status stays 'failed'; no coordinates are written.
for title, addr in expected.items():
    sql = ("update public.c21_portal_listings set address_text = "
           f"'{addr}' where title = '{title}' and geo_status = 'failed' "
           "and address_text is null")
    out = run_query(ref, sql)
    print(f"update {title}:", out)
post = run_query(ref, "select id, title, geo_status, address_text, latitude, longitude, geocode_source from public.c21_portal_listings where geo_status='failed' order by title")
print("post:", post)
for r in post:
    assert r["address_text"] == expected[r["title"]]
    assert r["geo_status"] == "failed" and r["latitude"] is None
print("OK: 2 failed rows now carry their attempted address; status/coords untouched.")
