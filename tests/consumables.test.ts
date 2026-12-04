import { describe, expect, it } from 'vitest';
import { applyResult, fight, move, newRun } from '../src/game/run';
import { ITEM_BY_ID, isConsumable } from '../src/data';
import { findSpot } from '../src/game/grid';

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
});
