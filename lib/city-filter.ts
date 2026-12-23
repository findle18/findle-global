// City-page ?status= / ?show= filter parsing (cache fix, Dec 22, 2026).
//
// These params used to be read from server `searchParams` in
// app/cities/[city]/page.tsx, which opted the whole city route into
// dynamic rendering (private, no-store) despite `revalidate = 300`.
// They are now parsed on the client by
// app/futuristic-city/CityProjectGrid.tsx so the bare city URL — the
// canonical — is ISR-cached. Behaviour is unchanged: only the
// directory's status values are recognised, anything else is ignored,
// and ?show=all expands the grid past the 12-card cap.
export const CITY_STATUS_LABELS: Record<string, string> = {
  selling: 'Selling',
  'coming-soon': 'Coming soon',
  registration: 'Registration',
  'sold-out': 'Sold out',
  'on-hold': 'On hold',
  cancelled: 'Cancelled',
};

export function parseCityStatus(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const norm = raw.trim().toLowerCase().replace(/\s+/g, '-');
  return CITY_STATUS_LABELS[norm] ? norm : null;
}

export function parseCityShowAll(raw: string | null | undefined): boolean {
  return raw === 'all';
}
