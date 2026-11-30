import { describe, expect, it } from 'vitest';
import { computeStats, simulate, type FighterInput } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA } from '../src/data';
import type { Board } from '../src/game/grid';

const fighter = (board: Board, round = 1): FighterInput => ({ name: 'x', championId: 'brakka', round, board });
const bag = { uid: 1, defId: 'backpack', x: 2, y: 1, rot: 0 as const };

describe('combat', () => {
  it('is deterministic for the same boards and seed', () => {
    const a = botBoard(5, 11).board;
    const b = botBoard(5, 22).board;
    const r1 = simulate(fighter(a, 5), fighter(b, 5), 42);
    const r2 = simulate(fighter(a, 5), fighter(b, 5), 42);
    expect(r1).toEqual(r2);
  });

  it('always ends by the time limit', () => {
    const empty: Board = { bags: [bag], items: [] };
    const r = simulate(fighter(empty), fighter(empty), 1);
    expect(r.duration).toBeLessThanOrEqual(60);
    // Fatigue alone eventually kills both; someone is declared the winner.
    expect([0, 1]).toContain(r.winner);
  });

  it('a sword beats an empty backpack', () => {
    const armed: Board = { bags: [bag], items: [{ uid: 2, defId: 'wooden_sword', x: 2, y: 1, rot: 0 }] };
    const empty: Board = { bags: [bag], items: [] };
    expect(simulate(fighter(armed), fighter(empty), 7).winner).toBe(0);
    expect(simulate(fighter(empty), fighter(armed), 7).winner).toBe(1);
  });

  it('Iron Plate adds armor (with Brakka +20%) on top of base armor', () => {
    const plated: Board = { bags: [bag], items: [{ uid: 2, defId: 'iron_plate', x: 2, y: 1, rot: 0 }] };
    const r = simulate(fighter(plated), fighter({ bags: [bag], items: [] }), 3);
    expect(r.snapshots[0].armor[0]).toBe(36); // 10 base + 22 * 1.2, rounded
  });

  it('items add stats: whetstone gives adjacent Weapons attack damage', () => {
    const sword = { uid: 2, defId: 'wooden_sword', x: 2, y: 1, rot: 0 as const };
    const stone = { uid: 3, defId: 'whetstone', x: 3, y: 1, rot: 0 as const };
    const far = { uid: 3, defId: 'whetstone', x: 5, y: 3, rot: 0 as const };
    expect(computeStats('brakka', 1, { bags: [bag], items: [sword] }).ad).toBe(5 + 8);
    expect(computeStats('brakka', 1, { bags: [bag], items: [sword, stone] }).ad).toBe(5 + 8 + 3);
    expect(computeStats('brakka', 1, { bags: [bag], items: [sword, far] }).ad).toBe(5 + 8);
  });

  it('basic attacks deal attack damage; skills alternate and need mana and cooldown', () => {
    const sword: Board = { bags: [bag], items: [{ uid: 2, defId: 'wooden_sword', x: 2, y: 1, rot: 0 }] };
    const r = simulate(fighter(sword), fighter({ bags: [bag], items: [] }), 5);
    const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill);
    for (const h of autos) if (h.kind === 'hit' && !h.crit) expect(h.amount).toBe(Math.round(13 * (BRAKKA.auto?.adRatio ?? 1)));
    const casts = r.events.filter((e) => e.kind === 'cast' && e.side === 0);
    expect(casts.length).toBeGreaterThan(1);
    casts.forEach((c, i) => c.kind === 'cast' && expect(c.slot).toBe(i % 2));
    // Brakka starts with 20 mana and makes 8/s: Shield Bash (30) can't go before ~1.25s.
    expect(casts[0].t).toBeGreaterThanOrEqual(1.2);
    // The same skill never comes back before its cooldown.
    const bashes = casts.filter((c) => c.kind === 'cast' && c.slot === 0);
    for (let i = 1; i < bashes.length; i++) expect(bashes[i].t - bashes[i - 1].t).toBeGreaterThanOrEqual(5 - 1e-9);
  });

  it('starting mana from items lets the first skill go sooner', () => {
    const wand: Board = { bags: [bag], items: [{ uid: 2, defId: 'blasting_wand', x: 2, y: 1, rot: 0 }] };
    const r = simulate(fighter(wand), fighter({ bags: [bag], items: [] }), 5);
    // 20 + 20 mana >= 30, so the wand side has Shield Bash ready from the start
    // and casts the moment the balls come into range, before the other side can.
    expect(r.snapshots[0].mana[0]).toBe(40);
    const casts = r.events.filter((e) => e.kind === 'cast');
    expect(casts[0].side).toBe(0);
  });

  it('bots get stronger boards in later rounds', () => {
    const early = botBoard(1, 9).board.items.length;
    const late = botBoard(10, 9).board.items.length;
    expect(late).toBeGreaterThan(early);
  });
});
