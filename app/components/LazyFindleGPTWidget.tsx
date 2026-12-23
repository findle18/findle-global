'use client';
import dynamic from 'next/dynamic';
import { Component, type ReactNode } from 'react';
// Phase 5: chat loads after main content, not in the initial bundle path.
// Dec 23, 2026: a failed lazy-chunk load (deploy skew / stale cached
// HTML on ISR city pages) threw ChunkLoadError through the root error
// boundary and blanked the whole page ("This page couldn't load" with
// the correct title). The chat widget is optional chrome: if its chunk
// cannot load, render nothing and keep the page alive.
const FindleGPTWidget = dynamic(
  () =>
    import('./FindleGPTWidget').catch(() => ({
      default: function FindleGPTUnavailable() {
        return null;
      },
    })),
  { ssr: false },
);

class WidgetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function LazyFindleGPTWidget() {
  return (
    <WidgetBoundary>
      <FindleGPTWidget />
    </WidgetBoundary>
  );
}
