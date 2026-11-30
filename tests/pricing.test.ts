import { describe, expect, it } from 'vitest';
import { RECIPES, craftCost, priceOf } from '../src/data';

describe('built item pricing', () => {
  it('buying a built item costs more than crafting it from its parts', () => {
    for (const r of RECIPES) {
      const craft = craftCost(r.result)!;
      expect(craft, r.result).toBeLessThan(priceOf(r.result));
      expect(priceOf(r.result), r.result).toBeGreaterThanOrEqual(Math.round(craft * 1.25));
    }
  });
  it('items without a recipe keep their normal price', () => {
    expect(craftCost('iron_plate')).toBeNull();
    expect(priceOf('iron_plate')).toBe(3);
  });
});

describe('merged items', () => {
  it('old Seedstone ids map to Garnet Shard, which builds Mountainheart', async () => {
    const { migrateId, RECIPES: R, ITEM_BY_ID } = await import('../src/data');
    expect(migrateId('seedstone')).toBe('garnet_shard');
    expect(migrateId('leather_buckler')).toBe('iron_plate'); // merged into Iron Plate
    expect(ITEM_BY_ID['seedstone']).toBeUndefined();
    expect(R.find((r) => r.result === 'mountainheart')).toMatchObject({ a: 'ogre_sash', b: 'garnet_shard' });
  });
});
