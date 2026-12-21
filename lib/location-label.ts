// lib/location-label.ts — PR2: never "Brampton · Brampton".
export function locationLabel(
  neighborhood: string | null | undefined,
  city: string | null | undefined,
): string {
  const n = (neighborhood ?? '').trim();
  const c = (city ?? '').trim();
  if (n && c && n.toLowerCase() !== c.toLowerCase()) return `${n} · ${c}`;
  return n || c || 'Ontario';
}
