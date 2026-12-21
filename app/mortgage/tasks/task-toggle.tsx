// TaskToggle — mark a mortgage task done / not done. Calls the PATCH
// endpoint for the owning client (?taskId=) and refreshes the page.
// 'use client' so it works from both the Tasks page and the client file.
// Styling lives in the Nova kit (.nova-toggle-btn) so the toggle's colours
// — including its disabled/busy state — stay legible everywhere it is used.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function TaskToggle({
  clientId,
  taskId,
  done,
  label = 'Mark done',
}: {
  clientId: string;
  taskId: string;
  done: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/mortgage/clients/${clientId}/tasks?taskId=${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ done: !done }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not update the task.');
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError('Could not update the task. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={done}
        className={`nova-toggle-btn${done ? ' nova-toggle-btn--done' : ''}`}
      >
        {busy ? 'Saving…' : done ? '✓ Done' : label}
      </button>
      {error ? <span style={{ color: '#dc2626', fontSize: 12 }}>{error}</span> : null}
    </span>
  );
}
