import { describe, expect, it } from 'vitest';
import { simulate, computeStats } from '../src/sim/combat';
import { botBoard, starterBoard } from '../src/game/bot';
import { newRun, rollShop } from '../src/game/run';
import { ITEM_BY_ID, WREN } from '../src/data';
import type { Board } from '../src/game/grid';

const wren = (seed: number, round = 5) => ({ name: 'w', championId: 'wren', round, board: botBoard(round, seed, 1, 'wren').board });
const brakka = (seed: number, round = 5) => ({ name: 'b', championId: 'brakka', round, board: botBoard(round, seed).board });
const only = (...ids: string[]): Board => {
  let u = 1;
  const b = starterBoard(() => u++, 'wren');
  b.items = ids.map((defId, i) => ({ uid: 100 + i, defId, x: 40 + i * 3, y: 40, rot: 0 }));
  return b;
};

describe('Wren Woodcrest (marksman)', () => {
  it('starts with her own starter items', () => {
    let u = 1;
    expect(starterBoard(() => u++, 'wren').items.map((i) => i.defId).sort()).toEqual([...WREN.starter].sort());
  });

  it('basic attacks are physical arrows that fly as projectiles', () => {
    const r = simulate(wren(1), brakka(2), 3);
    expect(r.snapshots.some((s) => s.proj.some((p) => p[2] === 0 && p[3] === 0))).toBe(true);
    const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill);
    expect(autos.length).toBeGreaterThan(3);
    expect(autos.every((e) => e.kind === 'hit' && !e.magic)).toBe(true);
  });

  it('Bullseye: every 4th basic attack crits even with 0% crit chance', () => {
    // Bot boards are random, so use the first of a few seeded fights where Wren gets 4+ autos off.
    const autosOf = (s: number) =>
      simulate({ name: 'w', championId: 'wren', round: 5, board: only() }, brakka(s), s + 2).events
        .filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill);
    const autos = [2, 3, 5, 7, 11].map(autosOf).find((a) => a.length >= 4) ?? [];
    expect(autos.length).toBeGreaterThanOrEqual(4);
    autos.forEach((e, i) => expect(e.kind === 'hit' && e.crit).toBe((i + 1) % 4 === 0));
  });

  it('Quickdraw makes basic attacks come faster for a while', () => {
    let checked = 0;
    let total = 0;
    for (let s = 0; s < 30 && checked < 5; s++) {
      const r = simulate(wren(s), brakka(s + 50), s);
      const qd = r.events.find((e) => e.kind === 'cast' && e.side === 0 && e.skill === 'Quickdraw');
      if (!qd || r.duration < qd.t + 3) continue;
      const autosIn = (a: number, b: number) => r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill && e.t > a && e.t <= b).length;
      // Averaged over several fights: one fight can have the target bounce out of range for a moment.
      total += autosIn(qd.t, qd.t + 3);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(total / checked).toBeGreaterThanOrEqual(2);
  });

  it('Volley charges from mana spent and basic attacks, and its arrows count as ultimate damage', () => {
    // Bot boards are random, so use the first of a few seeded fights that lasts long enough for a Volley.
    const fights = Array.from({ length: 20 }, (_, i) => 4 + 10 * i).map((s) => simulate(wren(s, 10), brakka(s + 1, 10), s + 2));
    const r = fights.find((f) => f.events.some((e) => e.kind === 'ult' && e.side === 0 && f.duration > e.t + 2)) ?? fights[0];
    const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
    expect(ults.length).toBeGreaterThan(0);
    const arrows = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Volley');
    if (r.duration > ults[0].t + 2 && WREN.ult.kind === 'volley') expect(arrows.length).toBeGreaterThanOrEqual(WREN.ult.arrows);
    expect(r.totals[0].dealt.ult).toBeGreaterThan(0);
  });

  it('Volley arrows are skill hits: Thorns but no lifesteal or on-hit effects (Roger, Dec 1)', () => {
    let u = 1;
    const spiked = starterBoard(() => u++, 'brakka');
    spiked.items = [{ uid: 200, defId: 'spiked_shield', x: 40, y: 40, rot: 0 }, { uid: 201, defId: 'ogre_sash', x: 44, y: 40, rot: 0 }];
    for (const seed of [3, 5, 8]) {
      const r = simulate({ name: 'w', championId: 'wren', round: 10, board: only('fallen_kings_edge') }, { name: 'b', championId: 'brakka', round: 10, board: spiked }, seed);
      const volley = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Volley');
      const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill);
      const thorns = r.events.filter((e) => e.kind === 'thorns' && e.side === 1);
      const lifesteal = r.events.filter((e) => e.kind === 'heal' && e.side === 0);
      expect(volley.length).toBeGreaterThan(0);
      // Every hit triggers Thorns (except the killing blow and Split Shot); only basic attacks lifesteal.
      const hits = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill !== 'Split Shot');
      expect(thorns.length).toBeGreaterThanOrEqual(hits.length - 1);
      expect(thorns.length).toBeLessThanOrEqual(hits.length);
      expect(lifesteal.length).toBeLessThanOrEqual(autos.length);
      // Thorns loses ties: the hit that kills Brakka reflects nothing.
      if (r.winner === 0) {
        const last = hits[hits.length - 1];
        expect(thorns.some((e) => e.t >= last.t - 1e-9)).toBe(false);
      }
      // No current-HP bonus: every arrow deals its listed damage.
      const dmg = volley.map((e) => (e.kind === 'hit' ? e.amount : 0));
      expect(new Set(dmg.filter((_, i) => !(volley[i].kind === 'hit' && volley[i].crit))).size).toBeLessThanOrEqual(1);
    }
  });

  it('Tempest Bow fires a second arrow; crit chance is capped at 100%', () => {
    const r = simulate({ name: 'w', championId: 'wren', round: 5, board: only('tempest_bow') }, brakka(2), 7);
    expect(r.events.some((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Split Shot')).toBe(true);
    expect(computeStats('wren', 5, only('agility_cloak', 'agility_cloak', 'specter_waltz', 'zephyr_charm', 'tempest_bow', 'boundless_edge')).crit).toBe(1);
  });

  it("the shop never offers another champion's items", () => {
    const run = newRun(42, 'wren');
    for (let round = 1; round <= 12; round++) {
      run.round = round;
      for (let k = 0; k < 10; k++) {
        run.rerolls = k;
        rollShop(run);
        for (const o of run.shop) {
          const d = o.defId ? ITEM_BY_ID[o.defId] : undefined;
          if (d?.champion) expect(d.champion).toBe('wren');
        }
      }
    }
  });
});
