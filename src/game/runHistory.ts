/**
 * Finished runs, kept on this device so the end screen can show past runs.
 * Only the most recent MAX_PAST runs are kept; each holds its full round history (with boards).
 */
import { BAG_BY_ID, ITEM_BY_ID, migrateId } from '../data';
import type { Board } from './grid';
import { type RoundRecord, type RunState } from './run';
import { beatsProfile } from './challenge';

export const MAX_PAST = 10;
const KEY = 'backpack-battler:past-runs:v1';

export interface PastRun {
  runId: string;
  championId: string;
  wins: number;
  lives: number;
  endedAt: number;
  history: RoundRecord[];
  /** A "Beat my profile" challenge run: whose profile, the wins to beat, and whether it was beaten. */
  challenge?: { ownerId: string; ownerName: string; target: number; beat: boolean };
}

export function summarize(run: RunState, endedAt = Date.now()): PastRun {
  const c = run.challenge;
  return {
    runId: run.runId ?? `local-${run.seed}`, championId: run.championId, wins: run.wins, lives: run.lives, endedAt, history: run.history,
    ...(c ? { challenge: { ownerId: c.ownerId, ownerName: c.ownerName, target: c.target, beat: beatsProfile(c, run.wins) } } : {}),
  };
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

/** Adds a finished run (once per run id) and trims the list. Returns the new list. */
export function rememberRun(run: PastRun): PastRun[] {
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
