import { describe, expect, it } from 'vitest';
import { simulate, computeStats, strongestWeapon } from '../src/sim/combat';
import { CHAMPIONS, RECIPES } from '../src/data';
import type { Board, Placed } from '../src/game/grid';

const board = (items: string[]): Board => ({ bags: [], items: items.map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 4, y: 20, rot: 0 })) });
const fighter = (champ: string, items: string[], round = 5) => ({ name: champ, championId: champ, round, board: board(items) });
const VARRO = CHAMPIONS.varro;

describe('Varro, the Hundred Blades', () => {
  it('starts with Wooden Sword + Warded Bracer, which do not combine', () => {
    expect(VARRO.starter).toEqual(['wooden_sword', 'warded_bracer']);
    const [a, b] = VARRO.starter;
    expect(RECIPES.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))).toBe(false);
  });

  it('strongest weapon: highest shop price, ties to more AD; non-weapons never count', () => {
    expect(strongestWeapon(board(['wooden_sword', 'ga_sword', 'iron_plate']))!.id).toBe('ga_sword');
    expect(strongestWeapon(board(['ga_sword', 'crimson_drinker']))!.id).toBe('crimson_drinker');
    expect(strongestWeapon(board(['iron_plate', 'garnet_shard']))).toBeNull();
  });

  it('Arsenal: +3 AD per different weapon, up to 4; swing reach grows with the weapon length', () => {
    const base = computeStats('varro', 1, board([])).ad;
    expect(computeStats('varro', 1, board(['wooden_sword'])).ad).toBe(base + 8 + 3);
    expect(computeStats('varro', 1, board(['wooden_sword', 'wooden_sword'])).ad).toBe(base + 16 + 3);
    const five = ['wooden_sword', 'quill_dagger', 'ga_sword', 'leech_blade', 'blasting_wand'];
    const st5 = computeStats('varro', 1, board(five));
    expect(st5.ad - base - 8 - 20 - 13).toBe(12);
    const fists = computeStats('varro', 1, board([])).swingReach!;
    const sword = computeStats('varro', 1, board(['wooden_sword'])).swingReach!; // 1x2
    const big = computeStats('varro', 1, board(['ga_sword'])).swingReach!; // 2x4
    expect(fists).toBe(80);
    expect(sword).toBe(80 + 15 * 2);
    expect(big).toBe(80 + 15 * 4);
  });

  it('Arsenal Swing hits harder with a better weapon, and drops blades past the enemy', () => {
    const swingDmg = (items: string[]) => {
      let sum = 0, n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const r = simulate(fighter('varro', items), fighter('brakka', ['iron_plate']), seed);
        for (const e of r.events) if (e.kind === 'hit' && e.side === 0 && e.skill === 'Arsenal Swing' && !e.crit) { sum += e.amount; n++; }
      }
      return sum / n;
    };
    expect(swingDmg(['ga_sword'])).toBeGreaterThan(swingDmg(['wooden_sword']) + 10);
    const r = simulate(fighter('varro', ['wooden_sword']), fighter('brakka', ['iron_plate']), 3);
    expect(r.snapshots.some((s) => (s.blades ?? []).some((b) => b[2] === 0))).toBe(true);
    // never more than 8 on the ground
    for (const s of r.snapshots) expect((s.blades ?? []).filter((b) => b[2] === 0 && b[3] === 0).length).toBeLessThanOrEqual(8);
  });

  it('Riposte blocks a melee hit and counters with a stun', () => {
    let seen = 0;
    for (let seed = 1; seed <= 30 && !seen; seed++) {
      const r = simulate(fighter('varro', ['wooden_sword']), fighter('brakka', ['wooden_sword']), seed);
      const p = r.events.find((e) => e.kind === 'parried' && e.side === 0);
      if (!p || p.kind !== 'parried' || p.ranged) continue;
      seen++;
      expect(r.events.some((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Riposte' && e.t === p.t)).toBe(true);
      expect(r.events.some((e) => e.kind === 'stun' && e.side === 0 && e.t === p.t)).toBe(true);
      // the blocked hit dealt nothing to Varro at that moment
      expect(r.events.some((e) => e.kind === 'hit' && e.side === 1 && e.t === p.t && !e.skill)).toBe(false);
    }
    expect(seen).toBe(1);
  });

  it('Riposte sends a blocked projectile back for half its damage', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40 && !seen; seed++) {
      const r = simulate(fighter('varro', ['wooden_sword']), fighter('wren', ['quill_dagger']), seed);
      const p = r.events.find((e) => e.kind === 'parried' && e.side === 0 && e.ranged);
      if (!p) continue;
      seen++;
      expect(r.events.some((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Riposte' && e.t > p.t && e.t < p.t + 1)).toBe(true);
    }
    expect(seen).toBe(1);
  });

  it('Blade Recall pulls blades back through the enemy, then slashes', () => {
    let blades = 0, slashes = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('varro', ['ga_sword'], 8), fighter('brakka', ['iron_plate'], 8), seed);
      blades += r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Blade Recall').length;
      slashes += r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Recall Slash').length;
    }
    expect(blades).toBeGreaterThan(5);
    expect(slashes).toBeGreaterThan(5);
  });

  it('fights are deterministic', () => {
    const a = simulate(fighter('varro', ['wooden_sword']), fighter('lyra', ['primer_tome']), 7);
    const b = simulate(fighter('varro', ['wooden_sword']), fighter('lyra', ['primer_tome']), 7);
    expect(a.events).toEqual(b.events);
  });
});
