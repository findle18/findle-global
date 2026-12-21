// MFA helpers (TOTP) for the admin login flow (Nov 26, 2026).
//
// Supabase Auth MFA: after password sign-in the session is at AAL1. When
// the account has a verified TOTP factor, `getAuthenticatorAssuranceLevel`
// reports nextLevel 'aal2' and the login page must challenge + verify the
// 6-digit code before routing into /admin. Enrolling MFA does NOT lock Sam
// out — this module is the step the old login page was missing.
//
// Recovery codes are experimental in supabase-js and need the client flag
// (set in lib/supabase.ts) plus server support; generateRecoveryCodes()
// throws a clear error when the server has them off, and callers must
// surface that honestly instead of pretending codes exist.

import { supabase } from './supabase';

export interface AssuranceLevel {
  currentLevel: string | null;
  nextLevel: string | null;
}

export async function getAssuranceLevel(): Promise<AssuranceLevel> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  return {
    currentLevel: data?.currentLevel ?? null,
    nextLevel: data?.nextLevel ?? null,
  };
}

/** True when the signed-in user has a verified factor and is still at AAL1. */
export async function mfaChallengeRequired(): Promise<boolean> {
  const aal = await getAssuranceLevel();
  return aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2';
}

/**
 * Verify the 6-digit TOTP code against the user's first verified factor.
 * Single step (challenge + verify). On success the session is promoted
 * to AAL2. Throws on a wrong/expired code or when no verified factor exists.
 */
export async function verifyTotpCode(code: string): Promise<void> {
  const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
  if (listErr) throw listErr;
  const factor = factors?.totp?.find((f) => f.status === 'verified');
  if (!factor) throw new Error('No verified authenticator found on this account.');
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: code.trim(),
  });
  if (error) throw error;
}

export interface TotpEnrollment {
  factorId: string;
  /** QR code as an <img>-usable src (Supabase returns a data URI). */
  qrCode: string;
  secret: string;
  /** otpauth:// URI — "open in authenticator app" link. */
  uri: string;
}

/** Start TOTP enrolment. Returns the QR/secret for the authenticator app. */
export async function enrollTotp(friendlyName = 'Findle Admin'): Promise<TotpEnrollment> {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName,
  });
  if (error || !data) throw error ?? new Error('Could not start authenticator setup.');
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

/** Complete enrolment by verifying the first code from the authenticator app. */
export async function verifyEnrollment(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code: code.trim(),
  });
  if (error) throw error;
}

/** List all factors (verified + unverified) for the signed-in user. */
export async function listTotpFactors() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data?.totp ?? [];
}

/** Remove a factor (used to redo setup). The session must already be AAL2. */
export async function unenrollFactor(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

/**
 * Generate the one-time recovery codes shown once at enrolment. Throws
 * when the server has recovery codes disabled — callers must say so.
 */
export async function generateRecoveryCodes(): Promise<string[]> {
  const { data, error } = await supabase.auth.mfa.recoveryCodes.generate();
  if (error || !data?.codes) {
    throw error ?? new Error('Could not generate recovery codes.');
  }
  return data.codes;
}
