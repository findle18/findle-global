// Founder (brief §6.9) — story verbatim from the brief.
import Image from 'next/image';
import Link from 'next/link';
import { L } from './icons';

export function Founder() {
  return (
    <section className="section founder section--glow-r" id="founder" aria-labelledby="fd-title">
      <div className="spark-line" aria-hidden="true" />
      <div className="wrap founder-grid">
        <figure className="founder-photo">
          <Image
            src="/sam-sharma.jpg"
            width={1254}
            height={1254}
            sizes="(min-width: 1024px) 460px, 100vw"
            alt="Sam Sharma, founder of Findle Global"
            loading="lazy"
            decoding="async"
          />
        </figure>
        <div className="founder-copy" data-reveal>
          <p className="label">Why I built this</p>
          <h2 id="fd-title" className="h2">
            Most buyers never see the best projects first.
          </h2>
          <p>
            I&rsquo;ve been selling pre-construction across the GTA for years. And I kept watching the same thing happen: my
            clients would hear about a great launch weeks after the best lots were gone.
          </p>
          <p>
            The information was scattered across builder emails, broker portals and WhatsApp blasts. So I built the thing I
            wished existed: every project, every price, every incentive, in one place, updated daily.
          </p>
          <p className="founder-line">No inflated claims. No fake urgency.</p>
          <p>Just the real numbers, so you can move first with confidence.</p>
          <div className="founder-sign">
            <p>
              <span className="sign-name">Sam Sharma</span>
              <span className="sign-role">Founder, Findle Global · REALTOR®, Century 21 Property Zone</span>
            </p>
            <Link className="link-arrow" href="/talk-to-sam">
              Talk to me directly
              <L.ArrowRight className="i" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
