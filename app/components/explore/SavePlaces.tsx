'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';

export interface SavedPlace {
  id: string;
  label: string;
  lat: number;
  lng: number;
  place_id?: string | null;
  created_at: string;
}

/**
 * SavePlaces — save map places to the signed-in user's account.
 *
 * Auth pattern copied from FavoriteButton + /api/save-home: the client
 * reads supabase.auth.getSession() and sends the access token as a
 * Bearer header to /api/saved-places. Signed-in users only: when there
 * is no session this panel shows a sign-in prompt and saves NOTHING —
 * not locally, not as a guest — so a saved place is never mistaken for
 * an account save.
 */
export default function SavePlaces({
  defaultLabel,
  lat,
  lng,
  placeId,
}: {
  defaultLabel: string;
  lat: number;
  lng: number;
  placeId?: string | null;
}) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [label, setLabel] = useState(defaultLabel);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLabel(defaultLabel);
  }, [defaultLabel]);

  const authHeaders = async (): Promise<Record<string, string> | null> => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return null;
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    };
  };

  const loadSaved = async () => {
    const headers = await authHeaders();
    if (!headers) {
      setSignedIn(false);
      return;
    }
    try {
      const res = await fetch('/api/saved-places', { headers });
      const data = await res.json();
      if (res.status === 401) {
        setSignedIn(false);
        return;
      }
      if (!res.ok) throw new Error(data?.error || 'Could not load saved places.');
      setSaved((data.saved ?? []) as SavedPlace[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load saved places.');
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        setSignedIn(true);
        setEmail(data.session.user.email ?? null);
        loadSaved();
      } else {
        setSignedIn(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setSignedIn(true);
        setEmail(session.user.email ?? null);
        loadSaved();
      } else {
        setSignedIn(false);
        setEmail(null);
        setSaved([]);
      }
    });
    return () => listener.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setError(null);
    setNotice(null);
    const headers = await authHeaders();
    if (!headers) {
      setSignedIn(false);
      return;
    }
    const text = label.trim();
    if (!text) {
      setError('Give this place a label first.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/saved-places', {
        method: 'POST',
        headers,
        body: JSON.stringify({ label: text, lat, lng, place_id: placeId ?? null }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setSignedIn(false);
        return;
      }
      if (!res.ok) throw new Error(data?.error || 'Could not save this place.');
      setNotice(`Saved “${text}” to your account.`);
      await loadSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this place.');
    } finally {
      setLoading(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    const headers = await authHeaders();
    if (!headers) {
      setSignedIn(false);
      return;
    }
    try {
      const res = await fetch('/api/saved-places', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not remove this place.');
      setSaved((prev) => prev.filter((s) => s.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove this place.');
    }
  };

  return (
    <div className="border-t border-[#263C6D] px-5 sm:px-7 py-5">
      <h4 className="type-h3 text-[16px] text-[#FFFFFF] mb-1">Save my places </h4>
      <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
        Keep this spot in your Findle account so it follows you across devices.
      </p>

      {signedIn === null && (
        <p className="type-spec text-[13px] text-[#9A9CA8]">Checking sign-in status…</p>
      )}

      {signedIn === false && (
        <div className="bg-[#141B52] border border-[#466BA4] rounded-2xl px-4 py-4">
          <p className="type-spec text-[14px] text-[#FFFFFF]">
            Sign in to save places to your account. Places are only saved for signed-in
            users — nothing is stored locally as if it were an account save.
          </p>
          <Link
            href="/sign-in"
            className="inline-block mt-3 rounded-full bg-[#151C67] px-5 py-2.5 text-[13px] font-bold text-white hover:bg-[#151C67]"
          >
            Sign in →
          </Link>
        </div>
      )}

      {signedIn === true && (
        <>
          <p className="type-spec text-[12px] text-[#9A9CA8] mb-3">
            Signed in{email ? ` as ${email}` : ''} · saving to your account.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
              placeholder="Label this place, e.g. “Kids’ school”"
              aria-label="Place label"
              className="flex-1 rounded-full border border-[#263C6D] bg-[#0E144E] px-4 py-2.5 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] focus:ring-2 focus:ring-[#42E5F7]/40 placeholder:text-[#9A9CA8]"
            />
            <button
              type="button"
              onClick={save}
              disabled={loading || !label.trim()}
              className="rounded-full bg-[#151C67] hover:bg-[#151C67] disabled:opacity-50 px-5 py-2.5 text-[13px] font-bold text-white"
            >
              {loading ? 'Saving…' : 'Save this place'}
            </button>
          </div>
          <p className="type-spec text-[12px] text-[#9A9CA8] mt-2">
            {defaultLabel} · {lat.toFixed(5)}, {lng.toFixed(5)}
          </p>
          {notice && (
            <p role="status" className="type-spec text-[13px] text-[#FFFFFF] bg-[#12385D] border border-[#12385D] rounded-2xl px-4 py-3 mt-3">
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="type-spec text-[13px] text-[#F19494] bg-[#33121C] border border-[#6E2434] rounded-2xl px-4 py-3 mt-3">
              {error}
            </p>
          )}
          {saved.length > 0 && (
            <ul className="mt-4 space-y-2">
              {saved.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center gap-2 bg-[#0E144E] border border-[#263C6D] rounded-2xl px-4 py-2.5"
                >
                  <span className="flex-1 min-w-0 type-spec text-[13px] text-[#FFFFFF]">
                    <strong className="truncate block">{s.label}</strong>
                    <span className="text-[#9A9CA8] text-[12px]">
                      {s.lat.toFixed(5)}, {s.lng.toFixed(5)} · saved{' '}
                      {new Date(s.created_at).toLocaleDateString('en-CA')}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    className="shrink-0 text-[12px] font-bold text-[#9A9CA8] hover:text-[#FFFFFF]"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {saved.length === 0 && !notice && (
            <p className="type-spec text-[13px] text-[#9A9CA8] mt-3">No saved places yet.</p>
          )}
        </>
      )}
    </div>
  );
}
