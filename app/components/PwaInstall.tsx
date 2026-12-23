'use client';

import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const DISMISS_KEY = 'findle-pwa-dismissed-at';
const DISMISS_DAYS = 14;

/** Registers the service worker and offers Add to Home Screen.
 *  Android: native install prompt. iOS Safari: Share instructions.
 *  Dismissible for 14 days; hidden when already installed. */
export default function PwaInstall() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIos, setShowIos] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // No auto-reload on chunk errors (Dec 23, 2026): reloading while
    // a leftover worker still controls the page sends the reload
    // navigation through that broken worker — "page couldn't load"
    // on first load, manual reload OK. Server HTML renders without
    // the chunk; the next navigation is worker-free.
    // No service worker is registered (Dec 23, 2026): the v1/v2
    // workers broke navigations in the iOS in-app browser, and
    // re-registering the kill-switch kept a controller alive.
    // Actively unregister anything left and clear its caches; the
    // inline self-heal script in app/layout.tsx does the same
    // before chunks load. /sw.js stays as a no-fetch kill switch
    // for browsers that still update-check it.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
      if ('caches' in window) {
        caches.keys()
          .then((keys) => keys.forEach((k) => caches.delete(k)))
          .catch(() => {});
      }
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      // Installed app: keep chunk recovery, skip install UI. Listeners
      // live for the page lifetime by design.
      return;
    }
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (at && Date.now() - at < DISMISS_DAYS * 864e5) return;
    } catch {}

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isIos) {
      timer = setTimeout(() => {
        setShowIos(true);
        setVisible(true);
      }, 4000);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setVisible(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    dismiss();
  };

  return (
    <div
      role="dialog"
      aria-label="Add Findle to your home screen"
      className="fixed left-4 z-40 w-[calc(100vw-7rem)] max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
      style={{ bottom: 'calc(6rem + env(safe-area-inset-bottom, 0px) + var(--findle-cookie-offset, 0px))' }}
    >
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img decoding="async" src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-xl" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#0A1F44]">Get the Findle app</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            {showIos
              ? 'In Safari: tap Share, scroll down, tap “Add to Home Screen”, then Add.'
              : 'Add Findle to your home screen — no app store needed.'}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full px-2 text-lg leading-none text-slate-600"
        >
          ×
        </button>
      </div>
      {!showIos && deferred ? (
        <button
          type="button"
          onClick={install}
          className="mt-3 w-full rounded-full bg-[#0A1F44] py-2.5 text-sm font-semibold text-white"
        >
          Add to Home Screen
        </button>
      ) : null}
    </div>
  );
}
