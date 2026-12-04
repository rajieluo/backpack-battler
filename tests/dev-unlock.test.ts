import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAMPION_LIST, UNRELEASED, devCodeHash, isReleased } from '../src/data';
import { isUnlocked, playableChampions, tryDevCode } from '../src/game/devUnlock';
import { GhostPool, type GhostRun } from '../src/game/ghosts';
import { newRun } from '../src/game/run';
import { botChampion } from '../src/game/bot';

const store: Record<string, string> = {};
// Pretend Varrie is unreleased with the code "testcode" (Hektor isn't in every build yet).
const ID = 'varro';

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  UNRELEASED[ID] = devCodeHash('testcode');
});
afterEach(() => { delete UNRELEASED[ID]; vi.unstubAllGlobals(); });

const ghost = (championId: string, round: number): GhostRun => {
  const r = newRun(5, championId);
  return {
    v: 1, runId: `g-${championId}-${Math.random()}`, championId, source: 'player', build: 'test',
    createdAt: 1, updatedAt: 1, ownerId: null,
    rounds: { [round]: { round, wins: 0, lives: 5, board: structuredClone(r.board) } },
  };
};

describe('dev unlock for unreleased champions', () => {
  it('Hektor is unreleased; codes ignore case and outer spaces', () => {
    expect(isReleased('hektor')).toBe(false);
    expect(devCodeHash(' TestCode ')).toBe(devCodeHash('testcode'));
    expect(devCodeHash('testcode2')).not.toBe(devCodeHash('testcode'));
  });

  it('hides an unreleased champion until its code is entered, and the code toggles it', () => {
    expect(playableChampions().some((c) => c.id === ID)).toBe(false);
    expect(tryDevCode('Roger')).toBeNull();
    expect(tryDevCode('TestCode')).toMatchObject({ championId: ID, unlocked: true });
    expect(isUnlocked(ID)).toBe(true);
    expect(playableChampions().some((c) => c.id === ID)).toBe(true);
    expect(tryDevCode('testcode')).toMatchObject({ championId: ID, unlocked: false });
    expect(isUnlocked(ID)).toBe(false);
  });

  it('keeps unreleased ghosts out of the pool unless this device unlocked the champion', async () => {
    const pool = new GhostPool();
    const dev = ghost(ID, 1), normal = ghost('brakka', 1);
    await pool.use({ kind: 'memory', load: async () => [dev, normal], save: async () => {} });
    const run = newRun(9, 'brakka');
    expect(pool.matchup(run).ghosts.map((g) => g.runId)).toEqual([normal.runId]);
    tryDevCode('testcode');
    expect(pool.matchup(run).ghosts.map((g) => g.runId).sort()).toEqual([dev.runId, normal.runId].sort());
  });

  it('released champions are unaffected and bots only play released champions', () => {
    for (const c of CHAMPION_LIST) if (c.id !== ID && !(c.id in UNRELEASED)) expect(isUnlocked(c.id)).toBe(true);
    // Hektor (once he's in the build) is never a bot.
    for (let s = 0; s < 300; s++) expect(botChampion(s)).not.toBe('hektor');
  });
});
