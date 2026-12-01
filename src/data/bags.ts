import type { BagDef } from './types';

export const BAGS: BagDef[] = [
  { kind: 'bag', id: 'backpack', name: 'Backpack', rarity: 'Common', w: 4, h: 3, icon: '🎒', desc: 'Your starting backpack.', price: 0, sellable: false },
  { kind: 'bag', id: 'rucksack', name: 'Small Rucksack', rarity: 'Common', w: 4, h: 2, icon: '🎒', desc: 'A smaller starting bag (no longer used; kept so old saved runs still load).', price: 0, sellable: false },
  { kind: 'bag', id: 'pouch', name: 'Pouch', rarity: 'Common', w: 1, h: 2, icon: '👝', desc: 'Adds 2 backpack cells. Place it next to your backpack.', price: 2, sellable: true },
  { kind: 'bag', id: 'satchel', name: 'Satchel', rarity: 'Common', w: 2, h: 2, icon: '💼', desc: 'Adds 4 backpack cells. Place it next to your backpack.', price: 4, sellable: true },
];

export const BAG_BY_ID: Record<string, BagDef> = Object.fromEntries(BAGS.map((b) => [b.id, b]));
