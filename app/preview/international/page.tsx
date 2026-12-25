import type { Metadata } from 'next';
import InternationalPreview from './InternationalPreview';

// Findle International — Phase 1 preview route (Dec 25, 2026).
// Sam approved the branded-sleek design ("Goood to go"). Preview only:
// isolated mock state, noindex, not in any sitemap, production homepage /
// database / auth / listings / SEO routes untouched. No leads, emails or
// WhatsApp are sent; no ID documents collected; binding reservation,
// agreement and deposit steps stay disabled while the proposed new
// residential property exemption is pending verification.

export const metadata: Metadata = {
  title: 'Findle International — Preview',
  description:
    'Preview only: discover Canadian new homes from anywhere, with eligibility reviewed manually and full deposit, tax and cash-flow numbers in your currency.',
  robots: { index: false, follow: false },
};

export default function InternationalPreviewPage() {
  return <InternationalPreview />;
}
