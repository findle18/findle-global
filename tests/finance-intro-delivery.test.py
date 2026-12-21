#!/usr/bin/env python3
"""Unit tests for finance-intro-delivery.py — no mail is sent and no
Supabase call is made. Run: python3 tests/finance-intro-delivery.test.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import finance_intro_delivery as d


def base_row(**overrides):
    row = {
        "id": "00000000-0000-0000-0000-000000000001",
        "submission_id": "test-sub-001",
        "contact_name": "Test Person",
        "contact_email": "test@example.invalid",
        "contact_phone": "555-010-0000",
        "service": "Purchase",
        "property_type": "residential",
        "contact_consent": True,
        "marketing_consent": False,
        "consent_at": "2026-11-06T16:00:00+00:00",
        "consent_version": "v1",
        "disclosure_version": "mortgage-alliance-v1",
        "status": "received",
        "created_at": "2026-11-06T16:00:00+00:00",
    }
    row.update(overrides)
    return row


class TestPayloadBuilder(unittest.TestCase):
    def test_payload_contains_only_permitted_fields(self):
        subject, body, _ = d.build_intro_email(base_row())
        for allowed in [
            "Test Person", "test@example.invalid", "555-010-0000",
            "Purchase", "residential", "2026-11-06T16:00:00+00:00",
            "mortgage-alliance-v1", "v1", "test-sub-001",
        ]:
            self.assertIn(allowed, body)
        # Nothing outside the allowlist: no ids, no financial values,
        # no plan/chat content.
        for banned in [
            "owner_id", "plan_id", "00000000-0000-0000-0000-000000000001",
            "$", "down payment", "monthly", "interest rate",
            "purchase price", "chat transcript",
        ]:
            self.assertNotIn(banned, subject + "\n" + body)
        # The disclaimer sentence itself names what is NOT shared; that
        # wording is permitted, so check it explicitly instead.
        self.assertIn("no financial details, scenarios or chat history", body)

    def test_test_row_gets_test_subject_and_first_line(self):
        subject, body, is_test = d.build_intro_email(base_row())
        self.assertTrue(is_test)
        self.assertTrue(subject.startswith("[TEST]"))
        self.assertIn("please ignore", subject.lower())
        self.assertEqual(body.split("\n")[0], "TEST — please ignore this message.")

    def test_real_row_has_no_test_marking(self):
        subject, body, is_test = d.build_intro_email(
            base_row(contact_name="Jane Buyer", contact_email="jane@realmail.ca"))
        self.assertFalse(is_test)
        self.assertNotIn("[TEST]", subject)
        self.assertNotIn("TEST — please ignore", body)

    def test_missing_email_raises_and_never_sends(self):
        with self.assertRaises(ValueError):
            d.build_intro_email(base_row(contact_email=""))
        with self.assertRaises(ValueError):
            d.build_intro_email(base_row(contact_name="  "))


class TestProcessLoop(unittest.TestCase):
    def run_loop(self, rows, send_ok=True):
        sent = []
        patched = {}

        def send_fn(subject, body):
            sent.append((subject, body))
            return (send_ok, "" if send_ok else "smtp boom")

        def patch_fn(sid, patch):
            patched[sid] = patch
            return True

        outcome = d.process_pending_rows(rows, send_fn, patch_fn, "2026-11-06T16:30:00+00:00")
        return outcome, sent, patched

    def test_skips_already_delivered_and_failed_rows(self):
        rows = [
            base_row(submission_id="s-delivered", status="delivered"),
            base_row(submission_id="s-failed", status="failed"),
        ]
        outcome, sent, patched = self.run_loop(rows)
        self.assertEqual(outcome["skipped"], ["s-delivered", "s-failed"])
        self.assertEqual(sent, [])
        self.assertEqual(patched, {})

    def test_success_marks_delivered_with_timestamp(self):
        outcome, sent, patched = self.run_loop([base_row()])
        self.assertEqual(outcome["delivered"], ["test-sub-001"])
        self.assertEqual(len(sent), 1)
        self.assertEqual(patched["test-sub-001"]["status"], "delivered")
        self.assertEqual(patched["test-sub-001"]["delivered_at"], "2026-11-06T16:30:00+00:00")
        self.assertIsNone(patched["test-sub-001"]["delivery_error"])

    def test_send_failure_marks_failed_with_error(self):
        outcome, sent, patched = self.run_loop([base_row()], send_ok=False)
        self.assertEqual(outcome["failed"], ["test-sub-001"])
        self.assertEqual(len(sent), 1)  # one attempt was made
        self.assertEqual(patched["test-sub-001"]["status"], "failed")
        self.assertIn("smtp boom", patched["test-sub-001"]["delivery_error"])

    def test_invalid_row_marks_failed_without_sending(self):
        outcome, sent, patched = self.run_loop([base_row(contact_email="")])
        self.assertEqual(outcome["failed"], ["test-sub-001"])
        self.assertEqual(sent, [])
        self.assertEqual(patched["test-sub-001"]["status"], "failed")
        self.assertIn("missing contact email", patched["test-sub-001"]["delivery_error"])

    def test_send_exception_marks_failed_with_unknown_state_note(self):
        # The Gmail CLI can time out AFTER Gmail accepted the send, so a
        # raising send must never leave the row 'received' (auto re-send
        # risk) — it is marked failed with an explicit verify-in-Sent note.
        sent = []
        patched = {}

        def raising_send(subject, body):
            sent.append(subject)
            raise TimeoutError("timed out after 120 seconds")

        def patch_fn(sid, patch):
            patched[sid] = patch
            return True

        outcome = d.process_pending_rows(
            [base_row()], raising_send, patch_fn, "2026-11-06T16:30:00+00:00")
        self.assertEqual(outcome["failed"], ["test-sub-001"])
        self.assertEqual(patched["test-sub-001"]["status"], "failed")
        self.assertIn("verify in Sent before resending",
                      patched["test-sub-001"]["delivery_error"])

    def test_one_email_per_received_row(self):
        rows = [base_row(submission_id=f"s-{i}") for i in range(3)]
        outcome, sent, _ = self.run_loop(rows)
        self.assertEqual(len(sent), 3)
        self.assertEqual(len(outcome["delivered"]), 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
