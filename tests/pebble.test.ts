import { describe, expect, it } from 'vitest';
import { simulate } from '../src/sim/combat';
import { botBoard, starterBoard } from '../src/game/bot';
import { PEBBLE } from '../src/data';

const pebble = (seed: number, round = 5) => ({ name: 'p', championId: 'pebble', round, board: botBoard(round, seed, 1, 'pebble').board });
const brakka = (seed: number, round = 5) => ({ name: 'b', championId: 'brakka', round, board: botBoard(round, seed).board });
const lyra = (seed: number, round = 5) => ({ name: 'l', championId: 'lyra', round, board: botBoard(round, seed, 1, 'lyra').board });

describe('Pebble (growing juggernaut)', () => {
  it('starts with its own starter items', () => {
    let u = 1;
    expect(starterBoard(() => u++, 'pebble').items.map((i) => i.defId).sort()).toEqual([...PEBBLE.starter].sort());
  });

  it('grows one stack per skill cast: bigger body, more max HP, capped at maxStacks', () => {
    const r = simulate(pebble(1), brakka(2), 3);
    const casts = r.events.filter((e) => e.kind === 'cast' && e.side === 0).length;
    const grows = r.events.filter((e) => e.kind === 'grow' && e.side === 0);
    expect(casts).toBeGreaterThan(0);
    expect(grows.length).toBeGreaterThan(0);
    const last = grows[grows.length - 1];
    if (last.kind !== 'grow') throw new Error();
    expect(last.stacks).toBeLessThanOrEqual(PEBBLE.growth!.maxStacks);
    expect(last.radius).toBeCloseTo(PEBBLE.body.radius * (1 + PEBBLE.growth!.size * last.stacks), 1);
    const first = r.snapshots[0], end = r.snapshots[r.snapshots.length - 1];
    expect(end.size[0]).toBeGreaterThan(first.size[0]);
    expect(end.maxHp[0]).toBeGreaterThan(first.maxHp[0]);
    // Brakka never grows.
    expect(end.size[1]).toBe(first.size[1]);
  });

  it('Landslide charges from mana spent, adds 3 stacks and heals', () => {
    let found = false;
    for (let s = 0; s < 20 && !found; s++) {
      const r = simulate(pebble(s, 10), brakka(s + 50, 10), s);
      const ui = r.events.findIndex((e) => e.kind === 'ult' && e.side === 0);
      if (ui < 0) continue;
      // The ultimate's grow event is pushed just before its ult event.
      const grows = r.events.slice(0, ui).filter((e) => e.kind === 'grow' && e.side === 0);
      const at = grows[grows.length - 1], before = grows[grows.length - 2];
      if (at?.kind !== 'grow') throw new Error('no grow before ult');
      const prev = before?.kind === 'grow' ? before.stacks : 0;
      // Stacks are capped by the round (round 10 here), not only by maxStacks.
      const g = PEBBLE.growth!;
      const cap = Math.min(g.maxStacks, Math.floor(g.capStart + g.capPerRound * (10 - 1)));
      expect(at.stacks).toBe(Math.min(cap, prev + 3));
      found = true;
    }
    expect(found).toBe(true);
  });

  it('is shoved less far by Repulse once it has grown', () => {
    // Same fight, but compare knockback speed through the snapshot movement right after each Repulse.
    let checked = 0;
    for (let s = 0; s < 30 && checked < 3; s++) {
      const r = simulate(pebble(s), lyra(s + 7), s);
      const knocks = r.events.filter((e) => e.kind === 'knock' && e.side === 1);
      for (const k of knocks) {
        const i = r.snapshots.findIndex((sn) => sn.t >= k.t);
        if (i < 0 || i + 1 >= r.snapshots.length) continue;
        const a = r.snapshots[i], b = r.snapshots[i + 1];
        const moved = Math.hypot(b.pos[0][0] - a.pos[0][0], b.pos[0][1] - a.pos[0][1]);
        const scale = PEBBLE.body.radius / a.size[0];
        // Lyra's Repulse is 450 units/s; one 0.05s tick moves at most 450 × scale × 0.05 plus rounding.
        expect(moved).toBeLessThanOrEqual(450 * scale * 0.05 + 3);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('Garnet Shard and Mountainheart start Pebble grown, and Mountainheart adds HP per stack', () => {
    const board = (items: string[]) => {
      let u = 1;
      const b = starterBoard(() => u++, 'pebble');
      b.items = b.items.filter((i) => i.defId !== 'garnet_shard');
      const spots: [number, number][] = [[0, 0], [7, 0], [0, 3]];
      items.forEach((id, i) => b.items.push({ uid: 100 + i, defId: id, x: spots[i][0], y: spots[i][1], rot: 0 }));
      return b;
    };
    const plain = simulate({ name: 'a', championId: 'pebble', round: 5, board: board([]) }, brakka(1), 1);
    const seed = simulate({ name: 'a', championId: 'pebble', round: 5, board: board(['garnet_shard']) }, brakka(1), 1);
    const heart = simulate({ name: 'a', championId: 'pebble', round: 5, board: board(['mountainheart']) }, brakka(1), 1);
    expect(plain.snapshots[0].size[0]).toBe(PEBBLE.body.radius);
    const g0 = (r: typeof seed) => r.events.find((e) => e.kind === 'grow' && e.t === 0 && e.side === 0);
    expect(g0(seed)).toMatchObject({ stacks: 1 });
    const h = g0(heart);
    expect(h).toMatchObject({ stacks: 2 });
    // 2 stacks × 3.5% × 1.5 of starting max HP.
    if (h?.kind === 'grow') expect(h.hp).toBe(Math.round((heart.snapshots[0].maxHp[0] - h.hp) * PEBBLE.growth!.hp * 1.5 * 2));
  });

  it('Mountainheart Growth effects are Unique, its flat HP still stacks', () => {
    let u = 1;
    const mk = (n: number) => {
      const b = starterBoard(() => u++, 'pebble');
      b.items = b.items.filter((i) => i.defId !== 'garnet_shard');
      for (let k = 0; k < n; k++) b.items.push({ uid: 200 + k, defId: 'mountainheart', x: k * 2, y: 0, rot: 0 });
      return simulate({ name: 'a', championId: 'pebble', round: 5, board: b }, brakka(1), 1);
    };
    const one = mk(1), two = mk(2);
    const g0 = (r: typeof one) => r.events.find((e) => e.kind === 'grow' && e.t === 0 && e.side === 0);
    expect(g0(two)).toMatchObject({ stacks: 2 });
    const h1 = g0(one), h2 = g0(two);
    if (h1?.kind === 'grow' && h2?.kind === 'grow') {
      const base1 = one.snapshots[0].maxHp[0] - h1.hp, base2 = two.snapshots[0].maxHp[0] - h2.hp;
      expect(base2 - base1).toBe(75);
      expect(h2.hp).toBe(Math.round(base2 * PEBBLE.growth!.hp * 1.5 * 2));
    }
  });

  it('fights stay deterministic', () => {
    const a = simulate(pebble(9), lyra(10), 11);
    const b = simulate(pebble(9), lyra(10), 11);
    expect(a.winner).toBe(b.winner);
    expect(a.events.length).toBe(b.events.length);
  });
});
