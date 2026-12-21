// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// "Your agent" card for the client's /my home: when the signed-in
// client's lead or deal is linked to an agent, the client app is
// branded to that relationship ("Your agent: X", Findle Experts as
// the platform underneath). Read-only display — no client data is
// written here, and the card renders nothing when no agent is linked.
//
// WIRING NOTE: this component is ready to render inside
// app/my/MyHomeClient.tsx (one import + <YourAgentCard /> above the
// card stack). That file belongs to the client-app item and is not
// touched in this item — the coordinator wires it in.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import type { ClientAgentLink } from '../../lib/agent-client-link';

export default function YourAgentCard() {
  const [link, setLink] = useState<ClientAgentLink | null>(null);

  useEffect(() => {
    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) return;
      try {
        const res = await fetch('/api/my/agent', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (res.ok) setLink((await res.json()) as ClientAgentLink);
      } catch {
        // Card stays hidden; the rest of /my still renders.
      }
    }
    load().catch(() => undefined);
  }, []);

  if (!link?.agent) return null;
  const a = link.agent;
  return (
    <section className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
      <h2 className="text-[18px] font-bold">Your agent</h2>
      <div className="mt-3 flex items-center gap-3">
        {a.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img decoding="async" src={a.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
        ) : null}
        <div>
          <p className="text-[16px] font-semibold text-white">{a.displayName}</p>
          {a.tagline ? <p className="text-[13px] text-white/70">{a.tagline}</p> : null}
          {a.brokerage ? <p className="text-[13px] text-white/60">{a.brokerage}</p> : null}
        </div>
      </div>
      <p className="mt-3 text-[14px] text-white/85">
        {a.displayName} is your agent on Findle Experts — your deal file, messages and saved projects
        live here with them.
      </p>
      <div className="mt-3 flex flex-wrap gap-4 text-[14px] font-semibold">
        <Link href={`/agents/${a.handle}`} className="text-[#42E5F7] underline">
          View profile →
        </Link>
        <Link href="/messages" className="text-[#42E5F7] underline">
          Message your agent →
        </Link>
        {a.phone ? <a href={`tel:${a.phone.replace(/[^0-9+]/g, '')}`} className="text-[#42E5F7] underline">{a.phone}</a> : null}
      </div>
    </section>
  );
}
