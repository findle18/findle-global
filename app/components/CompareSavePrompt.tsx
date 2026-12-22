'use client';
// Signup Phase 2: "Save this comparison" when 2+ projects compared.
import { useEffect, useState } from 'react';
import { loadCompareEntries, COMPARE_CHANGED_EVENT } from '../../lib/compare-store';
import AlertSubscribeBox from './AlertSubscribeBox';

export default function CompareSavePrompt() {
  const [titles, setTitles] = useState<string[]>([]);
  useEffect(() => {
    const read = () => { try { setTitles(loadCompareEntries(localStorage).map((e) => e.title || e.id)); } catch {} };
    read();
    window.addEventListener(COMPARE_CHANGED_EVENT, read);
    return () => window.removeEventListener(COMPARE_CHANGED_EVENT, read);
  }, []);
  if (titles.length < 2) return null;
  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '16px' }}>
      <AlertSubscribeBox kind="comparison" cta="Save this comparison"
        heading={`Save this comparison (${titles.length} projects) — we'll email it to you`}
        payload={{ projects: titles.slice(0, 6) }} />
    </div>
  );
}
