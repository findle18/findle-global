import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import CrmShell from './CrmShell';
import './crm.css';

// Private team CRM — never indexed.
export const metadata: Metadata = {
  title: 'Findle CRM',
  robots: { index: false, follow: false },
};

export default function CrmLayout({ children }: { children: ReactNode }) {
  return <div className="crm-fw"><CrmShell>{children}</CrmShell></div>;
}
