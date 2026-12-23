import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

// PWA installable app test build (Sam Dec 23, 2026).
describe('PWA manifest', () => {
  const manifest = JSON.parse(read('public/manifest.json'));

  it('is installable: name, standalone, start_url, scope, theme', () => {
    expect(manifest.name).toBe('Findle');
    expect(manifest.short_name).toBe('Findle');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/?source=pwa');
    expect(manifest.scope).toBe('/');
    expect(manifest.theme_color).toBe('#0A1F44');
    expect(manifest.background_color).toBe('#FFFFFF');
  });

  it('has 192/512/maskable icons that exist on disk', () => {
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      expect(existsSync(join(process.cwd(), 'public', icon.src))).toBe(true);
    }
    expect(existsSync(join(process.cwd(), 'public/icons/apple-touch-icon.png'))).toBe(true);
  });

  it('shortcuts cover the four doors + CRM', () => {
    const urls = manifest.shortcuts.map((s: { url: string }) => s.url);
    for (const door of ['/directory', '/mls', '/rentals', '/finance', '/crm']) {
      expect(urls.some((u: string) => u.startsWith(door))).toBe(true);
    }
  });

  it('static manifests and app/manifest.ts stay in sync', () => {
    expect(JSON.parse(read('public/site.webmanifest'))).toEqual(manifest);
    const ts = read('app/manifest.ts');
    expect(ts).toContain("start_url: '/?source=pwa'");
    expect(ts).toContain("display: 'standalone'");
    for (const door of ['/directory', '/mls', '/rentals', '/finance', '/crm']) {
      expect(ts).toContain(door);
    }
  });
});

describe('PWA service worker kill switch (Dec 23, 2026)', () => {
  const sw = read('public/sw.js');

  it('has no fetch handler — navigations can never be broken by the SW', () => {
    expect(sw).not.toContain("addEventListener('fetch'");
    expect(sw).not.toContain('respondWith');
  });

  it('clears every cache and unregisters itself on activation', () => {
    expect(sw).toContain('caches.delete');
    expect(sw).toContain('self.registration.unregister()');
    expect(sw).toContain('self.skipWaiting()');
  });

  it('never reloads clients (no reload loop with re-registration)', () => {
    expect(sw).not.toContain('navigate(');
    expect(sw).not.toContain('location.reload');
  });
});

describe('PWA install UI + shell', () => {
  const install = read('app/components/PwaInstall.tsx');
  const layout = read('app/layout.tsx');
  const globals = read('app/globals.css');

  it('registers no SW, unregisters leftovers, Android prompt + iOS instructions, dismissible', () => {
    expect(install).not.toContain('serviceWorker.register');
    expect(install).toContain('getRegistrations');
    expect(install).toContain('r.unregister()');
    expect(layout).toContain('getRegistrations');
    // Self-heal must NEVER reload: reloading before the async
    // unregister finishes sends the reload through the broken
    // worker ("couldn't load" first load, manual reload OK).
    expect(layout).not.toContain('location.reload');
    expect(layout).not.toContain('findle-sw-healed');
    expect(install).toContain('beforeinstallprompt');
    expect(install).toContain('Add to Home Screen');
    expect(install).toContain('DISMISS_DAYS');
    expect(install).toContain('display-mode: standalone');
  });

  it('sitewide hard-nav: every same-origin tap hard-navigates, doors are plain anchors', () => {
    // Dec 23, 2026: directory passed first tap, /mls /rentals
    // /finance failed ("couldn't load", reload OK) in browsers with
    // a leftover v1/v2 worker. Doors must hard-navigate (plain <a>,
    // no next/link RSC/prefetch through the stale worker), and the
    // layout guard intercepts other same-origin taps while a worker
    // controls the page, waiting for unregister+cache clear first.
    const nav = read('app/components/SharedNav.tsx');
    expect(nav).not.toContain("from 'next/link'");
    expect(nav).not.toContain('<Link');
    for (const href of ['/directory', '/mls', '/rentals', '/finance']) {
      expect(nav).toContain(`href: '${href}'`);
    }
    expect(layout).toContain('sw.controller');
    expect(layout).toContain('location.assign');
    expect(layout).toContain('__findleHardNav');
    expect(layout).toContain('__findleRscGuard');
    expect(layout).toContain("hasAttribute('download')");
    expect(layout).toContain('metaKey');
    expect(layout).not.toContain('location.reload');
  });

  it('never auto-reloads (first load must succeed without reload)', () => {
    expect(install).not.toContain('location.reload');
    expect(install).not.toContain('findle-chunk-reloaded');
  });

  it('apple meta, manifest link, viewport-fit cover', () => {
    expect(layout).toContain("manifest: '/manifest.webmanifest'");
    expect(layout).toContain('appleWebApp');
    expect(layout).toContain("viewportFit: 'cover'");
    expect(layout).toContain('/icons/apple-touch-icon.png');
  });

  it('safe-area insets in standalone mode + install card', () => {
    expect(globals).toContain('env(safe-area-inset-bottom');
    expect(globals).toContain('@media (display-mode: standalone)');
    expect(install).toContain('env(safe-area-inset-bottom');
  });

  it('offline page exists and is noindex', () => {
    const offline = read('app/offline/page.tsx');
    expect(offline).toContain('index: false');
    expect(offline).toContain("offline");
  });
});
