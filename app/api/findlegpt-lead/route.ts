import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isValidPhoneNumber } from "libphonenumber-js";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";
import { validateEmail } from "@/lib/email-validation";

// Guided FindleGPT lead intake (Sam, Dec 3, 2026). Mirrors
// /api/vip-lead: consent required server-side, anon insert, no
// SELECT back. Lead lands in `leads` with source findlegpt_guided
// and notified_at null, so the existing lead-notify.py cron alerts
// Sam (claim-first, exactly once). Synthetic probes are flagged
// is_test so they get no alert and stay out of CRM counts.
// No auto WhatsApp/email to the customer from here.
function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
  );
}
function pickString(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 200) : null;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: "api/findlegpt-lead:post" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const name = pickString(body?.name);
    const email = pickString(body?.email);
    const phone = pickString(body?.phone);
    const consent = body?.consent === true;
    // Optional marketing opt-in (Dec 11, 2026): separate from service
    // consent, unchecked by default in the widget, stored as given.
    const marketingConsent = body?.marketingConsent === true;
    if (!name || (!email && !phone)) {
      return NextResponse.json({ error: "Name plus phone or email are required" }, { status: 400 });
    }
    if (!consent) {
      return NextResponse.json({ error: "Consent is required so we can contact you." }, { status: 400 });
    }
    if (email && !validateEmail(email).ok) {
      return NextResponse.json({ error: "Please provide a valid email." }, { status: 400 });
    }
    if (phone && !isValidPhoneNumber(phone, "CA")) {
      return NextResponse.json({ error: "That phone number doesn't look valid — please check it." }, { status: 400 });
    }
    const a = (body?.answers && typeof body.answers === "object") ? body.answers : {};
    const projects = Array.isArray(body?.projects)
      ? body.projects.filter((p: unknown) => typeof p === "string").slice(0, 3) : [];
    const consentAt = new Date().toISOString();
    const isTest = /test|synthetic/i.test(name) ||
      /@(example\.com|resend\.dev)$/i.test(email || "");
    const notes = [
      "Guided FindleGPT qualifying flow (findlegpt_guided).",
      `City: ${pickString(a.city) || "—"} · Budget: ${pickString(a.budget) || "—"} · Home: ${pickString(a.typeBeds) || "—"}`,
      `Timeline: ${pickString(a.timeline) || "—"} · Pre-approval: ${pickString(a.preApproval) || "—"}`,
      projects.length ? `Pitched: ${projects.join("; ")}` : "Pitched: none",
      `Consent: service=yes (findlegpt_guided, ${consentAt}); marketing=${marketingConsent ? 'yes' : 'no'}`,
    ].join("\n");
    const { error } = await anonClient().from("leads").insert({
      full_name: name,
      email: email || null,
      phone: phone || null,
      target_property: projects[0] || null,
      buyer_type: "BUYER",
      source: "findlegpt_guided",
      status: "New",
      stage: "New",
      contact_consent: true,
      marketing_consent: marketingConsent,
      consent_at: consentAt,
      is_test: isTest,
      notes,
    });
    if (error) throw error;
    return NextResponse.json({ received: true });
  } catch (e: unknown) {
    console.error("FindleGPT lead error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not save request" }, { status: 500 });
  }
}
