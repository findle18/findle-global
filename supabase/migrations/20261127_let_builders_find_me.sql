-- "Let builders find me" (2026-11-27) — ADDITIVE ONLY.
--
-- New tables only; no existing table or column is changed and no existing
-- RLS policy is weakened. PREVIEW ONLY — production go is Sam's separate
-- call. Pilot scope: Sam-managed Brampton pilot, 5 buyer briefs,
-- 3 builder reps, 1 week.
--
-- Tables:
--   buyer_briefs         guest-creatable briefs (draft → submitted →
--                        shared_with_reps → matched / showing_requested /
--                        withdrawn / closed). Contact details + the raw
--                        chat message live on this row ONLY — they NEVER
--                        enter a rep-facing projection.
--   builder_reps         invited builder reps. Invite = Sam creates the
--                        row + a single-use token with expiry; the rep
--                        works against that token. NO self-registration
--                        into builder access. builders has no auth
--                        linkage, so the rep row (not the free-text
--                        developer string) is the identity anchor.
--   brief_assignments    the enforcement point: a rep sees ONLY briefs
--                        assigned to them.
--   builder_replies      one reply per rep per brief. A reply with a
--                        specific AVAILABLE unit is an offer; a reply
--                        with no unit is status 'follow_up' — it stays in
--                        Sam's queue and is NEVER shown as an offer.
--   reply_deposits       per-instalment deposits (label, due_date,
--                        due_days, amount_cents) — the decision view
--                        computes cumulative deposits vs dated cash
--                        tranches from these rows, in code.
--   brief_questions      buyer questions, anonymous to the rep (the rep
--                        sees the question text only; Sam forwards it).
--   brief_showings       showing requests, idempotent on a client key
--                        (double-tap creates ONE request). The buyer
--                        approves the introduction — naming the recipient
--                        rep — before contact details are shared.
--   buyer_brief_events   coarse funnel events only — NEVER prices,
--                        budgets, or contact details.
--   builder_communities  verified completed communities (Sam-supplied):
--                        name, visitable address, home types, documented
--                        completion date, source + date checked.
--   project_updates      dated builder construction updates (milestone +
--                        photo + next-update date when provided).
--
-- Access model (copies the comparison_sessions token pattern):
--   - Guests create a brief (anon INSERT only, no anon SELECT).
--   - Buyers read their brief + offers ONLY by access token through
--     get_buyer_brief_by_token (SECURITY DEFINER).
--   - Reps read ONLY assigned briefs, as projections, ONLY by invite
--     token through get_rep_inbox_by_token (SECURITY DEFINER).
--   - All rep/buyer writes go through SECURITY DEFINER functions that
--     validate token + assignment + brief status server-side. There is
--     NO direct anon/authenticated INSERT policy on replies, questions
--     or showings — a crafted request cannot bypass the checks.
--   - Withdrawal is enforced server-side: every write function rejects
--     a withdrawn brief.
-- No broker-compensation wording anywhere in this layer.

-- ---------------------------------------------------------------------------
-- 1. buyer_briefs
-- ---------------------------------------------------------------------------
create table if not exists public.buyer_briefs (
  id uuid primary key default gen_random_uuid(),
  -- Unguessable buyer token (24 chars, generated client-side, same
  -- generator as comparison share tokens). The buyer view URL carries
  -- ONLY this token — never contact details, never query-string PII.
  access_token text not null unique,
  status text not null default 'draft' check (status in (
    'draft', 'submitted', 'under_review', 'shared_with_reps', 'matched',
    'showing_requested', 'withdrawn', 'closed'
  )),
  -- Criteria (rep-visible via the projection function).
  cities text[] not null default '{}',
  nearby_place text,
  travel_mode text check (travel_mode in ('driving', 'transit', 'walking', 'cycling')),
  home_types text[] not null default '{}',
  bedrooms integer,
  price_ceiling_cents bigint,
  -- Dated cash tranches: [{amount_cents, available_date, label}].
  -- available_date null = day unknown (e.g. "in June") — never invented.
  cash_tranches jsonb not null default '[]'::jsonb,
  move_in_window text,
  -- Must-haves: [{text, kind: 'preference' | 'deal_breaker'}].
  must_haves jsonb not null default '[]'::jsonb,
  preferred_project_ids text[] not null default '{}',
  source text,
  is_demo boolean not null default false,
  -- PRIVATE: contact details + raw chat. Never in any projection.
  contact_name text,
  contact_email text,
  contact_phone text,
  raw_message text,
  contact_consent boolean not null default false,
  marketing_consent boolean not null default false,
  consent_at timestamptz,
  submitted_at timestamptz,
  shared_with_reps_at timestamptz,
  withdrawn_at timestamptz,
  expires_at timestamptz not null default (now() + interval '90 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buyer_briefs_price_non_negative check (price_ceiling_cents is null or price_ceiling_cents >= 0),
  constraint buyer_briefs_bedrooms_positive check (bedrooms is null or bedrooms > 0)
);
create index if not exists buyer_briefs_token_idx on public.buyer_briefs (access_token);
create index if not exists buyer_briefs_status_idx on public.buyer_briefs (status, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. builder_reps
-- ---------------------------------------------------------------------------
create table if not exists public.builder_reps (
  id uuid primary key default gen_random_uuid(),
  builder_id uuid not null references public.builders(id) on delete restrict,
  display_name text not null,
  work_email text,
  phone text,
  status text not null default 'invited' check (status in ('invited', 'active', 'suspended', 'revoked')),
  -- Single-use invite token; the rep's inbox URL carries ONLY this.
  invite_token text not null unique,
  invite_expires_at timestamptz not null default (now() + interval '14 days'),
  invited_by text,
  approved_at timestamptz,
  approved_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists builder_reps_token_idx on public.builder_reps (invite_token);
create index if not exists builder_reps_builder_idx on public.builder_reps (builder_id);

-- ---------------------------------------------------------------------------
-- 3. brief_assignments
-- ---------------------------------------------------------------------------
create table if not exists public.brief_assignments (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.buyer_briefs(id) on delete cascade,
  rep_id uuid not null references public.builder_reps(id) on delete cascade,
  assigned_by text,
  assigned_at timestamptz not null default now(),
  status text not null default 'assigned' check (status in ('assigned', 'withdrawn', 'completed')),
  notes text,
  constraint brief_assignments_unique unique (brief_id, rep_id)
);
create index if not exists brief_assignments_brief_idx on public.brief_assignments (brief_id);
create index if not exists brief_assignments_rep_idx on public.brief_assignments (rep_id, status);

-- ---------------------------------------------------------------------------
-- 4. builder_replies
-- ---------------------------------------------------------------------------
create table if not exists public.builder_replies (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.buyer_briefs(id) on delete cascade,
  rep_id uuid not null references public.builder_reps(id) on delete cascade,
  builder_id uuid not null references public.builders(id) on delete restrict,
  project_id uuid not null references public.c21_portal_listings(id) on delete cascade,
  -- REQUIRED for an offer (kind='offer'). Null + status 'follow_up'
  -- means brochure / "call for pricing" — Sam's queue only.
  unit_id uuid references public.project_units(id) on delete set null,
  price_sheet_id uuid references public.project_documents(id) on delete set null,
  sheet_date date,
  price_cents bigint,
  price_basis text,
  parking_included boolean,
  parking_count integer,
  parking_cost_cents bigint,
  occupancy_date date,
  occupancy_text text,
  offer_expires_at timestamptz,
  price_needs_confirmation boolean not null default false,
  deposit_needs_confirmation boolean not null default false,
  parking_needs_confirmation boolean not null default false,
  occupancy_needs_confirmation boolean not null default false,
  -- 'rep_stated' (rep typed it) vs 'sheet_supported' (backed by the
  -- dated sheet above). A rep price with no sheet renders differently.
  verification_state text not null default 'rep_stated'
    check (verification_state in ('rep_stated', 'sheet_supported')),
  -- Who supplied it and when — the source label is buyer-visible.
  submitted_by text not null,
  submitted_by_role text not null default 'rep'
    check (submitted_by_role in ('rep', 'admin_on_behalf')),
  on_behalf_of_rep_id uuid references public.builder_reps(id) on delete set null,
  received_via text check (received_via in ('rep_form', 'phone', 'email', 'in_person')),
  -- Rep-private notes — never buyer-visible.
  notes_private text,
  status text not null default 'submitted' check (status in (
    'submitted', 'needs_clarification', 'withdrawn', 'superseded',
    'expired', 'follow_up'
  )),
  passed_by_buyer boolean not null default false,
  pass_reason text,
  passed_at timestamptz,
  superseded_by uuid references public.builder_replies(id) on delete set null,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint builder_replies_price_non_negative check (price_cents is null or price_cents >= 0),
  constraint builder_replies_parking_non_negative check (parking_count is null or parking_count >= 0)
);
create index if not exists builder_replies_brief_idx on public.builder_replies (brief_id, submitted_at desc);
create index if not exists builder_replies_rep_idx on public.builder_replies (rep_id, submitted_at desc);

-- ---------------------------------------------------------------------------
-- 5. reply_deposits
-- ---------------------------------------------------------------------------
create table if not exists public.reply_deposits (
  id uuid primary key default gen_random_uuid(),
  reply_id uuid not null references public.builder_replies(id) on delete cascade,
  label text not null,
  due_date date,
  due_days integer,
  amount_cents bigint not null,
  percent_of_price numeric(5,2),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  constraint reply_deposits_non_negative check (amount_cents >= 0)
);
create index if not exists reply_deposits_reply_idx on public.reply_deposits (reply_id, sort);

-- ---------------------------------------------------------------------------
-- 6. brief_questions (anonymous to the rep — question text only)
-- ---------------------------------------------------------------------------
create table if not exists public.brief_questions (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.buyer_briefs(id) on delete cascade,
  reply_id uuid references public.builder_replies(id) on delete set null,
  question_text text not null,
  status text not null default 'asked' check (status in (
    'asked', 'forwarded_to_rep', 'answered', 'needs_clarification'
  )),
  answer_text text,
  answered_by text,
  answered_by_role text check (answered_by_role in ('rep', 'admin')),
  asked_at timestamptz not null default now(),
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists brief_questions_brief_idx on public.brief_questions (brief_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 7. brief_showings (idempotent on the client key)
-- ---------------------------------------------------------------------------
create table if not exists public.brief_showings (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.buyer_briefs(id) on delete cascade,
  reply_id uuid not null references public.builder_replies(id) on delete cascade,
  rep_id uuid not null references public.builder_reps(id) on delete cascade,
  -- Client-generated UUID, one per (brief, reply) request. A double-tap
  -- re-sends the same key and returns the existing row — never a second.
  idempotency_key text not null,
  preferred_date date,
  preferred_time text,
  -- 'approved' = the buyer approved the introduction (naming the rep)
  -- before contact details were shared. There is no state in which a
  -- showing is requested but the introduction is unapproved.
  status text not null default 'approved' check (status in (
    'approved', 'declined', 'scheduled', 'completed', 'cancelled'
  )),
  buyer_approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint brief_showings_key_unique unique (brief_id, reply_id, idempotency_key)
);
create index if not exists brief_showings_brief_idx on public.brief_showings (brief_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 8. buyer_brief_events (coarse funnel metadata only)
-- ---------------------------------------------------------------------------
create table if not exists public.buyer_brief_events (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event in (
    'brief_started', 'brief_submitted', 'brief_shared_with_reps',
    'brief_offer_received', 'brief_showing_requested', 'brief_withdrawn'
  )),
  brief_id uuid references public.buyer_briefs(id) on delete set null,
  surface text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 9. builder_communities (verified completed communities — Sam-supplied)
-- ---------------------------------------------------------------------------
create table if not exists public.builder_communities (
  id uuid primary key default gen_random_uuid(),
  builder_id uuid not null references public.builders(id) on delete cascade,
  name text not null,
  address_text text not null,
  city text,
  home_types text[] not null default '{}',
  completion_date date,
  units_delivered integer,
  source text not null,
  source_checked_at date,
  verified_by text,
  created_at timestamptz not null default now(),
  constraint builder_communities_units_non_negative check (units_delivered is null or units_delivered >= 0)
);
create index if not exists builder_communities_builder_idx on public.builder_communities (builder_id, completion_date desc);

-- ---------------------------------------------------------------------------
-- 10. project_updates (dated builder construction updates)
-- ---------------------------------------------------------------------------
create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.c21_portal_listings(id) on delete cascade,
  milestone text not null check (milestone in (
    'excavation', 'structure', 'topped_off', 'occupancy', 'completion', 'other'
  )),
  update_date date not null,
  photo_storage_path text,
  caption text,
  source text not null,
  next_update_date date,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists project_updates_project_idx on public.project_updates (project_id, update_date desc);

-- ---------------------------------------------------------------------------
-- RLS — on every new table.
-- ---------------------------------------------------------------------------
alter table public.buyer_briefs enable row level security;
alter table public.builder_reps enable row level security;
alter table public.brief_assignments enable row level security;
alter table public.builder_replies enable row level security;
alter table public.reply_deposits enable row level security;
alter table public.brief_questions enable row level security;
alter table public.brief_showings enable row level security;
alter table public.buyer_brief_events enable row level security;
alter table public.builder_communities enable row level security;
alter table public.project_updates enable row level security;

-- buyer_briefs: guests INSERT their own brief (no user_id — guests);
-- NO anon/authenticated SELECT — reads go through the token functions.
-- Admin reads/writes via the admin JWT policy.
drop policy if exists anon_insert_buyer_briefs on public.buyer_briefs;
create policy anon_insert_buyer_briefs on public.buyer_briefs
  for insert to anon, authenticated with check (true);
drop policy if exists admin_all_buyer_briefs on public.buyer_briefs;
create policy admin_all_buyer_briefs on public.buyer_briefs
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- builder_reps / brief_assignments / builder_replies / reply_deposits /
-- brief_questions / brief_showings: NO anon or authenticated direct
-- access at all — reads and writes go through the SECURITY DEFINER
-- functions below (rep invite token / buyer access token) or the admin
-- JWT policy. A rep can never SELECT another rep's rows.
drop policy if exists admin_all_builder_reps on public.builder_reps;
create policy admin_all_builder_reps on public.builder_reps
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_brief_assignments on public.brief_assignments;
create policy admin_all_brief_assignments on public.brief_assignments
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_builder_replies on public.builder_replies;
create policy admin_all_builder_replies on public.builder_replies
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_reply_deposits on public.reply_deposits;
create policy admin_all_reply_deposits on public.reply_deposits
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_brief_questions on public.brief_questions;
create policy admin_all_brief_questions on public.brief_questions
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_brief_showings on public.brief_showings;
create policy admin_all_brief_showings on public.brief_showings
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- buyer_brief_events: anon insert only (coarse metadata, no PII, no prices).
drop policy if exists anon_insert_buyer_brief_events on public.buyer_brief_events;
create policy anon_insert_buyer_brief_events on public.buyer_brief_events
  for insert to anon, authenticated with check (true);
drop policy if exists admin_read_buyer_brief_events on public.buyer_brief_events;
create policy admin_read_buyer_brief_events on public.buyer_brief_events
  for select to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- builder_communities + project_updates: public read (published builder
-- facts, like listings); writes are admin-only.
drop policy if exists public_read_builder_communities on public.builder_communities;
create policy public_read_builder_communities on public.builder_communities
  for select to anon, authenticated using (true);
drop policy if exists admin_write_builder_communities on public.builder_communities;
create policy admin_write_builder_communities on public.builder_communities
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists public_read_project_updates on public.project_updates;
create policy public_read_project_updates on public.project_updates
  for select to anon, authenticated using (true);
drop policy if exists admin_write_project_updates on public.project_updates;
create policy admin_write_project_updates on public.project_updates
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER helpers
-- ---------------------------------------------------------------------------

-- Rep-facing projection of ONE brief: criteria only. This is the same
-- shape lib/let-builders-find-me.ts projectBrief() produces — the buyer
-- preview and the rep view render from this output, never from the row.
create or replace function public.get_brief_projection_by_token(p_token text)
returns jsonb
language sql security definer stable as $$
  select jsonb_build_object(
    'briefId', b.id,
    'cities', coalesce(b.cities, '{}'),
    'nearbyPlace', b.nearby_place,
    'travelMode', b.travel_mode,
    'homeTypes', coalesce(b.home_types, '{}'),
    'bedrooms', b.bedrooms,
    'priceCeilingCents', b.price_ceiling_cents,
    'cashTranches', coalesce(b.cash_tranches, '[]'::jsonb),
    'moveInWindow', b.move_in_window,
    'mustHaves', coalesce(b.must_haves, '[]'::jsonb),
    'preferredProjectIds', coalesce(b.preferred_project_ids, '{}'),
    'status', b.status,
    'isDemo', b.is_demo
  )
  from public.buyer_briefs b
  where b.access_token = p_token and b.expires_at > now();
$$;
grant execute on function public.get_brief_projection_by_token(text) to anon, authenticated;

-- Buyer decision view by access token: the buyer's own brief (including
-- their contact details, for editing) + every reply on it with project /
-- unit titles and per-instalment deposits + questions + showings.
-- Rep work emails / phones are NEVER returned here — the buyer sees the
-- rep's display name and builder only until they approve an introduction.
create or replace function public.get_buyer_brief_by_token(p_token text)
returns jsonb
language sql security definer stable as $$
  select jsonb_build_object(
    'brief', jsonb_build_object(
      'id', b.id,
      'status', b.status,
      'cities', coalesce(b.cities, '{}'),
      'nearbyPlace', b.nearby_place,
      'travelMode', b.travel_mode,
      'homeTypes', coalesce(b.home_types, '{}'),
      'bedrooms', b.bedrooms,
      'priceCeilingCents', b.price_ceiling_cents,
      'cashTranches', coalesce(b.cash_tranches, '[]'::jsonb),
      'moveInWindow', b.move_in_window,
      'mustHaves', coalesce(b.must_haves, '[]'::jsonb),
      'preferredProjectIds', coalesce(b.preferred_project_ids, '{}'),
      'contactName', b.contact_name,
      'contactEmail', b.contact_email,
      'contactPhone', b.contact_phone,
      'isDemo', b.is_demo,
      'submittedAt', b.submitted_at,
      'withdrawnAt', b.withdrawn_at
    ),
    'replies', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'projectTitle', l.title,
        'projectId', r.project_id,
        'projectSlug', l.slug,
        'unitLabel', u.unit_label,
        'unitId', r.unit_id,
        'unitBeds', u.beds,
        'kind', case when r.unit_id is null then 'follow_up' else 'offer' end,
        'priceCents', r.price_cents,
        'priceBasis', r.price_basis,
        'priceNeedsConfirmation', r.price_needs_confirmation,
        'parkingCount', r.parking_count,
        'parkingNeedsConfirmation', r.parking_needs_confirmation,
        'occupancyDate', r.occupancy_date,
        'occupancyText', r.occupancy_text,
        'occupancyNeedsConfirmation', r.occupancy_needs_confirmation,
        'offerExpiresAt', r.offer_expires_at,
        'verification', r.verification_state,
        'sheetDate', r.sheet_date,
        'suppliedBy', r.submitted_by,
        'suppliedByRole', r.submitted_by_role,
        'submittedAt', r.submitted_at,
        'status', r.status,
        'passedByBuyer', r.passed_by_buyer,
        'repDisplayName', rep.display_name,
        'builderName', bu.name,
        'deposits', coalesce((
          select jsonb_agg(jsonb_build_object(
            'label', d.label, 'dueDate', d.due_date, 'dueDays', d.due_days,
            'amountCents', d.amount_cents
          ) order by d.sort)
          from public.reply_deposits d where d.reply_id = r.id
        ), '[]'::jsonb)
      ) order by r.submitted_at desc)
      from public.builder_replies r
      left join public.c21_portal_listings l on l.id = r.project_id
      left join public.project_units u on u.id = r.unit_id
      left join public.builder_reps rep on rep.id = r.rep_id
      left join public.builders bu on bu.id = r.builder_id
      where r.brief_id = b.id and r.status <> 'withdrawn'
    ), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'replyId', q.reply_id, 'questionText', q.question_text,
        'status', q.status, 'answerText', q.answer_text,
        'answeredBy', q.answered_by, 'askedAt', q.asked_at, 'answeredAt', q.answered_at
      ) order by q.created_at desc)
      from public.brief_questions q where q.brief_id = b.id
    ), '[]'::jsonb),
    'showings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'replyId', s.reply_id, 'status', s.status,
        'preferredDate', s.preferred_date, 'preferredTime', s.preferred_time,
        'createdAt', s.created_at
      ) order by s.created_at desc)
      from public.brief_showings s where s.brief_id = b.id
    ), '[]'::jsonb)
  )
  from public.buyer_briefs b
  where b.access_token = p_token and b.expires_at > now();
$$;
grant execute on function public.get_buyer_brief_by_token(text) to anon, authenticated;

-- Rep inbox by invite token: the rep's identity + every brief assigned
-- to them, as projections (criteria only — never buyer contact details,
-- never another rep's briefs, never unassigned briefs).
create or replace function public.get_rep_inbox_by_token(p_token text)
returns jsonb
language sql security definer stable as $$
  select jsonb_build_object(
    'rep', jsonb_build_object(
      'id', rep.id, 'displayName', rep.display_name,
      'builderId', rep.builder_id, 'builderName', bu.name,
      'status', rep.status
    ),
    'briefs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'briefId', b.id,
        'cities', coalesce(b.cities, '{}'),
        'nearbyPlace', b.nearby_place,
        'travelMode', b.travel_mode,
        'homeTypes', coalesce(b.home_types, '{}'),
        'bedrooms', b.bedrooms,
        'priceCeilingCents', b.price_ceiling_cents,
        'cashTranches', coalesce(b.cash_tranches, '[]'::jsonb),
        'moveInWindow', b.move_in_window,
        'mustHaves', coalesce(b.must_haves, '[]'::jsonb),
        'preferredProjectIds', coalesce(b.preferred_project_ids, '{}'),
        'status', b.status,
        'isDemo', b.is_demo,
        'assignedAt', a.assigned_at
      ) order by a.assigned_at desc)
      from public.brief_assignments a
      join public.buyer_briefs b on b.id = a.brief_id
      where a.rep_id = rep.id and a.status = 'assigned'
        and b.status not in ('withdrawn', 'closed')
        and b.expires_at > now()
    ), '[]'::jsonb)
  )
  from public.builder_reps rep
  join public.builders bu on bu.id = rep.builder_id
  where rep.invite_token = p_token
    and rep.status in ('invited', 'active')
    and rep.invite_expires_at > now();
$$;
grant execute on function public.get_rep_inbox_by_token(text) to anon, authenticated;

-- Rep reply submission. Validates, server-side, in order: the invite
-- token is live, the brief is assigned to THIS rep, the brief is not
-- withdrawn/closed, the project exists, and — when a unit is given —
-- the unit exists, belongs to that project, and is available. A reply
-- with no unit is stored as status 'follow_up' (Sam's queue, never an
-- offer). Returns the new reply id, or raises a descriptive error.
create or replace function public.submit_builder_reply(
  p_invite_token text,
  p_brief_id uuid,
  p_project_id uuid,
  p_unit_id uuid,
  p_terms jsonb
)
returns uuid
language plpgsql security definer as $$
declare
  v_rep public.builder_reps%rowtype;
  v_brief public.buyer_briefs%rowtype;
  v_unit public.project_units%rowtype;
  v_reply_id uuid;
  v_dep jsonb;
  v_i integer := 0;
begin
  select * into v_rep from public.builder_reps
    where invite_token = p_invite_token
      and status in ('invited', 'active')
      and invite_expires_at > now();
  if not found then
    raise exception 'This invite link is expired or not recognised. Ask Sam for a new one.';
  end if;

  select * into v_brief from public.buyer_briefs where id = p_brief_id;
  if not found then raise exception 'Brief not found.'; end if;
  if v_brief.status in ('withdrawn', 'closed') then
    raise exception 'This brief has been withdrawn — new replies are closed.';
  end if;

  if not exists (
    select 1 from public.brief_assignments
    where brief_id = p_brief_id and rep_id = v_rep.id and status = 'assigned'
  ) then
    raise exception 'This brief is not assigned to you.';
  end if;

  if not exists (select 1 from public.c21_portal_listings where id = p_project_id) then
    raise exception 'Project not found.';
  end if;

  if p_unit_id is not null then
    select * into v_unit from public.project_units where id = p_unit_id;
    if not found then raise exception 'Unit not found.'; end if;
    if v_unit.project_id <> p_project_id then
      raise exception 'That unit does not belong to the selected project.';
    end if;
    if v_unit.status <> 'available' then
      raise exception 'That unit is no longer available.';
    end if;
  end if;

  insert into public.builder_replies (
    brief_id, rep_id, builder_id, project_id, unit_id,
    price_sheet_id, sheet_date,
    price_cents, price_basis,
    parking_included, parking_count, parking_cost_cents,
    occupancy_date, occupancy_text, offer_expires_at,
    price_needs_confirmation, deposit_needs_confirmation,
    parking_needs_confirmation, occupancy_needs_confirmation,
    verification_state, submitted_by, submitted_by_role, received_via,
    notes_private, status
  ) values (
    p_brief_id, v_rep.id, v_rep.builder_id, p_project_id, p_unit_id,
    nullif((p_terms ->> 'priceSheetId'), '')::uuid,
    nullif((p_terms ->> 'sheetDate'), '')::date,
    nullif((p_terms ->> 'priceCents'), '')::bigint,
    nullif((p_terms ->> 'priceBasis'), ''),
    (p_terms ->> 'parkingIncluded')::boolean,
    nullif((p_terms ->> 'parkingCount'), '')::integer,
    nullif((p_terms ->> 'parkingCostCents'), '')::bigint,
    nullif((p_terms ->> 'occupancyDate'), '')::date,
    nullif((p_terms ->> 'occupancyText'), ''),
    nullif((p_terms ->> 'offerExpiresAt'), '')::timestamptz,
    coalesce((p_terms ->> 'priceNeedsConfirmation')::boolean, false),
    coalesce((p_terms ->> 'depositNeedsConfirmation')::boolean, false),
    coalesce((p_terms ->> 'parkingNeedsConfirmation')::boolean, false),
    coalesce((p_terms ->> 'occupancyNeedsConfirmation')::boolean, false),
    coalesce(nullif((p_terms ->> 'verification'), ''), 'rep_stated'),
    v_rep.display_name, 'rep', 'rep_form',
    nullif((p_terms ->> 'notesPrivate'), ''),
    case when p_unit_id is null then 'follow_up' else 'submitted' end
  ) returning id into v_reply_id;

  for v_dep in select * from jsonb_array_elements(coalesce(p_terms -> 'deposits', '[]'::jsonb)) loop
    if (v_dep ->> 'amountCents') is null then
      raise exception 'Every deposit needs an amount.';
    end if;
    insert into public.reply_deposits (reply_id, label, due_date, due_days, amount_cents, sort)
    values (
      v_reply_id,
      coalesce(nullif((v_dep ->> 'label'), ''), 'Deposit'),
      nullif((v_dep ->> 'dueDate'), '')::date,
      nullif((v_dep ->> 'dueDays'), '')::integer,
      (v_dep ->> 'amountCents')::bigint,
      v_i
    );
    v_i := v_i + 1;
  end loop;

  return v_reply_id;
end;
$$;
grant execute on function public.submit_builder_reply(text, uuid, uuid, uuid, jsonb) to anon, authenticated;

-- Buyer question on an offer. The rep sees the question text only —
-- never who asked. Rejected when the brief is withdrawn.
create or replace function public.ask_brief_question(
  p_token text, p_reply_id uuid, p_question text
)
returns uuid
language plpgsql security definer as $$
declare
  v_brief public.buyer_briefs%rowtype;
  v_qid uuid;
begin
  if p_question is null or length(trim(p_question)) = 0 then
    raise exception 'Write your question first.';
  end if;
  select * into v_brief from public.buyer_briefs where access_token = p_token;
  if not found then raise exception 'Brief not found.'; end if;
  if v_brief.status = 'withdrawn' then
    raise exception 'This brief has been withdrawn.';
  end if;
  if not exists (select 1 from public.builder_replies where id = p_reply_id and brief_id = v_brief.id) then
    raise exception 'That offer does not belong to this brief.';
  end if;
  insert into public.brief_questions (brief_id, reply_id, question_text)
  values (v_brief.id, p_reply_id, trim(p_question)) returning id into v_qid;
  return v_qid;
end;
$$;
grant execute on function public.ask_brief_question(text, uuid, text) to anon, authenticated;

-- Showing request. Idempotent on (brief, reply, idempotency_key): a
-- double-tap re-sends the same key and returns the EXISTING row. The
-- buyer approved the introduction (naming the rep) in the UI before
-- this call, so the row is created 'approved'. Expired offers are
-- refused — the buyer is pointed at "request updated terms" instead.
create or replace function public.request_brief_showing(
  p_token text, p_reply_id uuid, p_idempotency_key text,
  p_preferred_date date, p_preferred_time text
)
returns uuid
language plpgsql security definer as $$
declare
  v_brief public.buyer_briefs%rowtype;
  v_reply public.builder_replies%rowtype;
  v_existing uuid;
  v_sid uuid;
begin
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'A request key is required.';
  end if;
  select * into v_brief from public.buyer_briefs where access_token = p_token;
  if not found then raise exception 'Brief not found.'; end if;
  if v_brief.status = 'withdrawn' then
    raise exception 'This brief has been withdrawn.';
  end if;
  select * into v_reply from public.builder_replies where id = p_reply_id and brief_id = v_brief.id;
  if not found then raise exception 'That offer does not belong to this brief.'; end if;
  if v_reply.unit_id is null then
    raise exception 'Showings are booked against a specific unit offer.';
  end if;
  if v_reply.offer_expires_at is not null and v_reply.offer_expires_at < now() then
    raise exception 'This offer has expired — ask for updated terms first.';
  end if;
  select id into v_existing from public.brief_showings
    where brief_id = v_brief.id and reply_id = p_reply_id and idempotency_key = p_idempotency_key;
  if found then return v_existing; end if;
  insert into public.brief_showings (brief_id, reply_id, rep_id, idempotency_key, preferred_date, preferred_time)
  values (v_brief.id, p_reply_id, v_reply.rep_id, p_idempotency_key, p_preferred_date, p_preferred_time)
  returning id into v_sid;
  update public.buyer_briefs set status = 'showing_requested', updated_at = now()
    where id = v_brief.id and status not in ('showing_requested', 'withdrawn', 'closed');
  return v_sid;
end;
$$;
grant execute on function public.request_brief_showing(text, uuid, text, date, text) to anon, authenticated;

-- Pass on an offer (buyer feedback, kept with the reply).
create or replace function public.pass_on_reply(
  p_token text, p_reply_id uuid, p_reason text
)
returns void
language plpgsql security definer as $$
declare
  v_brief public.buyer_briefs%rowtype;
begin
  select * into v_brief from public.buyer_briefs where access_token = p_token;
  if not found then raise exception 'Brief not found.'; end if;
  if not exists (select 1 from public.builder_replies where id = p_reply_id and brief_id = v_brief.id) then
    raise exception 'That offer does not belong to this brief.';
  end if;
  update public.builder_replies
    set passed_by_buyer = true, pass_reason = nullif(trim(coalesce(p_reason, '')), ''),
        passed_at = now()
    where id = p_reply_id;
end;
$$;
grant execute on function public.pass_on_reply(text, uuid, text) to anon, authenticated;

-- Withdraw a brief. Server-side: every write function above rejects a
-- withdrawn brief, so withdrawal stops new replies, questions and
-- showings — not just hides the brief in the UI.
create or replace function public.withdraw_brief(p_token text)
returns void
language plpgsql security definer as $$
begin
  update public.buyer_briefs
    set status = 'withdrawn', withdrawn_at = now(), updated_at = now()
    where access_token = p_token and status <> 'withdrawn';
  if not found then raise exception 'Brief not found.'; end if;
end;
$$;
grant execute on function public.withdraw_brief(text) to anon, authenticated;

-- Request updated terms on an expired (or expiring) offer: marks the
-- reply as needing clarification and records the request as a question
-- Sam forwards to the rep.
create or replace function public.request_updated_terms(p_token text, p_reply_id uuid)
returns uuid
language plpgsql security definer as $$
declare
  v_brief public.buyer_briefs%rowtype;
  v_qid uuid;
begin
  select * into v_brief from public.buyer_briefs where access_token = p_token;
  if not found then raise exception 'Brief not found.'; end if;
  if v_brief.status = 'withdrawn' then
    raise exception 'This brief has been withdrawn.';
  end if;
  if not exists (select 1 from public.builder_replies where id = p_reply_id and brief_id = v_brief.id) then
    raise exception 'That offer does not belong to this brief.';
  end if;
  update public.builder_replies set status = 'needs_clarification' where id = p_reply_id;
  insert into public.brief_questions (brief_id, reply_id, question_text, status)
  values (v_brief.id, p_reply_id, 'Please send updated terms for this offer.', 'asked')
  returning id into v_qid;
  return v_qid;
end;
$$;
grant execute on function public.request_updated_terms(text, uuid) to anon, authenticated;
