import { supabase } from '../../lib/supabase';

// Builder delivery history — completed communities a buyer can visit
// (2026-11-27, "Let builders find me" supporting view).
//
// Rows come ONLY from public.builder_communities — verified records Sam
// supplies (community name, visitable street address, home types,
// documented completion date, units delivered, source + date checked).
// Until Sam supplies at least one verified row for a builder, this
// section renders an explicit empty state — never a fabricated list.
// "Sold Out" on a listing is NOT delivery and is never shown here.

interface Community {
  id: string;
  name: string;
  address_text: string;
  city: string | null;
  home_types: string[];
  completion_date: string | null;
  units_delivered: number | null;
  source: string;
  source_checked_at: string | null;
}

export default async function BuilderDeliveryHistory({ builderName }: { builderName: string }) {
  // Developer pages match listings by the same cleanString()
  // normalisation (app/developers/*/page.tsx) — builder names in the
  // metadata titles don't always equal the builders-table name, so
  // match the same way instead of an exact ilike.
  const clean = (s: string) =>
    s.toLowerCase().replace(/-(homes|developments|inc|ltd|corporation)|(homes|developments|inc|ltd|corporation)/g, '').replace(/[^a-z0-9]/g, '');
  const target = clean(builderName);
  const { data: builders } = await supabase.from('builders').select('id, name').limit(500);
  const builder = ((builders ?? []) as { id: string; name: string }[]).find(
    (b) => clean(b.name).includes(target) || target.includes(clean(b.name)),
  );
  let communities: Community[] = [];
  if (builder) {
    const { data } = await supabase
      .from('builder_communities')
      .select('id, name, address_text, city, home_types, completion_date, units_delivered, source, source_checked_at')
      .eq('builder_id', builder.id)
      .order('completion_date', { ascending: false, nullsFirst: false });
    communities = (data ?? []) as Community[];
  }

  return (
    <section className="mt-20 border-t border-[#263C6D] pt-12">
      <h2 className="text-2xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-3">
        Completed communities you can visit
      </h2>
      {communities.length === 0 ? (
        <p className="text-sm text-[#D9D9D9] max-w-2xl leading-6">
          No completed communities published for {builderName} yet. Findle lists a completed
          community here only with a documented completion date and a source — ask Sales if you
          want to visit one of their finished neighbourhoods.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {communities.map((c) => (
            <div key={c.id} className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF]">{c.name}</h3>
              <p className="text-sm text-[#D9D9D9] mt-1">{c.address_text}{c.city ? `, ${c.city}` : ''}</p>
              {c.home_types.length > 0 && <p className="text-sm text-[#D9D9D9] mt-1">{c.home_types.join(', ')}</p>}
              <p className="text-sm text-[#D9D9D9] mt-2">
                Completed: {c.completion_date ?? 'date not published'}
                {c.units_delivered !== null ? ` · ${c.units_delivered} homes delivered` : ''}
              </p>
              <p className="text-xs text-[#9A9CA8] mt-2">
                Source: {c.source}{c.source_checked_at ? ` · checked ${c.source_checked_at}` : ''}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
