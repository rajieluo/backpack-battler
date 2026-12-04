import { describe, expect, it } from 'vitest';
import { applyResult, fight, move, newRun } from '../src/game/run';
import { ITEM_BY_ID, isConsumable } from '../src/data';
import { findSpot } from '../src/game/grid';
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';

/** A fresh Pebble run with an Apple placed on the board (Pebble no longer starts with one). */
const runWithApple = () => {
  const run = newRun(5, 'pebble');
  const spot = findSpot(run.board, 'apple')!;
  run.board.items.push({ ...spot, uid: 999 });
  return run;
};

describe('consumables', () => {
  it('Potion and Food items are consumables, others are not', () => {
    expect(['apple', 'health_potion', 'stamina_tonic'].every(isConsumable)).toBe(true);
    expect(isConsumable('garnet_shard')).toBe(false);
    expect(isConsumable('wooden_sword')).toBe(false);
  });

  it('are used up by the fight they were on the board for', () => {
    const run = runWithApple();
    expect(run.board.items.map((i) => i.defId)).toContain('apple');
    const setup = fight(run, false);
    expect(setup.playerBoard.items.map((i) => i.defId)).toContain('apple');
    applyResult(run, setup);
    const ids = run.board.items.map((i) => i.defId);
    expect(ids).not.toContain('apple');
    expect(ids).toContain('garnet_shard');
    // The round history still shows the board as it was fought.
    expect(run.history[0].board!.items.map((i) => i.defId)).toContain('apple');
  });

  it('stay in storage untouched', () => {
    const run = runWithApple();
    const apple = run.board.items.find((i) => i.defId === 'apple')!;
    expect(move(run, apple.uid, { where: 'bench' })).toBe(true);
    applyResult(run, fight(run, false));
    expect(run.bench.map((i) => i.defId)).toContain('apple');
  });

  it('buffed values: Apple +2 regen, Healing Draught heals 45', () => {
    expect(ITEM_BY_ID.apple.stats?.regen).toBe(2);
    expect(ITEM_BY_ID.health_potion.lowHpHeal?.amount).toBe(45);
  });

  it('Healing Draught fires once, only when its holder drops to 30% HP or below', () => {
    expect(ITEM_BY_ID.health_potion.lowHpHeal?.threshold).toBe(0.3);
    let fired = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const board = botBoard(1, seed).board;
      const spot = findSpot(board, 'health_potion');
      if (!spot) continue;
      const uid = 9999;
      board.items.push({ ...spot, uid });
      const foe = botBoard(9, seed + 100).board;
      const r = simulate({ name: 'a', championId: 'brakka', round: 1, board }, { name: 'b', championId: 'brakka', round: 9, board: foe }, seed);
      const heals = r.events.filter((e) => e.kind === 'heal' && e.side === 0 && e.uid === uid);
      expect(heals.length).toBeLessThanOrEqual(1);
      if (!heals.length) continue;
      fired++;
      // Snapshots are taken at the end of each tick, so the one on the heal's tick already includes it.
      const h = heals[0];
      if (h.kind !== 'heal') throw new Error();
      const j = r.snapshots.findIndex((s) => s.t === h.t);
      expect(j).toBeGreaterThan(1);
      expect((r.snapshots[j].hp[0] - h.amount) / r.snapshots[j].maxHp[0]).toBeLessThanOrEqual(0.31);
      // It doesn't fire late: two ticks earlier the holder was still above 30%.
      expect(r.snapshots[j - 2].hp[0] / r.snapshots[j - 2].maxHp[0]).toBeGreaterThan(0.3);
    }
    expect(fired).toBeGreaterThan(0);
  });
});
