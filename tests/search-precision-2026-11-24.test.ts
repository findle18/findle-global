// Search precision pass (Nov 24, 2026 — Sam's change #1):
//  1. A project NAME asked as a phrase is a STRONG title match and its
//     answer stands alone; two stray shared words never are.
//  2. The Ask page anchors to the TOP of the new answer — it no longer
//     scrolls to the bottom of the page on every message.
//  3. The hero's suggested questions are a rotating pool, not 3 fixed
//     chips: windows cycle through the whole pool.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isStrongTitleMatch, STRONG_TITLE_SCORE } from '../lib/title-search';
import {
  SUGGESTED_QUESTIONS,
  SUGGESTED_WINDOW_SIZE,
  suggestedWindow,
} from '../lib/suggested-questions';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('isStrongTitleMatch — phrase names only', () => {
  it('a phrase score (>= 60) is strong; the bare threshold (2) is not', () => {
    expect(isStrongTitleMatch(100)).toBe(true); // "maya towns" phrase
    expect(isStrongTitleMatch(STRONG_TITLE_SCORE)).toBe(true); // one-word title
    expect(isStrongTitleMatch(2)).toBe(false); // two stray shared words
    expect(isStrongTitleMatch(1)).toBe(false);
    expect(isStrongTitleMatch(0)).toBe(false);
    expect(isStrongTitleMatch(null)).toBe(false);
    expect(isStrongTitleMatch(undefined)).toBe(false);
  });

  it('/api/ask composes strong matches from the named project alone', () => {
    const route = read('app/api/ask/route.ts');
    expect(route).toContain('isStrongTitleMatch');
    expect(route).toContain('strongRows');
    // Filter extras are skipped entirely when a strong match exists.
    expect(route).toContain('if (!strongRows.length)');
    // Place/criteria searches answer with the count + possible-match
    // caveat in text (cards below carry the names); the old topList
    // name-listing was dropped in the Dec answer-shape simplification.
    expect(route).toContain('to explore'); // `option(s) to explore` template
    expect(route).toContain('possible —');
    expect(route).not.toContain('topList');
  });
});

describe('Ask page anchoring — top of the answer, never the page bottom', () => {
  const page = read('app/ask/page.tsx');

  it('no longer scrolls a bottom anchor into view on message changes', () => {
    expect(page).not.toContain('bottomRef');
  });

  it('scrolls the newest assistant answer to the start of the view', () => {
    expect(page).toContain('ask-answer-');
    expect(page).toContain("block: 'start'");
    expect(page).toContain('scrollMarginTop');
  });
});

describe('suggested questions — a rotating pool', () => {
  it('the pool is meaningfully larger than one window', () => {
    expect(SUGGESTED_QUESTIONS.length).toBeGreaterThanOrEqual(18);
    expect(SUGGESTED_WINDOW_SIZE).toBe(3);
    expect(new Set(SUGGESTED_QUESTIONS).size).toBe(SUGGESTED_QUESTIONS.length);
  });

  it('covers cities, budgets, types, registrations, deposits and ranking angles', () => {
    const pool = SUGGESTED_QUESTIONS.join(' | ');
    for (const city of ['Oakville', 'Brampton', 'Mississauga', 'Vaughan', 'Ajax', 'Milton']) {
      expect(pool).toContain(city);
    }
    expect(pool).toMatch(/\$\d/); // a budget angle
    expect(pool.toLowerCase()).toContain('townhome');
    expect(pool.toLowerCase()).toContain('condo');
    expect(pool.toLowerCase()).toContain('registrations');
    expect(pool.toLowerCase()).toContain('deposit');
    expect(pool.toLowerCase()).toContain('cheapest');
    expect(pool.toLowerCase()).toContain('newest');
  });

  it('windows rotate through the pool and wrap without repeats inside a window', () => {
    const seen = new Set<string>();
    for (let offset = 0; offset < SUGGESTED_QUESTIONS.length; offset += SUGGESTED_WINDOW_SIZE) {
      const w = suggestedWindow(offset);
      expect(w.length).toBe(SUGGESTED_WINDOW_SIZE);
      expect(new Set(w).size).toBe(w.length);
      w.forEach((q) => seen.add(q));
    }
    expect(seen.size).toBe(SUGGESTED_QUESTIONS.length);
    expect(suggestedWindow(0)).toEqual(suggestedWindow(SUGGESTED_QUESTIONS.length));
  });

  it('the hero renders the pool and the client rotates it', () => {
    const hero = read('app/redesign-preview/components/Hero.tsx');
    expect(hero).toContain('SUGGESTED_QUESTIONS');
    expect(hero).toContain('data-suggested-questions');
    const client = read('app/redesign-preview/components/RedesignClient.tsx');
    expect(client).toContain('data-suggested-questions');
    expect(client).toContain('setInterval');
    // Rotated chips keep the data-q contract the click handler reads.
    expect(client).toContain('b.dataset.q = nextQ');
  });
});
