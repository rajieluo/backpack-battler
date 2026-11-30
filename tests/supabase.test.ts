import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabaseBackend, toRow } from '../src/game/supabaseStore';
import type { GhostRun } from '../src/game/ghosts';

const board = { bags: [{ defId: 'starter', x: 0, y: 0, rot: 0 }], items: [] } as any;
const run: GhostRun = {
  v: 1, runId: 'r1', championId: 'brakka', source: 'player', build: 'b', createdAt: 1e12, updatedAt: 1e12 + 5,
  rounds: {
    '1': { round: 1, wins: 0, lives: 5, board, won: true },
    '2': { round: 2, wins: 1, lives: 5, board, won: false },
  },
};

describe('supabase rows', () => {
  it('flattens a run into analytics columns', () => {
    const row = toRow(run, 'u1');
    expect(row).toMatchObject({ run_id: 'r1', owner_id: 'u1', champion: 'brakka', rounds_played: 2, last_round: 2, wins: 1, lives: 4, done: false, won: false });
    expect(row.data.ownerId).toBe('u1');
    expect(toRow({ ...run, done: true, finalWins: 10 }, 'u1')).toMatchObject({ wins: 10, won: true });
  });
});

describe('supabase backend', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('signs in anonymously, upserts with the user token, and loads run data', async () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
    const calls: { url: string; init: any }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: any = {}) => {
      calls.push({ url, init });
      if (url.includes('/auth/v1/signup')) return new Response(JSON.stringify({ access_token: 'jwt', refresh_token: 'rt', expires_in: 3600, user: { id: 'u1' } }));
      if (init.method === 'POST') return new Response(null, { status: 201 });
      return new Response(JSON.stringify([{ data: run }]));
    });
    const be = await supabaseBackend({ url: 'https://x.supabase.co', key: 'pk' });
    expect(be.kind).toBe('supabase');
    expect(be.ownerId).toBe('u1');
    await be.save(run);
    const post = calls.find((c) => c.url.includes('/rest/v1/ghost_runs?on_conflict=run_id'))!;
    expect(post.init.headers.Authorization).toBe('Bearer jwt');
    expect(post.init.headers.Prefer).toContain('merge-duplicates');
    expect(JSON.parse(post.init.body).owner_id).toBe('u1');
    expect(await be.load()).toEqual([run]);
    // Session is reused on the next boot (no second sign-up).
    await supabaseBackend({ url: 'https://x.supabase.co', key: 'pk' });
    expect(calls.filter((c) => c.url.includes('signup'))).toHaveLength(1);
  });
});
