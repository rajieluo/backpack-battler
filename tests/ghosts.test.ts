import { describe, expect, it } from 'vitest';
import { GhostPool, GAME_BUILD, restoreBoard, type GhostRun } from '../src/game/ghosts';
import { applyResult, fight, newRun } from '../src/game/run';
import { canPlaceItem } from '../src/game/grid';

const ghostOf = (r: ReturnType<typeof newRun>, round: number, extra: Partial<GhostRun> = {}): GhostRun => ({
  v: 1, runId: `g-${round}-${Math.random()}`, championId: r.championId, source: 'player', build: 'test',
  createdAt: 1, updatedAt: 1, ownerId: null,
  rounds: { [round]: { round, wins: 0, lives: 5, board: structuredClone(r.board) } }, ...extra,
});

describe('ghosts (async PvP)', () => {
  it('ignores runs recorded before the pool was reset (old item sizes)', async () => {
    const run = newRun(3);
    const old = { ...ghostOf(run, 1), build: '2026-11-30' };
    const cur = { ...ghostOf(run, 1), build: GAME_BUILD };
    const pool = new GhostPool();
    await pool.use({ kind: 'memory', load: async () => [old, cur], save: async () => {} });
    expect(pool.all().map((r) => r.runId)).toEqual([cur.runId]);
  });

  it('records the board every round for the whole run', () => {
    const pool = new GhostPool();
    const run = newRun(42);
    // Drive the real run flow, but record into a private pool.
    for (let i = 0; i < 3; i++) {
      const setup = fight(run, false);
      const before = { wins: run.wins, lives: run.lives };
      const round = run.round;
      applyResult(run, setup);
      pool.record(run, round, setup.playerBoard, setup.result.winner === 0, before);
    }
    const g = pool.all().find((x) => x.runId === run.runId)!;
    expect(Object.keys(g.rounds).sort()).toEqual(['1', '2', '3']);
    expect(g.rounds['1'].board.items.length).toBeGreaterThan(0);
    expect(g.championId).toBe(run.championId);
  });

  it('picks a ghost with exactly the same wins, never the current run, else null', () => {
    const pool = new GhostPool();
    const run = newRun(7);
    expect(pool.pick(run)).toBeNull();
    const oneWin = ghostOf(run, 2);
    oneWin.rounds[2].wins = 1;
    pool.add(oneWin);
    expect(pool.pick(run)).toBeNull(); // run has 0 wins, ghost has 1
    pool.add({ ...ghostOf(run, 1), runId: run.runId! });
    expect(pool.pick(run)).toBeNull(); // own run is excluded
    const others = Array.from({ length: 6 }, () => ghostOf(run, 1));
    pool.add(...others);
    // Six ghosts fill every slot, so a ghost always comes up.
    expect(others.map((o) => o.runId)).toContain(pool.pick(run)?.runId);
  });

  it('matches on wins only: a ghost at a different round or with more losses still counts', () => {
    const run = newRun(8);
    run.round = 6; run.wins = 3; run.lives = 3; // 3-2
    const pool = new GhostPool();
    // 3-0 at round 4, and 3-4 at round 8: both have 3 wins.
    const gs = Array.from({ length: 6 }, (_, i) => {
      const g = ghostOf(run, i % 2 ? 4 : 8);
      const k = i % 2 ? '4' : '8';
      g.rounds[k] = { ...g.rounds[k], wins: 3, lives: i % 2 ? 5 : 1 };
      return g;
    });
    // Same round, but 2 wins: never picked.
    const wrong = Array.from({ length: 6 }, () => ghostOf(run, 6));
    for (const w of wrong) w.rounds['6'].wins = 2;
    pool.add(...wrong, ...gs);
    for (let seed = 0; seed < 50; seed++) {
      const r = { ...run, seed };
      const g = pool.pick(r);
      expect(gs.map((x) => x.runId)).toContain(g?.runId);
      expect(g?.wins).toBe(3);
    }
  });

  it('uses the snapshot nearest the current round when a ghost has several at the same wins', () => {
    const run = newRun(9);
    run.round = 5; run.wins = 2; run.lives = 3;
    const pool = new GhostPool();
    const gs = Array.from({ length: 6 }, () => {
      const g = ghostOf(run, 3);
      g.rounds['3'] = { ...g.rounds['3'], wins: 2, lives: 5 };
      g.rounds['4'] = { ...g.rounds['3'], round: 4, lives: 4 };
      g.rounds['5'] = { ...g.rounds['3'], round: 5, lives: 3 };
      g.rounds['6'] = { ...g.rounds['3'], round: 6, wins: 3 };
      return g;
    });
    pool.add(...gs);
    expect(pool.pick(run)?.lives).toBe(3);
  });

  it('fight uses a ghost when the global pool has one and labels it', async () => {
    const { ghosts } = await import('../src/game/ghosts');
    const run = newRun(99, 'lyra');
    // Six ghosts fill every slot of the pool, so a ghost always comes up.
    const gs = Array.from({ length: 6 }, () => ghostOf(newRun(5, 'brakka'), 1, { championId: 'brakka' }));
    ghosts.add(...gs);
    const setup = fight(run);
    expect(setup.enemySource).toBe('ghost');
    expect(gs.map((g) => g.runId)).toContain(setup.ghost?.runId);
    expect(setup.champions[1]).toBe('brakka');
    expect(fight(run, false).enemySource).toBe('bot');
  });

  it('draws from a pool of 6: one ghost shows up about 1 round in 6, repeats allowed but never back to back', () => {
    const pool = new GhostPool();
    const base = newRun(11);
    const solo = ghostOf(base, 1);
    for (let r = 2; r <= 12; r++) solo.rounds[r] = { ...solo.rounds[1], round: r };
    pool.add(solo);
    let ghostFights = 0, runsWithRepeat = 0, backToBack = 0;
    for (let seed = 0; seed < 300; seed++) {
      const run = newRun(seed);
      let met = 0;
      for (let r = 1; r <= 12; r++) {
        run.round = r;
        const g = pool.pick(run);
        if (g) { ghostFights++; met++; }
        if (g && run.history[run.history.length - 1]?.ghost === g.runId) backToBack++;
        run.history.push({ round: r, won: true, enemy: g?.name ?? 'bot', ...(g ? { ghost: g.runId } : {}) });
      }
      if (met >= 2) runsWithRepeat++;
    }
    const share = ghostFights / (300 * 12);
    expect(share).toBeGreaterThan(0.12);
    expect(share).toBeLessThan(0.22);
    expect(runsWithRepeat).toBeGreaterThan(0);
    expect(backToBack).toBe(0);
    // Ten ghosts at a round: only the 6 with the same wins are in the pool, and no bots.
    const many = new GhostPool();
    const near = Array.from({ length: 6 }, () => ghostOf(base, 1));
    const far = Array.from({ length: 4 }, () => ghostOf(base, 1));
    for (const f of far) f.rounds[1] = { ...f.rounds[1], wins: 9, lives: 1 };
    many.add(...far, ...near);
    for (let seed = 0; seed < 100; seed++) expect(near.map((n) => n.runId)).toContain(many.pick(newRun(seed))?.runId);
  });

  it('drops items that no longer exist and re-places ones that no longer fit', () => {
    const run = newRun(3);
    const stored = structuredClone(run.board);
    stored.items.push({ uid: 99, defId: 'item_that_was_removed', x: 0, y: 0, rot: 0 });
    // Overlap an existing item, as if its shape had grown since the snapshot.
    const first = stored.items[0];
    stored.items.push({ uid: 100, defId: first.defId, x: first.x, y: first.y, rot: first.rot });
    const { board, dropped } = restoreBoard(stored);
    expect(dropped).toContain('item_that_was_removed');
    expect(board.items.some((i) => i.defId === 'item_that_was_removed')).toBe(false);
    for (const it of board.items) expect(canPlaceItem(board, it, it.uid)).toBe(true);
  });
});
