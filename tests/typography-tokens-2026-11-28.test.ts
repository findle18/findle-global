// Typography redesign foundation (Worker A, 2026-11-28) — design tokens
// + font loading. Static source checks only: no live data, no Auth,
// no network. Guards the contract the homepage + pillar-page workers
// build on: one tokens file, the brief's exact type scale, Bricolage
// Grotesque + Geist (Google Fonts CSS link since Dec 21, 2026 —
// next/font/google broke the Turbopack build), Fraunces gone, Playfair
// nowhere, logo artwork untouched.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const tokens = read('app/design-tokens.css');
const globals = read('app/globals.css');
const layout = read('app/layout.tsx');
const client = read('app/my-findle/MyFindleClient.tsx');

describe('design tokens file', () => {
  it('exists and is imported by the global stylesheet', () => {
    expect(globals).toContain('@import "./design-tokens.css"');
  });

  it('carries the brief type scale — desktop values', () => {
    expect(tokens).toContain('--size-ask-findl: 64px');
    expect(tokens).toContain('--size-page-title: 38px');
    expect(tokens).toContain('--size-project-name: 22px');
    expect(tokens).toContain('--size-search-input: 20px');
    expect(tokens).toContain('--size-featured-price: 32px');
    expect(tokens).toContain('--size-body: 16px');
    expect(tokens).toContain('--size-label: 14px');
  });

  it('carries the mobile type scale', () => {
    expect(tokens).toContain('@media (max-width: 767px)');
    expect(tokens).toContain('--size-ask-findl: 42px');
    expect(tokens).toContain('--size-page-title: 30px');
    expect(tokens).toContain('--size-project-name: 20px');
    expect(tokens).toContain('--size-search-input: 17px');
    expect(tokens).toContain('--size-featured-price: 28px');
  });

  it('uses the verified brand colours — navy #060D36, cyan #42E5F7', () => {
    expect(tokens).toContain('--findle-navy: #060D36');
    expect(tokens).toContain('--findle-cyan: #42E5F7');
    expect(tokens).toContain('--findle-cyan-dark: #0E7490');
  });

  it('defines the shared type classes and the logo motif', () => {
    for (const cls of [
      '.type-ask-findl',
      '.type-page-title',
      '.type-project-name',
      '.type-search-input',
      '.type-featured-price',
      '.type-label',
      '.type-sample-label',
      '.findle-btn-primary',
      '.findle-btn-secondary',
      '.findle-motif-line',
      '.findle-pillar-underline',
      '.findle-motif-node',
      '.findle-amount',
    ]) {
      expect(tokens).toContain(cls);
    }
  });

  it('wires Bricolage to display and Geist to body, with tabular numerals on prices', () => {
    expect(tokens).toContain('--font-display: var(--font-bricolage)');
    expect(tokens).toContain('--font-body: var(--font-geist)');
    expect(tokens).toContain('font-variant-numeric: tabular-nums');
  });
});

describe('font loading (app/layout.tsx)', () => {
  it('loads Bricolage Grotesque Semibold + Geist via Google Fonts CSS link', () => {
    // Dec 21, 2026: next/font/google broke the Turbopack build (webpack
    // OOM'd on Vercel), so fonts load via one CSS <link> in <head> and
    // the --font-* variables are defined in globals.css :root instead.
    expect(layout).toContain('<link rel="preconnect" href="https://fonts.googleapis.com" />');
    expect(layout).toContain('https://fonts.gstatic.com');
    expect(layout).toContain('family=Bricolage+Grotesque:wght@600;700');
    expect(layout).toContain('family=Geist:wght@400;500;600;700');
    expect(layout).toContain('&display=swap" rel="stylesheet"');
    expect(layout).not.toContain("from \"next/font/google\"");
    expect(layout).not.toContain('Bricolage_Grotesque');
    expect(globals).toContain('--font-bricolage:"Bricolage Grotesque"');
    expect(globals).toContain('--font-geist:"Geist"');
  });

  it('has removed Fraunces from the headline path (comments may name it)', () => {
    expect(layout).not.toContain('Fraunces({');
    expect(layout).not.toContain('--font-fraunces');
    expect(client).not.toContain('var(--font-fraunces)');
    // Homepage worker (2026-11-28, brief §1–§2): the H1 no longer
    // carries an inline var(--font-bricolage) — it uses the shared
    // .type-ask-findl token class, which is where Bricolage is wired
    // (tokens file, asserted above). The class reference is the guard.
    expect(client).toContain('type-ask-findl');
  });

  it('has no Playfair font loaded or referenced (comments may name the ban)', () => {
    for (const src of [tokens, globals, layout]) {
      expect(src).not.toContain('Playfair_Display');
      expect(src).not.toContain('font-playfair');
      expect(src).not.toContain('--font-playfair');
    }
  });
});

describe('global shell uses the tokens', () => {
  it('body copy is Geist at the token body size', () => {
    expect(globals).toContain('font-family: var(--font-geist)');
    expect(globals).toContain('font-size: var(--size-body)');
  });

  it('shared display classes use Bricolage in deep navy', () => {
    expect(globals).toContain('font-family: var(--font-display)');
    expect(globals).toContain('color: var(--findle-navy-text)');
  });

  it('the official wordmark stays artwork — logo image files still referenced', () => {
    const navbar = read('app/components/SiteNavbar.tsx');
    const footer = read('app/components/Footer.tsx');
    expect(navbar).toContain('/images/findle-logo-light.jpg');
    expect(footer).toContain('/images/findle-logo-light.jpg');
  });
});
