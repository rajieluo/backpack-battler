import { describe, expect, it } from 'vitest';
import { CHAMPION_LIST, ITEM_BY_ID } from '../src/data';
import { RECOMMENDED, REC_STAT } from '../src/data/recommended';

describe('recommended builds', () => {
  it('cover every champion with 3 stats and a real item they can buy', () => {
    for (const c of CHAMPION_LIST) {
      const r = RECOMMENDED[c.id];
      expect(r, c.id).toBeDefined();
      expect(r.stats).toHaveLength(3);
      for (const s of r.stats) expect(REC_STAT[s.stat]).toBeDefined();
      const item = ITEM_BY_ID[r.item];
      expect(item, r.item).toBeDefined();
      expect(!item.champion || item.champion === c.id).toBe(true);
    }
  });
});
