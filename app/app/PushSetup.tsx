// Findle app shell — push registration mount, Capacitor milestone 4.
// Renders nothing. On mount, registers the device for routed-lead
// push (native app only — no-ops on the mobile web) and posts the
// device token to /api/agent/push-subscriptions. A failed registration
// never blocks the shell: it is logged and the app carries on.
'use client';

import { useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { setupPushNotifications } from '../../lib/push-client';

async function postToken(token: string, platform: 'android' | 'ios'): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return;
  const res = await fetch('/api/agent/push-subscriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token, platform }),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    console.error('[push] Could not save device token:', (d as { error?: string }).error || res.status);
  }
}

export default function PushSetup() {
  useEffect(() => {
    let cancelled = false;
    setupPushNotifications({
      onToken: async (token) => {
        if (cancelled) return;
        // Capacitor platform is 'android' or 'ios' here — this code
        // only runs on native, so the value is always one of the two.
        const platform = (await import('@capacitor/core')).Capacitor.getPlatform() as 'android' | 'ios';
        await postToken(token, platform);
      },
      onNotification: () => {
        // A routed-lead ping arrived while the app is open: the queue
        // screen re-reads on focus; nothing to do here yet.
      },
    }).catch((err) => {
      console.error('[push] Push setup failed:', err instanceof Error ? err.message : err);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
