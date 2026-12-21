// Newest arrivals (brief §6.7) — Appendix D.
import Link from 'next/link';
import { tidyBeds, type Project } from '../lib/data';
import { Chip, PriceBlock, ProjectImg } from './helpers';
import { L } from './icons';

export function Newest({ projects }: { projects: Project[] }) {
  return (
    <section className="section" id="newest" aria-labelledby="nw-title">
      <div className="spark-line" aria-hidden="true" />
      <div className="wrap">
        <div className="section-head" data-reveal>
          <div>
            <h2 id="nw-title" className="h2">
              Newest arrivals{' '}
              <span className="live-tag">
                <span className="pulse" aria-hidden="true" />
                Added daily
              </span>
            </h2>
            <p className="lead">The latest launches and announcements.</p>
          </div>
          <div className="section-tools">
            <Link className="link-arrow" href="/directory">
              Browse all projects
              <L.ArrowRight className="i" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
        <table className="arrivals">
          <caption className="sr-only">Newest arrivals</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Rendering</span>
              </th>
              <th scope="col">Project</th>
              <th scope="col">City</th>
              <th scope="col" className="t-builder">
                Builder
              </th>
              <th scope="col">Beds</th>
              <th scope="col">Starting price</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Link</span>
              </th>
            </tr>
          </thead>
          <tbody data-reveal-group>
            {projects.map((p) => {
              const beds = tidyBeds(p.beds);
              return (
                <tr key={p.slug}>
                  <td className="t-thumb">
                    {p.image ? <ProjectImg p={p} sizes="96px" /> : null}
                  </td>
                  <td className="t-name">
                    <span className="t-project">{p.name}</span>
                    {p.area ? <span className="t-area">{p.area}</span> : null}
                    <span className="t-sub">
                      {p.city} · {p.builder}
                    </span>
                  </td>
                  <td className="t-city">{p.city}</td>
                  <td className="t-builder">{p.builder}</td>
                  <td className={`t-beds${p.beds ? '' : ' is-empty'}`}>
                    {beds ? (
                      beds
                    ) : (
                      <>
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">Not published</span>
                      </>
                    )}
                  </td>
                  <td className="t-price">
                    <PriceBlock p={p} cls="price--row" />
                  </td>
                  <td className="t-status">
                    <Chip p={p} />
                  </td>
                  <td className="t-go">
                    <Link className="row-link" href={`/projects/${p.slug}`} aria-label={`View ${p.name}`}>
                      View
                      <L.ArrowRight className="i" strokeWidth={1.5} />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
