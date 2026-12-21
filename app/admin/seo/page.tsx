// /admin/seo — SEO dashboard (Principal SEO Batch 2, Dec 21, 2026).
// Admin-only: proxy.ts gates /admin/* on a session cookie, this page
// checks app_metadata.role === 'admin', and /api/admin/seo verifies
// the JWT server-side. Shows live catalogue/sitemap/health counts and
// honest disconnected states for GSC / GA4 Data API / PageSpeed —
// no rankings, traffic or CWV numbers are invented.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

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
};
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

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Not signed in.');
    const res = await fetch('/api/admin/seo', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as SeoData & { error?: string };
    if (!res.ok) throw new Error(json.error || 'Could not load SEO data.');
    setData(json);
  }, []);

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
    ['Thin projects (noindex)', c.thinProjectsNoindex, 'index-everything: gate removed Dec 21, 2026'],
    ['Sold out / cancelled', c.soldOutOrCancelled, 'out of sitemap'],
    ['Cities', c.citiesTotal, `${c.citiesAtSitemapGate} at ≥6 sitemap gate`],
    ['Builder profiles', c.curatedBuilderProfiles + c.dynamicBuilderProfiles,
      `${c.curatedBuilderProfiles} curated + ${c.dynamicBuilderProfiles} dynamic (≥3 projects)`],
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
        <h2 style={{ marginTop: 0 }}>Search-intent landings (indexable at ≥{data.landingGate} matches)</h2>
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
        <h2 style={{ marginTop: 0 }}>Dynamic builder profiles (≥3 projects)</h2>
        {c.dynamicBuilders.length ? (
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
            {c.dynamicBuilders.map((b) => (
              <li key={b.slug}><a href={`/developers/${b.slug}`}>{b.name}</a> — {b.projects} projects</li>
            ))}
          </ul>
        ) : <p>No builder outside the curated profiles clears the ≥3-project gate right now.</p>}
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
