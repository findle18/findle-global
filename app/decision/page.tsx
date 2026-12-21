import type { Metadata } from 'next';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { fetchListings, fmtPrice, type MlsListing } from '../../lib/proptx';
import { buildTruthSheet, HST_BASIS_LABEL, type TruthRow } from '../../lib/truth-sheet';
import {
  DECISION_MAX,
  assumptionsLabel,
  decide,
  decisionHref,
  parseAssumptions,
  parseSelection,
  type DecisionInput,
  type DecisionResult,
} from '../../lib/decision-compare';
import { formatPrice } from '../../lib/format';
import { Header, Disclaimer } from '../mls/ui';
import styles from './decision.module.css';

// /decision — 3-way decision compare (Phase 2, Sam Dec 14, 2026).
// Up to 4 homes across pre-construction / MLS® resale / MLS® rental on
// one deterministic sheet. URL-driven (?precon=slug&mls=key&rent=key),
// picker search below, add-from-card links on MLS® + project pages.
// Sold/VOW listings never enter: IDX active listings only, and a key
// that is no longer active renders as unavailable with no numbers.
export const metadata: Metadata = {
  title: 'Pre-construction vs Resale vs Rent — Decision Compare | Findle',
  description:
    'Compare up to 4 homes side by side — pre-construction, MLS® resale and MLS® rentals — on cash needed, monthly cost, timeline, deposits, HST and risks. Deterministic numbers, unknowns labelled, never guessed.',
  alternates: { canonical: 'https://www.findle.global/decision' },
};
export const dynamic = 'force-dynamic';

const KIND_LABEL = { precon: 'Pre-construction', resale: 'MLS® resale', rental: 'MLS® rental' } as const;

interface Column {
  result: DecisionResult;
  removeHref: string;
  truthHref: string | null;
}

function unavailable(kind: 'resale' | 'rental', key: string): DecisionResult {
  return {
    kind,
    title: 'Listing no longer active',
    city: null,
    priceLabel: 'Unavailable',
    cashDollars: null,
    cashLabel: 'Unavailable',
    cashDetail:
      'This listing is not active in the MLS® feed, so it cannot be compared. Sold and VOW listings are never included in this sheet.',
    monthlyDollars: null,
    monthlyLabel: 'Unavailable',
    monthlyDetail: 'Pick another active listing below.',
    timeline: 'Unavailable.',
    depositLines: [],
    hstNote: 'Not applicable — listing unavailable.',
    risks: [`Listing key ${key} is not active. It may have sold, leased, expired or been terminated.`],
    attribution: null,
    href: kind === 'rental' ? '/rentals' : '/mls',
  };
}

function mlsInput(l: MlsListing, rental: boolean): DecisionInput {
  const attribution = `Listed by ${l.ListOfficeName ?? 'listing brokerage'} · MLS® ${l.ListingId ?? l.ListingKey}`;
  const facts = [
    l.BedroomsTotal ? `${l.BedroomsTotal} bed` : null,
    l.BathroomsTotalInteger ? `${l.BathroomsTotalInteger} bath` : null,
    l.PropertySubType ?? l.PropertyType ?? null,
  ]
    .filter(Boolean)
    .join(' · ');
  if (rental) {
    return {
      kind: 'rental',
      title: l.UnparsedAddress ?? 'Rental home',
      city: l.City ?? null,
      priceDollars: l.ListPrice ?? null,
      priceLabel: l.ListPrice ? `${fmtPrice(l.ListPrice)}/month` : 'Rent on request',
      depositLines: ['Rent deposit: not stated in the listing — confirm with the landlord/lease.'],
      timeline: 'Active lease listing. Available date and lease term are not stated here — confirm before deciding.',
      hstNote: 'Rent is shown as listed. Confirm in the lease what is included (utilities, parking) and any amounts on top of rent.',
      risks: [
        'Lease term, utilities included and rent deposit: unknown from the listing — confirm in the lease.',
        ...(facts ? [`Home: ${facts}.`] : []),
        'Rent can change at renewal under Ontario rules — this sheet shows today’s listed rent only.',
      ],
      attribution,
      href: `/mls/${encodeURIComponent(l.ListingKey)}`,
    };
  }
  return {
    kind: 'resale',
    title: l.UnparsedAddress ?? 'Resale home',
    city: l.City ?? null,
    priceDollars: l.ListPrice ?? null,
    priceLabel: fmtPrice(l.ListPrice),
    depositLines: ['Deposit: negotiated in the offer — amount unknown until you offer. It counts toward your down payment.'],
    timeline: `Active listing${l.DaysOnMarket != null ? ` · ${l.DaysOnMarket} days on market` : ''}. Closing date is negotiated in the offer — unknown until then.`,
    hstNote:
      'HST generally does not apply to the price of a resale home. Exceptions exist (for example new or substantially renovated homes) — confirm with your lawyer.',
    risks: [
      'Condition, inspection findings and status-certificate items: unknown — inspect before firming up.',
      'Property tax and condo fees (if any): not in this sheet — confirm the monthly carrying cost.',
      ...(facts ? [`Home: ${facts}.`] : []),
      'List price is an asking price, not a sold price. This sheet never uses sold/VOW data.',
    ],
    attribution,
    href: `/mls/${encodeURIComponent(l.ListingKey)}`,
  };
}

export default async function DecisionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const assumptions = parseAssumptions(sp);
  let sel = parseSelection(sp);

  // Live mixed example: one current home from each door.
  if (sp.example === '1' && sel.total === 0) {
    const [{ data: proj }, resale, rental] = await Promise.all([
      supabase
        .from('c21_portal_listings')
        .select('slug')
        .ilike('selling_status', '%selling%')
        .not('slug', 'is', null)
        .limit(1)
        .maybeSingle(),
      fetchListings('idx', { top: 1 }),
      fetchListings('idx', { rental: true, top: 1 }),
    ]);
    sel = parseSelection({
      precon: (proj as { slug?: string } | null)?.slug,
      mls: resale.listings[0]?.ListingKey,
      rent: rental.listings[0]?.ListingKey,
    });
  }

  const columns: Column[] = [];
  const without = (kind: 'precon' | 'mls' | 'rent', id: string) =>
    decisionHref(
      {
        precon: sel.precon.filter((x) => !(kind === 'precon' && x === id)),
        mls: sel.mls.filter((x) => !(kind === 'mls' && x === id)),
        rent: sel.rent.filter((x) => !(kind === 'rent' && x === id)),
      },
      assumptions,
    );

  if (sel.precon.length) {
    const { data } = await supabase
      .from('c21_portal_listings')
      .select('*')
      .in('slug', sel.precon);
    const rows = new Map(
      ((data ?? []) as Array<Record<string, unknown> & { slug: string }>).map((r) => [r.slug, r]),
    );
    for (const slug of sel.precon) {
      const row = rows.get(slug);
      if (!row) {
        columns.push({
          result: {
            kind: 'precon',
            title: 'Project not found',
            city: null,
            priceLabel: 'Unavailable',
            cashDollars: null,
            cashLabel: 'Unavailable',
            cashDetail: 'This project is not in the Findle catalogue under that link.',
            monthlyDollars: null,
            monthlyLabel: 'Unavailable',
            monthlyDetail: 'Pick another project below.',
            timeline: 'Unavailable.',
            depositLines: [],
            hstNote: 'Not applicable — project unavailable.',
            risks: [`Project “${slug}” was not found.`],
            attribution: null,
            href: '/directory',
          },
          removeHref: without('precon', slug),
          truthHref: null,
        });
        continue;
      }
      const sheet = buildTruthSheet(row as TruthRow);
      const occupancy = sheet.fields.find((f) => f.key === 'occupancy');
      const depositLines =
        sheet.depositPlans.length === 0
          ? ['Deposit schedule: unknown — not on file. Get it from the builder in writing.']
          : sheet.depositPlans.flatMap((p) => {
              const head = p.label ? `${p.label}: ` : '';
              if (p.instalments?.length) {
                return [
                  `${head}${p.total != null ? `$${p.total.toLocaleString('en-CA')} total — ` : ''}${p.instalments
                    .map((i) => `$${i.amount.toLocaleString('en-CA')} ${i.when.toLowerCase()}`)
                    .join(' · ')}`,
                ];
              }
              const text = p.totalText ?? p.summary ?? p.note;
              return text ? [`${head}${text}`] : [];
            });
      columns.push({
        result: decide(
          {
            kind: 'precon',
            title: String(row.title ?? slug),
            city: (row.city as string) ?? null,
            priceDollars: sheet.exactPriceDollars,
            priceLabel: row.price_text ? formatPrice(String(row.price_text)) : 'Price not published',
            priceBasis: sheet.priceBasis,
            depositLines,
            timeline:
              occupancy?.state === 'on_file'
                ? `${occupancy.value} (as published — tentative dates can move).`
                : null,
            hstNote: `${HST_BASIS_LABEL[sheet.priceBasis]}. ${
              sheet.fields.find((f) => f.key === 'hst')?.note ?? ''
            }`,
            risks: [
              ...sheet.unknownLabels.map((l) => `${l}: unknown — not on file. Confirm with the builder.`),
              ...(sheet.exactPriceDollars == null
                ? ['No exact starting price published — cash and monthly cannot be calculated, and a price band is never used as a price.']
                : ['Starting price only — your unit, floor and lot premiums can cost more. Availability is not confirmed here.']),
            ],
            attribution: null,
            href: `/projects/${slug}`,
          },
          assumptions,
        ),
        removeHref: without('precon', slug),
        truthHref: `/truth/${slug}`,
      });
    }
  }

  for (const [keys, paramKind] of [
    [sel.mls, 'mls'],
    [sel.rent, 'rent'],
  ] as const) {
    for (const key of keys) {
      const res = await fetchListings('idx', { key, top: 1 });
      const listing = res.listings[0];
      if (!listing) {
        columns.push({
          result: unavailable(paramKind === 'rent' ? 'rental' : 'resale', key),
          removeHref: without(paramKind, key),
          truthHref: null,
        });
        continue;
      }
      const rental = listing.ListingKind === 'rental';
      columns.push({
        result: decide(mlsInput(listing, rental), assumptions),
        removeHref: without(paramKind, key),
        truthHref: null,
      });
    }
  }

  // Picker search — three separate sections, never mixed.
  const q = (sp.q ?? '').trim();
  const room = DECISION_MAX - sel.total;
  let pickPrecon: Array<{ slug: string; title: string; city?: string; price_text?: string }> = [];
  let pickResale: MlsListing[] = [];
  let pickRental: MlsListing[] = [];
  if (q) {
    const safe = q.replace(/[%_,()]/g, '').trim();
    if (safe) {
      const [{ data }, resale, rental] = await Promise.all([
        supabase
          .from('c21_portal_listings')
          .select('slug,title,city,price_text')
          .or(`title.ilike.%${safe}%,city.ilike.%${safe}%`)
          .limit(6),
        fetchListings('idx', { q: safe, top: 6 }),
        fetchListings('idx', { rental: true, q: safe, top: 6 }),
      ]);
      pickPrecon = (data ?? []) as typeof pickPrecon;
      pickResale = resale.listings;
      pickRental = rental.listings;
    }
  }

  const pickRow = (
    kind: 'precon' | 'resale' | 'rental',
    id: string,
    title: string,
    sub: string,
  ) => (
    <div className={styles.pick} key={`${kind}-${id}`}>
      <div className={styles.pickMain}>
        <span className={styles.kind}>{KIND_LABEL[kind]}</span>
        <b>{title}</b>
        <span className={styles.small}>{sub}</span>
      </div>
      {room > 0 ? (
        <Link
          className={styles.btn}
          href={decisionHref(sel, assumptions, { kind, id })}
        >
          Add to compare
        </Link>
      ) : (
        <span className={styles.small}>Compare is full ({DECISION_MAX}) — remove one above.</span>
      )}
    </div>
  );

  return (
    <main className={styles.page}>
      <Header />
      <div className={styles.eyebrow}>Findle · Decision compare</div>
      <h1 className={styles.h1}>Pre-construction vs resale vs rent — one decision sheet.</h1>
      <p className={styles.lede}>
        Up to {DECISION_MAX} homes side by side: cash needed, monthly cost, timeline, deposit
        schedule, HST and risks. Deterministic math, unknowns labelled — no scores, no guesses,
        and sold listings never appear here.
      </p>
      <p className={styles.msg}>
        Assumptions: {assumptionsLabel(assumptions)} Monthly purchase cost is mortgage principal +
        interest only; rent is the listed rent, exactly.
      </p>
      {sel.dropped > 0 && (
        <p className={`${styles.msg} ${styles.warn}`}>
          Only {DECISION_MAX} homes fit on one sheet — {sel.dropped} extra selection
          {sel.dropped === 1 ? ' was' : 's were'} left out.
        </p>
      )}

      <form method="get" className={styles.panel} aria-label="Your assumptions">
        <h2>Your assumptions</h2>
        {sel.precon.length > 0 && <input type="hidden" name="precon" value={sel.precon.join(',')} />}
        {sel.mls.length > 0 && <input type="hidden" name="mls" value={sel.mls.join(',')} />}
        {sel.rent.length > 0 && <input type="hidden" name="rent" value={sel.rent.join(',')} />}
        <div className={styles.formGrid}>
          <div>
            <label className={styles.label} htmlFor="down">Down payment %</label>
            <input className={styles.input} id="down" name="down" type="number" min="0" max="100" step="1" defaultValue={assumptions.downPct} />
          </div>
          <div>
            <label className={styles.label} htmlFor="rate">Mortgage rate % (example)</label>
            <input className={styles.input} id="rate" name="rate" type="number" min="0" max="30" step="0.01" defaultValue={assumptions.ratePct} />
          </div>
          <div>
            <label className={styles.label} htmlFor="amort">Amortization (years)</label>
            <input className={styles.input} id="amort" name="amort" type="number" min="1" max="40" step="1" defaultValue={assumptions.amortYears} />
          </div>
          <button className={styles.btn} type="submit">Recalculate</button>
        </div>
        <p className={styles.small}>
          Example assumptions only — not a live rate, lender quote or approval. Your actual rate,
          down payment and amortization depend on your lender and eligibility.
        </p>
      </form>

      {columns.length === 0 ? (
        <section className={styles.panel}>
          <h2>Nothing to compare yet</h2>
          <p>
            Search below and add up to {DECISION_MAX} homes — mix pre-construction projects, MLS®
            resale homes and rentals — or start from a live example with one of each.
          </p>
          <div className={styles.ctaRow}>
            <Link className={styles.btn} href="/decision?example=1">
              See a live 3-way example
            </Link>
            <Link className={styles.btnAlt} href="/directory">Browse pre-construction</Link>
            <Link className={styles.btnAlt} href="/mls">Browse resale</Link>
            <Link className={styles.btnAlt} href="/rentals">Browse rentals</Link>
          </div>
        </section>
      ) : (
        <div className={styles.cols}>
          {columns.map((c, i) => (
            <article className={styles.col} key={`${c.result.kind}-${c.result.title}-${i}`}>
              <span
                className={`${styles.kind} ${
                  c.result.kind === 'resale' ? styles.kindResale : c.result.kind === 'rental' ? styles.kindRental : ''
                }`}
              >
                {KIND_LABEL[c.result.kind]}
              </span>
              <h3>
                <Link href={c.result.href}>{c.result.title}</Link>
              </h3>
              <div className={styles.small}>{c.result.city ?? ''}</div>
              <div className={styles.price}>{c.result.priceLabel}</div>
              {c.result.attribution && <div className={styles.small}>{c.result.attribution}</div>}
              <div className={styles.row}>
                <b>Cash needed</b>
                <span className="big">{c.result.cashLabel}</span>
                <p>{c.result.cashDetail}</p>
              </div>
              <div className={styles.row}>
                <b>Monthly cost</b>
                <span className="big">{c.result.monthlyLabel}</span>
                <p>{c.result.monthlyDetail}</p>
              </div>
              <div className={styles.row}>
                <b>Timeline</b>
                <p>{c.result.timeline}</p>
              </div>
              <div className={styles.row}>
                <b>Deposit schedule</b>
                <ul>
                  {c.result.depositLines.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
              <div className={styles.row}>
                <b>HST</b>
                <p>{c.result.hstNote}</p>
              </div>
              <div className={styles.row}>
                <b>Risks / unknowns</b>
                <ul>
                  {c.result.risks.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className={styles.ctaRow}>
                {c.truthHref && (
                  <Link className={styles.btnAlt} href={c.truthHref}>
                    Truth Sheet
                  </Link>
                )}
                <Link className={styles.btnAlt} href={c.removeHref}>
                  Remove
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <section className={styles.panel} aria-label="Add a home">
        <h2>Add a home ({sel.total}/{DECISION_MAX})</h2>
        <p>
          Search a project name, city, address or MLS® number. Results stay in their own sections —
          pre-construction, resale and rentals are never mixed up.
        </p>
        <form method="get">
          {sel.precon.length > 0 && <input type="hidden" name="precon" value={sel.precon.join(',')} />}
          {sel.mls.length > 0 && <input type="hidden" name="mls" value={sel.mls.join(',')} />}
          {sel.rent.length > 0 && <input type="hidden" name="rent" value={sel.rent.join(',')} />}
          {!assumptions.isExample && (
            <>
              <input type="hidden" name="down" value={assumptions.downPct} />
              <input type="hidden" name="rate" value={assumptions.ratePct} />
              <input type="hidden" name="amort" value={assumptions.amortYears} />
            </>
          )}
          <div className={styles.formGrid}>
            <div>
              <label className={styles.label} htmlFor="q">Search</label>
              <input className={styles.input} id="q" name="q" defaultValue={q} placeholder="e.g. Brampton, project name, address" />
            </div>
            <button className={styles.btn} type="submit">Search all three</button>
          </div>
        </form>
        {q && (
          <>
            <h3>Pre-construction</h3>
            {pickPrecon.length === 0 && <p className={styles.small}>No projects match “{q}”.</p>}
            {pickPrecon.map((p) =>
              pickRow('precon', p.slug, p.title, [p.city, p.price_text ? formatPrice(p.price_text) : null].filter(Boolean).join(' · ')),
            )}
            <h3>MLS® resale</h3>
            {pickResale.length === 0 && <p className={styles.small}>No active resale homes match “{q}”.</p>}
            {pickResale.map((l) =>
              pickRow('resale', l.ListingKey, l.UnparsedAddress ?? 'Resale home', [l.City, fmtPrice(l.ListPrice), `Listed by ${l.ListOfficeName ?? 'listing brokerage'}`].filter(Boolean).join(' · ')),
            )}
            <h3>MLS® rentals</h3>
            {pickRental.length === 0 && <p className={styles.small}>No active rentals match “{q}”.</p>}
            {pickRental.map((l) =>
              pickRow('rental', l.ListingKey, l.UnparsedAddress ?? 'Rental home', [l.City, l.ListPrice ? `${fmtPrice(l.ListPrice)}/month` : null, `Listed by ${l.ListOfficeName ?? 'listing brokerage'}`].filter(Boolean).join(' · ')),
            )}
          </>
        )}
        <p className={styles.small}>
          Tip: this page is shareable — the homes and assumptions live in the URL. Send the link to
          your co-buyer and you both see the same sheet.
        </p>
      </section>

      <section className={styles.panel}>
        <h2>How to read this sheet</h2>
        <p>
          Cash needed is a known-cash floor, not a quote: down payment + land transfer tax (+ HST
          on top when a pre-construction price excludes it). Legal fees, levies beyond any cap,
          interim occupancy, property tax and condo fees are excluded and named as unknowns rather
          than estimated. Monthly purchase cost is mortgage principal + interest at the labelled
          example assumptions; rent is the listed rent. Confirm every Unknown with the builder,
          seller or landlord — and your lawyer — before you commit.
        </p>
        <div className={styles.ctaRow}>
          <a className={styles.btn} href="tel:+19058054955">Talk to Sales: 905-805-4955</a>
          <Link className={styles.btnAlt} href="/finance">Check your numbers</Link>
        </div>
      </section>
      <Disclaimer />
    </main>
  );
}
