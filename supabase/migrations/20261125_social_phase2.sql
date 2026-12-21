-- Findle Experts — Social layer, Phase 2 (2026-11-25).
-- Sam approved Nov 25, 2026 (~1:02–1:04 AM): Studio editor (music
-- library, image filters, text overlay, emoji + GIF pickers), @mentions
-- of other agents, and direct chat between an agent and a client.
-- PREVIEW ONLY — production go is Sam's separate call.
--
-- Additive only — no existing table, column, or policy is changed.
-- NEVER any broker commission / co-op wording in this layer.
-- Music: only genuinely royalty-free tracks, source + licence recorded
-- per track. No copyrighted commercial music anywhere.

-- ---------------------------------------------------------------------------
-- agent_music_tracks — the Studio music library. Seeded with four
-- Kevin MacLeod tracks (CC-BY 4.0, attribution: Kevin MacLeod,
-- incompetech.com), downloaded from incompetech.com and hosted in
-- Findle's own Supabase Storage so playback never depends on a
-- third-party hotlink. Files live at images/agent-music/<slug>.mp3.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_music_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist text not null,
  source_url text not null,
  licence text not null,
  storage_url text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.agent_music_tracks (title, artist, source_url, licence, storage_url)
values
  ('Carefree', 'Kevin MacLeod',
   'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3',
   'CC-BY 4.0 — attribution: Kevin MacLeod, incompetech.com',
   'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/agent-music/carefree.mp3'),
  ('Easy Lemon', 'Kevin MacLeod',
   'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Easy%20Lemon.mp3',
   'CC-BY 4.0 — attribution: Kevin MacLeod, incompetech.com',
   'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/agent-music/easy-lemon.mp3'),
  ('Life of Riley', 'Kevin MacLeod',
   'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Life%20of%20Riley.mp3',
   'CC-BY 4.0 — attribution: Kevin MacLeod, incompetech.com',
   'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/agent-music/life-of-riley.mp3'),
  ('Meditation Impromptu 01', 'Kevin MacLeod',
   'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Meditation%20Impromptu%2001.mp3',
   'CC-BY 4.0 — attribution: Kevin MacLeod, incompetech.com',
   'https://dtmgulknjiogxnrcutgl.supabase.co/storage/v1/object/public/images/agent-music/meditation-impromptu-01.mp3')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- agent_posts — editor fields. music_track_id = a library track;
-- music_url = the agent's own uploaded audio (takes precedence).
-- image_filter is a CSS filter string built ONLY from the Studio's
-- allowlisted sliders (brightness/contrast/saturate/grayscale/sepia);
-- overlay_text is a short caption rendered over the image.
-- ---------------------------------------------------------------------------
alter table public.agent_posts
  add column if not exists music_track_id uuid references public.agent_music_tracks(id) on delete set null,
  add column if not exists music_url text,
  add column if not exists image_filter text,
  add column if not exists overlay_text text,
  add column if not exists overlay_position text not null default 'bottom';

alter table public.agent_posts
  drop constraint if exists agent_posts_image_filter_check,
  add constraint agent_posts_image_filter_check
    check (image_filter is null or char_length(image_filter) <= 200),
  drop constraint if exists agent_posts_overlay_text_check,
  add constraint agent_posts_overlay_text_check
    check (overlay_text is null or char_length(overlay_text) between 1 and 120),
  drop constraint if exists agent_posts_overlay_position_check,
  add constraint agent_posts_overlay_position_check
    check (overlay_position in ('top', 'center', 'bottom'));

create index if not exists agent_posts_music_idx on public.agent_posts(music_track_id);

-- ---------------------------------------------------------------------------
-- agent_mentions — @mentions of another agent inside a post body.
-- One row per (post, mentioned agent). Mentions never touch follower
-- counts — a mention is not a follow.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_mentions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.agent_posts(id) on delete cascade,
  mentioned_agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  mentioning_agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint agent_mentions_unique unique (post_id, mentioned_agent_id)
);

create index if not exists agent_mentions_mentioned_idx on public.agent_mentions(mentioned_agent_id, created_at desc);
create index if not exists agent_mentions_post_idx on public.agent_mentions(post_id);

-- ---------------------------------------------------------------------------
-- agent_threads + agent_messages — direct chat between one agent and
-- one signed-in client. One thread per (agent, client). Messages are
-- private: only the two participants and an admin can read them.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_threads (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  client_user_id uuid not null,
  client_name text,
  client_email text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint agent_threads_unique unique (agent_id, client_user_id)
);

create index if not exists agent_threads_agent_idx on public.agent_threads(agent_id, last_message_at desc);
create index if not exists agent_threads_client_idx on public.agent_threads(client_user_id, last_message_at desc);

create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  sender_user_id uuid not null,
  sender_role text not null check (sender_role in ('agent', 'client')),
  body text not null,
  created_at timestamptz not null default now(),
  constraint agent_messages_body_check check (char_length(body) between 1 and 2000)
);

create index if not exists agent_messages_thread_idx on public.agent_messages(thread_id, created_at);

-- Keep last_message_at fresh on every new message. SECURITY DEFINER so
-- the trigger can update the thread even though clients have no UPDATE
-- policy on agent_threads.
create or replace function public.touch_agent_thread_last_message()
returns trigger language plpgsql security definer as $$
begin
  update public.agent_threads set last_message_at = new.created_at where id = new.thread_id;
  return new;
end;
$$;

drop trigger if exists agent_messages_touch_thread on public.agent_messages;
create trigger agent_messages_touch_thread after insert on public.agent_messages
  for each row execute function public.touch_agent_thread_last_message();

-- ---------------------------------------------------------------------------
-- RLS — policies are written as INLINE expressions on purpose.
-- A policy function that queries the very table its policy protects
-- breaks INSERT ... RETURNING (PostgREST `.insert().select()`): the
-- function cannot see the just-inserted row in that context, so the
-- row is rejected even though a separate SELECT right after succeeds.
-- Caught by the Phase 2 chat E2E, 2026-11-25. The expressions below
-- only ever read OTHER tables (agent_profiles via owns_agent_profile,
-- agent_threads from the agent_messages policies), never the table
-- being protected — so RETURNING works.
-- ---------------------------------------------------------------------------
alter table public.agent_music_tracks enable row level security;
alter table public.agent_mentions enable row level security;
alter table public.agent_threads enable row level security;
alter table public.agent_messages enable row level security;

-- agent_music_tracks — public read (the library is part of the product);
-- writes only via service role (no anon/authenticated write policy).
drop policy if exists public_read_agent_music_tracks on public.agent_music_tracks;
create policy public_read_agent_music_tracks on public.agent_music_tracks
  for select to anon, authenticated using (true);

-- agent_mentions — public read (mentions are part of public posts);
-- insert only by the agent who wrote the post (or an admin).
drop policy if exists public_read_agent_mentions on public.agent_mentions;
create policy public_read_agent_mentions on public.agent_mentions
  for select to anon, authenticated using (true);

drop policy if exists owner_write_agent_mentions on public.agent_mentions;
create policy owner_write_agent_mentions on public.agent_mentions
  for insert to authenticated
  with check (
    exists (
      select 1 from public.agent_posts p
      where p.id = post_id and public.owns_agent_profile(p.agent_id)
    )
  );

drop policy if exists owner_delete_agent_mentions on public.agent_mentions;
create policy owner_delete_agent_mentions on public.agent_mentions
  for delete to authenticated
  using (
    exists (
      select 1 from public.agent_posts p
      where p.id = post_id and public.owns_agent_profile(p.agent_id)
    )
  );

-- agent_threads — participants + admin only. A client starts a thread
-- with themselves as client_user_id; an admin may start one on behalf.
drop policy if exists participant_read_agent_threads on public.agent_threads;
create policy participant_read_agent_threads on public.agent_threads
  for select to authenticated
  using (client_user_id = auth.uid() or public.owns_agent_profile(agent_id) or public.is_admin());

drop policy if exists participant_insert_agent_threads on public.agent_threads;
create policy participant_insert_agent_threads on public.agent_threads
  for insert to authenticated
  with check (client_user_id = auth.uid() or public.is_admin());

-- agent_messages — participants + admin only. The sender must be the
-- authenticated user, and the role must match which side they are on.
-- The participant check is an inline EXISTS over agent_threads (a
-- different table from agent_messages, so RETURNING still works).
drop policy if exists participant_read_agent_messages on public.agent_messages;
create policy participant_read_agent_messages on public.agent_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.agent_threads t
      where t.id = agent_messages.thread_id
        and (t.client_user_id = auth.uid()
          or public.owns_agent_profile(t.agent_id)
          or public.is_admin())
    )
  );

drop policy if exists participant_insert_agent_messages on public.agent_messages;
create policy participant_insert_agent_messages on public.agent_messages
  for insert to authenticated
  with check (
    sender_user_id = auth.uid()
    and exists (
      select 1 from public.agent_threads t
      where t.id = thread_id
        and (t.client_user_id = auth.uid()
          or public.owns_agent_profile(t.agent_id)
          or public.is_admin())
    )
    and (
      (sender_role = 'client' and exists (
        select 1 from public.agent_threads t
        where t.id = thread_id and t.client_user_id = auth.uid()
      ))
      or (sender_role = 'agent' and exists (
        select 1 from public.agent_threads t
        where t.id = thread_id and public.owns_agent_profile(t.agent_id)
      ))
      or public.is_admin()
    )
  );
