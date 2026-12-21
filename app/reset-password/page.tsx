// Password reset, step 2 (Sam, Nov 27, 2026): the reset email lands on
// /auth/callback?next=/reset-password, which exchanges the code for a
// session and sends the user here. With a session they choose a new
// password; without one the link is dead (expired or already used) and
// they request a new one from /forgot-password.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';

// Show/hide password eye (Dec 1, 2026). Inline SVG, currentColor.
function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-6.5 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="m1 1 22 22" />
    </svg>
  );
}

function PasswordField({
  id,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-white border border-[#D0D5DD] text-[#0B1533] placeholder:text-[#98A2B3] rounded-xl px-4 pr-12 py-3 text-[15px] outline-none focus:border-[#0A8EA3]"
        autoComplete="new-password"
      />
      <button
        type="button"
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        onClick={() => setShow((v) => !v)}
        className="absolute right-4 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#0B1533] focus:outline-none focus:text-[#0A8EA3]"
      >
        {show ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}

export default function ResetPasswordPage() {
  const [checked, setChecked] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setHasSession(Boolean(session?.user));
      setChecked(true);
    });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password needs to be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setDone(true);
  }

  return (
    <div className="min-h-screen bg-[#F6F8F9] text-[#0B1533] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] tracking-widest uppercase text-[#0A8EA3] font-semibold">
            Findle
          </p>
          <h1 className="text-2xl font-bold mt-1">Choose a new password</h1>
        </div>
        {!checked ? (
          <p className="text-[14px] text-[#667085]">Checking your reset link…</p>
        ) : done ? (
          <div className="space-y-4">
            <p role="status" className="text-[14px] leading-relaxed">
              Your password is updated. Sign in with it now.
            </p>
            <p className="text-[13px] text-[#667085] text-center">
              <Link href="/sign-in" className="font-bold text-[#0A8EA3] hover:underline">
                Sign in →
              </Link>
              {' · '}
              <Link href="/agents/login" className="font-bold text-[#0A8EA3] hover:underline">
                Agent sign in →
              </Link>
            </p>
          </div>
        ) : !hasSession ? (
          <div className="space-y-4">
            <p role="alert" className="text-[14px] leading-relaxed">
              This reset link is invalid or has already been used. Request a
              new one and use the latest email.
            </p>
            <p className="text-[13px] text-[#667085] text-center">
              <Link href="/forgot-password" className="font-bold text-[#0A8EA3] hover:underline">
                Request a new reset link →
              </Link>
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <PasswordField
              id="reset-new-password"
              placeholder="New password (at least 6 characters)"
              value={password}
              onChange={setPassword}
            />
            <PasswordField
              id="reset-confirm-password"
              placeholder="Repeat new password"
              value={confirm}
              onChange={setConfirm}
            />
            {error && <p className="text-[13px] text-[#B42318]">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-full bg-[#42E5F7] text-[#0B1533] font-bold text-[15px] hover:brightness-110 cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save new password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
