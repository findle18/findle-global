'use client';
// Removed Dec 15, 2026 (Sam: "If it's not fixable notify me n remove").
// This legacy simulator duplicated the live Team WhatsApp intake bot and
// misled users about where chats happen. UI-only removal: route kept so
// old links land on an honest pointer; no data/tables deleted. The live
// bot + supervised inbox are in Team WhatsApp.
import React from 'react';
import Link from 'next/link';
import { cardCls, headingStyle, labelCls, labelStyle } from '../useCrmData';

export default function WhatsAppInstantPage() {
  return (
    <div className="space-y-4">
      <div>
        <p className={labelCls} style={labelStyle}>Removed</p>
        <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]" style={headingStyle}>WhatsApp Instant was removed</h1>
      </div>
      <section className={cardCls}>
        <p className="text-sm text-[#344054]">
          This was a legacy simulator. The live intake bot and supervised team inbox run in
          Team WhatsApp — that is the one place for WhatsApp chats. Nothing was deleted;
          this screen was removed so nobody works in the wrong inbox.
        </p>
        <Link href="/crm/whatsapp-team" className="mt-4 inline-block rounded-full bg-[#060d36] text-white px-5 py-2.5 text-sm font-semibold">
          Open Team WhatsApp
        </Link>
      </section>
    </div>
  );
}
