/**
 * Per-fight numbers, shared by the end-of-fight review and the match log saved with each run.
 *
 * Every fight a player plays is saved inside their ghost run (GhostRound.fight), so each match
 * can be analysed on its own: who the opponent was, how long it lasted, HP left, and the same
 * breakdown the Victory / Defeat screen shows. Supabase flattens these into the `ghost_matches`
 * view (supabase/migrations/0002_ghost_matches.sql); `matchRows` does the same for CSV exports.
 */
import { CHAMPIONS } from '../data';
import type { BattleResult } from '../sim/combat';
import type { Board } from './grid';
import type { GhostRun } from './ghosts';

/** Counts read from the fight's event log, per side [you, enemy] (what the review screen shows). */
export interface ReviewStats {
  dealt: number; phys: number; magic: number; skillDmg: number; thorns: number; biggest: number;
  autos: number; crits: number; casts: number; stuns: number; blocked: number; heal: number; shield: number;
  ultTimes: number[];
}

export function reviewStats(result: BattleResult, champions: [string, string]): [ReviewStats, ReviewStats] {
  const mk = (): ReviewStats => ({ dealt: 0, phys: 0, magic: 0, skillDmg: 0, thorns: 0, biggest: 0, autos: 0, crits: 0, casts: 0, stuns: 0, blocked: 0, heal: 0, shield: 0, ultTimes: [] });
  const st: [ReviewStats, ReviewStats] = [mk(), mk()];
  for (const e of result.events) {
    switch (e.kind) {
      case 'hit': {
        const a = st[e.side], d = Math.round(e.amount - e.blocked);
        a.dealt += d;
        if (e.magic) a.magic += d; else a.phys += d;
        if (e.skill) a.skillDmg += d; else a.autos++;
        if (e.crit) a.crits++;
        a.biggest = Math.max(a.biggest, d);
        st[1 - e.side].blocked += Math.round(e.blocked);
        break;
      }
      case 'thorns': st[e.side].thorns += Math.round(e.amount); st[e.side].dealt += Math.round(e.amount); break;
      case 'cast': st[e.side].casts++; break;
      case 'stun': st[e.side].stuns++; break;
      case 'heal': st[e.side].heal += Math.round(e.amount); break;
      case 'shield': st[e.side].shield += Math.round(e.amount); break;
      case 'ult':
        st[e.side].ultTimes.push(e.t);
        if (CHAMPIONS[champions[e.side]]?.ult.kind === 'taunt') st[e.side].shield += Math.round(e.amount);
        break;
    }
  }
  return st;
}

/** One side's numbers for a saved match. All whole numbers except firstUlt (seconds, 1 decimal). */
export interface MatchSide {
  hp: number; maxHp: number;
  /** Damage landed after the target's armor / MR, total and split. */
  dealt: number; auto: number; skill: number; ult: number; thorns: number; physical: number; magic: number;
  biggest: number;
  /** Damage taken (enemy + fatigue), what this side's armor / MR stopped, and what its shields soaked. */
  taken: number; fatigue: number; mitigated: number; absorbed: number;
  /** Damage this side ignored while invulnerable (e.g. a revive's fall). */
  invulnerable: number;
  healed: number; regen: number; lifesteal: number; potions: number; revive: number; shieldGained: number;
  autos: number; crits: number; casts: number; stuns: number; ults: number; firstUlt: number | null;
}

/** The fight saved with each round of a ghost run. */
export interface MatchLog {
  /** Opponent: a recorded player board (ghost) or a generated bot. */
  opp: {
    /** 'boss' = a Gauntlet boss board (its id in `boss`). */
    kind: 'ghost' | 'bot' | 'boss';
    champion: string;
    boss?: string;
    /** Ghost run id and that run's record going into the fight (ghosts only). */
    runId?: string; wins?: number; lives?: number;
    /** Item ids on the opponent's board as it fought (bot boards aren't stored anywhere else). */
    items: string[];
  };
  /** Seconds. */
  duration: number;
  me: MatchSide;
  them: MatchSide;
}

export interface FightLike {
  enemySource: 'ghost' | 'bot' | 'boss';
  boss?: string;
  ghost?: { runId: string; wins: number; lives: number };
  champions: [string, string];
  enemyBoard: Board;
  result: BattleResult;
}

export function matchLog(setup: FightLike): MatchLog {
  const { result, champions } = setup;
  const st = reviewStats(result, champions);
  const last = result.snapshots[result.snapshots.length - 1];
  const n = Math.round;
  const side = (i: 0 | 1): MatchSide => {
    const T = result.totals[i], s = st[i];
    return {
      hp: last ? Math.max(0, n(last.hp[i])) : 0, maxHp: last ? n(last.maxHp[i]) : 0,
      dealt: n(T.dealt.auto + T.dealt.skill + (T.dealt.ult ?? 0) + T.dealt.thorns),
      auto: n(T.dealt.auto), skill: n(T.dealt.skill), ult: n(T.dealt.ult ?? 0), thorns: n(T.dealt.thorns),
      physical: n(T.dealt.physical), magic: n(T.dealt.magic), biggest: s.biggest,
      taken: n(T.taken.enemy + T.taken.fatigue), fatigue: n(T.taken.fatigue), mitigated: n(T.mitigated), absorbed: n(T.absorbed),
      invulnerable: n(T.invulnerable ?? 0),
      healed: n(T.healed.regen + T.healed.lifesteal + T.healed.items + T.healed.revive),
      regen: n(T.healed.regen), lifesteal: n(T.healed.lifesteal), potions: n(T.healed.items), revive: n(T.healed.revive),
      shieldGained: n(T.shieldGained),
      autos: s.autos, crits: s.crits, casts: s.casts, stuns: s.stuns,
      ults: s.ultTimes.length, firstUlt: s.ultTimes.length ? Math.round(s.ultTimes[0] * 10) / 10 : null,
    };
  };
  const g = setup.enemySource === 'ghost' ? setup.ghost : undefined;
  return {
    opp: {
      kind: g ? 'ghost' : setup.enemySource === 'boss' ? 'boss' : 'bot', champion: champions[1],
      ...(setup.boss ? { boss: setup.boss } : {}),
      ...(g ? { runId: g.runId, wins: g.wins, lives: g.lives } : {}),
      items: setup.enemyBoard.items.map((i) => i.defId),
    },
    duration: Math.round(result.duration * 10) / 10,
    me: side(0),
    them: side(1),
  };
}

/** Column order of the match export, matching the ghost_matches view. */
export const MATCH_COLUMNS = [
  'run_id', 'build', 'champion', 'round', 'wins_before', 'lives_before', 'fight_won', 'run_done', 'run_won', 'run_wins',
  'opp_kind', 'opp_champion', 'opp_run_id', 'opp_wins', 'opp_lives', 'duration',
  ...(['me', 'opp'] as const).flatMap((p) => [
    'hp', 'max_hp', 'dealt', 'auto', 'skill', 'ult', 'thorns', 'physical', 'magic', 'biggest', 'taken', 'fatigue', 'mitigated',
    'absorbed', 'invulnerable', 'healed', 'regen', 'lifesteal', 'potions', 'revive', 'shield_gained', 'autos', 'crits', 'casts', 'stuns', 'ults', 'first_ult',
  ].map((c) => `${p}_${c}`)),
  'items', 'opp_items', 'fought_at',
] as const;

type Cell = string | number | boolean | null;

/** One flat row per fight in a run (fights saved before match logging have blank match columns). */
export function matchRows(run: GhostRun): Record<string, Cell>[] {
  const rounds = Object.values(run.rounds).sort((a, b) => a.round - b.round);
  const last = rounds[rounds.length - 1];
  const runWins = run.finalWins ?? (last ? last.wins + (last.won ? 1 : 0) : 0);
  return rounds.map((r) => {
    const f = r.fight;
    const sideCols = (p: 'me' | 'opp', s?: MatchSide) => {
      const v = (x: keyof MatchSide) => (s ? s[x] : null);
      return {
        [`${p}_hp`]: v('hp'), [`${p}_max_hp`]: v('maxHp'), [`${p}_dealt`]: v('dealt'), [`${p}_auto`]: v('auto'),
        [`${p}_skill`]: v('skill'), [`${p}_ult`]: v('ult'), [`${p}_thorns`]: v('thorns'), [`${p}_physical`]: v('physical'),
        [`${p}_magic`]: v('magic'), [`${p}_biggest`]: v('biggest'), [`${p}_taken`]: v('taken'), [`${p}_fatigue`]: v('fatigue'), [`${p}_mitigated`]: v('mitigated'),
        [`${p}_absorbed`]: v('absorbed'), [`${p}_invulnerable`]: v('invulnerable'), [`${p}_healed`]: v('healed'), [`${p}_regen`]: v('regen'),
        [`${p}_lifesteal`]: v('lifesteal'), [`${p}_potions`]: v('potions'), [`${p}_revive`]: v('revive'),
        [`${p}_shield_gained`]: v('shieldGained'), [`${p}_autos`]: v('autos'), [`${p}_crits`]: v('crits'), [`${p}_casts`]: v('casts'),
        [`${p}_stuns`]: v('stuns'), [`${p}_ults`]: v('ults'), [`${p}_first_ult`]: v('firstUlt'),
      };
    };
    return {
      run_id: run.runId, build: run.build, champion: run.championId, round: r.round,
      wins_before: r.wins, lives_before: r.lives, fight_won: r.won ?? null,
      run_done: !!run.done, run_won: !!run.done && runWins >= 10, run_wins: runWins,
      opp_kind: f?.opp.kind ?? null, opp_champion: f?.opp.champion ?? null, opp_run_id: f?.opp.runId ?? null,
      opp_wins: f?.opp.wins ?? null, opp_lives: f?.opp.lives ?? null, duration: f?.duration ?? null,
      ...sideCols('me', f?.me), ...sideCols('opp', f?.them),
      items: (r.board?.items ?? []).map((i) => i.defId).join(' '),
      opp_items: f ? f.opp.items.join(' ') : null,
      fought_at: r.at ? new Date(r.at).toISOString() : null,
    };
  });
}

/** Rows to CSV with the standard quoting (fields with commas, quotes or newlines are quoted). */
export function toCsv(rows: Record<string, Cell>[], columns: readonly string[] = MATCH_COLUMNS): string {
  const esc = (v: Cell | undefined) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}
