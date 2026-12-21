#!/usr/bin/env python3
"""Unit tests for weekly_digest.py — no mail is sent and no Supabase
call is made. Run: python3 tests/weekly_digest.test.py
"""
import os
import sys
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import weekly_digest as d

SERVICE_KEY = "test-service-key-for-unit-tests-only"
AGENT = {
    "id": "712b8571-700b-488b-b959-7c6ea4df9ee2",
    "handle": "samsharma",
    "display_name": "Sam Sharma",
    "tagline": "Pre-Con \u2022 Resale \u2022 Commercial",
    "avatar_url": "https://example.invalid/avatar.jpg",
}
FOLLOWER = "5e10b1ed-9b5d-4618-bfcc-45b60763877b"

POSTS = [
    {
        "id": "post-1",
        "body": "Buying a home comes with questions. You don't have to figure them out alone.",
        "media_url": "https://www.instagram.com/p/DgF5MbIE9e9/",
        "media_kind": "video",
        "project_slug": None,
        "project_title": None,
        "created_at": "2026-11-25T05:52:28.195204+00:00",
    },
    {
        "id": "post-2",
        "body": "Happy Gurupurab to all...",
        "media_url": None,
        "media_kind": "link",
        "project_slug": "maya-towns-brampton",
        "project_title": "Maya Towns",
        "created_at": "2026-11-25T06:15:09.723038+00:00",
    },
]


class TokenTest(unittest.TestCase):
    def test_round_trip(self):
        token = d.make_unsubscribe_token(SERVICE_KEY, FOLLOWER, AGENT["id"])
        self.assertEqual(
            d.verify_unsubscribe_token(SERVICE_KEY, token),
            (FOLLOWER, AGENT["id"]))

    def test_token_differs_per_pair(self):
        t1 = d.make_unsubscribe_token(SERVICE_KEY, FOLLOWER, AGENT["id"])
        t2 = d.make_unsubscribe_token(SERVICE_KEY, FOLLOWER, "other-agent-id")
        self.assertNotEqual(t1, t2)
        self.assertEqual(
            d.verify_unsubscribe_token(SERVICE_KEY, t2),
            (FOLLOWER, "other-agent-id"))

    def test_tampered_token_rejected(self):
        token = d.make_unsubscribe_token(SERVICE_KEY, FOLLOWER, AGENT["id"])
        bad = token[:-2] + ("AA" if token[-2:] != "AA" else "BB")
        self.assertIsNone(d.verify_unsubscribe_token(SERVICE_KEY, bad))

    def test_garbage_rejected(self):
        for bad in ("", "not-a-token", "aGVsbG8=", "::::"):
            self.assertIsNone(d.verify_unsubscribe_token(SERVICE_KEY, bad))

    def test_wrong_key_rejected(self):
        token = d.make_unsubscribe_token(SERVICE_KEY, FOLLOWER, AGENT["id"])
        self.assertIsNone(
            d.verify_unsubscribe_token("different-key", token))


class WeekStartTest(unittest.TestCase):
    def test_monday(self):
        # Wed 2026-11-25 -> Mon 2026-11-23
        self.assertEqual(d.week_start_for(date(2026, 11, 25)), date(2026, 11, 23))

    def test_sunday_rolls_back_to_monday(self):
        self.assertEqual(d.week_start_for(date(2026, 11, 29)), date(2026, 11, 23))

    def test_monday_is_itself(self):
        self.assertEqual(d.week_start_for(date(2026, 11, 23)), date(2026, 11, 23))


class EmailBuildTest(unittest.TestCase):
    def test_subject_and_content(self):
        subject, html, text = d.build_digest_email(
            AGENT, POSTS, FOLLOWER, SERVICE_KEY)
        self.assertEqual(subject, "Your weekly update from Sam Sharma on Findle")
        self.assertIn("Buying a home comes with questions", html)
        self.assertIn("Happy Gurupurab", html)
        self.assertIn("Buying a home comes with questions", text)
        self.assertIn("/agents/samsharma", html)
        self.assertIn("Maya Towns", html)
        self.assertIn("/projects/maya-towns-brampton", html)
        self.assertIn("Watch the video", html)
        self.assertIn("instagram.com/p/DgF5MbIE9e9", html)
        self.assertIn("/agents/unsubscribe?token=", html)
        self.assertIn("/agents/unsubscribe?token=", text)
        # Real post bodies only — no invented numbers or claims.
        self.assertNotIn("750", html)
        self.assertNotIn("795", html)

    def test_unsubscribe_token_in_email_verifies(self):
        _s, html, _t = d.build_digest_email(AGENT, POSTS, FOLLOWER, SERVICE_KEY)
        token = html.split("/agents/unsubscribe?token=")[1].split('"')[0]
        self.assertEqual(
            d.verify_unsubscribe_token(SERVICE_KEY, token),
            (FOLLOWER, AGENT["id"]))

    def test_html_escapes_post_body(self):
        nasty = dict(POSTS[0], body='<script>alert("x")</script> & "quotes"')
        _s, html, _t = d.build_digest_email(AGENT, [nasty], FOLLOWER, SERVICE_KEY)
        self.assertNotIn("<script>", html)
        self.assertIn("&lt;script&gt;", html)
        self.assertIn("&amp;", html)

    def test_forbidden_words_refused(self):
        for word in ("commission", "co-op", "coop"):
            bad = dict(POSTS[0], body=f"Great deal, 2.5% {word} inside!")
            with self.assertRaises(ValueError, msg=word):
                d.build_digest_email(AGENT, [bad], FOLLOWER, SERVICE_KEY)

    def test_forbidden_word_in_tagline_refused(self):
        bad_agent = dict(AGENT, tagline="Best commission rates in town")
        with self.assertRaises(ValueError):
            d.build_digest_email(bad_agent, POSTS, FOLLOWER, SERVICE_KEY)


class TestEmailTest(unittest.TestCase):
    def test_example_domains(self):
        for email in ("a@example.com", "b@example.invalid", "c@example.org"):
            self.assertTrue(d.is_test_email(email))
        self.assertFalse(d.is_test_email("real@gmail.com"))
        self.assertFalse(d.is_test_email(""))
        self.assertFalse(d.is_test_email("no-at-sign"))


if __name__ == "__main__":
    unittest.main()
