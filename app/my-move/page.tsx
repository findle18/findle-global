'use client';

import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { compareUrl, parseProjectId } from '../../lib/project-resolver';
import { displayStatusText } from '../../lib/status';
import { parsePriceBasis } from '../../lib/finance';
import SafeImage from '../components/SafeImage';
import Footer from '../components/Footer';
import {
  canonicalSavedKey,
  dedupeSavedHomes,
  mergeSavedHomes,
  removeSavedHome,
  savedHomeDisplay,
  savedHomeDetailUrl,
  type SavedHomeRecord,
} from '../../lib/saved-homes';
import { projectImageAlt } from '../../lib/project-image';
import MyFinancePlan from '../components/finance/MyFinancePlan';

const JOURNEY = [
  'Exploring',
  'Planning',
  'Shortlisting',
  'Showings',
  'Offer preparation',
  'Under contract',
  'Closing',
  'After move',
];

const TIMELINES = ['Just browsing', '0–3 months', '3–6 months', '6–12 months', '12+ months'];
const INTENTS = ['Buying', 'Selling', 'Buying & selling', 'Investing', 'Just browsing'];
const HOME_TYPES = ['Detached', 'Semi-detached', 'Townhouse', 'Condo', 'Commercial'];

// Checklist items the client ticks off themselves — stored in
// client_profiles.preferences.checklist. The rest of the checklist is
// derived from verified events (a save, a request, a comparison), never
// from an unverified claim. An item may carry `href`: the closing-costs
// item points at the finance hub (/finance, Phase C §15 L03) — the
// planning hub is where closing costs are worked out. /finance/mortgages
// is Nidhi Sharma Mortgages' separate mortgage-introduction service
// and is explained on its own page; it is not the planning hub.
const MANUAL_CHECKS: { key: string; label: string; href?: string }[] = [
  { key: 'preapproval', label: 'Get a mortgage pre-approval' },
  { key: 'closing_costs', label: 'Review closing costs in the finance hub', href: '/finance' },
  { key: 'top3', label: 'Narrow your shortlist to your top 3' },
];

interface SavedHome extends SavedHomeRecord {}

function priceBasisLabel(priceText: string | null | undefined, priceBasisCol: string | null | undefined): string | null {
  const basis = priceBasisCol === 'net' || priceBasisCol === 'inclusive' || priceBasisCol === 'exclusive'
    ? priceBasisCol
    : parsePriceBasis(priceText || '');
  if (basis === 'net') return 'Net of HST rebate';
  if (basis === 'inclusive') return 'Incl. HST';
  if (basis === 'exclusive') return 'Excl. HST';
  return null;
}

interface SvcReq {
  id: string;
  request_type: string;
  status: string;
  created_at: string;
  preferred_date?: string | null;
  preferred_time?: string | null;
  listing_titles?: string[] | null;
}

interface ComparisonRow {
  id: string;
  name: string | null;
  listing_ids: string[] | null;
  created_at: string;
}

interface ChatSessionRow {
  id: string;
  summary: string | null;
  updated_at: string;
  created_at: string;
}

interface ProfileForm {
  intent: string;
  budgetMin: string;
  budgetMax: string;
  cities: string;
  homeTypes: string[];
  timeline: string;
  mustHaves: string;
}

const EMPTY_FORM: ProfileForm = {
  intent: 'Buying',
  budgetMin: '',
  budgetMax: '',
  cities: '',
  homeTypes: [],
  timeline: 'Just browsing',
  mustHaves: '',
};

type SyncState = 'guest' | 'syncing' | 'synced';

function readLocalSaved(): SavedHome[] {
  try {
    return JSON.parse(localStorage.getItem('mymove_saved') || '[]');
  } catch {
    return [];
  }
}

// Directory / detail pages save favourites under a different key
// ('findle_favorites', ids only). Read them too, or those saves would
// never appear in My Move.
function readLocalFavourites(): SavedHome[] {
  try {
    const ids: string[] = JSON.parse(localStorage.getItem('findle_favorites') || '[]');
    return (Array.isArray(ids) ? ids : []).map((listing_id) => ({
      id: `fav-${listing_id}`,
      listing_id,
      listing_title: null,
      source: 'directory',
      created_at: '',
    }));
  } catch {
    return [];
  }
}

function readLocalAll(): SavedHome[] {
  // Dedupe by canonical identity (lib/saved-homes): the same project
  // saved from the directory (c21-<uuid>) and from AI (bare UUID) is
  // one home.
  return dedupeSavedHomes([...readLocalSaved(), ...readLocalFavourites()]);
}

function writeLocalAll(next: SavedHome[]) {
  // Phase C (§14): both local stores stay in sync on every change, so
  // a remove here updates save state on the directory and Ask Findle
  // too — never one key without the other.
  try {
    localStorage.setItem('mymove_saved', JSON.stringify(next));
    localStorage.setItem(
      'findle_favorites',
      JSON.stringify(next.map((s) => s.listing_id))
    );
  } catch {}
}

// Phase C (§14, L05): hydrate saved homes to their readable identity —
// name, city, image/fallback, status, price basis and a working detail
// link on every saved item. A stored id with no live row is marked
// `unavailable` (honest unavailable state with removal options); it is
// never dropped and never given an invented title, and the raw id is
// never shown as the title.
async function hydrateSavedHomes(homes: SavedHome[]): Promise<SavedHome[]> {
  const uuids: string[] = [];
  const slugs: string[] = [];
  for (const h of homes) {
    const parsed = parseProjectId(h.listing_id);
    if (parsed.bareUuid) uuids.push(parsed.bareUuid);
    else if (parsed.kind === 'slug' && parsed.slug) slugs.push(parsed.slug);
  }
  if (uuids.length === 0 && slugs.length === 0) {
    return homes.map((h) => ({
      ...h,
      is_demo: parseProjectId(h.listing_id).kind === 'demo' ? true : h.is_demo,
    }));
  }
  const SELECT = 'id, slug, title, image_url, city, selling_status, price_text, price_basis';
  const [byIdRes, bySlugRes] = await Promise.all([
    uuids.length
      ? supabase.from('c21_portal_listings').select(SELECT).in('id', [...new Set(uuids)])
      : Promise.resolve({ data: [] as unknown[] }),
    slugs.length
      ? supabase.from('c21_portal_listings').select(SELECT).in('slug', [...new Set(slugs)])
      : Promise.resolve({ data: [] as unknown[] }),
  ]);
  type HydratedRow = {
    slug: string | null; title: string | null; image_url: string | null;
    city: string | null; selling_status: string | null; price_text: string | null;
    price_basis: string | null;
  };
  const byId = new Map<string, HydratedRow>();
  for (const row of [...((byIdRes.data as any[]) || []), ...((bySlugRes.data as any[]) || [])]) {
    const hydrated: HydratedRow = {
      slug: row.slug ?? null,
      title: row.title ?? null,
      image_url: row.image_url ?? null,
      city: row.city ?? null,
      selling_status: row.selling_status ?? null,
      price_text: row.price_text ?? null,
      price_basis: row.price_basis ?? null,
    };
    byId.set(String(row.id), hydrated);
    if (row.slug) byId.set(`slug:${row.slug}`, hydrated);
  }
  return homes.map((h) => {
    const parsed = parseProjectId(h.listing_id);
    if (parsed.kind === 'demo') return { ...h, is_demo: true };
    const row = parsed.bareUuid
      ? byId.get(parsed.bareUuid)
      : parsed.slug
        ? byId.get(`slug:${parsed.slug}`)
        : undefined;
    if (!row) {
      // No live row: the project is gone (or the id was never a live
      // project). Honest unavailable state — the render shows the
      // stored title (if any) plus "No longer listed", never the raw id.
      return { ...h, unavailable: true };
    }
    return {
      ...h,
      unavailable: false,
      listing_title: h.listing_title || row.title,
      slug: row.slug,
      image_url: row.image_url,
      city: row.city,
      status: row.selling_status,
      price_text: row.price_text,
      price_basis_label: priceBasisLabel(row.price_text, row.price_basis),
    };
  });
}

function splitCsv(v: string): string[] {
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

export default function MyMovePage() {
  const [saved, setSaved] = useState<SavedHome[]>([]);
  const [requests, setRequests] = useState<SvcReq[]>([]);
  const [comparisons, setComparisons] = useState<ComparisonRow[]>([]);
  const [sessions, setSessions] = useState<ChatSessionRow[]>([]);
  const [stage, setStage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('guest');
  const [pushedCount, setPushedCount] = useState(0);
  const pushedRef = useRef(false);
  const prefsRef = useRef<Record<string, any>>({});
  const [userId, setUserId] = useState<string | null>(null);

  // Preferences + timeline form
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNote, setPrefsNote] = useState('');

  // Checklist (manual items) + comparisons builder
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [compareSel, setCompareSel] = useState<Set<string>>(new Set());
  const [compareName, setCompareName] = useState('');
  const [compareNote, setCompareNote] = useState('');

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      // Local-first so the page renders instantly, guest or signed in.
      const localStage = parseInt(localStorage.getItem('mymove_stage') || '0');
      const safeLocalStage = isNaN(localStage) ? 0 : Math.min(localStage, JOURNEY.length - 1);
      const localSaved = readLocalAll();
      if (!cancelled) {
        setStage(safeLocalStage);
        setSaved(localSaved);
      }
      // Hydrate titles/links for the local saves (guest favourites carry
      // ids only) without blocking the rest of the load.
      hydrateSavedHomes(localSaved)
        .then((hydrated) => {
          if (!cancelled) setSaved(hydrated);
        })
        .catch(() => {});

      // Signed in? Pull the account copy and merge with this device's saves.
      let token: string | null = null;
      let uid: string | null = null;
      try {
        const { data } = await supabase.auth.getSession();
        token = data?.session?.access_token ?? null;
        uid = data?.session?.user?.id ?? null;
        if (data?.session?.user?.email && !cancelled) {
          setSignedIn(true);
          setSignedInEmail(data.session.user.email);
          setUserId(uid);
        }
      } catch {}

      if (!token || !uid) {
        if (!cancelled) setLoading(false);
        return;
      }

      if (!cancelled) setSyncState('syncing');
      const headers = { Authorization: `Bearer ${token}` };

      // 1. Saved homes: server + guest merge, then push guest-only saves once.
      //    Dedupe by canonical identity (lib/saved-homes) — a home saved
      //    while signed out as c21-<uuid> and the same home on the
      //    account as a bare UUID is ONE home, not two, and the guest
      //    copy must survive sign-in.
      try {
        const res = await fetch('/api/save-home', { headers });
        const serverSaved: SavedHome[] = res.ok ? (await res.json()).saved ?? [] : [];
        if (cancelled) return;
        const serverKeys = new Set(serverSaved.map((s) => canonicalSavedKey(s.listing_id)));
        const guestOnly = localSaved.filter((s) => !serverKeys.has(canonicalSavedKey(s.listing_id)));
        const merged = await hydrateSavedHomes(mergeSavedHomes(serverSaved, guestOnly));
        setSaved(merged);

        if (guestOnly.length > 0 && !pushedRef.current) {
          pushedRef.current = true;
          let pushed = 0;
          // Push the hydrated guest saves so the account copy carries titles.
          const hydratedGuestOnly = merged.filter((s) => !serverKeys.has(canonicalSavedKey(s.listing_id)));
          for (const g of hydratedGuestOnly) {
            try {
              const r = await fetch('/api/save-home', {
                method: 'POST',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ listingId: g.listing_id, title: g.listing_title, source: g.source }),
              });
              if (r.ok) pushed += 1;
            } catch {}
          }
          if (!cancelled && pushed > 0) setPushedCount(pushed);
        }
        if (!cancelled) setSyncState('synced');
      } catch {
        if (!cancelled) setSyncState('guest');
      }

      // 2. Profile: journey stage + preferences + timeline. The account copy
      //    wins when present, else this device's stage is pushed up.
      try {
        // Untyped Supabase client (no generated Database types): the profile
        // row is cast so column access type-checks.
        const { data: profile }: { data: any } = await supabase
          .from('client_profiles')
          .select('*')
          .eq('user_id', uid)
          .maybeSingle();
        if (cancelled) return;
        const prefs = (profile?.preferences ?? {}) as Record<string, any>;
        prefsRef.current = prefs;
        if (profile) {
          setForm({
            intent: profile.intent || 'Buying',
            budgetMin: profile.budget_min != null ? String(profile.budget_min) : '',
            budgetMax: profile.budget_max != null ? String(profile.budget_max) : '',
            cities: (profile.preferred_cities ?? []).join(', '),
            homeTypes: profile.home_types ?? [],
            timeline: profile.timeline || 'Just browsing',
            mustHaves: (profile.must_haves ?? []).join(', '),
          });
        }
        setChecks((prefs.checklist ?? {}) as Record<string, boolean>);
        const serverStage = JOURNEY.indexOf(prefs.journey_stage);
        if (serverStage >= 0) {
          setStage(serverStage);
          try { localStorage.setItem('mymove_stage', String(serverStage)); } catch {}
        } else {
          await supabase.from('client_profiles').upsert(
            { user_id: uid, preferences: { ...prefs, journey_stage: JOURNEY[safeLocalStage] } } as any,
            { onConflict: 'user_id' }
          );
        }
      } catch {}

      // 3. My requests: the signed-in user's own service requests.
      try {
        const res = await fetch('/api/service-request', { headers });
        if (res.ok && !cancelled) {
          setRequests((await res.json()).requests ?? []);
        }
      } catch {}

      // 4. Saved comparisons (own rows only, RLS) and conversation history.
      try {
        const { data } = await supabase
          .from('comparisons')
          .select('id, name, listing_ids, created_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false });
        if (!cancelled) setComparisons((data ?? []) as ComparisonRow[]);
      } catch {}
      try {
        const { data } = await supabase
          .from('chat_sessions')
          .select('id, summary, updated_at, created_at')
          .eq('user_id', uid)
          .order('updated_at', { ascending: false })
          .limit(10);
        if (!cancelled) setSessions((data ?? []) as ChatSessionRow[]);
      } catch {}

      if (!cancelled) setLoading(false);
    };

    load();
    return () => { cancelled = true; };
  }, []);

  const persistStage = async (i: number, uid: string | null) => {
    if (!uid) return;
    try {
      const next = { ...prefsRef.current, journey_stage: JOURNEY[i] };
      prefsRef.current = next;
      await supabase.from('client_profiles').upsert(
        { user_id: uid, preferences: next } as any,
        { onConflict: 'user_id' }
      );
    } catch {}
  };

  const setStageAndSave = async (i: number) => {
    setStage(i);
    try {
      localStorage.setItem('mymove_stage', String(i));
    } catch {}
    if (signedIn) {
      try {
        const { data } = await supabase.auth.getSession();
        await persistStage(i, data?.session?.user?.id ?? null);
      } catch {}
    }
  };

  const savePrefs = async () => {
    if (!userId) return;
    setSavingPrefs(true);
    setPrefsNote('');
    const min = parseInt(form.budgetMin.replace(/[^0-9]/g, ''), 10);
    const max = parseInt(form.budgetMax.replace(/[^0-9]/g, ''), 10);
    try {
      const { error } = await supabase.from('client_profiles').upsert(
        {
          user_id: userId,
          intent: form.intent,
          budget_min: Number.isFinite(min) ? min : null,
          budget_max: Number.isFinite(max) ? max : null,
          preferred_cities: splitCsv(form.cities),
          home_types: form.homeTypes,
          timeline: form.timeline,
          must_haves: splitCsv(form.mustHaves),
        } as any,
        { onConflict: 'user_id' }
      );
      if (error) throw error;
      setPrefsNote('Saved — your preferences and timeline are on your account.');
    } catch {
      setPrefsNote('Could not save — please try again.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const toggleCheck = async (key: string) => {
    const next = { ...checks, [key]: !checks[key] };
    setChecks(next);
    if (!signedIn || !userId) return;
    try {
      const prefs = { ...prefsRef.current, checklist: next };
      prefsRef.current = prefs;
      await supabase.from('client_profiles').upsert(
        { user_id: userId, preferences: prefs } as any,
        { onConflict: 'user_id' }
      );
    } catch {}
  };

  const removeSaved = async (listingId: string) => {
    // Canonical removal (lib/saved-homes): a c21- save and a bare-UUID
    // save of the same project are removed together, on both stores.
    const next = removeSavedHome(saved, listingId);
    setSaved(next);
    writeLocalAll(next);
    if (!signedIn) return;
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) {
        await fetch('/api/save-home', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ listingId }),
        });
      }
    } catch {}
  };

  const saveComparison = async () => {
    if (!signedIn || !userId) return;
    const ids = [...compareSel];
    if (ids.length < 2) {
      setCompareNote('Pick at least 2 saved homes to compare.');
      return;
    }
    setCompareNote('');
    try {
      const { data, error } = await supabase
        .from('comparisons')
        .insert({
          user_id: userId,
          name: compareName.trim() || `Comparison — ${new Date().toLocaleDateString()}`,
          listing_ids: ids,
        } as any)
        .select('id, name, listing_ids, created_at')
        .single();
      if (error) throw error;
      setComparisons((prev) => [data as ComparisonRow, ...prev]);
      setCompareSel(new Set());
      setCompareName('');
      setCompareNote('Comparison saved.');
    } catch {
      setCompareNote('Could not save the comparison — please try again.');
    }
  };

  const deleteComparison = async (id: string) => {
    setComparisons((prev) => prev.filter((c) => c.id !== id));
    try {
      await supabase.from('comparisons').delete().eq('id', id);
    } catch {}
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    pushedRef.current = false;
    setSignedIn(false);
    setSignedInEmail(null);
    setUserId(null);
    setSyncState('guest');
    setPushedCount(0);
    setRequests([]);
    setComparisons([]);
    setSessions([]);
    setForm(EMPTY_FORM);
    setChecks({});
    // Back to this device's guest saves only — account saves stay with the account.
    setSaved(readLocalAll());
  };

  // ---- Derived checklist: done only from verified events ----
  const derivedChecks = [
    { label: 'Save your first home', done: saved.length > 0 },
    { label: 'Set your budget & timeline', done: Boolean(form.budgetMin || form.budgetMax || (form.timeline && form.timeline !== 'Just browsing')) },
    { label: 'Talk to a Findle Expert', done: requests.length > 0 },
    { label: 'Request your first showing', done: requests.some((r) => r.request_type === 'showing') },
    { label: 'Compare homes side by side', done: comparisons.length > 0 },
  ];

  // ---- Outstanding tasks: owner, due/requested date, next action ----
  // A showing request is a request, not a confirmed appointment; an
  // offer-preparation request is a request, not a submitted offer.
  const tasks: { title: string; owner: string; due: string; next: string }[] = [];
  for (const r of requests) {
    if (r.status === 'received') {
      tasks.push({
        title: `Confirm your ${r.request_type.replace('_', ' ')} request`,
        owner: "the Sales team",
        due: r.preferred_date ? `Requested for ${r.preferred_date}` : 'No date set',
        next: 'Wait for confirmation — or message us via Talk to Findle Expert.',
      });
    }
  }
  if (saved.length === 0) {
    tasks.push({
      title: 'Save homes you like',
      owner: 'You',
      due: 'No date set',
      next: 'Ask Findle, then tap save on the homes you like.',
    });
  }
  if (!form.budgetMin && !form.budgetMax && (!form.timeline || form.timeline === 'Just browsing')) {
    tasks.push({
      title: 'Add your budget & timeline',
      owner: 'You',
      due: 'No date set',
      next: 'Fill in your preferences below so Findle can narrow the search.',
    });
  }
  if (stage < 3 && saved.length > 0 && comparisons.length === 0) {
    tasks.push({
      title: 'Compare your saved homes',
      owner: 'You',
      due: 'No date set',
      next: 'Pick 2–3 saved homes below and save a comparison.',
    });
  }

  const requestLabel = (t: string) => {
    if (t === 'showing') return 'Showing request — not a confirmed appointment';
    if (t === 'offer_preparation' || t === 'offer') return 'Offer-preparation request — not a submitted offer';
    return `${t.replace('_', ' ')} request`;
  };

  return (
    <div className="min-h-screen bg-white text-[#101828]">
      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        <h1 className="type-h3 text-[20px] text-[#101828]">My Move</h1>
        {/* Account / sync status */}
        <section
          aria-live="polite"
          className={`rounded-2xl px-5 py-4 text-[14px] border ${
            signedIn ? 'bg-white border-[#E5E7EB] text-[#101828]' : 'bg-white border-[#E5E7EB] text-[#475467]'
          }`}
        >
          {loading ? (
            'Loading your move…'
          ) : signedIn ? (
            <span>
              Signed in as <strong>{signedInEmail}</strong>
              {syncState === 'syncing' && ' — syncing your saved homes…'}
              {syncState === 'synced' && (
                <> — ✓ Synced to your account{pushedCount > 0 && ` — ${pushedCount} saved home${pushedCount === 1 ? '' : 's'} moved from this device`}</>
              )}
              {' · '}
              <button type="button" onClick={signOut} className="underline underline-offset-2 font-semibold">
                Sign out
              </button>
            </span>
          ) : (
            <span>
              Saved on this device only.{' '}
              <a href="/sign-in" className="text-[#101828] font-semibold underline underline-offset-2">
                Sign in
              </a>{' '}
              to keep your shortlist, requests and journey on any device.
            </span>
          )}
        </section>

        {/* Journey */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Where am I?
          </h2>
          <div className="flex flex-wrap gap-2">
            {JOURNEY.map((j, i) => (
              <button
                key={j}
                onClick={() => setStageAndSave(i)}
                aria-pressed={i === stage}
                className={`px-4 py-2.5 rounded-full text-[13px] transition-colors shadow-sm ${
                  i === stage
                    ? 'bg-[#42E5F7] text-[#060D36] font-bold'
                    : i < stage
                    ? 'bg-[#ECFEFF] text-[#0E7490] border border-[#42E5F7]'
                    : 'bg-white text-[#667085] border border-[#E5E7EB]'
                }`}
              >
                {i < stage ? '✓ ' : ''}{j}
              </button>
            ))}
          </div>
          <p className="type-body text-[14px] text-[#475467] mt-4">
            {stage === 0 && "Just looking around — that's how every move starts."}
            {stage > 0 && stage < 4 && "Making progress. Your next move: shortlist homes you like."}
            {stage >= 4 && stage < 6 && "Things are getting real. Talk to a Findle Expert about strategy."}
            {stage >= 6 && "Almost home. the Sales team handles the details from here."}
          </p>
        </section>

        {/* Outstanding tasks */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Outstanding tasks
          </h2>
          {tasks.length === 0 ? (
            <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
              <p className="type-body text-[14px] text-[#475467]">
                Nothing outstanding — you&rsquo;re on track.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((t, i) => (
                <div key={i} className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 shadow-sm">
                  <div className="text-[15px] font-semibold text-[#101828]">{t.title}</div>
                  <div className="text-[13px] text-[#475467] mt-1">
                    Owner: <strong>{t.owner}</strong> · {t.due}
                  </div>
                  <div className="text-[13px] text-[#667085] mt-0.5">Next: {t.next}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Checklist */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Checklist
          </h2>
          <div className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 shadow-sm space-y-3">
            {derivedChecks.map((c) => (
              <div key={c.label} className="flex items-center gap-3 text-[14px]">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[12px] font-bold ${c.done ? 'bg-[#42E5F7] text-[#060D36]' : 'bg-white text-[#667085] border border-[#E5E7EB]'}`}>
                  {c.done ? '✓' : ''}
                </span>
                <span className={c.done ? 'text-[#101828]' : 'text-[#475467]'}>{c.label}</span>
                <span className="ml-auto text-[11px] text-[#667085]">{c.done ? 'Done' : 'To do'}</span>
              </div>
            ))}
            {MANUAL_CHECKS.map((c) => (
              <label key={c.key} className="flex items-center gap-3 text-[14px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!checks[c.key]}
                  onChange={() => toggleCheck(c.key)}
                  className="w-5 h-5 accent-[#42E5F7]"
                />
                {c.href ? (
                  <a href={c.href} className="text-[#101828] font-semibold hover:underline">{c.label} →</a>
                ) : (
                  <span className="text-[#475467]">{c.label}</span>
                )}
                <span className="ml-auto text-[11px] text-[#667085]">{checks[c.key] ? 'Done' : 'To do'}</span>
              </label>
            ))}
            {!signedIn && (
              <p className="text-[12px] text-[#667085] pt-1">
                Your checklist ticks are saved to your account when you&rsquo;re signed in.
              </p>
            )}
          </div>
        </section>

        {/* My Finance Plan */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            My Finance Plan
          </h2>
          <MyFinancePlan />
        </section>

        {/* Saved homes */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Saved homes ({saved.length})
          </h2>
          {saved.length === 0 ? (
            <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
              <p className="type-body text-[14px] text-[#475467]">
                Nothing saved yet. Find homes with <a href="/ask" className="text-[#101828] font-semibold">Findle</a> and
                tap save to build your shortlist.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {saved.map((s) => {
                const display = savedHomeDisplay(s);
                const detailUrl = savedHomeDetailUrl(s);
                return (
                <div key={s.listing_id} className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 flex gap-4 items-start shadow-sm">
                  <div className="relative w-20 h-16 rounded-xl overflow-hidden bg-white shrink-0">
                    <SafeImage
                      src={s.image_url || '/fallback-navy.jpg'}
                      alt={projectImageAlt({ title: display.title, city: s.city })}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    {detailUrl ? (
                      <a
                        href={detailUrl}
                        className="text-[15px] font-semibold text-[#101828] truncate block hover:underline underline-offset-2"
                      >
                        {display.title}
                      </a>
                    ) : (
                      <div className="text-[15px] font-semibold text-[#101828] truncate">{display.title}</div>
                    )}
                    {display.unavailable ? (
                      <div className="text-[12px] text-[#DC2626] font-semibold mt-0.5">
                        No longer listed — this project is gone from Findle. Remove it below, or ask Sales to check what replaced it.
                      </div>
                    ) : (
                      <div className="text-[12px] text-[#667085] mt-0.5">
                        {[s.city, s.status ? displayStatusText(s.status) : null].filter(Boolean).join(' · ')}
                        {s.price_text ? ` · ${s.price_text}${s.price_basis_label ? ` (${s.price_basis_label})` : ''}` : ''}
                      </div>
                    )}
                    <div className="text-[12px] text-[#667085] mt-0.5">
                      {s.is_demo ? 'Demo sample' : s.source}
                      {!signedIn && ' · Saved on this device only'}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <label className="flex items-center gap-1.5 text-[12px] text-[#475467] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={compareSel.has(s.listing_id)}
                        onChange={() => {
                          const next = new Set(compareSel);
                          if (next.has(s.listing_id)) next.delete(s.listing_id);
                          else next.add(s.listing_id);
                          setCompareSel(next);
                        }}
                        className="w-4 h-4 accent-[#42E5F7]"
                      />
                      Compare
                    </label>
                    <button
                      type="button"
                      onClick={() => removeSaved(s.listing_id)}
                      aria-label={`Remove ${display.title} from saved homes`}
                      className="text-[13px] text-[#667085] hover:text-[#DC2626] underline underline-offset-2"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Comparisons */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Comparisons ({comparisons.length})
          </h2>
          {signedIn && saved.length >= 2 && (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 shadow-sm mb-2">
              <p className="text-[13px] text-[#475467] mb-3">
                Tick Compare on 2–3 saved homes above, then save the comparison here.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={compareName}
                  onChange={(e) => setCompareName(e.target.value)}
                  placeholder="Comparison name (optional)"
                  className="flex-1 bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                />
                <button
                  type="button"
                  onClick={saveComparison}
                  className="px-6 py-2.5 rounded-full bg-[#42E5F7] hover:bg-[#35D3E6] text-[#060D36] text-[14px] font-bold transition-colors"
                >
                  Save comparison ({compareSel.size} selected)
                </button>
              </div>
              {compareNote && <p className="text-[13px] text-[#101828] mt-2">{compareNote}</p>}
            </div>
          )}
          {comparisons.length === 0 ? (
            <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
              <p className="type-body text-[14px] text-[#475467]">
                No saved comparisons yet. Compare homes side by side on the{' '}
                <a href="/compare" className="text-[#101828] font-semibold">Compare page</a>, or tick
                Compare on saved homes above.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {comparisons.map((c) => (
                <div key={c.id} className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 flex justify-between items-center gap-3 shadow-sm">
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold text-[#101828] truncate">{c.name || 'Comparison'}</div>
                    <div className="text-[12px] text-[#667085] mt-0.5">
                      {(c.listing_ids ?? []).length} homes · {new Date(c.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <a
                      href={compareUrl(c.listing_ids ?? [])}
                      className="text-[13px] text-[#101828] font-semibold underline underline-offset-2"
                    >
                      View
                    </a>
                    <button
                      type="button"
                      onClick={() => deleteComparison(c.id)}
                      aria-label={`Delete comparison ${c.name || ''}`}
                      className="text-[13px] text-[#667085] hover:text-[#DC2626] underline underline-offset-2"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Preferences + timeline */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Your preferences &amp; timeline
          </h2>
          {!signedIn ? (
            <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
              <p className="type-body text-[14px] text-[#475467]">
                <a href="/sign-in" className="text-[#101828] font-semibold">Sign in</a> to save your
                budget, cities, home types and timeline to your account.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-5 shadow-sm space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pref-intent" className="block text-[13px] font-semibold text-[#475467] mb-1.5">I&rsquo;m looking to</label>
                  <select
                    id="pref-intent"
                    value={form.intent}
                    onChange={(e) => setForm({ ...form, intent: e.target.value })}
                    className="w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                  >
                    {INTENTS.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="pref-timeline" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Timeline</label>
                  <select
                    id="pref-timeline"
                    value={form.timeline}
                    onChange={(e) => setForm({ ...form, timeline: e.target.value })}
                    className="w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                  >
                    {TIMELINES.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="pref-budget-min" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Budget min ($)</label>
                  <input
                    id="pref-budget-min"
                    type="text"
                    inputMode="numeric"
                    value={form.budgetMin}
                    onChange={(e) => setForm({ ...form, budgetMin: e.target.value })}
                    placeholder="e.g. 700000"
                    className="w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                  />
                </div>
                <div>
                  <label htmlFor="pref-budget-max" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Budget max ($)</label>
                  <input
                    id="pref-budget-max"
                    type="text"
                    inputMode="numeric"
                    value={form.budgetMax}
                    onChange={(e) => setForm({ ...form, budgetMax: e.target.value })}
                    placeholder="e.g. 1200000"
                    className="w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="pref-cities" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Preferred cities (comma separated)</label>
                <input
                  id="pref-cities"
                  type="text"
                  value={form.cities}
                  onChange={(e) => setForm({ ...form, cities: e.target.value })}
                  placeholder="Brampton, Mississauga"
                  className="w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                />
              </div>
              <div>
                <span className="block text-[13px] font-semibold text-[#475467] mb-1.5">Home types</span>
                <div className="flex flex-wrap gap-2">
                  {HOME_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={form.homeTypes.includes(t)}
                      onClick={() => setForm({
                        ...form,
                        homeTypes: form.homeTypes.includes(t)
                          ? form.homeTypes.filter((x) => x !== t)
                          : [...form.homeTypes, t],
                      })}
                      className={`px-4 py-2 rounded-full text-[13px] border transition-colors ${
                        form.homeTypes.includes(t)
                          ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7] font-bold'
                          : 'bg-white text-[#475467] border-[#E5E7EB]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="pref-must" className="block text-[13px] font-semibold text-[#475467] mb-1.5">Must-haves (comma separated)</label>
                <input
                  id="pref-must"
                  type="text"
                  value={form.mustHaves}
                  onChange={(e) => setForm({ ...form, mustHaves: e.target.value })}
                  placeholder="3 beds, garage, near GO station"
                  className="w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
                />
              </div>
              <button
                type="button"
                onClick={savePrefs}
                disabled={savingPrefs}
                className="px-7 py-3 rounded-full bg-[#42E5F7] hover:bg-[#35D3E6] disabled:opacity-50 text-[#060D36] text-[14px] font-bold transition-colors"
              >
                {savingPrefs ? 'Saving…' : 'Save preferences'}
              </button>
              {prefsNote && <p className="text-[13px] text-[#101828]">{prefsNote}</p>}
            </div>
          )}
        </section>

        {/* Requests */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            My requests
          </h2>
          {requests.length === 0 ? (
            <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
              <p className="type-body text-[14px] text-[#475467]">
                No requests yet. <a href="/talk-to-sam" className="text-[#101828] font-semibold">Talk to Findle Expert</a> to
                book a showing or consultation.
              </p>
              <p className="type-body text-[12px] text-[#667085] mt-3">
                A showing request is not a confirmed appointment — Sam&rsquo;s team confirms every showing.
                An offer-preparation request is not a submitted offer.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {requests.map((r) => (
                <div key={r.id} className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 flex justify-between items-center shadow-sm">
                  <div>
                    <div className="text-[14px] capitalize text-[#101828] font-semibold">{r.request_type.replace('_', ' ')}</div>
                    <div className="text-[12px] text-[#667085] mt-0.5">
                      {new Date(r.created_at).toLocaleDateString()}
                      {r.preferred_date ? ` · Prefers ${r.preferred_date}` : ''}
                      {r.preferred_time ? ` ${r.preferred_time}` : ''}
                      {r.listing_titles && r.listing_titles.length > 0 ? ` · ${r.listing_titles.join(', ')}` : ''}
                    </div>
                    <div className="text-[12px] text-[#667085] mt-0.5">{requestLabel(r.request_type)}</div>
                  </div>
                  <div className="text-[12px] px-3 py-1 rounded-full bg-white text-[#475467] font-medium">
                    {r.status}
                  </div>
                </div>
              ))}
              <p className="type-body text-[12px] text-[#667085] mt-3">
                A showing request is not a confirmed appointment — Sam&rsquo;s team confirms every showing.
                An offer-preparation request is not a submitted offer.
              </p>
            </div>
          )}
        </section>

        {/* Conversations */}
        <section>
          <h2 className="type-caption text-[#475467] mb-4">
            Conversations
          </h2>
          {sessions.length === 0 ? (
            <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
              <p className="type-body text-[14px] text-[#475467]">
                No saved conversations yet. Your chats with Findle will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {sessions.map((s) => (
                <div key={s.id} className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 shadow-sm">
                  <div className="text-[14px] text-[#101828]">{s.summary || 'Conversation'}</div>
                  <div className="text-[12px] text-[#667085] mt-0.5">
                    {new Date(s.updated_at || s.created_at).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Coming soon — Release 2/3 previews, not working yet */}
        <section className="border border-dashed border-[#E5E7EB] rounded-2xl p-5 bg-white">
          <h2 className="type-caption text-[#475467] mb-2">Coming soon — preview, not available yet</h2>
          <p className="type-body text-[13px] text-[#667085]">
            Shared shortlists, documents, live scheduling, alerts, voice replies, and Hindi &amp; Punjabi —
            these are previews of Release 2/3 and do not work yet.
          </p>
        </section>

        {/* Next action */}
        <section className="bg-white border border-[#E5E7EB] rounded-3xl p-7 sm:p-8">
          <h2 className="type-caption text-[#0E7490] mb-3">
            Your next move
          </h2>
          <p className="type-body text-[15px] text-[#475467]">
            Ask anything. Find your place. Know your next move.
          </p>
          <p className="type-body text-[14px] text-[#667085] mt-2">
            {saved.length === 0
              ? "Search for homes and save the ones you like."
              : "Review your shortlist and ask Findle to book showings."}
          </p>
          <a
            href="/talk-to-sam"
            className="inline-block mt-5 px-7 py-3 rounded-full bg-[#42E5F7] hover:bg-[#35D3E6] text-[#060D36] text-[14px] font-bold transition-colors"
          >
            Talk to Findle Expert
          </a>
        </section>
      </main>
      <Footer />
    </div>
  );
}
