// Move 1 signup funnel (Dec 10, 2026, preview): Create free account
// alongside Sign in, guest save/alert prompts, funnel events.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { signupHref } from '../lib/signup-funnel';

const read = (p: string) => readFileSync(p, 'utf8');

describe('signup href', () => {
  it('uses mode=signup, keeps same-site next, labels source', () => {
    expect(signupHref('/directory?city=brampton', 'header')).toBe(
      '/sign-in?mode=signup&next=%2Fdirectory%3Fcity%3Dbrampton&src=header',
    );
  });
  it('rejects off-site next', () => {
    expect(signupHref('//evil.example', 'header')).toContain('next=%2Fmy-move');
    expect(signupHref('https://evil.example', 'header')).toContain('next=%2Fmy-move');
  });
});

describe('create-account CTA surfaces', () => {
  it('shared header slot renders Sign in / Join for guests', () => {
    // Signup Phase 2 (Sam, Dec 22, 2026): header is "Sign in / Join",
    // opening Create account for new-device visitors — replaces the
    // Dec 10 Create-free-account-beside-Sign-in pair.
    const s = read('app/components/AuthHeaderSlot.tsx');
    expect(s).toContain('Sign in / Join');
    expect(s).toContain('href="/sign-in?src=header"');
  });
  it('SiteNavbar menu offers both; SharedNav surfaces route via Sign in', () => {
    expect(read('app/components/SiteNavbar.tsx')).toContain("source=\"header-menu\"");
    // Dec 21, 2026: FuturisticHeader delegates to the compact SharedNav
    // (Four Doors + Saved Homes + Sign in + Call Sales), which carries
    // no direct Create-free-account CTA — signup is one tap further,
    // via the Sign in page's Create account mode. Pin that entry point
    // so the funnel path cannot silently break.
    expect(read('app/components/FuturisticHeader.tsx')).toContain('<SharedNav active={active} />');
    const nav = read('app/components/SharedNav.tsx');
    expect(nav).toContain('<Link className="sn-door" href="/sign-in"');
    expect(nav).toContain('>Sign in</Link>');
    const signIn = read('app/sign-in/page.tsx');
    expect(signIn).toContain("searchParams.get('mode') === 'signup'");
    expect(signIn).toContain('Create account');
  });
  it('CTA label is exactly Create free account', () => {
    expect(read('app/components/CreateFreeAccountLink.tsx')).toContain(
      'Create free account',
    );
  });
});

describe('guest prompts', () => {
  it('save actions announce guest saves without blocking local save', () => {
    expect(read('app/components/FavoriteButton.tsx')).toContain('announceGuestSave');
    expect(read('app/projects/[slug]/DecisionCard.tsx')).toContain('announceGuestSave');
    expect(read('app/shortlist/ShortlistClient.tsx')).toContain('announceGuestSave');
  });
  it('prompt mounts on directory/project/shortlist/finance/chrome', () => {
    for (const p of [
      'app/directory/layout.tsx',
      'app/projects/layout.tsx',
      'app/shortlist/layout.tsx',
      'app/finance/layout.tsx',
      'app/components/SiteChrome.tsx',
    ]) {
      expect(read(p), p).toContain('GuestSavePrompt');
    }
    // The Visual Doors homepage (SharedNav + SimpleHome) has no
    // guest-save surface, so it mounts no prompt. If a save action
    // lands there, this fails and the prompt must mount with it.
    for (const p of ['app/cinematic/SimpleHome.tsx', 'app/cinematic/VisualDoorsHero.tsx']) {
      expect(read(p), p).not.toContain('announceGuestSave');
      expect(read(p), p).not.toContain('FavoriteButton');
    }
  });
  it('alerts guest gets a prompt, not a silent redirect, at the gate', () => {
    const s = read('app/alerts/AlertsClient.tsx');
    expect(s).toContain('alert_prompt_shown');
    expect(s).toContain('source="alert-prompt"');
  });
  it('project decision card links to alerts', () => {
    expect(read('app/projects/[slug]/DecisionCard.tsx')).toContain('href="/alerts"');
  });
});

describe('funnel events', () => {
  it('all event names are declared in analytics', () => {
    const s = read('lib/analytics.ts');
    for (const e of [
      'signup_cta_view',
      'signup_cta_click',
      'signup_start',
      'signup_complete',
      'save_prompt_shown',
      'save_prompt_clicked',
      'alert_prompt_shown',
      'alert_prompt_clicked',
    ]) {
      expect(s, e).toContain(`'${e}'`);
    }
  });
  it('sign-in fires sign_up_start/sign_up (Phase 2 GA names)', () => {
    // Signup Phase 2 (Sam, Dec 22, 2026) renamed funnel events to
    // sign_up_start / sign_up / login, consent-gated, no PII.
    const s = read('app/sign-in/page.tsx');
    expect(s).toContain("trackEvent('sign_up_start'");
    expect(s).toContain("trackEvent('sign_up'");
    expect(s).toContain("trackEvent(isSignup ? 'sign_up' : 'login'");
  });
  it('no commission/co-op copy in new funnel files', () => {
    for (const p of [
      'lib/signup-funnel.ts',
      'app/components/CreateFreeAccountLink.tsx',
      'app/components/GuestSavePrompt.tsx',
    ]) {
      expect(read(p).toLowerCase(), p).not.toMatch(/commission|co-op|coop/);
    }
  });
});
