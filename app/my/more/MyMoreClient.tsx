// Findle Experts — Client app, Phase 1 (2026-11-25, design §6).
// /my/more — the More tab: Finance Plan, Providers, Settings links
// (alerts, messages, agents) + sign out.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';

const LINKS = [
  { href: '/my/finance', label: 'My Finance Plan', detail: 'Your plan, assumptions beside the results.' },
  { href: '/my/providers', label: 'Providers', detail: 'Mortgage, legal, moving and home services.' },
  { href: '/alerts', label: 'My alerts', detail: 'Saved searches and price-drop watches.' },
  { href: '/messages', label: 'Messages', detail: 'Your conversations with agents.' },
  { href: '/agents', label: 'Agents', detail: 'Follow the agents posting on Findle.' },
  { href: '/directory', label: 'Browse all projects', detail: 'The full pre-con directory.' },
  { href: '/finance', label: 'Findle Finance', detail: 'Calculators and Test My Purchase.' },
];

export default function MyMoreClient() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data?.user) window.location.replace('/sign-in?next=/my/more');
      else { setUserEmail(data.user.email || null); setChecking(false); }
    });
  }, [router]);

  async function signOut() {
    await supabase.auth.signOut();
    router.push('/sign-in');
  }

  if (checking) return <main className="mx-auto max-w-xl px-4 py-8 text-white"><p className="text-white/70">Loading…</p></main>;
  return (
    <main className="mx-auto max-w-xl px-4 py-8 text-white">
      <h1 className="text-[26px] font-bold">More</h1>
      {userEmail ? <p className="mt-1 text-[14px] text-white/70">Signed in as {userEmail}</p> : null}
      <ul className="mt-6 space-y-3">
        {LINKS.map((link) => (
          <li key={link.href} className="rounded-2xl border border-[#263C6D] bg-[#0E144E]">
            <Link href={link.href} className="block px-5 py-4">
              <span className="block text-[16px] font-bold text-[#42E5F7]">{link.label}</span>
              <span className="block text-[13px] text-white/60">{link.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={signOut}
        className="mt-6 w-full rounded-full border border-[#263C6D] px-5 py-3 text-[15px] font-bold text-white"
      >
        Sign out
      </button>
    </main>
  );
}
