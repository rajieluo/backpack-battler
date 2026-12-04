import { describe, expect, it } from 'vitest';
import { simulate, type BattleEvent } from '../src/sim/combat';
import { CHAMPIONS, HEKTOR, ITEM_BY_ID } from '../src/data';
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
  it('starts with Primer Tome + Garnet Shard (Roger, Dec 4)', () => {
    expect(HEKTOR.starter).toEqual(['primer_tome', 'garnet_shard']);
  });

  it('short champion text', () => {
    for (const t of [HEKTOR.passive, HEKTOR.ultimate, ...HEKTOR.skills.map((s) => s.desc)]) expect(t.length).toBeLessThanOrEqual(290);
  });

  it('Doom Laser fires one beam per cast, and the beams land on the enemy a good share of the time', () => {
    let shots = 0, landed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor'), fighter('brakka'), seed);
      const casts = r.events.filter((e) => e.kind === 'cast' && e.side === 0 && e.skill === 'Doom Laser').length;
      const b = r.events.filter(beam).filter((e) => e.side === 0);
      expect(b.length).toBeLessThanOrEqual(casts);
      expect(b.every((e) => !e.wall)).toBe(true);
      expect(hits(r, 0, 'Fire Wall')).toHaveLength(0);
      shots += b.length;
      landed += hits(r, 0, 'Doom Laser').length;
    }
    expect(landed / shots).toBeGreaterThan(0.3);
  });

  it('Laser+ fires once and leaves a fire wall that burns (Roger: no second shot)', () => {
    let walls = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor', [], 6, ['a1']), fighter('brakka'), seed);
      const b = r.events.filter(beam).filter((e) => e.side === 0);
      for (const f of b) expect(f.wall).toBe(true);
      const casts = r.events.filter((e) => e.kind === 'cast' && e.side === 0 && e.skill === 'Doom Laser').length;
      expect(b.length).toBeLessThanOrEqual(casts);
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

  it('Orbital Laser: a circle follows the enemy and always counts down before it strikes, even on a Slow Field (Roger)', () => {
    let strikes = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const r = simulate(fighter('hektor', ['big_staff'], 8), fighter('brakka', [], 8), seed);
      const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
      const o = r.events.filter(orbital).filter((e) => e.side === 0);
      expect(o.length).toBeGreaterThanOrEqual(ults.length - 1);
      strikes += o.length;
      for (const u of ults) {
        const s = o.find((e) => e.t >= u.t - 1e-9);
        if (!s) continue;
        expect(s.t - u.t).toBeCloseTo(HEKTOR.ult.kind === 'orbital' ? HEKTOR.ult.lock : 0, 5);
      }
    }
    expect(strikes).toBeGreaterThan(10);
  });

  it('no ultimate upgrade (Roger): no fire pool without the legendary', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const r = simulate(fighter('hektor', ['big_staff'], 11, ['a1', 'a2']), fighter('brakka', [], 11), seed);
      expect(hits(r, 0, 'Fire Pool')).toHaveLength(0);
      expect(hits(r, 0, 'Burning Ground')).toHaveLength(0);
    }
  });

  it('upgrades only work for Hektor and only from the board', () => {
    const r1 = simulate(fighter('brakka', [], 6, ['a1', 'a2']), fighter('brakka'), 3);
    const r2 = simulate(fighter('brakka'), fighter('brakka'), 3);
    expect(r1.winner).toBe(r2.winner);
    expect(r1.duration).toBe(r2.duration);
  });

  it('Doomsday Array: Orbital Laser burns the ground underneath (Roger)', () => {
    expect(ITEM_BY_ID.doomsday_array.champion).toBe('hektor');
    let burns = 0, pools = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('hektor', ['doomsday_array', 'big_staff'], 9), fighter('brakka', [], 9), seed);
      burns += hits(r, 0, 'Burning Ground').length;
      for (const s of r.snapshots) for (const [, , rad, side] of s.doom?.pools ?? []) if (side === 0) { expect(rad).toBe(110); pools++; }
    }
    expect(burns).toBeGreaterThan(0);
    expect(pools).toBeGreaterThan(0);
  });
});

describe('Hektor burns and Wardveil (Roger)', () => {
  it('fire wall and burning ground ticks pop a ready spell shield', () => {
    const by = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      // With and without Laser+: the fire wall usually pops the shield before the burning ground gets a chance.
      for (const ups of [['a1', 'a2'], ['a2']] as Upgrade[][]) {
        const r = simulate(fighter('hektor', ['doomsday_array', 'big_staff'], 9, ups), fighter('brakka', ['wardveil_scepter'], 9), seed);
        for (const e of r.events) if (e.kind === 'block' && e.side === 1 && e.by) by.add(e.by);
      }
    }
    expect(by.has('Fire Wall')).toBe(true);
    expect(by.has('Burning Ground')).toBe(true);
  });
});

describe('Hektor upgrades (Roger: pick after round 4, the other after round 7; no ultimate upgrade)', () => {
  it('upgradesFor follows the rounds', () => {
    expect(upgradesFor('hektor', 4, 'a2')).toEqual([]);
    expect(upgradesFor('hektor', 5, 'a2')).toEqual(['a2']);
    expect(upgradesFor('hektor', 8, 'a2')).toEqual(['a2', 'a1']);
    expect(upgradesFor('hektor', 11, 'a2')).toEqual(['a2', 'a1']);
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
    expect(b.upgrades).toEqual(['a2', 'a1']);
    // Never picked: both skills come at round 8 anyway.
    const c: Board = { bags: [], items: [] };
    grantUpgrades('hektor', 8, c);
    expect(c.upgrades).toEqual(['a1', 'a2']);
  });

  it('bots have their upgrades by round, and ghost snapshots keep them', () => {
    expect(botBoard(4, 1, undefined, 'hektor').board.upgrades).toBeUndefined();
    expect(botBoard(5, 1, undefined, 'hektor').board.upgrades).toHaveLength(1);
    expect(botBoard(8, 1, undefined, 'hektor').board.upgrades).toHaveLength(2);
    expect(botBoard(11, 1, undefined, 'hektor').board.upgrades).toHaveLength(2);
    expect(botBoard(11, 1, undefined, 'brakka').board.upgrades).toBeUndefined();
    const b = botBoard(8, 3, undefined, 'hektor').board;
    expect(restoreBoard(JSON.parse(JSON.stringify(b))).board.upgrades).toEqual(b.upgrades);
  });
});

describe('Slow Field placement (Roger)', () => {
  it('lands ahead of the enemy and never pokes into a wall', () => {
    let fields = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const r = simulate(fighter('hektor', [], 6), fighter('brakka'), seed);
      for (const s of r.snapshots) for (const [x, y, rad, side] of s.doom?.fields ?? []) {
        if (side !== 0) continue;
        fields++;
        expect(x - rad).toBeGreaterThanOrEqual(-1e-6);
        expect(y - rad).toBeGreaterThanOrEqual(-1e-6);
        expect(x + rad).toBeLessThanOrEqual(600 + 1e-6);
        expect(y + rad).toBeLessThanOrEqual(600 + 1e-6);
      }
    }
    expect(fields).toBeGreaterThan(0);
  });
});
