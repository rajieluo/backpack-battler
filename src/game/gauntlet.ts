/**
 * Gauntlet (Roger, Dec 2): a 15-round run with a boss at rounds 5, 10 and 15.
 * - Round 5: a champion Gatekeeper board; rounds 10 and 15: unique bosses with their own kits (data/bosses.ts,
 *   data/bossChampions.ts). One per round is picked each UTC day, the same for everyone.
 * - Stakes: losing to a boss costs 2 lives; beating one gives a pick of 1 of 3 Epics or a free bag expansion.
 * - Scouting: the shop shows the next boss's board from round 1.
 * Rounds in between are fights against other Gauntlet players' recorded boards (their own ghost pool,
 * Roger, Dec 2), with bots filling empty slots. Gauntlet and normal runs never meet.
 */
import { CHAMPIONS, CHAMPION_LIST, ITEMS, ITEM_BY_ID, RARITY_MIN_ROUND } from '../data';
import { BOSSES, type BossDef } from '../data/bosses';
import { BOSS_LAYOUTS } from '../data/bossLayouts';
import { Rng, hashSeed } from '../sim/rng';
import { BOARD_H, BOARD_W, ROTS, canPlaceBag, canPlaceItem, cellCount, findBagSpot, itemsOnBag, size, type Board, type Placed, type Rot } from './grid';
import { itemFit, itemPoolFor } from './bot';
import type { RunState } from './run';

export const GAUNTLET_ROUNDS = 15;
export const BOSS_ROUNDS = [5, 10, 15] as const;
export type BossRound = (typeof BOSS_ROUNDS)[number];
/** Enough to reach the last boss with an average record (~6 normal losses plus a boss loss or two). */
export const GAUNTLET_LIVES = 10;
/** Lives lost to a boss (a normal loss costs 1). */
export const BOSS_LOSS_LIVES = 2;
/** The "free bag expansion" reward. */
export const BAG_REWARD = ['satchel', 'satchel'];
export const BAG_REWARD_ID = 'bags';
/** Player stand-in budget for balancing (scripts/gauntlet.ts): full income, plus roughly one Epic per boss already beaten. */
export const PROXY_MULT: Record<number, number> = { 5: 1, 10: 1.12, 15: 1.15 };

/**
 * Boons for reaching a boss with lives to spare (Roger, Dec 3), by lives left going into the fight:
 * 6+ a shield of 10% max HP, 8+ also half the ultimate charged, 10 (none lost) also +15% damage.
 */
export function bossBoons(lives: number): { shield?: number; ult?: number; damage?: number } | undefined {
  if (lives < 6) return undefined;
  return { shield: 0.1, ...(lives >= 8 ? { ult: 0.5 } : {}), ...(lives >= 10 ? { damage: 0.15 } : {}) };
}
/** The boons in words, for the shop's boss card and the scouting popup. */
export function boonText(lives: number): string {
  const b = bossBoons(lives);
  if (!b) return 'No boons: reach a boss with 6+ lives for a shield';
  return [`🔷 ${Math.round(b.shield! * 100)}% HP shield`, b.ult ? '⚡ half ult charge' : '', b.damage ? `⚔️ +${Math.round(b.damage * 100)}% damage` : ''].filter(Boolean).join(' · ');
}

export const isGauntlet = (run: Pick<RunState, 'mode'> | null | undefined) => run?.mode === 'gauntlet';
export const isBossRound = (round: number) => (BOSS_ROUNDS as readonly number[]).includes(round);

/** Today's key in UTC, so everyone in the world gets the same bosses on the same day. */
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

/** The three bosses of a day: a champion Gatekeeper at round 5, then one of the two unique bosses at rounds 10 and 15. */
export function dailyBosses(day: string): BossDef[] {
  const rng = new Rng(hashSeed('gauntlet', day));
  return BOSS_ROUNDS.map((round) => {
    const pool = BOSSES.filter((b) => b.round === round);
    return pool[Math.floor(rng.next() * pool.length)];
  });
}

/** Is this a unique boss (its own character) rather than a champion board? */
export const isUniqueBoss = (b: BossDef) => !CHAMPION_LIST.some((c) => c.id === b.championId);

export const bossFor = (run: RunState, round = run.round): BossDef | null =>
  isGauntlet(run) && isBossRound(round) ? dailyBosses(run.day ?? dayKey()).find((b) => b.round === round) ?? null : null;

/** The next boss from this round on (this round's if it is a boss round). */
export function nextBoss(run: RunState): BossDef | null {
  const r = BOSS_ROUNDS.find((x) => x >= run.round);
  return r ? bossFor(run, r) : null;
}

export const bossName = (b: BossDef) => {
  const c = CHAMPIONS[b.championId];
  if (isUniqueBoss(b)) return c ? `${c.name}, ${c.title}` : b.championId;
  return `${b.title} ${c?.name.split(' ')[0] ?? b.championId}`;
};

/** Short label for tabs and the menu: "Gatekeeper" for champion boards, the boss's name for unique ones. */
export const bossShortName = (b: BossDef) => (isUniqueBoss(b) ? (CHAMPIONS[b.championId]?.name ?? b.championId).replace(/^(The|Clockwork) /, '') : b.title);

const boardCache = new Map<string, Board>();
/** A boss's board (cached; callers get a copy): its stored layout, or packed now if the layout is stale. */
export function bossBoard(b: BossDef): Board {
  let hit = boardCache.get(b.id);
  if (!hit) {
    hit = storedLayout(b) ?? packBoard(b.items);
    boardCache.set(b.id, hit);
  }
  return structuredClone(hit);
}

/** The pre-packed layout from data/bossLayouts.ts, if it still holds exactly the boss's items and fits. */
export function storedLayout(b: BossDef): Board | null {
  const raw = BOSS_LAYOUTS[b.id];
  if (!raw) return null;
  const [bags, items] = raw.split(' | ').map((part) => part.split(' ').filter(Boolean).map((tok) => {
    const [defId, at] = tok.split('@');
    const [x, y, rot] = at.split(',').map(Number);
    return { defId, x, y, rot: (rot & 3) as Rot };
  }));
  if ([...items.map((i) => i.defId)].sort().join() !== [...b.items].sort().join()) return null;
  const board: Board = { bags: [], items: [] };
  let uid = 1;
  for (const p of bags) {
    if (!canPlaceBag(board, p)) return null;
    board.bags.push({ ...p, uid: uid++ });
  }
  for (const p of items) {
    if (!canPlaceItem(board, p)) return null;
    board.items.push({ ...p, uid: uid++ });
  }
  return board;
}

/**
 * Lays out a boss board from its item list: the starting Backpack with Satchels then Pouches filling the
 * whole grid, items packed biggest first as close to the middle as they fit, then every empty bag trimmed
 * (outermost first, as long as the rest still connect). Fast because the full grid leaves plenty of room.
 */
export function packBoard(items: string[]): Board {
  let uid = 1;
  const board: Board = { bags: [{ uid: uid++, defId: 'backpack', x: 2, y: 1, rot: 0 }], items: [] };
  for (const bag of ['satchel', 'pouch']) for (let s = findBagSpot(board, bag); s; s = findBagSpot(board, bag)) board.bags.push({ ...s, uid: uid++ });
  const order = [...items].sort((a, b) => cellCount(b) - cellCount(a));
  // Spots nearest the middle of the grid first.
  const spots: { x: number; y: number; rot: Rot }[] = [];
  for (const rot of ROTS) for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) spots.push({ x, y, rot });
  const dist = (id: string, p: { x: number; y: number; rot: Rot }) => {
    const { w, h } = size(id, p.rot);
    return Math.abs(p.x + w / 2 - BOARD_W / 2) + Math.abs(p.y + h / 2 - BOARD_H / 2) * 1.3;
  };
  const budget = { left: 20000 };
  const place = (k: number): boolean => {
    if (k === order.length) return true;
    if (--budget.left < 0) return false;
    const id = order[k];
    for (const p of [...spots].sort((a, b) => dist(id, a) - dist(id, b))) {
      const q = { defId: id, ...p };
      if (!canPlaceItem(board, q)) continue;
      board.items.push({ ...q, uid: 100 + k });
      if (place(k + 1)) return true;
      board.items.pop();
      if (budget.left < 0) return false;
    }
    return false;
  };
  if (!place(0)) throw new Error(`Boss board does not fit: ${items.join(', ')}`);
  // Trim empty bags while the rest stay connected to the Backpack, then list bags in connection order
  // (each one touching an earlier one), the order a saved board is rebuilt in.
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = board.bags.length - 1; i > 0; i--) {
      if (itemsOnBag(board, board.bags[i]).length) continue;
      const rest = board.bags.filter((_, k) => k !== i);
      const ordered = connected(rest);
      if (ordered) { board.bags = ordered; changed = true; break; }
    }
  }
  board.items.forEach((it, k) => (it.uid = board.bags.length + 1 + k));
  board.bags.forEach((bg, k) => (bg.uid = k + 1));
  return board;
}

/** The bags in an order where each touches an earlier one (Backpack first), or null if some can't be reached. */
function connected(bags: Placed[]): Placed[] | null {
  const out: Board = { bags: [bags[0]], items: [] };
  const left = bags.slice(1);
  while (left.length) {
    const k = left.findIndex((b) => canPlaceBag(out, b));
    if (k < 0) return null;
    out.bags.push(left.splice(k, 1)[0]);
  }
  return out.bags;
}

/**
 * Reward after beating a boss: three Epics that suit your champion (picked at random among the
 * twelve best fits you don't already own, so the choice varies), plus the bag option.
 */
export function rewardOptions(run: RunState, round: number): string[] {
  const rng = new Rng(hashSeed(run.seed, 'reward', round));
  const pool = itemPoolFor(run.championId)
    .filter((i) => i.rarity === 'Epic' && RARITY_MIN_ROUND.Epic <= round && !ownsItem(run, i.id))
    .sort((a, b) => itemFit(run.championId, b.id) - itemFit(run.championId, a.id))
    .slice(0, 12)
    .map((i) => i.id);
  const out: string[] = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  return [...out, BAG_REWARD_ID];
}

const ownsItem = (run: RunState, id: string) => run.board.items.some((i) => i.defId === id) || run.bench.some((i) => i.defId === id);

/** Every Epic exists, so tests and tools can check reward ids. */
export const ALL_EPICS = ITEMS.filter((i) => i.rarity === 'Epic').map((i) => i.id);
export const rewardName = (id: string) => (id === BAG_REWARD_ID ? '2 Satchels' : ITEM_BY_ID[id]?.name ?? id);
