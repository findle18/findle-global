// mapbox-gl is an optional runtime branch (only when a Mapbox token is
// set; default path is MapLibre/Liberty). It is declared in package.json
// but not installed in every worktree, which broke `next build` typecheck
// locally (R2). Ambient declaration keeps the optional branch type-safe
// via the existing `as unknown as MapLibLike` cast.
declare module 'mapbox-gl' {
  const mapboxgl: unknown;
  export default mapboxgl;
}
declare module 'mapbox-gl/dist/mapbox-gl.css';
