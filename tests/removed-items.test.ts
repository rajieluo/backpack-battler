import { describe, expect, it } from 'vitest';
import { ITEM_BY_ID, REMOVED_IDS, RECIPES } from '../src/data';
import { loadRun, newRun, saveRun } from '../src/game/run';
import { itemPoolFor } from '../src/game/bot';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

describe('removed items (Rally Banner)', () => {
  it('is gone from items, recipes and every champion pool', () => {
    for (const id of Object.keys(REMOVED_IDS)) {
      expect(ITEM_BY_ID[id]).toBeUndefined();
      expect(RECIPES.some((r) => r.a === id || r.b === id || r.result === id)).toBe(false);
      for (const ch of ['brakka', 'lyra', 'pebble', 'wren', 'kesh', 'fizzwick']) expect(itemPoolFor(ch).some((i) => i.id === id)).toBe(false);
    }
  });

  it('old saves holding one load safely and get the gold back', () => {
    const run = newRun(3, 'brakka');
    run.board.items.push({ uid: 900, defId: 'rally_banner', x: 0, y: 0, rot: 0 } as never);
    run.bench.push({ uid: 901, defId: 'rally_banner', rot: 0 } as never);
    run.shop[0] = { defId: 'rally_banner', locked: true };
    const gold = run.gold;
    saveRun(run);
    const back = loadRun()!;
    expect(back.board.items.some((p) => p.defId === 'rally_banner')).toBe(false);
    expect(back.bench.some((p) => p.defId === 'rally_banner')).toBe(false);
    expect(back.shop[0].defId).toBeNull();
    expect(back.gold).toBe(gold + 2 * REMOVED_IDS.rally_banner);
  });
});
