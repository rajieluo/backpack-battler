import { describe, expect, it } from 'vitest';
import { GhostPool } from '../src/game/ghosts';
import { applyResult, fight, newRun } from '../src/game/run';
import { MATCH_COLUMNS, matchLog, matchRows, toCsv } from '../src/game/matchLog';

describe('match log (per-fight analytics)', () => {
  it('saves the opponent, length, HP and review numbers with each recorded round', () => {
    const pool = new GhostPool();
    const run = newRun(42, 'lyra');
    for (let i = 0; i < 3; i++) {
      const setup = fight(run, false);
      const before = { wins: run.wins, lives: run.lives };
      const round = run.round;
      applyResult(run, setup);
      pool.record(run, round, setup.playerBoard, setup.result.winner === 0, before, matchLog(setup));
      const f = pool.all()[0].rounds[String(round)].fight!;
      expect(f.opp).toMatchObject({ kind: 'bot', champion: setup.champions[1] });
      expect(f.opp.items).toEqual(setup.enemyBoard.items.map((x) => x.defId));
      expect(Math.abs(f.duration - setup.result.duration)).toBeLessThanOrEqual(0.051);
      // The loser ends on 0 HP; the winner has some left.
      const [mine, theirs] = setup.result.winner === 0 ? [f.me, f.them] : [f.them, f.me];
      expect(theirs.hp).toBe(0);
      expect(mine.hp).toBeGreaterThan(0);
      // Parts are rounded separately, so the total can be off by a point or two.
      expect(Math.abs(f.me.dealt - (f.me.auto + f.me.skill + f.me.ult + f.me.thorns))).toBeLessThanOrEqual(2);
      expect(Math.abs(f.me.healed - (f.me.regen + f.me.lifesteal + f.me.potions + f.me.revive))).toBeLessThanOrEqual(2);
      // Small enough to keep 20+ rounds well under the 256 KB row limit.
      expect(JSON.stringify(f).length).toBeLessThan(2000);
    }
    const rows = matchRows(pool.all()[0]);
    expect(rows.map((r) => r.round)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({ champion: 'lyra', opp_kind: 'bot', wins_before: 0, lives_before: 5 });
    for (const r of rows) expect(Object.keys(r).sort()).toEqual([...MATCH_COLUMNS].sort());
  });

  it('records ghost opponents by run id and record', () => {
    const run = newRun(5);
    const setup = fight(run, false);
    const log = matchLog({ ...setup, enemySource: 'ghost', ghost: { runId: 'g1', wins: 3, lives: 4 } });
    expect(log.opp).toMatchObject({ kind: 'ghost', runId: 'g1', wins: 3, lives: 4 });
  });

  it('keeps older fights (no match log) as rows with blank match columns', () => {
    const board = { bags: [], items: [{ defId: 'iron_plate', x: 0, y: 0, rot: 0 }] } as any;
    const rows = matchRows({
      v: 1, runId: 'old', championId: 'brakka', source: 'player', build: 'b', createdAt: 1, updatedAt: 1,
      rounds: { '1': { round: 1, wins: 0, lives: 5, board, won: true } },
    });
    expect(rows[0]).toMatchObject({ fight_won: true, opp_kind: null, duration: null, me_hp: null, items: 'iron_plate' });
    const csv = toCsv([{ ...rows[0], items: 'a, "b"' }]);
    expect(csv.split('\n')[0]).toBe(MATCH_COLUMNS.join(','));
    expect(csv).toContain('"a, ""b"""');
  });
});
