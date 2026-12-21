import { describe, it, expect } from 'vitest';
import { fetchAllPages } from '../lib/crm-pagination';

// Regression (Dec 16, 2026): fetchCrmSnapshot capped crm_tasks at 500
// rows while the bulk assign had created 759 staggered tasks, so later
// tasks were invisible. fetchAllPages must walk past the first page.
function pager(total: number, calls: Array<[number, number]>) {
  return async (from: number, to: number) => {
    calls.push([from, to]);
    const rows = Array.from(
      { length: Math.max(0, Math.min(to + 1, total) - from) },
      (_, i) => ({ id: from + i }),
    );
    return { data: rows, error: null };
  };
}

describe('fetchAllPages', () => {
  it('fetches beyond one page until a short page (759 tasks at page size 500)', async () => {
    const calls: Array<[number, number]> = [];
    const { data, error } = await fetchAllPages(pager(759, calls), 500);
    expect(error).toBeNull();
    expect(data).toHaveLength(759);
    expect(data[758].id).toBe(758);
    expect(calls).toEqual([[0, 499], [500, 999]]);
  });

  it('stops after one short page', async () => {
    const calls: Array<[number, number]> = [];
    const { data, error } = await fetchAllPages(pager(782, calls), 1000);
    expect(error).toBeNull();
    expect(data).toHaveLength(782);
    expect(calls).toEqual([[0, 999]]);
  });

  it('handles an exact multiple of the page size with one empty page', async () => {
    const calls: Array<[number, number]> = [];
    const { data, error } = await fetchAllPages(pager(2000, calls), 1000);
    expect(error).toBeNull();
    expect(data).toHaveLength(2000);
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('returns the error and no partial data when a later page fails', async () => {
    let n = 0;
    const { data, error } = await fetchAllPages(async () => {
      n++;
      return n === 1
        ? { data: [{ id: 1 }, { id: 2 }], error: null }
        : { data: null, error: new Error('page 2 failed') };
    }, 2);
    expect(data).toEqual([]);
    expect((error as Error).message).toBe('page 2 failed');
  });

  it('errors instead of truncating when the runaway guard is hit', async () => {
    const calls: Array<[number, number]> = [];
    const { data, error } = await fetchAllPages(pager(10_000, calls), 100, 3);
    expect(data).toEqual([]);
    expect(error).toBeInstanceOf(Error);
    expect(calls).toHaveLength(3);
  });
});
