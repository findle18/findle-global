# Team WhatsApp Phase 3 — intake merged (preview, dry-run)

Sam approved Dec 15, 2026. Locked: assignment manual by Sam, agents
own chats only, Nidhi finance-only, Sam all. Production untouched:
migration still NOT applied, no env change, no sends, no charges.
Production instant dry-run behaviour unchanged (webhook hook below is
default-off).

## What merged
- `lib/team-whatsapp-intake.ts`: `simulateIntakeInbound` /
  `runIntakeSimulation` run the contact-first engine
  (`decideWaInstant`) inside the assigned conversation and return the
  updated conversation + draft + audit entry. `outboundSent` is
  always 0. `triageQueue` = unassigned, non-spam, Sam-only.
- `/crm/whatsapp-team`: intake stage badge + progress steps per chat,
  Sam-only triage queue, dry-run simulation button with audit lines.
- Webhook: optional audit-only hook behind
  `WA_TEAM_INTAKE_DRY_RUN=true` (default off; no DB write, no send).

## Synthetic audit proof (Dec 15, 2026 run, zero outbound)
| Case | Stage | Action | Info | Alert Sam | Outbound |
|---|---|---|---|---|---|
| New lead "Hi, saw a project" | greeting→capture | reply (capture ask) | blocked | no | 0 |
| Name + number + consent | capture→qualify | reply | blocked | no | 0 |
| City/budget/beds | qualify→info | reply | allowed | no | 0 |
| Refuse capture | →draft_alert | draft_alert | blocked | yes | 0 |
| Has own agent | →draft_alert | draft_alert | blocked | yes | 0 |
| STOP | →done, closed | skip + suppress | blocked | no | 0 |
| Spam | stays greeting, flagged | silent | blocked | no | 0 |
| Closed 24h window | →draft_alert | draft_alert | blocked | yes | 0 |

## Not done
Phase 4 templates/quick replies (wording needs Sam's approval before
any Meta submission), Phase 5 live enable, production migration and
deploy — each needs Sam's named go.
