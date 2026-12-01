import { describe, expect, it } from 'vitest';
import { simulate, computeStats } from '../src/sim/combat';
import { KESH, RECIPES, ITEM_BY_ID, CHAMPIONS } from '../src/data';
import type { Board, Placed } from '../src/game/grid';

// The sim only reads item coordinates, so items can sit anywhere.
const board = (champ: string, extra: string[]): Board => ({
  bags: [],
  items: [...CHAMPIONS[champ].starter, ...extra].map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 3, y: 20, rot: 0 })),
});
const fighter = (champ: string, extra: string[] = [], round = 6) => ({ name: champ, championId: champ, round, board: board(champ, extra) });
const skillHits = (r: ReturnType<typeof simulate>, side: 0 | 1) =>
  r.events.filter((e) => e.kind === 'hit' && e.side === side && e.skill && e.skill !== 'Echo' && e.skill !== 'Burn');

describe('Kesh (magic assassin) and skill crits', () => {
  it('Boundless Orb builds from Unnecessarily Big Staff + Zephyr Blade and is 2x4', () => {
    expect(RECIPES).toContainEqual({ a: 'big_staff', b: 'zephyr_charm', result: 'boundless_orb' });
    const orb = ITEM_BY_ID.boundless_orb;
    expect(orb.w * orb.h).toBe(8);
    expect(orb.skillCrit).toBe(true);
    expect(ITEM_BY_ID.boundless_edge.skillCrit).toBe(true);
  });

  it('Boundless Edge and Boundless Orb give skill crits but no crit damage multiplier (Roger)', () => {
    expect(ITEM_BY_ID.boundless_edge.critMult).toBeUndefined();
    expect(ITEM_BY_ID.boundless_orb.critMult).toBeUndefined();
  });

  it('only Boundless Orb / Boundless Edge turn on skill crits', () => {
    expect(computeStats('kesh', 6, board('kesh', [])).skillCrit).toBe(false);
    expect(computeStats('kesh', 6, board('kesh', ['boundless_orb'])).skillCrit).toBe(true);
    expect(computeStats('wren', 6, board('wren', ['boundless_edge'])).skillCrit).toBe(true);
  });

  it('without the item, skills and ultimates never crit, even with lots of crit chance', () => {
    for (const champ of ['kesh', 'wren', 'lyra']) {
      for (let seed = 1; seed <= 20; seed++) {
        const r = simulate(fighter(champ, ['agility_cloak', 'agility_cloak']), fighter('brakka'), seed);
        expect(skillHits(r, 0).some((e) => e.kind === 'hit' && e.crit)).toBe(false);
      }
    }
  });

  it('with Boundless Orb, Kesh skills and ultimate crit', () => {
    let crits = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('kesh', ['boundless_orb']), fighter('brakka'), seed);
      crits += skillHits(r, 0).filter((e) => e.kind === 'hit' && e.crit).length;
    }
    expect(crits).toBeGreaterThan(0);
  });

  it('Shadowstep blinks Kesh to the far side of the enemy', () => {
    const r = simulate(fighter('kesh'), fighter('brakka'), 3);
    const cast = r.events.find((e) => e.kind === 'cast' && e.side === 0 && e.skill === 'Shadowstep');
    expect(cast).toBeTruthy();
    const i = r.snapshots.findIndex((s) => s.t >= cast!.t);
    const before = r.snapshots[i - 1], after = r.snapshots[i];
    // Kesh ends up on the other side of the enemy along the line between them.
    const side = (s: typeof before) => Math.sign((s.pos[0][0] - s.pos[1][0]) * (before.pos[0][0] - before.pos[1][0]) + (s.pos[0][1] - s.pos[1][1]) * (before.pos[0][1] - before.pos[1][1]));
    expect(side(after)).toBe(-1);
  });

  it('Veil Flurry strikes several times when it fires', () => {
    const r = simulate(fighter('kesh', ['big_staff']), fighter('brakka'), 5);
    expect(r.events.some((e) => e.kind === 'ult' && e.side === 0)).toBe(true);
    expect(r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === KESH.ult.name).length).toBeGreaterThanOrEqual(2);
  });
  it('deals 25% more to ranged champions and Twin Fangs is 12 + 15% AP (Roger, Dec 1)', () => {
    expect(KESH.bonusVsRanged).toBe(0.25);
    expect(KESH.passive).toContain('25% higher against ranged');
    const fangs = KESH.skills.find((s) => s.name === 'Twin Fangs')!;
    expect(fangs.damage).toMatchObject({ base: 12, ap: 0.15, magic: true });
    expect(fangs.desc).toContain('12 + 15% AP');
  });
});
