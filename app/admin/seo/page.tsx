// /admin/seo — SEO dashboard (Principal SEO Batch 2 + SEO indexing
// system, Dec 21, 2026). Indexing statuses/reasons come from the
// centralized evaluateProjectIndexing(); eligible-for-indexing is
// always distinguished from actually-indexed-by-Google (unknown
// until Search Console connects).
// Admin-only: proxy.ts gates /admin/* on a session cookie, this page
// checks app_metadata.role === 'admin', and /api/admin/seo verifies
// the JWT server-side. Shows live catalogue/sitemap/health counts and
// honest disconnected states for GSC / GA4 Data API / PageSpeed —
// no rankings, traffic or CWV numbers are invented.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { badgeSnippet } from '../../../lib/builder-badge';
import { missingFactsList, PRIORITY_PROJECTS } from '../../../lib/signup-phase3';

type SeoData = {
  generatedAt: string;
  dbError: string | null;
  catalogue: {
    totalProjects: number;
    indexableProjects: number;
    thinProjectsNoindex: number;
    soldOutOrCancelled: number;
    citiesTotal: number;
    citiesAtSitemapGate: number;
    curatedBuilderProfiles: number;
    dynamicBuilderProfiles: number;
    dynamicBuilders: { slug: string; name: string; projects: number }[];
  };
  landings: { slug: string; h1: string; matches: number; indexable: boolean }[];
  landingGate: number;
  health: {
    ok: boolean;
    checkedAt: string;
    checks: { name: string; ok: boolean; detail: string }[];
    sitemapCounts: Record<string, number | null>;
    weekly?: { weekOf: string; nextWeeklyReview: string; extendedRun: boolean; summary: string };
  } | null;
  integrations: Record<string, { connected?: boolean; note: string; [k: string]: unknown }>;
  queues?: {
    actionQueue: QueueItem[];
    contentOpportunityQueue: QueueItem[];
    note: string;
  };
  indexing?: {
    byStatus: Record<string, number>;
    eligibleForIndexing: number;
    actuallyIndexedByGoogle: number | null;
    actuallyIndexedNote: string;
    duplicateSlugs: { slug: string; count: number }[];
    missingMetadata: Record<string, number>;
    baseline: { capturedAt: string; counts: Record<string, number> };
    snapshotGeneratedAt: string;
    regression: { level: string; blocked: boolean; summary: string } | null;
    lastAuditAt: string | null;
  };
  contentQueue?: {
    items: {
      slug: string | null; title: string; city: string | null;
      status: string; completeness: number; missing: string[];
      priority: string; improvements: string[]; href: string | null;
    }[];
    missingByField: { field: string; projects: number }[];
    totalNeedingContent: number;
    note: string;
  };
  projects?: {
    slug: string | null; title: string | null; city: string | null;
    developer: string | null; status: string; indexable: boolean;
    reason: string; missing: string[]; completeness: number;
    href: string | null;
  }[];
  projectsMatched?: number;
  completeness?: { total: number; rows: CompletenessRow[] };
};
type CompletenessRow = {
  id: string | null; slug: string | null; title: string | null;
  city: string | null; builder: string | null; sellingStatus: string | null;
  factsOnFile: number; missingFacts: string[]; hasPrice: boolean;
  floorPlans: number; recordDate: string | null; href: string | null;
};
const FACT_LABELS: Record<string, string> = {
  builder: 'Builder', deposit: 'Deposit structure', levyCap: 'Levy / development-charge cap',
  assignment: 'Assignment', hst: 'HST treatment', occupancy: 'Occupancy / completion',
  source: 'Source + date',
};
const LABEL_TO_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(FACT_LABELS).map(([k, v]) => [v, k]));
type QueueItem = {
  kind: string; priority: string; title: string; detail: string;
  href: string | null; count: number; gap: number | null;
};

const card: React.CSSProperties = {
  border: '1px solid #263C6D', borderRadius: 16, padding: 18,
  background: 'rgba(14,20,78,.55)', minWidth: 0,
};
const label: React.CSSProperties = {
  fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.75,
};
const big: React.CSSProperties = { fontSize: 30, fontWeight: 800, margin: '6px 0 2px' };

export default function AdminSeoPage() {
  const router = useRouter();
  const [data, setData] = useState<SeoData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);
  const [fCity, setFCity] = useState('');
  const [fBuilder, setFBuilder] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fReason, setFReason] = useState('');
  const [top200Only, setTop200Only] = useState(true);
  const [editing, setEditing] = useState<CompletenessRow | null>(null);
  const [factDrafts, setFactDrafts] = useState<Record<string, { value: string; source: string; sourceDate: string }>>({});
  const [saveMsg, setSaveMsg] = useState('');
  const [badgeQuery, setBadgeQuery] = useState('');
  const [badgeMsg, setBadgeMsg] = useState('');

  const load = useCallback(async (filters?: { city: string; builder: string; status: string; reason: string }) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    const qs = new URLSearchParams();
    if (filters?.city) qs.set('city', filters.city);
    if (filters?.builder) qs.set('builder', filters.builder);
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.reason) qs.set('reason', filters.reason);
    const res = await fetch(`/api/admin/seo${qs.size ? `?${qs}` : ''}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as SeoData & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load SEO data.');
    setData(json);
  }, []);

  const rerun = useCallback(async () => {
    setRerunning(true);
    try {
      await load({ city: fCity, builder: fBuilder, status: fStatus, reason: fReason });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rerun validation.');
    } finally {
      setRerunning(false);
    }
  }, [load, fCity, fBuilder, fStatus, fReason]);

  const exportCsv = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const qs = new URLSearchParams({ export: 'csv' });
    if (fCity) qs.set('city', fCity);
    if (fBuilder) qs.set('builder', fBuilder);
    if (fStatus) qs.set('status', fStatus);
    if (fReason) qs.set('reason', fReason);
    const res = await fetch(`/api/admin/seo?${qs}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'findle-seo-indexing-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }, [fCity, fBuilder, fStatus, fReason]);

  const exportCompletenessCsv = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const qs = new URLSearchParams({ export: 'csv', view: 'completeness' });
    if (top200Only) qs.set('top200', '1');
    const res = await fetch(`/api/admin/seo?${qs}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'findle-project-completeness.csv'; a.click();
    URL.revokeObjectURL(url);
  }, [top200Only]);

  const saveFacts = useCallback(async () => {
    if (!editing?.id) return;
    const facts = Object.entries(factDrafts)
      .filter(([, d]) => d.value.trim())
      .map(([key, d]) => ({ key, value: d.value.trim(), source: d.source.trim(), sourceDate: d.sourceDate }));
    if (!facts.length) { setSaveMsg('Enter at least one fact value.'); return; }
    if (facts.some((f) => !f.source || !f.sourceDate)) {
      setSaveMsg('Every fact needs a source and a source date.'); return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) { setSaveMsg('Not signed in.'); return; }
    const res = await fetch('/api/admin/seo/completeness', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editing.id, facts }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setSaveMsg(json.error || 'Save failed.'); return; }
    setSaveMsg(`Saved. Now ${json.factsOnFile}/7 facts on file. IndexNow: ${
      json.indexNow?.[0]?.dryRun ? 'dry-run (enabled after merge)' : 'submitted'}.`);
    setEditing(null); setFactDrafts({});
    await load();
  }, [editing, factDrafts, load]);

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load SEO data.');
      } finally {
        setLoading(false);
      }
    })();
  }, [load, router]);

  if (loading) return <main style={{ padding: 24 }}><h1>SEO dashboard</h1><p>Loading live counts…</p></main>;
  if (error || !data) return <main style={{ padding: 24 }}><h1>SEO dashboard</h1><p>{error || 'No data.'}</p></main>;

  const c = data.catalogue;
  const failed = data.health?.checks.filter((x) => !x.ok) ?? [];
  const stats: [string, number | string, string][] = [
    ['Catalogue projects', c.totalProjects, 'live rows'],
    ['Indexable projects', c.indexableProjects, 'in projects sitemap'],
    ['Excluded projects', c.thinProjectsNoindex, 'only empty/private/draft/duplicate/restricted — see status breakdown'],
    ['Sold out / cancelled', c.soldOutOrCancelled, 'still indexable + in sitemap (Dec 21, 2026)'],
    ['Cities', c.citiesTotal, `${c.citiesAtSitemapGate} city hubs in sitemap (every city with ≥1 project)`],
    ['Builder profiles', c.curatedBuilderProfiles + c.dynamicBuilderProfiles,
      `${c.curatedBuilderProfiles} curated + ${c.dynamicBuilderProfiles} dynamic (every builder with ≥1 project)`],
    ['Actually indexed by Google', data.indexing?.actuallyIndexedByGoogle ?? 'Unknown',
      data.indexing?.actuallyIndexedNote ?? 'Unknown until Search Console connects'], 
    ['Sitemap URLs', data.health
      ? Object.values(data.health.sitemapCounts).reduce((a: number, n) => a + (n ?? 0), 0)
      : '—',
      data.health
        ? Object.entries(data.health.sitemapCounts).map(([k, v]) => `${k} ${v ?? '?'}`).join(' · ')
        : 'health check unavailable'],
    ['Health checks', data.health ? `${data.health.checks.length - failed.length}/${data.health.checks.length} passing` : '—',
      data.health ? `checked ${new Date(data.health.checkedAt).toLocaleString('en-CA')}` : ''],
  ];

  return (
    <main style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 16px 64px' }}>
      <h1 style={{ fontSize: 32, margin: '0 0 8px' }}>SEO dashboard</h1>
      <p style={{ opacity: 0.85, marginTop: 0 }}>
        Live counts from the catalogue and the public site, generated{' '}
        {new Date(data.generatedAt).toLocaleString('en-CA')}. Nothing here is estimated.
      </p>
      {data.dbError ? <p>Catalogue read error: {data.dbError}</p> : null}

      <section aria-label="Catalogue and sitemap counts"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 14, margin: '20px 0' }}>
        {stats.map(([name, value, note]) => (
          <div key={name} style={card}>
            <div style={label}>{name}</div>
            <div style={big}>{value}</div>
            <div style={{ fontSize: 13, opacity: 0.85 }}>{note}</div>
          </div>
        ))}
      </section>

      <section style={{ ...card, marginBottom: 14 }} aria-label="Health checks">
        <h2 style={{ marginTop: 0 }}>Site health {data.health ? (data.health.ok ? '— all checks passing' : `— ${failed.length} failing`) : '— unavailable'}</h2>
        {data.health ? (
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
            {data.health.checks.map((check) => (
              <li key={check.name}>
                {check.ok ? '✓' : '✗'} {check.name} <span style={{ opacity: 0.75 }}>({check.detail})</span>
              </li>
            ))}
          </ul>
        ) : <p>The live health check could not run. The daily cron is /api/cron/seo-health.</p>}
      </section>

      <section style={{ ...card, marginBottom: 14 }} aria-label="Search-intent landings">
        <h2 style={{ marginTop: 0 }}>Search-intent landings (all indexable since Dec 21, 2026)</h2>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
          {data.landings.map((l) => (
            <li key={l.slug}>
              <a href={`/${l.slug}`}>{l.h1}</a> — {l.matches} matches —{' '}
              {l.indexable ? 'indexable, in sitemap' : 'noindex, out of sitemap'}
            </li>
          ))}
        </ul>
      </section>

      <section style={{ ...card, marginBottom: 14 }} aria-label="Dynamic builder profiles">
        <h2 style={{ marginTop: 0 }}>Dynamic builder profiles (every builder with ≥1 project)</h2>
        {c.dynamicBuilders.length ? (
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
            {c.dynamicBuilders.map((b) => (
              <li key={b.slug}><a href={`/developers/${b.slug}`}>{b.name}</a> — {b.projects} projects</li>
            ))}
          </ul>
        ) : <p>No dynamic builder profiles right now.</p>}
      </section>

      {data.queues ? (
        <>
          <section style={{ ...card, marginBottom: 14 }} aria-label="SEO action queue">
            <h2 style={{ marginTop: 0 }}>Action queue</h2>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
              {data.queues.actionQueue.map((q) => (
                <li key={q.title}>
                  <strong>[{q.priority}]</strong>{' '}
                  {q.href ? <a href={q.href}>{q.title}</a> : q.title}
                  <div style={{ opacity: 0.8 }}>{q.detail}</div>
                </li>
              ))}
            </ul>
          </section>
          <section style={{ ...card, marginBottom: 14 }} aria-label="Content opportunity queue">
            <h2 style={{ marginTop: 0 }}>Content opportunity queue</h2>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
              {data.queues.contentOpportunityQueue.map((q) => (
                <li key={q.title}>
                  <strong>[{q.priority}]</strong>{' '}
                  {q.href ? <a href={q.href}>{q.title}</a> : q.title}
                  <div style={{ opacity: 0.8 }}>{q.detail}</div>
                </li>
              ))}
            </ul>
            <p style={{ fontSize: 13, opacity: 0.8 }}>{data.queues.note}</p>
            {data.health?.weekly ? (
              <p style={{ fontSize: 13, opacity: 0.8 }}>
                Weekly monitoring: week of {data.health.weekly.weekOf}, next review{' '}
                {data.health.weekly.nextWeeklyReview}
                {data.health.weekly.extendedRun ? ' (extended crawl ran)' : ''}.{' '}
                {data.health.weekly.summary}
              </p>
            ) : null}
          </section>
        </>
      ) : null}

      {data.indexing ? (
        <section style={{ ...card, marginBottom: 14 }} aria-label="Indexing status breakdown">
          <h2 style={{ marginTop: 0 }}>Indexing status breakdown (centralized decision)</h2>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
            {Object.entries(data.indexing.byStatus).sort().map(([status, n]) => (
              <li key={status}><strong>{status}</strong>: {n}</li>
            ))}
            <li>Eligible for indexing: {data.indexing.eligibleForIndexing} · Actually indexed by Google: {data.indexing.actuallyIndexedByGoogle ?? 'unknown (Search Console not connected)'}</li>
            <li>Duplicate slugs: {data.indexing.duplicateSlugs.length
              ? data.indexing.duplicateSlugs.map((d) => `${d.slug} x${d.count}`).join(', ')
              : 'none'}</li>
            <li>Missing metadata: {Object.entries(data.indexing.missingMetadata).map(([k, v]) => `${k} ${v}`).join(' · ')}</li>
            <li>Baseline {data.indexing.baseline.capturedAt}: {Object.entries(data.indexing.baseline.counts).map(([k, v]) => `${k} ${v}`).join(' · ')} · last-known-good snapshot {data.indexing.snapshotGeneratedAt}</li>
            <li>Regression vs baseline (5% warn / 10% review / 20% block): {data.indexing.regression
              ? `${data.indexing.regression.level.toUpperCase()} — ${data.indexing.regression.summary}`
              : 'health check unavailable'}</li>
            <li>Last successful SEO audit: {data.indexing.lastAuditAt ? new Date(data.indexing.lastAuditAt).toLocaleString('en-CA') : '—'}</li>
          </ul>
          <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={rerun} disabled={rerunning}>
              {rerunning ? 'Rerunning validation…' : 'Rerun validation'}
            </button>
            <button type="button" onClick={exportCsv}>Export indexing report (CSV)</button>
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 14 }}>
            <label>City <input value={fCity} onChange={(e) => setFCity(e.target.value)} placeholder="brampton" /></label>
            <label>Builder <input value={fBuilder} onChange={(e) => setFBuilder(e.target.value)} placeholder="Mattamy" /></label>
            <label>Status{' '}
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="">All</option>
                {['INDEXABLE','NEEDS_CONTENT','DUPLICATE','PRIVATE','DRAFT','RESTRICTED','REMOVED','TEMPORARY_ERROR'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </label>
            <label>Reason/missing <input value={fReason} onChange={(e) => setFReason(e.target.value)} placeholder="pricing" /></label>
            <button type="button" onClick={rerun} disabled={rerunning}>Apply filters</button>
          </div>
          <p style={{ fontSize: 13, opacity: 0.85 }}>
            {data.projectsMatched ?? 0} project(s) match — showing first {data.projects?.length ?? 0}.
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: 13 }}>
            {(data.projects ?? []).slice(0, 50).map((pr) => (
              <li key={`${pr.slug}-${pr.status}`}>
                {pr.href ? <a href={pr.href}>{pr.title || pr.slug}</a> : (pr.title || pr.slug)}
                {' '}— {pr.city || 'no city'} · {pr.developer || 'no builder'} · <strong>{pr.status}</strong>
                {' '}({pr.completeness}% complete{pr.missing.length ? `; missing ${pr.missing.join(', ')}` : ''})
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.contentQueue ? (
        <section style={{ ...card, marginBottom: 14 }} aria-label="Content improvement queue">
          <h2 style={{ marginTop: 0 }}>Content improvement queue ({data.contentQueue.totalNeedingContent} projects)</h2>
          <p style={{ fontSize: 13, opacity: 0.85 }}>{data.contentQueue.note}</p>
          <p style={{ fontSize: 14 }}>
            Missing by field: {data.contentQueue.missingByField.map((m) => `${m.field} ${m.projects}`).join(' · ') || 'nothing missing'}
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6, fontSize: 13 }}>
            {data.contentQueue.items.slice(0, 30).map((item) => (
              <li key={`${item.slug}-${item.title}`}>
                <strong>[{item.priority}]</strong>{' '}
                {item.href ? <a href={item.href}>{item.title}</a> : item.title}
                {' '}— {item.status}, {item.completeness}% complete; missing {item.missing.join(', ') || 'nothing'}
                <div style={{ opacity: 0.8 }}>{item.improvements.join(' ')}</div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}


      {data.completeness ? (
        <section style={{ ...card, marginBottom: 14 }} aria-label="Project completeness">
          <h2 style={{ marginTop: 0 }}>Projects missing facts ({missingFactsList(data.completeness.rows).length} of {data.completeness.total} published projects)</h2>
          <p style={{ fontSize: 13, opacity: 0.85 }}>
            Google impressions have not been uploaded yet, so this list is sorted by
            Sam&apos;s priority projects first ({PRIORITY_PROJECTS.join(', ')}), then
            fewest of the 7 Truth Sheet facts on file. Upload impressions to re-sort
            by search demand. Missing = Not published — add each fact with its source
            and source date below; Sam supplies builder documents later. Record date
            is the catalogue record date (no updated-at column on file).
          </p>
          <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontSize: 14 }}>
              <input type="checkbox" checked={top200Only}
                onChange={(e) => setTop200Only(e.target.checked)} />{' '}
              Top 200 to fill first
            </label>
            <button type="button" onClick={exportCompletenessCsv}>Export completeness (CSV)</button>
          </p>
          {saveMsg ? <p style={{ fontSize: 14 }}>{saveMsg}</p> : null}
          {editing ? (
            <div style={{ border: '1px solid #263C6D', borderRadius: 12, padding: 14, marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>Add missing facts — {editing.title}</h3>
              {editing.missingFacts.map((label) => {
                const key = LABEL_TO_KEY[label];
                if (!key) return null;
                const d = factDrafts[key] || { value: '', source: '', sourceDate: '' };
                const set = (patch: Partial<typeof d>) =>
                  setFactDrafts((prev) => ({ ...prev, [key]: { ...d, ...patch } }));
                return (
                  <div key={key} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8, fontSize: 14 }}>
                    <strong style={{ minWidth: 180 }}>{label}</strong>
                    {key === 'hst' ? (
                      <select value={d.value} onChange={(e) => set({ value: e.target.value })}>
                        <option value="">Select…</option>
                        <option value="net">Price net of HST rebate</option>
                        <option value="inclusive">HST included</option>
                        <option value="exclusive">HST extra</option>
                      </select>
                    ) : (
                      <input value={d.value} placeholder="Value as published"
                        onChange={(e) => set({ value: e.target.value })} style={{ minWidth: 240 }} />
                    )}
                    <input value={d.source} placeholder="Source (required)"
                      onChange={(e) => set({ source: e.target.value })} />
                    <input type="date" value={d.sourceDate} aria-label="Source date (required)"
                      onChange={(e) => set({ sourceDate: e.target.value })} />
                  </div>
                );
              })}
              <p style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={saveFacts}>Save facts</button>
                <button type="button" onClick={() => { setEditing(null); setFactDrafts({}); }}>Cancel</button>
              </p>
            </div>
          ) : null}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
              <thead><tr>
                {['#', 'Project', 'City', 'Builder', 'Facts', 'Missing', 'Price', 'Floor plans', 'Record date', ''].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid #263C6D' }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {(top200Only ? missingFactsList(data.completeness.rows).slice(0, 200) : missingFactsList(data.completeness.rows)).map((r, i) => (
                  <tr key={`${r.id}-${r.slug}`}>
                    <td style={{ padding: '6px 8px' }}>{i + 1}</td>
                    <td style={{ padding: '6px 8px' }}>{r.href ? <a href={r.href}>{r.title || r.slug}</a> : (r.title || r.slug)}</td>
                    <td style={{ padding: '6px 8px' }}>{r.city || 'Not published'}</td>
                    <td style={{ padding: '6px 8px' }}>{r.builder || 'Not published'}</td>
                    <td style={{ padding: '6px 8px' }}>{r.factsOnFile}/7</td>
                    <td style={{ padding: '6px 8px' }}>{r.missingFacts.join(', ') || 'none'}</td>
                    <td style={{ padding: '6px 8px' }}>{r.hasPrice ? 'yes' : 'no'}</td>
                    <td style={{ padding: '6px 8px' }}>{r.floorPlans}</td>
                    <td style={{ padding: '6px 8px' }}>{r.recordDate ? new Date(r.recordDate).toLocaleDateString('en-CA') : '—'}</td>
                    <td style={{ padding: '6px 8px' }}>
                      {r.missingFacts.length ? (
                        <button type="button" onClick={() => { setEditing(r); setFactDrafts({}); setSaveMsg(''); }}>
                          Add facts
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {data.completeness ? (
        <section style={{ ...card, marginBottom: 14 }} aria-label="Builder badge outreach list">
          <h2 style={{ marginTop: 0 }}>Builder badge outreach ({data.completeness.rows.filter((r) => r.slug).length} projects)</h2>
          <p style={{ fontSize: 13, opacity: 0.85 }}>
            Every published project with its “View on Findle” badge snippet, for builder
            outreach emails. Nothing is sent from here — copy a snippet, or export all as CSV.
            Public explainer: <a href="/builders/featured">/builders/featured</a>
          </p>
          <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={badgeQuery} onChange={(e) => setBadgeQuery(e.target.value)}
              placeholder="Filter by project, city or builder" style={{ minWidth: 260 }} />
            <button type="button" onClick={() => {
              const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
              const rows = data.completeness!.rows.filter((r) => r.slug);
              const csv = ['project,city,builder,project_url,badge_snippet',
                ...rows.map((r) => [r.title, r.city, r.builder,
                  `https://www.findle.global/projects/${r.slug}`,
                  badgeSnippet(r.slug!, r.title || '')].map(cell).join(','))].join('\n');
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
              a.download = 'findle-builder-badge-snippets.csv'; a.click();
              URL.revokeObjectURL(a.href);
            }}>Export all snippets (CSV)</button>
            {badgeMsg ? <span style={{ fontSize: 13 }}>{badgeMsg}</span> : null}
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
              <thead><tr>
                {['Project', 'City', 'Builder', 'Badge snippet', ''].map((h) => (
                  <th key={h} style={{ textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid #263C6D' }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {data.completeness.rows
                  .filter((r) => r.slug && (!badgeQuery.trim() ||
                    `${r.title} ${r.city} ${r.builder}`.toLowerCase().includes(badgeQuery.trim().toLowerCase())))
                  .slice(0, 200)
                  .map((r) => (
                    <tr key={`badge-${r.id}-${r.slug}`}>
                      <td style={{ padding: '6px 8px' }}>{r.href ? <a href={r.href}>{r.title || r.slug}</a> : (r.title || r.slug)}</td>
                      <td style={{ padding: '6px 8px' }}>{r.city || 'Not published'}</td>
                      <td style={{ padding: '6px 8px' }}>{r.builder || 'Not published'}</td>
                      <td style={{ padding: '6px 8px' }}>
                        <input readOnly value={badgeSnippet(r.slug!, r.title || '')}
                          aria-label={`Badge snippet for ${r.title || r.slug}`}
                          style={{ width: 340, fontFamily: 'monospace', fontSize: 11 }} />
                      </td>
                      <td style={{ padding: '6px 8px' }}>
                        <button type="button" onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(badgeSnippet(r.slug!, r.title || ''));
                            setBadgeMsg(`Copied snippet for ${r.title || r.slug}.`);
                          } catch { setBadgeMsg('Copy failed — select the snippet text manually.'); }
                        }}>Copy</button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 13, opacity: 0.85 }}>Showing first 200 matches — filter to narrow, CSV exports every project.</p>
        </section>
      ) : null}

      <section style={card} aria-label="Integrations">
        <h2 style={{ marginTop: 0 }}>Integrations</h2>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
          <li><strong>Google Search Console:</strong> not connected. {data.integrations.googleSearchConsole.note}</li>
          <li><strong>GA4 reporting:</strong> not connected. {data.integrations.ga4DataApi.note}</li>
          <li><strong>PageSpeed Insights:</strong> not connected. {data.integrations.pageSpeedInsights.note}</li>
          <li><strong>IndexNow:</strong> {data.integrations.indexNow.note}</li>
          <li><strong>SEO health cron:</strong> {data.integrations.seoHealthCron.note} Daily at 11:15 UTC.</li>
        </ul>
        <p style={{ fontSize: 14 }}>
          Related: <a href="/crm/seo-phase3">SEO Phase 3 workspace</a> ·{' '}
          <a href="/crm/ai-visibility">AI visibility</a> ·{' '}
          <a href="/sitemap.xml">sitemap index</a> · <a href="/robots.txt">robots.txt</a>
        </p>
      </section>
    </main>
  );
}
