#!/usr/bin/env python3
"""Findle CRM Release 2 — one-off notes -> columns backfill.

Reads every row of public.leads, parses the labelled lines the Release 1
CRM stored inside the `notes` text field, and copies the parsed values into
the typed columns added by migration 006_crm_release_2.sql.

Uses the EXACT regexes from app/admin/crm/page.tsx (parseNextAction,
parseField, parseTask) so the backfill agrees with what the CRM displayed.

SAFETY (per the approved plan):
- The `notes` column is NEVER modified. Only the new columns are written.
- No lead row is ever deleted.
- Only columns with a parsed non-empty value are included in the UPDATE.
- Lines that look like labelled data but do not parse cleanly are flagged
  (lead id + line) and left untouched.
- --dry-run prints what WOULD change and writes nothing.

Usage: python3 crm-release-2/backfill.py [--dry-run]
"""
import json
import re
import subprocess
import sys

SB_API = "/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py"
PROJECT = "dtmgulknjiogxnrcutgl"
REPORT = "/home/hatch/workspace/findle-site/crm-release-2/backfill-report.json"

# --- Parsers: byte-for-byte mirrors of app/admin/crm/page.tsx -------------
NEXT_RE = re.compile(r"Next:\s*(.+?)(?:\s*[—–-]\s*by\s*(\d{4}-\d{2}-\d{2}))?\s*$", re.MULTILINE)
TASK_RE = re.compile(r"^\[Task\]\s*(.+)$", re.MULTILINE)


def parse_next_action(notes):
    if not notes:
        return "", ""
    matches = NEXT_RE.findall(notes)
    if not matches:
        return "", ""
    action, due = matches[-1]
    return action.strip(), due or ""


def parse_field(notes, label):
    if not notes:
        return ""
    m = re.search(r"^" + re.escape(label) + r":\s*(.+)$", notes, re.MULTILINE)
    return m.group(1).strip() if m else ""


def parse_task(notes):
    if not notes:
        return ""
    m = TASK_RE.search(notes)
    return m.group(1).strip() if m else ""


# label -> column
FIELD_COLUMNS = [
    ("Agent", "assigned_agent"),
    ("Budget", "budget"),
    ("Areas", "areas"),
    ("Financing", "financing"),
    ("Requested action", "requested_action"),
    ("Campaign", "campaign"),
]


def run_query(sql):
    payload = json.dumps({"query": sql})
    r = subprocess.run(
        ["python3", SB_API, "POST", f"/v1/projects/{PROJECT}/database/query", payload],
        capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError(f"sb_api failed rc={r.returncode}: {r.stderr[:500]}")
    out = r.stdout.strip()
    if not out:
        return []
    return json.loads(out)


def sql_str(v):
    return "'" + v.replace("'", "''") + "'"


def main():
    dry_run = "--dry-run" in sys.argv
    rows = run_query("SELECT id, full_name, email, notes FROM leads ORDER BY created_at")
    before_notes = {r["id"]: r.get("notes") for r in rows}

    report = {
        "total_leads": len(rows),
        "rows_updated": 0,
        "per_column": {},
        "flagged": [],
        "updated_ids": [],
    }
    updates = []  # (id, {col: value})

    for r in rows:
        notes = r.get("notes") or ""
        values = {}
        nxt, due = parse_next_action(notes)
        if nxt:
            values["next_action"] = nxt
        if due:
            values["next_action_due"] = due
        task = parse_task(notes)
        if task:
            values["follow_up_task"] = task
        for label, col in FIELD_COLUMNS:
            v = parse_field(notes, label)
            if v:
                values[col] = v

        # Flag lines that look like labelled data but parsed empty.
        for line in notes.split("\n"):
            s = line.strip()
            if not s:
                continue
            if re.match(r"^(Next|Agent|Budget|Areas|Financing|Requested action|Campaign):\s*$", s):
                report["flagged"].append({"id": r["id"], "line": s})
            if re.match(r"^\[Task\]\s*$", s):
                report["flagged"].append({"id": r["id"], "line": s})
            if re.match(r"^Next:\s*.+\s*[—–-]\s*by\s+\S+$", s) and not re.search(r"\d{4}-\d{2}-\d{2}$", s):
                report["flagged"].append({"id": r["id"], "line": s})

        if values:
            updates.append((r["id"], values))
            for col in values:
                report["per_column"][col] = report["per_column"].get(col, 0) + 1

    print(f"leads read: {len(rows)}")
    print(f"rows with parsed values: {len(updates)}")
    print(f"per-column counts: {json.dumps(report['per_column'])}")
    print(f"flagged unparseable lines: {len(report['flagged'])}")
    for f in report["flagged"]:
        print(f"  FLAG {f['id']}: {f['line'][:100]}")

    if dry_run:
        for lid, values in updates:
            print(f"  WOULD UPDATE {lid}: {json.dumps(values)[:200]}")
        print("dry run — nothing written")
        return 0

    for lid, values in updates:
        sets = ", ".join(f"{col} = {sql_str(v)}" for col, v in values.items())
        run_query(f"UPDATE leads SET {sets} WHERE id = '{lid}'")
        report["updated_ids"].append(lid)
    report["rows_updated"] = len(updates)

    # Verify: notes column untouched on every row.
    after = run_query("SELECT id, notes FROM leads ORDER BY created_at")
    changed = [r["id"] for r in after if before_notes.get(r["id"]) != r.get("notes")]
    report["notes_changed"] = changed
    if changed:
        print(f"ERROR: notes changed on {len(changed)} row(s): {changed}", file=sys.stderr)
        return 1
    print(f"updated {len(updates)} row(s); notes verified unchanged on all {len(after)} rows")

    with open(REPORT, "w") as f:
        json.dump(report, f, indent=2)
    print(f"report written to {REPORT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
