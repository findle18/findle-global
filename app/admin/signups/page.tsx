// Admin signups by day/source (Signup Phase 2). Behind proxy admin
// gate + admin layout noindex. Reads account_sources (service role);
// fail-soft empty until migration applied.
import { svc } from '../../../lib/phase1-server';

export const dynamic = 'force-dynamic';

export default async function AdminSignupsPage() {
  const db = svc();
  let rows: any[] = [];
  let pending = false;
  if (db) {
    const { data, error } = await db.from('account_sources')
      .select('created_at,source,utm_source,landing').order('created_at', { ascending: false }).limit(5000);
    if (error) pending = true; else rows = data || [];
  } else pending = true;
  const byDay = new Map<string, number>();
  const bySource = new Map<string, number>();
  for (const r of rows) {
    const day = (r.created_at || '').slice(0, 10);
    byDay.set(day, (byDay.get(day) || 0) + 1);
    const src = r.utm_source || r.source || 'direct';
    bySource.set(src, (bySource.get(src) || 0) + 1);
  }
  const table = (title: string, m: Map<string, number>) => (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{title}</h2>
      {m.size === 0 ? <p>No rows yet.</p> : (
        <table style={{ borderCollapse: 'collapse', minWidth: 320 }}>
          <tbody>{[...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 60).map(([k, v]) => (
            <tr key={k}><td style={{ border: '1px solid #DCE8EE', padding: '6px 12px' }}>{k}</td>
            <td style={{ border: '1px solid #DCE8EE', padding: '6px 12px', textAlign: 'right' }}>{v}</td></tr>
          ))}</tbody>
        </table>)}
    </section>
  );
  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '32px 16px', color: '#0B1533' }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Signups by day &amp; source</h1>
      <p style={{ color: '#475467', marginBottom: 24 }}>
        From account_sources (landing/referrer/UTM captured at sign-up).
        {pending ? ' Table not applied yet — apply 20261222_signup_phase2.sql to start recording.' : ` ${rows.length} recorded signups.`}
      </p>
      {table('By day', byDay)}
      {table('By source', bySource)}
    </main>
  );
}
