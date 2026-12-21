// Findle Experts — Agent side, Phase 2 (2026-11-25, design §6).
// Agent app tab bar: Today · Pipeline · Deals · Inbox · More.
// Inbox is the existing agent↔client chat (/agents/messages) —
// linked, not rebuilt. More holds Tasks, Launches, Billing, Studio.
//
// Server layout since Dec 21, 2026: the tab bar moved to
// WorkspaceChrome (client) so this layout can export the private
// noindex override — the root layout now defaults every page to
// index,follow and /agents carries the hub canonical, neither of
// which may leak onto the workspace.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import WorkspaceChrome from './WorkspaceChrome';

export const metadata: Metadata = {
  title: 'Agent Workspace | Findle',
  robots: { index: false, follow: false },
  alternates: { canonical: 'https://www.findle.global/agents/workspace' },
};

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceChrome>{children}</WorkspaceChrome>;
}
