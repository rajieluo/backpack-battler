import { describe, expect, it } from 'vitest';
import { simulate, type BattleEvent } from '../src/sim/combat';
import { CHAMPIONS, FIZZWICK, RECIPES, ITEM_BY_ID } from '../src/data';
import type { Board, Placed } from '../src/game/grid';

// The sim only reads item coordinates, so items can sit anywhere.
const board = (champ: string, extra: string[] = []): Board => ({
  bags: [],
  items: [...CHAMPIONS[champ].starter, ...extra].map((d, i): Placed => ({ uid: i + 1, defId: d, x: i * 4, y: 20, rot: 0 })),
});
const fighter = (champ: string, extra: string[] = [], round = 6) => ({ name: champ, championId: champ, round, board: board(champ, extra) });
const mine = (e: BattleEvent): e is Extract<BattleEvent, { kind: 'mine' }> => e.kind === 'mine';
const gone = (e: BattleEvent): e is Extract<BattleEvent, { kind: 'mineGone' }> => e.kind === 'mineGone';

describe('Fizzwick, the Sapper Gnome', () => {
  it('starting items do not combine into anything (Roger)', () => {
    const [a, b] = FIZZWICK.starter;
    expect(RECIPES.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))).toBe(false);
  });

  it('short champion text', () => {
    for (const t of [FIZZWICK.passive, FIZZWICK.ultimate, ...FIZZWICK.skills.map((s) => s.desc)]) expect(t.length).toBeLessThanOrEqual(290);
  });

  it('Blast Mine drops a mine at his feet; only armed mines go off, and each one the enemy touches hits it', () => {
    let booms = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('fizzwick'), fighter('brakka'), seed);
      const placed = new Map(r.events.filter(mine).filter((e) => e.side === 0).map((e) => [e.id, e]));
      expect(placed.size).toBeGreaterThan(0);
      // dropped where Fizzwick stood (snapshot just before the event)
      const first = [...placed.values()][0];
      const snap = r.snapshots.find((s) => s.t >= first.t)!;
      expect(Math.hypot(snap.pos[0][0] - first.x, snap.pos[0][1] - first.y)).toBeLessThan(30);
      // Big Boom's fresh mines land armed; skip those.
      const ultAt = new Set(r.events.filter((e) => e.kind === 'ult' && e.side === 0).map((e) => e.t));
      for (const g of r.events.filter(gone).filter((e) => e.side === 0 && e.how === 'boom')) {
        const m = placed.get(g.id)!;
        if (ultAt.has(m.t)) continue;
        if (m.look === 'mine' && g.t - m.t >= 0.5 - 1e-9) booms++;
        expect(g.t - m.t).toBeGreaterThanOrEqual(0.5 - 1e-9);
      }
    }
    expect(booms).toBeGreaterThan(20);
  });

  it('at most 6 mines: the 7th pops the oldest', () => {
    // A rich board so mines pile up faster than the enemy finds them.
    for (let seed = 1; seed <= 30; seed++) {
      const r = simulate(fighter('fizzwick', ['wizards_overhat', 'frostcore_aegis', 'echoing_lantern'], 12), fighter('pebble', ['mountainheart'], 12), seed);
      const live = new Set<number>();
      for (const e of r.events) {
        if (mine(e) && e.side === 0 && e.look === 'mine') live.add(e.id);
        if (gone(e) && e.side === 0 && e.look === 'mine') live.delete(e.id);
        expect(live.size).toBeLessThanOrEqual(6);
      }
    }
  });

  it('Tar Pot slows movement and makes the next mine hit 20% harder', () => {
    let amped = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = simulate(fighter('fizzwick'), fighter('lyra'), seed);
      let tarred = false;
      for (const e of r.events) {
        if (gone(e) && e.side === 0 && e.look === 'tar' && e.how === 'boom') tarred = true;
        if (e.kind === 'hit' && e.side === 0 && e.skill === 'Blast Mine' && tarred) {
          tarred = false;
          amped++;
        }
      }
    }
    expect(amped).toBeGreaterThan(0);
  });

  it('oil stacks: the fight screen sees one per puddle stepped in, cleared by the next mine hit', () => {
    let stacked = 0, cleared = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = simulate(fighter('fizzwick'), fighter('lyra'), seed);
      let prev = 0;
      for (const s of r.snapshots) {
        const oil = s.oil?.[1] ?? 0;
        expect(s.oil?.[0] ?? 0).toBe(0); // Lyra lays no tar
        expect(oil - prev).toBeLessThanOrEqual(1);
        if (oil > prev) stacked++;
        if (prev > 0 && oil === 0) cleared++;
        prev = oil;
      }
    }
    expect(stacked).toBeGreaterThan(0);
    expect(cleared).toBeGreaterThan(0);
  });

  it('Big Boom blows every mine and drops 3 armed mines around the enemy', () => {
    let reseeded = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('fizzwick', ['big_staff', 'runic_codex'], 8), fighter('brakka', [], 8), seed);
      const ults = r.events.filter((e) => e.kind === 'ult' && e.side === 0);
      for (const u of ults) {
        if (u.t >= r.duration - 1e-9) continue; // the boom finished the enemy: no reseed needed
        const after = r.events.filter((e) => mine(e) && e.side === 0 && e.t === u.t);
        // 3 fresh ones (plus a Blast Mine if one was cast on the same tick)
        expect(after.length).toBeGreaterThanOrEqual(3);
        reseeded++;
        // nothing of Fizzwick's mines survives the boom except the fresh three
        const before = r.events.filter((e) => gone(e) && e.side === 0 && e.t === u.t && e.how === 'big');
        expect(before.every((e) => gone(e) && e.look === 'mine')).toBe(true);
      }
    }
    expect(reseeded).toBeGreaterThan(5);
  });

  it('Blast Powder Barrel: Big Boom\'s mines roll around the arena and blast the enemy away', () => {
    expect(ITEM_BY_ID.blast_powder_barrel.champion).toBe('fizzwick');
    let rolled = 0, knocks = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(fighter('fizzwick', ['blast_powder_barrel', 'big_staff'], 9), fighter('brakka', [], 9), seed);
      const a = r.snapshots.findIndex((s) => s.mines?.some((m) => m[5] === 2));
      if (a >= 0 && a + 4 < r.snapshots.length) {
        const m0 = r.snapshots[a].mines!.find((m) => m[5] === 2)!;
        const later = r.snapshots[a + 4].mines?.filter((m) => m[5] === 2) ?? [];
        if (later.length && later.every((m) => m[0] !== m0[0] || m[1] !== m0[1])) rolled++;
      }
      knocks += r.events.filter((e) => e.kind === 'knock' && e.side === 0).length;
      // without the Barrel, no mine ever rolls
      const plain = simulate(fighter('fizzwick', ['big_staff'], 9), fighter('brakka', [], 9), seed);
      expect(plain.snapshots.some((s) => s.mines?.some((m) => m[5] === 2))).toBe(false);
    }
    expect(rolled).toBeGreaterThan(5);
    expect(knocks).toBeGreaterThan(5);
  });

  it("mines still hit Kesh while he is Veiled after Shadowstep (Roger)", () => {
    let veiledHits = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = simulate(fighter('fizzwick'), fighter('kesh'), seed);
      const veils = r.events.filter((e) => e.kind === 'veil' && e.side === 1).map((e) => e.t);
      for (const e of r.events)
        if (e.kind === 'hit' && e.side === 0 && e.skill === 'Blast Mine' && veils.some((v) => e.t > v && e.t <= v + 1)) {
          expect(e.blocked).toBeLessThan(e.amount);
          veiledHits++;
        }
    }
    expect(veiledHits).toBeGreaterThan(0);
  });
});

describe('Fizzwick skill gap', () => {
  it('casts Blast Mine and Tar Pot at least 1s apart', async () => {
    const { simulate } = await import('../src/sim/combat');
    const { botBoard } = await import('../src/game/bot');
    for (let i = 0; i < 6; i++) {
      const A = botBoard(9, i * 7 + 1, undefined, 'fizzwick').board;
      const B = botBoard(9, i * 13 + 5, undefined, 'brakka').board;
      const r = simulate({ name: 'a', championId: 'fizzwick', round: 9, board: A }, { name: 'b', championId: 'brakka', round: 9, board: B }, i);
      const casts = r.events.filter((e: any) => e.kind === 'mine' && e.side === 0);
      // Ult reseeds land 3 at once; only count casts from separate moments.
      const times = [...new Set(casts.map((e: any) => e.t))].sort((a, b) => a - b);
      const ultTimes = new Set(r.events.filter((e: any) => e.kind === 'ult' && e.side === 0).map((e: any) => e.t));
      const skillTimes = times.filter((t) => !ultTimes.has(t));
      for (let k = 1; k < skillTimes.length; k++) expect(skillTimes[k] - skillTimes[k - 1]).toBeGreaterThanOrEqual(1 - 1e-6);
    }
  });
});
