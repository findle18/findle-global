import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchListings } from '../../../lib/proptx';
import styles from '../../mls/mls.module.css';
import { Header, Disclaimer, ListingGrid } from '../../mls/ui';
import { WhatsAppAlertOptIn } from '../../components/Phase2Bayut';
import ShareButton from '../../components/ShareButton';
import { MessageAgentButton } from '../AgentBits';
import { samProfileShareText, SAM_SHARE } from '../../../lib/share-card';
import { supabase } from '../../../lib/supabase';

// Phase 2 agent profile (preview). Agent/legal naming exception to
// the public "Sales" rule. No invented stats: response time and
// languages are omitted until verified on file — ask Sales instead.
export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Sam Sharma — REALTOR®, Century 21 Property Zone Realty Inc. | Findle',
  description:
    'Sam Sharma, REALTOR® with Century 21 Property Zone Realty Inc. — active MLS® listings, pre-construction and resale help across the GTA on Findle.',
  alternates: { canonical: 'https://www.findle.global/agents/sam-sharma' },
  openGraph: {
    title: 'Sam Sharma — REALTOR®, Century 21 Property Zone Realty Inc.',
    description: samProfileShareText(),
    url: SAM_SHARE.profileUrl,
    images: [{ url: 'https://www.findle.global/sam-sharma.jpg' }],
  },
};

export default async function SamSharmaProfile() {
  const mine = await fetchListings('idx', { agent: 'Sam Sharma', anyKind: true, top: 36 });
  const sale = mine.listings.filter((l) => l.ListingKind !== 'rental');
  const lease = mine.listings.filter((l) => l.ListingKind === 'rental');
  // Stories & Reels (Profile A, Sam Dec 24): approved Studio posts only.
  // Sam's 15 Instagram reels sit pending in Studio; Approve publishes
  // them here. Nothing auto-publishes, no pending content is shown.
  type Reel = { id: string; body: string; media_url: string | null; media_kind: string };
  let reels: Reel[] = [];
  let introVideo: string | null = null;
  let languages: string[] = [];
  let samAgentId: string | null = null;
  let samUserId: string | null = null;
  try {
    const { data: prof } = await supabase
      .from('agent_profiles')
      .select('id, user_id, intro_video_url, languages')
      .eq('handle', 'samsharma')
      .maybeSingle();
    if (prof) {
      samAgentId = (prof as any).id || null;
      samUserId = (prof as any).user_id || null;
      introVideo = (prof as any).intro_video_url || null;
      languages = ((prof as any).languages || []) as string[];
      const { data: postRows } = await supabase
        .from('agent_posts')
        .select('id, body, media_url, media_kind')
        .eq('agent_id', (prof as any).id)
        .not('media_url', 'is', null)
        .order('created_at', { ascending: false })
        .limit(12);
      reels = ((postRows || []) as Reel[]).filter((p) => p.media_url);
    }
  } catch {
    reels = [];
  }
  const reelTitle = (body: string) =>
    (body || 'Watch on Instagram').split('\n').map((l) => l.trim()).filter(Boolean)[0]?.slice(0, 80) || 'Watch on Instagram';
  return (
    <main className={styles.page}>
      <Header />
      <div className={styles.wrap}>
        <section style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', background: 'radial-gradient(420px 220px at 12% -10%, rgba(66,229,247,.45), transparent 60%), radial-gradient(380px 200px at 92% 0%, rgba(124,58,237,.40), transparent 60%), radial-gradient(300px 180px at 70% 115%, rgba(246,196,83,.28), transparent 60%), linear-gradient(135deg,#040B2E 0%,#062A44 55%,#04263B 100%)', border: '1px solid rgba(66,229,247,.35)', borderRadius: 26, padding: 22, marginTop: 18, boxShadow: '0 18px 44px rgba(4,11,46,.28)' }}>
          <img decoding="async" src="/sam-sharma.jpg" alt="Sam Sharma" width={120} height={120}
            style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: '50%', border: '3px solid #42E5F7', boxShadow: '0 0 0 4px rgba(66,229,247,.25), 0 10px 28px rgba(0,0,0,.35)' }} />
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <p style={{ margin: '0 0 8px' }}><span style={{ background: 'linear-gradient(135deg,#F6C453,#E8A93D)', color: '#4A3200', borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 800 }}>★ Founder, Findle</span>{introVideo ? <a href={introVideo} target="_blank" rel="noreferrer" style={{ marginLeft: 8, background: 'rgba(66,229,247,.16)', border: '1px solid rgba(66,229,247,.55)', color: '#A5F3FC', borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 800, textDecoration: 'none' }}>▶ Intro video</a> : null}</p>
            <h1 style={{ margin: '0 0 4px', fontSize: 34, letterSpacing: '-.03em', color: '#fff' }}>Sam Sharma</h1>
            <p style={{ margin: 0, color: '#E0F2FE', lineHeight: 1.6 }}>
              REALTOR® · Century 21 Property Zone Realty Inc. · Founder, Findle<br />
              Luxury pre-construction, investor deals and builder partnerships across the GTA.
            </p>
            <p style={{ margin: '10px 0 0', color: '#C7D2FE', fontSize: 14, lineHeight: 1.6 }}>
{languages.length > 0 ? <>Speaks {languages.join(' · ')}. </> : null}Response time is measured from real conversations — no unverified stats are published here.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
              {samAgentId ? <MessageAgentButton agentId={samAgentId} handle="samsharma" label="Chat with Sam" returnTo="/agents/sam-sharma" agentUserId={samUserId} className="px-5 py-3 rounded-full bg-[#42E5F7] border border-[#42E5F7] text-[14px] font-extrabold text-[#04263B] hover:brightness-110 cursor-pointer disabled:opacity-60" /> : null}
              <a href="tel:+19058054955" style={{ background: '#0B1533', border: '1px solid rgba(66,229,247,.55)', color: '#fff', borderRadius: 999, padding: '12px 20px', fontWeight: 700, textDecoration: 'none' }}>Call Sales</a>
              <a href="https://wa.me/19058054955" style={{ background: '#128C4B', color: '#fff', borderRadius: 999, padding: '12px 20px', fontWeight: 700, textDecoration: 'none' }}>WhatsApp Sales</a>
              <Link href="/my-listings" style={{ background: '#fff', border: '1px solid #fff', color: '#0B1533', borderRadius: 999, padding: '12px 20px', fontWeight: 700, textDecoration: 'none' }}>My Listings</Link>
              <ShareButton label="↗ Share profile" title="Sam Sharma on Findle" text={samProfileShareText()} url={SAM_SHARE.profileUrl} />
            </div>
          </div>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10, marginTop: 16 }}>
          {[
            { v: String(sale.length), l: 'Active for sale' },
            { v: String(lease.length), l: 'Active for rent' },
            { v: '—', l: 'Reviews (verified only)' },
            { v: 'GTA', l: 'Brampton · Mississauga · Caledon · Vaughan' },
          ].map((s) => (
            <div key={s.l} style={{ background: '#fff', border: '1px solid #DCE8EE', borderRadius: 16, padding: '14px 16px', textAlign: 'center' }}>
              <b style={{ display: 'block', fontSize: 22, color: '#0B1533' }}>{s.v}</b>
              <span style={{ fontSize: 12, color: '#52657D', fontWeight: 600 }}>{s.l}</span>
            </div>
          ))}
        </section>
        <section style={{ background: '#fff', border: '1px solid #DCE8EE', borderRadius: 16, padding: 18, marginTop: 16, color: '#40536B', lineHeight: 1.7, fontSize: 14 }}>
          <h2 style={{ fontSize: 18, color: '#0B1533', margin: '0 0 8px' }}>Agent facts</h2>
          <p style={{ margin: 0 }}><b>Expertise:</b> Luxury pre-construction, investor deals, builder partnerships, resale, commercial<br />
          <b>Service areas:</b> Brampton, Mississauga, Caledon, Vaughan, GTA<br />
          <b>Brokerage:</b> Century 21 Property Zone Realty Inc.<br />
          <b>Speaks:</b> {languages.length > 0 ? languages.join(', ') : 'ask Sales to confirm'} · <b>Response time:</b> measured, never claimed.<br />
          <Link href="/agents/leaderboard">City leaderboard →</Link></p>
        </section>

        <section aria-label="Stories and reels" style={{ background: 'radial-gradient(360px 180px at 8% -20%, rgba(66,229,247,.35), transparent 60%), radial-gradient(320px 170px at 95% 0%, rgba(124,58,237,.32), transparent 60%), linear-gradient(150deg,#040B2E,#062A44 60%,#04263B)', border: '1px solid rgba(66,229,247,.30)', borderRadius: 26, padding: 20, marginTop: 16, color: '#fff' }}>
          <h2 style={{ fontSize: 21, letterSpacing: '-.02em', margin: '0 0 4px', color: '#fff' }}>Stories &amp; Reels</h2>
          <p style={{ margin: 0, color: '#A5F3FC', fontSize: 13.5 }}>Latest from Sam — approved in Studio first, nothing auto-posted.</p>
          <div style={{ display: 'flex', gap: 16, overflowX: 'auto', padding: '16px 2px 6px' }}>
            {[{ label: 'Intro', href: introVideo || 'https://www.instagram.com/samsharmahomes/' },
              { label: 'New listings', href: '#for-sale' },
              { label: 'Pre-Con picks', href: '/directory' },
              { label: 'Market update', href: 'https://www.instagram.com/samsharmahomes/' }].map((st) => (
              <a key={st.label} href={st.href} {...(st.href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})} style={{ flex: '0 0 auto', width: 76, textAlign: 'center', textDecoration: 'none' }}>
                <span style={{ display: 'block', width: 72, height: 72, margin: '0 auto', borderRadius: '50%', padding: 3, background: 'linear-gradient(135deg,#42E5F7,#F6C453)' }}>
                  <span style={{ display: 'flex', width: '100%', height: '100%', borderRadius: '50%', background: 'rgba(4,11,46,.88)', color: '#42E5F7', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>▶</span>
                </span>
                <span style={{ display: 'block', marginTop: 6, fontSize: 11.5, fontWeight: 700, color: '#E0F2FE' }}>{st.label}</span>
              </a>
            ))}
          </div>
          {reels.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10, marginTop: 14 }}>
              {reels.map((r) => (
                <a key={r.id} href={r.media_url || '#'} target="_blank" rel="noreferrer" style={{ position: 'relative', display: 'block', aspectRatio: '9 / 14', borderRadius: 20, overflow: 'hidden', textDecoration: 'none', border: '1px solid rgba(255,255,255,.22)', background: 'linear-gradient(170deg, rgba(66,229,247,.28), rgba(4,11,46,.92) 62%)' }}>
                  <span style={{ position: 'absolute', top: 10, left: 10, width: 32, height: 32, borderRadius: '50%', background: '#42E5F7', color: '#04263B', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 900 }}>▶</span>
                  <span style={{ position: 'absolute', top: 12, right: 10, fontSize: 10, fontWeight: 800, background: 'rgba(4,11,46,.65)', color: '#fff', padding: '4px 8px', borderRadius: 999 }}>{r.media_kind === 'video' ? 'REEL' : 'POST'}</span>
                  <span style={{ position: 'absolute', left: 12, right: 12, bottom: 12, color: '#fff', fontSize: 13, fontWeight: 800, lineHeight: 1.35 }}>{reelTitle(r.body)}</span>
                </a>
              ))}
            </div>
          ) : (
            <p style={{ margin: '14px 0 2px', color: '#C7D2FE', fontSize: 14, lineHeight: 1.65 }}>
              Reels are on the way — follow <a href="https://www.instagram.com/samsharmahomes/" target="_blank" rel="noreferrer" style={{ color: '#42E5F7', fontWeight: 800 }}>@samsharmahomes</a> on Instagram for the latest videos.
            </p>
          )}
        </section>
        <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
          <a href="#for-sale" style={{ background: '#060D36', color: '#fff', borderRadius: 999, padding: '10px 18px', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>For Sale</a>
          <a href="#for-rent" style={{ background: '#fff', border: '1px solid #DCE8EE', color: '#0B1533', borderRadius: 999, padding: '10px 18px', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>For Rent</a>
          <Link href="/directory" style={{ background: '#fff', border: '1px solid #DCE8EE', color: '#0B1533', borderRadius: 999, padding: '10px 18px', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>Pre-Con picks</Link>
        </nav>
        <section style={{ marginTop: 26 }}>
          <h2 id="for-sale" style={{ fontSize: 24, letterSpacing: '-.02em', color: '#0B1533' }}>Active listings — For Sale</h2>
          {sale.length > 0 ? <ListingGrid rows={sale} /> :
            <p style={{ color: '#52657D', lineHeight: 1.65 }}>No active sale listings under this name in the MLS® feed right now — see <Link href="/my-listings">My Listings</Link> for brokerage listings, or browse <Link href="/mls">all resale homes</Link>.</p>}
          {lease.length > 0 && <>
            <h2 style={{ fontSize: 24, letterSpacing: '-.02em', color: '#0B1533', marginTop: 26 }} id="for-rent">Active rentals — For Rent</h2>
            <ListingGrid rows={lease} rental />
          </>}
        </section>

        <div style={{ marginTop: 22 }}>
          <WhatsAppAlertOptIn label="New-listing alerts on WhatsApp" context="a WhatsApp alert for new listings from Sales" />
        </div>
        <p style={{ color: '#63758D', fontSize: 13, lineHeight: 1.6, marginTop: 18 }}>
          Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc. Listing data is provided under
          an approved IDX agreement; each card shows its listing brokerage and MLS® number.
        </p>
        <Disclaimer />
      </div>
      {samAgentId ? (
        <>
          <div style={{ height: 84 }} />
          <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 40, background: 'rgba(255,255,255,.96)', backdropFilter: 'blur(8px)', borderTop: '1px solid #DCE8EE', padding: '12px 16px calc(12px + env(safe-area-inset-bottom))' }}>
            <div style={{ maxWidth: 700, margin: '0 auto', display: 'flex', gap: 8 }}>
              <span style={{ flex: 1, display: 'flex' }}><MessageAgentButton agentId={samAgentId} handle="samsharma" label="Chat with Sam" returnTo="/agents/sam-sharma" agentUserId={samUserId} className="flex-1 py-3 rounded-full bg-[#42E5F7] border border-[#42E5F7] text-[14px] font-extrabold text-[#04263B] hover:brightness-110 cursor-pointer disabled:opacity-60" /></span>
              <a href="https://wa.me/19058054955" style={{ flex: 1, padding: '12px 0', borderRadius: 999, background: '#128C4B', color: '#fff', fontWeight: 800, fontSize: 14, textAlign: 'center', textDecoration: 'none' }}>WhatsApp</a>
              <a href="tel:+19058054955" style={{ flex: 1, padding: '12px 0', borderRadius: 999, background: '#0B1533', color: '#fff', fontWeight: 800, fontSize: 14, textAlign: 'center', textDecoration: 'none' }}>Call Sales</a>
            </div>
          </div>
        </>
      ) : null}
    </main>
  );
}
