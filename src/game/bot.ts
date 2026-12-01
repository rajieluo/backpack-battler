import { ITEMS, RARITY_MIN_ROUND, priceOf, getDef, CHAMPIONS, CHAMPION_LIST } from '../data';
import { Rng } from '../sim/rng';
import { applyMerges, findBagSpot, findSpot, type Board } from './grid';
import { incomeFor, START_GOLD } from './run';

const NAMES = ['Grimwald', 'Sera', 'Old Tomas', 'Ivy', 'Barrow', 'Kestrel', 'Mira', 'Dunmore', 'Pip', 'Halvard'];

export function starterBoard(nextUid: () => number, championId = 'brakka'): Board {
  const board: Board = { bags: [{ uid: nextUid(), defId: CHAMPIONS[championId].startBag ?? 'backpack', x: 2, y: 1, rot: 0 }], items: [] };
  for (const defId of CHAMPIONS[championId].starter) {
    const spot = findSpot(board, defId);
    if (spot) board.items.push({ ...spot, uid: nextUid() });
  }
  return board;
}

/** Items a champion can be offered: neutral ones plus its own. */
export const itemPoolFor = (championId: string) => ITEMS.filter((i) => !i.champion || i.champion === championId);

/** Picks the champion a bot plays this fight. */
export const botChampion = (seed: number) => new Rng(seed ^ 0x5bd1e995).pick(CHAMPION_LIST).id;

/** Share of a player's total earnings a bot gets to spend (weaker early so new players can win). */
export const botStrength = (round: number) => Math.min(1, 0.55 + 0.035 * round);

/**
 * Stand-in for another player's saved board until the async PvP backend exists.
 * Spends roughly what a player would have earned by this round.
 */
export function botBoard(round: number, seed: number, budgetMult = botStrength(round), championId = 'brakka'): { name: string; board: Board } {
  const rng = new Rng(seed);
  let uid = 1;
  const nextUid = () => uid++;
  const board = starterBoard(nextUid, championId);
  let earned = START_GOLD;
  for (let r = 2; r <= round; r++) earned += incomeFor(r);
  let budget = Math.floor(earned * budgetMult);

  const pool = itemPoolFor(championId).filter((i) => RARITY_MIN_ROUND[i.rarity] <= round);
  // Mages lean on ability power, everyone else on an even split.
  const apBias = CHAMPIONS[championId].apBuild ? 0.4 : 0.18;
  // Attack damage and ability power items are favoured equally, so armor and magic resist both matter.
  // Marksmen (autoBuild) also count attack speed and crit items as their damage items.
  const phys = pool.filter((i) => (i.stats?.ad ?? 0) > 0 || (CHAMPIONS[championId].autoBuild && ((i.stats?.as ?? 0) > 0 || (i.stats?.crit ?? 0) > 0)));
  const magic = pool.filter((i) => (i.stats?.ap ?? 0) > 0);
  for (let tries = 0; tries < 40 && budget >= 2; tries++) {
    // Bots favour damage items a little, the way players do once they learn the game.
    const roll = rng.next();
    const physShare = apBias > 0.18 ? 0.08 : CHAMPIONS[championId].autoBuild ? 0.25 : 0.18;
    const def = roll < physShare ? rng.pick(phys) : roll < physShare + apBias && magic.length ? rng.pick(magic) : rng.pick(pool);
    const price = priceOf(def.id);
    if (price > budget) continue;
    let spot = findSpot(board, def.id);
    if (!spot) {
      const bagId = budget - price >= 4 && rng.next() < 0.6 ? 'satchel' : 'pouch';
      const bagPrice = priceOf(bagId);
      const bagSpot = findBagSpot(board, bagId);
      if (!bagSpot || bagPrice + price > budget) continue;
      board.bags.push({ ...bagSpot, uid: nextUid() });
      budget -= bagPrice;
      spot = findSpot(board, def.id);
      if (!spot) continue;
    }
    board.items.push({ ...spot, uid: nextUid() });
    budget -= price;
  }
  applyMerges(board, nextUid);
  // sanity: drop anything unknown
  board.items = board.items.filter((i) => getDef(i.defId));
  return { name: rng.pick(NAMES), board };
}
