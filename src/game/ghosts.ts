/**
 * Async PvP ghosts (Backpack Battles style).
 *
 * Every round a player fights, we snapshot their whole board (champion, bags, item positions
 * and rotations, round, wins, lives) into a "ghost run". Later players at the same round fight
 * those snapshots instead of a bot. Bots are only the fallback when no ghost exists for a round.
 *
 * Snapshots store item ids only. When items change (renamed, removed, reshaped), a snapshot is
 * repaired on load: unknown ids are dropped, items whose shape no longer fits are moved to the
 * nearest free spot or dropped, and the dropped names are kept so the fight screen can say so.
 */
import { BAG_BY_ID, CHAMPIONS, ITEM_BY_ID, migrateId } from '../data';
import { isUnlocked } from './devUnlock';
import { Rng, hashSeed } from '../sim/rng';
import { canPlaceBag, canPlaceItem, findSpot, normRot, type Board, type Placed } from './grid';
import type { RunState } from './run';
import { getPlayerName, safeName } from './playerName';
import type { MatchLog } from './matchLog';

export const GHOST_VERSION = 1;
/** Stamped on every run this build records. Date-based, so builds compare as strings. */
export const GAME_BUILD = '2026-12-01.2';
/**
 * Runs recorded by older builds are ignored (never loaded as opponents). Bump this to GAME_BUILD
 * when items change so much that old boards no longer make sense, e.g. when basic components
 * became 2 cells (Roger, Nov 30) and the Dec 1 item tree restructure. Old rows stay in storage for analytics; they just aren't fought.
 */
export const POOL_MIN_BUILD = '2026-12-01.2';
export const isCurrentBuild = (build: unknown) => typeof build === 'string' && build >= POOL_MIN_BUILD;

export interface GhostRound {
  round: number;
  /** Record going into this fight. */
  wins: number;
  lives: number;
  board: Board;
  /** Result of this fight for the ghost's owner, once known. */
  won?: boolean;
  /** The fight itself: opponent, length, HP left and the review numbers (absent before match logging shipped, Dec 2026). */
  fight?: MatchLog;
  /** When the fight was played (ms since epoch). */
  at?: number;
}

export interface GhostRun {
  v: number;
  runId: string;
  championId: string;
  /** Viewer id of whoever played it (artifact user id), never a name. Absent for seeded or local runs. */
  ownerId?: string | null;
  /** Name the player chose on the menu (cleaned, max NAME_MAX). Shown to opponents; absent if none was set. */
  playerName?: string;
  source: 'player' | 'seed';
  build: string;
  createdAt: number;
  updatedAt: number;
  /** Keyed by round number as a string (JSON object keys). */
  rounds: Record<string, GhostRound>;
  done?: boolean;
  finalWins?: number;
  /** Set when the run is shared (Roger, Dec 4): the opponent's board in the last fight, for short links. */
  final?: { enemyBoard: Board };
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
  // Champion upgrades (Hektor) come back as they were; anything unknown is dropped.
  const ups = (stored?.upgrades ?? []).filter((u): u is 'a1' | 'a2' => u === 'a1' || u === 'a2');
  if (ups.length) board.upgrades = ups;
  return { board, dropped: dropped.map((id) => ITEM_BY_ID[id]?.name ?? BAG_BY_ID[id]?.name ?? id) };
}

const strip = (p: Placed) => ({ defId: p.defId, x: p.x, y: p.y, rot: p.rot });
const snapshotBoard = (b: Board): Board => ({ bags: b.bags.map(strip), items: b.items.map(strip), ...(b.upgrades?.length ? { upgrades: [...b.upgrades] } : {}) }) as Board;

export const newRunId = (seed: number) => `${Date.now().toString(36)}-${(seed >>> 0).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

const NAME_FALLBACK = 'A player';
/** Opponent slots per round: the closest ghosts, topped up with bots. */
export const POOL_SIZE = 6;

export class GhostPool {
  private runs = new Map<string, GhostRun>();
  private names = new Map<string, string>();
  /** Name saved with runs recorded from now on (the menu's name; tests swap it). */
  playerName: () => string = getPlayerName;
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

  /** The ghost's chosen name (offensive names are hidden), else the player's profile name (prototype), else "A player". */
  nameOf(r: GhostRun): string {
    if (r.source === 'seed') return 'Seeded run';
    return safeName(r.playerName) || safeName(r.ownerId && this.names.get(r.ownerId)) || NAME_FALLBACK;
  }

  /** A recorded run by id (this session's own runs and loaded ghosts). */
  get(runId: string): GhostRun | undefined { return this.runs.get(runId); }

  /**
   * Short share links (Roger, Dec 4): makes sure the run is stored with its last fight's enemy
   * board. Resolves true once saved to Supabase; false if the run isn't here, isn't on Supabase,
   * or the save fails (the caller then falls back to a link that carries everything).
   */
  async storeForShare(runId: string, enemyBoard: Board | undefined): Promise<boolean> {
    const g = this.runs.get(runId);
    if (!g || this.backend.kind !== 'supabase') return false;
    if (enemyBoard && !g.final) g.final = { enemyBoard: snapshotBoard(enemyBoard) };
    await this.saving.get(runId);
    try {
      await this.backend.save(structuredClone(g));
      return true;
    } catch (e) {
      console.warn('[ghosts] share save failed', e);
      return false;
    }
  }

  /** Adds runs directly (seeding, tests). */
  add(...runs: GhostRun[]) {
    for (const r of runs) if (isGhostRun(r)) this.runs.set(r.runId, r);
  }

  /**
   * Records the board a player took into this round's fight, with the result.
   * Called once per fight, after the result is known.
   */
  record(run: RunState, round: number, board: Board, won: boolean, before: { wins: number; lives: number }, fight?: MatchLog) {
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
    g.rounds[String(round)] = { round, wins: before.wins, lives: before.lives, board: snapshotBoard(board), won, ...(fight ? { fight } : {}), at: now };
    g.updatedAt = now;
    g.build = GAME_BUILD;
    // Latest name each round, so a rename mid-run shows from the next fight on.
    const name = safeName(this.playerName());
    if (name) g.playerName = name; else delete g.playerName;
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
   * This round's opponent pool: up to POOL_SIZE ghosts at this round with the closest record (never
   * the current run, never the previous round's ghost), plus which of the POOL_SIZE slots the fight
   * will use. Slots past the ghosts are bots. Ghosts of unreleased champions only count on devices
   * that unlocked that champion (Roger, Dec 4). Seeded by the run, so the shop can show the same pool
   * the fight draws from (as long as no new ghosts arrive in between).
   */
  matchup(run: RunState): { ghosts: GhostRun[]; slot: number } {
    const key = String(run.round);
    const rng = new Rng(hashSeed(run.seed, 'ghost', run.round, run.history.length));
    const recDiff = (r: GhostRun) => {
      const s = r.rounds[key];
      return Math.abs(s.wins - run.wins) + 0.5 * Math.abs(s.lives - run.lives);
    };
    const lastGhost = run.history[run.history.length - 1]?.ghost;
    const pool = this.all()
      .filter((r) => r.runId !== run.runId && r.runId !== lastGhost && r.rounds[key] && CHAMPIONS[r.championId] && isUnlocked(r.championId))
      .map((r) => ({ r, d: recDiff(r), tie: rng.next() }))
      .sort((x, y) => x.d - y.d || x.tie - y.tie)
      .slice(0, POOL_SIZE)
      .map((x) => x.r);
    return { ghosts: pool, slot: Math.floor(rng.next() * POOL_SIZE) };
  }

  /** The opponent a pool ghost plays at the run's round, or null if its board is empty after repair. */
  opponent(run: RunState, chosen: GhostRun): GhostOpponent | null {
    const snap = chosen.rounds[String(run.round)];
    const { board, dropped } = restoreBoard(snap.board);
    if (!board.bags.length) return null;
    return {
      runId: chosen.runId, championId: chosen.championId, board, dropped,
      name: this.nameOf(chosen), wins: snap.wins, lives: snap.lives,
    };
  }

  /**
   * Picks this round's opponent from the pool (see matchup). Each slot is equally likely, so with
   * 1 ghost you meet it about 1 round in 6: repeats happen, just not every time. Returns null for a bot.
   */
  pick(run: RunState): GhostOpponent | null {
    const { ghosts: pool, slot } = this.matchup(run);
    if (slot >= pool.length) return null; // a bot slot
    return this.opponent(run, pool[slot]);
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
