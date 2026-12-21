"use client";

import { useState } from 'react';

// Single reusable share control for every content page on Findle
// (project pages, blog posts, agent profiles use the same behaviour
// via this component's pattern). Native share sheet when the device
// supports it; clipboard fallback with confirmation otherwise. The
// URL defaults to window.location.href at runtime so the shared link
// is always correct on any deployment (preview or production).
// Never fails silently: a failed copy shows an error state.

interface ShareButtonProps {
  title: string;
  text?: string;
  url?: string;
  label?: string;
  compact?: boolean;
}

export default function ShareButton({
  title,
  text,
  url,
  label = '↗ Share',
  compact = false,
}: ShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function share() {
    setFailed(false);
    const shareUrl =
      url || (typeof window !== 'undefined' ? window.location.href : '');
    try {
      if (typeof navigator !== 'undefined' && 'share' in navigator) {
        await navigator.share({ title, text, url: shareUrl });
        return;
      }
      throw new Error('share-unavailable');
    } catch (err: any) {
      // The user closing the share sheet is not an error.
      if (err?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        setFailed(true);
        setTimeout(() => setFailed(false), 3000);
      }
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      data-share-button
      className={
        compact
          ? 'px-3 py-1.5 rounded-full bg-[#0E144E] border border-[#42E5F7] text-[12px] font-bold text-[#42E5F7] hover:bg-[#42E5F7]/10 cursor-pointer'
          : 'px-5 py-2.5 rounded-full bg-[#0E144E] border border-[#42E5F7] text-[13px] font-bold text-[#42E5F7] hover:bg-[#42E5F7]/10 cursor-pointer'
      }
    >
      {copied ? '✓ Link copied' : failed ? "Couldn't copy link" : label}
    </button>
  );
}
