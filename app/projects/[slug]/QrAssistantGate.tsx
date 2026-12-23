'use client';
import { useEffect, useState } from 'react';
import QrAssistant from './QrAssistant';
import { parseQrPlacement } from '../../../lib/qr-assistant';
// Phase 5: read ?src= on the client so the public project page stays
// ISR-cacheable (searchParams on the server forced dynamic rendering).
export default function QrAssistantGate(props: Omit<React.ComponentProps<typeof QrAssistant>, 'placement'>) {
  const [placement, setPlacement] = useState<ReturnType<typeof parseQrPlacement>>(null);
  useEffect(() => { setPlacement(parseQrPlacement(new URLSearchParams(window.location.search).get('src'))); }, []);
  if (!placement) return null;
  return <QrAssistant placement={placement} {...props} />;
}
