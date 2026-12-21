import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.findle.global',
  appName: 'Findle Global',
  // Hosted-URL WebView (Path B, Sam's Capacitor pick Nov 26, 2026):
  // the app loads the live site, so SSR, API routes and Supabase cookie
  // auth keep working as-is. webDir stays 'public' on purpose — it only
  // supplies static assets on sync; it is NOT the app entry point, and
  // must never be changed to 'out' (a static export would break the app).
  server: {
    url: 'https://www.findle.global',
  },
  webDir: 'public'
};

export default config;
