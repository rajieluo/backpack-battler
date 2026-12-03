import { BAG_BY_ID, ITEMS, PRICE, RECIPES, REMOVED_IDS, RARITY_MIN_ROUND, isConsumable, migrateId, getDef, priceOf, sellValue, ITEM_BY_ID, type ItemDef, type Rarity } from '../data';
import { Rng, hashSeed } from '../sim/rng';
import { simulate, type BattleResult } from '../sim/combat';
import { bestSpot, cellsOf, recipeFor, canPlaceBag, canPlaceItem, findBagSpot, findSpot, itemsOnBag, size, type Board, type Placed, type Rot } from './grid';
import { botBoard, botChampion, botPersona, itemPoolFor, starterBoard } from './bot';
import { POOL_SIZE, ghosts, newRunId, type GhostRun } from './ghosts';
import { BAG_REWARD, BAG_REWARD_ID, BOSS_LOSS_LIVES, GAUNTLET_LIVES, GAUNTLET_ROUNDS, bossBoard, bossBoons, bossFor, bossName, dayKey, isGauntlet, rewardOptions } from './gauntlet';
import { damageProfile, type DamageProfile } from '../sim/damageProfile';
import { TUTORIAL_CHAMPION, TUTORIAL_GOLD, TUTORIAL_SEED, TUTORIAL_TARGET, tutorialBoard, tutorialEnemy, tutorialShop, type TutorialState } from './tutorial';
import { matchLog } from './matchLog';

export const WINS_TO_WIN = 10;
export const START_LIVES = 5;
export const START_GOLD = 6;
export const SHOP_SIZE = 5;
/** At most this many bags in the shop at once, locked bags included (Roger: never a shop of only bags). */
export const MAX_SHOP_BAGS = 2;
export const BENCH_SIZE = 8;
export const REROLL_COST = 1;

export const incomeFor = (round: number) => Math.min(12, 5 + round);

export interface Owned {
  uid: number;
  defId: string;
  rot: Rot;
}
export interface Offer {
  defId: string | null;
  locked: boolean;
}
export interface RunState {
  version: 1;
  seed: number;
  championId: string;
  round: number;
  gold: number;
  lives: number;
  wins: number;
  board: Board;
  bench: Owned[];
  shop: Offer[];
  rerolls: number;
  uidCounter: number;
  history: RoundRecord[];
  /** Id of this run in the ghost pool (async PvP). Older saves get one on load. */
  runId?: string;
  /** Test run (`?legendary` in the URL): starts with the champion's Legendary in storage and is never recorded as a ghost. */
  test?: boolean;
  /** Item the player is building toward (see game/target.ts); its missing parts are highlighted in the shop. */
  target?: string;
  /** Gauntlet run (15 rounds, bosses at 5/10/15; see game/gauntlet.ts). Absent for a normal run. */
  mode?: 'gauntlet';
  /** Gauntlet: the UTC day the run started, which fixes its three bosses. */
  day?: string;
  /** Gauntlet: bosses beaten so far. */
  bosses?: number;
  /** Gauntlet: a boss reward waiting to be picked (1 of 3 Epics or the bag option). */
  reward?: { round: number; options: string[] };
  /** Gauntlet spoils after every fight (Roger, Dec 3): 1 of 3 items of one tier, or `gold`. Unclaimed spoils turn into the gold at the next fight. */
  spoils?: { round: number; tier: Rarity; options: string[]; gold: number };
  /** Tutorial run (game/tutorial.ts): scripted shop and fights, never saved, recorded as a ghost or kept in history. */
  tutorial?: TutorialState;
}

/** One fight of a run, kept for the run history on the end screen. Fields after `ghost` are absent in older saves. */
export interface RoundRecord {
  round: number;
  won: boolean;
  enemy: string;
  /** Ghost run id when the opponent was another player's recorded board. */
  ghost?: string;
  /** Champions: [you, enemy]. */
  champions?: [string, string];
  /** Record after this fight. */
  wins?: number;
  lives?: number;
  /** Fight length in seconds and total damage dealt: [you, enemy]. */
  duration?: number;
  dealt?: [number, number];
  /** Fight recap, [you, enemy]: HP left and max at the end, damage taken, healing, shields gained. */
  hp?: [number, number];
  maxHp?: [number, number];
  taken?: [number, number];
  healed?: [number, number];
  shields?: [number, number];
  /** Both boards as they fought. */
  board?: Board;
  enemyBoard?: Board;
  /** Gauntlet: the boss fought this round (BossDef id). */
  boss?: string;
}

export type Where = { where: 'board'; x: number; y: number; rot: Rot } | { where: 'bench'; rot?: Rot };


/** The Legendary item locked to a champion, if it has one. */
export const legendaryFor = (championId: string) => ITEMS.find((i) => i.rarity === 'Legendary' && i.champion === championId);

export function newRun(seed = (Math.random() * 2 ** 32) >>> 0, championId = 'brakka', opts: { legendary?: boolean; mode?: 'gauntlet'; day?: string } = {}): RunState {
  const run: RunState = {
    version: 1, seed, championId, round: 1, gold: START_GOLD, lives: START_LIVES, wins: 0,
    board: { bags: [], items: [] }, bench: [], shop: Array.from({ length: SHOP_SIZE }, () => ({ defId: null, locked: false })),
    rerolls: 0, uidCounter: 1, history: [], runId: newRunId(seed),
  };
  run.board = starterBoard(() => nextUid(run), championId);
  if (opts.mode === 'gauntlet') {
    run.mode = 'gauntlet';
    run.day = opts.day ?? dayKey();
    run.lives = GAUNTLET_LIVES;
    run.bosses = 0;
  }
  // Test run (Roger): the champion's Legendary waits in storage from round 1.
  const leg = opts.legendary ? legendaryFor(championId) : undefined;
  if (leg) {
    run.test = true;
    run.bench.push({ uid: nextUid(run), defId: leg.id, rot: 0 });
    // A free Satchel too, so the 2x3 fits next to the starting bag.
    run.bench.push({ uid: nextUid(run), defId: 'satchel', rot: 0 });
  }
  rollShop(run);
  return run;
}

/** The scripted tutorial run: Brakka, fixed shop and opponents, Angel's Bargain as the build target. */
export function newTutorialRun(): RunState {
  const run = newRun(TUTORIAL_SEED, TUTORIAL_CHAMPION);
  run.tutorial = { acked: [] };
  run.uidCounter = 1;
  run.board = tutorialBoard(() => nextUid(run));
  run.gold = TUTORIAL_GOLD[1];
  run.target = TUTORIAL_TARGET;
  for (const o of run.shop) o.locked = false;
  rollShop(run);
  return run;
}

export function nextUid(run: RunState): number {
  return run.uidCounter++;
}

/** Fights won in a row this run, counting back from the latest fight (Roger: the streak is per run). 0 after a loss. */
export function winStreak(run: RunState): number {
  let n = 0;
  for (let i = run.history.length - 1; i >= 0 && run.history[i].won; i--) n++;
  return n;
}

export const isOver = (run: RunState) =>
  run.lives <= 0 || (isGauntlet(run) ? run.history.some((h) => h.round >= GAUNTLET_ROUNDS) : run.wins >= WINS_TO_WIN);
/** Did this run end in victory? Normal: 10 wins. Gauntlet: beat the round 15 boss. */
export const runWon = (run: Pick<RunState, 'mode' | 'wins' | 'history'>) =>
  run.mode === 'gauntlet' ? run.history.some((h) => h.round >= GAUNTLET_ROUNDS && h.won && !!h.boss) : run.wins >= WINS_TO_WIN;

/**
 * Chance (in %) that an item offer is each rarity, by round (Roger: fewer purples late, more blue parts).
 * Rarities with nothing in the pool are skipped and the rest re-weighted.
 */
export function rarityOdds(round: number): Record<Rarity, number> {
  if (round < RARITY_MIN_ROUND.Rare) return { Common: 100, Rare: 0, Epic: 0, Legendary: 0 };
  if (round < RARITY_MIN_ROUND.Epic) return { Common: 75, Rare: 25, Epic: 0, Legendary: 0 };
  // Midgame and early lategame: purples are rare, blue parts common. Purples pick up again from round 10.
  if (round <= 7) return { Common: 62, Rare: 32, Epic: 6, Legendary: 0 };
  if (round <= 9) return { Common: 56, Rare: 36, Epic: 6, Legendary: round >= RARITY_MIN_ROUND.Legendary ? 2 : 0 };
  return { Common: 50, Rare: 35, Epic: 12, Legendary: 3 };
}
/** Within a rarity every item is equally likely (Roger), except your own champion's items at 1.3x. */
const itemWeight = (i: ItemDef, championId: string) => (i.champion === championId ? 1.3 : 1);
/**
 * Core components many items build from (Roger, Dec 1): each is 2x as likely as it would otherwise be (raised from 1.5x after the two-blue tree added more Rares)
 * within its rarity. Boosting weights alone would come out under 2x once the tier renormalizes, so the
 * multiplier is solved per tier: m = 2·O / (O − B), B = base weight of boosted items, O = the rest.
 */
export const CORE_COMPONENTS = new Set(['ga_sword', 'big_staff']);
export const CORE_COMPONENT_BOOST = 2;
export function tierWeights(list: ItemDef[], championId: string): number[] {
  const base = list.map((i) => itemWeight(i, championId));
  const boost = CORE_COMPONENT_BOOST;
  const B = list.reduce((s, i, k) => s + (CORE_COMPONENTS.has(i.id) ? base[k] : 0), 0);
  const O = base.reduce((s, w) => s + w, 0) - B;
  const m = B > 0 && O > (boost - 1) * B ? (boost * O) / (O - (boost - 1) * B) : boost;
  return list.map((i, k) => (CORE_COMPONENTS.has(i.id) ? base[k] * m : base[k]));
}

export function rollShop(run: RunState): void {
  if (run.tutorial) {
    // Tutorial: the scripted offers for this round (and reroll); locked offers keep their slot.
    const script = tutorialShop(run.round, run.rerolls);
    run.shop.forEach((o, i) => {
      if (o.locked && o.defId) return;
      o.locked = false;
      o.defId = script[i] ?? null;
    });
    return;
  }
  const rng = new Rng(hashSeed(run.seed, 'shop', run.round, run.rerolls));
  const pool = itemPoolFor(run.championId, isGauntlet(run)).filter((i) => RARITY_MIN_ROUND[i.rarity] <= run.round);
  const odds = rarityOdds(run.round);
  const tiers = (Object.keys(odds) as Rarity[]).filter((r) => odds[r] > 0 && pool.some((i) => i.rarity === r));
  const tierTotal = tiers.reduce((s, r) => s + odds[r], 0);
  const isBag = (o: Offer) => !!o.defId && !!BAG_BY_ID[o.defId];
  let bags = run.shop.filter((o) => o.locked && isBag(o)).length;
  for (const offer of run.shop) {
    if (offer.locked && offer.defId) continue;
    offer.locked = false;
    // ~1 in 6 offers is a bag, a bit more often early when space is tight.
    // Capped at MAX_SHOP_BAGS per shop, so there is always room for items.
    if (rng.next() < (run.round <= 4 ? 0.22 : 0.14) && bags < MAX_SHOP_BAGS) {
      bags++;
      offer.defId = rng.next() < 0.5 ? 'pouch' : 'satchel';
      continue;
    }
    // First the rarity, then an item of that rarity.
    let t = rng.next() * tierTotal;
    let tier = tiers[tiers.length - 1];
    for (const r of tiers) {
      t -= odds[r];
      if (t <= 0) {
        tier = r;
        break;
      }
    }
    const list = pool.filter((i) => i.rarity === tier);
    const weights = tierWeights(list, run.championId);
    const total = weights.reduce((s, w) => s + w, 0);
    let roll = rng.next() * total;
    offer.defId = list[list.length - 1].id;
    for (let k = 0; k < list.length; k++) {
      roll -= weights[k];
      if (roll <= 0) {
        offer.defId = list[k].id;
        break;
      }
    }
  }
}

export function reroll(run: RunState): boolean {
  if (run.gold < REROLL_COST) return false;
  run.gold -= REROLL_COST;
  run.rerolls++;
  rollShop(run);
  return true;
}

export function toggleLock(run: RunState, idx: number): void {
  const o = run.shop[idx];
  if (o.defId) o.locked = !o.locked;
}

/** Buys an offer. Puts it straight into the backpack if there's room, else into storage. */
export function buy(run: RunState, idx: number): { ok: boolean; reason?: string } {
  const o = run.shop[idx];
  if (!o.defId) return { ok: false, reason: 'Sold out' };
  const price = priceOf(o.defId);
  if (run.gold < price) return { ok: false, reason: 'Not enough gold' };
  const def = getDef(o.defId);
  const spot = def.kind === 'bag' ? findBagSpot(run.board, def.id) : findSpot(run.board, def.id);
  if (!spot && run.bench.length >= BENCH_SIZE) return { ok: false, reason: 'Storage is full' };
  run.gold -= price;
  const uid = nextUid(run);
  if (spot) (def.kind === 'bag' ? run.board.bags : run.board.items).push({ ...spot, uid });
  else run.bench.push({ uid, defId: def.id, rot: 0 });
  o.defId = null;
  o.locked = false;
  return { ok: true };
}

type Found =
  | { at: 'item'; p: Placed }
  | { at: 'bag'; p: Placed }
  | { at: 'bench'; p: Owned; idx: number };

export function find(run: RunState, uid: number): Found | null {
  const it = run.board.items.find((i) => i.uid === uid);
  if (it) return { at: 'item', p: it };
  const bag = run.board.bags.find((b) => b.uid === uid);
  if (bag) return { at: 'bag', p: bag };
  const idx = run.bench.findIndex((b) => b.uid === uid);
  if (idx >= 0) return { at: 'bench', p: run.bench[idx], idx };
  return null;
}

export function canSell(run: RunState, uid: number): boolean {
  const f = find(run, uid);
  if (!f) return false;
  if (f.at === 'bag') return BAG_BY_ID[f.p.defId].sellable && itemsOnBag(run.board, f.p).length === 0;
  return true;
}

export function sell(run: RunState, uid: number): boolean {
  if (!canSell(run, uid)) return false;
  const f = find(run, uid)!;
  run.gold += sellValue(f.p.defId);
  remove(run, uid);
  return true;
}

function remove(run: RunState, uid: number) {
  run.board.items = run.board.items.filter((i) => i.uid !== uid);
  run.board.bags = run.board.bags.filter((i) => i.uid !== uid);
  run.bench = run.bench.filter((i) => i.uid !== uid);
}

/** Can this thing be moved to `to`? */
export function canMove(run: RunState, uid: number, to: Where): boolean {
  const f = find(run, uid);
  if (!f) return false;
  const def = getDef(f.p.defId);
  if (f.at === 'bag' && (!BAG_BY_ID[def.id].sellable || itemsOnBag(run.board, f.p).length > 0)) return false;
  if (to.where === 'bench') return f.at === 'bench' || run.bench.length < BENCH_SIZE;
  const p = { defId: def.id, x: to.x, y: to.y, rot: to.rot };
  return def.kind === 'bag' ? canPlaceBag(run.board, p, uid) : canPlaceItem(run.board, p, uid);
}

export function move(run: RunState, uid: number, to: Where): boolean {
  if (!canMove(run, uid, to)) return false;
  const f = find(run, uid)!;
  const def = getDef(f.p.defId);
  if (to.where === 'bench') {
    if (f.at === 'bench') {
      if (to.rot !== undefined) f.p.rot = to.rot;
      return true;
    }
    remove(run, uid);
    run.bench.push({ uid, defId: def.id, rot: to.rot ?? f.p.rot });
    return true;
  }
  remove(run, uid);
  (def.kind === 'bag' ? run.board.bags : run.board.items).push({ uid, defId: def.id, x: to.x, y: to.y, rot: to.rot });
  return true;
}

/**
 * Turns an item a quarter turn clockwise (four taps bring it back). On the board the shape turns
 * around its centre and nudges to a nearby spot if needed; if no turn fits, it tries the next ones.
 */
export function rotate(run: RunState, uid: number): boolean {
  const f = find(run, uid);
  if (!f) return false;
  if (f.at === 'bench') {
    f.p.rot = ((f.p.rot + 1) % 4) as Rot;
    return true;
  }
  const { x, y, defId } = f.p as Placed;
  const { w, h } = size(defId, f.p.rot);
  for (let step = 1; step < 4; step++) {
    const rot = ((f.p.rot + step) % 4) as Rot;
    const nw = size(defId, rot);
    const cx = x + (w - nw.w) / 2;
    const cy = y + (h - nw.h) / 2;
    const tries: [number, number][] = [
      [Math.floor(cx), Math.floor(cy)], [Math.ceil(cx), Math.ceil(cy)], [Math.floor(cx), Math.ceil(cy)], [Math.ceil(cx), Math.floor(cy)], [x, y],
    ];
    for (const [tx, ty] of tries) if (move(run, uid, { where: 'board', x: tx, y: ty, rot })) return true;
  }
  return false;
}

/** One slot of this round's opponent pool, as the shop shows it. */
export interface PoolSlot {
  kind: 'ghost' | 'bot';
  championId: string;
  /** Ghosts only: the player's name and their record going into this round. */
  name?: string;
  wins?: number;
  lives?: number;
  /** Whether this opponent's board mostly deals physical or magic damage (from a quick mirror sim). */
  damage: DamageProfile;
}

/** Champion a bot in pool slot `slot` plays this round (fixed per run, round and slot). */
const botSlotChampion = (run: RunState, slot: number) => botChampion(hashSeed(run.seed, 'botslot', run.round, run.history.length, slot));

/**
 * This round's opponent pool (Roger, Dec 1): the closest-record ghosts, then bots in the slots left,
 * each with the champion it will play. The fight picks one slot at random from exactly this list.
 */
export function opponentPool(run: RunState): PoolSlot[] {
  const m = ghosts.matchup(run);
  const key = String(run.round);
  // The shop redraws on every move; bot boards and damage sims only change with the round or the ghost pool.
  const cacheKey = [run.runId, run.round, run.history.length, run.wins, run.lives, ...m.ghosts.map((r) => r.runId)].join('|');
  if (poolCache?.key === cacheKey) return poolCache.slots;
  const slots = Array.from({ length: POOL_SIZE }, (_, i): PoolSlot => {
    const o = slotOpponent(run, m, i);
    const damage = damageProfile(o.championId, o.board, run.round);
    const r = m.ghosts[i];
    if (!r) return { kind: 'bot', championId: o.championId, damage };
    const s = r.rounds[key];
    return { kind: 'ghost', championId: r.championId, name: ghosts.nameOf(r), wins: s.wins, lives: s.lives, damage };
  });
  poolCache = { key: cacheKey, slots };
  return slots;
}
let poolCache: { key: string; slots: PoolSlot[] } | null = null;

/** The opponent a pool slot stands for: the ghost's recorded board, else the bot that slot would field. Shared by the shop preview and fight(). */
function slotOpponent(run: RunState, m: { ghosts: GhostRun[] } | null, slot: number) {
  const enemySeed = hashSeed(run.seed, 'enemy', run.round, run.history.length);
  const g = m && slot < m.ghosts.length ? ghosts.opponent(run, m.ghosts[slot]) : null;
  const championId = g ? g.championId : m && slot >= m.ghosts.length ? botSlotChampion(run, slot) : botChampion(enemySeed);
  const bot = g ? null : botBoard(run.round, enemySeed, undefined, championId, botPersona(enemySeed));
  return { g, championId, board: g ? g.board : bot!.board, name: g ? g.name : bot!.name };
}

export interface BattleSetup {
  enemyName: string;
  /** 'ghost' = another player's recorded board for this round; 'bot' = generated fallback. */
  enemySource: 'ghost' | 'bot' | 'boss';
  /** Gauntlet boss fought this round (BossDef id). */
  boss?: string;
  /** For ghosts: which run, its record at this round, and items that no longer exist or fit. */
  ghost?: { runId: string; wins: number; lives: number; dropped: string[] };
  /** Champion each side plays: [you, enemy]. */
  champions: [string, string];
  enemyBoard: Board;
  playerBoard: Board;
  result: BattleResult;
  merged: string[];
}

/**
 * Ends the shop phase: finds an opponent and runs the fight.
 * Recipes no longer merge on their own here (Roger); the player combines by dragging one part onto the other.
 */
export function fight(run: RunState, useGhosts = true): BattleSetup {
  const merged: { defId: string }[] = [];
  const toStorage: string[] = [];
  // Gauntlet boss round: the day's boss board instead of the opponent pool.
  const boss = bossFor(run);
  if (boss) {
    const playerBoard: Board = structuredClone(run.board);
    const enemyBoard = bossBoard(boss);
    const result = simulate(
      // Boons for arriving with lives to spare (Roger, Dec 3).
      { name: 'You', championId: run.championId, round: run.round, board: playerBoard, boons: bossBoons(run.lives) },
      { name: bossName(boss), championId: boss.championId, round: run.round, board: enemyBoard },
      hashSeed(run.seed, 'battle', run.round),
    );
    return { enemyName: bossName(boss), enemySource: 'boss', boss: boss.id, champions: [run.championId, boss.championId], enemyBoard, playerBoard, result, merged: [] };
  }
  // Async PvP: fight another player's board from this round if one is recorded, else a bot.
  // The same pool the shop shows (opponentPool): one slot at random, ghost or bot.
  // Tutorial: a fixed opponent, never a recorded player.
  const scripted = run.tutorial ? tutorialEnemy(run.round) : null;
  const m = useGhosts && !scripted ? ghosts.matchup(run) : null;
  const picked = scripted ? null : slotOpponent(run, m, m ? m.slot : 0);
  const g = picked?.g ?? null;
  const enemyChampion = scripted ? scripted.championId : picked!.championId;
  const enemy = scripted ? { name: scripted.name, board: scripted.board } : { name: picked!.name, board: picked!.board };
  const playerBoard: Board = structuredClone(run.board);
  const result = simulate(
    { name: 'You', championId: run.championId, round: run.round, board: playerBoard },
    { name: enemy.name, championId: enemyChampion, round: run.round, board: enemy.board },
    hashSeed(run.seed, 'battle', run.round),
  );
  return {
    enemyName: enemy.name,
    enemySource: g ? 'ghost' : 'bot',
    ghost: g ? { runId: g.runId, wins: g.wins, lives: g.lives, dropped: g.dropped } : undefined,
    champions: [run.championId, enemyChampion],
    enemyBoard: enemy.board,
    playerBoard,
    result,
    merged: [...merged.map((m) => m.defId), ...toStorage].map((id) => ITEM_BY_ID[id].name),
  };
}

/** End-of-fight numbers for the run history recap, [you, enemy]. */
function recap(setup: BattleSetup): Pick<RoundRecord, 'hp' | 'maxHp' | 'taken' | 'healed' | 'shields'> {
  const T = setup.result.totals;
  const last = setup.result.snapshots[setup.result.snapshots.length - 1];
  const both = (f: (t: (typeof T)[0]) => number): [number, number] => [Math.round(f(T[0])), Math.round(f(T[1]))];
  return {
    ...(last ? { hp: [Math.max(0, Math.round(last.hp[0])), Math.max(0, Math.round(last.hp[1]))], maxHp: [Math.round(last.maxHp[0]), Math.round(last.maxHp[1])] } : {}),
    taken: both((t) => t.taken.enemy + t.taken.fatigue),
    healed: both((t) => t.healed.regen + t.healed.lifesteal + t.healed.items + t.healed.revive),
    shields: both((t) => t.shieldGained),
  };
}

export function applyResult(run: RunState, setup: BattleSetup): void {
  const won = setup.result.winner === 0;
  const before = { wins: run.wins, lives: run.lives };
  if (won) run.wins++;
  else run.lives = Math.max(0, run.lives - (setup.boss ? BOSS_LOSS_LIVES : 1));
  // Spoils left unpicked from last round: take the gold.
  if (run.spoils) claimSpoils(run, 'gold');
  // Gauntlet: beating a boss earns a reward pick, offered in the next shop.
  if (won && setup.boss) {
    run.bosses = (run.bosses ?? 0) + 1;
    if (run.round < GAUNTLET_ROUNDS) run.reward = { round: run.round, options: rewardOptions(run, run.round) };
  }
  const dealt = (i: 0 | 1) => {
    const d = setup.result.totals[i].dealt;
    return Math.round(d.auto + d.skill + d.ult + d.thorns);
  };
  run.history.push({
    round: run.round, won, enemy: setup.enemyName, ...(setup.ghost ? { ghost: setup.ghost.runId } : {}), ...(setup.boss ? { boss: setup.boss } : {}),
    champions: setup.champions, wins: run.wins, lives: run.lives,
    duration: Math.round(setup.result.duration * 10) / 10, dealt: [dealt(0), dealt(1)],
    ...recap(setup),
    board: structuredClone(setup.playerBoard), enemyBoard: structuredClone(setup.enemyBoard),
  });
  // Record the board this player fought with, so later players at this round can fight it.
  // Test runs (Legendary from round 1) stay out of the pool so they never face real players.
  // Tutorial runs too: scripted, so they'd only pollute the pool.
  // Gauntlet runs go to their own pool (Roger, Dec 2): their boards carry boss rewards normal runs never get.
  if (!run.test && !run.tutorial) ghosts.record(run, run.round, setup.playerBoard, won, before, matchLog(setup), isOver(run));
  // Consumables on the board were used in this fight (Roger): they're gone afterwards. Storage is untouched.
  run.board.items = run.board.items.filter((i) => !isConsumable(i.defId));
  if (isOver(run)) return;
  run.round++;
  run.rerolls = 0;
  const coins = run.board.items.reduce((s, i) => s + (ITEM_BY_ID[i.defId].goldPerRound ?? 0), 0);
  // Gauntlet (Roger, Dec 3): part of the income comes as spoils, a pick of 3 items of one tier or a little less gold.
  const spoils = isGauntlet(run) && !run.test ? spoilsFor(run) : undefined;
  run.gold += incomeFor(run.round) - (spoils ? PRICE[spoils.tier] : 0) + coins + (won ? 1 : 0);
  if (spoils) run.spoils = spoils;
  // Tutorial: exactly the gold each scripted round needs.
  if (run.tutorial) run.gold = TUTORIAL_GOLD[run.round] ?? run.gold;
  rollShop(run);
}

const SAVE_KEY = 'backpack-battler:run:v1';
/** Gauntlet runs have their own save slot, so starting one never ends a normal run in progress. */
const GAUNTLET_SAVE_KEY = 'backpack-battler:gauntlet:v1';
const saveKey = (mode?: 'gauntlet') => (mode === 'gauntlet' ? GAUNTLET_SAVE_KEY : SAVE_KEY);
/** Saves a run in progress; a finished run clears its slot. */
export function saveRun(run: RunState): void {
  // Tutorial runs are never saved, so they can't replace (or clear) a real run in progress.
  if (run.tutorial) return;
  try {
    if (!isOver(run)) localStorage.setItem(saveKey(run.mode), JSON.stringify(run));
    else localStorage.removeItem(saveKey(run.mode));
  } catch {
    /* storage unavailable: runs just won't resume */
  }
}
export function loadRun(mode?: 'gauntlet'): RunState | null {
  try {
    const raw = localStorage.getItem(saveKey(mode));
    if (!raw) return null;
    const run = JSON.parse(raw) as RunState;
    if (run.version !== 1) return null;
    run.runId ??= newRunId(run.seed);
    // Items merged into others (Seedstone -> Garnet Shard) keep working in old saves.
    for (const p of [...run.board.items, ...run.bench]) p.defId = migrateId(p.defId);
    for (const o of run.shop) if (o.defId) o.defId = migrateId(o.defId);
    // Items removed from the game (Rally Banner) are refunded and dropped; offers for them empty out.
    const keep = (p: { defId: string }) => {
      const refund = REMOVED_IDS[p.defId];
      if (refund === undefined) return true;
      run.gold += refund;
      return false;
    };
    run.board.items = run.board.items.filter(keep);
    run.bench = run.bench.filter(keep);
    for (const o of run.shop) if (o.defId && REMOVED_IDS[o.defId] !== undefined) o.defId = null;
    if (run.target) run.target = migrateId(run.target);
    if (run.target && !RECIPES.some((r) => r.result === run.target)) run.target = undefined;
    return run;
  } catch {
    return null;
  }
}

/**
 * Drag-and-drop combine: drop item `uid` (from the backpack or storage) onto `targetUid` (in the backpack or storage).
 * Onto a backpack item: the finished item takes the target's spot (or the nearest place it fits), else goes to storage.
 * Onto a storage item: the finished item stays in storage, in the target's slot (Roger).
 */
export function combineOnto(run: RunState, uid: number, targetUid: number): { ok: boolean; result?: string } {
  if (uid === targetUid) return { ok: false };
  const src = find(run, uid);
  const target = find(run, targetUid);
  if (!src || src.at === 'bag' || !target || target.at === 'bag') return { ok: false };
  const result = recipeFor(src.p.defId, target.p.defId);
  if (!result) return { ok: false };
  const prefer = src.at === 'item' && target.at === 'item' ? cellsOf(src.p as Placed) : [];
  run.board.items = run.board.items.filter((i) => i.uid !== uid);
  run.bench = run.bench.filter((i) => i.uid !== uid);
  combineInto(run, targetUid, result, prefer);
  return { ok: true, result };
}

/** Replaces `targetUid` with the recipe `result`: in its storage slot, or at its backpack spot (storage if nothing fits). */
function combineInto(run: RunState, targetUid: number, result: string, extraPrefer: [number, number][] = []) {
  const idx = run.bench.findIndex((i) => i.uid === targetUid);
  if (idx >= 0) {
    run.bench[idx] = { uid: nextUid(run), defId: result, rot: 0 };
    return;
  }
  const target = run.board.items.find((i) => i.uid === targetUid)!;
  const prefer = new Set([...cellsOf(target), ...extraPrefer].map(([x, y]) => `${x},${y}`));
  run.board.items = run.board.items.filter((i) => i.uid !== targetUid);
  const spot = bestSpot(run.board, result, prefer);
  if (spot) run.board.items.push({ ...spot, uid: nextUid(run) });
  else run.bench.push({ uid: nextUid(run), defId: result, rot: 0 });
}

export type BuyTarget = Where | { combine: number };

/** Drag-to-buy: buy shop offer `idx` straight into a backpack spot, storage (bags too, to place later), or onto a recipe partner. */
export function buyTo(run: RunState, idx: number, to: BuyTarget): { ok: boolean; reason?: string; result?: string } {
  const o = run.shop[idx];
  if (!o?.defId) return { ok: false, reason: 'Sold out' };
  const price = priceOf(o.defId);
  if (run.gold < price) return { ok: false, reason: 'Not enough gold' };
  const def = getDef(o.defId);
  let result: string | undefined;
  if ('combine' in to) {
    const target = run.board.items.find((i) => i.uid === to.combine) ?? run.bench.find((i) => i.uid === to.combine);
    result = (target && def.kind === 'item' && recipeFor(def.id, target.defId)) || undefined;
    if (!target || !result) return { ok: false, reason: "Those don't combine" };
    combineInto(run, target.uid, result);
  } else if (to.where === 'bench') {
    if (run.bench.length >= BENCH_SIZE) return { ok: false, reason: 'Storage is full' };
    run.bench.push({ uid: nextUid(run), defId: def.id, rot: to.rot ?? 0 });
  } else {
    const p = { defId: def.id, x: to.x, y: to.y, rot: to.rot };
    const fits = def.kind === 'bag' ? canPlaceBag(run.board, p) : canPlaceItem(run.board, p);
    if (!fits) return { ok: false, reason: "Doesn't fit there" };
    (def.kind === 'bag' ? run.board.bags : run.board.items).push({ ...p, uid: nextUid(run) });
  }
  run.gold -= price;
  o.defId = null;
  o.locked = false;
  return { ok: true, result };
}

/**
 * Gauntlet spoils tier by the round you are going into (Roger, Dec 3), counted by the fight just played:
 * 1-4 Common, 5 Rare, 6-9 Common, 10 Epic, 11-14 Rare.
 */
export const spoilsTier = (round: number): Rarity => (round === 11 ? 'Epic' : round === 6 || round >= 12 ? 'Rare' : 'Common');
/** Taking gold instead of an item gives this much less than the item's shop price. */
export const SPOILS_GOLD_DISCOUNT = 1;

/** Three different items of the round's spoils tier from your champion's pool (shop weights), plus the gold option. */
export function spoilsFor(run: RunState): RunState['spoils'] {
  const tier = spoilsTier(run.round);
  const rng = new Rng(hashSeed(run.seed, 'spoils', run.round));
  const list = itemPoolFor(run.championId, true).filter((i) => i.rarity === tier && RARITY_MIN_ROUND[i.rarity] <= run.round);
  const w = tierWeights(list, run.championId);
  const options: string[] = [];
  while (options.length < 3 && options.length < list.length) {
    const total = list.reduce((sum, it, k) => sum + (options.includes(it.id) ? 0 : w[k]), 0);
    let x = rng.next() * total;
    const pick = list.find((it, k) => !options.includes(it.id) && (x -= w[k]) < 0) ?? list.find((it) => !options.includes(it.id))!;
    options.push(pick.id);
  }
  return { round: run.round, tier, options, gold: PRICE[tier] - SPOILS_GOLD_DISCOUNT };
}

/** Takes the spoils: an item goes into the backpack if it fits, else storage (fails when both are full), or the gold. */
export function claimSpoils(run: RunState, id: string): { ok: boolean; reason?: string } {
  const sp = run.spoils;
  if (!sp) return { ok: false };
  if (id === 'gold') {
    run.gold += sp.gold;
    run.spoils = undefined;
    return { ok: true };
  }
  if (!sp.options.includes(id)) return { ok: false };
  const s = findSpot(run.board, id);
  if (s) run.board.items.push({ ...s, uid: nextUid(run) });
  else if (run.bench.length < BENCH_SIZE) run.bench.push({ uid: nextUid(run), defId: id, rot: 0 });
  else return { ok: false, reason: 'Storage is full: sell or place something first' };
  run.spoils = undefined;
  return { ok: true };
}

/**
 * Gauntlet: takes a boss reward. An Epic goes into the backpack if it fits, else storage; the bag option
 * adds two Satchels the same way. Fails (reward kept) when there's no room for it anywhere.
 */
export function claimReward(run: RunState, id: string): { ok: boolean; reason?: string } {
  const r = run.reward;
  if (!r || !r.options.includes(id)) return { ok: false };
  const ids = id === BAG_REWARD_ID ? BAG_REWARD : [id];
  const room = BENCH_SIZE - run.bench.length;
  const trial = structuredClone(run.board);
  let toBench = 0;
  for (const defId of ids) {
    const s = ITEM_BY_ID[defId] ? findSpot(trial, defId) : findBagSpot(trial, defId);
    if (s) (ITEM_BY_ID[defId] ? trial.items : trial.bags).push({ ...s, uid: -1 });
    else toBench++;
  }
  if (toBench > room) return { ok: false, reason: 'Storage is full: sell or place something first' };
  for (const defId of ids) {
    const isItem = !!ITEM_BY_ID[defId];
    const s = isItem ? findSpot(run.board, defId) : findBagSpot(run.board, defId);
    if (s) (isItem ? run.board.items : run.board.bags).push({ ...s, uid: nextUid(run) });
    else run.bench.push({ uid: nextUid(run), defId, rot: 0 });
  }
  run.reward = undefined;
  return { ok: true };
}
