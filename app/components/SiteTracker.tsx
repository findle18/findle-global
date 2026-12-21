'use client';
// First-party site tracking for the CRM (Phase 2). Nothing is tracked
// until the visitor accepts the cookie notice. Events batch to
// /api/crm/site-events; a signed-in session links the visitor to their
// CRM contact server-side and back-fills earlier anonymous events.
// Tracked-email/SMS links may carry ?fv=<visitor_id> — adopted, then
// stripped from the URL so it never lingers in shared links/history UI.
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { TRACK_EVENT_NAME, type ClientTrackEvent } from './trackSiteEvent';

type TrackEvent = { event: string; project_slug?: string; page?: string; metadata?: Record<string, unknown> };

import { CONSENT_EVENT, CONSENT_KEY, readConsent } from '../../lib/consent';
const VISITOR_KEY = 'findle-visitor-id';

function visitorId(): string {
  let id = '';
  try { id = window.localStorage.getItem(VISITOR_KEY) || ''; } catch { /* ignore */ }
  if (!id) {
    id = `v_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    try { window.localStorage.setItem(VISITOR_KEY, id); } catch { /* ignore */ }
  }
  document.cookie = `findle_visitor=${id}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  return id;
}


// Batch 1: read the Supabase session access_token directly from the
// sb-<ref>-auth-token cookie(s) instead of importing the whole
// Supabase client into this chunk. @supabase/ssr stores the session
// JSON as `base64-<base64url>`, chunked as .0/.1/... when large.
// Any parse failure = anonymous tracking (same fallback as before);
// the server still verifies the token before linking a contact.
function sessionAccessToken(): string | null {
  try {
    const jar = new Map<string, string>();
    for (const part of document.cookie.split(';')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const rawVal = part.slice(eq + 1).trim();
      let val = rawVal; try { val = decodeURIComponent(rawVal); } catch { /* keep raw */ }
      jar.set(part.slice(0, eq).trim(), val);
    }
    for (const name of jar.keys()) {
      if (!name.startsWith('sb-') || !name.includes('-auth-token') || name.endsWith('-code-verifier')) continue;
      const base = name.replace(/\.\d+$/, '');
      let value = jar.get(base) || '';
      if (!value) {
        const chunks: [number, string][] = [];
        for (const [n, v] of jar) {
          const m = n.match(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.(\\d+)$'));
          if (m) chunks.push([Number(m[1]), v]);
        }
        value = chunks.sort((a, b) => a[0] - b[0]).map((c) => c[1]).join('');
      }
      if (!value) continue;
      const raw = value.startsWith('base64-')
        ? atob(value.slice(7).replace(/-/g, '+').replace(/_/g, '/'))
        : value;
      const session = JSON.parse(raw) as { access_token?: unknown };
      if (typeof session.access_token === 'string' && session.access_token) return session.access_token;
    }
  } catch { /* anonymous */ }
  return null;
}

export default function SiteTracker() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<string | null>(null);
  const queue = useRef<TrackEvent[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setConsent(readConsent());
    const onConsent = (e: Event) => setConsent((e as CustomEvent).detail as string);
    window.addEventListener(CONSENT_EVENT, onConsent);
    const params = new URLSearchParams(window.location.search);
    const fv = params.get('fv');
    if (fv) {
      try { window.localStorage.setItem(VISITOR_KEY, fv.slice(0, 80)); } catch { /* ignore */ }
      params.delete('fv');
      const qs = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }
    return () => window.removeEventListener(CONSENT_EVENT, onConsent);
  }, []);

  const flush = () => {
    if (queue.current.length === 0) return;
    const events = queue.current.splice(0, 50);
    const payload = JSON.stringify({ visitor_id: visitorId(), events });
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = sessionAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    fetch('/api/crm/site-events', { method: 'POST', headers, body: payload, keepalive: true }).catch(() => {});
  };

  const track = (e: TrackEvent) => {
    if (consent !== 'granted') return;
    queue.current.push({ ...e, page: e.page || window.location.pathname });
    if (timer.current) clearTimeout(timer.current);
    // Searches flush fast (visitor may navigate/close right after);
    // passive views keep the gentler batch window.
    timer.current = setTimeout(flush, e.event === 'search' ? 800 : 4000);
  };
  const trackRef = useRef(track);
  trackRef.current = track;

  // Search surfaces dispatch through trackSiteEvent(); consent gate
  // above decides whether anything is recorded.
  useEffect(() => {
    const onTrack = (ev: Event) => {
      const detail = (ev as CustomEvent<ClientTrackEvent>).detail;
      if (detail?.event) trackRef.current(detail);
    };
    window.addEventListener(TRACK_EVENT_NAME, onTrack);
    return () => window.removeEventListener(TRACK_EVENT_NAME, onTrack);
  }, []);

  // Page / project views.
  useEffect(() => {
    if (consent !== 'granted' || !pathname || pathname.startsWith('/crm') || pathname.startsWith('/admin')) return;
    const m = pathname.match(/^\/projects\/([^/]+)/);
    trackRef.current(m
      ? { event: 'project_view', project_slug: decodeURIComponent(m[1]) }
      : { event: pathname.startsWith('/blog') ? 'journal_read' : 'page_view' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, consent]);

  // Clicks / submits / deposit views / video.
  useEffect(() => {
    if (consent !== 'granted') return;
    const onClick = (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement).closest('a,button') as HTMLElement | null;
      if (!el) return;
      const href = el.getAttribute('href') || '';
      const text = (el.textContent || '').toLowerCase();
      const label = (el.getAttribute('aria-label') || '').toLowerCase();
      if (/\.pdf($|\?)/i.test(href) || /price list|floor ?plan|download/.test(text)) {
        trackRef.current({ event: 'download', metadata: { file: href.split('/').pop() || text.slice(0, 60) } });
      } else if (/save|favourite|favorite/.test(label + text) && /\/projects\//.test(window.location.pathname)) {
        trackRef.current({ event: 'project_saved', project_slug: window.location.pathname.split('/')[2] });
      } else if (/calculate|estimate/.test(text)) {
        trackRef.current({ event: 'calculator_run' });
      }
    };
    const onSubmit = () => trackRef.current({ event: 'form_submit' });
    const onVideo = (ev: Event) => {
      const v = ev.target as HTMLVideoElement;
      if (ev.type === 'play') trackRef.current({ event: 'video_play' });
      if (ev.type === 'timeupdate' && v.duration > 0) {
        const pct = Math.floor((v.currentTime / v.duration) * 100);
        if (pct >= 75 && !v.dataset.f75) { v.dataset.f75 = '1'; trackRef.current({ event: 'video_progress', metadata: { percent: pct } }); }
      }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('play', onVideo, true);
    document.addEventListener('timeupdate', onVideo, true);

    const depositEls = document.querySelectorAll('[id*="deposit" i], [data-deposit]');
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) trackRef.current({ event: 'deposit_view' });
    }, { threshold: 0.4 });
    depositEls.forEach((el) => { if (el instanceof Element) io.observe(el); });

    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
      document.removeEventListener('play', onVideo, true);
      document.removeEventListener('timeupdate', onVideo, true);
      document.removeEventListener('visibilitychange', onHide);
      io.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent, pathname]);

  // PR1: the cookie banner itself is server-rendered
  // (app/components/CookieBanner.tsx, one line, fixed) so it is never
  // the LCP element; this component only tracks, consent-gated.
  return null;
}
