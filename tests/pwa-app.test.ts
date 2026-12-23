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

describe('PWA service worker safety', () => {
  const sw = read('public/sw.js');

  it('never caches private surfaces', () => {
    for (const p of ['/api/', '/crm', '/admin', '/auth', '/sign-in', '/mls', '/my-portal']) {
      expect(sw).toContain(`'${p}'`);
    }
  });

  it('navigations are network-first with offline fallback, HTML uncached', () => {
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain('caches.match(OFFLINE_URL)');
    expect(sw).not.toMatch(/cache\.put\(request[^)]*\)[\s\S]{0,80}navigate/);
  });

  it('exact segment match so /my does not block public /my-listings', () => {
    expect(sw).toContain("p.endsWith('/') ? p : p + '/'");
  });

  it('precaches offline shell + icons only', () => {
    expect(sw).toContain("'/offline'");
    expect(sw).toContain("'/icons/icon-512.png'");
    const precache = sw.slice(sw.indexOf('const PRECACHE'), sw.indexOf('];', sw.indexOf('const PRECACHE')));
    expect(precache).not.toContain('/crm');
    expect(precache).not.toContain('/api');
  });
});

describe('PWA install UI + shell', () => {
  const install = read('app/components/PwaInstall.tsx');
  const layout = read('app/layout.tsx');
  const globals = read('app/globals.css');

  it('registers SW, Android prompt + iOS instructions, dismissible', () => {
    expect(install).toContain("navigator.serviceWorker.register('/sw.js'");
    expect(install).toContain('beforeinstallprompt');
    expect(install).toContain('Add to Home Screen');
    expect(install).toContain('DISMISS_DAYS');
    expect(install).toContain('display-mode: standalone');
  });

  it('stale-chunk recovery reloads exactly once per session', () => {
    expect(install).toContain('ChunkLoadError');
    expect(install).toContain('findle-chunk-reloaded');
    expect(install).toContain('sessionStorage.getItem');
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
