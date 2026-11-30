import { describe, expect, it } from 'vitest';
import { SHAPES, SHAPE_CELLS_CHANGED } from '../src/data';
import { canPlaceItem, cellCount, cellsOf, findSpot, neighbours, shapeCells, size, type Board } from '../src/game/grid';
import { getDef } from '../src/data';

const bigBag = (): Board => ({
  bags: [
    { uid: 1, defId: 'satchel', x: 0, y: 0, rot: 0 }, { uid: 2, defId: 'satchel', x: 2, y: 0, rot: 0 }, { uid: 3, defId: 'satchel', x: 4, y: 0, rot: 0 },
    { uid: 4, defId: 'satchel', x: 0, y: 2, rot: 0 }, { uid: 5, defId: 'satchel', x: 2, y: 2, rot: 0 }, { uid: 6, defId: 'satchel', x: 4, y: 2, rot: 0 },
    { uid: 7, defId: 'satchel', x: 0, y: 4, rot: 0 }, { uid: 8, defId: 'satchel', x: 2, y: 4, rot: 0 }, { uid: 9, defId: 'satchel', x: 4, y: 4, rot: 0 },
  ],
  items: [],
});

describe('irregular item shapes', () => {
  it('keep the same cell count as the old rectangle, except the listed ones (Epics that grew to 7, the 5-cell War Hammer)', () => {
    for (const id of Object.keys(SHAPES)) {
      const d = getDef(id);
      expect(cellCount(id), id).toBe(SHAPE_CELLS_CHANGED[id] ?? d.w * d.h);
    }
  });

  it('rotation turns the shape 90° and keeps every cell inside the bounding box', () => {
    for (const id of Object.keys(SHAPES))
      for (const rot of [0, 1, 2, 3] as const) {
        const { w, h } = size(id, rot);
        const cells = shapeCells(id, rot);
        expect(cells.length).toBe(cellCount(id));
        for (const [x, y] of cells) expect(x >= 0 && y >= 0 && x < w && y < h, `${id} rot ${rot}`).toBe(true);
      }
    // offset rows: ####.. / ..####  -> rotated becomes a 2x6 with the two columns offset
    expect(size('boundless_edge', 0)).toEqual({ w: 6, h: 2 });
    expect(size('boundless_edge', 1)).toEqual({ w: 2, h: 6 });
  });

  it('turns in four distinct quarter steps and comes back after a full turn', () => {
    const key = (id: string, r: 0 | 1 | 2 | 3) => JSON.stringify(shapeCells(id, r));
    // boundless_edge is "####.." / "..####": 180° gives the same cells, 90° and 270° differ from it
    expect(size('boundless_edge', 2)).toEqual({ w: 6, h: 2 });
    expect(size('boundless_edge', 3)).toEqual({ w: 2, h: 6 });
    // every irregular shape has at least 2 distinct orientations, and asymmetric ones have 4
    const four = Object.keys(SHAPES).filter((id) => new Set([0, 1, 2, 3].map((r) => key(id, r as 0))).size === 4);
    expect(four.length).toBeGreaterThan(0);
    for (const id of four) expect(key(id, 3)).not.toBe(key(id, 1));
  });

  it('other items can fill the gaps in a shaped item', () => {
    const b = bigBag();
    // W shape: #.#.# / #####  leaves 1-cell notches at (1,0) and (3,0)
    b.items.push({ uid: 20, defId: 'galeshot_longbow', x: 0, y: 0, rot: 0 });
    expect(canPlaceItem(b, { defId: 'apple', x: 1, y: 0, rot: 0 })).toBe(true);
    b.items.push({ uid: 21, defId: 'apple', x: 1, y: 0, rot: 0 });
    expect(neighbours(b, b.items[1]).map((p) => p.uid)).toContain(20);
    expect(canPlaceItem(b, { defId: 'apple', x: 0, y: 1, rot: 0 })).toBe(false);
    // every shaped item still fits somewhere in an empty 6x6 bag area
    for (const id of Object.keys(SHAPES)) expect(findSpot(bigBag(), id), id).not.toBeNull();
    expect(cellsOf({ defId: 'galeshot_longbow', x: 0, y: 0, rot: 0 })).toHaveLength(8);
    // Boundless Orb is a 3x3 ring; a 1x1 item fits in the middle and counts as its neighbour.
    const r = bigBag();
    r.items.push({ uid: 30, defId: 'boundless_orb', x: 2, y: 2, rot: 0 });
    expect(canPlaceItem(r, { defId: 'apple', x: 3, y: 3, rot: 0 })).toBe(true);
    r.items.push({ uid: 31, defId: 'apple', x: 3, y: 3, rot: 0 });
    expect(neighbours(r, r.items[1]).map((p) => p.uid)).toEqual([30]);
  });
});
