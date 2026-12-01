import { beforeEach, describe, expect, it } from 'vitest';
import { applyResult, fight, isOver, newRun } from '../src/game/run';
import { MAX_PAST, drawableBoard, loadPastRuns, rememberRun, summarize, winStreak, streakColors, type PastRun } from '../src/game/runHistory';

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

describe('win streak', () => {
  beforeEach(() => store.clear());
  const finished = (id: string, wins: number): PastRun => ({ runId: id, championId: 'brakka', wins, lives: wins >= 10 ? 2 : 0, endedAt: 0, history: [] });

  it('counts won runs in a row, resets on a loss, and counts each run once', () => {
    expect(winStreak()).toBe(0);
    rememberRun(finished('a', 10));
    rememberRun(finished('b', 10));
    rememberRun(finished('b', 10));
    expect(winStreak()).toBe(2);
    rememberRun(finished('c', 7));
    expect(winStreak()).toBe(0);
    rememberRun(finished('d', 10));
    expect(winStreak()).toBe(1);
  });

  it('keeps counting past the runs history keeps', () => {
    for (let i = 0; i < MAX_PAST + 5; i++) rememberRun(finished(`r${i}`, 10));
    expect(loadPastRuns().length).toBe(MAX_PAST);
    expect(winStreak()).toBe(MAX_PAST + 5);
  });

  it('starts from existing history on devices that had runs before the counter', () => {
    store.set('backpack-battler:past-runs:v1', JSON.stringify([finished('x', 10), finished('y', 10), finished('z', 3)]));
    expect(winStreak()).toBe(2);
    rememberRun(finished('w', 10));
    expect(winStreak()).toBe(3);
  });

  it('badge colors get hotter as the streak grows', () => {
    const fills = [1, 2, 3, 5, 10].map((n) => streakColors(n)[0]);
    expect(new Set(fills).size).toBe(5);
  });
});
