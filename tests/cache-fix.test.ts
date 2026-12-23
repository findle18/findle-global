import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCityShowAll, parseCityStatus } from '../lib/city-filter';

const read = (p: string) => readFileSync(p, 'utf8');
const code = (p: string) =>
  read(p)
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n');

describe('cache fix: on-demand ISR for project/city', () => {
  it('project page: revalidate 300 + generateStaticParams [] (no server searchParams/cookies)', () => {
    const s = code('app/projects/[slug]/page.tsx');
    expect(s).toContain('export const revalidate = 300');
    expect(s).toMatch(/export function generateStaticParams\(\) \{\s*return \[\];/);
    expect(s).not.toContain('await searchParams');
    expect(s).not.toContain('cookies(');
    expect(s).not.toContain('headers(');
  });

  it('city page: revalidate 300 + generateStaticParams [], filter not read server-side', () => {
    const s = code('app/cities/[city]/page.tsx');
    expect(s).toContain('export const revalidate = 300');
    expect(s).toMatch(/export function generateStaticParams\(\) \{\s*return \[\];/);
    expect(s).not.toContain('searchParams');
    expect(s).not.toContain('statusFilter');
    // Canonical stays the bare city URL.
    expect(s).toContain('alternates: { canonical: `https://www.findle.global/cities/${data.slug}` }');
  });

  it('city grid is a client island reading params inside Suspense', () => {
    const s = read('app/futuristic-city/CityProjectGrid.tsx');
    expect(s.startsWith("'use client';")).toBe(true);
    expect(s).toContain('useSearchParams');
    expect(s).toContain('<Suspense fallback={null}>');
    expect(read('app/futuristic-city/FuturisticCity.tsx')).toContain('<CityProjectGrid');
  });

  it('status parsing preserves prior behaviour', () => {
    expect(parseCityStatus('selling')).toBe('selling');
    expect(parseCityStatus('Coming Soon')).toBe('coming-soon');
    expect(parseCityStatus(' SOLD-OUT ')).toBe('sold-out');
    expect(parseCityStatus('bogus')).toBeNull();
    expect(parseCityStatus(null)).toBeNull();
    expect(parseCityStatus(undefined)).toBeNull();
    expect(parseCityStatus('')).toBeNull();
  });

  it('show parsing preserves prior behaviour', () => {
    expect(parseCityShowAll('all')).toBe(true);
    expect(parseCityShowAll('ALL')).toBe(false);
    expect(parseCityShowAll(null)).toBe(false);
  });
});
