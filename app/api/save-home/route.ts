import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseProjectId } from "../../../lib/project-resolver";

// All reads/writes go through the anon client carrying the caller's JWT, so
// Supabase RLS (own_saved_homes: auth.uid() = user_id, authenticated role)
// decides what a user can see. There is deliberately no service-role client
// here — one user must never read, write or delete another user's saves,
// including via this API.
function authedClient(req: Request) {
  const auth = req.headers.get("authorization") || "";
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    { global: { headers: { Authorization: auth } } }
  );
}

// Phase A (§4): canonicalize the id at the boundary. UUID forms
// (c21-<uuid> from directory cards, bare UUIDs from AI cards) are
// stored as the bare UUID, so the same project saved from two surfaces
// is ONE saved home (the upsert key is user_id + listing_id) instead
// of two rows. Slugs and demo ids pass through unchanged — a slug has
// no UUID to canonicalize to, and demo samples are a labelled
// namespace that My Move renders from its stored title. An id in no
// recognised form is rejected with the resolver's explanation.
function canonicalListingId(raw: unknown): { id: string | null; error: string | null } {
  const parsed = parseProjectId(typeof raw === "string" ? raw : null);
  if (parsed.kind === "unknown") return { id: null, error: parsed.reason ?? "Unknown project id." };
  return { id: parsed.bareUuid ?? parsed.raw, error: null };
}

// GET: return the authed user's saved_homes (RLS own-rows).
// Requires an Authorization: Bearer <access token> header; 401 otherwise.
export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth) {
    return NextResponse.json({ error: "Sign in to see your saved homes" }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data: user } = await sb.auth.getUser();
  if (!user?.user) {
    return NextResponse.json({ error: "Sign in to see your saved homes" }, { status: 401 });
  }
  const { data, error } = await sb
    .from("saved_homes")
    .select("id, listing_id, listing_title, source, created_at")
    .eq("user_id", user.user.id)
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json({ error: "Could not load saved homes" }, { status: 500 });
  }
  return NextResponse.json({ saved: data ?? [] });
}

// POST: save a home (body: { listingId, title, source }).
// With a valid token the save lands on the account (RLS own-rows, upsert on
// user_id + listing_id so re-saving never duplicates). Without a token the
// save is guest-only: nothing is stored server-side and the client keeps
// localStorage. A token that fails validation is a 401, never a silent
// guest save — the caller must not believe an account save happened.
export async function POST(req: Request) {
  try {
    const { listingId, title, source } = await req.json();
    if (!listingId) return NextResponse.json({ error: "listingId required" }, { status: 400 });
    const canonical = canonicalListingId(listingId);
    if (!canonical.id) return NextResponse.json({ error: canonical.error }, { status: 400 });

    const auth = req.headers.get("authorization");
    if (auth) {
      const sb = authedClient(req);
      const { data: user } = await sb.auth.getUser();
      if (!user?.user) {
        return NextResponse.json({ error: "Sign in to save to your account" }, { status: 401 });
      }
      const { error } = await sb.from("saved_homes").upsert(
        { user_id: user.user.id, listing_id: canonical.id, listing_title: title || null, source: source || "findle" },
        { onConflict: "user_id,listing_id" }
      );
      if (error) throw error;
      return NextResponse.json({ saved: true, scope: "account" });
    }
    // Guest: store nothing server-side; client keeps localStorage (already handled in UI)
    return NextResponse.json({ saved: true, scope: "guest" });
  } catch (e: any) {
    return NextResponse.json({ error: "Could not save" }, { status: 500 });
  }
}

// DELETE: remove (body: { listingId }). Account deletes require a valid
// token; guests remove from localStorage on the client instead.
export async function DELETE(req: Request) {
  try {
    const { listingId } = await req.json();
    const auth = req.headers.get("authorization");
    if (!auth) {
      return NextResponse.json({ error: "Sign in to remove a saved home" }, { status: 401 });
    }
    const sb = authedClient(req);
    const { data: user } = await sb.auth.getUser();
    if (!user?.user) {
      return NextResponse.json({ error: "Sign in to remove a saved home" }, { status: 401 });
    }
    if (!listingId) return NextResponse.json({ error: "listingId required" }, { status: 400 });
    const canonical = canonicalListingId(listingId);
    if (!canonical.id) return NextResponse.json({ error: canonical.error }, { status: 400 });
    const { error } = await sb
      .from("saved_homes")
      .delete()
      .eq("user_id", user.user.id)
      .eq("listing_id", canonical.id);
    if (error) throw error;
    return NextResponse.json({ removed: true });
  } catch {
    return NextResponse.json({ error: "Could not remove" }, { status: 500 });
  }
}
