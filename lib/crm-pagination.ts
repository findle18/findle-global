// Paginated fetch for completeness-critical CRM lists (Dec 16, 2026).
//
// fetchCrmSnapshot used to cap crm_tasks at 500 rows and contacts /
// leads / consents at 1000. The Dec 16 bulk assign alone created 759
// staggered tasks, so every task past the cap was invisible and the
// Tasks counts / follow-up plan were silently wrong. This helper walks
// .range() pages until a short page comes back, so the full list loads
// no matter how large it grows. Callers must apply a deterministic
// .order() (with an id tiebreak) or pages can overlap / skip rows.
//
// All-or-nothing: any page error returns that error with no data, so
// callers keep their existing fail-soft / throw behaviour instead of
// silently rendering a truncated list as if it were complete.

export type PageResult<T> = { data: T[] | null; error: unknown };
export type PageFetcher<T> = (from: number, to: number) => PromiseLike<PageResult<T>>;

export const CRM_PAGE_SIZE = 1000;
// Runaway guard only: 100 pages = 100k rows at the default page size.
// Hitting it returns an error rather than a silently truncated list.
export const CRM_MAX_PAGES = 100;

export async function fetchAllPages<T>(
  fetchPage: PageFetcher<T>,
  pageSize: number = CRM_PAGE_SIZE,
  maxPages: number = CRM_MAX_PAGES,
): Promise<{ data: T[]; error: unknown }> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { data: [], error };
    const rows = data || [];
    all.push(...rows);
    if (rows.length < pageSize) return { data: all, error: null };
  }
  return {
    data: [],
    error: new Error(`CRM list exceeded ${maxPages * pageSize} rows; refusing to show a truncated list.`),
  };
}
