// Loading state for the /directory map view (Futuristic White).
//
// Shown in two places, with identical visuals:
//  - as the `loading` fallback of the next/dynamic NpMap import, while
//    the (1.1 MB) MapLibre chunk downloads after the List -> Map click;
//  - as an overlay inside NpMap itself, while the style JSON and the
//    tiles load after the map mounts.
// Either way the 520px (440px on phones) map box never reads as an
// empty grey rectangle: it always carries a spinner + "Loading map…".
// The overlay clears the moment NpMap's paint watchdog confirms a
// real paint (canvas + tiles loaded + rendered features).
export default function NpMapLoading({ overlay = false }: { overlay?: boolean }) {
  const inner = (
    <div className="np-map-loading" role="status" aria-live="polite">
      <div className="np-map-loading-in">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[rgba(11,21,51,0.14)] border-t-[#0A8EA3]" />
        <span>Loading map…</span>
      </div>
    </div>
  );
  if (overlay) return inner;
  return <div className="np-map-wrap">{inner}</div>;
}
