import { describe, expect, it } from 'vitest';
import { simulate, computeStats, BASE_CRIT_MULT } from '../src/sim/combat';
import { RECIPES, ITEM_BY_ID, CHAMPIONS } from '../src/data';
import { cellCount } from '../src/game/grid';
import type { Board, Placed } from '../src/game/grid';

// Frostwaltz Fan (Roger, Dec 1): the mage Specter Waltz. Skills and the ultimate can crit, and those crits deal 2x.
const board = (champ: string, extra: string[]): Board => ({
  bags: [],
  items: [...CHAMPIONS[champ].starter, ...extra].map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 3, y: 20, rot: 0 })),
});
const fighter = (champ: string, extra: string[] = [], round = 6) => ({ name: champ, championId: champ, round, board: board(champ, extra) });

/** Crit / non-crit damage ratio for one named hit across many seeds. */
function critRatio(champ: string, items: string[], pick: (skill: string | undefined) => boolean) {
  const crit = new Set<number>(), plain = new Set<number>();
  for (let seed = 1; seed <= 40; seed++) {
    for (const e of simulate(fighter(champ, items), fighter('brakka'), seed).events)
      if (e.kind === 'hit' && e.side === 0 && pick(e.skill)) (e.crit ? crit : plain).add(e.amount);
  }
  expect(crit.size).toBeGreaterThan(0);
  expect(plain.size).toBeGreaterThan(0);
  return Math.max(...crit) / Math.max(...plain);
}

describe('Frostwaltz Fan', () => {
  it('builds from Zephyr Blade + Rimeguard Buckler, giving Rimeguard a second path', () => {
    expect(RECIPES).toContainEqual({ a: 'zephyr_charm', b: 'rimeguard_buckler', result: 'frostwaltz_fan' });
    expect(RECIPES.filter((r) => r.a === 'rimeguard_buckler' || r.b === 'rimeguard_buckler')).toHaveLength(2);
    const d = ITEM_BY_ID.frostwaltz_fan;
    expect(d.rarity).toBe('Epic');
    expect(d.tags).toContain('Magic');
    expect(d.desc).toContain('Unique');
    expect(cellCount('frostwaltz_fan')).toBe(7);
  });

  it('turns on skill crits with 2x skill crit damage, but leaves basic attack crits at 1.75x', () => {
    const st = computeStats('kesh', 6, board('kesh', ['frostwaltz_fan']));
    expect(st.skillCrit).toBe(true);
    expect(st.skillCritMult).toBe(2);
    expect(st.critMult).toBe(BASE_CRIT_MULT);
    expect(st.ap).toBeGreaterThanOrEqual(25);
  });

  it('crit damage does not stack: Specter Waltz and the Fan together still crit skills for 2x', () => {
    const st = computeStats('kesh', 6, board('kesh', ['frostwaltz_fan', 'specter_waltz']));
    expect(st.skillCritMult).toBe(2);
    expect(st.critMult).toBe(2);
    // Specter Waltz with Boundless Orb still makes skill crits 2x, as before.
    expect(computeStats('kesh', 6, board('kesh', ['boundless_orb', 'specter_waltz'])).skillCritMult).toBe(2);
    expect(computeStats('kesh', 6, board('kesh', ['boundless_orb'])).skillCritMult).toBe(BASE_CRIT_MULT);
  });

  it('converts crit: Kesh skill crits hit 2x, and his basic attacks never crit, even with Specter Waltz', () => {
    expect(critRatio('kesh', ['frostwaltz_fan'], (s) => s === 'Shadowstep')).toBeCloseTo(2, 1);
    for (const items of [['frostwaltz_fan'], ['frostwaltz_fan', 'specter_waltz', 'agility_cloak']]) {
      expect(computeStats('kesh', 6, board('kesh', items)).autoCrit).toBe(false);
      for (let seed = 1; seed <= 20; seed++)
        for (const e of simulate(fighter('kesh', items), fighter('brakka'), seed).events)
          if (e.kind === 'hit' && e.side === 0 && e.skill === undefined) expect(e.crit).toBe(false);
    }
  });

  it('without the Fan, basic attacks still crit as before', () => {
    expect(computeStats('kesh', 6, board('kesh', ['boundless_orb'])).autoCrit).toBe(true);
    expect(critRatio('kesh', ['specter_waltz'], (s) => s === undefined)).toBeGreaterThan(1.85);
  });

  it('is a Magic item only (not a Weapon), with no armor, so tanks and auto attackers get little from it', () => {
    const d = ITEM_BY_ID.frostwaltz_fan;
    expect(d.tags).not.toContain('Weapon');
    expect(d.stats?.armor).toBeUndefined();
    expect(d.critToSkills).toBe(true);
  });
});
