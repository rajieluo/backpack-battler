import { describe, expect, it } from 'vitest';
import { simulate, computeStats } from '../src/sim/combat';
import { botBoard, itemPoolFor } from '../src/game/bot';
import { CHAMPIONS, isConsumable } from '../src/data';

const empty = { bags: [], items: [] };
const vs = (player: string, boss: string, round: number, seed: number, board = botBoard(round, 900 + seed, 1.1, player, 'focused').board) =>
  simulate({ name: 'p', championId: player, round, board }, { name: 'b', championId: boss, round, board: empty }, seed);

describe('unique Gauntlet bosses', () => {
  it('each has a phase at half HP that fires once in a fight it loses', () => {
    for (const id of ['morwen', 'colossus', 'vyraxis', 'hollowking']) {
      let seen = false;
      for (let s = 0; s < 30 && !seen; s++) {
        const r = vs('pebble', id, id === 'morwen' || id === 'colossus' ? 10 : 15, s);
        const phases = r.events.filter((e) => e.kind === 'phase' && e.side === 1);
        expect(phases.length).toBeLessThanOrEqual(1);
        if (r.winner === 0) {
          expect(phases.length, id).toBe(1);
          seen = true;
        }
      }
      expect(seen, `${id} never lost to Pebble`).toBe(true);
    }
  });

  it('Colossus plates fall off as it loses HP, taking its armor with them', () => {
    const base = computeStats('colossus', 10, empty).armor;
    expect(base).toBeGreaterThan(150);
    const r = vs('pebble', 'colossus', 10, 3);
    const plates = r.events.filter((e) => e.kind === 'plate');
    expect(plates.length).toBeGreaterThan(0);
    const last = r.snapshots[r.snapshots.length - 1];
    expect(last.armor[1]).toBeLessThan(base);
  });

  it('Morwen revives once unless the phylactery is smashed', () => {
    let revived = 0, smashed = 0;
    for (let s = 0; s < 40; s++) {
      const r = vs('pebble', 'morwen', 10, s);
      const rev = r.events.filter((e) => e.kind === 'revive' && e.side === 1).length;
      const gone = r.events.find((e) => e.kind === 'phylGone');
      expect(rev).toBeLessThanOrEqual(1);
      if (rev) {
        revived++;
        const at = r.events.find((e) => e.kind === 'revive' && e.side === 1)!.t;
        expect(!gone || gone.t > at).toBe(true);
      }
      if (gone) smashed++;
    }
    expect(revived).toBeGreaterThan(0);
    expect(smashed).toBeGreaterThan(0);
    expect(r0(vs('pebble', 'morwen', 10, 1)).phyl).toBeTruthy();
  });

  it('Vyraxis rains fireballs after taking flight', () => {
    const r = Array.from({ length: 20 }, (_, s) => vs('pebble', 'vyraxis', 15, s)).find((x) => x.events.some((e) => e.kind === 'phase'))!;
    const ph = r.events.find((e) => e.kind === 'phase')!;
    const balls = r.events.filter((e) => e.kind === 'fireball');
    expect(balls.length).toBeGreaterThan(0);
    expect(balls[0].t).toBeGreaterThan(ph.t);
  });

  it('the Hollow King copies half the stats of the enemy board', () => {
    const board = botBoard(15, 77, 1.1, 'brakka', 'focused').board;
    const own = computeStats('hollowking', 15, empty);
    const items = computeStats('brakka', 15, board).maxHp - computeStats('brakka', 15, empty).maxHp;
    const r = simulate({ name: 'p', championId: 'brakka', round: 15, board }, { name: 'b', championId: 'hollowking', round: 15, board: empty }, 1);
    expect(r.snapshots[0].maxHp[1]).toBe(Math.round(own.maxHp + items * CHAMPIONS.hollowking.boss!.mirror!.share));
  });
});

const r0 = (r: ReturnType<typeof simulate>) => r.snapshots[0];

describe('Damage Switcher (Gauntlet only)', () => {
  it('swaps physical and magic damage for the fight', () => {
    const board = botBoard(10, 31, 1.1, 'wren', 'focused').board;
    const withPotion = structuredClone(board);
    withPotion.items.push({ uid: 999, defId: 'switch_potion', x: -1, y: -1, rot: 0 });
    const a = simulate({ name: 'p', championId: 'wren', round: 10, board }, { name: 'b', championId: 'colossus', round: 10, board: empty }, 5);
    const b = simulate({ name: 'p', championId: 'wren', round: 10, board: withPotion }, { name: 'b', championId: 'colossus', round: 10, board: empty }, 5);
    const phys = (r: typeof a) => r.totals[0].dealt.physical, mag = (r: typeof a) => r.totals[0].dealt.magic;
    expect(phys(a)).toBeGreaterThan(mag(a));
    expect(mag(b)).toBeGreaterThan(phys(b));
    // Shown as magic hits too.
    expect(b.events.some((e) => e.kind === 'hit' && e.side === 0 && !e.skill && e.magic)).toBe(true);
  });

  it('is only sold in the Gauntlet', () => {
    expect(itemPoolFor('wren').some((i) => i.id === 'switch_potion')).toBe(false);
    expect(itemPoolFor('wren', true).some((i) => i.id === 'switch_potion')).toBe(true);
    expect(isConsumable('switch_potion')).toBe(true);
  });
});
