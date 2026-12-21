import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkRateLimit, rateLimitedResponse } from "../../../lib/rate-limit";
import { validateEmail } from '@/lib/email-validation';
import { maybeSendAutoAck } from '@/lib/auto-ack';
import { consentLedgerFields, insertWithConsentFallback, parseConsent } from '@/lib/consent-capture';

// Talk to a Findle Expert — service request intake (Release 1).
//
// Writes two rows for every accepted request:
//   1. service_requests — the client-visible request. A signed-in client
//      reads it back in My Move (GET below, RLS own-rows). Guests have no
//      account, so there is no client-visible copy for them.
//   2. leads — the agent task in Sam's CRM (source='talk_to_sam',
//      stage='Contact requested'). This is the row Sam works from.
//
// Production has NO SUPABASE_SERVICE_ROLE_KEY (verified 2026-11-05:
// Vercel env for findle-global holds only GEMINI_API_KEY, GROQ_API_KEY,
// NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_URL; same in
// .env.local). Guest service_requests rows ARE now stored without a key:
// QA Stage 3+4 added the narrow anon INSERT policy
// anon_insert_guest_service_requests (user_id IS NULL only) in
// supabase/migrations/20261105_security_rls_qa_stage34.sql, so a guest
// insert with the anon key succeeds and tracked=true. The duplicate guard
// below uses the SECURITY DEFINER function has_recent_service_request
// from the same migration, because the anon key has no SELECT policy on
// either table (P2-8). Admin reads of service_requests still need the
// service-role key via /api/admin/service-requests (P1-5); until Sam adds
// it, the CRM falls back to the mirrored lead notes.
//
// Consent: contactConsent (service contact) is REQUIRED — the form sends
// it as an explicit checkbox. marketingConsent is a separate, unchecked-
// by-default optional checkbox. Phase 2 (Dec 20, 2026): both flags +
// consent_at + ledger fields (source/text_version/channels/
// marketing_consent_at/implied_consent_until) are written as COLUMNS on
// BOTH service_requests and the leads row (previously leads carried
// consent in notes only). Ledger columns land with migration
// 20261220_security_phase2_consent.sql (not applied without Sam's go);
// insertWithConsentFallback retries without them until then, so no
// request breaks pre-migration. Notes mirror stays for CRM display.
//
// Duplicate guard: same email + request type within 24h, checked against
// service_requests AND leads (guests never land in service_requests, so
// the leads check is what guards them). 409, never a silent double-send.
//
// Valuation requests are requests for Sam only. No value, range, score
// or forecast is produced anywhere in this flow.
// Commercial requests keep business-sale data on its own line, distinct
// from lease/purchase space. Zoning / permitted use is never guaranteed.
// No rent figures are shown, so no net-rent vs additional-rent
// explanation is rendered.

const REQUEST_TYPES = [
  "showing",
  "consultation",
  "callback",
  "valuation",
  "commercial",
  "mortgage",
  // Phase C (§15 L04): VIP access — the header "Get VIP Access" link
  // lands on /talk-to-sam?type=vip. A VIP request asks for floor
  // plans, pricing and incentives for a project; it is not a booking.
  "vip",
] as const;

type RequestType = (typeof REQUEST_TYPES)[number];

const TYPE_LABELS: Record<RequestType, string> = {
  showing: "Showing request",
  consultation: "Buyer / seller consultation",
  callback: "Callback request",
  valuation: "Home valuation request",
  commercial: "Commercial space request",
  mortgage: "Mortgage help request",
  vip: "VIP access request",
};

// Whitelisted detail keys only — a crafted payload cannot smuggle
// extra fields into the stored record.
const DETAIL_KEYS = [
  "project",
  "propertyAddress",
  "areas",
  "budget",
  "timeline",
  "financingStage",
  "requestedAction",
  "campaign",
  "preferredDate",
  "preferredTime",
  "questions",
  "city",
  "propertyType",
  "bedrooms",
  "bathrooms",
  "sizeSqft",
  "commercialPurpose",
  "commercialUse",
  "commercialSize",
  "commercialLocation",
  "parkingLoading",
  "leaseOrPurchase",
  "businessDetails",
  "role",
] as const;

type Details = Partial<Record<(typeof DETAIL_KEYS)[number], string>>;

function pickDetails(raw: unknown): Details {
  const out: Details = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    for (const k of DETAIL_KEYS) {
      const v = rec[k];
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
  }
  return out;
}

function pickString(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

// Anon client: used for the leads insert (anon_insert_leads allows it)
// and for the guest service_requests attempt.
function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
  );
}

// Authed client (anon key + caller's JWT) so RLS own-rows applies.
function authedClient(req: Request) {
  const auth = req.headers.get("authorization") || "";
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    { global: { headers: { Authorization: auth } } }
  );
}

async function userIdFromHeader(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  try {
    const { data } = await authedClient(req).auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

// GET: return the signed-in user's own service_requests (RLS own-rows).
// Requires an Authorization: Bearer <access token> header; 401 otherwise.
export async function GET(req: Request) {
  // P1-6: 30 reads/min per IP.
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: "api/service-request:get" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = req.headers.get("authorization");
  if (!auth) {
    return NextResponse.json({ error: "Sign in to see your requests" }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data: user } = await sb.auth.getUser();
  if (!user?.user) {
    return NextResponse.json({ error: "Sign in to see your requests" }, { status: 401 });
  }
  const { data, error } = await sb
    .from("service_requests")
    .select("id, request_type, status, created_at, preferred_date, preferred_time, listing_titles")
    .eq("user_id", user.user.id)
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json({ error: "Could not load requests" }, { status: 500 });
  }
  return NextResponse.json({ requests: data ?? [] });
}

function buildLeadNotes(opts: {
  requestType: RequestType;
  name: string;
  details: Details;
  message: string | null;
  mapContextLine: string | null;
  marketingConsent: boolean;
  tracked: boolean;
  consentAt: string;
}): string {
  const d = opts.details;
  const lines: string[] = [];

  const summaryBits = [
    d.project ? `Property: ${d.project}` : null,
    d.propertyAddress ? `Address: ${d.propertyAddress}` : null,
    d.areas ? `Areas: ${d.areas}` : null,
    d.budget ? `Budget: ${d.budget}` : null,
    d.timeline ? `Timeline: ${d.timeline}` : null,
    d.requestedAction ? `Wants: ${d.requestedAction}` : null,
  ].filter(Boolean);
  lines.push(
    `[Request] ${TYPE_LABELS[opts.requestType]} from ${opts.name}` +
      (summaryBits.length ? ` — ${summaryBits.join(" · ")}` : "")
  );

  if (d.role) lines.push(`Role: ${d.role}`);

  if (d.project) lines.push(`Project: ${d.project}`);
  if (d.propertyAddress) lines.push(`Property: ${d.propertyAddress}`);
  if (d.areas) lines.push(`Areas: ${d.areas}`);
  if (d.budget) lines.push(`Budget: ${d.budget}`);
  if (d.timeline) lines.push(`Timeline: ${d.timeline}`);
  if (d.financingStage) lines.push(`Financing: ${d.financingStage}`);
  if (d.requestedAction) lines.push(`Requested action: ${d.requestedAction}`);
  if (d.campaign) lines.push(`Campaign: ${d.campaign}`);
  if (d.preferredDate || d.preferredTime) {
    lines.push(
      `Preferred: ${[d.preferredDate, d.preferredTime].filter(Boolean).join(" ")} (preferred only — not a confirmed booking)`
    );
  }
  if (d.questions) lines.push(`Questions: ${d.questions}`);

  if (opts.requestType === "valuation") {
    const bits = [
      d.city ? `City: ${d.city}` : null,
      d.propertyType ? `Type: ${d.propertyType}` : null,
      d.bedrooms ? `${d.bedrooms} bed` : null,
      d.bathrooms ? `${d.bathrooms} bath` : null,
      d.sizeSqft ? `${d.sizeSqft} sq ft` : null,
    ].filter(Boolean);
    if (bits.length) lines.push(`Valuation details: ${bits.join(" · ")} (Home Report: any range shown was asking-price based, not closed/market value)`);
  }

  if (opts.requestType === "commercial") {
    const bits = [
      d.commercialPurpose ? `Purpose: ${d.commercialPurpose}` : null,
      d.commercialUse ? `Use: ${d.commercialUse}` : null,
      d.commercialSize ? `Size: ${d.commercialSize}` : null,
      d.commercialLocation ? `Location: ${d.commercialLocation}` : null,
      d.parkingLoading ? `Parking/loading: ${d.parkingLoading}` : null,
      d.leaseOrPurchase ? `Mode: ${d.leaseOrPurchase}` : null,
    ].filter(Boolean);
    if (bits.length) lines.push(`Commercial: ${bits.join(" · ")}`);
    // Business-sale data stays on its own line, distinct from space leasing/buying.
    if (d.businessDetails) lines.push(`Business sale: ${d.businessDetails}`);
    lines.push("Zoning / permitted use: not guaranteed — must be verified before any decision.");
  }

  if (opts.message) lines.push(`Message: ${opts.message}`);
  if (opts.mapContextLine) lines.push(opts.mapContextLine);

  // The agent task: one follow-up task per request, visible in the CRM.
  const taskWhat = opts.details.requestedAction || opts.message || TYPE_LABELS[opts.requestType];
  lines.push(`[Task] Follow up: ${TYPE_LABELS[opts.requestType]} — ${taskWhat}`);

  lines.push(
    `Consent: service=yes (talk_to_sam, ${opts.consentAt}); marketing=${opts.marketingConsent ? "yes" : "no"}`
  );
  if (!opts.tracked) {
    lines.push(
      "Tracking: guest request — no client-visible request stored (sign-in required to track in My Move)."
    );
  }
  return lines.join("\n");
}

export async function POST(req: Request) {
  // P1-6: 10 submissions/min per IP (lead-spam brake, on top of the 24h
  // duplicate guard below).
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: "api/service-request:post" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const name = pickString(body?.name);
    const email = pickString(body?.email);
    const phone = pickString(body?.phone);
    const requestTypeRaw = pickString(body?.requestType);
    const message = pickString(body?.message);
    const details = pickDetails(body?.details);
    const { contactConsent, marketingConsent } = parseConsent(body);

    if (!name || !email || !requestTypeRaw) {
      return NextResponse.json({ error: "Name, email and request type are required" }, { status: 400 });
    }
    if (!validateEmail(email).ok) {
      return NextResponse.json({ error: "Please provide a valid email." }, { status: 400 });
    }
    if (!REQUEST_TYPES.includes(requestTypeRaw as RequestType)) {
      return NextResponse.json({ error: "Unknown request type." }, { status: 400 });
    }
    if (!contactConsent) {
      return NextResponse.json(
        { error: "Service-contact permission is required to send a request." },
        { status: 400 }
      );
    }
    const requestType = requestTypeRaw as RequestType;

    // Optional Explore map context (backward compatible): only the known
    // keys are kept, so a crafted payload cannot smuggle extra fields.
    // Stored on service_requests.map_context when that column exists;
    // otherwise the insert is retried without it and the context is still
    // preserved in the CRM lead notes below. No lead is ever created from
    // map exploration alone — this only runs on an explicit form submit.
    const rawCtx = body.map_context;
    let mapContext: Record<string, unknown> | null = null;
    if (rawCtx && typeof rawCtx === "object" && !Array.isArray(rawCtx)) {
      const pick = (k: string) => (rawCtx as Record<string, unknown>)[k];
      const lat = Number(pick("latitude"));
      const lng = Number(pick("longitude"));
      const radiusKm = Number(pick("radiusKm"));
      const cats = pick("categories");
      mapContext = {
        projectId: typeof pick("projectId") === "string" ? pick("projectId") : null,
        projectTitle: typeof pick("projectTitle") === "string" ? pick("projectTitle") : null,
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lng) ? lng : null,
        radiusKm: Number.isFinite(radiusKm) ? radiusKm : null,
        categories: Array.isArray(cats) ? cats.filter((c): c is string => typeof c === "string") : null,
        cta: typeof pick("cta") === "string" ? pick("cta") : null,
        source: "explore-neighbourhood",
      };
    }
    const mapContextLine = mapContext
      ? `[Explore map context] ${JSON.stringify(mapContext)}`
      : null;

    // Duplicate guard: same email + type within 24h, in service_requests
    // (signed-in) and in leads (guests never land in service_requests).
    // P2-8: the anon key has NO SELECT policy on either table, so the old
    // direct selects never fired. The SECURITY DEFINER function
    // has_recent_service_request (migration 20261105_security_rls) checks
    // both tables server-side and returns only a boolean. If the rpc
    // itself errors, fall back to the direct selects (best effort) rather
    // than failing the request.
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const anon = anonClient();
    let isDupe = false;
    const { data: rpcDupe, error: rpcError } = await anon.rpc(
      "has_recent_service_request",
      { p_email: email, p_request_type: requestType },
    );
    if (!rpcError && rpcDupe === true) {
      isDupe = true;
    } else if (rpcError) {
      const [srDupes, leadDupes] = await Promise.all([
        anon
          .from("service_requests")
          .select("id")
          .eq("email", email)
          .eq("request_type", requestType)
          .gte("created_at", dayAgo)
          .limit(1),
        anon
          .from("leads")
          .select("id")
          .eq("email", email)
          .eq("source", "talk_to_sam")
          .eq("buyer_type", requestType)
          .gte("created_at", dayAgo)
          .limit(1),
      ]);
      isDupe = Boolean(
        (srDupes.data && srDupes.data.length > 0) ||
          (leadDupes.data && leadDupes.data.length > 0),
      );
    }
    if (isDupe) {
      return NextResponse.json(
        { error: "You already sent this request in the last 24 hours — the Sales team has it." },
        { status: 409 }
      );
    }

    // Link the request to the signed-in client when an auth token is sent,
    // so they can read it back under RLS (own_service_requests). Guests
    // stay anonymous (user_id null).
    const userId = await userIdFromHeader(req);
    const consentNow = new Date();
    const consentAt = consentNow.toISOString();
    const ledger = consentLedgerFields({
      source: `service_request:${requestType}`,
      contactConsent,
      marketingConsent,
      hasPhone: Boolean(phone),
      now: consentNow,
    });

    const srRow = {
      user_id: userId,
      name,
      email,
      phone: phone || null,
      request_type: requestType,
      message: [message, details.questions ? `Questions: ${details.questions}` : null]
        .filter(Boolean)
        .join("\n") || null,
      preferred_date: details.preferredDate || null,
      preferred_time: details.preferredTime || null,
      listing_titles: details.project ? [details.project] : null,
      contact_consent: true,
      marketing_consent: marketingConsent,
      consent_at: consentAt,
      ...ledger,
      status: "received",
      ...(mapContext ? { map_context: mapContext } : {}),
    };

    // Signed-in callers insert with their own JWT (RLS own-rows allows
    // INSERT when user_id = auth.uid()) and read the id back. Guests use
    // the anon key; the anon_insert_guest_service_requests policy (P2-9)
    // allows INSERT with user_id NULL, so the guest row IS stored — but
    // the anon key has NO SELECT policy, so a `.select("id")` read-back
    // would fail with 42501 even though the row was inserted (PostgREST
    // applies the SELECT policy to RETURNING). Guests therefore insert
    // WITHOUT a select and are reported tracked=true with id null: the
    // row exists for Sam/admins, the guest simply cannot read it back.
    const srClient = userId ? authedClient(req) : anon;
    let srId: string | null = null;
    let tracked = false;
    const insertSr = async (row: Record<string, unknown>) => {
      if (userId) {
        return srClient.from("service_requests").insert(row).select("id").single();
      }
      const { error } = await srClient.from("service_requests").insert(row);
      return { data: null, error };
    };
    // Phase 2 ledger columns may not exist yet (migration pending):
    // retry once without them rather than dropping the request.
    const { data, error } = await insertWithConsentFallback(
      srRow as unknown as Record<string, unknown>,
      insertSr,
    );
    if (error) {
      const msg = String((error as { message?: string })?.message || "");
      // The map_context column does not exist yet (no migration has added
      // it): retry the same insert without it rather than dropping the lead.
      if (mapContext && /map_context/i.test(msg)) {
        const { map_context: _omit, ...rowWithoutCtx } = srRow as typeof srRow & {
          map_context?: unknown;
        };
        const retry = await insertWithConsentFallback(
          rowWithoutCtx as unknown as Record<string, unknown>,
          insertSr,
        );
        if (retry.error) {
          // Any other failure: the lead below is still the agent task.
          // Do not fail the whole request.
          if (userId) throw retry.error;
        } else {
          srId = userId ? (retry.data as { id: string } | null)?.id ?? null : null;
          tracked = true;
        }
      } else if (userId) {
        // Signed-in insert should always succeed under RLS — a failure
        // here is real, surface it.
        throw error;
      }
      // Insert failed: tracked stays false; the lead carries the request.
      // (tracked:false is now an exception path, not the normal guest path.)
    } else {
      srId = userId ? (data as { id: string } | null)?.id ?? null : null;
      tracked = true;
    }

    // CRM lead — the agent task Sam works from. Anon INSERT is allowed.
    const notes = buildLeadNotes({
      requestType,
      name,
      details,
      message,
      mapContextLine,
      marketingConsent,
      tracked,
      consentAt,
    });
    const targetProperty =
      details.project ||
      details.propertyAddress ||
      `Service request: ${requestType}`;
    // Phase 2: consent flags + timestamp + ledger as columns on the
    // lead itself (was notes-only). Fallback strips ledger columns
    // until the migration is applied; flags/consent_at exist already.
    const { error: leadError } = await insertWithConsentFallback(
      {
        full_name: name,
        email,
        phone: phone || null,
        target_property: targetProperty,
        buyer_type: requestType,
        source: "talk_to_sam",
        status: "New",
        stage: "Contact requested",
        intent: TYPE_LABELS[requestType],
        timeline: details.timeline || null,
        notes,
        contact_consent: true,
        marketing_consent: marketingConsent,
        consent_at: consentAt,
        ...ledger,
      },
      async (row) => {
        const { error } = await anon.from("leads").insert(row);
        return { error };
      },
    );
    if (leadError) throw leadError;

    // Auto-reply acknowledgement ONLY, default OFF (FINDLE_AUTO_ACK=1 +
    // relay endpoint; see lib/auto-ack.ts). Never throws, never changes
    // this response. NOTE: lead-notify.py already emails a confirmation
    // for new leads — enabling this without adjusting that double-sends.
    await maybeSendAutoAck({
      name,
      email,
      context: details.project || TYPE_LABELS[requestType],
    });

    return NextResponse.json({ received: true, id: srId, tracked });
  } catch (e: unknown) {
    console.error("Service request error:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not save request" }, { status: 500 });
  }
}
