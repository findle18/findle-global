#!/usr/bin/env python3
"""Unit tests for the preview mls_sync (no network, no DB).
Run: python3 -m unittest scripts/mls-sync/test_mls_sync.py
"""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import mls_sync as m

class Quotas(unittest.TestCase):
    def test_31_cities_both_kinds(self):
        self.assertEqual(len(m.IDX_CITIES), 31)
        self.assertEqual(set(m.IDX_CITIES), set(m.RENTAL_CITIES))

    def test_quota_sums(self):
        self.assertEqual(sum(m.IDX_CITIES.values()), 23950)
        self.assertEqual(sum(m.RENTAL_CITIES.values()), 15200)

    def test_only_toronto_binds_at_dec16_counts(self):
        # PropTx $count evidence Dec 16 2026 (lib/mls-coverage.ts).
        sale_counts = {"Toronto": 7544, "Mississauga": 1779, "Hamilton": 1560}
        for city, count in sale_counts.items():
            if city != "Toronto":
                self.assertGreater(m.IDX_CITIES[city], count)

class DeltaFilter(unittest.TestCase):
    def test_sale_delta_filter(self):
        f = m.delta_filter("idx", m.IDX_CITIES, "2026-12-16T00:00:00Z")
        self.assertIn("ModificationTimestamp ge 2026-12-16T00:00:00Z", f)
        self.assertIn("TransactionType ne 'For Lease'", f)
        self.assertIn("contains(City,'Toronto')", f)
        self.assertIn("City eq 'Uxbridge'", f)
        self.assertIn("InternetEntireListingDisplayYN eq true", f)

    def test_rental_delta_filter(self):
        f = m.delta_filter("rental", m.RENTAL_CITIES, "2026-12-16T00:00:00Z")
        self.assertIn("TransactionType eq 'For Lease'", f)
        self.assertIn("ListPrice le 20000", f)

    def test_city_or_clause_31(self):
        clause = m.city_or_clause(m.IDX_CITIES)
        self.assertEqual(clause.count(" or "), 30)

class RateLimit(unittest.TestCase):
    def test_429_is_hard_stop_not_retry(self):
        src = Path(m.__file__).read_text()
        self.assertIn("raise RateLimitStop", src)
        # 429 must not appear in the retryable-transient tuple.
        transient = src[src.index("transient ="):src.index("transient =") + 220]
        self.assertNotIn("429", transient)


class ChangedRowsOnly(unittest.TestCase):
    """Dec 16 2026: unchanged rows must not be rewritten (Supabase IO)."""

    def _row(self, key="K1", price=500000, run="idx-1"):
        return {"listing_key": key, "list_price": price, "city": "Brampton",
                "address": "1 Main St", "postal_code": "L6Y 0C1",
                "latitude": None, "longitude": None, "list_agent_name": None,
                "media": [], "sync_run": run}

    def test_changed_where_excludes_sync_run_and_key(self):
        w = m._changed_where("mls_listings", list(self._row()), "listing_key")
        self.assertIn("is distinct from", w)
        self.assertNotIn("sync_run", w)
        self.assertNotIn("mls_listings.listing_key", w)
        # Feed-null preserve columns compare against stored value.
        self.assertIn("coalesce(excluded.latitude, mls_listings.latitude)", w)
        self.assertIn("coalesce(excluded.list_agent_name, mls_listings.list_agent_name)", w)

    def test_upsert_sql_has_distinct_guard_and_preserve(self):
        captured = []
        orig = m.sql
        m.sql = captured.append
        try:
            m.upsert("mls_listings", [self._row()])
        finally:
            m.sql = orig
        self.assertEqual(len(captured), 1)
        q = captured[0]
        self.assertIn("on conflict (listing_key) do update", q)
        self.assertIn("is distinct from", q)
        # R2: address/postal change invalidates geocoded coords.
        self.assertIn("latitude=case when (excluded.address is distinct from "
                      "mls_listings.address", q)
        self.assertIn("else coalesce(excluded.latitude, mls_listings.latitude) end", q)
        self.assertIn("geo_source=case when", q)
        self.assertIn("list_agent_name=coalesce(excluded.list_agent_name, mls_listings.list_agent_name)", q)

    def test_stale_delete_is_seen_set_per_city(self):
        captured = []
        orig_sql, orig_fetch = m.sql, m.fetch
        m.sql = captured.append
        m.fetch = lambda conn, filt, order, quota: [
            {"ListingKey": "K1", "City": "Brampton", "ListPrice": 1},
            {"ListingKey": "K2", "City": "Brampton", "ListPrice": 2},
        ]
        try:
            r = m.run_table("idx", {"Brampton": 10}, 1.0, False)
        finally:
            m.sql, m.fetch = orig_sql, orig_fetch
        self.assertEqual(r["total"], 2)
        deletes = [q for q in captured if q.startswith("delete")]
        self.assertEqual(len(deletes), 1)
        self.assertIn("city = 'Brampton'", deletes[0])
        self.assertIn("listing_kind = 'sale'", deletes[0])
        self.assertIn("listing_key not in ('K1','K2')", deletes[0])
        self.assertNotIn("sync_run", deletes[0])

    def test_empty_city_deletes_that_city_only(self):
        captured = []
        orig_sql, orig_fetch = m.sql, m.fetch
        m.sql = captured.append
        m.fetch = lambda conn, filt, order, quota: (
            [{"ListingKey": "K1", "City": "Brampton"}] if "Brampton" in filt else [])
        try:
            m.run_table("rental", {"Brampton": 10, "Milton": 10}, 1.0, False)
        finally:
            m.sql, m.fetch = orig_sql, orig_fetch
        deletes = [q for q in captured if q.startswith("delete")]
        self.assertEqual(len(deletes), 2)
        milton = [q for q in deletes if "Milton" in q][0]
        self.assertIn("listing_kind = 'rental'", milton)
        self.assertNotIn("not in", milton)

    def test_no_delete_when_total_zero(self):
        captured = []
        orig_sql, orig_fetch = m.sql, m.fetch
        m.sql = captured.append
        m.fetch = lambda conn, filt, order, quota: []
        try:
            m.run_table("idx", {"Brampton": 10}, 1.0, False)
        finally:
            m.sql, m.fetch = orig_sql, orig_fetch
        self.assertEqual([q for q in captured if q.startswith("delete")], [])

class StateHealth(unittest.TestCase):
    """R3: success clears health, failure records it, legacy fallback."""

    def test_state_write_health_columns(self):
        captured = []
        orig = m.sql
        m.sql = captured.append
        try:
            m._state_write("sale", "delta", "2026-12-18T00:00:00Z",
                           {"mode": "delta", "changed": 3})
        finally:
            m.sql = orig
        self.assertEqual(len(captured), 1)
        q = captured[0]
        self.assertIn("last_attempt_at", q)
        self.assertIn("consecutive_failures = 0", q)
        self.assertIn("last_checked_at = now()", q)

    def test_state_write_falls_back_pre_migration(self):
        captured = []
        orig = m.sql
        def flaky(q):
            captured.append(q)
            if "consecutive_failures" in q:
                raise RuntimeError("column does not exist")
        m.sql = flaky
        try:
            m._state_write("sale", "full", None, {"total": 1})
        finally:
            m.sql = orig
        self.assertEqual(len(captured), 2)
        self.assertNotIn("consecutive_failures", captured[1])

    def test_state_error_never_advances_checked_or_watermark(self):
        captured = []
        orig = m.sql
        m.sql = captured.append
        try:
            m._state_error("rental", "delta", RuntimeError("boom 'quoted'"))
        finally:
            m.sql = orig
        q = captured[0]
        self.assertIn("consecutive_failures = mls_sync_state.consecutive_failures + 1", q)
        self.assertNotIn("last_checked_at", q)
        self.assertNotIn("watermark_ts", q)
        self.assertIn("boom ''quoted''", q)

if __name__ == "__main__":
    unittest.main()
