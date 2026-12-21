/**
 * lib/explore-config.ts — Findle Explore feature flags.
 *
 * Server-side constant (NOT a database table — no explore-config table
 * exists in Supabase; checked against the schema before inventing one).
 * Changing a flag means editing this file and redeploying; the admin
 * dashboard at /admin/explore displays the current values read-only so
 * nobody mistakes a UI toggle for a persisted change.
 *
 * - exploreEnabled: master switch for the Explore Neighbourhood section.
 *   When false, detail pages should hide the section (wiring that reads
 *   this flag lives with the caller — today the section always renders).
 * - showPlannedLayers: the under-construction / planned / approved-infra /
 *   proposed-transit layer toggles in the explorer. Only ever shows items
 *   from VERIFIED_PLANNED_DEVELOPMENTS (lib/places.ts) — currently empty.
 * - showPreconLayer: the "Other Findle Projects" layer (DB pins).
 * - googleProviderReady: false until GOOGLE_MAPS_API_KEY is set server-side
 *   AND GoogleMapsPlacesProvider is implemented (lib/places.ts stub).
 *   OSM/Overpass + OSRM is the active provider.
 */
export const EXPLORE_FEATURES = {
  exploreEnabled: true,
  showPlannedLayers: true,
  showPreconLayer: true,
  googleProviderReady: false,
} as const;

export type ExploreFeatureFlag = keyof typeof EXPLORE_FEATURES;

export const EXPLORE_FEATURE_NOTES: Record<ExploreFeatureFlag, string> = {
  exploreEnabled:
    'Master switch for the Explore Neighbourhood section on detail pages.',
  showPlannedLayers:
    'Future-development layer toggles. Only verified items with a real source + date ever appear (list is currently empty).',
  showPreconLayer:
    'Other Findle projects layer — pins from c21_portal_listings with verified coordinates only.',
  googleProviderReady:
    'False until a Google Maps API key is set server-side and the Google provider is implemented. OSM is active. Sam must supply the key if he wants Google.',
};

export const EXPLORE_CONFIG_SOURCE = 'lib/explore-config.ts';
