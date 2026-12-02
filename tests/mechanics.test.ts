import { describe, expect, it } from 'vitest';
import { simulate } from '../src/sim/combat';
import { applyMerges, type Board, type Placed } from '../src/game/grid';

const bigBag = (): Placed[] => [
  { uid: 100, defId: 'backpack', x: 0, y: 0, rot: 0 },
  { uid: 101, defId: 'backpack', x: 4, y: 0, rot: 0 },
  { uid: 102, defId: 'backpack', x: 0, y: 3, rot: 0 },
  { uid: 103, defId: 'backpack', x: 4, y: 3, rot: 0 },
];
const f = (items: Placed[]) => ({ name: 'x', championId: 'brakka', round: 1, board: { bags: bigBag(), items } as Board });

describe('new mechanics', () => {
  it('fight totals add up to the HP the winner lost (regen and lifesteal included)', () => {
    const p = (uid: number, defId: string, x: number, y: number): Placed => ({ uid, defId, x, y, rot: 0 });
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(f([p(1, 'troll_hide', 0, 0), p(2, 'crimson_drinker', 2, 0)]), f([p(3, 'ga_sword', 0, 0), p(4, 'apple', 2, 0), p(5, 'iron_plate', 4, 0)]), seed);
      const w = r.winner;
      const T = r.totals[w];
      const last = r.snapshots[r.snapshots.length - 1];
      const healed = T!.healed.regen + T!.healed.lifesteal + T!.healed.items + T!.healed.revive;
      const lost = T!.taken.enemy + T!.taken.fatigue - T!.absorbed - healed;
      expect(Math.abs(last.maxHp[w] - last.hp[w] - lost)).toBeLessThanOrEqual(1);
      if (w === 0) expect(T!.healed.regen).toBeGreaterThan(0);
    }
  });

  it('magic damage is cut by magic resist, not armor', () => {
    const staff: Placed = { uid: 1, defId: 'big_staff', x: 0, y: 0, rot: 0 };
    const plate: Placed = { uid: 2, defId: 'iron_plate', x: 0, y: 0, rot: 0 }; // armor 10 + 30, mr 10 (base)
    const r = simulate(f([staff]), f([plate]), 1);
    const hit = r.events.find((e) => e.kind === 'hit' && e.side === 0 && e.magic);
    if (!hit || hit.kind !== 'hit') throw new Error('no hit');
    expect(hit.skill).toBe('Seismic Slam');
    expect(hit.amount - hit.blocked).toBeCloseTo((hit.amount * 100) / 110, 5);
    const auto = r.events.find((e) => e.kind === 'hit' && e.side === 0 && !e.magic);
    if (!auto || auto.kind !== 'hit') throw new Error('no auto');
    expect(auto.amount - auto.blocked).toBeCloseTo((auto.amount * 100) / 140, 5);
  });

  it('magic resist items stack and reduce magic damage', () => {
    const staff: Placed = { uid: 1, defId: 'big_staff', x: 0, y: 0, rot: 0 };
    const cloak: Placed = { uid: 2, defId: 'warding_cloak', x: 0, y: 0, rot: 0 }; // mr 10 + 45*1.2 = 64
    const r = simulate(f([staff]), f([cloak]), 1);
    expect(r.snapshots[0].mr[1]).toBe(64);
    const hit = r.events.find((e) => e.kind === 'hit' && e.side === 0 && e.magic);
    if (!hit || hit.kind !== 'hit') throw new Error('no hit');
    expect(hit.amount - hit.blocked).toBeCloseTo((hit.amount * 100) / 164, 5);
  });

  it("Angel's Bargain revives once", () => {
    const angel: Placed = { uid: 1, defId: 'angels_bargain', x: 0, y: 0, rot: 0 };
    const gale: Placed = { uid: 2, defId: 'boundless_edge', x: 0, y: 0, rot: 0 };
    const gale2: Placed = { uid: 3, defId: 'ga_sword', x: 2, y: 0, rot: 0 };
    const r = simulate(f([angel]), f([gale, gale2]), 4);
    expect(r.events.filter((e) => e.kind === 'revive' && e.side === 0)).toHaveLength(1);
  });

  it("Angel's Bargain: you fall for 1.5s, frozen and untouchable, then revive; the enemy keeps going", () => {
    const angel: Placed = { uid: 1, defId: 'angels_bargain', x: 0, y: 0, rot: 0 };
    const gale: Placed = { uid: 2, defId: 'boundless_edge', x: 0, y: 0, rot: 0 };
    const gale2: Placed = { uid: 3, defId: 'ga_sword', x: 2, y: 0, rot: 0 };
    let checked = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = simulate(f([angel]), f([gale, gale2]), seed);
      const down = r.events.find((e) => e.kind === 'down' && e.side === 0);
      const rev = r.events.find((e) => e.kind === 'revive' && e.side === 0);
      expect(down).toBeTruthy();
      if (!rev) continue; // fight ended (timeout) while down
      checked++;
      expect(rev.t - down!.t).toBeCloseTo(1.5, 5);
      if (rev.kind === 'revive') expect(rev.amount).toBe(Math.round(r.snapshots[0].maxHp[0] * 0.3));
      const during = (e: { t: number }) => e.t > down!.t + 1e-9 && e.t < rev.t - 1e-9;
      // Can't act and can't be hurt while down.
      expect(r.events.filter((e) => during(e) && (e.kind === 'cast' || (e.kind === 'hit' && e.side === 0)))).toHaveLength(0);
      for (const h of r.events.filter((e) => during(e) && e.kind === 'hit' && e.side === 1)) if (h.kind === 'hit') expect(h.blocked).toBe(h.amount);
      // Own clock stops: position, mana, cooldowns and ult charge stay put; HP stays at 0. The enemy's mana keeps filling.
      const a = r.snapshots.find((s) => s.t >= down!.t + 0.05 - 1e-9)!;
      const b = r.snapshots.filter((s) => s.t < rev.t - 1e-9).pop()!;
      expect(b.hp[0]).toBe(0);
      expect(b.pos[0]).toEqual(a.pos[0]);
      expect(b.mana[0]).toBe(a.mana[0]);
      expect(b.cd[0]).toEqual(a.cd[0]);
      expect(b.ult[0]).toBe(a.ult[0]);
      if (a.mana[1] < 100) expect(b.mana[1]).toBeGreaterThan(a.mana[1]);
      // The fight did not end at the "death".
      expect(r.duration).toBeGreaterThan(down!.t + 1.5 - 1e-9);
    }
    expect(checked).toBeGreaterThan(6);
  });

  it("Angel's Bargain: you come back moving the same way you were going", () => {
    const angel: Placed = { uid: 1, defId: 'angels_bargain', x: 0, y: 0, rot: 0 };
    const gale: Placed = { uid: 2, defId: 'boundless_edge', x: 0, y: 0, rot: 0 };
    const gale2: Placed = { uid: 3, defId: 'ga_sword', x: 2, y: 0, rot: 0 };
    let same = 0, n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = simulate(f([angel]), f([gale, gale2]), seed);
      const down = r.events.find((e) => e.kind === 'down' && e.side === 0);
      const rev = r.events.find((e) => e.kind === 'revive' && e.side === 0);
      if (!down || !rev) continue;
      const at = (t: number) => r.snapshots.find((s) => Math.abs(s.t - t) < 1e-6)!;
      const p0 = at(down.t - 0.05)?.pos[0], p1 = at(down.t)?.pos[0], q0 = at(rev.t)?.pos[0], q1 = at(rev.t + 0.05)?.pos[0];
      if (!p0 || !p1 || !q0 || !q1) continue;
      const before = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), after = Math.atan2(q1[1] - q0[1], q1[0] - q0[0]);
      n++;
      // Steering toward the enemy and bounces bend it a little; it should not reverse or restart from scratch.
      if (Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before))) < 0.8) same++;
    }
    expect(n).toBeGreaterThan(4);
    expect(same / n).toBeGreaterThan(0.7);
  });

  it('Stillstone Hourglass makes you invulnerable but you keep fighting', () => {
    const hour: Placed = { uid: 1, defId: 'stillstone_hourglass', x: 0, y: 0, rot: 0 };
    const sword: Placed = { uid: 2, defId: 'ga_sword', x: 0, y: 0, rot: 0 };
    const sword2: Placed = { uid: 3, defId: 'ga_sword', x: 2, y: 0, rot: 0 };
    const r = simulate(f([hour]), f([sword, sword2]), 2);
    const st = r.events.find((e) => e.kind === 'stasis');
    expect(st).toBeTruthy();
    const window = (e: { t: number }) => e.t > st!.t && e.t <= st!.t + 2;
    const taken = r.events.filter((e) => e.kind === 'hit' && e.side === 1 && window(e));
    for (const h of taken) if (h.kind === 'hit') expect(h.blocked).toBe(h.amount);
    // Not frozen: Brakka keeps moving and building mana while invulnerable.
    const a = r.snapshots.find((s) => s.t >= st!.t + 0.2)!;
    const b = r.snapshots.find((s) => s.t >= st!.t + 1.2)!;
    expect(a.pos[0]).not.toEqual(b.pos[0]);
    expect(b.mana[0] !== a.mana[0] || r.events.some((e) => e.kind === 'cast' && e.side === 0 && window(e))).toBe(true);
  });

  it('G.A. Sword + Zephyr Blade merge into a 2x4 Boundless Edge', () => {
    const board: Board = {
      bags: bigBag(),
      items: [
        { uid: 1, defId: 'ga_sword', x: 0, y: 0, rot: 0 },
        { uid: 2, defId: 'zephyr_charm', x: 2, y: 0, rot: 0 },
      ],
    };
    let u = 50;
    const { merged } = applyMerges(board, () => u++);
    expect(merged.map((m) => m.defId)).toEqual(['boundless_edge']);
    expect(board.items).toHaveLength(1);
  });
});
