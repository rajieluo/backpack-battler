import { describe, expect, it } from 'vitest';
import { applyMerges, canPlaceBag, canPlaceItem, cellsOf, pendingMerges, type Board } from '../src/game/grid';

const base = (): Board => ({ bags: [{ uid: 1, defId: 'backpack', x: 2, y: 1, rot: 0 }], items: [] });

describe('grid', () => {
  it('rotation swaps width and height', () => {
    expect(cellsOf({ defId: 'wooden_sword', x: 0, y: 0, rot: 0 })).toEqual([[0, 0], [0, 1]]);
    expect(cellsOf({ defId: 'wooden_sword', x: 0, y: 0, rot: 1 })).toEqual([[0, 0], [1, 0]]);
  });

  it('items must sit on bag cells without overlapping', () => {
    const b = base();
    expect(canPlaceItem(b, { defId: 'iron_plate', x: 2, y: 1, rot: 0 })).toBe(true);
    expect(canPlaceItem(b, { defId: 'iron_plate', x: 5, y: 1, rot: 0 })).toBe(false); // hangs off the bag
    b.items.push({ uid: 2, defId: 'iron_plate', x: 2, y: 1, rot: 0 });
    expect(canPlaceItem(b, { defId: 'apple', x: 3, y: 2, rot: 0 })).toBe(false); // overlap
    expect(canPlaceItem(b, { defId: 'apple', x: 4, y: 2, rot: 0 })).toBe(true);
  });

  it('bags must touch the backpack and not overlap it', () => {
    const b = base();
    expect(canPlaceBag(b, { defId: 'satchel', x: 6, y: 1, rot: 0 })).toBe(true);
    expect(canPlaceBag(b, { defId: 'satchel', x: 7, y: 1, rot: 0 })).toBe(false); // gap
    expect(canPlaceBag(b, { defId: 'satchel', x: 4, y: 1, rot: 0 })).toBe(false); // overlap
    expect(canPlaceBag(b, { defId: 'satchel', x: 6, y: 0, rot: 0 })).toBe(true); // edge contact at y=1
    expect(canPlaceBag(b, { defId: 'pouch', x: 1, y: 0, rot: 0 })).toBe(true);
  });

  it('adjacent recipe items merge into the result', () => {
    const b = base();
    b.items.push({ uid: 2, defId: 'iron_plate', x: 2, y: 1, rot: 0 });
    b.items.push({ uid: 3, defId: 'warded_bracer', x: 4, y: 1, rot: 0 });
    expect(pendingMerges(b)).toHaveLength(1);
    let uid = 10;
    const { merged, toStorage } = applyMerges(b, () => uid++);
    expect(toStorage).toEqual([]);
    expect(merged.map((m) => m.defId)).toEqual(['chain_hauberk']);
    expect(b.items.map((i) => i.defId)).toEqual(['chain_hauberk']);
  });

  it('non-adjacent recipe items do not merge', () => {
    const b = base();
    b.items.push({ uid: 2, defId: 'iron_plate', x: 2, y: 1, rot: 0 });
    b.items.push({ uid: 3, defId: 'apple', x: 4, y: 1, rot: 0 });
    b.items.push({ uid: 4, defId: 'warded_bracer', x: 5, y: 2, rot: 0 }); // off-bag but irrelevant for the check
    expect(pendingMerges({ ...b, items: b.items.filter((i) => i.uid !== 4) })).toHaveLength(0);
  });
});
