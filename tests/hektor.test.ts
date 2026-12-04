import { describe, expect, it } from 'vitest';
import { simulate, type BattleEvent } from '../src/sim/combat';
import { CHAMPIONS, HEKTOR, RECIPES, ITEM_BY_ID } from '../src/data';
import type { Board, Placed, Upgrade } from '../src/game/grid';
import { botBoard } from '../src/game/bot';
import { restoreBoard } from '../src/game/ghosts';
import { grantUpgrades, needsUpgradePick, pickUpgrade, upgradesFor } from '../src/game/upgrades';

// The sim only reads item coordinates, so items can sit anywhere.
const board = (champ: string, extra: string[] = [], upgrades?: Upgrade[]): Board => ({
  bags: [],
  items: [...CHAMPIONS[champ].starter, ...extra].map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 4, y: 20, rot: 0 })),
  ...(upgrades ? { upgrades } : {}),
});
const fighter = (champ: string, extra: string[] = [], round = 6, upgrades?: Upgrade[]) => ({ name: champ, championId: champ, round, board: board(champ, extra, upgrades) });
const beam = (e: BattleEvent): e is Extract<BattleEvent, { kind: 'beam' }> => e.kind === 'beam';
const orbital = (e: BattleEvent): e is Extract<BattleEvent, { kind: 'orbital' }> => e.kind === 'orbital';
const hits = (r: ReturnType<typeof simulate>, side: 0 | 1, skill: string) => r.events.filter((e) => e.kind === 'hit' && e.side === side && e.skill === skill);

describe('Hektor Van Doom, the Doomcaller', () => {
  it('starting items do not combine into anything (Roger)', () => {
    const [a, b] = HEKTOR.starter;
    expect(RECIPES.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))).toBe(false);
  });

  it('short champion text', () => {
    for (const t of [HEKTOR.passive, HEKTOR.ultimate, ...HEKTOR.skills.map((s) => s.desc)]) expect(t.length).toBeLessThanOrEqual(290);
  });

  it('Doom Lazer fires one beam per cast, and the beams land on the enemy a good share of the time', () => {
    let shots = 0, landed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor'), fighter('brakka'), seed);
      const casts = r.events.filter((e) => e.kind === 'cast' && e.side === 0 && e.skill === 'Doom Lazer').length;
      const b = r.events.filter(beam).filter((e) => e.side === 0);
      expect(b.length).toBeLessThanOrEqual(casts);
      expect(b.every((e) => !e.wall)).toBe(true);
      expect(hits(r, 0, 'Fire Wall')).toHaveLength(0);
      shots += b.length;
      landed += hits(r, 0, 'Doom Lazer').length;
    }
    expect(landed / shots).toBeGreaterThan(0.3);
  });

  it('Lazer+ fires twice on the same line and leaves a fire wall that burns', () => {
    let walls = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor', [], 6, ['a1']), fighter('brakka'), seed);
      const b = r.events.filter(beam).filter((e) => e.side === 0);
      const first = b.filter((e) => e.wall);
      for (const f of first) {
        if (f.t + HEKTOR.skills[0].beam!.again > r.duration - 1e-6) continue; // the fight ended first
        const again = b.find((e) => !e.wall && e.t > f.t && e.x0 === f.x0 && e.y0 === f.y0 && e.x1 === f.x1 && e.y1 === f.y1);
        expect(again).toBeDefined();
        expect(again!.t - f.t).toBeCloseTo(HEKTOR.skills[0].beam!.again, 5);
      }
      walls += hits(r, 0, 'Fire Wall').length;
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('Slow Field slows the enemy and primes a stronger basic attack; Field+ pulls it toward the centre', () => {
    // Same seeds, with and without Field+: the pull keeps the enemy closer to each field's centre.
    let caught = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = simulate(fighter('hektor'), fighter('pebble'), seed);
      caught += r.events.filter((e) => e.kind === 'slow' && e.side === 0).length;
    }
    expect(caught).toBeGreaterThan(0);
    const spread = (ups: Upgrade[]) => {
      let sum = 0, n = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const r = simulate(fighter('hektor', [], 6, ups), fighter('pebble'), seed);
        for (const s of r.snapshots) for (const [x, y, rad, side] of s.doom?.fields ?? []) {
          if (side !== 0) continue;
          const d = Math.hypot(s.pos[1][0] - x, s.pos[1][1] - y);
          if (d <= rad) { sum += d; n++; }
        }
      }
      return sum / n;
    };
    expect(spread(['a2'])).toBeLessThan(spread([]) * 0.95);
  });

  it('Orbital Lazer: a circle follows the enemy and strikes; it drops at once on an enemy in a Slow Field', () => {
    let strikes = 0, instant = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = simulate(fighter('hektor', ['big_staff'], 8), fighter('brakka', [], 8), seed);
      const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
      const o = r.events.filter(orbital).filter((e) => e.side === 0);
      expect(o.length).toBeGreaterThanOrEqual(ults.length - 1);
      strikes += o.length;
      for (const u of ults) {
        const s = o.find((e) => e.t >= u.t - 1e-9);
        if (!s) continue;
        expect(s.t - u.t).toBeLessThanOrEqual(HEKTOR.ult.kind === 'orbital' ? HEKTOR.ult.lock + 1e-6 : 0);
        if (s.t - u.t < 1e-6) instant++;
      }
    }
    expect(strikes).toBeGreaterThan(10);
    expect(instant).toBeGreaterThan(0);
  });

  it('Orbital Lazer+: locks on faster and leaves a fire pool', () => {
    let pools = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor', ['big_staff'], 11, ['a1', 'a2', 'ult']), fighter('brakka', [], 11), seed);
      const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
      const o = r.events.filter(orbital).filter((e) => e.side === 0);
      for (const u of ults) {
        const s = o.find((e) => e.t >= u.t - 1e-9);
        if (s && HEKTOR.ult.kind === 'orbital') expect(s.t - u.t).toBeLessThanOrEqual(HEKTOR.ult.upgrade.lock + 1e-6);
      }
      pools += hits(r, 0, 'Fire Pool').length;
    }
    expect(pools).toBeGreaterThan(0);
  });

  it('upgrades only work for Hektor and only from the board', () => {
    const r1 = simulate(fighter('brakka', [], 6, ['a1', 'a2', 'ult']), fighter('brakka'), 3);
    const r2 = simulate(fighter('brakka'), fighter('brakka'), 3);
    expect(r1.winner).toBe(r2.winner);
    expect(r1.duration).toBe(r2.duration);
  });

  it('Doomsday Array: Orbital Lazer burns the ground underneath (Roger)', () => {
    expect(ITEM_BY_ID.doomsday_array.champion).toBe('hektor');
    let burns = 0, pools = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor', ['doomsday_array', 'big_staff'], 9), fighter('brakka', [], 9), seed);
      burns += hits(r, 0, 'Burning Ground').length;
      for (const s of r.snapshots) for (const [, , rad, side] of s.doom?.pools ?? []) if (side === 0) { expect(rad).toBe(110); pools++; }
      // With Orbital Lazer+ too, the burning ground replaces the smaller fire pool.
      const up = simulate(fighter('hektor', ['doomsday_array', 'big_staff'], 11, ['a1', 'a2', 'ult']), fighter('brakka', [], 11), seed);
      expect(hits(up, 0, 'Fire Pool')).toHaveLength(0);
    }
    expect(burns).toBeGreaterThan(0);
    expect(pools).toBeGreaterThan(0);
  });
});

describe('Hektor upgrades (Roger: pick after round 4, the other after round 7, the ultimate after round 10)', () => {
  it('upgradesFor follows the rounds', () => {
    expect(upgradesFor('hektor', 4, 'a2')).toEqual([]);
    expect(upgradesFor('hektor', 5, 'a2')).toEqual(['a2']);
    expect(upgradesFor('hektor', 8, 'a2')).toEqual(['a2', 'a1']);
    expect(upgradesFor('hektor', 11, 'a2')).toEqual(['a2', 'a1', 'ult']);
    expect(upgradesFor('brakka', 11, 'a1')).toEqual([]);
  });

  it('the player picks at round 5; the rest arrives with the rounds', () => {
    const b: Board = { bags: [], items: [] };
    expect(needsUpgradePick('hektor', 4, b)).toBe(false);
    expect(needsUpgradePick('hektor', 5, b)).toBe(true);
    expect(needsUpgradePick('brakka', 5, b)).toBe(false);
    pickUpgrade('hektor', 5, b, 'a2');
    expect(b.upgrades).toEqual(['a2']);
    expect(needsUpgradePick('hektor', 6, b)).toBe(false);
    grantUpgrades('hektor', 7, b);
    expect(b.upgrades).toEqual(['a2']);
    grantUpgrades('hektor', 8, b);
    expect(b.upgrades).toEqual(['a2', 'a1']);
    grantUpgrades('hektor', 11, b);
    expect(b.upgrades).toEqual(['a2', 'a1', 'ult']);
    // Never picked: both skills come at round 8 anyway.
    const c: Board = { bags: [], items: [] };
    grantUpgrades('hektor', 8, c);
    expect(c.upgrades).toEqual(['a1', 'a2']);
  });

  it('bots have their upgrades by round, and ghost snapshots keep them', () => {
    expect(botBoard(4, 1, undefined, 'hektor').board.upgrades).toBeUndefined();
    expect(botBoard(5, 1, undefined, 'hektor').board.upgrades).toHaveLength(1);
    expect(botBoard(8, 1, undefined, 'hektor').board.upgrades).toHaveLength(2);
    expect(botBoard(11, 1, undefined, 'hektor').board.upgrades).toHaveLength(3);
    expect(botBoard(11, 1, undefined, 'brakka').board.upgrades).toBeUndefined();
    const b = botBoard(8, 3, undefined, 'hektor').board;
    expect(restoreBoard(JSON.parse(JSON.stringify(b))).board.upgrades).toEqual(b.upgrades);
  });
});
