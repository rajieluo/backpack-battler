-- Backpack Battler: pooled ghost runs (async PvP) + analytics.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to re-run.
--
-- One row per run, upserted after every fight. `data` holds the full run (every round's board);
-- the flat columns are for querying. Players sign in anonymously, so row-level security lets
-- each browser insert and update only its own runs. Nobody can delete through the API.

create table if not exists public.ghost_runs (
  run_id        text primary key check (char_length(run_id) between 1 and 80),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  champion      text not null,
  build         text not null,
  source        text not null default 'player' check (source in ('player', 'seed')),
  rounds_played int  not null default 0,
  last_round    int  not null default 0,
  wins          int  not null default 0,
  lives         int,
  done          boolean not null default false,
  won           boolean not null default false,   -- finished with 10 wins
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  received_at   timestamptz not null default now(), -- server time of the last write
  data          jsonb not null check (pg_column_size(data) < 262144)
);

create index if not exists ghost_runs_updated_idx  on public.ghost_runs (updated_at desc);
create index if not exists ghost_runs_champion_idx on public.ghost_runs (champion, build);
create index if not exists ghost_runs_owner_idx    on public.ghost_runs (owner_id);

-- Server-side timestamp, and owners can't hand a run to someone else.
create or replace function public.ghost_runs_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.received_at := now();
  if tg_op = 'UPDATE' then new.owner_id := old.owner_id; new.created_at := old.created_at; end if;
  return new;
end $$;

drop trigger if exists ghost_runs_touch on public.ghost_runs;
create trigger ghost_runs_touch before insert or update on public.ghost_runs
  for each row execute function public.ghost_runs_touch();

-- Row-level security -------------------------------------------------------------------------
alter table public.ghost_runs enable row level security;

drop policy if exists "anyone can read runs"      on public.ghost_runs;
drop policy if exists "players insert own runs"   on public.ghost_runs;
drop policy if exists "players update own runs"   on public.ghost_runs;

create policy "anyone can read runs" on public.ghost_runs
  for select to anon, authenticated using (true);

create policy "players insert own runs" on public.ghost_runs
  for insert to authenticated with check (owner_id = (select auth.uid()));

create policy "players update own runs" on public.ghost_runs
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- No delete policy: deletes are refused for every API user. Clean up from the dashboard.
revoke delete, truncate on public.ghost_runs from anon, authenticated;

-- Analytics views (SQL Editor only; not exposed to players) ---------------------------------

-- One row per fight: who fought, at which round, with what record, and the result.
create or replace view public.ghost_rounds with (security_invoker = true) as
select r.run_id, r.owner_id, r.champion, r.build, r.done, r.won as run_won, r.wins as run_wins,
       (g.value ->> 'round')::int  as round,
       (g.value ->> 'wins')::int   as wins_before,
       (g.value ->> 'lives')::int  as lives_before,
       (g.value ->> 'won')::boolean as fight_won,
       g.value -> 'board'          as board,
       r.updated_at
from public.ghost_runs r
cross join lateral jsonb_each(r.data -> 'rounds') as g(key, value);

-- One row per item on a board in a fight.
create or replace view public.ghost_round_items with (security_invoker = true) as
select gr.run_id, gr.champion, gr.build, gr.round, gr.fight_won, gr.run_won,
       i.value ->> 'defId' as item_id
from public.ghost_rounds gr
cross join lateral jsonb_array_elements(gr.board -> 'items') as i(value);

revoke all on public.ghost_rounds, public.ghost_round_items from anon, authenticated;

-- Example queries:
--   Champion win rate per fight, by round:
--     select champion, round, count(*) fights, round(avg(fight_won::int) * 100, 1) win_pct
--     from ghost_rounds where build = '2026-11-30' group by 1, 2 order by 1, 2;
--   Items most often on winning boards in rounds 8+:
--     select item_id, count(*) uses, round(avg(fight_won::int) * 100, 1) win_pct
--     from ghost_round_items where round >= 8 group by 1 having count(*) >= 20 order by 3 desc;
--   Finished runs: average final wins per champion:
--     select champion, count(*) runs, round(avg(wins), 2) avg_wins, sum(won::int) ten_win_runs
--     from ghost_runs where done group by 1 order by 3 desc;
