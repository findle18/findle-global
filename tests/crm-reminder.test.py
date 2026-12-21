#!/usr/bin/env python3
"""Tests for crm_reminder.py — due/overdue selection, Closed exclusion,
50-cap, ordering, synthetic-row exclusion, email formatting.
Run with: python3 tests/crm-reminder.test.py
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from crm_reminder import select_due, format_email, REMINDER_CAP  # noqa: E402

TODAY = "2026-11-10"


def lead(**kw):
    row = {
        "id": "x",
        "full_name": "Test Lead",
        "email": "test@buyer-mail.ca",
        "phone": "9050000000",
        "target_property": "Test Project",
        "stage": "Contacted",
        "status": "Contacted",
        "next_action": "Call to confirm budget",
        "next_action_due": "2026-11-10",
        "created_at": "2026-11-09T10:00:00+00:00",
    }
    row.update(kw)
    return row


class TestSelectDue(unittest.TestCase):
    def test_due_today_and_overdue_included(self):
        rows = [lead(), lead(next_action_due="2026-11-09")]
        self.assertEqual(len(select_due(rows, TODAY)), 2)

    def test_future_due_excluded(self):
        rows = [lead(next_action_due="2026-11-11")]
        self.assertEqual(select_due(rows, TODAY), [])

    def test_no_due_date_excluded(self):
        rows = [lead(next_action_due=None)]
        self.assertEqual(select_due(rows, TODAY), [])

    def test_closed_stage_excluded(self):
        rows = [lead(stage="Closed")]
        self.assertEqual(select_due(rows, TODAY), [])

    def test_closed_status_excluded(self):
        rows = [lead(status="Closed")]
        self.assertEqual(select_due(rows, TODAY), [])

    def test_synthetic_test_rows_excluded(self):
        rows = [lead(email="contact-test-20261107a@example.invalid")]
        self.assertEqual(select_due(rows, TODAY), [])

    def test_cap_50_oldest_first(self):
        rows = [lead(next_action_due=f"2026-11-{d:02d}", created_at=f"2026-11-0{d}T00:00:00+00:00")
                for d in range(1, 10) for _ in range(7)]
        picked = select_due(rows, TODAY)
        self.assertEqual(len(picked), REMINDER_CAP)
        self.assertEqual(picked[0]["next_action_due"], "2026-11-01")
        dues = [r["next_action_due"] for r in picked]
        self.assertEqual(dues, sorted(dues))

    def test_empty_input(self):
        self.assertEqual(select_due([], TODAY), [])


class TestFormatEmail(unittest.TestCase):
    def test_subject_and_body(self):
        rows = [lead(), lead(next_action_due="2026-11-09", full_name="Overdue One")]
        subject, body = format_email(rows, TODAY)
        self.assertIn("2 follow-ups due", subject)
        self.assertIn("Test Lead", body)
        self.assertIn("Overdue One", body)
        self.assertIn("OVERDUE", body)
        self.assertIn("due today", body)
        self.assertIn("https://www.findle.global/crm", body)

    def test_singular_subject(self):
        subject, _ = format_email([lead()], TODAY)
        self.assertIn("1 follow-up due", subject)


if __name__ == "__main__":
    unittest.main()
