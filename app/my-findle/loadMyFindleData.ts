// Shared server loader for the My Findle experience (2026-11-27).
//
// The experience now lives at / (app/page.tsx) with /my-findle 308-
// redirecting there (next.config.ts). Both routes render from this one
// loader so the catalogue query cannot drift between them; the
// /my-findle page is a fallback that only serves if the redirect is
// ever removed. No metrics RPC here: the pilot-metrics section was
// stripped from the homepage, so the page no longer needs
// my_findle_preview_metrics.
import { supabase } from '../../lib/supabase';
import { getListingCount } from '../../lib/counts';
import { parsePriceCents, parsePriceBasis } from '../../lib/finance';
import { parseDepositLines } from '../../lib/deposits';
import { findOccupancyLines, verifiedSheetInfoFor } from '../../lib/help-me-choose';
import type { MyFindleProject, MyFindleUnit } from './MyFindleClient';

type RawListing = {
  id: string;
  slug: string | null;
  title: string | null;
  price_text: string | null;
  price_basis: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  image_url: string | null;
  city: string | null;
  developer: string | null;
  selling_status: string | null;
  deposit_list: string[] | null;
  highlights: string[] | null;
  incentives_list: string[] | null;
  latitude: number | null;
  longitude: number | null;
  geo_status: string | null;
};

const LISTING_COLUMNS =
  'id,slug,title,price_text,price_basis,beds_text,sqft_text,image_url,city,developer,selling_status,deposit_list,highlights,incentives_list,latitude,longitude,geo_status';

function financeBasis(raw: string | null, priceText: string | null): 'net' | 'inclusive' | 'exclusive' | 'unknown' {
  const v = (raw || '').toLowerCase();
  if (v === 'net' || v === 'net_of_rebate') return 'net';
  if (v === 'inclusive' || v === 'hst_included') return 'inclusive';
  if (v === 'exclusive' || v === 'hst_extra') return 'exclusive';
  return parsePriceBasis(priceText);
}

export async function loadMyFindleData(): Promise<{
  projects: MyFindleProject[];
  unitsByProject: Record<string, MyFindleUnit[]>;
  liveCount: number | null;
}> {
  const [listingsRes, unitsRes, schedulesRes, count] = await Promise.all([
    supabase.from('c21_portal_listings').select(LISTING_COLUMNS),
    supabase.from('project_units').select('id, project_id, unit_label, floor_plan_name, beds, baths, sqft_min, sqft_max, price_cents, price_basis, verification_state'),
    supabase.from('unit_deposit_schedules').select('id, unit_id, label, due_days, amount_cents, percent_of_price, sort'),
    getListingCount(),
  ]);

  const rows = (listingsRes.data ?? []) as RawListing[];
  const projects: MyFindleProject[] = rows.map((r) => {
    const parsed = parseDepositLines(r.deposit_list ?? []);
    return {
      id: r.id,
      slug: r.slug ?? '',
      title: r.title ?? 'Untitled project',
      priceText: r.price_text ?? null,
      priceCents: parsePriceCents(r.price_text),
      priceBasis: financeBasis(r.price_basis, r.price_text),
      bedsText: r.beds_text ?? null,
      sqftText: r.sqft_text ?? null,
      imageUrl: r.image_url ?? null,
      city: r.city ?? null,
      developer: r.developer ?? null,
      status: r.selling_status ?? null,
      occupancyLines: findOccupancyLines(r.highlights ?? [], r.incentives_list ?? []),
      // Map pins (homepage redesign, 2026-11-28): coordinates + geo
      // status ride along so the preview map can pin verified projects.
      // Unverified / missing rows stay in the list — never pinned.
      lat: typeof r.latitude === 'number' ? r.latitude : null,
      lng: typeof r.longitude === 'number' ? r.longitude : null,
      geoStatus: r.geo_status ?? null,
      depositPlans: parsed.plans.map((p) => ({
        label: p.label,
        total: p.total,
        totalText: p.totalText,
        instalments: p.instalments,
        summary: p.summary,
        note: p.note,
        kind: p.kind ?? 'schedule',
      })),
      sheetDate: verifiedSheetInfoFor(r.id)?.sheetDate ?? null,
    };
  });

  // Verified units (17) + their deposit schedules (15).
  const scheduleByUnit = new Map<string, { due_days?: number | null; amount_cents?: number | null; percent_of_price?: number | string | null; label?: string | null; sort?: number | null }[]>();
  for (const s of (schedulesRes.data ?? []) as any[]) {
    const arr = scheduleByUnit.get(s.unit_id) ?? [];
    arr.push(s);
    scheduleByUnit.set(s.unit_id, arr);
  }
  const unitsByProject: Record<string, MyFindleUnit[]> = {};
  for (const u of (unitsRes.data ?? []) as any[]) {
    const list = unitsByProject[u.project_id] ?? [];
    list.push({
      id: u.id,
      unitLabel: u.unit_label ?? u.floor_plan_name ?? 'Unit',
      floorPlanName: u.floor_plan_name ?? null,
      beds: u.beds ?? null,
      baths: u.baths ?? null,
      sqftMin: u.sqft_min ?? null,
      sqftMax: u.sqft_max ?? null,
      priceCents: typeof u.price_cents === 'number' ? u.price_cents : null,
      priceBasis: typeof u.price_basis === 'string' ? u.price_basis : null,
      verificationState: typeof u.verification_state === 'string' ? u.verification_state : null,
      deposits: (scheduleByUnit.get(u.id) ?? [])
        .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
        .map((s) => ({
          dueDays: typeof s.due_days === 'number' ? s.due_days : null,
          amountCents: typeof s.amount_cents === 'number' ? s.amount_cents : undefined,
          percentOfPrice:
            typeof s.percent_of_price === 'number' || typeof s.percent_of_price === 'string'
              ? Number(s.percent_of_price)
              : undefined,
          label: s.label ?? undefined,
        })),
    });
    unitsByProject[u.project_id] = list;
  }

  return { projects, unitsByProject, liveCount: count };
}
