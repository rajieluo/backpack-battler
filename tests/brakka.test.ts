import { describe, expect, it } from 'vitest';
import { orbitSweepHits, simulate, TICK, type FighterInput } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA } from '../src/data';

const brakka = (seed: number, round = 5) => ({ name: 'b', championId: 'brakka', round, board: botBoard(round, seed, 1, 'brakka').board });
const lyra = (seed: number, round = 5) => ({ name: 'l', championId: 'lyra', round, board: botBoard(round, seed, 1, 'lyra').board });
const pebble = (seed: number, round = 5) => ({ name: 'p', championId: 'pebble', round, board: botBoard(round, seed, 1, 'pebble').board });
const ult = BRAKKA.ult;
if (ult.kind !== 'taunt') throw new Error('Brakka ult should be a taunt');

describe('Brakka: Ironclad Challenge (taunt ultimate)', () => {
  const fights = Array.from({ length: 30 }, (_, s) => simulate(brakka(s), lyra(s + 40), s));

  it('fires, taunts the enemy and shields Brakka', () => {
    const r = fights.find((f) => f.events.some((e) => e.kind === 'taunt'))!;
    expect(r).toBeDefined();
    const taunt = r.events.find((e) => e.kind === 'taunt' && e.side === 0)!;
    const u = r.events.find((e) => e.kind === 'ult' && e.side === 0 && e.t === taunt.t)!;
    expect(u).toBeDefined();
    if (u.kind === 'ult') expect(u.amount).toBeGreaterThan(0);
  });

  it('a taunted enemy casts no skills and charges at Brakka', () => {
    let windows = 0;
    for (const r of fights) {
      for (const e of r.events) {
        if (e.kind !== 'taunt') continue;
        // Plain window (a stun during the taunt is held, so the taunt itself always lasts its full time).
        const end = e.t + ult.taunt;
        const casts = r.events.filter((c) => c.kind === 'cast' && c.side === 1 && c.t > e.t && c.t < end - 1e-9);
        expect(casts).toEqual([]);
        windows++;
      }
    }
    expect(windows).toBeGreaterThan(10);
  });

  it('Thorns from the ultimate hit the taunted attacker', () => {
    const thornsInTaunt = fights.some((r) =>
      r.events.some((e) => e.kind === 'thorns' && e.side === 0 && r.events.some((t) => t.kind === 'taunt' && e.t >= t.t && e.t <= t.t + ult.thorns.duration)),
    );
    expect(thornsInTaunt).toBe(true);
  });

  it('taunt takes priority over stuns: a stun landing during the taunt waits and then applies in full', () => {
    let checked = 0;
    for (let s = 0; s < 80; s++) {
      const r = simulate(brakka(s), lyra(s + 40), s);
      for (const tt of r.events) {
        if (tt.kind !== 'taunt') continue;
        const end = tt.t + ult.taunt;
        const stun = r.events.find((e) => e.kind === 'stun' && e.side === 0 && e.t >= tt.t && e.t < end - 0.3);
        if (!stun || stun.kind !== 'stun') continue;
        // Still moving during the taunt after the stun lands...
        const at = (t: number) => r.snapshots[Math.round(t / TICK)];
        const a = at(stun.t + 0.1), b = at(Math.min(end - 0.05, stun.t + 0.2));
        if (!a || !b || r.duration < end + stun.duration) continue;
        // Already pressed against Brakka (e.g. him pinned in a corner): a charge can't move her, so nothing to see.
        if (Math.hypot(a.pos[1][0] - a.pos[0][0], a.pos[1][1] - a.pos[0][1]) <= a.size[0] + a.size[1] + 1) continue;
        const moved = Math.hypot(a.pos[1][0] - b.pos[1][0], a.pos[1][1] - b.pos[1][1]);
        expect(moved).toBeGreaterThan(5);
        // ...and Lyra casts nothing until the held stun has run its course after the taunt.
        const casts = r.events.filter((c) => c.kind === 'cast' && c.side === 1 && c.t > end && c.t < end + stun.duration - TICK);
        expect(casts).toEqual([]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('Brakka: spinning weapon basic attack', () => {
  const orbit = BRAKKA.auto!.orbit!;
  const bag = { uid: 1, defId: 'backpack', x: 2, y: 1, rot: 0 as const };
  const only = (champ: string, ...ids: string[]): FighterInput => ({
    name: champ, championId: champ, round: 5,
    board: { bags: [bag], items: ids.map((defId, i) => ({ uid: 10 + i, defId, x: 2 + (i % 2) * 2, y: 1 + Math.floor(i / 2) * 2, rot: 0 as const })) },
  });

  it('sweeps hit only when the weapon crosses the enemy within reach', () => {
    const me = { x: 0, y: 0, radius: 40 };
    const foe = { x: 100, y: 0, radius: 30 }; // straight ahead (angle 0)
    expect(orbitSweepHits(me, foe, -0.3, 0.1, orbit.length)).toBe(true);
    expect(orbitSweepHits(me, foe, 1, 2, orbit.length)).toBe(false);
    // Crossing angle 0 again one turn later still counts.
    expect(orbitSweepHits(me, foe, 2 * Math.PI - 0.2, 2 * Math.PI + 0.05, orbit.length)).toBe(true);
    // Out of reach: no hit even when the angle lines up.
    expect(orbitSweepHits(me, { x: 40 + orbit.length + 31 + 5, y: 0, radius: 30 }, -0.3, 0.1, orbit.length)).toBe(false);
  });

  it('spins at its base rate, faster with attack speed, and stops while stunned', () => {
    const spin = (r: ReturnType<typeof simulate>, t: number) => r.snapshots[Math.round(t / TICK)].wpn![0]!;
    const plain = simulate(only('brakka'), only('lyra'), 1);
    const stunned = (t: number) => plain.events.some((e) => e.kind === 'hit' && e.side === 1 && e.skill && t - e.t < 1.2);
    if (!stunned(1)) expect(spin(plain, 1)).toBeCloseTo(2 * Math.PI * BRAKKA.attackSpeed, 1);
    expect(plain.snapshots[0].wpn![1]).toBeNull();
    const fast = simulate(only('brakka', 'quill_dagger', 'quill_dagger'), only('lyra'), 1);
    expect(spin(fast, 1)).toBeGreaterThan(spin(plain, 1) * 1.1);
  });

  it('hits land often, at most once per pass, and charge the ultimate', () => {
    let hits = 0, time = 0;
    const fights = Array.from({ length: 30 }, (_, s) => simulate(brakka(s), lyra(s + 40), s));
    for (const r of fights) {
      const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill);
      hits += autos.length;
      time += r.duration;
      // One hit per pass: never two weapon hits closer than half a turn at the fastest legal spin.
      for (let i = 1; i < autos.length; i++) expect(autos[i].t - autos[i - 1].t).toBeGreaterThan(0.5 / (BRAKKA.attackSpeed * 4.2) - 1e-9);
    }
    expect(hits / time).toBeGreaterThan(0.1);
    expect(fights.some((r) => r.events.some((e) => e.kind === 'ult' && e.side === 0))).toBe(true);
  });

  it('on-hit items still work: War Hammer stuns and lifesteal heals on weapon hits', () => {
    let stuns = 0, heals = 0;
    for (let s = 0; s < 10; s++) {
      const r = simulate(only('brakka', 'war_hammer', 'crimson_drinker'), only('pebble'), s);
      stuns += r.events.filter((e) => e.kind === 'stun' && e.side === 0).length;
      heals += r.events.filter((e) => e.kind === 'heal' && e.side === 0 && e.uid === -1).length;
    }
    expect(stuns).toBeGreaterThan(0);
    expect(heals).toBeGreaterThan(0);
  });
});

describe('Brakka: Ironclad Challenge charge lockout', () => {
  it('gains no ult charge while Ironclad Challenge is active', () => {
    let pairs = 0;
    // Long fights (vs Pebble) give Brakka room for several ultimates.
    for (let s = 0; s < 10; s++) {
      for (const round of [3, 8]) {
        const r = simulate(brakka(s, round), pebble(s + 40, round), s);
        const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0).map((e) => e.t);
        for (let i = 1; i < ults.length; i++) {
          // Charging only restarts once the 4s window ends, so two casts are always more than 4s apart.
          expect(ults[i] - ults[i - 1]).toBeGreaterThan(ult.thorns.duration);
          pairs++;
        }
      }
    }
    expect(pairs).toBeGreaterThan(5);
  });
});

describe('Brakka: Ironclad Challenge range', () => {
  it('only fires with the enemy within range', () => {
    expect(ult.range).toBe(220);
    let casts = 0;
    for (let s = 0; s < 12; s++) {
      const r = simulate(brakka(s, 8), lyra(s + 40, 8), s);
      for (const e of r.events) {
        if (e.kind !== 'ult' || e.side !== 0) continue;
        const sn = r.snapshots.reduce((a, b) => (Math.abs(b.t - e.t) < Math.abs(a.t - e.t) ? b : a));
        const gap = Math.hypot(sn.pos[0][0] - sn.pos[1][0], sn.pos[0][1] - sn.pos[1][1]) - sn.size[0] - sn.size[1];
        casts++;
        // Snapshots are a little apart in time, so allow for movement between them.
        expect(gap).toBeLessThanOrEqual(ult.range + 40);
      }
    }
    expect(casts).toBeGreaterThan(5);
  });
});
