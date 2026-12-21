-- Findle Experts — Social layer, Phase 1 (2026-11-25).
-- Agents get a public profile, post content, build followers; logged-in
-- clients follow agents and discover them by their work. Sam authorized
-- the build Nov 24, 2026 ("Built"). PREVIEW ONLY — production go is
-- Sam's separate call.
--
-- Additive only — no existing table, column, or policy is changed.
-- Public read for profiles/posts (a social layer must be discoverable);
-- writes are gated to the owning agent or an admin. Follows/likes are
-- per-user rows: a signed-in user may only touch their own.
-- NEVER any broker commission / co-op wording in this layer.

-- ---------------------------------------------------------------------------
-- agent_profiles — one row per agent on Findle Experts.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique,
  handle text not null unique,
  display_name text not null,
  tagline text,
  bio text,
  brokerage text,
  phone text,
  email_public text,
  avatar_url text,
  socials jsonb not null default '{}'::jsonb,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_profiles_handle_check
    check (handle ~ '^[a-z0-9][a-z0-9-]{2,39}$')
);

create index if not exists agent_profiles_user_idx on public.agent_profiles(user_id);
create index if not exists agent_profiles_featured_idx on public.agent_profiles(is_featured);

-- ---------------------------------------------------------------------------
-- agent_posts — content an agent publishes; optionally tagged to a real
-- Findle project (project_slug + project_title copied from the listing so
-- the post survives listing edits; the tag is verified at write time in
-- the studio UI, never invented).
-- ---------------------------------------------------------------------------
create table if not exists public.agent_posts (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  body text not null,
  media_url text,
  media_kind text not null default 'link'
    check (media_kind in ('image', 'video', 'link')),
  project_slug text,
  project_title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_posts_body_check check (char_length(body) between 1 and 2000)
);

create index if not exists agent_posts_agent_idx on public.agent_posts(agent_id, created_at desc);
create index if not exists agent_posts_project_idx on public.agent_posts(project_slug, created_at desc);
create index if not exists agent_posts_created_idx on public.agent_posts(created_at desc);

-- ---------------------------------------------------------------------------
-- agent_follows — a signed-in client following an agent.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_follows (
  id uuid primary key default gen_random_uuid(),
  follower_user_id uuid not null,
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint agent_follows_unique unique (follower_user_id, agent_id)
);

create index if not exists agent_follows_agent_idx on public.agent_follows(agent_id, created_at desc);
create index if not exists agent_follows_user_idx on public.agent_follows(follower_user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- agent_post_likes — a signed-in user liking a post (feeds the
-- "most helpful" leaderboard score; likes are never bought or faked).
-- ---------------------------------------------------------------------------
create table if not exists public.agent_post_likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  post_id uuid not null references public.agent_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint agent_post_likes_unique unique (user_id, post_id)
);

create index if not exists agent_post_likes_post_idx on public.agent_post_likes(post_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at maintenance (reuses public.touch_updated_at from Phase 0).
-- ---------------------------------------------------------------------------
drop trigger if exists agent_profiles_touch on public.agent_profiles;
create trigger agent_profiles_touch before update on public.agent_profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists agent_posts_touch on public.agent_posts;
create trigger agent_posts_touch before update on public.agent_posts
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
--   agent_profiles / agent_posts: public read (anon + authenticated).
--     INSERT/UPDATE/DELETE on profiles: the owning user or an admin.
--     INSERT on posts: the agent who owns the profile, or an admin.
--     UPDATE/DELETE on posts: the owning agent or an admin.
--   agent_follows / agent_post_likes: public read (counts must be visible).
--     INSERT/DELETE: only the signed-in user, only their own rows.
-- ---------------------------------------------------------------------------
alter table public.agent_profiles enable row level security;
alter table public.agent_posts enable row level security;
alter table public.agent_follows enable row level security;
alter table public.agent_post_likes enable row level security;

-- Helper: true when the caller owns the agent profile (or is admin).
create or replace function public.owns_agent_profile(p_agent_id uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.agent_profiles p
    where p.id = p_agent_id
      and (p.user_id = auth.uid() or public.is_admin())
  );
$$;

-- agent_profiles
drop policy if exists public_read_agent_profiles on public.agent_profiles;
create policy public_read_agent_profiles on public.agent_profiles
  for select to anon, authenticated using (true);

drop policy if exists owner_write_agent_profiles on public.agent_profiles;
create policy owner_write_agent_profiles on public.agent_profiles
  for all to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- agent_posts
drop policy if exists public_read_agent_posts on public.agent_posts;
create policy public_read_agent_posts on public.agent_posts
  for select to anon, authenticated using (true);

drop policy if exists owner_write_agent_posts on public.agent_posts;
create policy owner_write_agent_posts on public.agent_posts
  for all to authenticated
  using (public.owns_agent_profile(agent_id))
  with check (public.owns_agent_profile(agent_id));

-- agent_follows
drop policy if exists public_read_agent_follows on public.agent_follows;
create policy public_read_agent_follows on public.agent_follows
  for select to anon, authenticated using (true);

drop policy if exists own_rows_agent_follows_insert on public.agent_follows;
create policy own_rows_agent_follows_insert on public.agent_follows
  for insert to authenticated
  with check (follower_user_id = auth.uid());

drop policy if exists own_rows_agent_follows_delete on public.agent_follows;
create policy own_rows_agent_follows_delete on public.agent_follows
  for delete to authenticated
  using (follower_user_id = auth.uid());

-- agent_post_likes
drop policy if exists public_read_agent_post_likes on public.agent_post_likes;
create policy public_read_agent_post_likes on public.agent_post_likes
  for select to anon, authenticated using (true);

drop policy if exists own_rows_agent_post_likes_insert on public.agent_post_likes;
create policy own_rows_agent_post_likes_insert on public.agent_post_likes
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists own_rows_agent_post_likes_delete on public.agent_post_likes;
create policy own_rows_agent_post_likes_delete on public.agent_post_likes
  for delete to authenticated
  using (user_id = auth.uid());
