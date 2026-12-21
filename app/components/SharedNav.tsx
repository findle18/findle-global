// Universal shared nav (Repair R2): ONE nav for homepage, directory and
// MLS surfaces, preserving the Four Doors (Pre-Con / Resale / Rent /
// Finance, kept separate — never mixed). Self-contained inline styles so
// it renders identically inside futuristic-home, futuristic-new-projects
// and mls.module.css shells without CSS-order surprises. Server component:
// zero client JS. Active door is passed in by the surface.
import Link from 'next/link';
const DOORS = [
  { key: 'precon', href: '/directory', label: 'Pre-Con', aria: 'Pre-Con — browse Canada pre-construction projects' },
  { key: 'resale', href: '/mls', label: 'Resale', aria: 'Resale — search Ontario resale MLS homes' },
  { key: 'rent', href: '/rentals', label: 'Rent', aria: 'Rent — explore Ontario rental homes' },
  { key: 'finance', href: '/finance', label: 'Finance', aria: 'Finance — mortgage calculators and introductions' },
] as const;
export type SharedNavDoor = (typeof DOORS)[number]['key'];

export default function SharedNav({ active }: { active?: SharedNavDoor }) {
  return (
    <header data-shared-header="findle"><style>{`@media(max-width:640px){.sn-row{padding:8px 12px!important;gap:8px!important}.sn-doors{order:3;width:100%;flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none}.sn-doors::-webkit-scrollbar{display:none}.sn-door{padding:7px 11px!important;font-size:13px!important}.sn-call{padding:7px 12px!important;font-size:13px!important}.sn-logo{height:28px!important}}`}</style><nav aria-label="Findle — Four doors. One home. Findle." style={{
      position: 'sticky', top: 0, zIndex: 50, background: 'rgba(255,255,255,.94)',
      backdropFilter: 'blur(10px)', borderBottom: '1px solid #E7EFF4',
    }}>
      <div className="sn-row" style={{
        maxWidth: 1240, margin: '0 auto', padding: '10px 16px', display: 'flex', minHeight: 54, boxSizing: 'border-box',
        alignItems: 'center', gap: 14, flexWrap: 'wrap',
      }}>
        <Link href="/" aria-label="Findle Global home" style={{ display: 'inline-flex', flex: 'none' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img decoding="async" className="sn-logo" src="/assets/findle-logo.webp" alt="Findle" width={120} height={120} style={{ height: 34, width: 'auto', display: 'block' }} />
        </Link>
        <div className="sn-doors" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }} aria-label="Four doors">
          {DOORS.map((d) => (
            <Link className="sn-door" key={d.key} href={d.href} aria-label={d.aria}
              aria-current={active === d.key ? 'page' : undefined}
              style={{
                padding: '8px 14px', borderRadius: 999, fontWeight: 800, fontSize: 14,
                textDecoration: 'none', whiteSpace: 'nowrap',
                background: active === d.key ? '#0B1533' : '#EEF3F6',
                color: active === d.key ? '#fff' : '#0B1533',
              }}>{d.label}</Link>
          ))}
          <Link className="sn-door" href="/my" style={{ padding: '8px 10px', fontWeight: 750, fontSize: 14, color: '#40536B', textDecoration: 'none', whiteSpace: 'nowrap' }}>Saved Homes</Link>
          <Link className="sn-door" href="/sign-in" style={{ padding: '8px 10px', fontWeight: 750, fontSize: 14, color: '#40536B', textDecoration: 'none', whiteSpace: 'nowrap' }}>Sign in</Link>
        </div>
        <a className="sn-call" href="tel:+19058054955" aria-label="Call Sales Team at 905-805-4955" style={{
          marginLeft: 'auto', padding: '9px 16px', borderRadius: 999, background: '#076B7A',
          color: '#fff', fontWeight: 850, fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap',
        }}>Call Sales</a>
      </div>
    </nav></header>
  );
}
