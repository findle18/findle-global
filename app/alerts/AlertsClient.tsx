'use client';

// /alerts — Phase B: saved searches + price-drop alerts (preview only).
//
// Auth is the EXISTING /sign-in page (email + password, real Supabase
// session). Signed-out visitors are sent there with ?next=/alerts.
// All reads/writes go through the browser Supabase client, so RLS is
// the enforcement: a user only ever sees their own rows (see migration
// 20261125_phase_b_alerts.sql — own-rows-only policies, anon gets
// nothing). No SMS OTP sign-in exists here: Twilio is not configured
// and /api/otp/send returns 503.
//
// Matching rules live in lib/alerts.ts: a saved search matches live
// c21_portal_listings rows only; "Pricing TBA" never counts as a price.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import ConsentLinks from '../components/ConsentLinks';
import CreateFreeAccountLink from '../components/CreateFreeAccountLink';
import { trackEvent } from '../../lib/analytics';
import {
  normalizeFilters,
  priceDropTriggered,
  livePriceCents,
  livePriceBasis,
  dollarsToCents,
  formatCents,
  priceBasisLabel,
  type SavedSearchFilters,
  type AlertListingRow,
} from '../../lib/alerts';

interface SavedSearchRow {
  id: string;
  name: string;
  filters: SavedSearchFilters;
  email_alerts: boolean;
  created_at: string;
}

interface PriceDropRow {
  id: string;
  listing_id: string;
  project_slug: string | null;
  project_title: string | null;
  threshold_price_cents: number;
  threshold_price_basis: string;
  last_known_price_cents: number | null;
  created_at: string;
}

interface RecordedAlertRow {
  id: string;
  kind: 'new_match' | 'price_drop';
  project_slug: string | null;
  project_title: string | null;
  detail: Record<string, unknown>;
  status: string;
  read_at: string | null;
  created_at: string;
}

interface ProjectHit extends AlertListingRow {
  id: string;
}

function dollarsToInput(cents: number | null | undefined): string {
  if (cents == null) return '';
  return String(Math.round(cents / 100));
}

export default function AlertsClient() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [searches, setSearches] = useState<SavedSearchRow[]>([]);
  const [watches, setWatches] = useState<PriceDropRow[]>([]);
  const [recorded, setRecorded] = useState<RecordedAlertRow[]>([]);
  const [livePrices, setLivePrices] = useState<Map<string, AlertListingRow>>(new Map());

  // Saved-search form (create + edit share it).
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formMinPrice, setFormMinPrice] = useState('');
  const [formMaxPrice, setFormMaxPrice] = useState('');
  const [formMinBeds, setFormMinBeds] = useState('');
  const [formHomeType, setFormHomeType] = useState('');
  // CASL (Phase 1 item 1.6): email alerts are a marketing opt-in and must
  // be UNCHECKED by default. Editing an existing search restores its saved
  // value via startEdit; only a NEW search starts unchecked.
  const [formEmailAlerts, setFormEmailAlerts] = useState(false);
  const [formWhatsAppAlerts, setFormWhatsAppAlerts] = useState(false);
  const [formBusy, setFormBusy] = useState(false);

  // Price-drop watch form.
  const [watchQuery, setWatchQuery] = useState('');
  const [watchHits, setWatchHits] = useState<ProjectHit[]>([]);
  const [watchProject, setWatchProject] = useState<ProjectHit | null>(null);
  const [watchThreshold, setWatchThreshold] = useState('');
  const [watchBusy, setWatchBusy] = useState(false);
  const watchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadAll = useCallback(async () => {
    const { data: s } = await supabase
      .from('saved_searches')
      .select('id, name, filters, email_alerts, created_at')
      .order('created_at', { ascending: false });
    setSearches((s || []) as SavedSearchRow[]);
    const { data: w } = await supabase
      .from('price_drop_alerts')
      .select('id, listing_id, project_slug, project_title, threshold_price_cents, threshold_price_basis, last_known_price_cents, created_at')
      .order('created_at', { ascending: false });
    const watchRows = (w || []) as PriceDropRow[];
    setWatches(watchRows);
    const { data: r } = await supabase
      .from('saved_search_alerts')
      .select('id, kind, project_slug, project_title, detail, status, read_at, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    setRecorded((r || []) as RecordedAlertRow[]);
    // Live prices for watched projects (one canonical query — the same
    // c21_portal_listings rows the public directory reads).
    if (watchRows.length > 0) {
      const { data: live } = await supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, beds_text, highlights')
        .in('id', watchRows.map((x) => x.listing_id));
      const map = new Map<string, AlertListingRow>();
      for (const row of (live || []) as (AlertListingRow & { id: string })[]) map.set(row.id, row);
      setLivePrices(map);
    } else {
      setLivePrices(new Map());
    }
  }, []);

  useEffect(() => {
    async function gate() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        // Move 1 (Dec 10, 2026): alert intent from a guest gets a
        // create-account prompt here instead of a silent redirect.
        setGuest(true);
        setLoading(false);
        trackEvent('alert_prompt_shown', { path: '/alerts' });
        return;
      }
      setUserEmail(user.email || null);
      await loadAll();
      setLoading(false);
    }
    gate();
  }, [router, loadAll]);

  // Live project search for the price-drop picker (real listings only).
  useEffect(() => {
    const q = watchQuery.trim();
    if (q.length < 2 || watchProject) {
      setWatchHits([]);
      return;
    }
    if (watchTimer.current) clearTimeout(watchTimer.current);
    watchTimer.current = setTimeout(() => {
      supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, beds_text, highlights')
        .ilike('title', `%${q}%`)
        .order('created_at', { ascending: false })
        .limit(6)
        .then(({ data }) => setWatchHits((data || []) as ProjectHit[]));
    }, 250);
    return () => {
      if (watchTimer.current) clearTimeout(watchTimer.current);
    };
  }, [watchQuery, watchProject]);

  function resetForm() {
    setEditingId(null);
    setFormName('');
    setFormCity('');
    setFormMinPrice('');
    setFormMaxPrice('');
    setFormMinBeds('');
    setFormHomeType('');
    setFormEmailAlerts(false);
  }

  function startEdit(s: SavedSearchRow) {
    setEditingId(s.id);
    setFormName(s.name);
    setFormCity(s.filters.city || '');
    setFormMinPrice(dollarsToInput(s.filters.min_price_cents));
    setFormMaxPrice(dollarsToInput(s.filters.max_price_cents));
    setFormMinBeds(s.filters.min_beds != null ? String(s.filters.min_beds) : '');
    setFormHomeType(s.filters.home_type || '');
    setFormEmailAlerts(s.email_alerts);
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!formName.trim()) {
      setError('Give this saved search a name.');
      return;
    }
    const minCents = formMinPrice.trim() ? dollarsToCents(Number(formMinPrice)) : null;
    const maxCents = formMaxPrice.trim() ? dollarsToCents(Number(formMaxPrice)) : null;
    if ((formMinPrice.trim() && minCents === null) || (formMaxPrice.trim() && maxCents === null)) {
      setError('Prices must be whole-dollar amounts above $0.');
      return;
    }
    const { filters, error: filterError } = normalizeFilters({
      city: formCity,
      min_price_cents: minCents,
      max_price_cents: maxCents,
      min_beds: formMinBeds.trim() ? Number(formMinBeds) : null,
      home_type: formHomeType,
    });
    if (filterError) {
      setError(filterError);
      return;
    }
    setFormBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/sign-in?next=/alerts');
        return;
      }
      if (editingId) {
        const { error: err } = await supabase
          .from('saved_searches')
          .update({ name: formName.trim(), filters, email_alerts: formEmailAlerts })
          .eq('id', editingId);
        if (err) throw err;
        setNotice(`Saved search "${formName.trim()}" updated.`);
      } else {
        const { error: err } = await supabase
          .from('saved_searches')
          .insert({ user_id: user.id, name: formName.trim(), filters, email_alerts: formEmailAlerts });
        if (err) throw err;
        setNotice(`Saved search "${formName.trim()}" created. You will be alerted when a new project matches it.`);
      }
      resetForm();
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save this search.');
    } finally {
      setFormBusy(false);
    }
  }

  async function deleteSearch(id: string, name: string) {
    if (!window.confirm(`Delete the saved search "${name}"? Its recorded alerts stay in your alert history.`)) return;
    const { error: err } = await supabase.from('saved_searches').delete().eq('id', id);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`Deleted "${name}".`);
    await loadAll();
  }

  async function submitWatch(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!watchProject) {
      setError('Pick a project from the search results first.');
      return;
    }
    const threshold = dollarsToCents(Number(watchThreshold));
    if (threshold === null) {
      setError('Enter a threshold price above $0.');
      return;
    }
    setWatchBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/sign-in?next=/alerts');
        return;
      }
      const { error: err } = await supabase.from('price_drop_alerts').insert({
        user_id: user.id,
        listing_id: watchProject.id,
        project_slug: watchProject.slug || null,
        project_title: watchProject.title || null,
        threshold_price_cents: threshold,
        threshold_price_basis: livePriceBasis(watchProject),
        // last_known starts null ("not yet checked"): the checker's first
        // run then records the live price — and alerts immediately when
        // it is already below the threshold. Storing the live price here
        // would silently suppress that first alert.
        last_known_price_cents: null,
      });
      if (err) {
        if (err.code === '23505') {
          setError('You already watch this project — edit or delete the existing alert below.');
        } else {
          throw err;
        }
        return;
      }
      setNotice(
        `Watching ${watchProject.title || 'this project'}: you will be alerted if its starting price falls below ${formatCents(threshold)}.`,
      );
      setWatchProject(null);
      setWatchQuery('');
      setWatchThreshold('');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create this price alert.');
    } finally {
      setWatchBusy(false);
    }
  }

  async function deleteWatch(id: string, title: string | null) {
    if (!window.confirm(`Stop watching ${title || 'this project'} for price drops?`)) return;
    const { error: err } = await supabase.from('price_drop_alerts').delete().eq('id', id);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice('Price-drop alert removed.');
    await loadAll();
  }

  async function markRead(id: string) {
    await supabase.from('saved_search_alerts').update({ read_at: new Date().toISOString() }).eq('id', id);
    await loadAll();
  }

  function describeFilters(f: SavedSearchFilters): string {
    const parts: string[] = [];
    if (f.city) parts.push(f.city);
    if (f.min_price_cents != null || f.max_price_cents != null) {
      parts.push(
        `${f.min_price_cents != null ? `from ${formatCents(f.min_price_cents)}` : ''}${f.min_price_cents != null && f.max_price_cents != null ? ' ' : ''}${f.max_price_cents != null ? `up to ${formatCents(f.max_price_cents)}` : ''}`,
      );
    }
    if (f.min_beds != null) parts.push(`${f.min_beds}+ beds`);
    if (f.home_type) parts.push(f.home_type);
    return parts.length > 0 ? parts.join(' · ') : 'Any new project';
  }

  if (loading) {
    // This initial state is what the server renders, so it carries the
    // page H1 + description (SEO index-everything, Dec 21) instead of a
    // bare "Loading…" shell. It is replaced once auth resolves — the
    // guest/account views below own the H1 from then on, no duplicate.
    return (
      <div className="min-h-screen bg-[#F6F8F9] text-[#101828]">
        <main className="max-w-xl mx-auto px-4 py-10 sm:py-14">
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 sm:p-8 shadow-sm">
            <h1 className="type-h2 text-[26px] mb-2">Launch &amp; price alerts</h1>
            <p className="type-body text-[15px] text-[#475467] mb-6">
              Save a search and hear when a new pre-construction project matches it, or watch a
              project and hear when its published price drops. Email alerts are opt-in — you choose
              them when you save a search, and a project with unpublished pricing never triggers a
              price alert.
            </p>
            <p className="text-[15px] text-[#475467]">Loading your alerts…</p>
          </div>
        </main>
      </div>
    );
  }

  if (guest) {
    return (
      <div className="min-h-screen bg-[#F6F8F9] text-[#101828]">
        <main className="max-w-xl mx-auto px-4 py-10 sm:py-14">
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 sm:p-8 shadow-sm">
            <h1 className="type-h2 text-[26px] mb-2">Launch &amp; price alerts</h1>
            <p className="type-body text-[15px] text-[#475467] mb-6">
              Create a free account to save searches, watch projects for price
              changes, and keep your saved homes on any device. Email alerts
              are opt-in — you choose them when you save a search.
            </p>
            <div
              className="flex flex-wrap items-center gap-3"
              onClickCapture={() => trackEvent('alert_prompt_clicked', { path: '/alerts' })}
            >
              <CreateFreeAccountLink source="alert-prompt" next="/alerts" trackView={false} />
              <a
                href="/sign-in?next=/alerts"
                className="inline-flex items-center min-h-[40px] px-2 text-[14px] font-semibold text-[#0E7490] underline underline-offset-2"
              >
                Sign in
              </a>
            </div>
            <p className="text-[13px] text-[#667085] mt-5">
              Just browsing? No account needed —{' '}
              <a href="/directory" className="font-semibold text-[#0E7490] underline underline-offset-2">
                explore projects
              </a>{' '}
              and save homes on this device.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <main className="max-w-3xl mx-auto px-4 py-10">
        <h1 className="type-h2 text-[28px] mb-2">My alerts</h1>
        <p className="type-body text-[15px] text-[#D9D9D9] mb-1">
          Save a search and hear when a new project matches it. Watch a project and hear when its price drops.
        </p>
        <p className="type-body text-[13px] text-[#9A9CA8] mb-6">
          Signed in as {userEmail} · Prices shown with their basis · A project with unpublished pricing never triggers a price alert.
        </p>

        {error && (
          <p role="alert" className="mb-4 text-[14px] text-[#F19494] bg-[#33121C] border border-[#6E2434] rounded-2xl px-4 py-3">{error}</p>
        )}
        {notice && (
          <p role="status" className="mb-4 text-[14px] text-[#FFFFFF] bg-[#12385D] border border-[#12385D] rounded-2xl px-4 py-3">{notice}</p>
        )}

        {/* Saved searches */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-h2 text-[20px] mb-4">{editingId ? 'Edit saved search' : 'New saved search'}</h2>
          <form onSubmit={submitSearch} noValidate>
            <label htmlFor="alert-name" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">Name</label>
            <input
              id="alert-name" type="text" value={formName} onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Brampton towns under $800K" maxLength={80}
              className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8] mb-4"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="alert-city" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">City</label>
                <input
                  id="alert-city" type="text" value={formCity} onChange={(e) => setFormCity(e.target.value)}
                  placeholder="Any city"
                  className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8] mb-4"
                />
              </div>
              <div>
                <label htmlFor="alert-hometype" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">Home type</label>
                <input
                  id="alert-hometype" type="text" value={formHomeType} onChange={(e) => setFormHomeType(e.target.value)}
                  placeholder="e.g. townhouse"
                  className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8] mb-4"
                />
              </div>
              <div>
                <label htmlFor="alert-minprice" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">Min price ($)</label>
                <input
                  id="alert-minprice" type="number" min={0} step={1} value={formMinPrice} onChange={(e) => setFormMinPrice(e.target.value)}
                  placeholder="No minimum"
                  className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8] mb-4"
                />
              </div>
              <div>
                <label htmlFor="alert-maxprice" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">Max price ($)</label>
                <input
                  id="alert-maxprice" type="number" min={0} step={1} value={formMaxPrice} onChange={(e) => setFormMaxPrice(e.target.value)}
                  placeholder="No maximum"
                  className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8] mb-4"
                />
              </div>
              <div>
                <label htmlFor="alert-minbeds" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">Min bedrooms</label>
                <input
                  id="alert-minbeds" type="number" min={0} max={20} step={1} value={formMinBeds} onChange={(e) => setFormMinBeds(e.target.value)}
                  placeholder="Any"
                  className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8] mb-4"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[14px] text-[#D9D9D9] mb-4">
              <input type="checkbox" checked={formEmailAlerts} onChange={(e) => setFormEmailAlerts(e.target.checked)} />
              Email me when a new project matches — you can turn these emails off at any time.
            </label>
            <label className="flex items-start gap-2 text-[14px] text-[#D9D9D9] mb-4">
              <input type="checkbox" checked={formWhatsAppAlerts} onChange={(e) => { setFormWhatsAppAlerts(e.target.checked); try { localStorage.setItem('findle_wa_alert_optin', JSON.stringify({ savedSearch: e.target.checked, at: new Date().toISOString() })); } catch { /* device-only */ } }} />
              Also alert me on WhatsApp when a new project matches. WhatsApp alerts are not sending yet — this records your consent only, and nothing is sent today.
            </label>
            <ConsentLinks className="mb-4" />
            <div className="flex gap-2">
              <button type="submit" disabled={formBusy} className="px-6 py-3 rounded-full bg-[#151C67] hover:bg-[#060D36] disabled:opacity-50 text-white text-[14px] font-bold">
                {formBusy ? 'Saving…' : editingId ? 'Save changes' : 'Save this search'}
              </button>
              {editingId && (
                <button type="button" onClick={resetForm} className="px-6 py-3 rounded-full bg-[#060D36] border border-[#263C6D] text-[14px] font-bold">
                  Cancel edit
                </button>
              )}
            </div>
          </form>

          <h3 className="type-h2 text-[16px] mt-8 mb-3">Your saved searches ({searches.length})</h3>
          {searches.length === 0 ? (
            <p className="text-[14px] text-[#9A9CA8]">No saved searches yet — create one above and new matching projects will land in your alert history below.</p>
          ) : (
            <ul className="space-y-3">
              {searches.map((s) => (
                <li key={s.id} className="bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[15px] font-bold">{s.name}</p>
                      <p className="text-[13px] text-[#D9D9D9]">{describeFilters(s.filters)}</p>
                      <p className="text-[12px] text-[#9A9CA8]">{s.email_alerts ? 'Email alerts on' : 'Email alerts off'} · saved {new Date(s.created_at).toLocaleDateString('en-CA')}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button type="button" onClick={() => startEdit(s)} className="text-[13px] underline underline-offset-2">Edit</button>
                      <button type="button" onClick={() => deleteSearch(s.id, s.name)} className="text-[13px] text-[#F19494] underline underline-offset-2">Delete</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Price-drop alerts */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-h2 text-[20px] mb-4">Price-drop alerts</h2>
          <form onSubmit={submitWatch} noValidate>
            <label htmlFor="watch-search" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">Find a project</label>
            <input
              id="watch-search" type="text" value={watchProject ? watchProject.title || '' : watchQuery}
              onChange={(e) => { setWatchProject(null); setWatchQuery(e.target.value); }}
              placeholder="Type a project name…"
              className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8]"
            />
            {watchHits.length > 0 && (
              <ul className="mt-2 bg-[#060D36] border border-[#263C6D] rounded-2xl overflow-hidden">
                {watchHits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => { setWatchProject(h); setWatchHits([]); }}
                      className="w-full text-left px-4 py-3 hover:bg-[#12385D]"
                    >
                      <span className="block text-[14px] font-bold">{h.title}</span>
                      <span className="block text-[12px] text-[#9A9CA8]">
                        {h.city || ''}{h.price_text ? ` · ${h.price_text}` : ' · Pricing TBA'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {watchProject && (
              <div className="mt-3">
                <p className="text-[14px] text-[#D9D9D9] mb-1">
                  Watching: <strong>{watchProject.title}</strong>
                  {' '}— current starting price{' '}
                  {livePriceCents(watchProject) !== null
                    ? `${formatCents(livePriceCents(watchProject) as number)} (${priceBasisLabel(livePriceBasis(watchProject))})`
                    : 'Pricing TBA'}
                </p>
                <label htmlFor="watch-threshold" className="block text-[13px] font-semibold text-[#D9D9D9] mb-1.5">
                  Alert me when the starting price falls below ($)
                </label>
                <input
                  id="watch-threshold" type="number" min={0} step={1} value={watchThreshold}
                  onChange={(e) => setWatchThreshold(e.target.value)} placeholder="e.g. 799000"
                  className="w-full bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3 text-[15px] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8]"
                />
                <p className="text-[12px] text-[#9A9CA8] mt-2">
                  The threshold is stored with its price basis ({priceBasisLabel(livePriceBasis(watchProject))}).
                  A project with unpublished pricing can never trigger — it is never treated as $0.
                </p>
              </div>
            )}
            <button type="submit" disabled={watchBusy || !watchProject} className="mt-4 px-6 py-3 rounded-full bg-[#151C67] hover:bg-[#060D36] disabled:opacity-50 text-white text-[14px] font-bold">
              {watchBusy ? 'Saving…' : 'Watch for a price drop'}
            </button>
          </form>

          <h3 className="type-h2 text-[16px] mt-8 mb-3">Projects you watch ({watches.length})</h3>
          {watches.length === 0 ? (
            <p className="text-[14px] text-[#9A9CA8]">No price-drop alerts yet.</p>
          ) : (
            <ul className="space-y-3">
              {watches.map((w) => {
                const live = livePrices.get(w.listing_id);
                const liveCents = live ? livePriceCents(live) : null;
                const triggered = liveCents !== null && priceDropTriggered(liveCents, w.threshold_price_cents);
                return (
                  <li key={w.id} className="bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[15px] font-bold">
                          {w.project_slug ? (
                            <a href={`/projects/${w.project_slug}`} className="underline underline-offset-2">{w.project_title || w.project_slug}</a>
                          ) : (w.project_title || 'Project')}
                        </p>
                        <p className="text-[13px] text-[#D9D9D9]">
                          Alert below {formatCents(w.threshold_price_cents)} ({priceBasisLabel(w.threshold_price_basis as 'net_of_rebate' | 'hst_included' | 'hst_extra' | 'unknown')})
                        </p>
                        <p className="text-[13px] text-[#D9D9D9]">
                          Current: {liveCents !== null
                            ? `${formatCents(liveCents)} (${priceBasisLabel(live ? livePriceBasis(live) : 'unknown')})`
                            : live ? 'Pricing TBA' : 'Project no longer listed'}
                          {triggered ? ' — below your threshold' : ''}
                        </p>
                      </div>
                      <button type="button" onClick={() => deleteWatch(w.id, w.project_title)} className="text-[13px] text-[#F19494] underline underline-offset-2 shrink-0">Remove</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recorded alerts */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6">
          <h2 className="type-h2 text-[20px] mb-1">Alert history</h2>
          <p className="text-[13px] text-[#9A9CA8] mb-4">Every alert Findle recorded for you — newest first. Unread alerts are highlighted.</p>
          {recorded.length === 0 ? (
            <p className="text-[14px] text-[#9A9CA8]">
              Nothing here yet. When a new project matches a saved search, or a watched price drops below your threshold, the alert is recorded here.
            </p>
          ) : (
            <ul className="space-y-3">
              {recorded.map((a) => (
                <li key={a.id} className={`rounded-2xl px-4 py-3 border ${a.read_at ? 'bg-[#060D36] border-[#263C6D]' : 'bg-[#12385D] border-[#42E5F7]/40'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[13px] font-bold text-[#42E5F7]">
                        {a.kind === 'price_drop' ? 'Price drop' : 'New match'} · {new Date(a.created_at).toLocaleString('en-CA')}
                      </p>
                      <p className="text-[15px] font-bold">
                        {a.project_slug ? (
                          <a href={`/projects/${a.project_slug}`} className="underline underline-offset-2">{a.project_title || a.project_slug}</a>
                        ) : (a.project_title || 'A project')}
                      </p>
                      <p className="text-[13px] text-[#D9D9D9]">
                        {typeof a.detail?.summary === 'string' ? a.detail.summary : 'See the project page for the latest price and details.'}
                      </p>
                      <p className="text-[12px] text-[#9A9CA8]">Delivery: {a.status}{a.read_at ? ' · read' : ' · unread'}</p>
                    </div>
                    {!a.read_at && (
                      <button type="button" onClick={() => markRead(a.id)} className="text-[13px] underline underline-offset-2 shrink-0">Mark read</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-center text-[12px] text-[#9A9CA8] mt-6">
          Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage
        </p>
      </main>
    </div>
  );
}
