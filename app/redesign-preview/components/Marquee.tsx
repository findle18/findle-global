// Markets band (brief §6.3) — Appendix D.
import { MARKETS } from '../lib/data';

function Track({ items }: { items: string[] }) {
  const one = items.map((t) => <li key={t}>{t}</li>);
  return (
    <>
      <ul className="marquee-track">{one}</ul>
      <ul className="marquee-track" aria-hidden="true">
        {one}
      </ul>
    </>
  );
}

export function Marquee({ builders }: { builders: string[] }) {
  return (
    <section className="marquee" aria-label="Markets and builders on Findle" data-pause-offscreen>
      <h2 className="sr-only">Markets and builders on Findle</h2>
      <div className="marquee-row">
        <Track items={MARKETS} />
      </div>
      <div className="marquee-row marquee-row--rev">
        <Track items={builders} />
      </div>
    </section>
  );
}
