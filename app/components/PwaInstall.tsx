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
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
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
      className="fixed bottom-24 left-4 z-40 w-[calc(100vw-7rem)] max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:bottom-6"
    >
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img decoding="async" src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-xl" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#0A1F44]">Get the Findle app</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            {showIos
              ? 'Tap Share, then “Add to Home Screen”.'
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
