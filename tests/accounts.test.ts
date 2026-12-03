import { afterEach, describe, expect, it, vi } from 'vitest';
import { ghostFromPastRun, supabaseAccounts, usernameEmail, usernameProblem, lastLives } from '../src/game/accounts';
import { AnonAuth } from '../src/game/supabaseStore';
import { beatsProfile, challengeOpponent, newChallenge } from '../src/game/challenge';
import { fight, applyResult, newRun, saveRun, loadRun, loadChallengeRun } from '../src/game/run';
import { ghosts } from '../src/game/ghosts';
import type { GhostRun } from '../src/game/ghosts';
import type { PastRun } from '../src/game/runHistory';

const board = (bag = 'backpack') => ({ bags: [{ defId: bag, x: 0, y: 0, rot: 0 }], items: [] }) as any;
const ghostRun = (id: string, champ: string, rounds: number, finalWins: number): GhostRun => ({
  v: 1, runId: id, championId: champ, source: 'player', build: 'b', createdAt: 1, updatedAt: 1, done: true, finalWins,
  rounds: Object.fromEntries(Array.from({ length: rounds }, (_, i) => [String(i + 1), { round: i + 1, wins: 0, lives: 5, board: board(), won: true }])),
});

function memStorage() {
  const store: Record<string, string> = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  return store;
}
afterEach(() => vi.unstubAllGlobals());

describe('usernames', () => {
  it('needs 3+ letters or numbers and maps case-insensitively to one placeholder email', () => {
    expect(usernameProblem('ab')).toBeTruthy();
    expect(usernameProblem('Roger')).toBeNull();
    expect(usernameEmail('Roger  P')).toBe(usernameEmail('roger p'));
    expect(usernameEmail('Roger')).toMatch(/^u[0-9a-f]+@/);
  });
});

describe('saving a past run as a ghost', () => {
  it('rebuilds every round with the record going into the fight', () => {
    const past: PastRun = {
      runId: 'r1', championId: 'brakka', wins: 1, lives: 4, endedAt: 5,
      history: [
        { round: 1, won: true, enemy: 'x', wins: 1, lives: 5, board: board() },
        { round: 2, won: false, enemy: 'y', wins: 1, lives: 4, board: board() },
        { round: 3, won: false, enemy: 'z' }, // old save without a board: left out
      ],
    };
    const g = ghostFromPastRun(past, 'u1', 'Roger')!;
    expect(Object.keys(g.rounds)).toEqual(['1', '2']);
    expect(g.rounds['1']).toMatchObject({ wins: 0, lives: 5, won: true });
    expect(g.rounds['2']).toMatchObject({ wins: 1, lives: 5, won: false });
    expect(g).toMatchObject({ done: true, finalWins: 1, ownerId: 'u1', playerName: 'Roger' });
    expect(lastLives(g)).toBe(4);
    expect(ghostFromPastRun({ ...past, history: [] })).toBeNull();
  });
});

describe('Beat my profile', () => {
  const runs = [ghostRun('a', 'brakka', 10, 10), ghostRun('b', 'lyra', 6, 3), ghostRun('c', 'wren', 3, 1)];
  const c = newChallenge('owner', 'Roger', runs);

  it('targets the average wins of the saved runs', () => {
    expect(c.target).toBe(4.7);
    expect(beatsProfile(c, 5)).toBe(true);
    expect(beatsProfile(c, 4)).toBe(false);
  });

  it('picks one of the runs that reached the round, never the same one twice in a row', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const o = challengeOpponent(c, seed, 2)!;
      seen.add(o.runId);
      expect(challengeOpponent(c, seed, 2, o.runId)!.runId).not.toBe(o.runId);
    }
    expect(seen).toEqual(new Set(['a', 'b', 'c']));
    // Round 7: only run a got that far, even if it was last round's opponent.
    for (let seed = 1; seed < 20; seed++) expect(challengeOpponent(c, seed, 7, 'a')!.runId).toBe('a');
  });

  it('falls back to the deepest run when every run ended earlier', () => {
    const short = newChallenge('o', 'R', [ghostRun('x', 'brakka', 4, 2), ghostRun('y', 'lyra', 2, 1)]);
    const o = challengeOpponent(short, 3, 9)!;
    expect(o.runId).toBe('x');
  });

  it('challenge runs fight the profile, stay out of the ghost pool and keep their own save slot', () => {
    memStorage();
    const normal = newRun(1, 'brakka');
    saveRun(normal);
    const run = newRun(2, 'lyra');
    run.challenge = c;
    const record = vi.spyOn(ghosts, 'record');
    const setup = fight(run);
    expect(setup.enemySource).toBe('ghost');
    expect(['a', 'b', 'c']).toContain(setup.ghost!.runId);
    expect(setup.enemyName).toBe('Roger');
    applyResult(run, setup);
    expect(record).not.toHaveBeenCalled();
    saveRun(run);
    expect(loadRun()!.seed).toBe(1);
    expect(loadChallengeRun()!.challenge!.ownerName).toBe('Roger');
    // Finishing the challenge clears only its slot.
    run.lives = 0;
    saveRun(run);
    expect(loadChallengeRun()).toBeNull();
    expect(loadRun()!.seed).toBe(1);
  });
});

describe('supabase accounts', () => {
  it('registers by claiming the name, then upgrading the same anonymous user', async () => {
    memStorage();
    const calls: { url: string; init: any }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: any = {}) => {
      calls.push({ url, init });
      if (url.includes('/auth/v1/signup') || url.includes('grant_type=refresh_token')) return new Response(JSON.stringify({ access_token: 'jwt', refresh_token: 'rt', expires_in: 3600, user: { id: 'u1' } }));
      if (url.includes('/rest/v1/profiles?select')) return new Response('[]');
      return new Response(null, { status: 204 });
    });
    const cfg = { url: 'https://x.supabase.co', key: 'pk' };
    const svc = supabaseAccounts(cfg, new AnonAuth(cfg));
    const p = await svc.register('Roger', 'secret1');
    expect(p).toEqual({ id: 'u1', username: 'Roger' });
    const claim = calls.find((c) => c.url.endsWith('/rest/v1/profiles') && c.init.method === 'POST')!;
    expect(JSON.parse(claim.init.body)).toEqual({ id: 'u1', username: 'Roger' });
    const puts = calls.filter((c) => c.url.endsWith('/auth/v1/user'));
    expect(puts.map((c) => Object.keys(JSON.parse(c.init.body)))).toEqual([['email'], ['password']]);
    expect(JSON.parse(puts[0].init.body).email).toBe(usernameEmail('Roger'));
  });

  it('gives the name back and says so when the upgrade fails', async () => {
    memStorage();
    const calls: { url: string; init: any }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: any = {}) => {
      calls.push({ url, init });
      if (url.includes('/auth/v1/signup')) return new Response(JSON.stringify({ access_token: 'jwt', refresh_token: 'rt', expires_in: 3600, user: { id: 'u2' } }));
      if (url.includes('/rest/v1/profiles?select')) return new Response('[]');
      if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ error_code: 'email_exists' }), { status: 422 });
      return new Response(null, { status: 204 });
    });
    const cfg = { url: 'https://x.supabase.co', key: 'pk' };
    const svc = supabaseAccounts(cfg, new AnonAuth(cfg));
    await expect(svc.register('Roger', 'secret1')).rejects.toThrow('That name is taken.');
    expect(calls.some((c) => c.init.method === 'DELETE' && c.url.includes('profiles?id=eq.u2'))).toBe(true);
  });
});
