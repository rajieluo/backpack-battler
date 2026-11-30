import { describe, expect, it } from 'vitest';
import { simulate, TICK } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA } from '../src/data';

const brakka = (seed: number, round = 5) => ({ name: 'b', championId: 'brakka', round, board: botBoard(round, seed, 1, 'brakka').board });
const lyra = (seed: number, round = 5) => ({ name: 'l', championId: 'lyra', round, board: botBoard(round, seed, 1, 'lyra').board });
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
