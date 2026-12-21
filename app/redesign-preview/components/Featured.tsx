// Featured projects (brief §6.6) — Appendix D.
import Link from 'next/link';
import { specs, type Project } from '../lib/data';
import { Chip, Holo, PriceBlock, ProjectImg } from './helpers';
import { L } from './icons';

export function Featured({ projects }: { projects: Project[] }) {
  const [hero1, ...rest4] = projects;
  if (!hero1) return null;
  return (
    <section className="section section--glow-r" id="featured" aria-labelledby="ft-title">
      <div className="spark-line" aria-hidden="true" />
      <div className="wrap">
        <div className="section-head" data-reveal>
          <div>
            <h2 id="ft-title" className="h2">
              Featured projects
            </h2>
            <p className="lead">Handpicked by our team.</p>
          </div>
          <div className="section-tools">
            <Link className="link-arrow" href="/directory">
              Browse all projects
              <L.ArrowRight className="i" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
        <div className="featured" data-reveal-group>
          <article className="feature spot" data-spot>
            <div className="feature-media">
              <ProjectImg p={hero1} sizes="(min-width: 1024px) 720px, 100vw" eager />
            </div>
            <div className="feature-body">
              <Chip p={hero1} />
              <h3 className="feature-title">
                <Link className="card-link" href={`/projects/${hero1.slug}`}>
                  {hero1.name}
                </Link>
              </h3>
              <p className="meta">
                {hero1.city} · {hero1.builder}
              </p>
              <div className="feature-foot">
                <PriceBlock p={hero1} cls="price--lg" />
                <span className="btn btn--primary" aria-hidden="true">
                  View {hero1.name}
                  <L.ArrowRight className="i" strokeWidth={1.5} />
                </span>
              </div>
            </div>
          </article>
          <div className="featured-grid">
            {rest4.map((p) => (
              <article key={p.slug} className="fcard">
                <div className="fcard-media">
                  <ProjectImg p={p} sizes="(min-width: 1024px) 300px, 112px" />
                  <Holo p={p} />
                </div>
                <div className="fcard-body">
                  <h3 className="fcard-title">
                    <Link className="card-link" href={`/projects/${p.slug}`}>
                      {p.name}
                    </Link>
                  </h3>
                  <p className="meta">
                    {p.city} · {p.builder}
                  </p>
                  <PriceBlock p={p} />
                  {specs(p) ? <p className="specs">{specs(p)}</p> : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
