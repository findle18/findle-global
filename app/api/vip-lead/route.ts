import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isValidPhoneNumber } from "libphonenumber-js";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";
import { validateEmail } from '@/lib/email-validation';
import { maybeSendAutoAck } from '@/lib/auto-ack';

// VIP lead intake — the server-side gate for VipModal (QA Stage 4
// follow-up: VIP modal consent gap, P1).
//
// The modal used to insert directly into `leads` from the browser with no
// consent step at all, so consent could be bypassed trivially. The modal
// now POSTs here instead. This route is the enforcement point:
//
//   * contactConsent (service contact) is REQUIRED — missing/false returns
//     400 and NO lead row is created.
//   * marketingConsent is a separate, unchecked-by-default optional flag.
//   * Both consents + a consent timestamp are stored on the lead row
//     (contact_consent / marketing_consent / consent_at, migration
//     20261105_vip_consent.sql) AND mirrored into `notes` as a
//     "Consent: ..." line, so the CRM detail view (which parses consent
//     from notes, app/admin/crm/page.tsx) shows it without needing to read
//     the new columns.
//   * Mirrors the Talk to Sam pattern (/api/service-request): same
//     wording, same 400 wording, same notes format, same 10/min rate limit.
//
// The insert uses the anon key (anon_insert_leads policy allows INSERT).
// No SELECT is performed, so no consent or lead data leaks back to the
// caller. OTP verification after signup is unchanged (VipModal still
// calls /api/otp/send + /api/otp/verify with the phone).

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
  );
}

function pickString(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

export async function POST(req: Request) {
  // P1-6: 10 submissions/min per IP (lead-spam brake, same as
  // /api/service-request).
  const rl = checkRateLimit(req, {
    limit: 10,
    windowMs: 60_000,
    keyPrefix: "api/vip-lead:post",
  });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const body = await req.json();
    const name = pickString(body?.name);
    const email = pickString(body?.email);
    const phone = pickString(body?.phone);
    const projectTitle = pickString(body?.projectTitle);
    const unitLabel = pickString(body?.unitLabel);
    const buyerTypeRaw = pickString(body?.buyerType);
    const contactConsent = body?.contactConsent === true;
    const marketingConsent = body?.marketingConsent === true;

    if (!name || !email || !projectTitle) {
      return NextResponse.json(
        { error: "Name, email and project are required" },
        { status: 400 }
      );
    }
    if (!validateEmail(email).ok) {
      return NextResponse.json(
        { error: "Please provide a valid email." },
        { status: 400 }
      );
    }
    if (phone && !isValidPhoneNumber(phone, "CA")) {
      return NextResponse.json(
        { error: "That phone number doesn't look valid — please check it." },
        { status: 400 }
      );
    }
    const buyerType =
      buyerTypeRaw === "END_USER" || buyerTypeRaw === "AGENT"
        ? buyerTypeRaw
        : "BUYER";
    if (!contactConsent) {
      return NextResponse.json(
        {
          error:
            "Service-contact permission is required to join the VIP list.",
        },
        { status: 400 }
      );
    }

    const consentAt = new Date().toISOString();
    const notes = [
      `VIP registration for ${projectTitle}${unitLabel ? ` — ${unitLabel}` : ''} (vip_modal).`,
      `Consent: service=yes (vip_modal, ${consentAt}); marketing=${
        marketingConsent ? "yes" : "no"
      }`,
    ].join("\n");

    const { error } = await anonClient()
      .from("leads")
      .insert({
        full_name: name,
        email,
        phone: phone || null,
        target_property: projectTitle,
        buyer_type: buyerType,
        source: "vip_modal",
        status: "New",
        stage: "New",
        contact_consent: true,
        marketing_consent: marketingConsent,
        consent_at: consentAt,
        notes,
      });
    if (error) throw error;

    // Auto-reply acknowledgement ONLY, default OFF (FINDLE_AUTO_ACK=1 +
    // relay endpoint; see lib/auto-ack.ts). Never throws, never changes
    // this response. NOTE: lead-notify.py already emails a VIP
    // confirmation — enabling this without adjusting that double-sends.
    await maybeSendAutoAck({ name, email, context: projectTitle });

    return NextResponse.json({ received: true });
  } catch (e: unknown) {
    console.error("VIP lead error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not save request" }, { status: 500 });
  }
}
