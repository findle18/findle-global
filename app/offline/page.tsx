import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Offline | Findle',
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-6 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img decoding="async" src="/icons/icon-192.png" alt="Findle" width={84} height={84} className="rounded-3xl" />
      <h1 className="mt-6 text-2xl font-semibold text-[#0A1F44]">You&apos;re offline</h1>
      <p className="mt-2 text-sm text-slate-600">
        Findle needs a connection for live homes, prices and finance numbers.
        Reconnect and try again.
      </p>
      <a
        href="/"
        className="mt-6 rounded-full bg-[#0A1F44] px-6 py-3 text-sm font-semibold text-white"
      >
        Back to Findle
      </a>
    </main>
  );
}
