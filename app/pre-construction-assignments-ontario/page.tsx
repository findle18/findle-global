// SEO/AI Phase 2 landing (Dec 14, 2026, preview) — see lib/seo-phase2.ts.
import SeoPhase2Landing, { landingMetadata } from '../components/SeoPhase2Landing';
export const revalidate = 3600;
export function generateMetadata() { return landingMetadata('pre-construction-assignments-ontario'); }
export default function Page() { return <SeoPhase2Landing slug="pre-construction-assignments-ontario" />; }
