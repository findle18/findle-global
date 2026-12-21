'use client';
// Channel status board (Phase 4): honest gate states, shown in Inbox
// and Settings. Nothing here can send.
import React from 'react';
import { cardCls, headingStyle, labelCls, labelStyle } from './useCrmData';
import { channelStatus } from '../../lib/crm-phase4';
import { Chip, SectionTitle, ViewMore, useViewMore } from './ui';

export default function ChannelStatus() {
  const channels = channelStatus();
  const view = useViewMore(channels.length);
  return (
    <section className={cardCls} aria-label="Channel status">
      <p className={labelCls} style={labelStyle}>Phase 4 · Channel status</p>
      <SectionTitle index={0} className="mt-1">What can and cannot send</SectionTitle>
      <ul className="mt-3 space-y-3">
        {channels.slice(0, view.shown).map((c, i) => (
          <li key={c.channel} className="flex flex-col gap-0.5 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#060d36]">{c.channel}</span>
              <Chip label={c.state} index={i} />
            </span>
            <span className="text-[#5B6B8C]">{c.detail}</span>
          </li>
        ))}
      </ul>
      <ViewMore state={view} total={channels.length} noun="channels" />
    </section>
  );
}
