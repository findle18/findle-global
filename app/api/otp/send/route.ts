import { NextResponse } from "next/server";
import { createHash, randomInt } from "crypto";
import { serviceRoleClient } from "../../../../lib/supabase";

// OTP send/verify (P0-2): otp_codes has RLS ON with anon INSERT only, so
// ALL reads/updates/deletes here go through the service-role client,
// which bypasses RLS. There is deliberately no anon-key fallback: with
// the anon key the rate-limit count SELECT and the stale-code DELETE
// would be RLS-denied and verification could never read a hash. When
// SUPABASE_SERVICE_ROLE_KEY is missing from the server env the route
// answers 503 honestly instead of pretending to send a code. Sam still
// needs to add that key (Vercel env) — and Twilio credentials — before
// OTP works in production.

function hashCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

async function sendSms(to: string, body: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID || "";
  const token = process.env.TWILIO_AUTH_TOKEN || "";
  const from = process.env.TWILIO_PHONE_NUMBER || "";
  if (!sid || !token || !from) {
    return { ok: false, reason: "twilio_not_configured" };
  }
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    }
  );
  if (!res.ok) {
    const t = await res.text();
    console.error("Twilio send failed:", t.slice(0, 200));
    return { ok: false, reason: "twilio_error" };
  }
  return { ok: true };
}

export async function POST(req: Request) {
  const supabase = serviceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "SMS service not ready yet — please try again later." },
      { status: 503 }
    );
  }
  try {
    const { phone } = (await req.json()) as { phone?: string };
    if (!phone || phone.replace(/\D/g, "").length < 10) {
      return NextResponse.json({ error: "Invalid phone number" }, { status: 400 });
    }
    const normalized = phone.trim();

    // Rate limit: max 3 codes per phone per hour
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const { count } = await supabase
      .from("otp_codes")
      .select("id", { count: "exact", head: true })
      .eq("phone", normalized)
      .gte("created_at", hourAgo);
    if ((count || 0) >= 3) {
      return NextResponse.json(
        { error: "Too many codes sent. Try again in an hour." },
        { status: 429 }
      );
    }

    const code = String(randomInt(100000, 999999));

    // Invalidate older unused codes for this phone
    await supabase
      .from("otp_codes")
      .delete()
      .eq("phone", normalized)
      .eq("verified", false);

    const { error } = await supabase.from("otp_codes").insert({
      phone: normalized,
      code_hash: hashCode(code),
    });
    if (error) throw error;

    const sms = await sendSms(
      normalized,
      `Your Findle verification code is ${code}. It expires in 10 minutes.`
    );
    if (!sms.ok) {
      return NextResponse.json(
        { error: "SMS service not ready yet — please try again later." },
        { status: 503 }
      );
    }
    return NextResponse.json({ sent: true });
  } catch (e: any) {
    console.error("OTP send error:", e?.message || e);
    return NextResponse.json({ error: "Could not send code" }, { status: 500 });
  }
}
