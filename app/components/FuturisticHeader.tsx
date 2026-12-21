// PR3: one shared header everywhere. Legacy pill header delegates to
// SharedNav so homepage/directory/city/project/ask render identical
// header markup with exactly one <nav> inside it.
import SharedNav, { type SharedNavDoor } from './SharedNav';
import HstCountdownBanner from './HstCountdownBanner';
export default function FuturisticHeader({ activeHref, showHstBanner }: { activeHref?: string; showHstBanner?: boolean }) {
  const active: SharedNavDoor | undefined = activeHref === '/directory' ? 'precon' : activeHref === '/mls' ? 'resale' : activeHref === '/rentals' ? 'rent' : activeHref === '/finance' ? 'finance' : undefined;
  return <>{showHstBanner ? <HstCountdownBanner /> : null}<SharedNav active={active} /></>;
}
