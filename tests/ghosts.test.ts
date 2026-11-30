import { describe, expect, it } from 'vitest';
import { GhostPool, restoreBoard, type GhostRun } from '../src/game/ghosts';
import { applyResult, fight, newRun } from '../src/game/run';
import { canPlaceItem } from '../src/game/grid';

const ghostOf = (r: ReturnType<typeof newRun>, round: number, extra: Partial<GhostRun> = {}): GhostRun => ({
  v: 1, runId: `g-${round}-${Math.random()}`, championId: r.championId, source: 'player', build: 'test',
  createdAt: 1, updatedAt: 1, ownerId: null,
  rounds: { [round]: { round, wins: 0, lives: 5, board: structuredClone(r.board) } }, ...extra,
});

describe('ghosts (async PvP)', () => {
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

  it('picks a ghost recorded at the same round, never the current run, else null', () => {
    const pool = new GhostPool();
    pool.botWeight = 0;
    const run = newRun(7);
    expect(pool.pick(run)).toBeNull();
    pool.add(ghostOf(run, 2));
    expect(pool.pick(run)).toBeNull(); // round 1 has no ghost
    pool.add({ ...ghostOf(run, 1), runId: run.runId! });
    expect(pool.pick(run)).toBeNull(); // own run is excluded
    const other = ghostOf(run, 1);
    pool.add(other);
    expect(pool.pick(run)?.runId).toBe(other.runId);
  });

  it('fight uses a ghost when the global pool has one and labels it', async () => {
    const { ghosts } = await import('../src/game/ghosts');
    const run = newRun(99, 'lyra');
    const g = ghostOf(newRun(5, 'brakka'), 1, { championId: 'brakka' });
    ghosts.add(g);
    ghosts.botWeight = 0;
    const setup = fight(run);
    expect(setup.enemySource).toBe('ghost');
    expect(setup.ghost?.runId).toBe(g.runId);
    expect(setup.champions[1]).toBe('brakka');
    expect(fight(run, false).enemySource).toBe('bot');
    ghosts.botWeight = 1;
  });

  it('never repeats a ghost within a run and mixes in bots while the pool is small', () => {
    const pool = new GhostPool();
    const base = newRun(11);
    // One other player's run with a board at every round.
    const solo = ghostOf(base, 1);
    for (let r = 2; r <= 12; r++) solo.rounds[r] = { ...solo.rounds[1], round: r };
    pool.add(solo);
    let repeats = 0, ghostFights = 0, total = 0;
    for (let seed = 0; seed < 200; seed++) {
      const run = newRun(seed);
      for (let r = 1; r <= 8; r++) {
        run.round = r;
        const g = pool.pick(run);
        total++;
        if (g) {
          ghostFights++;
          if (run.history.some((h) => h.ghost === g.runId)) repeats++;
        }
        run.history.push({ round: r, won: true, enemy: g?.name ?? 'bot', ...(g ? { ghost: g.runId } : {}) });
      }
    }
    expect(repeats).toBe(0);
    // With one ghost: at most one ghost fight per run, and not every run gets it at round 1.
    expect(ghostFights).toBeLessThanOrEqual(200);
    expect(ghostFights / total).toBeLessThan(0.2);
    // With many fresh ghosts at a round, ghosts win most rolls.
    const many = new GhostPool();
    for (let i = 0; i < 8; i++) many.add(ghostOf(base, 1));
    let hits = 0;
    for (let seed = 0; seed < 200; seed++) if (many.pick(newRun(seed))) hits++;
    expect(hits / 200).toBeGreaterThan(0.75);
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
