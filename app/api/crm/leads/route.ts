// CRM Leads API (Dec 17, 2026, CRM v2 gaps preview):
// GET  — rule 9 server pagination: DB range + exact count, DB
//        search/filter/sort, role scope as DB filters. Browser gets
//        one 20-row page (export=1 loops DB pages server-side for CSV).
// POST — Add a lead: creates leads + crm_contacts + crm_consents,
//        duplicate-checked, service consent required, marketing
//        consent separate. No send path. No schema change.
import { NextResponse } from 'next/server';
import { requireCrmTeam } from '../../../../lib/crm-team-auth';
import {
  CRM_LIST_PAGE_SIZE, canSeeContactScope, contactScope, createVertical,
  pageRange, parsePage, safeSearchTerm, showingText,
} from '../../../../lib/crm-server-page';
import { scoreContact, isDoNotContact, type CrmContact } from '../../../../lib/crm-phase2';
import { leadFormOf, LEAD_FORMS } from '../../../../lib/crm-lead-form';
import {
  normalizeEmail, normalizePhoneForMatch, validateManualAdd,
} from '../../../../lib/agent-lead-import';

export const dynamic = 'force-dynamic';
const CONTACT_COLS = 'id,team_id,lead_id,owner_id,vertical,name,emails,phones,contact_type,budget_min_cents,budget_max_cents,timeframe,home_types,areas,mortgage_status,pre_approved,source,campaign,score,stage,tags,is_test,created_at,updated_at,lead:leads(id,target_property,budget,assigned_agent,lead_form,source_sheet,source,marketing_consent,contact_consent,implied_consent_until)';

function applyScope(q: any, member: any) {
  const s = contactScope(member);
  if (s.kind === 'verticals') return q.in('vertical', s.verticals);
  if (s.kind === 'agent') return q.in('vertical', s.verticals).or(`owner_id.is.null,owner_id.eq.${s.userId}`);
  return q;
}

async function leadIdsFor(svc: any, build: (q: any) => any): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(svc.from('leads').select('id')).range(from, from + 999);
    if (error) throw error;
    ids.push(...(data || []).map((r: any) => r.id));
    if (!data || data.length < 1000) return ids;
  }
}

async function buildQuery(svc: any, member: any, p: URLSearchParams) {
  let q = applyScope(svc.from('crm_contacts').select(CONTACT_COLS, { count: 'exact' }), member)
    .eq('is_test', false);
  const vertical = p.get('vertical') || '';
  if (['realty', 'finance', 'both'].includes(vertical)) q = q.eq('vertical', vertical);
  // Lead-form filter resolved in DB via linked leads ids.
  const form = p.get('leadForm') || '';
  if ((LEAD_FORMS as readonly string[]).includes(form) || form === 'other') {
    const matchIds = new Set<string>();
    // 'Caledon Leads' is a substring of 'Brampton & Caledon Leads', so a
    // plain ilike for the shorter name also matches the longer form.
    // Collect those ids and subtract them (longer name wins, matching
    // parseLeadForm order in lib/crm-lead-form.ts).
    const shadowedBy = LEAD_FORMS.filter((f) => f !== form && f.includes(form));
    const excludeIds = new Set<string>();
    for (const f of LEAD_FORMS) {
      const ids = await leadIdsFor(svc, (x: any) =>
        x.or(`lead_form.ilike.%${f}%,source.ilike.%${f}%`));
      if (form === f) ids.forEach((id) => matchIds.add(id));
      if (form === 'other') ids.forEach((id) => matchIds.add(id));
      if (shadowedBy.includes(f)) ids.forEach((id) => excludeIds.add(id));
    }
    excludeIds.forEach((id) => matchIds.delete(id));
    if (form === 'other') {
      // Other = contact source has no known form AND linked lead (if
      // any) is not a known-form lead.
      for (const f of LEAD_FORMS) q = q.not('source', 'ilike', `%${f}%`);
      if (matchIds.size) q = q.not('lead_id', 'in', `(${[...matchIds].join(',')})`);
    } else if (matchIds.size) {
      q = q.or(`lead_id.in.(${[...matchIds].join(',')}),source.ilike.%${form}%`);
      for (const f of shadowedBy) q = q.not('source', 'ilike', `%${f}%`);
    } else {
      q = q.ilike('source', `%${form}%`);
      for (const f of shadowedBy) q = q.not('source', 'ilike', `%${f}%`);
    }
  }
  const term = safeSearchTerm(p.get('q'));
  if (term) {
    // Partial email/phone/area search goes through linked leads in DB;
    // name/source/campaign/stage/vertical match on the contact row.
    const digits = term.replace(/\D/g, '');
    const leadIds = await leadIdsFor(svc, (x: any) => x.or(
      `email.ilike.%${term}%,full_name.ilike.%${term}%,areas.ilike.%${term}%` +
      (digits.length >= 7 ? `,phone.ilike.%${digits}%` : '')));
    const ors = ['name', 'source', 'campaign', 'stage', 'vertical', 'timeframe']
      .map((c) => `${c}.ilike.%${term}%`);
    ors.push(`emails.cs.{${term.toLowerCase()}}`, `areas.cs.{${term}}`);
    if (digits) ors.push(`phones.cs.{${digits}}`, `phones.cs.{1${digits}}`);
    if (leadIds.length) ors.push(`lead_id.in.(${leadIds.join(',')})`);
    q = q.or(ors.join(','));
  }
  // CRITICAL: return { q }, never the bare builder. A PostgREST query
  // builder is thenable, so an async function returning it directly
  // makes `await buildQuery(...)` EXECUTE the query and resolve to
  // { data, error, count } — the caller's q.range(...) then throws
  // "s.range is not a function" and the Leads page shows 0 contacts
  // (live Dec 20 + Dec 22, 2026). Wrapping in an object stops the
  // promise machinery from assimilating the builder.
  return { q: q.order('created_at', { ascending: false }).order('id', { ascending: false }) };
}

/** Computed score for just the returned page (events/activities/
 *  consents fetched by contact id — never the whole CRM). */
async function withScores(svc: any, rows: any[]) {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const [ev, ac, co, pr] = await Promise.all([
    svc.from('crm_site_events').select('*').in('contact_id', ids).limit(1000),
    svc.from('crm_activities').select('*').in('contact_id', ids).limit(1000),
    svc.from('crm_consents').select('*').in('contact_id', ids).limit(1000),
    svc.from('c21_portal_listings').select('price_text,city').limit(1000),
  ]);
  const group = (list: any[]) => {
    const m = new Map<string, any[]>();
    for (const x of list || []) if (x.contact_id) m.set(x.contact_id, [...(m.get(x.contact_id) || []), x]);
    return m;
  };
  const evM = group(ev.data), acM = group(ac.data), coM = group(co.data);
  const projects = (pr.data || []).map((x: any) => ({
    price: Number(String(x.price_text || '').replace(/[^0-9.]/g, '')),
    city: String(x.city || '').toLowerCase(),
  })).filter((x: any) => x.price > 0);
  return rows.map((r) => {
    const max = r.budget_max_cents ? r.budget_max_cents / 100 : null;
    const areas = (r.areas || []).map((a: string) => a.toLowerCase());
    const budgetMatchesProject = (!max && !areas.length) ? false : projects.some((x: any) =>
      (!areas.length || areas.some((a: string) => x.city.includes(a) || a.includes(x.city))) &&
      (!max || x.price <= max));
    const s = scoreContact(r as CrmContact, evM.get(r.id) || [], acM.get(r.id) || [],
      coM.get(r.id) || [], { budgetMatchesProject });
    // Phase 4 consent badge: marketing / implied / service-only / none.
    const cons = coM.get(r.id) || [];
    const mkt = r.lead?.marketing_consent === true ||
      cons.some((c: any) => /marketing/i.test(c.channel || '') && c.granted_at && !c.withdrawn_at);
    const implied = !mkt && r.lead?.implied_consent_until &&
      new Date(r.lead.implied_consent_until) > new Date();
    const consentBadge = isDoNotContact(r) ? 'DNC' : mkt ? 'Marketing ✓'
      : implied ? 'Implied' : (r.lead?.contact_consent ? 'Service only' : 'No consent');
    return { ...r, computedScore: s.score, scoreBand: s.band, consentBadge,
      leadForm: leadFormOf(r.source, r.lead), doNotContact: isDoNotContact(r) };
  });
}

export async function GET(req: Request) {
  const auth = await requireCrmTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc } = auth;
  const p = new URL(req.url).searchParams;
  const page = parsePage(p.get('page'));
  const hotOnly = p.get('hot') === '1';
  try {
    if (p.get('export') === '1') {
      // CSV export: loop DB pages server-side, cap 5000 rows.
      const rows: any[] = [];
      for (let pg = 1; rows.length < 5000; pg++) {
        const { from, to } = pageRange(pg, 500);
        const { q } = await buildQuery(svc, member, p);
        const { data, error } = await q.range(from, to);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 500) break;
      }
      const scored = await withScores(svc, rows.slice(0, 5000));
      return NextResponse.json({ rows: hotOnly ? scored.filter((r) => r.computedScore >= 60) : scored },
        { headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (hotOnly) {
      // Hot = computed score >= 60. Candidates are narrowed in DB to
      // contacts carrying a positive signal, scored server-side, then
      // paged — browser still receives one 20-row page + exact total.
      const { q } = await buildQuery(svc, member, p);
      const { data, error } = await q.or(
        'source.ilike.%vip%,source.ilike.%callback%,campaign.ilike.%vip%,' +
        'stage.eq.Contact requested,timeframe.not.is.null,pre_approved.eq.true,' +
        'mortgage_status.ilike.%pre%approved%,score.gte.60').limit(2000);
      if (error) throw error;
      const scored = (await withScores(svc, data || [])).filter((r) => r.computedScore >= 60);
      const { from } = pageRange(page);
      const rows = scored.slice(from, from + CRM_LIST_PAGE_SIZE);
      return NextResponse.json({ rows, total: scored.length, page,
        pageSize: CRM_LIST_PAGE_SIZE, showing: showingText(page, rows.length, scored.length) },
        { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const { from, to } = pageRange(page);
    const { q } = await buildQuery(svc, member, p);
    const { data, error, count } = await q.range(from, to);
    if (error) throw error;
    const rows = await withScores(svc, data || []);
    const total = count ?? rows.length;
    return NextResponse.json({ rows, total, page, pageSize: CRM_LIST_PAGE_SIZE,
      showing: showingText(page, rows.length, total) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Could not load leads.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireCrmTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc, user } = auth;
  const b = await req.json().catch(() => null);
  if (!b) return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  const input = {
    fullName: typeof b.fullName === 'string' ? b.fullName : '',
    phone: typeof b.phone === 'string' ? b.phone : null,
    email: typeof b.email === 'string' ? b.email : null,
    targetProperty: typeof b.targetProperty === 'string' ? b.targetProperty : null,
    buyerType: typeof b.buyerType === 'string' ? b.buyerType : null,
    notes: typeof b.notes === 'string' ? b.notes : null,
    serviceConsent: b.serviceConsent === true,
    marketingConsent: b.marketingConsent === true,
  };
  const errors = validateManualAdd(input);
  if (errors.length) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });
  const vertical = createVertical(member, b.vertical);
  if (!vertical) return NextResponse.json({ error: 'Your role cannot add leads in that vertical.' }, { status: 403 });
  const email = normalizeEmail(input.email);
  const phoneKey = normalizePhoneForMatch(input.phone);
  try {
    // Duplicate check across leads + contacts (normalized email/phone).
    const dupLeadIds = await leadIdsFor(svc, (x: any) => x.or(
      [email ? `email.ilike.${email}` : '', phoneKey ? `phone.ilike.%${phoneKey.slice(-10)}%` : '']
        .filter(Boolean).join(',')));
    let dupContact: any = null;
    if (dupLeadIds.length) {
      const { data } = await svc.from('crm_contacts')
        .select('id,owner_id,vertical,name').in('lead_id', dupLeadIds).limit(1);
      dupContact = data?.[0] || null;
    }
    if (!dupContact && (email || phoneKey)) {
      const ors = [email ? `emails.cs.{${email}}` : '',
        phoneKey ? `phones.cs.{${phoneKey}},phones.cs.{${phoneKey.slice(-10)}}` : '']
        .filter(Boolean).join(',');
      const { data } = await svc.from('crm_contacts')
        .select('id,owner_id,vertical,name').or(ors).limit(1);
      dupContact = data?.[0] || null;
    }
    if (dupLeadIds.length || dupContact) {
      const visible = dupContact && canSeeContactScope(member, dupContact);
      return NextResponse.json({
        error: visible
          ? `Already in the CRM — ${dupContact.name || 'existing lead'}. Open them instead of adding a duplicate.`
          : 'Already in the CRM with that email or phone. No duplicate was created.',
        duplicateContactId: visible ? dupContact.id : null,
      }, { status: 409 });
    }
    const now = new Date().toISOString();
    const areas = typeof b.areas === 'string'
      ? b.areas.split(',').map((s: string) => s.trim()).filter(Boolean).slice(0, 10) : [];
    const { data: lead, error: leadErr } = await svc.from('leads').insert({
      full_name: input.fullName.trim(),
      phone: (input.phone || '').trim() || null,
      email,
      target_property: input.targetProperty?.trim() || null,
      buyer_type: input.buyerType?.trim() || null,
      notes: input.notes?.trim() || null,
      stage: 'New', status: 'new', source: 'crm-manual',
      intent: vertical === 'finance' ? 'finance' : 'buy',
      areas: areas.join(', ') || null,
      budget: typeof b.budget === 'string' ? b.budget.trim().slice(0, 120) || null : null,
      timeframe: typeof b.timeframe === 'string' ? b.timeframe.trim().slice(0, 120) || null : null,
      assigned_agent: member.email, agent_id: user.id,
      contact_consent: true, marketing_consent: input.marketingConsent,
      consent_at: now,
      marketing_consent_at: input.marketingConsent ? now : null,
      is_test: false,
    }).select('id').single();
    if (leadErr) throw leadErr;
    const { data: teams } = await svc.from('crm_teams').select('id').limit(1);
    const { data: contact, error: contactErr } = await svc.from('crm_contacts').insert({
      team_id: teams?.[0]?.id ?? null, lead_id: lead.id, owner_id: user.id,
      vertical, name: input.fullName.trim(),
      emails: email ? [email] : [],
      phones: input.phone?.trim() ? [input.phone.trim()] : [],
      areas, timeframe: typeof b.timeframe === 'string' ? b.timeframe.trim() || null : null,
      source: 'crm-manual', stage: 'New', tags: ['manual-add'], is_test: false,
    }).select('id').single();
    if (contactErr) {
      // Roll back the lead so no orphan row survives a failed add.
      await svc.from('leads').delete().eq('id', lead.id);
      throw contactErr;
    }
    const consentRows = [{
      team_id: teams?.[0]?.id ?? null, contact_id: contact.id,
      channel: 'service_email', granted_at: now,
      method: 'crm_manual_add', form_version: 'crm-add-lead-v1',
    }];
    if (input.marketingConsent) consentRows.push({ ...consentRows[0], channel: 'marketing_email' });
    await svc.from('crm_consents').insert(consentRows);
    return NextResponse.json({ ok: true, contactId: contact.id, leadId: lead.id,
      href: `/crm/leads/${contact.id}` }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Could not add the lead.' }, { status: 500 });
  }
}
