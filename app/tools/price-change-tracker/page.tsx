// SEO/AI Phase 3 tool (Dec 15, 2026, preview) — see lib/seo-phase3.ts.
import Phase3ToolPage, { toolMetadata } from '../../components/Phase3ToolPage';
export function generateMetadata() { return toolMetadata('price-change-tracker'); }
export default function Page() { return <Phase3ToolPage slug="price-change-tracker" />; }
