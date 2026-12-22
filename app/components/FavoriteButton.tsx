'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { announceGuestSave } from '../../lib/signup-funnel';
import { trackEvent } from '../../lib/analytics';
import { pageTypeForPath } from '../../lib/signup-phase2';
import {
  readSavedIds,
  readFavoriteIds,
  addSavedAcrossStores,
  removeSavedAcrossStores,
  canonicalSavedKey,
} from '../../lib/saved-homes';

// Phase C (§14): one shared saved-home representation. A favourite is
// written to BOTH local stores (findle_favorites ids + mymove_saved
// records) and read from both, so saving on the directory, a project
// page or Ask Findle shows the same saved state everywhere, and My
// Move shows the same named project. Identity is canonical — a
// c21-<uuid> save and a bare-UUID save of the same project are one home.

export default function FavoriteButton({
  listingId,
  title,
  className = '',
}: {
  listingId: string;
  title?: string;
  className?: string;
}) {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setSaved(readSavedIds(localStorage).has(canonicalSavedKey(listingId)));
  }, [listingId]);

  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !saved;
    setSaved(next);

    // Always persist locally for guests — both stores, in sync.
    try {
      if (next) {
        addSavedAcrossStores(localStorage, {
          id: `local-${listingId}`,
          listing_id: listingId,
          listing_title: title ?? null,
          source: 'directory',
          created_at: new Date().toISOString(),
        });
      } else {
        removeSavedAcrossStores(localStorage, listingId);
      }
    } catch {}

    // Also sync to account when signed in
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (next) trackEvent('save_project', { page_type: pageTypeForPath(window.location.pathname), method: session ? 'account' : 'guest' });
      if (next && !session) announceGuestSave('favorite-button');
      if (session?.access_token) {
        await fetch('/api/save-home', {
          method: next ? 'POST' : 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ listingId, title }),
        });
      }
    } catch {}
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={saved ? 'Remove from favorites' : 'Save to favorites'}
      aria-pressed={saved}
      className={`flex items-center justify-center w-11 h-11 rounded-full backdrop-blur-md transition-all shadow-sm ${className} ${
        saved
          ? 'bg-[#151C67] text-white'
          : 'bg-[#0E144E]/90 text-[#D9D9D9] hover:text-[#42E5F7] hover:bg-[#0E144E]'
      }`}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill={saved ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
      </svg>
    </button>
  );
}

export function getFavoriteIds(): string[] {
  if (typeof window === 'undefined') return [];
  return readFavoriteIds(localStorage);
}
