import { ITEM_BY_ID, RECIPES } from './items';
import { BAG_BY_ID } from './bags';
import type { BagDef, ItemDef } from './types';
import { PRICE } from './types';

export type AnyDef = ItemDef | BagDef;

export function getDef(id: string): AnyDef {
  const d = ITEM_BY_ID[id] ?? BAG_BY_ID[id];
  if (!d) throw new Error(`Unknown def ${id}`);
  return d;
}

/** Premium for buying a built (crafted) item straight from the shop instead of combining its parts (Roger). */
export const BUILT_PREMIUM = 1.25;

const basePrice = (id: string): number => {
  const d = getDef(id);
  return d.kind === 'bag' ? d.price : d.price ?? PRICE[d.rarity];
};

const priceMemo = new Map<string, number>();
const craftMemo = new Map<string, number | null>();

/** Gold to get this item by buying its parts and combining them (cheapest way for each part), or null if it has no recipe. */
export function craftCost(id: string): number | null {
  if (craftMemo.has(id)) return craftMemo.get(id)!;
  const r = RECIPES.find((x) => x.result === id);
  const v = r ? cheapest(r.a) + cheapest(r.b) : null;
  craftMemo.set(id, v);
  return v;
}

/** Cheapest gold cost of an item: its shop price, or crafting it from parts if that is cheaper. */
function cheapest(id: string): number {
  const c = craftCost(id);
  return c === null ? priceOf(id) : Math.min(priceOf(id), c);
}

/**
 * Shop price. Built items cost their parts plus a 25% premium (never less than their old price),
 * so crafting is always cheaper than buying the finished item.
 */
export function priceOf(id: string): number {
  const m = priceMemo.get(id);
  if (m !== undefined) return m;
  const base = basePrice(id);
  const parts = getDef(id).kind === 'item' ? craftCost(id) : null;
  const v = parts !== null ? Math.max(base, Math.round(parts * BUILT_PREMIUM)) : base;
  priceMemo.set(id, v);
  return v;
}

export function sellValue(id: string): number {
  return Math.max(1, Math.floor(priceOf(id) / 2));
}

export * from './types';
export * from './items';
export * from './bags';
export * from './champions';
export * from './shapes';

/** Item ids that were merged into another item: old saves and ghost builds are mapped on load. */
export const RENAMED_IDS: Record<string, string> = { seedstone: 'garnet_shard', leather_buckler: 'iron_plate', torn_chapter: 'primer_tome', heart_of_stone: 'berserkers_heart' };
export const migrateId = (id: string) => RENAMED_IDS[id] ?? id;

/** Item ids taken out of the game, with the gold refunded when an old save still holds one (Rally Banner, Roger Dec 1). */
export const REMOVED_IDS: Record<string, number> = { rally_banner: 6 };

/** Consumables (Potion and Food items) are used up by the fight they were on the board for (Roger). */
export const isConsumable = (id: string): boolean => {
  const d = ITEM_BY_ID[id];
  return !!d && d.tags.some((t) => t === 'Potion' || t === 'Food');
};
export * from './release';
