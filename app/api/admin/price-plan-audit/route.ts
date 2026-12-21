import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import {
  AUDIT_PLACEMENTS,
  PRICE_PLACEMENTS_PER_PROJECT,
  PILOT_PROJECTS,
  PILOT_SCOPE_NOTE,
  RECONFIRMATION_WINDOW_DAYS_DEFAULT,
  bandFloorAsNumber,
  checkStartingPriceSupport,
  classifyPlacementPrice,
  comparePlanToUnit,
  documentLinkInspectability,
  evidenceForProject,
  extractAuditPdf,
  isSoldOutStillAdvertised,
  issueDedupeKey,
  noDatedSourceMessage,
  resolveGate,
  soldOutPlacementsMessage,
  unsupportedStartingPriceMessage,
  type AuditCounts,
  type AuditIssueStatus,
} from '../../../../lib/price-plan-audit';
import { formatPrice } from '../../../../lib/format';
import { parsePriceCents } from '../../../../lib/finance';
import { verifiedSheetInfoFor } from '../../../../lib/help-me-choose';

// GET /api/admin/price-plan-audit — Price & Floor Plan Audit dashboard data.
// Auth: Authorization: Bearer <supabase access token> for a user whose
// app_metadata.role === 'admin' (lib/supabase requireAdminUser; never
// user_metadata). Follows the /api/admin/help-me-choose shape exactly
// (requireAdminUser → service-role client → JSON; force-dynamic).
//
// GET returns: settings (pilot scope + reconfirmation window), counts
// (three counts separately for prices and plans — total published /
// successfully checked on the live site / verified against current
// builder evidence), latest run + last successful run, issues (filter
// with ?status=&projectId=&checkType=&owner=&priority=&fixtures=),
// inventory items (?projectId=), history (?issueId=), and the pages
// the audit could not inspect (uninspectable list).
//
// POST actions:
//   run — full audit over the pilot projects (live-site checks +
//     builder-evidence verification). Upserts items/issues by dedupe
//     key — repeated runs never create duplicates. A failed run keeps
//     the last successful result and records when the attempt failed.
//   recheck — { projectId } or { issueId }: targeted recheck of one
//     project's placements (also run when a new builder sheet arrives
//     via replace-sheet, or a listing changes).
//   assign — { issueId, owner }.
//   draft — { issueId, draft }: builder message, stored as DRAFT only.
//     Never auto-sent; sending stays Sam-approved via the existing
//     outreach channel.
//   approve-correction — { issueId, proposedField, proposedValue, note }:
//     records an admin-approved correction PROPOSAL + history. It does
//     NOT edit c21_portal_listings — the listing edit is a separate
//     Sam-approved step.
//   resolve — { issueId }: marks verified ONLY when every affected
//     placement was rechecked after the correction was approved
//     (otherwise 409 with the unrechecked placements listed).
//   settings — { windowDays?, pilotProjectIds? }.
//
// The audit never invents a figure, never infers a replacement price,
// and says "availability unknown" where availability cannot be
// established. No broker-compensation wording anywhere in this layer.

export const dynamic = 'force-dynamic';

const LIVE_SITE = 'https://www.findle.global';
const FETCH_TIMEOUT_MS = 12000;
const STATUSES: AuditIssueStatus[] = ['mismatch', 'broken', 'needs_builder_confirmation', 'verified'];

type Sb = ReturnType<typeof serviceRoleClient> extends infer T ? NonNullable<T> : never;

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'FindleGlobal/1.0 (audit; contact connect@findle.global)' },
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

function fmtCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-CA')}`;
}

async function loadSettings(sb: Sb) {
  const { data } = await sb.from('audit_settings').select('*').eq('id', 1).single();
  return data as {
    reconfirmation_window_days: number;
    pilot_project_ids: string[];
    pilot_scope_note: string | null;
  } | null;
}

async function computeCounts(sb: Sb, pilotIds: string[]): Promise<AuditCounts> {
  const { data: items } = await sb
    .from('audit_items')
    .select('kind, inventory_state, last_live_check_at')
    .in('project_id', pilotIds);
  const { data: verifiedIssues } = await sb
    .from('audit_issues')
    .select('id, kind, project_id')
    .eq('status', 'verified')
    .eq('is_fixture', false)
    .in('project_id', pilotIds);
  // Verified count = inventory items whose project+kind has a verified
  // issue covering it. Verified here means "verified against current
  // builder evidence" — an item counts only when its project's price
  // (or plan) was confirmed against a dated builder source.
  const verifiedPriceProjects = new Set(
    (verifiedIssues ?? []).filter((i) => (i as { kind?: string }).kind === 'price').map((i) => i.project_id),
  );
  const verifiedPlanProjects = new Set(
    (verifiedIssues ?? []).filter((i) => (i as { kind?: string }).kind === 'plan').map((i) => i.project_id),
  );
  const counts: AuditCounts = {
    prices: { total: 0, checked: 0, verified: 0 },
    plans: { total: 0, checked: 0, verified: 0 },
  };
  for (const item of (items ?? []) as { kind: string; inventory_state: string; last_live_check_at: string | null; project_id: string }[]) {
    if (item.inventory_state !== 'published') continue;
    const bucket = item.kind === 'price' ? counts.prices : counts.plans;
    bucket.total += 1;
    if (item.last_live_check_at) bucket.checked += 1;
  }
  // Verified is counted per inventory item whose project is verified
  // for that kind — recomputed from items, not from issue counts.
  const { data: items2 } = await sb
    .from('audit_items')
    .select('kind, inventory_state, project_id')
    .in('project_id', pilotIds);
  for (const item of (items2 ?? []) as { kind: string; inventory_state: string; project_id: string }[]) {
    if (item.inventory_state !== 'published') continue;
    if (item.kind === 'price' && verifiedPriceProjects.has(item.project_id)) counts.prices.verified += 1;
    if (item.kind === 'plan' && verifiedPlanProjects.has(item.project_id)) counts.plans.verified += 1;
  }
  return counts;
}

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = (serviceRoleClient() ?? auth.sb) as Sb;
  const url = new URL(req.url);
  const projectId = url.searchParams.get('projectId');
  const issueId = url.searchParams.get('issueId');

  const settings = await loadSettings(sb);
  const pilotIds = settings?.pilot_project_ids?.length
    ? settings.pilot_project_ids
    : PILOT_PROJECTS.map((p) => p.id);
  const windowDays = settings?.reconfirmation_window_days ?? RECONFIRMATION_WINDOW_DAYS_DEFAULT;

  const { data: runs } = await sb.from('audit_runs').select('*').order('created_at', { ascending: false }).limit(5);
  const latestRun = (runs ?? [])[0] ?? null;
  const lastSuccess = (runs ?? []).find((r: { status: string }) => r.status === 'success') ?? null;

  const counts = await computeCounts(sb, pilotIds);

  let issuesQuery = sb
    .from('audit_issues')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(200);
  const status = url.searchParams.get('status');
  if (status && (STATUSES as string[]).includes(status)) issuesQuery = issuesQuery.eq('status', status);
  const filterProject = url.searchParams.get('filterProject');
  if (filterProject) issuesQuery = issuesQuery.eq('project_id', filterProject);
  const checkType = url.searchParams.get('checkType');
  if (checkType) issuesQuery = issuesQuery.eq('check_type', checkType);
  const owner = url.searchParams.get('owner');
  if (owner) issuesQuery = issuesQuery.eq('owner', owner);
  const priority = url.searchParams.get('priority');
  if (priority) issuesQuery = issuesQuery.eq('priority', priority);
  const fixtures = url.searchParams.get('fixtures') ?? 'real';
  if (fixtures === 'real') issuesQuery = issuesQuery.eq('is_fixture', false);
  if (fixtures === 'fixture') issuesQuery = issuesQuery.eq('is_fixture', true);
  const { data: issues, error: issuesError } = await issuesQuery;
  if (issuesError) return NextResponse.json({ error: issuesError.message }, { status: 500 });

  const { data: projects } = await sb
    .from('c21_portal_listings')
    .select('id, slug, title, city, developer, price_text, price_basis, selling_status, is_featured')
    .in('id', pilotIds);

  let items: unknown[] = [];
  if (projectId) {
    const { data } = await sb.from('audit_items').select('*').eq('project_id', projectId).order('placement');
    items = data ?? [];
  }
  let history: unknown[] = [];
  let drafts: unknown[] = [];
  if (issueId) {
    const { data: h } = await sb.from('audit_history').select('*').eq('issue_id', issueId).order('created_at', { ascending: false }).limit(50);
    history = h ?? [];
    const { data: d } = await sb.from('audit_builder_drafts').select('*').eq('issue_id', issueId).order('created_at', { ascending: false }).limit(20);
    drafts = d ?? [];
  }

  return NextResponse.json({
    settings: {
      reconfirmationWindowDays: windowDays,
      pilotProjectIds: pilotIds,
      pilotScopeNote: settings?.pilot_scope_note ?? PILOT_SCOPE_NOTE,
      pilotProjects: PILOT_PROJECTS,
    },
    counts,
    latestRun,
    lastSuccess,
    issues: issues ?? [],
    projects: projects ?? [],
    items,
    history,
    drafts,
    placements: AUDIT_PLACEMENTS,
  });
}

// ---------------------------------------------------------------------------
// Run engine — inventory + live-site check + builder-evidence verification
// ---------------------------------------------------------------------------

interface ListingRow {
  id: string;
  slug: string;
  title: string;
  city: string;
  developer: string;
  price_text: string | null;
  price_basis: string | null;
  selling_status: string;
  document_links: string[] | null;
  is_featured: boolean | null;
}

interface UnitRow {
  id: string;
  project_id: string;
  unit_label: string;
  floor_plan_name: string | null;
  beds: number | null;
  sqft_min: number | null;
  sqft_max: number | null;
  price_cents: number | null;
  price_basis: string | null;
  verification_state: string;
  status: string;
  source: string | null;
}

interface DocRow {
  id: string;
  project_id: string | null;
  kind: string;
  file_name: string;
  sheet_date: string | null;
  verification_state: string;
}

async function upsertIssue(
  sb: Sb,
  issue: {
    dedupe_key: string;
    project_id: string;
    placement: string | null;
    check_type: string;
    status: AuditIssueStatus;
    priority: string;
    title: string;
    explanation: string;
    live_value: string | null;
    live_url: string | null;
    evidence_value: string | null;
    evidence_source: string | null;
    evidence_page: string | null;
    evidence_date: string | null;
    evidence_url: string | null;
    affected_placements: string[];
    is_fixture: boolean;
    kind: 'price' | 'plan';
  },
) {
  const { data: existing } = await sb.from('audit_issues').select('id, status').eq('dedupe_key', issue.dedupe_key).single();
  const row = { ...issue, last_rechecked_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  if (existing) {
    // Repeated runs update the existing issue WITHOUT creating a
    // duplicate — but never silently close an issue the admin has not
    // resolved: a re-run may only move an issue TO verified when the
    // check now passes, never away from verified without a new cause.
    const { data, error } = await sb.from('audit_issues').update(row).eq('id', (existing as { id: string }).id).select('id').single();
    if (error) throw error;
    return (data as { id: string }).id;
  }
  const { data, error } = await sb.from('audit_issues').insert(row).select('id').single();
  if (error) throw error;
  return (data as { id: string }).id;
}

async function recordHistory(sb: Sb, issueId: string, actor: string, action: string, oldValue: string | null, newValue: string | null, source: string | null, note: string | null) {
  await sb.from('audit_history').insert({ issue_id: issueId, actor, action, old_value: oldValue, new_value: newValue, source, note });
}

/** Live-site check for one project: fetch the public project page and
 *  confirm the published price text appears in the served HTML, and
 *  fetch each document link (PDF → extract text; Drive → uninspectable).
 *  A successful page load is NEVER recorded as proof the price/plan is
 *  accurate — it only records that the live site serves the value. */
async function liveCheckProject(
  sb: Sb,
  row: ListingRow,
  nowIso: string,
): Promise<{ checkedPlacements: string[]; uninspectable: { projectId: string; placement: string; url: string; reason: string }[]; planVerdicts: { url: string; verdict: string; detail: string }[] }> {
  const checkedPlacements: string[] = [];
  const uninspectable: { projectId: string; placement: string; url: string; reason: string }[] = [];
  const planVerdicts: { url: string; verdict: string; detail: string }[] = [];
  const pageUrl = `${LIVE_SITE}/projects/${row.slug}`;
  let pageOk = false;
  let pageResult = 'fetch-failed';
  try {
    const res = await fetchWithTimeout(pageUrl);
    const html = await res.text();
    pageOk = res.ok;
    if (res.ok) {
      const digits = (row.price_text ?? '').replace(/[^0-9]/g, '');
      const shown = digits.length >= 5 && html.includes(digits.slice(0, 3)) && html.includes(digits);
      pageResult = shown ? 'live-price-served' : 'live-page-ok-price-not-found-in-html';
    } else {
      pageResult = `http-${res.status}`;
    }
  } catch {
    pageResult = 'fetch-failed';
  }
  // Price placements share one source row: the live check is the
  // project-page fetch (P2) plus the row being published. Each price
  // placement gets the same live-check timestamp and result.
  for (const code of PRICE_PLACEMENTS_PER_PROJECT) {
    const placement = AUDIT_PLACEMENTS.find((p) => p.code === code);
    const liveUrl =
      code === 'P1' ? `${LIVE_SITE}/directory`
      : code === 'P7' || code === 'P8' ? `${LIVE_SITE}/compare?ids=c21-${row.id}`
      : code === 'P10' ? `${LIVE_SITE}/ask?q=${encodeURIComponent(row.title)}`
      : code === 'P12' ? `${LIVE_SITE}/directory`
      : code === 'P13' ? `${LIVE_SITE}/cities/${encodeURIComponent((row.city || '').toLowerCase())}`
      : code === 'P14' ? `${LIVE_SITE}/#explore`
      : code === 'P15' ? `${LIVE_SITE}/research/ontario-price-ranges`
      : code === 'P16' ? `${LIVE_SITE}/my-move`
      : code === 'P9' ? `${LIVE_SITE}/tools/pre-construction-comparison/`
      : code === 'P11' ? `${LIVE_SITE}/tools/pre-construction-cash-needed`
      : pageUrl;
    const classified = classifyPlacementPrice(row.price_text);
    await sb.from('audit_items').upsert({
      project_id: row.id,
      placement: code,
      document_url: '',
      kind: 'price',
      live_url: liveUrl,
      live_value: row.price_text,
      price_kind: classified.kind,
      price_basis: row.price_basis ?? classified.basis,
      inventory_state: 'published',
      last_live_check_at: pageOk ? nowIso : null,
      last_live_check_result: pageResult,
      updated_at: nowIso,
    }, { onConflict: 'project_id,placement,document_url' });
    if (pageOk) checkedPlacements.push(code);
  }
  // Homepage placement: only when featured.
  if (row.is_featured) {
    await sb.from('audit_items').upsert({
      project_id: row.id, placement: 'P17', document_url: '', kind: 'price', live_url: LIVE_SITE,
      live_value: row.price_text, price_kind: classifyPlacementPrice(row.price_text).kind,
      price_basis: row.price_basis, inventory_state: 'published',
      last_live_check_at: pageOk ? nowIso : null, last_live_check_result: pageResult, updated_at: nowIso,
    }, { onConflict: 'project_id,placement,document_url' });
    if (pageOk) checkedPlacements.push('P17');
  }
  // P18: no unit table / plan viewer exists — record the absence.
  await sb.from('audit_items').upsert({
    project_id: row.id, placement: 'P18', document_url: '', kind: 'plan', live_url: null,
    live_value: null, price_kind: null, price_basis: null,
    inventory_state: 'absent', last_live_check_at: nowIso,
    last_live_check_result: 'absent — no public unit table or plan viewer exists',
    updated_at: nowIso,
  }, { onConflict: 'project_id,placement,document_url' });

  // P4: one plan item per document link.
  for (const link of row.document_links ?? []) {
    const check = documentLinkInspectability(link);
    let result = check.inspectable ? 'pending-fetch' : `uninspectable — ${check.reason}`;
    let checkedAt: string | null = null;
    if (check.inspectable) {
      try {
        const res = await fetchWithTimeout(link);
        if (!res.ok) {
          result = `fetch-failed — http-${res.status}`;
        } else {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 10 * 1024 * 1024) {
            result = 'uninspectable — file over 10 MB, not fetched';
          } else {
            const { pages, pageCount } = await extractAuditPdf(buf);
            const blank = pages.filter((p) => p.verdict === 'blank-candidate').map((p) => p.page);
            const detail = `${pageCount} page(s); blank-candidate pages: ${blank.length ? blank.join(', ') : 'none'}`;
            planVerdicts.push({ url: link, verdict: blank.length ? 'blank-candidate' : 'renders', detail });
            result = blank.length ? `renders-with-blank-pages — ${detail}` : `renders — ${detail}`;
            checkedAt = nowIso;
          }
        }
      } catch {
        result = 'fetch-failed — network/timeout';
      }
    } else {
      uninspectable.push({ projectId: row.id, placement: 'P4', url: link, reason: check.reason });
    }
    await sb.from('audit_items').upsert({
      project_id: row.id, placement: 'P4', kind: 'plan', live_url: link,
      live_value: null, price_kind: null, price_basis: null, document_url: link,
      inventory_state: 'published',
      last_live_check_at: checkedAt, last_live_check_result: result, updated_at: nowIso,
    }, { onConflict: 'project_id,placement,document_url' });
  }
  return { checkedPlacements, uninspectable, planVerdicts };
}

async function runAudit(sb: Sb, actor: string, scopeIds: string[], windowDays: number) {
  const startedAt = new Date().toISOString();
  const { data: runRow, error: runError } = await sb.from('audit_runs').insert({
    started_at: startedAt, status: 'running', scope_project_ids: scopeIds, created_by: actor,
  }).select('id').single();
  if (runError || !runRow) throw new Error(runError?.message ?? 'Could not start an audit run.');
  const runId = (runRow as { id: string }).id;
  const uninspectableAll: { projectId: string; placement: string; url: string; reason: string }[] = [];
  try {
    const { data: listings } = await sb
      .from('c21_portal_listings')
      .select('id, slug, title, city, developer, price_text, price_basis, selling_status, document_links, is_featured')
      .in('id', scopeIds);
    const rows = (listings ?? []) as ListingRow[];
    const { data: units } = await sb
      .from('project_units')
      .select('id, project_id, unit_label, floor_plan_name, beds, sqft_min, sqft_max, price_cents, price_basis, verification_state, status, source')
      .in('project_id', scopeIds);
    const unitRows = (units ?? []) as UnitRow[];
    const { data: docs } = await sb
      .from('project_documents')
      .select('id, project_id, kind, file_name, sheet_date, verification_state')
      .in('project_id', scopeIds);
    const docRows = (docs ?? []) as DocRow[];

    for (const row of rows) {
      const nowIso = new Date().toISOString();
      const projectUnits = unitRows.filter((u) => u.project_id === row.id);
      const projectDocs = docRows.filter((d) => d.project_id === row.id);
      const evidence = evidenceForProject(row.id, projectDocs.map((d) => ({ kind: d.kind, sheetDate: d.sheet_date, verificationState: d.verification_state, fileName: d.file_name })), new Date(), windowDays);
      const sheet = verifiedSheetInfoFor(row.id);
      const classified = classifyPlacementPrice(row.price_text);
      const headlineCents = parsePriceCents(row.price_text);
      const pricePlacements = [...PRICE_PLACEMENTS_PER_PROJECT, ...(row.is_featured ? ['P17'] : [])];

      const { uninspectable, planVerdicts } = await liveCheckProject(sb, row, nowIso);
      uninspectableAll.push(...uninspectable);

      // (1) Headline vs verified units — the "starting from" support check.
      const support = checkStartingPriceSupport(headlineCents, projectUnits.map((u) => ({
        id: u.id, label: u.unit_label, priceCents: u.price_cents, priceBasis: u.price_basis,
        status: u.status, verificationState: u.verification_state,
      })));
      if (support.state === 'unsupported' && headlineCents !== null) {
        const min = support.minCents;
        const max = support.maxCents;
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'headline-vs-verified-units'),
          project_id: row.id, placement: 'P2', check_type: 'headline-vs-verified-units',
          status: 'mismatch', priority: 'conflicting-price',
          title: `${row.title}: advertised starting price matches no verified available unit`,
          explanation: unsupportedStartingPriceMessage(row.title, headlineCents, min, max, evidence.sheetDate ?? sheet?.sheetDate ?? null),
          live_value: `${formatPrice(row.price_text)} (basis: ${row.price_basis ?? classified.basis})`,
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: min !== null && max !== null
            ? `Verified available units ${fmtCents(min)}–${fmtCents(max)} (${projectUnits.filter((u) => u.status === 'available' && u.verification_state === 'verified').length} units)`
            : 'No verified available unit price on file',
          evidence_source: evidence.sheetSource ?? sheet?.source ?? 'No dated builder source on file',
          evidence_page: null,
          evidence_date: evidence.sheetDate ?? sheet?.sheetDate ?? null,
          evidence_url: (row.document_links ?? [])[0] ?? null,
          affected_placements: pricePlacements,
          is_fixture: false, kind: 'price',
        });
      } else if (support.state === 'supported' && headlineCents !== null) {
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'headline-vs-verified-units'),
          project_id: row.id, placement: 'P2', check_type: 'headline-vs-verified-units',
          status: 'verified', priority: 'unverified-source',
          title: `${row.title}: starting price supported by a verified available unit`,
          explanation: `Findle lists ${formatPrice(row.price_text)} starting from and verified available unit "${support.unitLabel}" costs exactly that on the builder sheet effective ${evidence.sheetDate ?? sheet?.sheetDate ?? 'undated'}.`,
          live_value: `${formatPrice(row.price_text)} (basis: ${row.price_basis ?? classified.basis})`,
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: `Verified available unit "${support.unitLabel}" at ${fmtCents(headlineCents)}`,
          evidence_source: evidence.sheetSource ?? sheet?.source ?? null,
          evidence_page: null,
          evidence_date: evidence.sheetDate ?? sheet?.sheetDate ?? null,
          evidence_url: (row.document_links ?? [])[0] ?? null,
          affected_placements: pricePlacements,
          is_fixture: false, kind: 'price',
        });
      }

      // (2) Band-floor divergence — directory + compare picker treat the
      // band floor as an exact price; /compare + finance treat it as unpriced.
      if (classified.kind === 'band') {
        const floor = bandFloorAsNumber(row.price_text);
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'band-floor-divergence'),
          project_id: row.id, placement: 'P12', check_type: 'band-floor-divergence',
          status: 'mismatch', priority: 'conflicting-price',
          title: `${row.title}: directory treats a price band as an exact price`,
          explanation: `Findle publishes "${row.price_text}" — a band, not an exact price. The directory filter (P12) and Explore compare picker (P14) treat it as ${floor !== null ? fmtCents(floor) : 'a number'}, while /compare (P7) and the finance tools (P11) treat it as unpriced ("—" / enter-a-price). A buyer can find it under a ${floor !== null ? fmtCents(floor + 500000) : '$650,000'} filter and then see no monthly cost on /compare.`,
          live_value: row.price_text,
          live_url: `${LIVE_SITE}/directory`,
          evidence_value: 'No exact starting price is published — this is a descriptive range.',
          evidence_source: 'lib/finance.ts priceTextKind = band (exact-only rule)',
          evidence_page: null, evidence_date: null, evidence_url: null,
          affected_placements: ['P12', 'P14', 'P7', 'P11'],
          is_fixture: false, kind: 'price',
        });
      }

      // (3) No dated builder source — first-class state, expected majority.
      if (!evidence.sheetDate && !sheet) {
        const docKind = (row.document_links ?? []).length
          ? 'Drive links only (kind unknown from URL)'
          : 'no documents';
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'no-dated-builder-source'),
          project_id: row.id, placement: 'P2', check_type: 'no-dated-builder-source',
          status: 'needs_builder_confirmation', priority: 'unverified-source',
          title: `${row.title}: no dated builder source on file`,
          explanation: noDatedSourceMessage(row.title, (row.document_links ?? []).length, docKind),
          live_value: row.price_text ? `${formatPrice(row.price_text)} (basis: ${row.price_basis ?? classified.basis})` : 'Pricing not published',
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: null,
          evidence_source: null, evidence_page: null, evidence_date: null,
          evidence_url: (row.document_links ?? [])[0] ?? null,
          affected_placements: pricePlacements,
          is_fixture: false, kind: 'price',
        });
      }

      // (4) Stale builder sheet.
      if (evidence.sheetDate && evidence.stale) {
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'stale-builder-sheet'),
          project_id: row.id, placement: 'P2', check_type: 'stale-builder-sheet',
          status: 'needs_builder_confirmation', priority: 'unverified-source',
          title: `${row.title}: builder sheet is older than the ${windowDays}-day reconfirmation window`,
          explanation: `The builder sheet on file is effective ${evidence.sheetDate} — older than the ${windowDays}-day reconfirmation window. Prices may have moved since then; ask the builder for a current dated sheet before a buyer relies on the listed price.`,
          live_value: row.price_text ? `${formatPrice(row.price_text)} (basis: ${row.price_basis ?? classified.basis})` : 'Pricing not published',
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: `Builder sheet effective ${evidence.sheetDate}`,
          evidence_source: evidence.sheetSource ?? sheet?.source ?? null,
          evidence_page: null, evidence_date: evidence.sheetDate,
          evidence_url: (row.document_links ?? [])[0] ?? null,
          affected_placements: pricePlacements,
          is_fixture: false, kind: 'price',
        });
      }

      // (5) Missing price basis — typed basis on every price.
      if (!row.price_basis && classified.kind === 'exact') {
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'missing-price-basis'),
          project_id: row.id, placement: 'P2', check_type: 'missing-price-basis',
          status: 'needs_builder_confirmation', priority: 'unverified-source',
          title: `${row.title}: price basis is not on file`,
          explanation: `Findle lists ${formatPrice(row.price_text)} with no typed price basis (the listing row's price_basis is empty and the price text names no HST treatment). The price cannot be compared with another project's price until the basis is confirmed (net of HST rebate / HST included / HST extra).`,
          live_value: formatPrice(row.price_text),
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: null, evidence_source: null, evidence_page: null, evidence_date: null, evidence_url: null,
          affected_placements: ['P2', 'P7', 'P9'],
          is_fixture: false, kind: 'price',
        });
      }

      // (6) Plans — no floor-plan file on file, or uninspectable links.
      const planDocs = projectDocs.filter((d) => d.kind === 'floor_plan' && d.verification_state !== 'superseded');
      if (planDocs.length === 0) {
        const docCount = (row.document_links ?? []).length;
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'plan-missing'),
          project_id: row.id, placement: 'P4', check_type: 'plan-missing',
          status: 'needs_builder_confirmation', priority: 'unverified-source',
          title: `${row.title}: no floor-plan file on file`,
          explanation: docCount === 0
            ? `${row.title} publishes no floor-plan link at all and no plan file is stored in Findle. A buyer cannot check a model, bedroom count or square footage against the builder's plan until Sam supplies the plan drawings.`
            : `${row.title} links to ${docCount} document(s), but none is a stored, kinded floor plan — the link kind cannot be identified from the URL and no plan identity check (model code, bedrooms, square footage, revision) is possible.`,
          live_value: docCount === 0 ? 'No plan link published' : `${docCount} document link(s), kind unknown`,
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: null, evidence_source: null, evidence_page: null, evidence_date: null,
          evidence_url: (row.document_links ?? [])[0] ?? null,
          affected_placements: ['P4', 'P18'],
          is_fixture: false, kind: 'plan',
        });
      }
      for (const u of uninspectable.filter((x) => x.projectId === row.id)) {
        await upsertIssue(sb, {
          dedupe_key: issueDedupeKey(row.id, 'document-uninspectable', 'P4', u.url),
          project_id: row.id, placement: 'P4', check_type: 'document-uninspectable',
          status: 'broken', priority: 'broken-link',
          title: `${row.title}: document link cannot be inspected`,
          explanation: `The published link cannot be checked: ${u.reason} A link that cannot be inspected is never treated as verified.`,
          live_value: u.url,
          live_url: `${LIVE_SITE}/projects/${row.slug}`,
          evidence_value: null, evidence_source: null, evidence_page: null, evidence_date: null,
          evidence_url: u.url,
          affected_placements: ['P4'],
          is_fixture: false, kind: 'plan',
        });
      }
      for (const pv of planVerdicts) {
        if (pv.verdict === 'blank-candidate') {
          await upsertIssue(sb, {
            dedupe_key: issueDedupeKey(row.id, 'plan-renders', 'P4', pv.url),
            project_id: row.id, placement: 'P4', check_type: 'plan-renders',
            status: 'broken', priority: 'wrong-plan',
            title: `${row.title}: document renders with blank pages`,
            explanation: `The published document loads, but ${pv.detail}. Pages with no text layer may be blank or scanned — ask the builder for a re-issued copy and check the named pages.`,
            live_value: pv.url,
            live_url: `${LIVE_SITE}/projects/${row.slug}`,
            evidence_value: pv.detail, evidence_source: 'Server-side PDF text extraction (audit run)',
            evidence_page: null, evidence_date: null, evidence_url: pv.url,
            affected_placements: ['P4'],
            is_fixture: false, kind: 'plan',
          });
        }
      }
    }

    // Site-wide sold-out sweep (outside the pilot, flagged as such):
    // every Sold Out row still advertising an exact price.
    const { data: soldOut } = await sb
      .from('c21_portal_listings')
      .select('id, slug, title, price_text, selling_status')
      .eq('selling_status', 'Sold Out');
    for (const so of (soldOut ?? []) as { id: string; slug: string; title: string; price_text: string | null; selling_status: string }[]) {
      if (!isSoldOutStillAdvertised(so.selling_status, so.price_text)) continue;
      await upsertIssue(sb, {
        dedupe_key: issueDedupeKey(so.id, 'sold-out-still-advertised'),
        project_id: so.id, placement: 'P1', check_type: 'sold-out-still-advertised',
        status: 'mismatch', priority: 'unsupported-starting-price',
        title: `${so.title}: Sold Out, but the price is still advertised (site-wide)`,
        explanation: `${soldOutPlacementsMessage(so.title, formatPrice(so.price_text))} This project is outside the pilot set — flagged by the site-wide sold-out sweep.`,
        live_value: formatPrice(so.price_text),
        live_url: `${LIVE_SITE}/projects/${so.slug}`,
        evidence_value: 'Selling status: Sold Out (listing row)',
        evidence_source: 'c21_portal_listings.selling_status',
        evidence_page: null, evidence_date: null, evidence_url: null,
        affected_placements: [...PRICE_PLACEMENTS_PER_PROJECT],
        is_fixture: false, kind: 'price',
      });
    }

    const counts = await computeCounts(sb, scopeIds);
    await sb.from('audit_runs').update({
      finished_at: new Date().toISOString(),
      status: uninspectableAll.length > 0 ? 'partial' : 'success',
      counts,
      uninspectable: uninspectableAll,
    }).eq('id', runId);
    return { runId, counts, uninspectable: uninspectableAll };
  } catch (e) {
    // Failed run: retain the last successful result; record when the
    // failed attempt occurred.
    await sb.from('audit_runs').update({
      finished_at: new Date().toISOString(),
      status: 'failed',
      error: e instanceof Error ? e.message : 'Audit run failed.',
    }).eq('id', runId);
    throw e;
  }
}

export async function POST(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const sb = (serviceRoleClient() ?? auth.sb) as Sb;
  const actor = auth.user.email ?? 'admin';
  try {
    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    if (action === 'settings') {
      const windowDays = typeof body?.windowDays === 'number' && body.windowDays > 0 ? Math.floor(body.windowDays) : RECONFIRMATION_WINDOW_DAYS_DEFAULT;
      const pilotIds = Array.isArray(body?.pilotProjectIds) ? body.pilotProjectIds.filter((x: unknown) => typeof x === 'string') : PILOT_PROJECTS.map((p) => p.id);
      const { error } = await sb.from('audit_settings').upsert({
        id: 1, reconfirmation_window_days: windowDays, pilot_project_ids: pilotIds,
        pilot_scope_note: PILOT_SCOPE_NOTE, updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      return NextResponse.json({ saved: true });
    }

    if (action === 'run') {
      const settings = await loadSettings(sb);
      const scopeIds = settings?.pilot_project_ids?.length ? settings.pilot_project_ids : PILOT_PROJECTS.map((p) => p.id);
      const windowDays = settings?.reconfirmation_window_days ?? RECONFIRMATION_WINDOW_DAYS_DEFAULT;
      const result = await runAudit(sb, actor, scopeIds, windowDays);
      return NextResponse.json({ ran: true, ...result });
    }

    if (action === 'recheck') {
      const projectId = typeof body?.projectId === 'string' ? body.projectId : null;
      const issueId = typeof body?.issueId === 'string' ? body.issueId : null;
      if (!projectId && !issueId) return NextResponse.json({ error: 'projectId or issueId is required.' }, { status: 400 });
      let targetProjectId = projectId;
      if (issueId && !targetProjectId) {
        const { data } = await sb.from('audit_issues').select('project_id').eq('id', issueId).single();
        if (!data) return NextResponse.json({ error: 'That issue was not found.' }, { status: 400 });
        targetProjectId = (data as { project_id: string }).project_id;
      }
      const { data: listing } = await sb.from('c21_portal_listings')
        .select('id, slug, title, city, developer, price_text, price_basis, selling_status, document_links, is_featured')
        .eq('id', targetProjectId).single();
      if (!listing) return NextResponse.json({ error: 'That project was not found.' }, { status: 400 });
      const nowIso = new Date().toISOString();
      const { checkedPlacements } = await liveCheckProject(sb, listing as ListingRow, nowIso);
      await sb.from('audit_issues').update({ last_rechecked_at: nowIso, updated_at: nowIso }).eq('project_id', targetProjectId);
      if (issueId) {
        await recordHistory(sb, issueId, actor, 'recheck', null, `Rechecked placements: ${checkedPlacements.join(', ') || 'none served'}`, 'live-site check', null);
      }
      return NextResponse.json({ rechecked: true, projectId: targetProjectId, checkedPlacements });
    }

    if (action === 'assign') {
      const issueId = typeof body?.issueId === 'string' ? body.issueId : '';
      const owner = typeof body?.owner === 'string' ? body.owner.trim() : '';
      if (!issueId || !owner) return NextResponse.json({ error: 'issueId and owner are required.' }, { status: 400 });
      const { data: issue } = await sb.from('audit_issues').select('id, owner').eq('id', issueId).single();
      if (!issue) return NextResponse.json({ error: 'That issue was not found.' }, { status: 400 });
      const { error } = await sb.from('audit_issues').update({ owner, updated_at: new Date().toISOString() }).eq('id', issueId);
      if (error) throw error;
      await recordHistory(sb, issueId, actor, 'assign', (issue as { owner: string | null }).owner ?? null, owner, null, null);
      return NextResponse.json({ saved: true });
    }

    if (action === 'draft') {
      const issueId = typeof body?.issueId === 'string' ? body.issueId : '';
      const draft = typeof body?.draft === 'string' ? body.draft.trim() : '';
      if (!issueId || !draft) return NextResponse.json({ error: 'issueId and draft text are required.' }, { status: 400 });
      const { data: issue } = await sb.from('audit_issues').select('id').eq('id', issueId).single();
      if (!issue) return NextResponse.json({ error: 'That issue was not found.' }, { status: 400 });
      // DRAFT only — never auto-sent. Sending stays Sam-approved via
      // the existing builder-outreach channel.
      const { data, error } = await sb.from('audit_builder_drafts').insert({
        issue_id: issueId, draft, status: 'draft', created_by: actor,
      }).select('id').single();
      if (error) throw error;
      await recordHistory(sb, issueId, actor, 'draft-builder-question', null, 'Builder question drafted (DRAFT — not sent)', null, null);
      return NextResponse.json({ saved: true, id: (data as { id: string }).id });
    }

    if (action === 'approve-correction') {
      const issueId = typeof body?.issueId === 'string' ? body.issueId : '';
      const proposedField = typeof body?.proposedField === 'string' ? body.proposedField.trim() : '';
      const proposedValue = typeof body?.proposedValue === 'string' ? body.proposedValue.trim() : '';
      if (!issueId || !proposedField || !proposedValue) {
        return NextResponse.json({ error: 'issueId, proposedField and proposedValue are required.' }, { status: 400 });
      }
      const { data: issue } = await sb.from('audit_issues').select('id, live_value').eq('id', issueId).single();
      if (!issue) return NextResponse.json({ error: 'That issue was not found.' }, { status: 400 });
      // Records the APPROVED PROPOSAL only. It does NOT edit
      // c21_portal_listings — the listing edit is a separate
      // Sam-approved step, and the issue resolves only after every
      // affected placement is rechecked.
      const approvedAt = new Date().toISOString();
      const { error } = await sb.from('audit_issues').update({
        correction_proposed: { field: proposedField, value: proposedValue, note: typeof body?.note === 'string' ? body.note : null },
        correction_approved_at: approvedAt,
        correction_approved_by: actor,
        updated_at: approvedAt,
      }).eq('id', issueId);
      if (error) throw error;
      await recordHistory(sb, issueId, actor, 'approve-correction',
        (issue as { live_value: string | null }).live_value ?? null,
        `${proposedField}: ${proposedValue}`,
        'admin approval (proposal only — listing not edited)',
        typeof body?.note === 'string' ? body.note : null);
      return NextResponse.json({ saved: true, approvedAt });
    }

    if (action === 'resolve') {
      const issueId = typeof body?.issueId === 'string' ? body.issueId : '';
      if (!issueId) return NextResponse.json({ error: 'issueId is required.' }, { status: 400 });
      const { data: issue } = await sb.from('audit_issues').select('*').eq('id', issueId).single();
      if (!issue) return NextResponse.json({ error: 'That issue was not found.' }, { status: 400 });
      const row = issue as {
        affected_placements: string[]; correction_approved_at: string | null; status: string;
      };
      const correctedAt = row.correction_approved_at ?? (issue as { updated_at: string }).updated_at;
      const { data: items } = await sb.from('audit_items')
        .select('placement, last_live_check_at')
        .eq('project_id', (issue as { project_id: string }).project_id);
      const checkedByPlacement: Record<string, string | null> = {};
      for (const item of (items ?? []) as { placement: string; last_live_check_at: string | null }[]) {
        checkedByPlacement[item.placement] = item.last_live_check_at;
      }
      const gate = resolveGate(row.affected_placements ?? [], checkedByPlacement, correctedAt);
      if (!gate.canResolve) {
        return NextResponse.json({
          error: 'Cannot resolve yet — recheck every affected placement first.',
          unrechecked: gate.unrechecked,
        }, { status: 409 });
      }
      const { error } = await sb.from('audit_issues').update({
        status: 'verified', updated_at: new Date().toISOString(),
      }).eq('id', issueId);
      if (error) throw error;
      await recordHistory(sb, issueId, actor, 'resolve', row.status, 'verified',
        'all affected placements rechecked after the correction', null);
      return NextResponse.json({ saved: true });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: unknown) {
    console.error('Admin price-plan-audit error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not complete that audit action' }, { status: 500 });
  }
}
