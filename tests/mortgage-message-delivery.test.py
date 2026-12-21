#!/usr/bin/env python3
"""Tests for mortgage_message_delivery.py — the send decision and the
test-row guard. Pure functions only; no network, no database, no
Meta calls. Run with: python3 tests/mortgage-message-delivery.test.py
"""
import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mortgage_message_delivery import decide_send, is_test_row, phone_key, twilio_config  # noqa: E402


class TestDecideSend(unittest.TestCase):
    def test_template_always_sends_as_template(self):
        # Outside the window, a template row still sends as the template.
        self.assertEqual(decide_send("template", False), "template")
        self.assertEqual(decide_send("template", True), "template")

    def test_freeform_inside_window_sends_as_text(self):
        for kind in ("first_reply", "qualification", "renewal_120",
                     "renewal_90", "renewal_60", "renewal_30", "manual"):
            self.assertEqual(decide_send(kind, True), "text")

    def test_freeform_outside_window_is_refused(self):
        # Never auto-fallback to a template: the broker must approve
        # the reactivation template explicitly.
        for kind in ("first_reply", "qualification", "renewal_120", "manual"):
            self.assertEqual(decide_send(kind, False), "window_closed")


class TestIsTestRow(unittest.TestCase):
    def test_example_domains_are_test_rows(self):
        for email in ("t@example.invalid", "t@example.com",
                      "t@example.org", "t@example.net"):
            self.assertTrue(is_test_row({"email": email, "first_name": "A", "last_name": "B"}))

    def test_real_domain_is_not(self):
        self.assertFalse(is_test_row(
            {"email": "nisha@example.ca", "first_name": "A", "last_name": "B"}))

    def test_test_name_prefix_is_test_row(self):
        self.assertTrue(is_test_row(
            {"email": "a@real.ca", "first_name": "Test", "last_name": "Renewal"}))

    def test_plain_client_is_not(self):
        self.assertFalse(is_test_row(
            {"email": "a@real.ca", "first_name": "Nidhi", "last_name": "Sharma"}))


class TestPhoneKey(unittest.TestCase):
    def test_last_10_digits(self):
        self.assertEqual(phone_key("+1 647-555-0100"), "6475550100")
        self.assertEqual(phone_key("16475550100"), "6475550100")
        self.assertEqual(phone_key("918287879899"), "8287879899")

    def test_short_or_missing_is_none(self):
        self.assertIsNone(phone_key("123"))
        self.assertIsNone(phone_key(None))
        self.assertIsNone(phone_key(""))


class TestTwilioConfig(unittest.TestCase):
    KEYS = ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN",
            "TWILIO_FROM_NUMBER", "TWILIO_PHONE_NUMBER")

    def setUp(self):
        self.saved = {k: os.environ.get(k) for k in self.KEYS}
        for k in self.KEYS:
            os.environ.pop(k, None)

    def tearDown(self):
        for k, v in self.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_missing_config_is_none(self):
        self.assertIsNone(twilio_config())

    def test_full_config(self):
        os.environ["TWILIO_ACCOUNT_SID"] = "AC123"
        os.environ["TWILIO_AUTH_TOKEN"] = "tok"
        os.environ["TWILIO_FROM_NUMBER"] = "+17372508034"
        self.assertEqual(twilio_config(),
                         {"sid": "AC123", "token": "tok",
                          "from": "+17372508034"})

    def test_partial_config_is_none(self):
        os.environ["TWILIO_ACCOUNT_SID"] = "AC123"
        os.environ["TWILIO_AUTH_TOKEN"] = "tok"
        self.assertIsNone(twilio_config())

    def test_phone_number_fallback(self):
        # The OTP route reads TWILIO_PHONE_NUMBER — accept it too.
        os.environ["TWILIO_ACCOUNT_SID"] = "AC123"
        os.environ["TWILIO_AUTH_TOKEN"] = "tok"
        os.environ["TWILIO_PHONE_NUMBER"] = "+17372508034"
        self.assertEqual(twilio_config()["from"], "+17372508034")


if __name__ == "__main__":
    unittest.main()
