import { describe, expect, it } from 'vitest';
import { simulate } from '../src/sim/combat';
import { botBoard, starterBoard } from '../src/game/bot';
import { newRun, rollShop } from '../src/game/run';
import { ITEM_BY_ID, LYRA } from '../src/data';

const lyra = (seed: number, round = 5) => ({ name: 'l', championId: 'lyra', round, board: botBoard(round, seed, 1, 'lyra').board });
const brakka = (seed: number, round = 5) => ({ name: 'b', championId: 'brakka', round, board: botBoard(round, seed).board });

describe('Lyra Vex (mage)', () => {
  it('starts with her own starter items', () => {
    let u = 1;
    expect(starterBoard(() => u++, 'lyra').items.map((i) => i.defId).sort()).toEqual([...LYRA.starter].sort());
  });

  it('basic attacks and Arcane Lance fly as projectiles and deal magic damage', () => {
    const r = simulate(lyra(1), brakka(2), 3);
    expect(r.snapshots.some((s) => s.proj.some((p) => p[2] === 0 && p[3] === 0))).toBe(true);
    expect(r.snapshots.some((s) => s.proj.some((p) => p[2] === 0 && p[3] === 1))).toBe(true);
    const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill);
    expect(autos.length).toBeGreaterThan(0);
    expect(autos.every((e) => e.kind === 'hit' && e.magic)).toBe(true);
  });

  it('Repulse knocks the enemy away', () => {
    let found = false;
    for (let s = 0; s < 20 && !found; s++) {
      const r = simulate(lyra(s), brakka(s + 100), s);
      const k = r.events.find((e) => e.kind === 'knock' && e.side === 0);
      if (!k) continue;
      const i = r.snapshots.findIndex((sn) => sn.t >= k.t);
      const gapAt = (j: number) => Math.hypot(r.snapshots[j].pos[0][0] - r.snapshots[j].pos[1][0], r.snapshots[j].pos[0][1] - r.snapshots[j].pos[1][1]);
      if (i + 6 < r.snapshots.length) expect(gapAt(i + 6)).toBeGreaterThan(gapAt(i));
      found = true;
    }
    expect(found).toBe(true);
  });

  it('Starfall charges from mana spent and basic attacks landed, and launches its stars', () => {
    const me = lyra(4, 12);
    // Starcaller's Galaxy changes Starfall into a ring of stars that only hit on contact.
    me.board.items = me.board.items.filter((p) => p.defId !== 'starcallers_galaxy');
    const r = simulate(me, brakka(5, 12), 6);
    const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
    const spent = r.events.reduce((s, e) => s + (e.kind === 'cast' && e.side === 0 ? LYRA.skills[e.slot].cost : 0), 0);
    const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill).length;
    const charge = spent + autos * LYRA.ult.chargePerAuto;
    // Charge gained in the final tick can't fire, so allow one short.
    expect(ults.length).toBeLessThanOrEqual(Math.floor(charge / LYRA.ult.charge));
    expect(ults.length).toBeGreaterThanOrEqual(Math.floor(charge / LYRA.ult.charge) - 1);
    if (!ults.length) return;
    const stars = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Starfall');
    if (r.duration > ults[0].t + 3) expect(stars.length).toBeGreaterThanOrEqual(LYRA.ult.kind === 'barrage' ? LYRA.ult.bolts : 0);
  });

  it("the shop never offers another champion's items", () => {
    const run = newRun(42, 'lyra');
    for (let round = 1; round <= 12; round++) {
      run.round = round;
      for (let k = 0; k < 10; k++) {
        run.rerolls = k;
        rollShop(run);
        for (const o of run.shop) {
          const d = o.defId ? ITEM_BY_ID[o.defId] : undefined;
          if (d?.champion) expect(d.champion).toBe('lyra');
        }
      }
    }
  });
});
