// lib/finance-store.ts — server-side storage helpers for Findle Finance.
//
// Every function filters by owner_id = the caller's id IN THE QUERY, so
// ownership is enforced here, not only in the route. The store uses the
// service-role client (server only, never in client components); RLS
// own-rows policies on finance_plans / finance_intro_requests are the
// second layer for JWT-carrying clients.
//
// The calculation snapshot is OPAQUE: this layer stores whatever JSON
// the finance engine produced (engineVersion / rulesVersion /
// calculatedAt / hash) without interpreting it. Never import the engine
// here, and never log financial values — no console output of inputs,
// snapshots or checklists anywhere in this file.

import { serviceRoleClient } from './supabase';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FinancePlan {
  id: string;
  owner_id: string;
  name: string;
  project_id: string | null;
  inputs: Record<string, unknown>;
  snapshot: Record<string, unknown> | null;
  checklist: unknown[];
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinancePlanCreate {
  name: string;
  project_id?: string | null;
  inputs: Record<string, unknown>;
  snapshot?: Record<string, unknown> | null;
  checklist?: unknown[];
}

export interface FinancePlanUpdate {
  name?: string;
  project_id?: string | null;
  inputs?: Record<string, unknown>;
  snapshot?: Record<string, unknown> | null;
  checklist?: unknown[];
}

// ---------------------------------------------------------------------------
// Validation (server-side; routes call these before touching the store)
// ---------------------------------------------------------------------------

export const MAX_PLAN_NAME_LENGTH = 120;
export const MAX_INPUTS_BYTES = 50 * 1024; // 50KB
export const MAX_SNAPSHOT_BYTES = 50 * 1024; // 50KB

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Plain object (not null, not an array) — the only accepted JSON shape. */
export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Reject negative money: no numeric value anywhere in the payload may be
 * negative. Buyer assumptions (prices, deposits, rates, percents) are
 * never legitimately negative, so a negative number is a bad or hostile
 * input, not a valid assumption. Deliberately value-blind: the message
 * never echoes the offending value.
 */
export function containsNegativeNumber(v: unknown, depth = 0): boolean {
  if (depth > 10) return false;
  if (typeof v === 'number') return Number.isFinite(v) && v < 0;
  if (Array.isArray(v)) return v.some((item) => containsNegativeNumber(item, depth + 1));
  if (isPlainObject(v)) {
    return Object.values(v).some((item) => containsNegativeNumber(item, depth + 1));
  }
  return false;
}

export function jsonByteLength(v: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(v) ?? '').length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * Validate a create/update payload. Returns an error string, or null when
 * the payload is acceptable. `partial` allows PATCH bodies that only carry
 * the fields being changed. Error strings are generic — they never echo
 * financial values back to the caller.
 */
export function validatePlanPayload(
  body: unknown,
  partial = false,
): string | null {
  if (!isPlainObject(body)) return 'Request body must be a JSON object.';
  if (!partial || body.name !== undefined) {
    if (typeof body.name !== 'string' || body.name.trim().length === 0) {
      return 'name is required.';
    }
    if (body.name.trim().length > MAX_PLAN_NAME_LENGTH) {
      return `name must be at most ${MAX_PLAN_NAME_LENGTH} characters.`;
    }
  }
  if (body.project_id !== undefined && body.project_id !== null) {
    if (typeof body.project_id !== 'string' || !UUID_RE.test(body.project_id)) {
      return 'project_id must be a project id or null.';
    }
  }
  if (!partial || body.inputs !== undefined) {
    if (!isPlainObject(body.inputs)) return 'inputs must be a JSON object.';
    if (jsonByteLength(body.inputs) > MAX_INPUTS_BYTES) {
      return 'inputs exceeds the 50KB limit.';
    }
    if (containsNegativeNumber(body.inputs)) {
      return 'inputs must not contain negative amounts.';
    }
    // §9: when the client stamps versioned snapshot metadata on the
    // inputs, it must be an object with a supported schema version.
    // Payloads without it (older clients) are still accepted.
    if (body.inputs.snapshotMeta !== undefined && body.inputs.snapshotMeta !== null) {
      if (!isPlainObject(body.inputs.snapshotMeta)) {
        return 'inputs.snapshotMeta must be an object.';
      }
      const v = (body.inputs.snapshotMeta as Record<string, unknown>).schemaVersion;
      if (v !== 1 && v !== 2) {
        return 'inputs.snapshotMeta.schemaVersion is not supported by this version — export the plan and re-save it from the current site.';
      }
    }
  }
  if (body.snapshot !== undefined && body.snapshot !== null) {
    if (!isPlainObject(body.snapshot)) return 'snapshot must be a JSON object or null.';
    if (jsonByteLength(body.snapshot) > MAX_SNAPSHOT_BYTES) {
      return 'snapshot exceeds the 50KB limit.';
    }
    if (containsNegativeNumber(body.snapshot)) {
      return 'snapshot must not contain negative amounts.';
    }
  }
  if (body.checklist !== undefined) {
    if (!Array.isArray(body.checklist)) return 'checklist must be an array.';
    if (jsonByteLength(body.checklist) > MAX_INPUTS_BYTES) {
      return 'checklist exceeds the 50KB limit.';
    }
  }
  if (body.idempotencyKey !== undefined && body.idempotencyKey !== null) {
    if (typeof body.idempotencyKey !== 'string' || body.idempotencyKey.length > 128) {
      return 'idempotencyKey must be a string of at most 128 characters.';
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

function storeClient() {
  const sb = serviceRoleClient();
  if (!sb) {
    throw new Error(
      'Finance storage unavailable: SUPABASE_SERVICE_ROLE_KEY is not configured.',
    );
  }
  return sb;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === '23505';
}

/** List the caller's own plans, newest first. */
export async function getFinancePlans(ownerId: string): Promise<FinancePlan[]> {
  const sb = storeClient();
  const { data, error } = await sb
    .from('finance_plans')
    .select('*')
    .eq('owner_id', ownerId)
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as FinancePlan[];
}

/** Fetch one of the caller's own plans; null when it is not theirs. */
export async function getFinancePlan(
  ownerId: string,
  id: string,
): Promise<FinancePlan | null> {
  if (!UUID_RE.test(id)) return null;
  const sb = storeClient();
  const { data, error } = await sb
    .from('finance_plans')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as FinancePlan | null;
}

/**
 * Create a plan for the caller. When idempotencyKey is supplied and a
 * plan already exists for this owner + key, the existing plan is
 * returned instead of creating a duplicate.
 */
export async function createFinancePlan(
  ownerId: string,
  data: FinancePlanCreate,
  idempotencyKey?: string | null,
): Promise<{ plan: FinancePlan; deduped: boolean }> {
  const sb = storeClient();
  if (idempotencyKey) {
    const { data: existing } = await sb
      .from('finance_plans')
      .select('*')
      .eq('owner_id', ownerId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();
    if (existing) return { plan: existing as FinancePlan, deduped: true };
  }
  const { data: created, error } = await sb
    .from('finance_plans')
    .insert({
      owner_id: ownerId,
      name: data.name.trim(),
      project_id: data.project_id ?? null,
      inputs: data.inputs,
      snapshot: data.snapshot ?? null,
      checklist: data.checklist ?? [],
      idempotency_key: idempotencyKey ?? null,
    })
    .select('*')
    .single();
  if (error) {
    // Race: two identical POSTs landing together hit the unique index.
    // Re-read and return the winner instead of failing the second call.
    if (idempotencyKey && isUniqueViolation(error)) {
      const { data: existing } = await sb
        .from('finance_plans')
        .select('*')
        .eq('owner_id', ownerId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (existing) return { plan: existing as FinancePlan, deduped: true };
    }
    throw error;
  }
  return { plan: created as FinancePlan, deduped: false };
}

/**
 * Update one of the caller's own plans. Returns null when the id is not
 * the caller's (routes answer 404, never 403, so existence is not leaked).
 */
export async function updateFinancePlan(
  ownerId: string,
  id: string,
  data: FinancePlanUpdate,
): Promise<FinancePlan | null> {
  if (!UUID_RE.test(id)) return null;
  const sb = storeClient();
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (data.name !== undefined) patch.name = data.name.trim();
  if (data.project_id !== undefined) patch.project_id = data.project_id;
  if (data.inputs !== undefined) patch.inputs = data.inputs;
  if (data.snapshot !== undefined) patch.snapshot = data.snapshot;
  if (data.checklist !== undefined) patch.checklist = data.checklist;
  const { data: updated, error } = await sb
    .from('finance_plans')
    .update(patch)
    .eq('owner_id', ownerId)
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return (updated ?? null) as FinancePlan | null;
}

/** Delete one of the caller's own plans. False when it is not theirs. */
export async function deleteFinancePlan(
  ownerId: string,
  id: string,
): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const sb = storeClient();
  const { data, error } = await sb
    .from('finance_plans')
    .delete()
    .eq('owner_id', ownerId)
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}
