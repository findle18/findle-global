#!/usr/bin/env python3
"""Tests for mortgage_renewal_generator.py — threshold windows, the
30-day reply rule, and renewal copy. Pure functions only; no network,
no database. Run with: python3 tests/mortgage-renewal-generator.test.py
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mortgage_renewal_generator import (  # noqa: E402
    format_day,
    has_recent_reply,
    renewal_body,
    thresholds_for,
)


class TestThresholds(unittest.TestCase):
    def kinds(self, days):
        return [t[2] for t in thresholds_for(days)]

    def test_120_window(self):
        # 90 < days <= 120 fires the 120 threshold only.
        self.assertEqual(self.kinds(120), ["renewal_120"])
        self.assertEqual(self.kinds(100), ["renewal_120"])
        self.assertEqual(self.kinds(91), ["renewal_120"])

    def test_each_window_fires_once(self):
        self.assertEqual(self.kinds(90), ["renewal_90"])
        self.assertEqual(self.kinds(75), ["renewal_90"])
        self.assertEqual(self.kinds(60), ["renewal_60"])
        self.assertEqual(self.kinds(45), ["renewal_60"])
        self.assertEqual(self.kinds(30), ["renewal_30"])
        self.assertEqual(self.kinds(10), ["renewal_30"])
        self.assertEqual(self.kinds(0), ["renewal_30"])

    def test_no_threshold_outside_windows(self):
        # Beyond 120 days nothing fires; negative days never reach here
        # (main() reports overdue separately).
        self.assertEqual(self.kinds(121), [])
        self.assertEqual(self.kinds(200), [])

    def test_first_seen_late_gets_current_window_only(self):
        # A client first seen at 85 days gets the 90 task, not the 120.
        self.assertEqual(self.kinds(85), ["renewal_90"])
        self.assertNotIn("renewal_120", self.kinds(85))


class TestRecentReply(unittest.TestCase):
    CUTOFF = "2026-09-02T00:00:00+00:00"

    def test_match_by_last_10_digits(self):
        rows = [{"wa_id": "16475550100", "wa_timestamp": "2026-11-15T10:00:00+00:00"}]
        self.assertTrue(has_recent_reply(rows, "+1 647-555-0100", self.CUTOFF))

    def test_other_number_does_not_match(self):
        rows = [{"wa_id": "16475559999", "wa_timestamp": "2026-11-15T10:00:00+00:00"}]
        self.assertFalse(has_recent_reply(rows, "+1 647-555-0100", self.CUTOFF))

    def test_old_reply_does_not_count(self):
        rows = [{"wa_id": "16475550100", "wa_timestamp": "2026-08-01T10:00:00+00:00"}]
        self.assertFalse(has_recent_reply(rows, "+1 647-555-0100", self.CUTOFF))

    def test_no_phone_means_no_reply(self):
        rows = [{"wa_id": "16475550100", "wa_timestamp": "2026-11-15T10:00:00+00:00"}]
        self.assertFalse(has_recent_reply(rows, None, self.CUTOFF))
        self.assertFalse(has_recent_reply(rows, "", self.CUTOFF))

    def test_empty_inbox(self):
        self.assertFalse(has_recent_reply([], "+1 647-555-0100", self.CUTOFF))


class TestRenewalBody(unittest.TestCase):
    def test_all_thresholds_name_date_and_lender(self):
        for days in (120, 90, 60, 30):
            body = renewal_body("Test", "2027-03-11", "Sample Lender", days)
            self.assertIn("Mar 11, 2027", body)
            self.assertIn("Sample Lender", body)
            self.assertIn("Nidhi from Findle Finance", body)
            self.assertNotIn("%", body)

    def test_no_lender_reads_naturally(self):
        body = renewal_body("Test", "2027-03-11", None, 90)
        self.assertIn("Your renewal is about 3 months away", body)
        self.assertNotIn("undefined", body)
        self.assertNotIn("None", body)

    def test_format_day(self):
        self.assertEqual(format_day("2027-03-11"), "Mar 11, 2027")
        self.assertEqual(format_day("2026-12-01"), "Dec 1, 2026")


if __name__ == "__main__":
    unittest.main()
