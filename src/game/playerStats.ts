/**
 * Lifetime player stats on this device (Roger, Dec 2): per-champion fight record, runs, average
 * wins per run, best run and 10-win runs, plus the perfect-run streak (10-win runs in a row,
 * across champions). Unlike past runs (last 10 only), these totals are never trimmed.
 * On first use they are seeded from the past runs already on the device.
 */
import { START_LIVES, WINS_TO_WIN } from './run';
import { loadPastRuns, type PastRun } from './runHistory';

const KEY = 'backpack-battler:stats:v1';
/** Run ids already counted, so the same run is never added twice. Only the latest few are needed. */
const MAX_COUNTED = 50;

export interface ChampStats {
  runs: number;
  fightWins: number;
  fightLosses: number;
  /** Sum of each run's wins, for the average. */
  runWins: number;
  bestRun: number;
  /** Runs that reached 10 wins. */
  perfectRuns: number;
}

export interface PlayerStats {
  version: 1;
  champs: Record<string, ChampStats>;
  /** 10-win runs in a row (any champion); a run that ends short of 10 wins resets it. */
  streak: number;
  bestStreak: number;
  counted: string[];
}

const empty = (): PlayerStats => ({ version: 1, champs: {}, streak: 0, bestStreak: 0, counted: [] });
export const emptyChamp = (): ChampStats => ({ runs: 0, fightWins: 0, fightLosses: 0, runWins: 0, bestRun: 0, perfectRuns: 0 });

function save(stats: PlayerStats) {
  try { localStorage.setItem(KEY, JSON.stringify(stats)); } catch { /* no storage: stats just aren't kept */ }
}

/** Adds one finished run to the totals (no-op if it was already counted). */
function add(stats: PlayerStats, run: PastRun) {
  if (stats.counted.includes(run.runId)) return;
  stats.counted = [...stats.counted, run.runId].slice(-MAX_COUNTED);
  const c = (stats.champs[run.championId] ??= emptyChamp());
  const perfect = run.wins >= WINS_TO_WIN;
  c.runs++;
  c.fightWins += run.wins;
  // A finished run either reached 10 wins or ran out of lives; lives lost = fights lost.
  c.fightLosses += Math.max(0, START_LIVES - run.lives);
  c.runWins += run.wins;
  c.bestRun = Math.max(c.bestRun, run.wins);
  if (perfect) c.perfectRuns++;
  stats.streak = perfect ? stats.streak + 1 : 0;
  stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
}

/** Stats on this device. The first time, they are built from the saved past runs (oldest first). */
export function loadStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as PlayerStats;
      if (s && s.version === 1 && s.champs) return { ...empty(), ...s, counted: Array.isArray(s.counted) ? s.counted : [] };
    }
  } catch { /* fall through and rebuild */ }
  const stats = empty();
  for (const r of [...loadPastRuns()].reverse()) add(stats, r);
  save(stats);
  return stats;
}

/** Counts a finished run. Call once when a run ends (repeat calls with the same run id are ignored). */
export function recordRunStats(run: PastRun): PlayerStats {
  const stats = loadStats();
  add(stats, run);
  save(stats);
  return stats;
}

export function champStats(stats: PlayerStats, championId: string): ChampStats {
  return stats.champs[championId] ?? emptyChamp();
}

/** Average wins per run, one decimal place. */
export const avgWins = (c: ChampStats) => (c.runs ? Math.round((c.runWins / c.runs) * 10) / 10 : 0);
