'use client';

// Shortlist cards + working Save / Compare (device-local stores shared
// with directory/Ask/My Move). Nothing is submitted from here: "Ask to
// confirm" only opens the request form, prefilled with the project.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  addSavedAcrossStores,
  canonicalSavedKey,
  readSavedIds,
  removeSavedAcrossStores,
} from '../../lib/saved-homes';
import {
  COMPARE_MAX,
  compareEntryKey,
  compareIdsOf,
  loadCompareEntries,
  toggleCompareEntry,
  writeCompareEntries,
  type CompareEntry,
} from '../../lib/compare-store';
import { compareUrl } from '../../lib/project-resolver';
import {
  GUIDED_SORTS,
  saveGuidedJourney,
  sortByGuidedMode,
  type GuidedIntent,
  type GuidedSortMode,
} from '../../lib/guided-flow';
import type { DetailStatusLabel, MatchGroup } from '../../lib/project-matching';
import { announceGuestSave } from '../../lib/signup-funnel';

export interface ShortlistCard {
  id: string;
  slug: string | null;
  title: string;
  cityLabel: string;
  builderLabel: string | null;
  statusLabel: string;
  imageUrl: string | null;
  projectHref: string;
  priceLabel: string;
  priceBasisLabel: string | null;
  bedsLabel: string | null;
  sqftLabel: string | null;
  depositLabel: string | null;
  occupancyLabel: string | null;
  verdict: 'confirmed' | 'possible' | 'alternative';
  group: MatchGroup;
  badgeLabel: string;
  detailLabel: DetailStatusLabel;
  reasons: string[];
  unknowns: string[];
  misses: string[];
  startingPrice: number | null;
  depositTotal: number | null;
  occupancyKey: number | null;
  verifiedAt: string | null;
  askHref: string;
}

function Card({
  card,
  saved,
  compared,
  compareFull,
  onToggleSave,
  onToggleCompare,
}: {
  card: ShortlistCard;
  saved: boolean;
  compared: boolean;
  compareFull: boolean;
  onToggleSave: () => void;
  onToggleCompare: () => void;
}) {
  return (
    <article className="gf-project">
      {card.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img decoding="async" className="gf-project-img" src={card.imageUrl} alt="" loading="lazy" />
      ) : null}
      <div className="gf-project-body">
        <div className="gf-badges">
          <span className={`gf-badge gf-${card.verdict}`}>{card.badgeLabel}</span>
          <span className="gf-badge">{card.statusLabel}</span>
          <span className="gf-badge">{card.detailLabel}</span>
        </div>
        <h3>{card.title}</h3>
        <p className="gf-project-meta">
          {card.cityLabel}
          {card.builderLabel ? ` · ${card.builderLabel}` : ''}
          {card.bedsLabel ? ` · ${card.bedsLabel}` : ''}
          {card.sqftLabel ? ` · ${card.sqftLabel}` : ''}
        </p>
        <p className="gf-price">
          {card.priceLabel}
          <small>
            {card.priceBasisLabel
              ? `Project starting price · ${card.priceBasisLabel}`
              : 'Project starting price · price basis not published'}
          </small>
        </p>
        <ul className="gf-facts">
          <li>
            <b>Deposits:</b>{' '}
            {card.depositLabel ?? 'Not published — confirm with the builder'}
          </li>
          <li>
            <b>Occupancy:</b>{' '}
            {card.occupancyLabel ?? 'Not published — confirm with the builder'}
          </li>
        </ul>
        {card.reasons.length ? (
          <details><summary>Why it matches</summary>
            <ul className="gf-why">{card.reasons.map((r) => (<li key={r}>{r}</li>))}</ul>
          </details>
        ) : null}
        {card.misses.length ? (
          <p className="gf-unknown">
            <b>Does not meet:</b> {card.misses.join(' ')}
          </p>
        ) : null}
        {card.unknowns.length ? (
          <p className="gf-unknown">
            <b>Needs confirmation:</b> {card.unknowns.join(' ')}{' '}
            <Link href={card.askHref}>Ask Findle to confirm</Link> — nothing is sent
            until you submit that form.
          </p>
        ) : null}
        <div className="gf-actions">
          <Link className="gf-action" href={card.projectHref}>
            View home
          </Link>
          <button
            type="button"
            className="gf-action"
            aria-pressed={saved}
            onClick={onToggleSave}
          >
            {saved ? 'Saved ✓' : 'Save'}
          </button>
          <button
            type="button"
            className="gf-action"
            aria-pressed={compared}
            disabled={!compared && compareFull}
            title={
              !compared && compareFull
                ? `Compare holds up to ${COMPARE_MAX} projects — remove one first`
                : undefined
            }
            onClick={onToggleCompare}
          >
            {compared ? 'In compare ✓' : 'Compare'}
          </button>
          <Link
            className="gf-action gf-primary"
            href={`/finance/test-my-purchase?project=${encodeURIComponent(card.id)}`}
          >
            Check my costs
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function ShortlistClient({
  intent,
  confirmed,
  possible,
  alternatives = [],
  hasCriteria,
}: {
  intent: GuidedIntent;
  confirmed: ShortlistCard[];
  possible: ShortlistCard[];
  alternatives?: ShortlistCard[];
  hasCriteria: boolean;
}) {
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [compare, setCompare] = useState<CompareEntry[]>([]);
  const [notice, setNotice] = useState('');
  const [sortMode, setSortMode] = useState<GuidedSortMode>('best-match');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSavedIds(readSavedIds(window.localStorage));
      setCompare(loadCompareEntries());
      saveGuidedJourney(window.localStorage, intent, 'shortlist');
    } catch {}
    // Intent is fixed for this page load (it lives in the URL).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSave = (card: ShortlistCard) => {
    try {
      if (savedIds.has(canonicalSavedKey(card.id))) {
        removeSavedAcrossStores(window.localStorage, card.id);
        setNotice(`${card.title} removed from saved homes on this device.`);
      } else {
        addSavedAcrossStores(window.localStorage, {
          id: `local-${card.id}`,
          listing_id: card.id,
          listing_title: card.title,
          source: 'guided-shortlist',
          created_at: new Date().toISOString(),
          slug: card.slug,
          image_url: card.imageUrl,
          city: card.cityLabel,
          status: card.statusLabel,
          price_text: card.priceLabel,
          price_basis_label: card.priceBasisLabel,
        });
        setNotice(`${card.title} saved on this device.`);
        announceGuestSave('shortlist');
      }
      setSavedIds(readSavedIds(window.localStorage));
    } catch {
      setNotice('Saving is unavailable in this browser right now.');
    }
  };

  const toggleCompare = (card: ShortlistCard) => {
    const next = toggleCompareEntry(loadCompareEntries(), {
      id: card.id,
      title: card.title,
    });
    writeCompareEntries(next);
    setCompare(next);
    setNotice(
      next.some((e) => compareEntryKey(e.id) === compareEntryKey(card.id))
        ? `${card.title} added to compare (${next.length} of ${COMPARE_MAX}).`
        : `${card.title} removed from compare.`,
    );
  };

  const renderCards = (cards: ShortlistCard[]) => (
    <div className="gf-cards">
      {cards.map((card) => (
        <Card
          key={card.id}
          card={card}
          saved={savedIds.has(canonicalSavedKey(card.id))}
          compared={compare.some(
            (e) => compareEntryKey(e.id) === compareEntryKey(card.id),
          )}
          compareFull={compare.length >= COMPARE_MAX}
          onToggleSave={() => toggleSave(card)}
          onToggleCompare={() => toggleCompare(card)}
        />
      ))}
    </div>
  );

  const sortCards = (cards: ShortlistCard[]) =>
    sortByGuidedMode(cards, sortMode, (c) => ({
      price: c.startingPrice,
      deposit: c.depositTotal,
      occupancyKey: c.occupancyKey,
      verifiedAt: c.verifiedAt,
    }));
  // Groups in evidence order; a sort never mixes groups. Top 3 first
  // across the whole result set, then "View all".
  const groups: { key: MatchGroup; title: string; note: string; cards: ShortlistCard[] }[] = ([
    {
      key: 'confirmed-unit',
      title: 'Confirmed unit matches',
      note: 'A single published unit proves bedrooms, type and price together.',
      cards: sortCards(confirmed.filter((c) => c.group === 'confirmed-unit')),
    },
    {
      key: 'matching-project',
      title: hasCriteria ? 'Matching projects' : 'Best-documented projects',
      note: hasCriteria
        ? 'Every answer you gave matches the published project data. A starting price is still the project’s lowest published price — confirm the exact model before you decide.'
        : 'Ranked by how much each builder has actually published — price, deposits, occupancy. Add your answers above to make this personal.',
      cards: sortCards(confirmed.filter((c) => c.group !== 'confirmed-unit')),
    },
    {
      key: 'possible',
      title: 'Possible matches',
      note: 'These fit everything that is published, but at least one answer can’t be verified yet. They are never mixed into matching projects.',
      cards: sortCards(possible),
    },
    {
      key: 'alternative',
      title: 'Alternatives',
      note: 'Nothing matched every answer, so these are shown only as alternatives — each card names the requirement it does not meet. Your answers above were not changed.',
      cards: sortCards(alternatives),
    },
  ] as { key: MatchGroup; title: string; note: string; cards: ShortlistCard[] }[]).filter((g) => g.cards.length > 0);
  const totalCards = groups.reduce((n, g) => n + g.cards.length, 0);
  let remaining = expanded ? Number.POSITIVE_INFINITY : 3;
  const visibleGroups = groups.map((g) => {
    const take = Math.max(0, Math.min(g.cards.length, remaining));
    remaining -= take;
    return { ...g, visible: g.cards.slice(0, take) };
  });

  return (
    <>
      <p aria-live="polite" className="gf-section-note">
        {notice}
      </p>
      {totalCards > 1 ? (
        <p className="gf-section-note">
          <label htmlFor="gf-sort">Sort results: </label>
          <select
            id="gf-sort"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as GuidedSortMode)}
          >
            {GUIDED_SORTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </p>
      ) : null}
      {visibleGroups.map((g) =>
        g.visible.length ? (
          <section key={g.key} aria-labelledby={`gf-${g.key}-title`}>
            <h2 id={`gf-${g.key}-title`}>
              {g.title} ({g.cards.length})
            </h2>
            <p className="gf-section-note">{g.note}</p>
            {renderCards(g.visible)}
          </section>
        ) : null,
      )}
      {totalCards > 3 ? (
        <p className="gf-section-note" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="gf-action"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Show top 3 only' : `View all ${totalCards} results`}
          </button>
        </p>
      ) : null}
      {compare.length ? (
        <div className="gf-compare-bar">
          <span>
            {compare.length} of {COMPARE_MAX} in compare
            {compare.length === 1 ? ' — add one more to compare side by side' : ''}
          </span>
          <Link href={compareUrl(compareIdsOf(compare))}>Open comparison →</Link>
        </div>
      ) : null}
    </>
  );
}
