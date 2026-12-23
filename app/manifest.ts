import type { MetadataRoute } from 'next';

/** Findle PWA manifest (Dec 23, 2026 — installable app test).
 *  Keep in sync with public/manifest.json + public/site.webmanifest
 *  (tests/pwa-app.test.ts enforces the shared fields). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Findle',
    short_name: 'Findle',
    description:
      'Buy, rent, or finance your next home — Ontario pre-construction, resale MLS®, rentals and Findle Finance.',
    id: '/',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#0A1F44',
    categories: ['real estate', 'finance', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Pre-Con', short_name: 'Pre-Con', description: 'Pre-construction projects', url: '/directory?source=pwa-shortcut', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
      { name: 'Resale', short_name: 'Resale', description: 'Ontario resale MLS®', url: '/mls?source=pwa-shortcut', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
      { name: 'Rent', short_name: 'Rent', description: 'Ontario rentals', url: '/rentals?source=pwa-shortcut', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
      { name: 'Finance', short_name: 'Finance', description: 'Mortgage tools and introductions', url: '/finance?source=pwa-shortcut', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
      { name: 'CRM', short_name: 'CRM', description: 'Team CRM sign-in', url: '/crm?source=pwa-shortcut', icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
    ],
  };
}
