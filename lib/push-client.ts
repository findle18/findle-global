// Findle Experts — Push registration in the app shell, Capacitor
// milestone 4 (2026-11-26). Client-side only.
//
// Runs ONLY inside the native app (Capacitor.isNativePlatform()).
// On the mobile web the plugin has no implementation, so this module
// returns { supported: false, reason: 'web' } and does nothing — web
// push (VAPID) is a separate track, not this milestone. Nothing here
// ever crashes the shell: every step is guarded and failures are
// reported to the caller, never thrown.
//
// Flow: request permission -> register -> on 'registration', POST the
// device token to /api/agent/push-subscriptions (server resolves the
// agent from the caller's JWT — the client never sends an agent id).
// Incoming notifications are handed to the caller's callback so the
// shell can surface them (e.g. refresh the queue); tapping one deep
// links to /app/queue.
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import type { PushNotificationSchema } from '@capacitor/push-notifications';

export type PushSetupResult =
  | { supported: true; token: string }
  | { supported: false; reason: 'web' | 'denied' | 'error'; error?: string };

export type PushSetupHandlers = {
  /** Called with the device token once registration succeeds. */
  onToken?: (token: string) => Promise<void> | void;
  /** Called when a notification arrives while the app is open. */
  onNotification?: (notification: PushNotificationSchema) => void;
};

/**
 * Register this device for routed-lead push notifications. Safe to
 * call on every app launch: no-ops on web, requests permission once
 * on native, and re-registers the token (the server upserts it).
 */
export async function setupPushNotifications(
  handlers: PushSetupHandlers = {},
): Promise<PushSetupResult> {
  if (!Capacitor.isNativePlatform()) {
    return { supported: false, reason: 'web' };
  }
  try {
    const permission = await PushNotifications.requestPermissions();
    if (permission.receive !== 'granted') {
      return { supported: false, reason: 'denied' };
    }
    const token = await new Promise<string>((resolve, reject) => {
      // Listeners are attached before register() so the token cannot
      // arrive before we are listening for it.
      PushNotifications.addListener('registration', (result) => {
        resolve(result.value);
      });
      PushNotifications.addListener('registrationError', (err) => {
        reject(new Error(err.error || 'Push registration failed.'));
      });
      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        handlers.onNotification?.(notification);
      });
      PushNotifications.addListener('pushNotificationActionPerformed', () => {
        window.location.href = '/app/queue';
      });
      PushNotifications.register().catch(reject);
    });
    await handlers.onToken?.(token);
    return { supported: true, token };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Push setup failed.';
    console.error('[push] Push setup failed:', message);
    return { supported: false, reason: 'error', error: message };
  }
}
