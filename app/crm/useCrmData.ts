'use client';
// Shared CRM data load (Phase 2). Reads through the signed-in browser
// client so Supabase RLS enforces Phase 1 roles/verticals: owner all,
// agent own/unassigned realty, broker finance only. Optional tables
// (leads lite, appointments) fail soft to empty — never block the CRM.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  scoreContact, DEFAULT_SCORE_POINTS,
  type CrmContact, type CrmSiteEvent, type CrmActivity, type CrmConsent,
  type ScorePoints, type ScoreResult,
} from '../../lib/crm-phase2';
import type { WaMessage } from '../../lib/crm-phase4';
import { fetchAllPages } from '../../lib/crm-pagination';

export type CrmTaskRow = {
  id: string; title: string; lead_id: string | null; deal_id: string | null;
  contact_id?: string | null; assignee_id?: string | null;
  due_date: string | null; due_at?: string | null; priority: string;
  done: boolean; done_at: string | null; created_at: string;
};
export type DealRow = {
  id: string; lead_id: string | null; contact_id?: string | null;
  project_title: string; unit: string | null; status: string;
  condition_deadline: string | null; firm_date: string | null;
  closing_date: string | null; occupancy_date?: string | null;
  aps_date?: string | null; created_at: string;
};
export type DepositRow = { id: string; deal_id: string; label: string; due_date: string; amount_cents: number; paid_on: string | null };
export type TeamMember = { id: string; user_id: string; email: string | null; role: string; vertical: string };
export type LeadLite = { id: string; target_property: string | null; budget: string | null; assigned_agent: string | null; lead_form: string | null; source_sheet: string | null; source: string | null };
export type ProjectLite = { id: string; slug: string | null; title: string | null; price_text: string | null; city: string | null; selling_status: string | null };
export type AppointmentRow = { id: string; starts_at?: string | null; scheduled_at?: string | null; title?: string | null; type?: string | null; status?: string | null; lead_id?: string | null };

export function loadScorePoints(): ScorePoints {
  try {
    const raw = window.localStorage.getItem('findle-crm-score-points');
    if (raw) return { ...DEFAULT_SCORE_POINTS, ...JSON.parse(raw) };
  } catch { /* defaults */ }
  return DEFAULT_SCORE_POINTS;
}

// Speed Dec 16: this hook fires 12 queries (~7,400 rows) and remounted on
// every CRM navigation — Today→Leads→Pipeline re-downloaded everything
// 3x. Cache the snapshot 60s across mounts + dedupe in-flight loads.
// reload() (mutation call sites) always forces a fresh fetch.
type CrmSnapshot = {
  contacts: CrmContact[]; events: CrmSiteEvent[]; activities: CrmActivity[];
  consents: CrmConsent[]; tasks: CrmTaskRow[]; deals: DealRow[];
  deposits: DepositRow[]; members: TeamMember[]; leadsLite: LeadLite[];
  projects: ProjectLite[]; appointments: AppointmentRow[]; waMessages: WaMessage[];
};
let crmCache: { at: number; snap: CrmSnapshot } | null = null;
let crmInflight: Promise<CrmSnapshot> | null = null;
let pointsCacheAt = 0;

async function fetchCrmSnapshot(): Promise<CrmSnapshot> {
  // Completeness-critical lists (contacts, consents, tasks, leads) are
  // paginated to the end — a fixed .limit() silently hid every row past
  // the cap (759 bulk-assign tasks vs the old 500 cap, Dec 16). Each
  // paginated query carries a deterministic order with an id tiebreak
  // so pages cannot overlap or skip. Recency feeds (events, activities,
  // WhatsApp) stay capped at the latest 1000 on purpose: they grow
  // unbounded and only feed scoring / recent views.
  const [c, e, a, co, t, d, dep, m, l, pr, ap, wa] = await Promise.all([
    fetchAllPages((from, to) => supabase.from('crm_contacts').select('*')
      .order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to)),
    supabase.from('crm_site_events').select('*').order('occurred_at', { ascending: false }).limit(1000),
    supabase.from('crm_activities').select('*').order('occurred_at', { ascending: false }).limit(1000),
    fetchAllPages((from, to) => supabase.from('crm_consents').select('*')
      .order('id', { ascending: true }).range(from, to)),
    fetchAllPages((from, to) => supabase.from('crm_tasks').select('*')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
    supabase.from('deals').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('deal_deposits').select('*').order('due_date', { ascending: true }).limit(500),
    supabase.from('crm_team_members').select('*'),
    fetchAllPages((from, to) => supabase.from('leads')
      .select('id, target_property, budget, assigned_agent, lead_form, source_sheet, source')
      .order('id', { ascending: true }).range(from, to)),
    supabase.from('c21_portal_listings').select('id, slug, title, price_text, city, selling_status').limit(1000),
    supabase.from('appointments').select('*').limit(200),
    supabase.from('whatsapp_messages').select('id, direction, wa_id, contact_name, lead_id, body, message_type, status, wa_timestamp, created_at').order('created_at', { ascending: false }).limit(1000),
  ]);
  if (c.error) throw c.error;
  let leadsLite: LeadLite[];
  if (l.error) {
    const legacy = await fetchAllPages((from, to) => supabase.from('leads')
      .select('id, target_property, budget, assigned_agent, source')
      .order('id', { ascending: true }).range(from, to));
    leadsLite = legacy.error ? [] : ((legacy.data || []) as LeadLite[]);
  } else {
    leadsLite = (l.data || []) as LeadLite[];
  }
  return {
    contacts: (c.data || []) as CrmContact[],
    events: e.error ? [] : ((e.data || []) as CrmSiteEvent[]),
    activities: a.error ? [] : ((a.data || []) as CrmActivity[]),
    consents: co.error ? [] : ((co.data || []) as CrmConsent[]),
    tasks: t.error ? [] : ((t.data || []) as CrmTaskRow[]),
    deals: d.error ? [] : ((d.data || []) as DealRow[]),
    deposits: dep.error ? [] : ((dep.data || []) as DepositRow[]),
    members: m.error ? [] : ((m.data || []) as TeamMember[]),
    leadsLite,
    projects: pr.error ? [] : ((pr.data || []) as ProjectLite[]),
    appointments: ap.error ? [] : ((ap.data || []) as AppointmentRow[]),
    waMessages: wa.error ? [] : ((wa.data || []) as WaMessage[]),
  };
}

export function useCrmData() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contacts, setContacts] = useState<CrmContact[]>([]);
  const [events, setEvents] = useState<CrmSiteEvent[]>([]);
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [consents, setConsents] = useState<CrmConsent[]>([]);
  const [tasks, setTasks] = useState<CrmTaskRow[]>([]);
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [leadsLite, setLeadsLite] = useState<LeadLite[]>([]);
  const [projects, setProjects] = useState<ProjectLite[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [waMessages, setWaMessages] = useState<WaMessage[]>([]);
  const [points, setPoints] = useState<ScorePoints>(() => (typeof window === 'undefined' ? DEFAULT_SCORE_POINTS : loadScorePoints()));

  const apply = useCallback((snap: CrmSnapshot) => {
    setContacts(snap.contacts); setEvents(snap.events); setActivities(snap.activities);
    setConsents(snap.consents); setTasks(snap.tasks); setDeals(snap.deals);
    setDeposits(snap.deposits); setMembers(snap.members); setLeadsLite(snap.leadsLite);
    setProjects(snap.projects); setAppointments(snap.appointments); setWaMessages(snap.waMessages);
    setError(null);
  }, []);

  const load = useCallback(async (force: boolean) => {
    if (!force && crmCache && Date.now() - crmCache.at < 60_000) {
      apply(crmCache.snap); setLoading(false); return;
    }
    if (!force && crmInflight) {
      try { apply(await crmInflight); } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Could not load CRM data.');
      } finally { setLoading(false); }
      return;
    }
    setLoading(true);
    const p = fetchCrmSnapshot();
    crmInflight = p;
    try {
      const snap = await p;
      crmCache = { at: Date.now(), snap };
      apply(snap);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load CRM data.');
    } finally {
      if (crmInflight === p) crmInflight = null;
      setLoading(false);
    }
  }, [apply]);

  const reload = useCallback(() => load(true), [load]);

  useEffect(() => { load(false); }, [load]);
  // Shared server scoring points (Dec 15): owner saves in Settings,
  // every device reads the same points. localStorage is only a cache.
  useEffect(() => {
    if (Date.now() - pointsCacheAt < 5 * 60_000) return;
    pointsCacheAt = Date.now();
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const res = await fetch('/api/crm/workspace?view=scoring', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const j = await res.json().catch(() => ({}));
        if (res.ok && j.scoring?.points) {
          setPoints({ ...DEFAULT_SCORE_POINTS, ...j.scoring.points });
          try { window.localStorage.setItem('findle-crm-score-points', JSON.stringify(j.scoring.points)); } catch { /* cache only */ }
        }
      } catch { /* cached points stand */ }
    })();
  }, []);

  const byContact = useMemo(() => {
    const ev = new Map<string, CrmSiteEvent[]>();
    const ac = new Map<string, CrmActivity[]>();
    const co = new Map<string, CrmConsent[]>();
    for (const x of events) if (x.contact_id) ev.set(x.contact_id, [...(ev.get(x.contact_id) || []), x]);
    for (const x of activities) if (x.contact_id) ac.set(x.contact_id, [...(ac.get(x.contact_id) || []), x]);
    for (const x of consents) if (x.contact_id) co.set(x.contact_id, [...(co.get(x.contact_id) || []), x]);
    return { ev, ac, co };
  }, [events, activities, consents]);

  const leadLiteById = useMemo(() => new Map(leadsLite.map((l) => [l.id, l])), [leadsLite]);

  // Parsed once per project load — was regex-parsing 861 prices per contact.
  const parsedProjects = useMemo(() => projects.map((p) => ({
    price: Number(String(p.price_text || '').replace(/[^0-9.]/g, '')),
    city: (p.city || '').toLowerCase(),
  })).filter((p) => p.price > 0), [projects]);

  const budgetMatches = useCallback((c: CrmContact): boolean => {
    const max = c.budget_max_cents ? c.budget_max_cents / 100 : null;
    const areas = (c.areas || []).map((a) => a.toLowerCase());
    if (!max && !areas.length) return false;
    return parsedProjects.some((p) => {
      const areaOk = !areas.length || areas.some((a) => p.city.includes(a) || a.includes(p.city));
      const priceOk = !max || p.price <= max;
      return areaOk && priceOk;
    });
  }, [parsedProjects]);

  const scoreOf = useCallback((c: CrmContact): ScoreResult => scoreContact(
    c, byContact.ev.get(c.id) || [], byContact.ac.get(c.id) || [], byContact.co.get(c.id) || [],
    { points, budgetMatchesProject: budgetMatches(c) },
  ), [byContact, points, budgetMatches]);

  const realContacts = useMemo(() => contacts.filter((c) => !c.is_test), [contacts]);

  return {
    loading, error, reload, contacts, realContacts, events, activities, consents,
    tasks, deals, deposits, members, leadsLite, leadLiteById, projects,
    appointments, waMessages, byContact, scoreOf, points,
  };
}

export const cardCls = 'min-w-0 bg-white border border-[#e4e7ee] rounded-[18px] shadow-[0_1px_1px_rgba(11,19,48,0.04),0_16px_36px_-24px_rgba(11,19,48,0.28)] p-5';
export const labelCls = 'text-[11px] font-bold uppercase tracking-[0.16em] text-[#0b7f9a]';
export const headingStyle = { fontFamily: 'var(--font-inter-tight), var(--font-inter), system-ui, sans-serif' } as const;
export const labelStyle = { fontFamily: 'var(--font-source-code-pro), monospace' } as const;

export function scoreBadge(band: string, score: number) {
  const color = band === 'Hot' ? '#DC2626' : band === 'Warm' ? '#D97706' : '#5B6B8C';
  return { color, borderColor: color };
}
