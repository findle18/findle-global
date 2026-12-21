// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
// /my/projects — My Projects: saved projects with live price/status
// pulled from the same c21_portal_listings records as the public
// directory (one canonical query — never a second copy of the data).
// Alert toggles per project (price change, new release, selling-status
// change) live on the saved row and link through to /alerts for the
// threshold-based price-drop watches.
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import {
  ALERT_TOGGLE_LABELS,
  savedProjectPriceDisplay,
  type AlertToggleKey,
  type ClientSavedProject,
} from '../../../lib/client-app';
import { displayStatusText } from '../../../lib/status';
import { projectUrl } from '../../../lib/project-url';
import type { AlertListingRow } from '../../../lib/alerts';

interface ProjectHit extends AlertListingRow {
  id: string;
}

const TOGGLES: AlertToggleKey[] = ['alert_price_change', 'alert_new_release', 'alert_status_change'];

export default function MyProjectsClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState<ClientSavedProject[]>([]);
  const [live, setLive] = useState<Map<string, AlertListingRow & { id: string; selling_status?: string | null }>>(new Map());
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ProjectHit[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadSaved = useCallback(async () => {
    const { data: rows, error: err } = await supabase
      .from('client_saved_projects')
      .select('*')
      .order('created_at', { ascending: false });
    if (err) {
      setError(err.message);
      return;
    }
    const list = (rows || []) as ClientSavedProject[];
    setSaved(list);
    if (list.length > 0) {
      const { data: liveRows } = await supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, beds_text, highlights, selling_status')
        .in(
          'id',
          list.map((s) => s.listing_id),
        );
      const map = new Map<string, AlertListingRow & { id: string; selling_status?: string | null }>();
      for (const row of (liveRows || []) as (AlertListingRow & { id: string; selling_status?: string | null })[]) {
        map.set(row.id, row);
      }
      setLive(map);
    } else {
      setLive(new Map());
    }
  }, []);

  useEffect(() => {
    async function gate() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push('/sign-in?next=/my/projects');
        return;
      }
      await loadSaved();
      setLoading(false);
    }
    gate();
  }, [router, loadSaved]);

  const search = useCallback((q: string) => {
    setQuery(q);
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    timer.current = setTimeout(async () => {
      const { data } = await supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, beds_text, highlights')
        .ilike('title', `%${q.trim()}%`)
        .limit(10);
      setHits((data || []) as ProjectHit[]);
    }, 300);
  }, []);

  async function saveProject(hit: ProjectHit) {
    setError('');
    setNotice('');
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push('/sign-in?next=/my/projects');
      return;
    }
    const { error: err } = await supabase.from('client_saved_projects').insert({
      user_id: user.id,
      listing_id: hit.id,
      project_slug: hit.slug || null,
      project_title: hit.title || null,
    });
    if (err) {
      setError(err.code === '23505' ? 'That project is already saved.' : err.message);
      return;
    }
    setNotice(`Saved ${hit.title || 'project'}.`);
    setHits([]);
    setQuery('');
    await loadSaved();
  }

  async function toggleAlert(row: ClientSavedProject, key: AlertToggleKey) {
    const { error: err } = await supabase
      .from('client_saved_projects')
      .update({ [key]: !row[key] })
      .eq('id', row.id);
    if (err) setError(err.message);
    else await loadSaved();
  }

  async function removeSaved(row: ClientSavedProject) {
    const { error: err } = await supabase.from('client_saved_projects').delete().eq('id', row.id);
    if (err) setError(err.message);
    else await loadSaved();
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-white">
        <h1 className="text-[26px] font-bold">My Projects</h1>
        <p className="mt-2 text-white/70">Loading your saved projects…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">My Projects</h1>
      <p className="mt-1 text-[14px] text-white/70">
        Saved projects with live prices from the public directory. Set a price-drop threshold on{' '}
        <Link href="/alerts" className="text-[#42E5F7] underline">My alerts</Link>.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}

      <section className="mt-6">
        <label htmlFor="project-search" className="text-[14px] font-semibold">Save a project</label>
        <input
          id="project-search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="Search projects by name…"
          className="mt-2 w-full rounded-lg border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[15px] text-white placeholder:text-white/40"
        />
        {hits.length > 0 ? (
          <ul className="mt-2 overflow-hidden rounded-lg border border-[#263C6D] bg-[#0E144E]">
            {hits.map((hit) => {
              const price = savedProjectPriceDisplay(hit);
              return (
                <li key={hit.id} className="flex items-center justify-between gap-3 border-b border-[#263C6D] px-4 py-3 last:border-b-0">
                  <span>
                    <span className="block text-[15px] font-semibold">{hit.title}</span>
                    <span className="block text-[13px] text-white/60">
                      {hit.city || 'City not published'} · {price.text} · {price.basisLabel}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => saveProject(hit)}
                    className="shrink-0 rounded-full bg-[#42E5F7] px-4 py-2 text-[13px] font-bold text-[#060D36]"
                  >
                    Save
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section className="mt-8 space-y-4">
        {saved.length === 0 ? (
          <p className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
            No saved projects yet. Search above to save one — its live price and selling status will show here, and
            you can turn each alert on or off per project.
          </p>
        ) : (
          saved.map((row) => {
            const liveRow = live.get(row.listing_id);
            const price = liveRow ? savedProjectPriceDisplay(liveRow) : null;
            return (
              <article key={row.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {liveRow ? (
                      <Link href={projectUrl({ slug: liveRow.slug, id: row.listing_id })} className="text-[17px] font-bold text-[#42E5F7] underline">
                        {liveRow.title || row.project_title || 'Saved project'}
                      </Link>
                    ) : (
                      <span className="text-[17px] font-bold">{row.project_title || 'Saved project'}</span>
                    )}
                    <p className="mt-1 text-[14px] text-white/70">
                      {liveRow ? (
                        <>
                          {price?.text} · {price?.basisLabel} · {displayStatusText(liveRow.selling_status || null)}
                        </>
                      ) : (
                        'This project is no longer listed — its live price is unavailable.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSaved(row)}
                    className="shrink-0 text-[13px] font-semibold text-white/60 underline hover:text-white"
                  >
                    Remove
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {TOGGLES.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleAlert(row, key)}
                      aria-pressed={row[key]}
                      className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                        row[key] ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-white/70'
                      }`}
                    >
                      {ALERT_TOGGLE_LABELS[key]}: {row[key] ? 'On' : 'Off'}
                    </button>
                  ))}
                </div>
              </article>
            );
          })
        )}
      </section>
    </main>
  );
}
