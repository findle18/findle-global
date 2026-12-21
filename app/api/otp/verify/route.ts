import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { serviceRoleClient } from "../../../../lib/supabase";

// See app/api/otp/send/route.ts: service-role client only (P0-2). RLS on
// otp_codes denies anon SELECT/UPDATE, so verification cannot run on the
// anon key. Missing SUPABASE_SERVICE_ROLE_KEY → honest 503.

function hashCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

export async function POST(req: Request) {
  const supabase = serviceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Verification service not ready yet — please try again later." },
      { status: 503 }
    );
  }
  try {
    const { phone, code } = (await req.json()) as { phone?: string; code?: string };
    if (!phone || !code) {
      return NextResponse.json({ error: "Phone and code required" }, { status: 400 });
    }
    const normalized = phone.trim();

    const { data: rows } = await supabase
      .from("otp_codes")
      .select("id, code_hash, expires_at, attempts, verified")
      .eq("phone", normalized)
      .eq("verified", false)
      .order("created_at", { ascending: false })
      .limit(1);

    const row = rows?.[0];
    if (!row) {
      return NextResponse.json({ error: "No code found — request a new one." }, { status: 400 });
    }
    if (new Date(row.expires_at) < new Date()) {
      return NextResponse.json({ error: "Code expired — request a new one." }, { status: 400 });
    }
    if (row.attempts >= 5) {
      return NextResponse.json({ error: "Too many tries — request a new code." }, { status: 429 });
    }

    const a = Buffer.from(hashCode(code.trim()));
    const b = Buffer.from(row.code_hash);
    const match = a.length === b.length && timingSafeEqual(a, b);

    if (!match) {
      await supabase
        .from("otp_codes")
        .update({ attempts: row.attempts + 1 })
        .eq("id", row.id);
      return NextResponse.json({ error: "Wrong code — try again." }, { status: 400 });
    }

    await supabase.from("otp_codes").update({ verified: true }).eq("id", row.id);
    // Mark any leads with this phone as verified
    await supabase
      .from("leads")
      .update({ phone_verified: true })
      .eq("phone", normalized);

    return NextResponse.json({ verified: true });
  } catch (e: any) {
    console.error("OTP verify error:", e?.message || e);
    return NextResponse.json({ error: "Verification failed" }, { status: 500 });
  }
}
