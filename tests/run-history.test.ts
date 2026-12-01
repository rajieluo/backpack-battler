import { beforeEach, describe, expect, it } from 'vitest';
import { applyResult, fight, isOver, newRun, winStreak } from '../src/game/run';
import { MAX_PAST, drawableBoard, loadPastRuns, rememberRun, summarize, streakColors } from '../src/game/runHistory';

// Minimal localStorage for the node test environment.
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

describe('run history', () => {
  beforeEach(() => store.clear());

  it('records opponent, record after the fight and both boards every round', () => {
    const run = newRun(7, 'lyra');
    let guard = 0;
    while (!isOver(run) && guard++ < 30) applyResult(run, fight(run, false));
    expect(run.history.length).toBe(run.wins + (5 - run.lives));
    let wins = 0, lives = 5;
    for (const h of run.history) {
      h.won ? wins++ : lives--;
      expect(h.wins).toBe(wins);
      expect(h.lives).toBe(lives);
      expect(h.champions?.[0]).toBe('lyra');
      expect(h.board?.items.length).toBeGreaterThan(0);
      expect(h.enemyBoard?.items.length).toBeGreaterThan(0);
      expect(h.duration).toBeGreaterThan(0);
      // Fight recap: the loser ends on 0 HP.
      expect(h.hp?.[h.won ? 1 : 0]).toBe(0);
      expect(h.maxHp?.[0]).toBeGreaterThan(0);
      expect(h.taken?.[0]).toBeGreaterThanOrEqual(0);
    }
    // Snapshots, not live references: later rounds don't rewrite earlier boards.
    expect(run.history[0].board).not.toBe(run.board);
  });

  it('keeps the last runs on this device, newest first, once per run', () => {
    for (let i = 0; i < MAX_PAST + 3; i++) {
      const run = newRun(100 + i);
      applyResult(run, fight(run, false));
      rememberRun(summarize(run, i));
    }
    const first = loadPastRuns();
    expect(first.length).toBe(MAX_PAST);
    expect(first[0].endedAt).toBe(MAX_PAST + 2);
    rememberRun(first[3]);
    expect(loadPastRuns().length).toBe(MAX_PAST);
    expect(loadPastRuns()[0].runId).toBe(first[3].runId);
  });

  it('leaves out items that no longer exist when drawing an old board', () => {
    const b = drawableBoard({ bags: [], items: [{ uid: 1, defId: 'gone_item', x: 0, y: 0, rot: 0 }, { uid: 2, defId: 'seedstone', x: 1, y: 0, rot: 0 }] });
    expect(b?.items.map((i) => i.defId)).toEqual(['garnet_shard']);
    expect(drawableBoard(undefined)).toBeNull();
  });
});

describe('win streak badge', () => {
  it('badge colors get hotter as the streak grows', () => {
    const fills = [1, 2, 3, 5, 10].map((n) => streakColors(n)[0]);
    expect(new Set(fills).size).toBe(5);
  });
});

describe('win streak this run', () => {
  const rec = (won: boolean) => ({ round: 1, won, enemy: 'x' });
  it('counts fights won in a row, back from the latest, and resets on a loss', () => {
    const run = newRun(1, 'brakka');
    expect(winStreak(run)).toBe(0);
    run.history.push(rec(true), rec(true));
    expect(winStreak(run)).toBe(2);
    run.history.push(rec(false));
    expect(winStreak(run)).toBe(0);
    run.history.push(rec(true), rec(true), rec(true));
    expect(winStreak(run)).toBe(3);
  });
  it('starts fresh every run', () => {
    expect(winStreak(newRun(2, 'lyra'))).toBe(0);
  });
});
