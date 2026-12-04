import { describe, expect, it } from 'vitest';
import { simulate, segmentHitsCircle, type BattleEvent } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { PEBBLE } from '../src/data';

const fighter = (championId: string, seed: number, round = 8) => ({ name: championId, championId, round, board: botBoard(round, seed, 1, championId).board });
const of = <K extends BattleEvent['kind']>(evs: BattleEvent[], kind: K) => evs.filter((e) => e.kind === kind) as Extract<BattleEvent, { kind: K }>[];

describe('Pebble: Stonewall (boulder)', () => {
  it('replaces Tremor and still grows Pebble', () => {
    const sk = PEBBLE.skills[1];
    expect(sk.name).toBe('Stonewall');
    expect(sk.rock).toBeTruthy();
    const r = simulate(fighter('pebble', 1), fighter('wren', 2), 3);
    const casts = of(r.events, 'cast').filter((e) => e.side === 0 && e.skill === 'Stonewall');
    expect(casts.length).toBeGreaterThan(0);
    // Each Stonewall cast drops a boulder, and grows Pebble (until the Growth cap is reached).
    expect(of(r.events, 'rock').filter((e) => e.side === 0).length).toBe(casts.length);
    expect(r.events.some((e) => e.kind === 'grow' && e.side === 0 && e.t === casts[0].t)).toBe(true);
  });

  it('a boulder is used up by blocking one enemy projectile', () => {
    let blocks = 0;
    for (let s = 0; s < 40; s++) {
      const r = simulate(fighter('pebble', s * 3 + 1), fighter('wren', s * 5 + 2), s);
      for (const b of of(r.events, 'rockBlock')) {
        blocks++;
        expect(b.left).toBe(0);
        expect(of(r.events, 'rockGone').some((g) => g.id === b.id && g.t === b.t && g.broke)).toBe(true);
        // Only one block per boulder.
        expect(of(r.events, 'rockBlock').filter((o) => o.id === b.id).length).toBe(1);
      }
    }
    expect(blocks).toBeGreaterThan(10);
  });

  it('an enemy bouncing off a boulder takes Rock Bounce damage and uses it up', () => {
    let bounces = 0;
    for (let s = 0; s < 20; s++) {
      const r = simulate(fighter('pebble', s + 1), fighter(['brakka', 'kesh'][s % 2], s + 9), s);
      for (const h of of(r.events, 'hit').filter((e) => e.skill === 'Rock Bounce')) {
        bounces++;
        expect(h.side).toBe(0);
        expect(of(r.events, 'rockGone').some((g) => g.t === h.t && g.broke)).toBe(true);
      }
    }
    expect(bounces).toBeGreaterThan(5);
  });

  it('Rock Bounce scales with 15% of Pebble\'s AP', () => {
    expect(PEBBLE.skills[1].rock!.bounceDamage!.ap).toBe(0.15);
    const board = (ids: string[]) => ({ bags: [], items: ids.map((d, i) => ({ uid: i + 1, defId: d, x: i * 3, y: 20, rot: 0 as const })) });
    const peb = (ids: string[]) => ({ name: 'p', championId: 'pebble', round: 8, board: board(ids) });
    let compared = 0;
    for (let s = 0; s < 30 && compared < 3; s++) {
      const foe = fighter('brakka', s + 9);
      const first = (ids: string[]) => of(simulate(peb(ids), foe, s).events, 'hit').find((e) => e.side === 0 && e.skill === 'Rock Bounce');
      const plain = first(['garnet_shard']), staff = first(['garnet_shard', 'big_staff']);
      if (!plain || !staff || Math.abs(plain.t - staff.t) > 1e-9) continue;
      // Big Staff's AP is the only difference, so the same bounce hits harder.
      expect(staff.amount).toBeGreaterThan(plain.amount);
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
  });

  it('boulders stay until used, at most `max` per side, and balls never sit inside one', () => {
    const rk = PEBBLE.skills[1].rock!;
    for (let s = 0; s < 15; s++) {
      const r = simulate(fighter('pebble', s + 1), fighter(['brakka', 'kesh', 'lyra'][s % 3], s + 9), s);
      const born = new Map(of(r.events, 'rock').map((e) => [e.id, e.t]));
      for (const g of of(r.events, 'rockGone')) expect(g.t - born.get(g.id)!).toBeLessThanOrEqual(rk.duration);
      let deep = 0;
      for (const sn of r.snapshots) {
        expect((sn.rocks ?? []).length).toBeLessThanOrEqual(rk.max);
        for (const [x, y, rr] of sn.rocks ?? []) for (const sd of [0, 1]) if (Math.hypot(sn.pos[sd][0] - x, sn.pos[sd][1] - y) < sn.size[sd] + rr - 4) deep++;
      }
      // Only the tick a boulder lands on a ball (it is shoved out on the next one).
      expect(deep).toBeLessThanOrEqual(of(r.events, 'rock').length * 2);
    }
  });

  it('segment/circle test', () => {
    expect(segmentHitsCircle(0, 0, 100, 0, 50, 5, 10)).toBe(true);
    expect(segmentHitsCircle(0, 0, 100, 0, 50, 20, 10)).toBe(false);
    expect(segmentHitsCircle(0, 0, 10, 0, 50, 0, 10)).toBe(false);
  });

  it('is deterministic', () => {
    const a = simulate(fighter('pebble', 4), fighter('lyra', 5), 6);
    const b = simulate(fighter('pebble', 4), fighter('lyra', 5), 6);
    expect(a.events).toEqual(b.events);
  });
});
