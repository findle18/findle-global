import FuturisticCompare from '../futuristic-compare/FuturisticCompare';
import CompareTray from '../components/CompareTray';
import CompareSavePrompt from '../components/CompareSavePrompt';

// Futuristic White — Compare page (/compare). This page is a thin
// server wrapper; all rendering lives in
// app/futuristic-compare/FuturisticCompare.tsx (client component),
// which owns the FW nav and footer inline. The old dark CompareView
// that lived here is superseded — do not restore it.
//
// Guided-flow slice: CompareTray adds the visible persistent tray
// (selected count, progress, cash-timeline summary, add/replace
// search) above that shell without touching it. The tray writes the
// shared lib/compare-store selection and navigates to /compare?ids=…
// so the table below re-reads the same selection.
export default function ComparePage() {
  return (
    <>
      <FuturisticCompare />
      <CompareSavePrompt /><CompareTray />
    </>
  );
}
