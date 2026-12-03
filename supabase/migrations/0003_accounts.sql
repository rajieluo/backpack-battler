-- Backpack Battler: player accounts, saved ghosts and "Beat my profile" challenges (Dec 3, 2026).
-- Run once in Supabase after 0001 and 0002: SQL Editor > New query > paste > Run. Safe to re-run.
-- Also turn OFF Authentication > Sign In / Providers > Email > "Confirm email" (accounts are a
-- username + password; the game makes up a placeholder email from the username, so no mail is sent).
--
-- Accounts upgrade the player's existing anonymous user in place, so the user id (and every
-- ghost_runs row it owns) stays the same. ghost_runs is not touched by this migration.

-- Profiles: one per account, the unique username. ---------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  username   text not null check (username ~ '^[A-Za-z0-9]+( [A-Za-z0-9]+)*$' and char_length(username) between 3 and 18),
  created_at timestamptz not null default now()
);
-- Case-insensitive: "Roger" and "roger" are the same name.
create unique index if not exists profiles_username_key on public.profiles (lower(username));

alter table public.profiles enable row level security;
drop policy if exists "anyone can read profiles"   on public.profiles;
drop policy if exists "players create own profile" on public.profiles;
drop policy if exists "players delete own profile" on public.profiles;
create policy "anyone can read profiles" on public.profiles for select to anon, authenticated using (true);
create policy "players create own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
-- Lets a sign-up that failed half way give its name back. Usernames can't be changed (no update policy).
create policy "players delete own profile" on public.profiles for delete to authenticated using (id = (select auth.uid()));
revoke update, truncate on public.profiles from anon, authenticated;

-- Saved ghosts: a player's own set of runs (every round's board), up to 5. The set is their profile. --------------------
create table if not exists public.saved_ghosts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 30),
  run_id     text not null,
  champion   text not null,
  wins       int  not null,
  lives      int  not null,
  rounds     int  not null,
  build      text not null,
  data       jsonb not null check (pg_column_size(data) < 262144),
  created_at timestamptz not null default now(),
  unique (owner_id, run_id)
);
create index if not exists saved_ghosts_owner_idx on public.saved_ghosts (owner_id, created_at desc);

create or replace function public.saved_ghosts_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.saved_ghosts where owner_id = new.owner_id) >= 5 then
    raise exception 'You can keep up to 5 runs on your profile. Delete one first.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists saved_ghosts_limit on public.saved_ghosts;
create trigger saved_ghosts_limit before insert on public.saved_ghosts for each row execute function public.saved_ghosts_limit();

alter table public.saved_ghosts enable row level security;
drop policy if exists "anyone can read saved ghosts" on public.saved_ghosts;
drop policy if exists "players save own ghosts"      on public.saved_ghosts;
drop policy if exists "players delete own ghosts"    on public.saved_ghosts;
-- Readable by everyone so a challenge link works for any player.
create policy "anyone can read saved ghosts" on public.saved_ghosts for select to anon, authenticated using (true);
create policy "players save own ghosts" on public.saved_ghosts for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "players delete own ghosts" on public.saved_ghosts for delete to authenticated using (owner_id = (select auth.uid()));
revoke update, truncate on public.saved_ghosts from anon, authenticated;

-- Challenges ("Beat my profile", Roger): a player's whole saved set, sent to another player. ---
create table if not exists public.challenges (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  to_id      uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (from_id <> to_id),
  unique (from_id, to_id)
);
create index if not exists challenges_to_idx on public.challenges (to_id, created_at desc);

alter table public.challenges enable row level security;
drop policy if exists "players read their challenges"   on public.challenges;
drop policy if exists "players send own profile"        on public.challenges;
drop policy if exists "players delete their challenges" on public.challenges;
create policy "players read their challenges" on public.challenges for select to authenticated
  using ((select auth.uid()) in (from_id, to_id));
create policy "players send own profile" on public.challenges for insert to authenticated
  with check (from_id = (select auth.uid()));
-- Either side can clear it from their inbox.
create policy "players delete their challenges" on public.challenges for delete to authenticated
  using ((select auth.uid()) in (from_id, to_id));
revoke update, truncate on public.challenges from anon, authenticated;

-- Challenge results: one row per finished challenge run (from the inbox or a link). -----------
create table if not exists public.challenge_results (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,  -- the profile challenged
  player_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_name text check (char_length(player_name) <= 18),
  champion    text not null,
  wins        int  not null,
  lives       int  not null,
  target      numeric not null,   -- the profile's average wins when the run started
  beat        boolean not null,
  created_at  timestamptz not null default now()
);
create index if not exists challenge_results_owner_idx on public.challenge_results (owner_id, created_at desc);

alter table public.challenge_results enable row level security;
drop policy if exists "players and profile owners read results" on public.challenge_results;
drop policy if exists "players post own results"              on public.challenge_results;
create policy "players and profile owners read results" on public.challenge_results for select to authenticated
  using ((select auth.uid()) in (player_id, owner_id));
create policy "players post own results" on public.challenge_results for insert to authenticated
  with check (player_id = (select auth.uid()));
revoke update, delete, truncate on public.challenge_results from anon, authenticated;
