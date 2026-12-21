# Team WhatsApp Inbox — Phase 1 (data + roles, preview)

Dec 15, 2026. Branch `feat/team-whatsapp-phase1-2026-12-15` off
production head `efa4d9e`. Production untouched: migration NOT
applied, no sends, no templates submitted, no charges.

## One system, not two (merge design)
The contact-first intake flow runs inside the assigned conversation:
- A new inbound creates/finds the `whatsapp_conversations` row
  (status `unassigned`, intake_stage `greeting`) and queues for
  Sam/triage. Assignment (Phase 1: Sam manual) sets the owner.
- Intake stages live on the conversation: greeting -> capture ->
  consent -> qualify -> info. Listings/info only after consent +
  qualify. Refuse/has-agent -> `draft_alert`: draft + alert to Sam,
  no info sent.
- The assigned agent sees the chat with its intake stage; internal
  notes/@mentions (`whatsapp_notes`) are never sent to the client.
- Gates unchanged: spam silent (`is_spam`), STOP blocks compose
  (`opted_out`), closed 24h window (`last_inbound_at`) = approved
  template only, every reply supervised draft-approve.

## Roles (RLS + lib/team-whatsapp.ts mirror)
Owner (Sam) all; broker (Nidhi) finance/both only; agent own
assigned non-finance only. Unassigned queue is owner-only by
default until Sam decides team-visible queue vs own-only.

## Not in Phase 1
Phase 2 inbox UI in /crm/unified, Phase 3 intake wiring to webhook,
Phase 4 templates/quick replies (Sam approves wording first),
Phase 5 live enable + production migration — each needs Sam's go.

## Sam decisions still open
1. Assignment: manual by Sam, or round-robin with Sam override?
2. Agent visibility: own chats only (current), or team-visible
   unassigned queue?
3. Which quick-reply/template wordings to approve first?
