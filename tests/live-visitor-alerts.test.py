import importlib.util
import pathlib
import unittest
from datetime import datetime, timedelta, timezone

spec = importlib.util.spec_from_file_location(
    "live_visitor_alerts",
    pathlib.Path(__file__).resolve().parents[1] / "live_visitor_alerts.py",
)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class LiveVisitorAlertsTest(unittest.TestCase):
    def test_subject_from_body(self):
        body = "Synthetic Buyer is on findle.global now.\nActivity: Search"
        self.assertEqual(mod.subject_for(body), "Live on Findle: Synthetic Buyer")
        self.assertEqual(mod.subject_for(""), "Live on Findle: Known lead")

    def test_stale_rows_expire_instead_of_sending(self):
        now = datetime(2026, 12, 4, 4, 30, tzinfo=timezone.utc)
        fresh = (now - timedelta(minutes=10)).isoformat()
        stale = (now - timedelta(hours=3)).isoformat()
        self.assertFalse(mod.is_stale(fresh, now))
        self.assertTrue(mod.is_stale(stale, now))
        self.assertTrue(mod.is_stale("not-a-date", now))


if __name__ == "__main__":
    unittest.main()
