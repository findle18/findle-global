#!/usr/bin/env python3
"""Tests for mortgage_reactivation_generator.py — date/threshold pure
logic (review 7-day rule, birthday/annual month-day match, cadence
rule) and the draft copy mirror. Pure functions only; no network,
no database. Run with: python3 tests/mortgage-reactivation-generator.test.py
"""
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mortgage_reactivation_generator import (  # noqa: E402
    annual_body,
    birthday_body,
    funded_long_enough,
    is_anniversary_today,
    is_birthday_today,
    review_body,
    touched_this_month,
)


class TestBirthdayMatch(unittest.TestCase):
    TODAY = date(2026, 12, 1)

    def test_matches_today(self):
        self.assertTrue(is_birthday_today("1990-12-01", self.TODAY))
        self.assertTrue(is_birthday_today("2000-12-01", self.TODAY))

    def test_other_dates_do_not_match(self):
        self.assertFalse(is_birthday_today("1990-12-02", self.TODAY))
        self.assertFalse(is_birthday_today("1990-11-01", self.TODAY))
        self.assertFalse(is_birthday_today("1990-01-01", self.TODAY))

    def test_missing_or_bad_date_does_not_match(self):
        self.assertFalse(is_birthday_today(None, self.TODAY))
        self.assertFalse(is_birthday_today("", self.TODAY))
        self.assertFalse(is_birthday_today("not-a-date", self.TODAY))

    def test_feb_29_only_matches_feb_29(self):
        self.assertFalse(is_birthday_today("2000-02-29", date(2026, 2, 28)))
        self.assertTrue(is_birthday_today("2000-02-29", date(2028, 2, 29)))


class TestAnniversaryMatch(unittest.TestCase):
    TODAY = date(2026, 12, 1)

    def test_matches_closing_anniversary(self):
        self.assertTrue(is_anniversary_today("2025-12-01", self.TODAY))

    def test_other_dates_do_not_match(self):
        self.assertFalse(is_anniversary_today("2025-12-02", self.TODAY))
        self.assertFalse(is_anniversary_today("2024-12-01", date(2026, 12, 2)))


class TestFundedLongEnough(unittest.TestCase):
    TODAY = date(2026, 12, 1)

    def test_exactly_7_days_counts(self):
        self.assertTrue(funded_long_enough("2026-11-24", self.TODAY))
        self.assertTrue(funded_long_enough("2026-11-24T15:00:00+00:00", self.TODAY))

    def test_6_days_does_not(self):
        self.assertFalse(funded_long_enough("2026-11-25", self.TODAY))

    def test_older_funding_counts(self):
        self.assertTrue(funded_long_enough("2026-10-01", self.TODAY))

    def test_missing_or_future_funding_does_not(self):
        self.assertFalse(funded_long_enough(None, self.TODAY))
        self.assertFalse(funded_long_enough("", self.TODAY))
        self.assertFalse(funded_long_enough("2026-12-01", self.TODAY))
        self.assertFalse(funded_long_enough("2026-12-02", self.TODAY))


class TestTouchedThisMonth(unittest.TestCase):
    def test_live_touch_this_month_blocks(self):
        for kind in ("review", "birthday", "annual"):
            for status in ("draft", "approved", "sent"):
                msgs = [{"kind": kind, "status": status,
                         "created_at": "2026-12-01T09:00:00+00:00"}]
                self.assertTrue(touched_this_month(msgs, 2026, 12), (kind, status))

    def test_last_month_does_not_block(self):
        msgs = [{"kind": "review", "status": "sent",
                 "created_at": "2026-11-30T09:00:00+00:00"}]
        self.assertFalse(touched_this_month(msgs, 2026, 12))

    def test_renewal_kinds_never_block(self):
        msgs = [{"kind": "renewal_90", "status": "sent",
                 "created_at": "2026-12-01T09:00:00+00:00"}]
        self.assertFalse(touched_this_month(msgs, 2026, 12))

    def test_superseded_and_failed_do_not_block(self):
        for status in ("superseded", "failed"):
            msgs = [{"kind": "birthday", "status": status,
                     "created_at": "2026-12-01T09:00:00+00:00"}]
            self.assertFalse(touched_this_month(msgs, 2026, 12))

    def test_no_messages_means_no_block(self):
        self.assertFalse(touched_this_month([], 2026, 12))


class TestDraftCopyMirror(unittest.TestCase):
    """The Python copy MUST match lib/mortgage-drafts.ts exactly —
    these expected strings are the TS copy verbatim."""

    def test_review_with_link(self):
        self.assertEqual(
            review_body("Test", "https://example.invalid/review"),
            "Hi Test, it's Nidhi from Findle Finance. It's been a week since your mortgage funded "
            "— thank you for trusting me with it. "
            "If you have a moment, would you share a few words about your experience? "
            "Here's the link: https://example.invalid/review — it only takes a minute, "
            "and it means a lot. — Nidhi, Findle Finance.")

    def test_review_without_link_has_no_link(self):
        body = review_body("Test", None)
        self.assertNotIn("http", body)
        self.assertNotIn("www.", body)
        self.assertIn("Just reply to this message and I'll send you the link", body)
        self.assertEqual(
            body,
            "Hi Test, it's Nidhi from Findle Finance. It's been a week since your mortgage funded "
            "— thank you for trusting me with it. "
            "If you have a moment, would you share a few words about your experience? "
            "Just reply to this message and I'll send you the link — it only takes a minute, "
            "and it means a lot. — Nidhi, Findle Finance.")

    def test_review_with_booking_link(self):
        body = review_body("Test", "https://example.invalid/review",
                           "https://calendly.com/nidhi/30min")
        self.assertIn("Grab a time here: https://calendly.com/nidhi/30min", body)

    def test_birthday(self):
        self.assertEqual(
            birthday_body("Test"),
            "Hi Test, it's Nidhi from Findle Finance. Happy birthday! "
            "Wishing you a wonderful year ahead — "
            "and if anything changes on the mortgage side this year, I'm one message away. "
            "— Nidhi, Findle Finance.")

    def test_annual(self):
        self.assertEqual(
            annual_body("Test"),
            "Hi Test, it's Nidhi from Findle Finance. It's been a year since you closed on your home "
            "— happy anniversary! "
            "Anything changed on the mortgage side — income, plans, or just questions? "
            "Happy to take a quick look if it would help. — Nidhi, Findle Finance.")

    def test_no_rate_anywhere(self):
        for body in (review_body("Test", "https://example.invalid/review"),
                     review_body("Test", None),
                     birthday_body("Test"), annual_body("Test")):
            self.assertNotIn("%", body)

    def test_no_name_falls_back_to_there(self):
        self.assertIn("Hi there,", review_body(None, None))
        self.assertIn("Hi there,", birthday_body(""))
        self.assertIn("Hi there,", annual_body(None))


if __name__ == "__main__":
    unittest.main()
