// Feature flags (owner decisions, PR1 Dec 19, 2026).
//
// FINDLEGPT_DEMO_RESALE_ENABLED — default OFF (demo hidden).
// FindleGPT resale answers must come from the live MLS® feed or say
// "no matches"; the labelled demo/sample resale dataset
// (lib/demo-listings.ts) must never surface publicly. Flip to true
// only for a deliberate internal demo. This is the ONLY switch:
// searchDemoResale() and the demo-<n> resolver both honour it.
export const FINDLEGPT_DEMO_RESALE_ENABLED = false;
