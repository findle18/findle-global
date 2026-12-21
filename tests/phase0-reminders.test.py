#!/usr/bin/env python3
"""Tests for the Phase 0 extension of crm_reminder.py — deal obligation
selection (deposits / condition / irrevocable / closing / tasks), paid
exclusion, inactive-deal exclusion, and email section formatting.
Run with: python3 tests/phase0-reminders.test.py
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from crm_reminder import select_obligations, format_obligations_section, format_email  # noqa: E402

TODAY = "2026-11-24"


def deal(**kw):
    row = {
        "id": "d1",
        "project_title": "Maya Towns",
        "status": "Conditional",
        "condition_deadline": None,
        "irrevocable_at": None,
        "closing_date": None,
    }
    row.update(kw)
    return row


def dep(**kw):
    row = {
        "id": "dep1",
        "deal_id": "d1",
        "label": "Deposit 2",
        "due_date": "2026-11-24",
        "amount_cents": 2500000,
        "paid_on": None,
        "paid_amount_cents": None,
    }
    row.update(kw)
    return row


def task(**kw):
    row = {
        "id": "t1",
        "title": "Send receipt to lawyer",
        "deal_id": None,
        "due_date": "2026-11-23",
        "done": False,
    }
    row.update(kw)
    return row


class TestSelectObligations(unittest.TestCase):
    def test_unpaid_deposit_due_today_included(self):
        obs = select_obligations([deal()], [dep()], [], TODAY)
        self.assertEqual(len(obs), 1)
        self.assertEqual(obs[0]["kind"], "Deposit")
        self.assertEqual(obs[0]["days"], 0)

    def test_future_deposit_excluded_paid_included_never(self):
        self.assertEqual(select_obligations([deal()], [dep(due_date="2026-11-25")], [], TODAY), [])
        self.assertEqual(select_obligations([deal()], [dep(paid_on="2026-11-20")], [], TODAY), [])
        self.assertEqual(
            select_obligations([deal()], [dep(paid_amount_cents=2500000)], [], TODAY), [])

    def test_partial_payment_still_due(self):
        obs = select_obligations([deal()], [dep(paid_amount_cents=1000000)], [], TODAY)
        self.assertEqual(len(obs), 1)

    def test_condition_and_irrevocable_due_included_closing_warns_7_days(self):
        d = deal(condition_deadline="2026-11-22", irrevocable_at="2026-11-24T23:59:00-05:00",
                 closing_date="2026-11-30")
        obs = select_obligations([d], [], [], TODAY)
        kinds = [o["kind"] for o in obs]
        self.assertEqual(kinds, ["Condition deadline", "Irrevocable deadline", "Closing"])
        self.assertEqual(obs[-1]["days"], 6)

    def test_closing_beyond_7_days_excluded(self):
        self.assertEqual(select_obligations([deal(closing_date="2026-12-15")], [], [], TODAY), [])

    def test_closed_deal_carries_nothing(self):
        d = deal(status="Closed", condition_deadline="2026-11-20")
        self.assertEqual(select_obligations([d], [dep(due_date="2026-11-20")], [], TODAY), [])

    def test_open_overdue_task_included_done_excluded(self):
        obs = select_obligations([], [], [task()], TODAY)
        self.assertEqual(len(obs), 1)
        self.assertEqual(obs[0]["days"], -1)
        self.assertEqual(select_obligations([], [], [task(done=True)], TODAY), [])


class TestFormatting(unittest.TestCase):
    def test_section_lines(self):
        obs = select_obligations([deal()], [dep()], [], TODAY)
        lines = format_obligations_section(obs, TODAY)
        text = "\n".join(lines)
        self.assertIn("Deal deadlines & tasks (1)", text)
        self.assertIn("Deposit 2 — $25,000", text)
        self.assertIn("due today", text)

    def test_format_email_without_obligations_matches_legacy_shape(self):
        subject, body = format_email([], TODAY)
        self.assertIn("0 follow-ups due", subject)
        self.assertNotIn("Deal deadlines", body)

    def test_format_email_obligations_only(self):
        obs = select_obligations([deal()], [dep()], [], TODAY)
        subject, body = format_email([], TODAY, obs)
        self.assertIn("1 deal/task deadline", subject)
        self.assertIn("Maya Towns", body)


if __name__ == "__main__":
    unittest.main()
