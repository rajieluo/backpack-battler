/**
 * Finished runs, kept on this device so the end screen can show past runs.
 * Only the most recent MAX_PAST runs are kept; each holds its full round history (with boards).
 */
import { BAG_BY_ID, ITEM_BY_ID, migrateId } from '../data';
import type { Board } from './grid';
import { WINS_TO_WIN, type RoundRecord, type RunState } from './run';

export const MAX_PAST = 10;
const KEY = 'backpack-battler:past-runs:v1';
const STREAK_KEY = 'backpack-battler:win-streak:v1';

export interface PastRun {
  runId: string;
  championId: string;
  wins: number;
  lives: number;
  endedAt: number;
  history: RoundRecord[];
}

export function summarize(run: RunState, endedAt = Date.now()): PastRun {
  return { runId: run.runId ?? `local-${run.seed}`, championId: run.championId, wins: run.wins, lives: run.lives, endedAt, history: run.history };
}

/** Saved runs, newest first. */
export function loadPastRuns(): PastRun[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as PastRun[]) : [];
    return Array.isArray(list) ? list.filter((r) => r && Array.isArray(r.history)) : [];
  } catch {
    return [];
  }
}

interface StreakState {
  streak: number;
  /** Run ids already counted, newest first, so a run is only counted once. */
  counted: string[];
}

/** Streak from the saved runs alone (used the first time, before a counter exists). */
function streakFromHistory(list: PastRun[]): number {
  let n = 0;
  for (const r of list) {
    if (r.wins < WINS_TO_WIN) break;
    n++;
  }
  return n;
}

function loadStreak(): StreakState {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (raw) {
      const s = JSON.parse(raw) as StreakState;
      if (s && Number.isFinite(s.streak) && Array.isArray(s.counted)) return s;
    }
  } catch { /* fall back to history */ }
  const list = loadPastRuns();
  return { streak: streakFromHistory(list), counted: list.map((r) => r.runId) };
}

/**
 * Current win streak on this device: finished runs in a row that reached 10 wins, counting back from the latest.
 * Kept as its own counter so it can grow past the 10 runs the history keeps.
 */
export function winStreak(): number {
  return loadStreak().streak;
}

/** Counts a finished run toward the streak (once per run id). Returns the new streak. */
export function recordStreak(run: PastRun): number {
  const s = loadStreak();
  if (s.counted.includes(run.runId)) return s.streak;
  const next: StreakState = { streak: run.wins >= WINS_TO_WIN ? s.streak + 1 : 0, counted: [run.runId, ...s.counted].slice(0, MAX_PAST * 2) };
  try { localStorage.setItem(STREAK_KEY, JSON.stringify(next)); } catch { /* no storage */ }
  return next.streak;
}

/** Adds a finished run (once per run id) and trims the list. Returns the new list. */
export function rememberRun(run: PastRun): PastRun[] {
  recordStreak(run);
  const list = [run, ...loadPastRuns().filter((r) => r.runId !== run.runId)].slice(0, MAX_PAST);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or unavailable: drop the stored boards and try once more with just the results.
    try {
      localStorage.setItem(KEY, JSON.stringify(list.map((r) => ({ ...r, history: r.history.map(({ board, enemyBoard, ...h }) => h) }))));
    } catch {
      /* no storage: past runs just aren't kept */
    }
  }
  return list;
}

/** A stored board made safe to draw: renamed items mapped to their new id, removed ones left out. */
export function drawableBoard(board: Board | undefined): Board | null {
  if (!board) return null;
  const known = (id: string) => !!(ITEM_BY_ID[id] ?? BAG_BY_ID[id]);
  return {
    bags: (board.bags ?? []).filter((b) => known(b.defId)),
    items: (board.items ?? []).map((p) => ({ ...p, defId: migrateId(p.defId) })).filter((p) => known(p.defId)),
  };
}

/** Badge fill and outline by streak length: amber, orange, red, magenta, then violet. */
export function streakColors(streak: number): [number, number] {
  if (streak >= 10) return [0x6d28d9, 0xc4b5fd];
  if (streak >= 5) return [0xbe185d, 0xf9a8d4];
  if (streak >= 3) return [0xdc2626, 0xfca5a5];
  if (streak >= 2) return [0xea580c, 0xfdba74];
  return [0xb45309, 0xfcd34d];
}
