/**
 * Async PvP ghosts (Backpack Battles style).
 *
 * Every round a player fights, we snapshot their whole board (champion, bags, item positions
 * and rotations, round, wins, lives) into a "ghost run". Later players with the same number of wins fight
 * those snapshots instead of a bot. Bots fill the rest of the opponent pool.
 *
 * Snapshots store item ids only. When items change (renamed, removed, reshaped), a snapshot is
 * repaired on load: unknown ids are dropped, items whose shape no longer fits are moved to the
 * nearest free spot or dropped, and the dropped names are kept so the fight screen can say so.
 */
import { BAG_BY_ID, CHAMPIONS, ITEM_BY_ID, migrateId } from '../data';
import { Rng, hashSeed } from '../sim/rng';
import { canPlaceBag, canPlaceItem, findSpot, normRot, type Board, type Placed } from './grid';
import type { RunState } from './run';

export const GHOST_VERSION = 1;
/** Stamped on every run this build records. Date-based, so builds compare as strings. */
export const GAME_BUILD = '2026-11-30.2';
/**
 * Runs recorded by older builds are ignored (never loaded as opponents). Bump this to GAME_BUILD
 * when items change so much that old boards no longer make sense, e.g. when basic components
 * became 2 cells (Roger, Nov 30). Old rows stay in storage for analytics; they just aren't fought.
 */
export const POOL_MIN_BUILD = '2026-11-30.2';
export const isCurrentBuild = (build: unknown) => typeof build === 'string' && build >= POOL_MIN_BUILD;

export interface GhostRound {
  round: number;
  /** Record going into this fight. */
  wins: number;
  lives: number;
  board: Board;
  /** Result of this fight for the ghost's owner, once known. */
  won?: boolean;
}

export interface GhostRun {
  v: number;
  runId: string;
  championId: string;
  /** Viewer id of whoever played it (artifact user id), never a name. Absent for seeded or local runs. */
  ownerId?: string | null;
  source: 'player' | 'seed';
  build: string;
  createdAt: number;
  updatedAt: number;
  /** Keyed by round number as a string (JSON object keys). */
  rounds: Record<string, GhostRound>;
  done?: boolean;
  finalWins?: number;
}

/** Where ghost runs are kept: the artifact's shared database, Supabase (hosted build), localStorage, or nothing (tests). */
export interface GhostBackend {
  kind: 'shared' | 'supabase' | 'local' | 'memory';
  load(): Promise<GhostRun[]>;
  save(run: GhostRun): Promise<void>;
  ownerId?: string | null;
  /** Display names for owner ids (resolved on demand, never stored). */
  names?(ids: string[]): Promise<Record<string, string>>;
}

export interface GhostOpponent {
  runId: string;
  championId: string;
  board: Board;
  name: string;
  wins: number;
  lives: number;
  /** Items in the snapshot that no longer exist or no longer fit. */
  dropped: string[];
}

/** Rebuilds a stored board against the current item data. */
export function restoreBoard(stored: Board): { board: Board; dropped: string[] } {
  const board: Board = { bags: [], items: [] };
  const dropped: string[] = [];
  let uid = 1;
  for (const b of stored?.bags ?? []) {
    if (!BAG_BY_ID[b.defId]) { dropped.push(b.defId); continue; }
    const p = { defId: b.defId, x: b.x | 0, y: b.y | 0, rot: normRot(b.rot) };
    if (canPlaceBag(board, p)) board.bags.push({ ...p, uid: uid++ });
    else dropped.push(b.defId);
  }
  const moved: string[] = [];
  for (const raw of stored?.items ?? []) {
    const it = { ...raw, defId: migrateId(raw.defId) };
    if (!ITEM_BY_ID[it.defId]) { dropped.push(it.defId); continue; }
    const p = { defId: it.defId, x: it.x | 0, y: it.y | 0, rot: normRot(it.rot) };
    if (canPlaceItem(board, p)) board.items.push({ ...p, uid: uid++ });
    else moved.push(it.defId);
  }
  // Items whose shape changed since the snapshot: put them wherever they still fit.
  for (const id of moved) {
    const spot = findSpot(board, id);
    if (spot) board.items.push({ ...spot, uid: uid++ });
    else dropped.push(id);
  }
  return { board, dropped: dropped.map((id) => ITEM_BY_ID[id]?.name ?? BAG_BY_ID[id]?.name ?? id) };
}

const strip = (p: Placed) => ({ defId: p.defId, x: p.x, y: p.y, rot: p.rot });
const snapshotBoard = (b: Board): Board => ({ bags: b.bags.map(strip), items: b.items.map(strip) }) as Board;

export const newRunId = (seed: number) => `${Date.now().toString(36)}-${(seed >>> 0).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

const NAME_FALLBACK = 'A player';
/** Opponent slots per round: ghosts with the same wins, topped up with bots. */
export const POOL_SIZE = 6;

export class GhostPool {
  private runs = new Map<string, GhostRun>();
  private names = new Map<string, string>();
  private backend: GhostBackend = memoryBackend();
  private saving = new Map<string, Promise<void>>();
  private dirty = new Set<string>();
  loaded = false;

  get kind() { return this.backend.kind; }
  get size() { return this.runs.size; }
  /** Number of runs that have a snapshot for this round. */
  countForRound(round: number) {
    let n = 0;
    for (const r of this.runs.values()) if (r.rounds[String(round)]) n++;
    return n;
  }
  all(): GhostRun[] { return [...this.runs.values()]; }

  async use(backend: GhostBackend): Promise<void> {
    this.backend = backend;
    await this.refresh();
  }

  async refresh(): Promise<void> {
    try {
      const list = await this.backend.load();
      for (const r of list) if (isGhostRun(r) && isCurrentBuild(r.build)) {
        const mine = this.runs.get(r.runId);
        // Keep our own newer in-memory copy.
        if (!mine || mine.updatedAt <= r.updatedAt) this.runs.set(r.runId, r);
      }
      this.loaded = true;
      await this.resolveNames();
    } catch (e) {
      console.warn('[ghosts] load failed', e);
    }
  }

  private async resolveNames() {
    if (!this.backend.names) return;
    const ids = [...new Set(this.all().map((r) => r.ownerId).filter((x): x is string => !!x && !this.names.has(x)))];
    if (!ids.length) return;
    try {
      const got = await this.backend.names(ids);
      for (const id of ids) if (got[id]) this.names.set(id, got[id]);
    } catch { /* names are cosmetic */ }
  }

  nameOf(r: GhostRun): string {
    if (r.source === 'seed') return 'Seeded run';
    return (r.ownerId && this.names.get(r.ownerId)) || NAME_FALLBACK;
  }

  /** Adds runs directly (seeding, tests). */
  add(...runs: GhostRun[]) {
    for (const r of runs) if (isGhostRun(r)) this.runs.set(r.runId, r);
  }

  /**
   * Records the board a player took into this round's fight, with the result.
   * Called once per fight, after the result is known.
   */
  record(run: RunState, round: number, board: Board, won: boolean, before: { wins: number; lives: number }) {
    if (!run.runId) return;
    const now = Date.now();
    let g = this.runs.get(run.runId);
    if (!g) {
      g = {
        v: GHOST_VERSION, runId: run.runId, championId: run.championId, ownerId: this.backend.ownerId ?? null,
        source: 'player', build: GAME_BUILD, createdAt: now, updatedAt: now, rounds: {},
      };
      this.runs.set(run.runId, g);
    }
    g.rounds[String(round)] = { round, wins: before.wins, lives: before.lives, board: snapshotBoard(board), won };
    g.updatedAt = now;
    g.build = GAME_BUILD;
    if (run.wins >= 10 || run.lives <= 0) { g.done = true; g.finalWins = run.wins; }
    void this.flush(g.runId);
  }

  /** Writes a run, one write at a time per run; a write that lands mid-save is queued. */
  private async flush(runId: string): Promise<void> {
    if (this.saving.has(runId)) { this.dirty.add(runId); return; }
    const g = this.runs.get(runId);
    if (!g) return;
    const p = this.backend.save(structuredClone(g)).catch((e) => console.warn('[ghosts] save failed', e));
    this.saving.set(runId, p);
    await p;
    this.saving.delete(runId);
    if (this.dirty.delete(runId)) await this.flush(runId);
  }

  /** Waits for pending saves (tests, scripts). */
  async settle() {
    while (this.saving.size) await Promise.all(this.saving.values());
  }

  /**
   * Picks this round's opponent from a pool of POOL_SIZE slots: ghosts whose snapshot has exactly
   * the player's win count (Roger, Dec 1: same wins, losses don't matter), never the current run,
   * and bots in any slots left over. A ghost run can hold several snapshots at the same win count
   * (it lost in between); the one nearest this round is used, and ghosts nearest this round fill
   * the pool first. Each slot is equally likely, so with 1 ghost you meet it about 1 round in 6.
   * The previous round's ghost is left out, so the same opponent never comes twice in a row.
   * Returns null for a bot (also when no ghost has the same wins).
   */
  pick(run: RunState): GhostOpponent | null {
    const rng = new Rng(hashSeed(run.seed, 'ghost', run.round, run.history.length));
    const lastGhost = run.history[run.history.length - 1]?.ghost;
    const pool: { r: GhostRun; snap: GhostRound; d: number; tie: number }[] = [];
    for (const r of this.all()) {
      if (r.runId === run.runId || r.runId === lastGhost || !CHAMPIONS[r.championId]) continue;
      let best: GhostRound | null = null;
      for (const s of Object.values(r.rounds)) {
        if (!s || s.wins !== run.wins) continue;
        const d = Math.abs(s.round - run.round), bd = best ? Math.abs(best.round - run.round) : Infinity;
        if (d < bd || (d === bd && best && s.round > best.round)) best = s;
      }
      if (best) pool.push({ r, snap: best, d: Math.abs(best.round - run.round), tie: rng.next() });
    }
    pool.sort((x, y) => x.d - y.d || x.tie - y.tie);
    pool.length = Math.min(pool.length, POOL_SIZE);
    const slot = Math.floor(rng.next() * POOL_SIZE);
    if (slot >= pool.length) return null; // a bot slot
    const { r: chosen, snap } = pool[slot];
    const { board, dropped } = restoreBoard(snap.board);
    if (!board.bags.length) return null;
    return {
      runId: chosen.runId, championId: chosen.championId, board, dropped,
      name: this.nameOf(chosen), wins: snap.wins, lives: snap.lives,
    };
  }
}

export function isGhostRun(r: unknown): r is GhostRun {
  const g = r as GhostRun;
  return !!g && typeof g.runId === 'string' && typeof g.championId === 'string' && !!g.rounds && typeof g.rounds === 'object';
}

export function memoryBackend(): GhostBackend {
  return { kind: 'memory', load: async () => [], save: async () => {} };
}

const LOCAL_KEY = 'backpack-battler:ghosts:v1';
const LOCAL_MAX = 60;

/** Fallback when the shared database isn't available (local dev, a saved copy of the page). */
export function localBackend(): GhostBackend {
  const read = (): GhostRun[] => {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'); } catch { return []; }
  };
  return {
    kind: 'local',
    load: async () => read(),
    save: async (run) => {
      try {
        const list = read().filter((r) => r.runId !== run.runId);
        list.push(run);
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, LOCAL_MAX)));
      } catch { /* storage full or blocked */ }
    },
  };
}

/** The game's one pool. */
export const ghosts = new GhostPool();
