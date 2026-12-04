import { getDef, ITEM_BY_ID, RECIPES, SHAPES } from '../data';

export const BOARD_W = 9;
export const BOARD_H = 6;

export interface Placed {
  uid: number;
  defId: string;
  x: number;
  y: number;
  /** Quarter turns clockwise from the defined shape: 0 = as defined, 1 = 90°, 2 = 180°, 3 = 270°. */
  rot: Rot;
}

/** Quarter turns clockwise (odd values swap width and height). */
export type Rot = 0 | 1 | 2 | 3;
export const ROTS: readonly Rot[] = [0, 1, 2, 3];
/** Any stored value (old snapshots used 0/1, true/false) as a valid rotation. */
export const normRot = (v: unknown): Rot => ((Number(v) | 0) & 3) as Rot;

/** Champion upgrades taken this run (Hektor): 'a1' / 'a2' upgrade a skill, 'ult' the ultimate. */
export type Upgrade = 'a1' | 'a2' | 'ult';

export interface Board {
  bags: Placed[];
  items: Placed[];
  /** Champion upgrades (Hektor) ride along with the board, so ghost snapshots and fights carry them. */
  upgrades?: Upgrade[];
}

export type Cell = [number, number];
const key = (x: number, y: number) => `${x},${y}`;

/** Bounding box of an item or bag, in cells. */
export function size(defId: string, rot: Rot): { w: number; h: number } {
  const shape = SHAPES[defId];
  const d = getDef(defId);
  const w0 = shape ? Math.max(...shape.map((r) => r.length)) : d.w;
  const h0 = shape ? shape.length : d.h;
  return rot % 2 ? { w: h0, h: w0 } : { w: w0, h: h0 };
}

const shapeCache = new Map<string, Cell[]>();
/** Filled cells relative to the top-left of the bounding box, turned `rot` quarter turns clockwise. */
export function shapeCells(defId: string, rot: Rot): Cell[] {
  const k = `${defId}:${rot}`;
  const hit = shapeCache.get(k);
  if (hit) return hit;
  const shape = SHAPES[defId];
  const out: Cell[] = [];
  if (shape) {
    let cells: Cell[] = [];
    shape.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && cells.push([x, y])));
    let h = shape.length;
    let w = Math.max(...shape.map((r) => r.length));
    for (let i = 0; i < rot; i++) {
      const hh = h;
      cells = cells.map(([x, y]) => [hh - 1 - y, x] as Cell);
      [w, h] = [h, w];
    }
    out.push(...cells.sort((a, b) => a[1] - b[1] || a[0] - b[0]));
  } else {
    const { w, h } = size(defId, rot);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push([x, y]);
  }
  shapeCache.set(k, out);
  return out;
}

/** Number of backpack cells an item takes. */
export const cellCount = (defId: string) => shapeCells(defId, 0).length;

export function cellsOf(p: Pick<Placed, 'defId' | 'x' | 'y' | 'rot'>): Cell[] {
  return shapeCells(p.defId, p.rot).map(([dx, dy]) => [p.x + dx, p.y + dy] as Cell);
}

const inBounds = ([x, y]: Cell) => x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H;

export function bagCellSet(board: Board, ignoreBagUid?: number): Set<string> {
  const s = new Set<string>();
  for (const b of board.bags) if (b.uid !== ignoreBagUid) for (const [x, y] of cellsOf(b)) s.add(key(x, y));
  return s;
}

function itemCellSet(board: Board, ignoreUid?: number): Set<string> {
  const s = new Set<string>();
  for (const it of board.items) if (it.uid !== ignoreUid) for (const [x, y] of cellsOf(it)) s.add(key(x, y));
  return s;
}

/** An item must sit fully on bag cells and not overlap another item. */
export function canPlaceItem(board: Board, p: Omit<Placed, 'uid'>, ignoreUid?: number): boolean {
  const bags = bagCellSet(board);
  const used = itemCellSet(board, ignoreUid);
  return cellsOf(p).every((c) => inBounds(c) && bags.has(key(...c)) && !used.has(key(...c)));
}

/** A bag must be in bounds, not overlap other bags, and touch an existing bag along an edge. */
export function canPlaceBag(board: Board, p: Omit<Placed, 'uid'>, ignoreUid?: number): boolean {
  const bags = bagCellSet(board, ignoreUid);
  const cells = cellsOf(p);
  if (!cells.every((c) => inBounds(c) && !bags.has(key(...c)))) return false;
  if (bags.size === 0) return true;
  return cells.some(([x, y]) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => bags.has(key(x + dx, y + dy))),
  );
}

/** Items sitting on a bag (any cell overlapping). */
export function itemsOnBag(board: Board, bag: Placed): Placed[] {
  const bc = new Set(cellsOf(bag).map((c) => key(...c)));
  return board.items.filter((it) => cellsOf(it).some((c) => bc.has(key(...c))));
}

export function areAdjacent(a: Placed, b: Placed): boolean {
  const bc = new Set(cellsOf(b).map((c) => key(...c)));
  return cellsOf(a).some(([x, y]) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => bc.has(key(x + dx, y + dy))),
  );
}

export function neighbours(board: Board, it: Placed): Placed[] {
  return board.items.filter((o) => o.uid !== it.uid && areAdjacent(it, o));
}

/** Finds the first free spot (row-major, in each rotation). */
export function findSpot(board: Board, defId: string): Omit<Placed, 'uid'> | null {
  for (const rot of ROTS)
    for (let y = 0; y < BOARD_H; y++)
      for (let x = 0; x < BOARD_W; x++) {
        const p = { defId, x, y, rot };
        if (canPlaceItem(board, p)) return p;
      }
  return null;
}

export function findBagSpot(board: Board, defId: string): Omit<Placed, 'uid'> | null {
  for (const rot of ROTS)
    for (let y = 0; y < BOARD_H; y++)
      for (let x = 0; x < BOARD_W; x++) {
        const p = { defId, x, y, rot };
        if (canPlaceBag(board, p)) return p;
      }
  return null;
}

/** Free spot for an item that overlaps the given cells as much as possible. */
export function bestSpot(board: Board, defId: string, preferCells: Set<string>): Omit<Placed, 'uid'> | null {
  let best: Omit<Placed, 'uid'> | null = null;
  let bestScore = -1;
  for (const rot of ROTS)
    for (let y = 0; y < BOARD_H; y++)
      for (let x = 0; x < BOARD_W; x++) {
        const p = { defId, x, y, rot };
        if (!canPlaceItem(board, p)) continue;
        const score = cellsOf(p).filter((c) => preferCells.has(key(...c))).length;
        if (score > bestScore) {
          best = p;
          bestScore = score;
        }
      }
  return best;
}

/** The recipe result for two item ids, in either order. */
export function recipeFor(a: string, b: string): string | null {
  return RECIPES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))?.result ?? null;
}

export interface PendingMerge {
  a: Placed;
  b: Placed;
  result: string;
}

/** Adjacent recipe pairs on the board, each item used at most once. */
export function pendingMerges(board: Board): PendingMerge[] {
  const used = new Set<number>();
  const out: PendingMerge[] = [];
  for (const r of RECIPES)
    for (const a of board.items) {
      if (used.has(a.uid) || a.defId !== r.a) continue;
      const b = board.items.find((o) => !used.has(o.uid) && o.defId === r.b && areAdjacent(a, o));
      if (b) {
        used.add(a.uid).add(b.uid);
        out.push({ a, b, result: r.result });
      }
    }
  return out;
}

/**
 * Applies merges in place. The result goes where it fits best (overlapping the old
 * pair's space first). Returns merged results plus any that had to go to storage.
 */
export function applyMerges(board: Board, nextUid: () => number, only?: (m: PendingMerge) => boolean): { merged: Placed[]; toStorage: string[] } {
  const merged: Placed[] = [];
  const toStorage: string[] = [];
  for (const m of pendingMerges(board)) {
    if (only && !only(m)) continue;
    const oldCells = new Set([...cellsOf(m.a), ...cellsOf(m.b)].map((c) => key(...c)));
    board.items = board.items.filter((i) => i.uid !== m.a.uid && i.uid !== m.b.uid);
    if (!ITEM_BY_ID[m.result]) continue;
    const best = bestSpot(board, m.result, oldCells);
    if (best) {
      const placed = { ...best, uid: nextUid() };
      board.items.push(placed);
      merged.push(placed);
    } else toStorage.push(m.result);
  }
  return { merged, toStorage };
}
