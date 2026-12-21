'use client';
// CRM shell (Phase 2): team gate + Futuristic White chrome.
// Gate: signed-in user must be a crm_team_members row (RLS also enforces
// data access server-side; this gate only decides what renders).
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import { headingStyle, labelStyle } from './useCrmData';
import { pressCls } from './ui';
import { NotificationsBell } from './WorkspaceWidgets';
import { isActiveTeamRole } from '../../lib/crm-workspace';

// Speed/clarity Dec 16: nav = working core only. Gated/dry-run screens
// (Drafts inbox, Automations, Growth, Integrations, AI Visibility,
// Reports, SEO Phase 3) hidden from nav — routes/data untouched.
const NAV = [
  { href: '/crm/simple', label: 'Simple' },
  { href: '/crm', label: 'Today' },
  { href: '/crm/unified', label: 'Unified' },
  { href: '/crm/leads', label: 'Leads' },
  { href: '/crm/pipeline', label: 'Pipeline' },
  { href: '/crm/tasks', label: 'Tasks' },
  { href: '/crm/whatsapp-team', label: 'Team WhatsApp' },
  { href: '/crm/dialer', label: 'Dialer' },
  { href: '/crm/deals', label: 'Deals' },
  { href: '/crm/builders', label: 'Builders' },
  { href: '/crm/marketing', label: 'Marketing' },
  { href: '/crm/reports', label: 'Reports' },
  { href: '/crm/team', label: 'Team' },
  { href: '/crm/settings', label: 'Settings' },
  { href: '/crm/help', label: 'Help' },
];
const MOBILE_NAV = NAV.filter(n=>['Today','Leads','Pipeline','Tasks','Team WhatsApp'].includes(n.label));
// CRM v2 brief §4: Unified + Team are owner-only; these tabs are Off for
// agents (owner controls them) unless settings switch them on.
const OWNER_ONLY = ['Unified', 'Team'];
const AGENT_OFF = ['Dialer', 'Deals', 'Builders', 'Marketing', 'Reports'];
const NEW_MENU = [
  { href: '/crm/leads/new', label: 'Add a lead' },
  { href: '/crm/tasks', label: 'Add a task' },
  { href: '/crm/tasks', label: 'Book a site visit' },
  { href: '/crm/dialer', label: 'Log a call' },
  { href: '/crm/deals', label: 'Start a deal' },
  { href: '/crm/marketing/segments', label: 'Import a list' },
  { href: '/admin/add-listing', label: 'Add listing' },
];

export default function CrmShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<'loading' | 'member' | 'denied'>('loading');
  const [who, setWho] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [role, setRole] = useState('');
  const mobileNavRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    mobileNavRef.current?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname, state]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/sign-in?next=' + encodeURIComponent(pathname || '/crm'));
        return;
      }
      const { data, error } = await supabase
        .from('crm_team_members').select('role, vertical, email').eq('user_id', user.id).maybeSingle();
      if (error || !data || !isActiveTeamRole(data.role)) { setState('denied'); return; }
      setRole(data.role); setWho(`${data.email || user.email || ''} · ${data.role} · ${data.vertical}`);
      setState('member');
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]); // auth gate once per mount — was re-running getUser+team query on every nav click

  if (state === 'loading') {
    return <div className="min-h-screen bg-white flex items-center justify-center text-[#5B6B8C]">Loading CRM…</div>;
  }
  if (state === 'denied') {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center px-4">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-semibold text-[#060d36]" style={headingStyle}>CRM is team-only</h1>
          <p className="mt-2 text-[15px] text-[#5B6B8C]">Your account is not on the Findle CRM team. Ask Sam to add you.</p>
          <Link href="/" className="mt-4 inline-block rounded-full bg-[#060d36] px-5 py-2.5 text-white text-sm font-semibold">Back to Findle</Link>
        </div>
      </div>
    );
  }

  const isActive = (href: string) => href === '/crm' ? pathname === '/crm' : (pathname || '').startsWith(href);
  const isAgent = role === 'agent';
  const nav = NAV.filter((n) => !(isAgent && OWNER_ONLY.includes(n.label)));
  const offTab = isAgent ? AGENT_OFF.find((label) => {
    const item = NAV.find((n) => n.label === label);
    return item && (pathname || '').startsWith(item.href);
  }) : undefined;

  return (
    <div className="min-h-screen bg-[#f6f8f9] text-[#0b1533] overflow-x-clip">
      <header className="sticky top-3 z-40 px-3"><div className="mx-auto max-w-7xl rounded-[28px] border border-[#e4e7ee] bg-white/[0.86] backdrop-blur shadow-[0_12px_40px_-18px_rgba(11,19,48,0.35)] px-4 py-2.5 flex items-center gap-3">
          <Link href="/crm" className="flex items-center gap-2 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img decoding="async" src="/assets/findle-logo.webp" alt="Findle" className="h-10 w-10 rounded-xl object-cover" />
            <span className="text-[19px] font-semibold tracking-tight text-[#0b1330]">CRM</span>
          </Link>
          {pathname !== '/crm/simple' && (<nav className="hidden lg:flex items-center gap-1 ml-4 min-w-0 flex-1 overflow-x-auto" aria-label="CRM">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} prefetch={false}
                style={isActive(n.href) ? { background: '#0b0f2a', color: '#fff' } : undefined}
                aria-current={isActive(n.href) ? 'page' : undefined}
                className={`flex h-11 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold ${pressCls} ${isActive(n.href) ? 'shadow-[0_10px_24px_-12px_rgba(11,15,42,0.7)]' : 'text-[#1c2442] hover:bg-[#e4f8fb] hover:text-[#0b7f9a]'}`}>
                {n.label}{isAgent && AGENT_OFF.includes(n.label) && <span className="ml-1.5 rounded-full bg-[#fff3ec] border border-[#fdd5bd] px-1.5 py-0.5 text-[10px] font-bold text-[#c2410c]">Off</span>}
              </Link>
            ))}
          </nav>)}
          {pathname !== '/crm/simple' && (<span className="relative ml-auto shrink-0">
            <button onClick={() => setNewOpen((o) => !o)} aria-haspopup="menu" aria-expanded={newOpen}
              className={`h-11 rounded-full bg-[#34cee8] px-4 text-sm font-bold text-[#031020] ${pressCls}`}>+ New</button>
            {newOpen && (<span role="menu" className="absolute right-0 top-full mt-2 block w-56 rounded-3xl border border-[#e4e7ee] bg-white shadow-xl p-2 z-50">
              {NEW_MENU.map((m) => (
                <Link key={m.label} href={m.href} prefetch={false} onClick={() => setNewOpen(false)}
                  className="block rounded-2xl px-4 py-2.5 text-sm font-semibold text-[#0b1330] hover:bg-[#e4f8fb]">{m.label}</Link>
              ))}
            </span>)}
          </span>)}
          {pathname !== '/crm/simple' && <span className="shrink-0"><NotificationsBell /></span>}
          <span className="hidden 2xl:block shrink-0 pointer-events-none max-w-[42vw] text-[11px] uppercase tracking-[0.12em] text-[#5B6B8C] truncate" style={labelStyle}>{who}</span>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 pb-24 lg:pb-10">{offTab ? (
        <div className="rounded-[18px] border border-[#e4e7ee] bg-white p-6 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0b7f9a]">{offTab} · Off</p>
          <h1 className="mt-2 text-[30px] font-light tracking-[-0.03em] text-[#0b1330]">The owner controls this tab</h1>
          <p className="mt-2 text-sm text-[#5e6880]">{offTab} is switched off for agent accounts. Your own leads, chats and tasks are in Today, Leads, Pipeline, Tasks and Team WhatsApp.</p>
          <Link href="/crm" className="mt-4 inline-flex h-11 items-center rounded-full bg-[#0b0f2a] px-5 text-sm font-semibold text-white">Back to Today</Link>
        </div>
      ) : children}</main>
      {/* Mobile Today bottom tab bar — one-handed */}
      {pathname !== '/crm/simple' && (<nav ref={mobileNavRef} className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[rgba(6,13,54,0.1)]" aria-label="CRM mobile">
        <div className="flex overflow-x-auto">
          {MOBILE_NAV.map((n) => (
            <Link key={n.href} href={n.href} prefetch={false} aria-current={isActive(n.href) ? 'page' : undefined}
              style={isActive(n.href) ? { background: '#0b0f2a', color: '#fff' } : undefined}
              className={`flex min-h-14 flex-1 items-center justify-center whitespace-nowrap px-2 text-center text-[12px] font-semibold ${pressCls} ${isActive(n.href) ? '' : 'text-[#5e6880]'}`}>
              {n.label.replace('Team WhatsApp','WhatsApp')}
            </Link>
          ))}
          <button onClick={() => setMoreOpen(true)} aria-haspopup="dialog"
            className={`flex min-h-14 flex-1 items-center justify-center px-2 text-center text-[12px] font-semibold text-[#0b7f9a] ${pressCls}`}>More</button>
        </div>
      </nav>)}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#031020]/50 backdrop-blur-sm" role="dialog" aria-label="All CRM sections" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-3 bottom-3 rounded-[24px] bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0b7f9a]">All sections</p>
              <button onClick={() => setMoreOpen(false)} aria-label="Close menu" className={`flex h-11 w-11 items-center justify-center rounded-full bg-[#f3f4f6] text-lg font-bold text-[#0b1330] ${pressCls}`}>×</button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} prefetch={false} onClick={() => setMoreOpen(false)}
                  aria-current={isActive(n.href) ? 'page' : undefined}
                  className={`flex h-12 items-center rounded-2xl px-4 text-sm font-semibold ${pressCls} ${isActive(n.href) ? 'bg-[#0b0f2a] text-white' : 'bg-[#f3f4f6] text-[#0b1330]'}`}>{n.label}{isAgent && AGENT_OFF.includes(n.label) ? ' · Off' : ''}</Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
