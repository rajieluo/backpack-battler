import { describe, expect, it } from 'vitest';
import { simulate } from '../src/sim/combat';
import { ITEMS, ITEM_BY_ID, CHAMPIONS, RECIPES, priceOf, migrateId } from '../src/data';
import { cellCount, type Board, type Placed } from '../src/game/grid';
import { itemPoolFor } from '../src/game/bot';

// The sim only reads item coordinates, so items can sit anywhere.
const board = (champ: string, extra: string[]): Board => ({
  bags: [],
  items: [...CHAMPIONS[champ].starter, ...extra].map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 4, y: 20, rot: 0 })),
});
const fighter = (champ: string, extra: string[] = [], round = 10) => ({ name: champ, championId: champ, round, board: board(champ, extra) });

const LEGENDARY: Record<string, string> = {
  brakka: 'berserkers_heart',
  lyra: 'starcallers_galaxy',
  pebble: 'worldspine_core',
  wren: 'trappers_snarebow',
  kesh: 'nightfall_kris',
  fizzwick: 'blast_powder_barrel',
  varro: 'hundredfold_scabbard',
  hektor: 'doomsday_array',
};

describe('Legendary items: one per champion', () => {
  it('every champion has exactly one Legendary, locked to it, shop only, 15 gold, a plain 2x3 (Roger)', () => {
    for (const id of Object.keys(CHAMPIONS)) {
      const own = ITEMS.filter((i) => i.rarity === 'Legendary' && i.champion === id);
      expect(own.map((i) => i.id), id).toEqual([LEGENDARY[id]]);
      const d = own[0];
      expect(priceOf(d.id)).toBe(15);
      expect(RECIPES.some((r) => r.result === d.id)).toBe(false);
      expect([d.w, d.h, cellCount(d.id)]).toEqual([2, 3, 6]);
      expect(d.desc).toMatch(/Unique:/);
      // other champions never see it
      for (const other of Object.keys(CHAMPIONS)) if (other !== id) expect(itemPoolFor(other).some((i) => i.id === d.id)).toBe(false);
    }
  });

  it('Heart of Stone became Berserker\'s Heart (old saves and ghosts map over)', () => {
    expect(ITEM_BY_ID.heart_of_stone).toBeUndefined();
    expect(migrateId('heart_of_stone')).toBe('berserkers_heart');
  });

  it("Berserker's Heart: Ironclad Challenge halves armor and MR for 4s, raises attack speed by the armor and MR lost, then gives them back", () => {
    let seen = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = simulate(fighter('brakka', ['berserkers_heart', 'bramble_mail']), fighter('lyra'), seed);
      const on = r.events.find((e) => e.kind === 'berserk' && e.as > 0);
      if (!on || on.kind !== 'berserk') continue;
      const before = r.snapshots.find((s) => s.t >= on.t - 0.1 - 1e-9)!;
      const during = r.snapshots.find((s) => s.t >= on.t + 0.5);
      if (!during) continue; // the fight ended right after
      seen++;
      expect(during.armor[0]).toBeLessThan(before.armor[0] * 0.6);
      expect(during.mr[0]).toBeLessThan(before.mr[0] * 0.6);
      // 0.75% attack speed per point of armor and MR lost
      const lost = before.armor[0] - during.armor[0] + before.mr[0] - during.mr[0];
      expect(on.as).toBeGreaterThan(lost * 0.0075 * 0.8);
      expect(on.as).toBeLessThan(lost * 0.0075 * 1.2);
      const off = r.events.find((e) => e.kind === 'berserk' && e.as === 0 && e.t > on.t);
      if (off) {
        expect(off.t - on.t).toBeLessThanOrEqual(4.05);
        const after = r.snapshots.find((s) => s.t >= off.t)!;
        expect(after.armor[0]).toBeGreaterThanOrEqual(before.armor[0] - 1);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("Starcaller's Galaxy: no head start; Starfall lays 10 spinning stars that each hit once and vanish", () => {
    const plain = simulate(fighter('lyra'), fighter('brakka'), 3);
    expect(plain.snapshots[0].ult[0]).toBe(0);
    let hits = 0, ults = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = simulate(fighter('lyra', ['starcallers_galaxy']), fighter('brakka'), seed);
      expect(r.snapshots[0].ult[0]).toBe(0);
      const us = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
      ults += us.length;
      for (const u of us) expect(u.kind === 'ult' && u.amount).toBe(10);
      hits += r.events.filter((e) => e.kind === 'hit' && e.side === 0 && e.skill === 'Starfall').length;
      // stars spin: the ring is drawn, and never holds more than 10 per galaxy
      const after = r.snapshots.find((s) => us[0] && s.t > us[0].t + 0.2);
      if (after) expect((after.stars ?? []).length).toBeLessThanOrEqual(10 * us.length);
      // centred in the middle 4 of the arena's 4x4 squares
      const full = r.snapshots.find((q) => (q.stars ?? []).length === 10);
      if (full) {
        const cx = full.stars!.reduce((a, q) => a + q[0], 0) / 10, cy = full.stars!.reduce((a, q) => a + q[1], 0) / 10;
        for (const c of [cx, cy]) expect(c > 148 && c < 452).toBe(true);
      }
    }
    expect(ults).toBeGreaterThan(0);
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThanOrEqual(ults * 10);
  });

  it('Worldspine Core: Landslide drops 3 extra boulders at random open spots, on top of Stonewall\'s limit', () => {
    let most = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const r = simulate(fighter('pebble', ['worldspine_core']), fighter('lyra'), seed);
      const ult = r.events.find((e) => e.kind === 'ult' && e.side === 0);
      if (!ult) continue;
      const drops = r.events.filter((e) => e.kind === 'rock' && e.side === 0 && Math.abs(e.t - ult.t) < 1e-6);
      // A Stonewall cast on the same tick drops its own boulder first; leave it out.
      if (r.events.some((e) => e.kind === 'cast' && e.side === 0 && e.skill === 'Stonewall' && Math.abs(e.t - ult.t) < 1e-6)) drops.shift();
      expect(drops).toHaveLength(3);
      // scattered at random open spots: never on top of either champion (Roger: they boxed Pebble in)
      const at = r.snapshots.find((q) => q.t >= ult.t - 1e-9)!;
      for (const d of drops) {
        if (d.kind !== 'rock') continue;
        for (const sd of [0, 1] as const) expect(Math.hypot(at.pos[sd][0] - d.x, at.pos[sd][1] - d.y)).toBeGreaterThan(at.size[sd] + d.r);
      }
      for (const s of r.snapshots) most = Math.max(most, (s.rocks ?? []).filter((k) => k[3] === 0).length);
    }
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(5);
    // without the item, Landslide drops none
    const plain = simulate(fighter('pebble'), fighter('lyra'), 1);
    const u = plain.events.find((e) => e.kind === 'ult' && e.side === 0)!;
    expect(plain.events.some((e) => e.kind === 'rock' && e.t === u.t)).toBe(false);
  });

  it('Worldspine Core: all of Pebble\'s boulders never break from projectiles and still deal Rock Bounce damage', () => {
    let blocks = 0, bounces = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('pebble', ['worldspine_core']), fighter('wren'), seed);
      const ultRocks = new Set(r.events.filter((e) => e.kind === 'rock' && e.side === 0).map((e) => e.kind === 'rock' && e.id));
      for (const e of r.events) {
        if (e.kind === 'rockBlock' && ultRocks.has(e.id)) {
          blocks++;
          expect(e.left).toBe(1); // never chipped
        }
        if (e.kind === 'rockGone' && ultRocks.has(e.id) && e.broke) {
          // only an enemy bounce uses one up: a Rock Bounce hit lands at the same moment
          const hit = r.events.find((h) => h.kind === 'hit' && h.side === 0 && h.skill === 'Rock Bounce' && Math.abs(h.t - e.t) < 1e-6);
          if (hit && hit.kind === 'hit') {
            bounces++;
            const snap = r.snapshots.find((q) => q.t >= e.t - 1e-9)!;
            expect(hit.amount).toBeGreaterThanOrEqual(Math.round(1 + 0.03 * snap.maxHp[0]) - 2);
          }
        }
      }
    }
    expect(blocks).toBeGreaterThan(0);
    expect(bounces).toBeGreaterThan(0);
  });

  it("Trapper's Snarebow: Volley drops a trap; a snare resets Piercing Arrow, which then flies from any range and hits harder", () => {
    let traps = 0, snares = 0, quick = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const r = simulate(fighter('wren', ['trappers_snarebow']), fighter('brakka'), seed);
      const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
      const ts = r.events.filter((e) => e.kind === 'trap' && e.side === 0);
      traps += ts.length;
      // every trap comes with a Volley
      for (const k of ts) expect(ults.some((u) => Math.abs(u.t - k.t) < 1e-6)).toBe(true);
      for (const e of r.events) {
        if (e.kind !== 'snare' || e.side !== 0) continue;
        snares++;
        expect(r.events.some((x) => x.kind === 'reset' && x.side === 0 && x.slot === 0 && Math.abs(x.t - e.t) < 1e-6)).toBe(true);
        const next = r.events.find((c) => c.kind === 'cast' && c.side === 0 && c.t >= e.t - 1e-9);
        if (next && next.kind === 'cast') {
          expect(next.slot).toBe(0);
          if (next.t - e.t < 3) quick++;
        }
      }
    }
    expect(traps).toBeGreaterThan(0);
    expect(snares).toBeGreaterThan(0);
    expect(quick).toBeGreaterThan(snares / 2);
    // no traps without the item, and Quickdraw never lays one
    expect(simulate(fighter('wren'), fighter('brakka'), 1).events.some((e) => e.kind === 'trap')).toBe(false);
  });

  it('Nightfall Kris: Veil Flurry resets both skills, and Shadowstep is cast again soon after', () => {
    let resets = 0, quick = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = simulate(fighter('kesh', ['nightfall_kris']), fighter('wren'), seed);
      for (const e of r.events) {
        if (e.kind !== 'reset' || e.side !== 0) continue;
        resets++;
        expect(e.slot).toBe(0);
        // both cooldowns are back to 0 right after the reset (unless a skill was cast that same tick)
        const snap = r.snapshots.find((s) => s.t >= e.t - 1e-9)!;
        const castNow = r.events.some((c) => c.kind === 'cast' && c.side === 0 && Math.abs(c.t - e.t) < 1e-6);
        if (!castNow) expect(snap.cd[0]).toEqual([0, 0]);
        const next = r.events.find((c) => c.kind === 'cast' && c.side === 0 && c.t > e.t + 1e-6);
        if (next && next.kind === 'cast' && next.slot === 0 && next.t - e.t < 3) quick++;
        // the reset Shadowstep costs no mana
        if (next && next.kind === 'cast' && next.slot === 0) {
          const i = r.snapshots.findIndex((q) => q.t >= next.t - 1e-9);
          if (i > 0) expect(r.snapshots[i].mana[0]).toBeGreaterThanOrEqual(r.snapshots[i - 1].mana[0]);
        }
      }
    }
    expect(resets).toBeGreaterThan(0);
    expect(quick).toBeGreaterThan(0);
  });
});

describe('Legendary test runs (?legendary)', () => {
  it('start with the champion\'s Legendary in storage, marked as a test run', async () => {
    const { newRun } = await import('../src/game/run');
    for (const id of Object.keys(CHAMPIONS)) {
      const run = newRun(7, id, { legendary: true });
      expect(run.test).toBe(true);
      expect(run.bench.map((b) => b.defId)).toEqual([LEGENDARY[id], 'satchel']);
      expect(newRun(7, id).bench).toHaveLength(0);
    }
  });
});
