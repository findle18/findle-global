# Phase 0 — MLS saved-search alerts (Dec 16, 2026)

**ON since Dec 16, 2026** (Sam's go): env gates set in Vercel
Production, Vercel Cron every 30 min (vercel.json). Kill switch:
set ALERTS_SENDING_ENABLED=false.

## What it does
- Signup with explicit consent + frequency choice (daily digest default,
  or instant) at `/wahi-alternative#alerts` → `POST /api/mls-alerts`.
- Runner (`lib/mls-alerts-server.ts`) detects, against fresh IDX active
  listings only: **new** matches, **price drops** (strict decrease), and
  homes **no longer active** (generic sign-in line only — sold/VOW detail
  is never read or emailed).
- Consent, unsubscribe status, and marketing suppression are re-checked
  at send time. Spam/synthetic addresses are silent. One-click
  unsubscribe: `/api/mls-alerts/unsubscribe` (GET + RFC 8058 POST).
- Cron endpoint: `POST /api/cron/mls-alerts`, Bearer `CRON_SECRET` or
  `MKT_CRON_SECRET`. `GET ?status=1` returns gate status; plain `GET` runs (Vercel Cron). `POST {"dryRun":true}`
  forces dry-run. With any gate off, every run is dry-run (no writes,
  no sends). First gates-on run seeds snapshots and sends nothing.

## How Sam turns it ON (in order)
1. Apply `supabase/migrations/20261216_phase0_alerts.sql` (additive).
2. Deploy this branch (separate go).
3. Confirm env in Vercel Production: `RESEND_API_KEY`,
   `MKT_CASL_MAILING_ADDRESS` (Sam-confirmed legal address),
   `CRON_SECRET` (or reuse `MKT_CRON_SECRET`).
4. Sam says alerts ON → set `ALERTS_SENDING_ENABLED=true`,
   `MKT_AUTOMATION_ENABLED=true`, `MKT_EMAIL_ENABLED=true`.
5. Add an approved schedule POSTing to `/api/cron/mls-alerts`
   (e.g. every 15–60 min; instant is bounded by this + the ~6h MLS sync;
   daily digests self-throttle to one per ~20h).
6. Verify: `GET /api/cron/mls-alerts` shows `sendingEnabled:true`;
   first POST seeds; second POST sends due digests.

To turn OFF instantly: set `ALERTS_SENDING_ENABLED=false` (or remove it).

## Limitations
- Pre-construction saved searches (`/alerts`, `phase_b_alerts.py`) are a
  separate system and remain manual/dry-run — not covered here.
- `/mls` watch copy fixed in Phase 0 integration: sold prices are
  members-only, never emailed, and email alerts start once sending is on.
- Legacy snapshots lack beds/type until the first refresh, so
  beds/type-filtered "gone" events fail closed (may be missed once).
- Send-time re-check reloads alerts per email; fine at current scale,
  optimize before large subscriber counts.
