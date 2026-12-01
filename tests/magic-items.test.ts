import { describe, expect, it } from 'vitest';
import { simulate, computeStats, hasteMult } from '../src/sim/combat';
import type { Board, Placed } from '../src/game/grid';
import { RECIPES } from '../src/data';

// The sim only reads item coordinates, so items can sit anywhere.
const board = (ids: string[]): Board => ({ bags: [], items: ids.map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 3, y: 20, rot: 0 })) });
const fighter = (championId: string, ids: string[], round = 5) => ({ name: 'x', championId, round, board: board(ids) });

describe('haste and the magic item tree', () => {
  it('haste follows the League formula and adds up across items', () => {
    expect(hasteMult(0)).toBe(1);
    expect(hasteMult(40)).toBeCloseTo(100 / 140);
    // soft cap: haste above 40 counts half, so 100 haste acts like 70
    expect(hasteMult(100)).toBeCloseTo(100 / 170);
    expect(computeStats('lyra', 1, board(['glimmer_mote', 'torn_chapter'])).haste).toBe(18);
  });

  it('haste shortens skill cooldowns in the fight', () => {
    const r = simulate(fighter('lyra', ['echoing_lantern', 'glimmer_mote']), fighter('brakka', ['iron_plate']), 1);
    const cd = r.snapshots.find((s) => s.cd[0][0] > 0)!.cd[0][0];
    expect(cd).toBeLessThan(9 * hasteMult(27) + 0.06);
  });

  it('Wardveil Scepter blocks an enemy skill', () => {
    const r = simulate(fighter('lyra', ['big_staff']), fighter('brakka', ['wardveil_scepter']), 2);
    expect(r.events.some((e) => e.kind === 'block' && e.side === 1)).toBe(true);
  });

  it('Sorrowveil burns and Echoing Lantern fires echo bolts', () => {
    const burn = simulate(fighter('lyra', ['sorrowveil']), fighter('brakka', []), 3);
    expect(burn.events.some((e) => e.kind === 'hit' && e.skill === 'Burn')).toBe(true);
    const echo = simulate(fighter('lyra', ['echoing_lantern']), fighter('brakka', []), 3);
    expect(echo.events.some((e) => e.kind === 'hit' && e.skill === 'Echo')).toBe(true);
  });

  it('the Big Staff builds into 8 finished staffs', () => {
    expect(RECIPES.filter((r) => r.a === 'big_staff' || r.b === 'big_staff')).toHaveLength(8);
  });
});
