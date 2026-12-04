import { beforeEach, describe, expect, it } from 'vitest';
import { rememberRun, type PastRun } from '../src/game/runHistory';
import { avgWins, champStats, loadStats, recordRunStats } from '../src/game/playerStats';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

let n = 0;
const run = (championId: string, wins: number, lives = wins >= 10 ? 3 : 0): PastRun =>
  ({ runId: `r${n++}`, championId, wins, lives, endedAt: n, history: [] });

describe('player stats', () => {
  beforeEach(() => store.clear());

  it('totals fights, runs, average and best per champion', () => {
    rememberRun(run('lyra', 4));
    rememberRun(run('lyra', 7, 0));
    rememberRun(run('lyra', 10, 2));
    const s = champStats(loadStats(), 'lyra');
    expect(s).toMatchObject({ runs: 3, fightWins: 21, fightLosses: 13, bestRun: 10, perfectRuns: 1 });
    expect(avgWins(s)).toBe(7);
    expect(champStats(loadStats(), 'kesh').runs).toBe(0);
  });

  it('counts 10-win runs in a row across champions and resets on a short run', () => {
    for (const r of [run('wren', 10), run('kesh', 10), run('brakka', 10), run('wren', 6), run('lyra', 10)]) rememberRun(r);
    const s = loadStats();
    expect(s.streak).toBe(1);
    expect(s.bestStreak).toBe(3);
  });

  it('never counts the same run twice', () => {
    const r = run('pebble', 10);
    rememberRun(r);
    recordRunStats(r);
    expect(champStats(loadStats(), 'pebble').runs).toBe(1);
    expect(loadStats().streak).toBe(1);
  });

  it('starts from the past runs already on the device, and keeps counting past the 10 kept runs', () => {
    // Past runs saved before stats existed (newest first, like the real list).
    store.set('backpack-battler:past-runs:v1', JSON.stringify([run('kesh', 10), run('kesh', 10), run('kesh', 3)]));
    const s = loadStats();
    expect(champStats(s, 'kesh')).toMatchObject({ runs: 3, fightWins: 23, perfectRuns: 2 });
    expect(s.streak).toBe(2);
    for (let i = 0; i < 15; i++) rememberRun(run('kesh', 1));
    expect(champStats(loadStats(), 'kesh').runs).toBe(18);
  });
});
