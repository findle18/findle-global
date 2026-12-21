# Team WhatsApp Phase 4 — templates + quick replies (preview, Dec 15, 2026)

Sam approved all 5 template wordings + 8 quick replies as drafted
(Dec 15, 2026). Approval is **wording only** — nothing submitted to
Meta, nothing sends, production untouched, migration not applied.

## Implemented
- `lib/team-whatsapp-templates.ts` — exact approved wordings:
  `findle_followup_inquiry`, `findle_appointment_reminder`,
  `findle_next_step_reminder` (utility); `findle_price_update`,
  `findle_reactivation` (marketing, consent required, reactivation
  Findle-only). Status: `wording_approved_not_submitted`.
  8 quick replies (greeting/capture, consent, qualify, info gate,
  has-agent, showing times, price disclaimer, polite close).
- `supabase/migrations/20261215_team_whatsapp_phase4.sql` — additive
  `whatsapp_templates` + `whatsapp_quick_replies`, RLS team-read,
  seeded with approved wordings, `meta_status='not_submitted'`.
  NOT applied to production.
- `/crm/whatsapp-team` UI: closed 24h window → pick from approved
  templates only (marketing hidden without consent), variable inputs
  with live fill preview, send blocked while any variable is missing;
  open window → quick-reply chips insert into compose for human
  edit/approval. Send stays preview-only with PREVIEW ONLY tag.
- No finance template (Nidhi naming still Sam's). STOP blocks all,
  spam silent — compose offers nothing for either.

## Verified
- Tests 31/31 (25 prior + 6 Phase 4). TypeScript clean on new lib + page.
- Phone 390px standalone render: 0px overflow, 8 quick replies insert,
  closed/no-consent chat shows 3 utility templates and 0 marketing,
  variable fill preview correct, preview send shows PREVIEW ONLY tag.
  Screenshot: `docs/team-whatsapp-phase4-phone.png` (CRM auth gate not
  in harness; in-app it sits behind the CRM team gate).

## NOT done (each needs Sam's named go)
- Meta template submission (separate go; Meta assigns/confirms category).
- Phase 5 live enable; production migration; production deploy.
