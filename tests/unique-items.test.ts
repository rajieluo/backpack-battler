import { describe, expect, it } from 'vitest';
import { computeStats, simulate } from '../src/sim/combat';
import type { Board, Placed } from '../src/game/grid';
import { ITEM_BY_ID } from '../src/data';
import { botBoard, buildValue, dupUnique } from '../src/game/bot';

const board = (ids: string[]): Board => ({ bags: [], items: ids.map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 5, y: 20, rot: 0 })) });

describe("Unique items (Wizard's Overhat)", () => {
  it('is marked Unique in data and description', () => {
    expect(ITEM_BY_ID.wizards_overhat.unique).toBe(true);
    expect(ITEM_BY_ID.wizards_overhat.desc).toMatch(/Unique/);
  });

  it('a second Overhat adds no AP and no magic damage', () => {
    const one = computeStats('lyra', 5, board(['wizards_overhat'])) as unknown as { ap: number; magicAmp: number };
    const two = computeStats('lyra', 5, board(['wizards_overhat', 'wizards_overhat'])) as unknown as { ap: number; magicAmp: number };
    expect(two.ap).toBe(one.ap);
    expect(two.magicAmp).toBeCloseTo(ITEM_BY_ID.wizards_overhat.magicAmp!);
    expect(one.magicAmp).toBeCloseTo(ITEM_BY_ID.wizards_overhat.magicAmp!);
    // other items still stack
    const staffs = computeStats('lyra', 5, board(['wizards_overhat', 'big_staff', 'big_staff']));
    expect(staffs.ap).toBeGreaterThan(one.ap);
  });

  it('two Overhats fight exactly like one', () => {
    const vs = { name: 'b', championId: 'brakka', round: 5, board: board(['iron_plate']) };
    const a = simulate({ name: 'a', championId: 'lyra', round: 5, board: board(['wizards_overhat']) }, vs, 7);
    const b = simulate({ name: 'a', championId: 'lyra', round: 5, board: board(['wizards_overhat', 'wizards_overhat']) }, vs, 7);
    expect(b.winner).toBe(a.winner);
    expect(b.events.filter((e) => e.kind === 'hit').length).toBe(a.events.filter((e) => e.kind === 'hit').length);
  });

  it('bots value and keep at most one', () => {
    expect(dupUnique('wizards_overhat', ['wizards_overhat'])).toBe(true);
    expect(dupUnique('big_staff', ['big_staff'])).toBe(false);
    expect(buildValue('lyra', ['wizards_overhat', 'wizards_overhat'])).toBeCloseTo(buildValue('lyra', ['wizards_overhat']));
    for (const champ of ['lyra', 'kesh']) {
      for (let seed = 1; seed <= 15; seed++) {
        for (const persona of ['focused', 'opportunistic'] as const) {
          const hats = botBoard(10, seed, 1.3, champ, persona).board.items.filter((i) => i.defId === 'wizards_overhat').length;
          expect(hats).toBeLessThanOrEqual(1);
        }
      }
    }
  }, 60_000);
});
