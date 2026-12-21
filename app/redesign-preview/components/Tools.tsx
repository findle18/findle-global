// Plan the numbers (brief §6.8) — Appendix D.
// CORRECTION vs the brief (same class as the cash card): the brief prints
// a 4-step count for Test My Purchase, but the LIVE tool is three steps
// ("Three steps, no login needed", app/finance/test-my-purchase/page.tsx;
// repo L04 rectification enforces "three steps" repo-wide). The card uses
// the live three steps.
// Cash card: Sam's decision — the LIVE tool worked example, NOT the brief's
// printed $125,079.80. Live: down $159,998 + closing $20,079.80 + reserve
// $5,000 = $185,077.80 (the $100,000 deposit is credited INSIDE the down
// payment). Bar segments: down 86.4% / closing 10.8% / reserve 2.7%.
import Link from 'next/link';
import { L } from './icons';

const MILESTONES = ['Sign', '30', '60', '90', '120', '150'];

export function Tools() {
  return (
    <section className="section section--glow-l" id="numbers" aria-labelledby="pn-title">
      <div className="spark-line" aria-hidden="true" />
      <div className="wrap">
        <div className="section-head" data-reveal>
          <div>
            <h2 id="pn-title" className="h2">
              Plan the numbers
            </h2>
            <p className="lead">Three free tools for the questions to answer before you register.</p>
          </div>
        </div>
        <ul className="tools" data-reveal-group>
          <li className="tool spot" data-spot>
            <div className="viz viz--steps" aria-hidden="true">
              <div className="steps">
                {[1, 2, 3].map((n) => (
                  <span key={n} className="step" style={{ '--n': n - 1 } as React.CSSProperties}>
                    <b>{n}</b>
                    <i />
                  </span>
                ))}
              </div>
              <div className="viz-row">
                <span>Three steps</span>
                <span className="viz-strong">No login needed</span>
              </div>
            </div>
            <div className="tool-text">
              <h3 className="tool-title">
                <span className="tool-icon">
                  <L.Calculator className="i" strokeWidth={1.5} />
                </span>
                <Link className="card-link" href="/finance/test-my-purchase">
                  Test my purchase
                </Link>
              </h3>
              <p className="tool-desc">Pick a project and see your numbers in three steps. No login needed.</p>
              <span className="tool-go" aria-hidden="true">
                Open the tool
                <L.ArrowRight className="i" strokeWidth={1.5} />
              </span>
            </div>
          </li>
          <li className="tool spot" data-spot>
            <div className="viz viz--cash" aria-hidden="true">
              <div className="cash-bar">
                <span className="seg seg--dep" style={{ '--w': '86.4%' } as React.CSSProperties} />
                <span className="seg seg--close" style={{ '--w': '10.8%' } as React.CSSProperties} />
                <span className="seg seg--res" style={{ '--w': '2.7%' } as React.CSSProperties} />
              </div>
              <div className="cash-legend">
                <span>
                  <i className="k k--dep" />
                  Down payment $159,998 (incl. $100,000 deposit)
                </span>
                <span>
                  <i className="k k--close" />
                  Closing $20,079.80
                </span>
                <span>
                  <i className="k k--res" />
                  Reserve $5,000
                </span>
              </div>
              {/* The worked-example TOTAL used to live only inside this
                  aria-hidden viz: find-in-page and assistive tech could
                  not see it, and on a real device (Stage 2 Android run)
                  it never surfaced. It now renders in the card's real
                  text flow below — same figure, the finance engine's
                  worked example (fixture (a), $185,077.80). */}
            </div>
            <div className="tool-text">
              <h3 className="tool-title">
                <span className="tool-icon">
                  <L.Wallet className="i" strokeWidth={1.5} />
                </span>
                <Link className="card-link" href="/tools/pre-construction-cash-needed">
                  Closing cash needed
                </Link>
              </h3>
              <p className="tool-desc">The deposit is only the first part. See the full cash you need before you get the keys.</p>
              <div className="viz-row">
                <span>Worked example total</span>
                <span className="viz-strong">$185,077.80</span>
              </div>
              <span className="tool-go" aria-hidden="true">
                Open the tool
                <L.ArrowRight className="i" strokeWidth={1.5} />
              </span>
            </div>
          </li>
          <li className="tool spot" data-spot>
            <div className="viz viz--timeline" aria-hidden="true">
              <div className="timeline">
                <span className="tl-line">
                  <span className="tl-fill" />
                </span>
                {MILESTONES.map((m, i) => (
                  <span key={m} className="tl-dot" style={{ '--n': i } as React.CSSProperties}>
                    <i />
                    <em>{m}</em>
                  </span>
                ))}
              </div>
              <div className="viz-row">
                <span>Days from signing</span>
                <span className="viz-strong">Every cheque dated</span>
              </div>
            </div>
            <div className="tool-text">
              <h3 className="tool-title">
                <span className="tool-icon">
                  <L.CalendarDays className="i" strokeWidth={1.5} />
                </span>
                <Link className="card-link" href="/tools/deposit-schedule">
                  Deposit schedule builder
                </Link>
              </h3>
              <p className="tool-desc">Turn the builder&rsquo;s milestones into a dated, dollar-by-dollar cheque calendar.</p>
              <span className="tool-go" aria-hidden="true">
                Open the tool
                <L.ArrowRight className="i" strokeWidth={1.5} />
              </span>
            </div>
          </li>
        </ul>
      </div>
    </section>
  );
}
