#!/usr/bin/env python3
"""Unit tests for phase_b_alerts.py — the Phase B alert checker.

Covers the Python mirror of lib/alerts.ts: price parsing (TBA/bands
never become a price), saved-search matching, the price-drop trigger,
and the forbidden-words guard on the email builder. No network, no
Supabase, no mail — pure functions only.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import phase_b_alerts as pba


class TestParsePriceCents(unittest.TestCase):
    def test_exact_price(self):
        self.assertEqual(pba.parse_price_cents("From $799,990"), 79999000)
        self.assertEqual(pba.parse_price_cents("$1,150,000"), 115000000)

    def test_tba_is_never_zero(self):
        self.assertIsNone(pba.parse_price_cents("Pricing TBA"))
        self.assertIsNone(pba.parse_price_cents(None))
        self.assertIsNone(pba.parse_price_cents(""))

    def test_band_is_not_an_exact_price(self):
        self.assertIsNone(pba.parse_price_cents("From the $700s"))
        self.assertIsNone(pba.parse_price_cents("From $1.1Ms"))


class TestParseBedsRange(unittest.TestCase):
    def test_range(self):
        self.assertEqual(pba.parse_beds_range("3 - 4 bedrooms"), (3, 4))

    def test_bathrooms_never_pose_as_bedrooms(self):
        self.assertEqual(pba.parse_beds_range("4 bedrooms, 3 bathrooms"), (4, 4))

    def test_unknown(self):
        self.assertIsNone(pba.parse_beds_range("See floor plans"))
        self.assertIsNone(pba.parse_beds_range(None))


class TestMatchesSavedSearch(unittest.TestCase):
    ROW = {
        "id": "x", "slug": "maya-towns-brampton", "title": "Maya Towns",
        "city": "Brampton", "price_text": "From $799,990",
        "beds_text": "3 - 4 bedrooms",
        "highlights": ["Townhouse collection", "Near Mount Pleasant GO"],
    }

    def test_full_match(self):
        ok, reasons = pba.matches_saved_search(self.ROW, {
            "city": "Brampton", "min_price_cents": 70000000,
            "max_price_cents": 85000000, "min_beds": 3,
            "home_type": "townhouse"})
        self.assertTrue(ok)
        self.assertEqual(reasons, [])

    def test_tba_never_matches_a_price_filter(self):
        row = dict(self.ROW, price_text="Pricing TBA")
        ok, _ = pba.matches_saved_search(row, {"max_price_cents": 100000000})
        self.assertFalse(ok)
        ok, _ = pba.matches_saved_search(row, {"min_price_cents": 0})
        self.assertFalse(ok)

    def test_city_and_beds(self):
        ok, _ = pba.matches_saved_search(self.ROW, {"city": "Mississauga"})
        self.assertFalse(ok)
        ok, _ = pba.matches_saved_search(self.ROW, {"min_beds": 5})
        self.assertFalse(ok)
        ok, _ = pba.matches_saved_search(self.ROW, {"min_beds": 4})
        self.assertTrue(ok)


class TestPriceDropTriggered(unittest.TestCase):
    def test_below_triggers_equal_does_not(self):
        self.assertTrue(pba.price_drop_triggered(79999000, 80000000))
        self.assertFalse(pba.price_drop_triggered(80000000, 80000000))
        self.assertFalse(pba.price_drop_triggered(81000000, 80000000))

    def test_tba_never_triggers(self):
        self.assertFalse(pba.price_drop_triggered(None, 80000000))
        self.assertFalse(pba.price_drop_triggered(None, 1))


class TestAlertEmail(unittest.TestCase):
    def test_builds_subject_and_links(self):
        subject, html, text = pba.build_alert_email([{
            "kind": "price_drop", "project_title": "Maya Towns",
            "project_slug": "maya-towns-brampton",
            "summary": "Maya Towns fell to $799,990 — below your threshold of $850,000",
        }])
        self.assertIn("1 new update", subject)
        self.assertIn("Maya Towns", html)
        self.assertIn("/projects/maya-towns-brampton", html)
        self.assertIn("/alerts", html)
        self.assertIn("Maya Towns", text)

    def test_forbidden_words_refused(self):
        with self.assertRaises(ValueError):
            pba.build_alert_email([{
                "kind": "new_match", "project_title": "X",
                "project_slug": None,
                "summary": "great commission deal",
            }])


if __name__ == "__main__":
    unittest.main()
