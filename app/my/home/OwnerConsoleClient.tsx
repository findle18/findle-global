'use client';
// Owner Console (Dec 25, 2026): monthly report status, sell-timeline
// tap, pause/unsubscribe. Signed-in only; signed-out hard-replaces to
// sign-in (Dec 23 in-app browser lesson). Asking basis labelled; no
// number under 8 neighbourhood comps; sold never shown here.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';

type Report = {
  id: string; address: string; unit: string | null; city: string;
  home_type: string; beds: number; baths: number; sqft: number | null;
  sell_timeline: string; status: string; marketing_consent: boolean;
  last_estimate: { low?: number; high?: number; compsUsed?: number; confidence?: string; month?: string } | null;
  last_sent_at: string | null;
};

const TIMELINES = [
  { value: '0-3mo', label: 'Selling in 0–3 months' },
  { value: '3-6mo', label: '3–6 months' },
  { value: '6-12mo', label: '6–12 months' },
  { value: 'watching', label: 'Just watching' },
];
const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;
const card: React.CSSProperties = {
  background: '#fff', border: '1px solid #DCE8EE', borderRadius: 24,
  padding: 24, display: 'grid', gap: 14, color: '#0B1533',
};
const chip = (active: boolean): React.CSSProperties => ({
  padding: '11px 16px', borderRadius: 999, minHeight: 48, cursor: 'pointer',
  border: active ? '2px solid #076B7A' : '1px solid #B9CBD6',
  background: active ? '#E6F4F6' : '#fff', color: '#0B1533', fontWeight: 800, fontSize: 15,
});
const ghost: React.CSSProperties = {
  background: '#fff', color: '#0B1533', border: '1px solid #B9CBD6', borderRadius: 999,
  padding: '12px 20px', fontWeight: 800, fontSize: 15, cursor: 'pointer', minHeight: 48,
};

export default function OwnerConsoleClient() {
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [token, setToken] = useState('');

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      window.location.replace('/sign-in?next=/my/home');
      return;
    }
    setToken(session.access_token);
    try {
      const r = await fetch('/api/owner-reports', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? 'Could not load your Owner Console.');
      setReports(d.reports ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your Owner Console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function patch(id: string, body: Record<string, unknown>, done: string) {
    setError(''); setNotice('');
    try {
      const r = await fetch('/api/owner-reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id, ...body }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? 'Could not save.');
      setNotice(done);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  }

  if (loading) {
    return <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px' }}>
      <p style={{ color: '#40536B', fontWeight: 700 }}>Loading your Owner Console…</p>
    </main>;
  }

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 18 }}>
      <header style={{ display: 'grid', gap: 6 }}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '.06em', color: '#076B7A' }}>
          OWNER CONSOLE
        </p>
        <h1 style={{ margin: 0, fontSize: 'clamp(28px,6vw,40px)', color: '#0B1533' }}>My home</h1>
        <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>
          Your monthly home value report uses comparable active listings in your
          neighbourhood only. Asking prices — not closed sale prices, not market
          value, and no number is shown with fewer than 8 comparable homes.
        </p>
      </header>

      {error && <p role="alert" style={{ margin: 0, color: '#B3261E', fontWeight: 800 }}>{error}</p>}
      {notice && <p role="status" style={{ margin: 0, color: '#076B7A', fontWeight: 800 }}>{notice}</p>}

      {reports.length === 0 ? (
        <section style={card}>
          <h2 style={{ margin: 0, fontSize: 22 }}>No monthly report yet</h2>
          <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>
            Run a free Home Report first, then tick the monthly report box to
            turn it on for your home. Nothing is emailed without that consent.
          </p>
          <a href="/home-evaluation" style={{
            ...ghost, background: '#076B7A', color: '#fff', border: 0,
            textAlign: 'center', textDecoration: 'none',
          }}>
            Get my Home Report →
          </a>
        </section>
      ) : reports.map((r) => (
        <section key={r.id} style={card}>
          <div>
            <h2 style={{ margin: 0, fontSize: 22 }}>
              {r.unit ? `Unit ${r.unit}, ` : ''}{r.address}, {r.city}
            </h2>
            <p style={{ margin: '6px 0 0', color: '#40536B' }}>
              {r.home_type} · {r.beds} bed · {r.baths} bath
              {r.sqft ? ` · ${Number(r.sqft).toLocaleString('en-CA')} sq ft` : ''}
            </p>
          </div>

          {r.last_estimate?.low && r.last_estimate?.high ? (
            <div>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '.06em', color: '#076B7A' }}>
                LATEST ASKING-PRICE RANGE{r.last_estimate.month ? ` · ${r.last_estimate.month}` : ''}
              </p>
              <p style={{ margin: '6px 0', fontSize: 'clamp(26px,6vw,38px)', fontWeight: 950, lineHeight: 1.1 }}>
                {money(r.last_estimate.low)} – {money(r.last_estimate.high)}
              </p>
              <p style={{ margin: 0, color: '#40536B' }}>
                From {r.last_estimate.compsUsed} comparable active listings in your
                neighbourhood. Confidence: <strong>{r.last_estimate.confidence}</strong>.
              </p>
            </div>
          ) : (
            <p style={{ margin: 0, color: '#40536B', lineHeight: 1.65 }}>
              <strong>Monthly report: {r.status === 'active' ? 'on' : r.status}.</strong>{' '}
              Your first report appears here once monthly sending is turned on.
              If fewer than 8 comparable homes are available that month, the
              report says so plainly and shows no number.
            </p>
          )}

          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0, fontWeight: 900 }}>When might you sell?</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {TIMELINES.map((t) => (
                <button key={t.value} type="button" style={chip(r.sell_timeline === t.value)}
                  aria-pressed={r.sell_timeline === t.value}
                  onClick={() => patch(r.id, { timeline: t.value }, 'Timeline saved.')}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {r.status === 'active' ? (
              <button type="button" style={ghost}
                onClick={() => patch(r.id, { status: 'paused' }, 'Monthly report paused.')}>
                Pause monthly report
              </button>
            ) : r.status === 'paused' ? (
              <button type="button" style={ghost}
                onClick={() => patch(r.id, { status: 'active' }, 'Monthly report resumed.')}>
                Resume monthly report
              </button>
            ) : null}
            {r.status !== 'unsubscribed' && (
              <button type="button" style={ghost}
                onClick={() => patch(r.id, { status: 'unsubscribed' }, 'Unsubscribed. You will not receive monthly home reports.')}>
                Unsubscribe
              </button>
            )}
            <a href="tel:+19058054955" style={{ ...ghost, textDecoration: 'none' }}>
              Talk to Sales Team · 905-805-4955
            </a>
          </div>
        </section>
      ))}
    </main>
  );
}
