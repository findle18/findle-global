// Phase 3 defect-fix round (2026-11-27) — regression tests for the six
// defects found by on-screen verification of the Phase 3 preview.
// Pure helpers only; no live provider calls. The chat-button wiring,
// document labels, freshness date, compare copy, compare entry point
// and bottom-sheet tightening are covered here.
import { describe, it, expect, vi } from 'vitest';

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: () => ({}) }),
}));

import { lastActionMessageIndex, type ChatNextAction } from '../lib/chat-guide';
import { documentLabel, datedBuilderDocument } from '../lib/format';
import {
  compareAddedNoticeText,
  queueCompareNotice,
  takeCompareNotice,
  DUPLICATE_COMPARE_NOTICE,
  COMPARE_NOTICE_KEY,
  type CompareNoticeStore,
} from '../lib/compare-notice';
import {
  compareAddedNotice,
  resolveCompareAdd,
  SAVE_SHEET_STYLE,
  type HomeChoice,
  type MyFindleProject,
  type MyFindleUnit,
} from '../app/my-findle/MyFindleClient';

const MAYA_UNIT_SOURCE =
  'LIV Communities Maya Unit 62 Spec Sheet, dated October 1, 2026 — $674,990 after applicable rebates, net of HST; Unit 62, 70 Fieldridge Crescent';

const meetingAction: ChatNextAction = {
  kind: 'meeting',
  label: 'Book a consultation',
  href: '/talk-to-sam?type=consultation&project=Rolling%20Woods',
  projectTitle: 'Rolling Woods',
};

describe('defect 1 — chat next-action button survives a follow-up question', () => {
  it('points at the cash answer when a qualification question follows it', () => {
    const messages = [
      { role: 'user', content: 'How much cash would I need before closing?' },
      { role: 'assistant', content: '$80,000 deposit…', nextAction: meetingAction },
      { role: 'assistant', content: 'Do you have an agent?' },
    ];
    expect(lastActionMessageIndex(messages)).toBe(1);
  });

  it('points at the last action when several answers carry one', () => {
    const linkAction: ChatNextAction = {
      kind: 'link',
      label: 'Get the full breakdown — Rolling Woods',
      href: '/finance/test-my-purchase?project=x',
    };
    const messages = [
      { role: 'assistant', content: 'First answer', nextAction: meetingAction },
      { role: 'assistant', content: 'Second answer', nextAction: linkAction },
    ];
    expect(lastActionMessageIndex(messages)).toBe(1);
  });

  it('returns -1 when no message carries an action (incl. kind none)', () => {
    expect(lastActionMessageIndex([])).toBe(-1);
    expect(
      lastActionMessageIndex([
        { role: 'assistant', content: 'Hi', nextAction: { kind: 'none', label: '' } },
        { role: 'assistant', content: 'Anything else?' },
      ]),
    ).toBe(-1);
  });
});

describe('defect 2 — document labels match their destinations', () => {
  it('a spec sheet that is a verified unit source is labelled "View floor plan"', () => {
    expect(
      documentLabel('https://livhere.ca/images/download/Maya-Unit-62-Spec-Sheet.pdf', 0, {
        unitSources: [MAYA_UNIT_SOURCE],
      }),
    ).toBe('View floor plan');
  });

  it('the same spec sheet keeps its filename label without unit sources', () => {
    expect(documentLabel('https://livhere.ca/images/download/Maya-Unit-62-Spec-Sheet.pdf', 0)).toBe(
      'Maya Unit 62 Spec Sheet',
    );
  });

  it('a floor-plan archive is a download, not a view', () => {
    expect(documentLabel('https://example.com/Floor-Plans.zip', 0)).toBe('Download floor plan');
  });

  it('a bare builder-site root opens the project summary', () => {
    expect(documentLabel('https://www.kingtoronto.com/', 0)).toBe('View project details');
  });

  it('a short filename stem never matches a unit source by accident', () => {
    expect(
      documentLabel('https://example.com/Plans.pdf', 0, { unitSources: [MAYA_UNIT_SOURCE] }),
    ).toBe('Plans');
  });
});

describe('defect 3 — freshness builder-document date agrees with the unit section', () => {
  it('extracts the dated document from the Maya Unit 62 source', () => {
    expect(
      datedBuilderDocument([{ unit_label: 'Unit 62 — The Poppy', source: MAYA_UNIT_SOURCE }]),
    ).toEqual({
      date: 'Oct 1, 2026',
      docName: 'LIV Communities Maya Unit 62 Spec Sheet',
      unitLabel: 'Unit 62 — The Poppy',
    });
  });

  it('returns null when no verified unit cites a dated document', () => {
    expect(datedBuilderDocument([])).toBeNull();
    expect(
      datedBuilderDocument([{ unit_label: 'Unit 1', source: 'Builder price list — no date on it' }]),
    ).toBeNull();
    expect(datedBuilderDocument([{ unit_label: 'Unit 1', source: null }])).toBeNull();
  });

  it('ignores an undated or unparseable "dated" phrase', () => {
    expect(
      datedBuilderDocument([
        { unit_label: 'Unit 1', source: 'Spec sheet, dated someday in 2026' },
      ]),
    ).toBeNull();
  });
});

describe('defect 4 — compare toast names what was added', () => {
  const planChoice = { key: 'p1:project', unitId: null } as unknown as HomeChoice;
  const unitChoice = { key: 'p1:u1', unitId: 'u1' } as unknown as HomeChoice;

  it('a project asks for a second project', () => {
    expect(compareAddedNotice(planChoice, [planChoice])).toBe(
      'Added to compare. Pick a second project to compare side by side.',
    );
  });

  it('a floor plan asks for a second floor plan', () => {
    expect(compareAddedNotice(unitChoice, [unitChoice])).toBe(
      'Added to compare. Pick a second floor plan to compare side by side.',
    );
  });

  it('a completed pair says it is ready', () => {
    expect(compareAddedNotice(unitChoice, [planChoice, unitChoice])).toBe(
      'Added to compare. Two floor plans ready — open Compare to view them side by side.',
    );
    expect(compareAddedNotice(planChoice, [unitChoice, planChoice])).toBe(
      'Added to compare. Two projects ready — open Compare to view them side by side.',
    );
  });
});

describe('defect 5 — a verified floor plan can be added to Compare', () => {
  const mayaProject = {
    id: 'maya-id',
    slug: 'maya-urban-towns-brampton',
    title: 'Maya Urban Towns',
    city: 'Brampton',
    priceCents: 59999000,
    priceBasis: 'unknown',
    occupancyLines: [],
    depositPlans: [],
    sheetDate: null,
  } as unknown as MyFindleProject;
  const unit62 = {
    id: 'unit-62-id',
    unitLabel: 'Unit 62 — The Poppy',
    floorPlanName: 'Poppy',
    beds: 3,
    baths: 2.5,
    sqftMin: 1686,
    sqftMax: 1686,
    priceCents: 67499000,
    priceBasis: 'net',
    verificationState: 'verified',
    deposits: [],
  } as unknown as MyFindleUnit;
  const unitsByProject = { 'maya-id': [unit62] };

  it('resolves the project + unit pair into a floor-plan choice', () => {
    const choice = resolveCompareAdd([mayaProject], unitsByProject, 'maya-id', 'unit-62-id');
    expect(choice).not.toBeNull();
    expect(choice?.unitId).toBe('unit-62-id');
    expect(choice?.unitLabel).toBe('Unit 62 — The Poppy');
    expect(choice?.priceCents).toBe(67499000);
  });

  it('returns null for ids that do not resolve — never an invented choice', () => {
    expect(resolveCompareAdd([mayaProject], unitsByProject, 'no-such-project', 'unit-62-id')).toBeNull();
    expect(resolveCompareAdd([mayaProject], unitsByProject, 'maya-id', 'no-such-unit')).toBeNull();
    expect(resolveCompareAdd([mayaProject], unitsByProject, null, 'unit-62-id')).toBeNull();
    expect(resolveCompareAdd([mayaProject], unitsByProject, 'maya-id', null)).toBeNull();
  });
});

// Round 2 — defect 4: the project toast must survive the navigation to
// /compare. Round 1 fixed the copy but the project add navigates away
// immediately (project-page button, directory / ask compare links), so no
// in-page toast could ever render. The add surface now queues the notice
// in sessionStorage and /compare takes it on arrival.
describe('defect 4 (round 2) — project toast survives navigation to /compare', () => {
  function memoryStore(seed: Record<string, string> = {}): {
    store: CompareNoticeStore;
    data: Record<string, string>;
  } {
    const data = { ...seed };
    return {
      data,
      store: {
        getItem: (k) => data[k] ?? null,
        setItem: (k, v) => {
          data[k] = v;
        },
        removeItem: (k) => {
          delete data[k];
        },
      },
    };
  }

  it('a first project asks for a second project', () => {
    expect(compareAddedNoticeText('project', 1)).toBe(
      'Added to compare. Pick a second project to compare side by side.',
    );
  });

  it('a second project says the pair is ready', () => {
    expect(compareAddedNoticeText('project', 2)).toBe(
      'Added to compare. Two projects ready — open Compare to view them side by side.',
    );
  });

  it('a floor plan still asks for a second floor plan (unchanged)', () => {
    expect(compareAddedNoticeText('floor plan', 1)).toBe(
      'Added to compare. Pick a second floor plan to compare side by side.',
    );
  });

  it('a duplicate add says it is already in the comparison', () => {
    expect(DUPLICATE_COMPARE_NOTICE).toBe('Already in your comparison.');
  });

  it('the in-page toast and the queued toast share the same copy', () => {
    const planChoice = { key: 'p1:project', unitId: null } as unknown as HomeChoice;
    const unitChoice = { key: 'p1:u1', unitId: 'u1' } as unknown as HomeChoice;
    expect(compareAddedNotice(planChoice, [planChoice])).toBe(compareAddedNoticeText('project', 1));
    expect(compareAddedNotice(unitChoice, [unitChoice])).toBe(
      compareAddedNoticeText('floor plan', 1),
    );
    expect(compareAddedNotice(planChoice, [unitChoice, planChoice])).toBe(
      compareAddedNoticeText('project', 2),
    );
  });

  it('queue then take returns the notice once, then nothing', () => {
    const { store } = memoryStore();
    queueCompareNotice('Added to compare. Pick a second project to compare side by side.', store);
    expect(takeCompareNotice(store)).toBe(
      'Added to compare. Pick a second project to compare side by side.',
    );
    expect(takeCompareNotice(store)).toBeNull();
  });

  it('a stale queued notice is dropped, never shown late', () => {
    const { store } = memoryStore({
      [COMPARE_NOTICE_KEY]: JSON.stringify({
        text: 'Added to compare. Pick a second project to compare side by side.',
        at: Date.now() - 6 * 60 * 1000,
      }),
    });
    expect(takeCompareNotice(store)).toBeNull();
  });

  it('a malformed or empty queued entry is dropped silently', () => {
    expect(takeCompareNotice(memoryStore().store)).toBeNull();
    const bad = memoryStore({ [COMPARE_NOTICE_KEY]: 'not-json{' });
    expect(takeCompareNotice(bad.store)).toBeNull();
    const noText = memoryStore({ [COMPARE_NOTICE_KEY]: JSON.stringify({ at: Date.now() }) });
    expect(takeCompareNotice(noText.store)).toBeNull();
  });
});

// Round 2 — defect 6: the save sheet must float inside the viewport.
// Round 1 capped maxHeight, but the dialog was still anchored flush at
// bottom: 0 with square bottom corners and no bottom border — at desktop
// width it read as white running off the viewport edge. A unit test cannot
// measure pixels, so it pins the style values that make the card float:
// a bottom inset, rounded bottom corners, and a max-height that leaves
// room for the top and bottom margins.
describe('defect 6 (round 2) — save sheet floats inside the viewport', () => {
  it('sits 16px above the viewport bottom instead of flush at 0', () => {
    expect(SAVE_SHEET_STYLE.bottom).toMatch(/^calc\(16px/);
  });

  it('has rounded bottom corners (not 16px 16px 0 0)', () => {
    expect(SAVE_SHEET_STYLE.borderRadius).toBe(16);
  });

  it('leaves room for the top and bottom margins when content is tall', () => {
    expect(SAVE_SHEET_STYLE.maxHeight).toBe('calc(100dvh - 32px)');
    expect(SAVE_SHEET_STYLE.overflowY).toBe('auto');
  });

  it('keeps a 16px side inset so it floats at narrow widths too', () => {
    expect(SAVE_SHEET_STYLE.left).toBe(16);
    expect(SAVE_SHEET_STYLE.right).toBe(16);
  });
});
