import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { serviceRoleClient } from "../../../../lib/supabase";
import { processWaInstant } from "../../../../lib/whatsapp-instant-server";
import { simulateIntakeInbound } from "../../../../lib/team-whatsapp-intake";
import {
  parseWebhookPayload,
  payloadPhoneNumberId,
  shouldApplyStatus,
  phoneKey,
} from "../../../../lib/whatsapp-webhook";

// WhatsApp Cloud API webhook — Findle business number +1 437-432-0003.
//
// GET  : Meta verification handshake. Returns hub.challenge when
//        hub.mode=subscribe and hub.verify_token matches
//        WHATSAPP_WEBHOOK_VERIFY_TOKEN (set in Vercel env and in the
//        Meta app's webhook configuration — the two must agree).
// POST : Meta event notifications (field "messages"). Inbound messages
//        and outbound delivery statuses are stored in
//        public.whatsapp_messages (migration 20261123_whatsapp_inbox.sql)
//        via the service-role client — the table has no anon/authenticated
//        write policy, so this route is the only write path besides
//        server-side send logging. Rows are read by admins only
//        (/admin/whatsapp, RLS admin_read_whatsapp_messages).
//
// Inbound rows are matched to a CRM lead on a best-effort basis by
// last-10-digit phone comparison; unmatched rows keep lead_id null and
// still show in the inbox by wa_id / contact name.
//
// Signature check (Nov 29, 2026, free batch A6): when
// WHATSAPP_APP_SECRET is set in the server env, every POST must carry
// a valid X-Hub-Signature-256 (HMAC-SHA256 of the raw body, as Meta
// signs it); mismatches are rejected with 401 before any parsing or
// write. While the secret is unset the check is skipped and the route
// behaves exactly as before (phone-number-id check below remains the
// defence in depth) — set the secret to close the Nov 26 audit
// finding (unsigned POSTs accepted). Never log the secret.

// Returns true when the signature is valid, or when no app secret is
// configured (check skipped — see above). False on any mismatch.
function verifyWhatsAppSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET || "";
  if (!secret) return true;
  if (!signature || !signature.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const provided = signature.slice("sha256=".length);
  if (provided.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(provided, "utf8"), Buffer.from(expected, "utf8"));
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "";
  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

async function matchLeadId(
  sb: NonNullable<ReturnType<typeof serviceRoleClient>>,
  waId: string
): Promise<string | null> {
  const key = phoneKey(waId);
  if (!key) return null;
  const { data } = await sb
    .from("leads")
    .select("id, phone")
    .ilike("phone", `%${key}%`)
    .limit(5);
  if (!data) return null;
  for (const row of data as { id: string; phone: string | null }[]) {
    if (phoneKey(row.phone) === key) return row.id;
  }
  return null;
}

export async function POST(req: Request) {
  const sb = serviceRoleClient();
  if (!sb) {
    return NextResponse.json(
      { error: "Service-role key not configured" },
      { status: 503 }
    );
  }

  // Signature first (A6): the raw body is what Meta signed, so it is
  // read as text and verified before any JSON parsing or write.
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  if (!verifyWhatsAppSignature(rawBody, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const expectedPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
  if (expectedPhoneId) {
    const seen = payloadPhoneNumberId(payload);
    if (seen && seen !== expectedPhoneId) {
      // Event for a different number on the same app — accept and drop.
      return NextResponse.json({ ok: true, ignored: true });
    }
  }

  const { inbound, statuses } = parseWebhookPayload(payload);

  for (const row of inbound) {
    try {
      const leadId = await matchLeadId(sb, row.wa_id);
      const { error } = await sb.from("whatsapp_messages").upsert(
        {
          wa_message_id: row.wa_message_id,
          direction: row.direction,
          wa_id: row.wa_id,
          contact_name: row.contact_name,
          lead_id: leadId,
          body: row.body,
          message_type: row.message_type,
          status: row.status,
          wa_timestamp: row.wa_timestamp,
          raw: row,
        },
        { onConflict: "wa_message_id", ignoreDuplicates: true }
      );
      if (error) console.error("whatsapp webhook insert failed", error.message);
      else {
        // Instant auto-reply (dry-run unless double-gated live). Never
        // blocks the webhook ack; audit/idempotency inside the engine.
        try { await processWaInstant(sb, row, leadId); }
        catch (e) { console.error("whatsapp instant error", e); }
        // Phase 3 team-intake merge (preview branch): DRY-RUN audit only,
        // and only when explicitly enabled. Default off = production
        // behaviour unchanged. No DB write, no send, no env change here.
        if (process.env.WA_TEAM_INTAKE_DRY_RUN === "true") {
          try {
            const sim = simulateIntakeInbound(
              { id: row.wa_id, waId: row.wa_id, assignedAgentId: null,
                status: "unassigned", vertical: "realty", intakeStage: "greeting",
                consent: false, optedOut: false, isSpam: false,
                lastInboundAt: row.wa_timestamp },
              row.body || "", { inboundAt: row.wa_timestamp });
            console.info("team-intake dry-run audit", JSON.stringify(sim.audit));
          } catch (e) { console.error("team-intake dry-run error", e); }
        }
      }
    } catch (e) {
      console.error("whatsapp webhook inbound error", e);
    }
  }

  for (const st of statuses) {
    try {
      const { data: existing } = await sb
        .from("whatsapp_messages")
        .select("id, status")
        .eq("wa_message_id", st.wa_message_id)
        .maybeSingle();
      if (existing) {
        if (shouldApplyStatus(existing.status, st.status)) {
          await sb
            .from("whatsapp_messages")
            .update({ status: st.status })
            .eq("id", existing.id);
        }
      } else if (st.wa_id) {
        // Status for a message sent outside the site (e.g. via the API
        // from the assistant connector) — keep a minimal outbound row so
        // the thread shows the delivery state.
        await sb.from("whatsapp_messages").insert({
          wa_message_id: st.wa_message_id,
          direction: "out",
          wa_id: st.wa_id,
          status: st.status,
          wa_timestamp: st.wa_timestamp,
        });
      }
    } catch (e) {
      console.error("whatsapp webhook status error", e);
    }
  }

  return NextResponse.json({ ok: true, inbound: inbound.length, statuses: statuses.length });
}
