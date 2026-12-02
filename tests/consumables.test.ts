import { describe, expect, it } from 'vitest';
import { applyResult, fight, move, newRun, savedAfterFight } from '../src/game/run';
import { ITEMS, ITEM_BY_ID, isConsumable } from '../src/data';
import { findSpot } from '../src/game/grid';

/** A fresh Pebble run with an Apple placed on the board (Pebble no longer starts with one). */
const runWith = (id: string, champ = 'pebble') => {
  const run = newRun(5, champ);
  const spot = findSpot(run.board, id)!;
  run.board.items.push({ ...spot, uid: 999 });
  return run;
};
const runWithApple = () => runWith('apple');
/** Every Potion/Food item in the game, so a new consumable is covered automatically. */
const CONSUMABLES = ITEMS.filter((d) => isConsumable(d.id)).map((d) => d.id);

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

  it('covers every consumable: Healing Draught, Apple and Stamina Tonic', () => {
    expect(CONSUMABLES.sort()).toEqual(['apple', 'health_potion', 'stamina_tonic']);
    for (const id of CONSUMABLES) expect(ITEM_BY_ID[id].desc).toContain('Consumable');
  });

  for (const champ of ['brakka', 'lyra', 'pebble', 'wren', 'kesh'])
    it(`each consumable is used up after a fight (${champ})`, () => {
      for (const id of ['apple', 'health_potion', 'stamina_tonic']) {
        const run = runWith(id, champ);
        const setup = fight(run, false);
        expect(setup.playerBoard.items.map((i) => i.defId)).toContain(id);
        applyResult(run, setup);
        expect(run.board.items.map((i) => i.defId)).not.toContain(id);
      }
    });

  it('leaving mid-fight still uses them up: the run is saved as it is after the fight', () => {
    for (const id of CONSUMABLES) {
      const run = runWith(id);
      const setup = fight(run, false);
      const saved = savedAfterFight(run, setup);
      // The fight's result already counts in the save, and the live run is untouched until the fight ends.
      expect(saved.board.items.map((i) => i.defId)).not.toContain(id);
      expect(saved.round).toBe(2);
      expect(saved.wins + (5 - saved.lives)).toBe(1);
      expect(run.board.items.map((i) => i.defId)).toContain(id);
      expect(run.round).toBe(1);
      // Watching the fight to the end lands on the same state.
      applyResult(run, setup, { record: false });
      expect(JSON.stringify(run)).toBe(JSON.stringify(saved));
    }
  });

  it('buffed values: Apple +2 regen, Healing Draught heals 35', () => {
    expect(ITEM_BY_ID.apple.stats?.regen).toBe(2);
    expect(ITEM_BY_ID.health_potion.lowHpHeal?.amount).toBe(35);
  });
});
