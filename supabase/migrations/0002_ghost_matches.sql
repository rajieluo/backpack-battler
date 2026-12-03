-- Backpack Battler: one row per match, for analysis.
-- Run once in Supabase after 0001: SQL Editor > New query > paste > Run. Safe to re-run.
--
-- Every fight is saved inside its run (ghost_runs.data -> rounds -> <n> -> fight) by builds from
-- Dec 3, 2026 on. This view flattens that into columns. Fights saved before then still get a row
-- (round, record, result, board), with the match columns left empty.
-- Export: run `select * from ghost_matches ...` in the SQL Editor, then Export > Download CSV,
-- or run `npx vite-node scripts/export-matches.ts` (see the script for options).

drop view if exists public.ghost_matches;
create view public.ghost_matches with (security_invoker = true) as
select r.run_id, r.owner_id, r.build, r.champion,
       (g.value ->> 'round')::int   as round,
       (g.value ->> 'wins')::int    as wins_before,
       (g.value ->> 'lives')::int   as lives_before,
       (g.value ->> 'won')::boolean as fight_won,
       r.done as run_done, r.won as run_won, r.wins as run_wins,
       f -> 'opp' ->> 'kind'           as opp_kind,       -- 'ghost' (a recorded player board) or 'bot'
       f -> 'opp' ->> 'champion'       as opp_champion,
       f -> 'opp' ->> 'runId'          as opp_run_id,     -- join back to ghost_runs.run_id
       (f -> 'opp' ->> 'wins')::int    as opp_wins,
       (f -> 'opp' ->> 'lives')::int   as opp_lives,
       (f ->> 'duration')::numeric     as duration,       -- seconds
       (f -> 'me' ->> 'hp')::int as me_hp,
       (f -> 'me' ->> 'maxHp')::int as me_max_hp,
       (f -> 'me' ->> 'dealt')::int as me_dealt,
       (f -> 'me' ->> 'auto')::int as me_auto,
       (f -> 'me' ->> 'skill')::int as me_skill,
       (f -> 'me' ->> 'ult')::int as me_ult,
       (f -> 'me' ->> 'thorns')::int as me_thorns,
       (f -> 'me' ->> 'physical')::int as me_physical,
       (f -> 'me' ->> 'magic')::int as me_magic,
       (f -> 'me' ->> 'biggest')::int as me_biggest,
       (f -> 'me' ->> 'taken')::int as me_taken,
       (f -> 'me' ->> 'fatigue')::int as me_fatigue,
       (f -> 'me' ->> 'mitigated')::int as me_mitigated,
       (f -> 'me' ->> 'absorbed')::int as me_absorbed,
       (f -> 'me' ->> 'invulnerable')::int as me_invulnerable,
       (f -> 'me' ->> 'healed')::int as me_healed,
       (f -> 'me' ->> 'regen')::int as me_regen,
       (f -> 'me' ->> 'lifesteal')::int as me_lifesteal,
       (f -> 'me' ->> 'potions')::int as me_potions,
       (f -> 'me' ->> 'revive')::int as me_revive,
       (f -> 'me' ->> 'shieldGained')::int as me_shield_gained,
       (f -> 'me' ->> 'autos')::int as me_autos,
       (f -> 'me' ->> 'crits')::int as me_crits,
       (f -> 'me' ->> 'casts')::int as me_casts,
       (f -> 'me' ->> 'stuns')::int as me_stuns,
       (f -> 'me' ->> 'ults')::int as me_ults,
       (f -> 'me' ->> 'firstUlt')::numeric as me_first_ult,
       (f -> 'them' ->> 'hp')::int as opp_hp,
       (f -> 'them' ->> 'maxHp')::int as opp_max_hp,
       (f -> 'them' ->> 'dealt')::int as opp_dealt,
       (f -> 'them' ->> 'auto')::int as opp_auto,
       (f -> 'them' ->> 'skill')::int as opp_skill,
       (f -> 'them' ->> 'ult')::int as opp_ult,
       (f -> 'them' ->> 'thorns')::int as opp_thorns,
       (f -> 'them' ->> 'physical')::int as opp_physical,
       (f -> 'them' ->> 'magic')::int as opp_magic,
       (f -> 'them' ->> 'biggest')::int as opp_biggest,
       (f -> 'them' ->> 'taken')::int as opp_taken,
       (f -> 'them' ->> 'fatigue')::int as opp_fatigue,
       (f -> 'them' ->> 'mitigated')::int as opp_mitigated,
       (f -> 'them' ->> 'absorbed')::int as opp_absorbed,
       (f -> 'them' ->> 'invulnerable')::int as opp_invulnerable,
       (f -> 'them' ->> 'healed')::int as opp_healed,
       (f -> 'them' ->> 'regen')::int as opp_regen,
       (f -> 'them' ->> 'lifesteal')::int as opp_lifesteal,
       (f -> 'them' ->> 'potions')::int as opp_potions,
       (f -> 'them' ->> 'revive')::int as opp_revive,
       (f -> 'them' ->> 'shieldGained')::int as opp_shield_gained,
       (f -> 'them' ->> 'autos')::int as opp_autos,
       (f -> 'them' ->> 'crits')::int as opp_crits,
       (f -> 'them' ->> 'casts')::int as opp_casts,
       (f -> 'them' ->> 'stuns')::int as opp_stuns,
       (f -> 'them' ->> 'ults')::int as opp_ults,
       (f -> 'them' ->> 'firstUlt')::numeric as opp_first_ult,
       array(select i ->> 'defId' from jsonb_array_elements(g.value -> 'board' -> 'items') as i) as items,
       case when f is null then null
            else array(select x from jsonb_array_elements_text(f -> 'opp' -> 'items') as x) end as opp_items,
       to_timestamp((g.value ->> 'at')::bigint / 1000.0) as fought_at,
       r.updated_at
from public.ghost_runs r
cross join lateral jsonb_each(r.data -> 'rounds') as g(key, value)
cross join lateral (select g.value -> 'fight' as f) as m;

revoke all on public.ghost_matches from anon, authenticated;

-- Example queries:
--   Champion vs champion win rate (fights logged since Dec 1):
--     select champion, opp_champion, count(*) fights, round(avg(fight_won::int) * 100, 1) win_pct
--     from ghost_matches where opp_champion is not null
--     group by 1, 2 order by 1, 2;
--   Fight length by round (target ~20s):
--     select round, count(*) fights, round(avg(duration), 1) avg_s, max(duration) max_s
--     from ghost_matches where duration is not null group by 1 order by 1;
--   Ghost vs bot opponents, and how close the fights were:
--     select opp_kind, count(*), round(avg(fight_won::int) * 100, 1) win_pct,
--            round(avg(case when fight_won then me_hp::numeric / nullif(me_max_hp, 0) end) * 100, 1) hp_left_pct_when_winning
--     from ghost_matches where opp_kind is not null group by 1;
--   Items on winning boards vs what they faced:
--     select item, count(*) uses, round(avg(fight_won::int) * 100, 1) win_pct
--     from ghost_matches, unnest(items) item where round >= 8 group by 1 having count(*) >= 20 order by 3 desc;
