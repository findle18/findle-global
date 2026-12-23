// Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
// /my — Home: today's card stack — deal reminders, saved-project price
// changes (from the recorded alert log), unread messages. Empty state
// teaches the three things the app does: track projects, plan the
// money, keep the deal on rails.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { dueInLabel, savedProjectPriceDisplay } from '../../lib/client-app';
import { formatMoney, torontoToday } from '../../lib/deals';
import { projectUrl } from '../../lib/project-url';
import type { ClientDealFile } from '../../lib/client-deal-link';
import type { AlertListingRow } from '../../lib/alerts';
import YourAgentCard from '../components/YourAgentCard';

interface SavedRow {
  id: string;
  listing_id: string;
  project_slug: string | null;
  project_title: string | null;
}

interface AlertRow {
  id: string;
  kind: string;
  project_slug: string | null;
  project_title: string | null;
  created_at: string;
}

export default function MyHomeClient() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [dealFile, setDealFile] = useState<ClientDealFile | null>(null);
  const [saved, setSaved] = useState<SavedRow[]>([]);
  const [livePrices, setLivePrices] = useState<Map<string, AlertListingRow>>(new Map());
  const [unreadAlerts, setUnreadAlerts] = useState<AlertRow[]>([]);
  const [unreadMessages, setUnreadMessages] = useState(0);

  const loadAll = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      // Hard replace, not router.push: soft RSC navigation is what
      // failed in Sam's in-app browser ("couldn't load" on
      // /sign-in?next=/my, Dec 23). Keep loading=true (see effect)
      // so the signed-in home never renders for a signed-out user.
      window.location.replace('/sign-in?next=/my');
      return true;
    }
    setUserEmail(session.user.email || null);
    try {
      const res = await fetch('/api/my/deal-file', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) setDealFile((await res.json()) as ClientDealFile);
    } catch {
      // Deal file stays empty; the page still renders the rest.
    }
    const { data: savedRows } = await supabase
      .from('client_saved_projects')
      .select('id, listing_id, project_slug, project_title')
      .order('created_at', { ascending: false });
    const savedList = (savedRows || []) as SavedRow[];
    setSaved(savedList);
    if (savedList.length > 0) {
      const { data: live } = await supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, beds_text, highlights')
        .in(
          'id',
          savedList.map((s) => s.listing_id),
        );
      const map = new Map<string, AlertListingRow>();
      for (const row of (live || []) as (AlertListingRow & { id: string })[]) map.set(row.id, row);
      setLivePrices(map);
    }
    const { data: alerts } = await supabase
      .from('saved_search_alerts')
      .select('id, kind, project_slug, project_title, created_at')
      .is('read_at', null)
      .order('created_at', { ascending: false })
      .limit(10);
    setUnreadAlerts((alerts || []) as AlertRow[]);
    // Unread messages: threads where the latest message came from the agent.
    const { data: threads } = await supabase
      .from('agent_threads')
      .select('id')
      .eq('client_user_id', session.user.id);
    const threadIds = ((threads || []) as { id: string }[]).map((t) => t.id);
    if (threadIds.length > 0) {
      const { data: msgs } = await supabase
        .from('agent_messages')
        .select('thread_id, sender_role, created_at')
        .in('thread_id', threadIds)
        .order('created_at', { ascending: false })
        .limit(200);
      const latest = new Map<string, string>();
      for (const m of (msgs || []) as { thread_id: string; sender_role: string }[]) {
        if (!latest.has(m.thread_id)) latest.set(m.thread_id, m.sender_role);
      }
      let count = 0;
      for (const role of latest.values()) if (role === 'agent') count += 1;
      setUnreadMessages(count);
    }
  }, []);

  useEffect(() => {
    loadAll()
      .then((redirecting) => {
        if (!redirecting) setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not load your home.');
        setLoading(false);
      });
  }, [loadAll]);

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-white">
        <h1 className="text-[26px] font-bold">My Findle</h1>
        <p className="mt-2 text-white/70">Loading your home…</p>
      </main>
    );
  }

  const today = torontoToday();
  const obligations = (dealFile?.deals || []).flatMap((d) => d.obligations);
  const hasAnything = obligations.length > 0 || saved.length > 0 || unreadAlerts.length > 0 || unreadMessages > 0;

  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">My Findle</h1>
      <p className="mt-1 text-[14px] text-white/70">
        {userEmail ? `Signed in as ${userEmail}` : 'Your client home.'} Today, {today}.
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      <YourAgentCard />

      {!hasAnything ? (
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">Nothing needs you today — here is what this app does</h2>
          <ul className="mt-4 space-y-5 text-[15px] leading-relaxed text-white/85">
            <li>
              <strong className="block text-white">Track projects.</strong>
              <span className="mt-0.5 block">
                Save pre-con projects and get alerts when prices, releases or selling status change.
              </span>
              <Link href="/my/projects" className="mt-1 inline-block font-semibold text-[#42E5F7] underline">
                Save your first project
              </Link>
            </li>
            <li>
              <strong className="block text-white">Plan the money.</strong>
              <span className="mt-0.5 block">
                Your Findle Finance plan, with every assumption shown beside the result.
              </span>
              <Link href="/my/finance" className="mt-1 inline-block font-semibold text-[#42E5F7] underline">
                Open your finance plan
              </Link>
            </li>
            <li>
              <strong className="block text-white">Keep the deal on rails.</strong>
              <span className="mt-0.5 block">
                Once you buy, your Deal File appears here with deposits, key dates and documents.
              </span>
              <Link href="/my/deal-file" className="mt-1 inline-block font-semibold text-[#42E5F7] underline">
                View your deal file
              </Link>
            </li>
          </ul>
        </section>
      ) : (
        <div className="mt-6 space-y-4">
          {obligations.length > 0 ? (
            <section className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <h2 className="text-[18px] font-bold">Deal reminders</h2>
              <ul className="mt-3 space-y-2 text-[15px]">
                {obligations.slice(0, 5).map((o) => (
                  <li key={`${o.kind}-${o.dealId}-${o.date}`} className="flex justify-between gap-3">
                    <span>
                      <span className={o.overdue ? 'text-red-300 font-semibold' : ''}>{o.label}</span>
                      <span className="block text-[13px] text-white/60">{o.dealTitle}</span>
                    </span>
                    <span className="shrink-0 text-[13px] text-[#42E5F7]">{dueInLabel(o.date, today)}</span>
                  </li>
                ))}
              </ul>
              <Link href="/my/deal-file" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
                Open your deal file →
              </Link>
            </section>
          ) : null}

          {unreadAlerts.length > 0 ? (
            <section className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <h2 className="text-[18px] font-bold">Saved-project updates ({unreadAlerts.length} unread)</h2>
              <ul className="mt-3 space-y-2 text-[15px]">
                {unreadAlerts.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    {a.kind === 'price_drop' ? 'Price drop' : 'New match'}: {a.project_title || 'A saved project'}
                    <span className="block text-[13px] text-white/60">{new Date(a.created_at).toLocaleDateString('en-CA')}</span>
                  </li>
                ))}
              </ul>
              <Link href="/alerts" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
                Manage alerts →
              </Link>
            </section>
          ) : null}

          {saved.length > 0 ? (
            <section className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <h2 className="text-[18px] font-bold">Your saved projects ({saved.length})</h2>
              <ul className="mt-3 space-y-2 text-[15px]">
                {saved.slice(0, 3).map((s) => {
                  const live = livePrices.get(s.listing_id);
                  const price = live ? savedProjectPriceDisplay(live) : null;
                  return (
                    <li key={s.id} className="flex justify-between gap-3">
                      <Link
                        href={live ? projectUrl({ slug: live.slug, id: s.listing_id }) : '/my/projects'}
                        className="text-[#42E5F7] underline"
                      >
                        {live?.title || s.project_title || 'Saved project'}
                      </Link>
                      <span className="shrink-0 text-[13px] text-white/70">
                        {price ? `${price.text} · ${price.basisLabel}` : 'Price not published'}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Link href="/my/projects" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
                All saved projects →
              </Link>
            </section>
          ) : null}

          <section className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
            <h2 className="text-[18px] font-bold">Messages</h2>
            <p className="mt-2 text-[15px] text-white/85">
              {unreadMessages > 0
                ? `${unreadMessages} conversation${unreadMessages === 1 ? '' : 's'} with a reply from your agent.`
                : 'No new replies from your agent.'}
            </p>
            <Link href="/messages" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
              Open messages →
            </Link>
          </section>

          {dealFile && !dealFile.linked ? (
            <p className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
              No deal file is linked to this account yet. Once you buy through Findle, your deposits, dates and
              documents will appear here.
            </p>
          ) : null}
          {dealFile?.linked ? (
            <p className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
              {dealFile.deals.length} deal file{dealFile.deals.length === 1 ? '' : 's'} linked —{' '}
              {dealFile.deals.map((d) => `${d.projectTitle} (${formatMoney(d.outstandingCents)} outstanding)`).join('; ')}.
            </p>
          ) : null}
        </div>
      )}
    </main>
  );
}
