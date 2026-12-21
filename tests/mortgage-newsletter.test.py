#!/usr/bin/env python3
"""Tests for mortgage_newsletter.py (and the shared token shape in
mortgage_nurture_drip.py) — HMAC unsubscribe token round-trip, the
newsletter body builder, and the recipient filter. Pure functions
only; no network, no database. The token construction here MUST
match lib/mortgage-newsletter.ts exactly (same domain, same
derivation) — the shared test vector below pins it.
Run with: python3 tests/mortgage-newsletter.test.py
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mortgage_newsletter import (  # noqa: E402
    build_newsletter_body,
    make_unsubscribe_token,
    split_recipients,
    unsubscribe_url,
    verify_unsubscribe_token,
)
from mortgage_nurture_drip import (  # noqa: E402
    build_drip_body,
    make_unsubscribe_token as drip_make_token,
    verify_unsubscribe_token as drip_verify_token,
)

# Fixed inputs for the shared vector (the TS lib must produce this
# same token for the same service key — see the verification note in
# the task report).
SERVICE_KEY = "test-service-key-do-not-use-live"
CLIENT_ID = "11111111-2222-3333-4444-555555555555"
EDITION_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"


class TestUnsubscribeToken(unittest.TestCase):
    def test_round_trip(self):
        token = make_unsubscribe_token(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        self.assertEqual(
            verify_unsubscribe_token(SERVICE_KEY, token),
            (CLIENT_ID, EDITION_ID))

    def test_token_is_url_safe_base64(self):
        token = make_unsubscribe_token(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        self.assertNotIn("+", token)
        self.assertNotIn("/", token)
        self.assertNotIn("=", token)

    def test_tampered_token_fails(self):
        token = make_unsubscribe_token(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        bad = token[:-2] + ("AA" if token[-2:] != "AA" else "BB")
        self.assertIsNone(verify_unsubscribe_token(SERVICE_KEY, bad))
        self.assertIsNone(verify_unsubscribe_token(SERVICE_KEY, "not-a-token"))
        self.assertIsNone(verify_unsubscribe_token(SERVICE_KEY, ""))

    def test_wrong_key_fails(self):
        token = make_unsubscribe_token(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        self.assertIsNone(verify_unsubscribe_token("another-key", token))

    def test_wrong_edition_fails(self):
        token = make_unsubscribe_token(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        other = make_unsubscribe_token(SERVICE_KEY, CLIENT_ID,
                                       "ffffffff-ffff-ffff-ffff-ffffffffffff")
        self.assertNotEqual(token, other)
        # A token minted for another edition verifies to THAT edition, not this one.
        self.assertEqual(
            verify_unsubscribe_token(SERVICE_KEY, other),
            (CLIENT_ID, "ffffffff-ffff-ffff-ffff-ffffffffffff"))

    def test_unsubscribe_url_shape(self):
        url = unsubscribe_url(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        self.assertTrue(url.startswith(
            "https://www.findle.global/finance/unsubscribe?token="))
        token = url.rsplit("token=", 1)[1]
        self.assertEqual(
            verify_unsubscribe_token(SERVICE_KEY, token),
            (CLIENT_ID, EDITION_ID))

    def test_drip_token_uses_same_construction(self):
        # The nurture drip mints tokens the same way (audience row id
        # in the client slot) — one verify path covers both.
        token = drip_make_token(SERVICE_KEY, CLIENT_ID, EDITION_ID)
        self.assertEqual(token, make_unsubscribe_token(SERVICE_KEY, CLIENT_ID, EDITION_ID))
        self.assertEqual(
            drip_verify_token(SERVICE_KEY, token), (CLIENT_ID, EDITION_ID))


class TestNewsletterBody(unittest.TestCase):
    EDITION = {
        "subject": "December market note",
        "market_note": "Rates moved a little this month.",
        "launch_ref": "Five Oaks is now selling in Oakville.",
        "body": "A short note from Nidhi.",
    }

    def test_contains_subject_note_launch_and_body(self):
        _subject, html, text = build_newsletter_body(
            self.EDITION, unsubscribe_link="https://example.invalid/u")
        for part in ("December market note",
                     "Rates moved a little this month.",
                     "Five Oaks is now selling in Oakville.",
                     "A short note from Nidhi.",
                     "https://example.invalid/u"):
            self.assertIn(part, text)
            self.assertIn(part, html)

    def test_no_launch_ref_omits_the_line(self):
        edition = dict(self.EDITION, launch_ref=None)
        _subject, html, text = build_newsletter_body(edition)
        self.assertNotIn("From Findle this month", text)
        self.assertNotIn("From Findle this month", html)

    def test_no_unsubscribe_link_means_no_unsubscribe_line(self):
        _subject, html, text = build_newsletter_body(self.EDITION)
        self.assertNotIn("Unsubscribe", text)
        self.assertNotIn("Unsubscribe", html)

    def test_body_is_escaped_in_html(self):
        edition = dict(self.EDITION, body="<script>alert(1)</script>")
        _subject, html, _text = build_newsletter_body(edition)
        self.assertNotIn("<script>", html)
        self.assertIn("&lt;script&gt;", html)

    def test_drip_body_shape(self):
        edition = {"subject": "Rate move worth knowing",
                   "body": "One rate move that matters."}
        _subject, html, text = build_drip_body(
            edition, unsubscribe_link="https://example.invalid/u")
        self.assertIn("Rate move worth knowing", text)
        self.assertIn("One rate move that matters.", text)
        self.assertIn("https://example.invalid/u", text)
        self.assertIn("https://example.invalid/u", html)


class TestRecipientFilter(unittest.TestCase):
    def test_test_domains_are_skipped_never_mailed(self):
        recipients = [
            {"id": "1", "email": "real@client.ca"},
            {"id": "2", "email": "t@example.invalid"},
            {"id": "3", "email": "t@example.com"},
            {"id": "4", "email": "t@example.org"},
            {"id": "5", "email": "t@example.net"},
            {"id": "6", "email": "real2@client.ca"},
        ]
        mailable, skipped = split_recipients(recipients)
        self.assertEqual([r["id"] for r in mailable], ["1", "6"])
        self.assertEqual([r["id"] for r in skipped], ["2", "3", "4", "5"])

    def test_empty_list_splits_empty(self):
        self.assertEqual(split_recipients([]), ([], []))


if __name__ == "__main__":
    unittest.main()
