import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyResult, buyTo, combineOnto, fight, move, newTutorialRun, reroll, rotate, saveRun, toggleLock, type RunState } from '../src/game/run';
import { STEPS, ackStep, currentStep, tutorialAllows, tutorialOver } from '../src/game/tutorial';
import { ghosts } from '../src/game/ghosts';

const offer = (run: RunState, id: string) => run.shop.findIndex((o) => o.defId === id);
const uidOf = (run: RunState, id: string) => [...run.board.items, ...run.board.bags, ...run.bench].find((i) => i.defId === id)!.uid;
const stepId = (run: RunState) => currentStep(run)?.id;

/** Plays the whole tutorial the way the pointing hand shows. */
function playThrough(onFight?: (won: boolean, round: number) => void): RunState {
  const run = newTutorialRun();
  const doFight = () => {
    expect(tutorialAllows(run, { kind: 'fight' })).toBe(true);
    const setup = fight(run);
    onFight?.(setup.result.winner === 0, run.round);
    applyResult(run, setup);
  };
  // Round 1
  expect(stepId(run)).toBe('buy');
  expect(buyTo(run, offer(run, 'warded_bracer'), { where: 'board', x: 5, y: 1, rot: 0 }).ok).toBe(true);
  expect(stepId(run)).toBe('combine');
  expect(combineOnto(run, uidOf(run, 'warded_bracer'), uidOf(run, 'iron_plate')).ok).toBe(true);
  expect(run.board.items.find((i) => i.defId === 'chain_hauberk')).toMatchObject({ x: 2, y: 1 });
  expect(stepId(run)).toBe('target');
  ackStep(run, 'target');
  expect(stepId(run)).toBe('fight1');
  doFight();
  // Round 2
  expect(run.round).toBe(2);
  expect(stepId(run)).toBe('satchel');
  expect(buyTo(run, offer(run, 'satchel'), { where: 'board', x: 6, y: 1, rot: 0 }).ok).toBe(true);
  expect(stepId(run)).toBe('pouch');
  expect(buyTo(run, offer(run, 'pouch'), { where: 'bench' }).ok).toBe(true);
  expect(stepId(run)).toBe('turn');
  expect(rotate(run, uidOf(run, 'pouch'))).toBe(true);
  expect(stepId(run)).toBe('place-pouch');
  expect(move(run, uidOf(run, 'pouch'), { where: 'board', x: 6, y: 3, rot: 1 })).toBe(true);
  expect(stepId(run)).toBe('lock');
  expect(run.gold).toBe(1);
  toggleLock(run, offer(run, 'ga_sword'));
  expect(stepId(run)).toBe('reroll');
  const swordSlot = offer(run, 'ga_sword');
  expect(reroll(run)).toBe(true);
  expect(run.shop[swordSlot]).toEqual({ defId: 'ga_sword', locked: true });
  expect(stepId(run)).toBe('fight2');
  doFight();
  // Round 3
  expect(stepId(run)).toBe('turn-sword');
  expect(run.shop.find((o) => o.defId === 'ga_sword')?.locked).toBe(true);
  expect(tutorialAllows(run, { kind: 'rotate', defId: 'wooden_sword', where: 'board' })).toBe(true);
  expect(rotate(run, uidOf(run, 'wooden_sword'))).toBe(true);
  expect(stepId(run)).toBe('move');
  // Upright doesn't fit the step: it has to go in sideways.
  expect(tutorialAllows(run, { kind: 'move', defId: 'wooden_sword', to: 'board', x: 6, y: 3, rot: 0 })).toBe(false);
  expect(move(run, uidOf(run, 'wooden_sword'), { where: 'board', x: 6, y: 3, rot: 1 })).toBe(true);
  expect(stepId(run)).toBe('build');
  const r = buyTo(run, offer(run, 'ga_sword'), { combine: uidOf(run, 'chain_hauberk') });
  expect(r).toMatchObject({ ok: true, result: 'angels_bargain' });
  // Fits in the backpack where the Hauberk was (not storage).
  expect(run.board.items.some((i) => i.defId === 'angels_bargain')).toBe(true);
  expect(stepId(run)).toBe('fight3');
  doFight();
  return run;
}

describe('tutorial run', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('walks through every step and wins every scripted fight', () => {
    const results: [number, boolean][] = [];
    const run = playThrough((won, round) => results.push([round, won]));
    expect(results).toEqual([[1, true], [2, true], [3, true]]);
    expect(tutorialOver(run)).toBe(true);
    expect(currentStep(run)).toBeNull();
    expect(run.wins).toBe(3);
  });

  it('is the same every time (fixed seed, shop and opponents)', () => {
    const a = playThrough();
    const b = playThrough();
    expect(a.history.map((h) => [h.enemy, h.duration])).toEqual(b.history.map((h) => [h.enemy, h.duration]));
  });

  it('only allows the current step', () => {
    const run = newTutorialRun();
    expect(tutorialAllows(run, { kind: 'fight' })).toBe(false);
    expect(tutorialAllows(run, { kind: 'reroll' })).toBe(false);
    expect(tutorialAllows(run, { kind: 'buy', defId: 'garnet_shard', to: 'bench' })).toBe(false);
    expect(tutorialAllows(run, { kind: 'buy', defId: 'warded_bracer', to: 'board', x: 2, y: 3, rot: 1 })).toBe(false);
    expect(tutorialAllows(run, { kind: 'buy', defId: 'warded_bracer', to: 'board', x: 5, y: 1, rot: 0 })).toBe(true);
    // Buying straight onto the Iron Plate skips the combine step.
    expect(tutorialAllows(run, { kind: 'buy', defId: 'warded_bracer', to: 'combine', onto: 'iron_plate' })).toBe(true);
    expect(buyTo(run, offer(run, 'warded_bracer'), { combine: uidOf(run, 'iron_plate') }).ok).toBe(true);
    expect(stepId(run)).toBe('target');
  });

  it('never records a ghost and never touches the saved run', () => {
    const record = vi.spyOn(ghosts, 'record');
    const store = new Map<string, string>([['backpack-battler:run:v1', '{"real":1}']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const run = playThrough();
    saveRun(run);
    expect(record).not.toHaveBeenCalled();
    expect(store.get('backpack-battler:run:v1')).toBe('{"real":1}');
    vi.unstubAllGlobals();
  });

  it('every step has a hand to follow', () => {
    for (const s of STEPS) expect(!!(s.tap || (s.from && s.to)), s.id).toBe(true);
  });
});
