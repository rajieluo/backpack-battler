import { beforeEach, describe, expect, it } from 'vitest';
import { applyResult, claimReward, claimSpoils, spoilsTier, fight, isOver, loadRun, newRun, runWon, saveRun, type BattleSetup } from '../src/game/run';
import { BOSSES } from '../src/data/bosses';
import { BAG_REWARD_ID, GAUNTLET_LIVES, bossBoons, isUniqueBoss, GAUNTLET_ROUNDS, bossBoard, bossFor, dailyBosses, nextBoss, storedLayout } from '../src/game/gauntlet';
import { CHAMPIONS, CHAMPION_LIST, ITEM_BY_ID, PRICE } from '../src/data';
import { CHAMPION_ART } from '../src/art/championArt';
import { canPlaceItem } from '../src/game/grid';
import { ghosts } from '../src/game/ghosts';
import { summarize } from '../src/game/runHistory';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

/** The fight for this round with the winner forced. */
const forced = (setup: BattleSetup, won: boolean): BattleSetup => ({ ...setup, result: { ...setup.result, winner: won ? 0 : 1 } });

describe('gauntlet bosses', () => {
  it('round 5 is a champion board, rounds 10 and 15 two unique bosses each, and every board packs', () => {
    expect(BOSSES.filter((b) => b.round === 5).every((b) => CHAMPION_LIST.some((c) => c.id === b.championId))).toBe(true);
    for (const r of [10, 15]) {
      const u = BOSSES.filter((b) => b.round === r);
      expect(u.length).toBe(2);
      for (const b of u) {
        expect(isUniqueBoss(b)).toBe(true);
        expect(CHAMPIONS[b.championId]?.boss, b.id).toBeTruthy();
        expect(CHAMPION_ART[b.championId], `${b.id} portrait`).toBeTruthy();
      }
    }
    for (const b of BOSSES) {
      // Stored layouts must match the item lists (run scripts/gauntlet-layouts.ts after changing a boss).
      expect(storedLayout(b), `${b.id} layout is stale`).not.toBeNull();
      const board = bossBoard(b);
      expect(board.items.map((i) => i.defId).sort()).toEqual([...b.items].sort());
      for (const it of board.items) {
        expect(ITEM_BY_ID[it.defId]).toBeTruthy();
        // Each item sits on bag cells and overlaps nothing else.
        expect(canPlaceItem({ bags: board.bags, items: board.items.filter((o) => o !== it) }, it)).toBe(true);
      }
    }
  });

  it('champion items on a boss belong to that champion', () => {
    for (const b of BOSSES) for (const id of b.items) {
      const owner = ITEM_BY_ID[id].champion;
      expect(!owner || owner === b.championId, `${b.id}: ${id}`).toBe(true);
    }
  });

  it('picks one boss per round each day, the same for everyone', () => {
    for (const day of ['2026-12-02', '2026-12-03', '2027-01-15']) {
      const a = dailyBosses(day);
      expect(a.map((b) => b.round)).toEqual([5, 10, 15]);
      expect(isUniqueBoss(a[0])).toBe(false);
      expect(isUniqueBoss(a[1]) && isUniqueBoss(a[2])).toBe(true);
      expect(dailyBosses(day)).toEqual(a);
    }
    const days = Array.from({ length: 30 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);
    expect(new Set(days.map((d) => dailyBosses(d).map((b) => b.id).join())).size).toBeGreaterThan(10);
  });
});

describe('gauntlet run', () => {
  beforeEach(() => store.clear());

  it('starts with more lives and fixes its bosses to the start day', () => {
    const run = newRun(5, 'wren', { mode: 'gauntlet', day: '2026-12-02' });
    expect(run.mode).toBe('gauntlet');
    expect(run.lives).toBe(GAUNTLET_LIVES);
    expect(nextBoss(run)).toEqual(dailyBosses('2026-12-02')[0]);
    expect(bossFor(run)).toBeNull();
  });

  it('fights the boss board on boss rounds; a loss costs 2 lives, a win a reward pick', () => {
    const run = newRun(6, 'lyra', { mode: 'gauntlet', day: '2026-12-02' });
    run.round = 5;
    const setup = fight(run);
    expect(setup.enemySource).toBe('boss');
    expect(setup.champions[1]).toBe(dailyBosses('2026-12-02')[0].championId);
    applyResult(run, forced(setup, false));
    expect(run.lives).toBe(GAUNTLET_LIVES - 2);
    expect(run.reward).toBeUndefined();
    expect(run.history[0].boss).toBe(dailyBosses('2026-12-02')[0].id);

    run.round = 10;
    applyResult(run, forced(fight(run), true));
    expect(run.bosses).toBe(1);
    expect(run.reward?.options).toHaveLength(4);
    expect(run.reward?.options.slice(0, 3).every((id) => ITEM_BY_ID[id].rarity === 'Epic')).toBe(true);
    expect(run.reward?.options[3]).toBe(BAG_REWARD_ID);
  });

  it('a normal loss costs 1 life', () => {
    const run = newRun(7, 'kesh', { mode: 'gauntlet' });
    applyResult(run, forced(fight(run, false), false));
    expect(run.lives).toBe(GAUNTLET_LIVES - 1);
  });

  it('claiming a reward puts it in the backpack or storage', () => {
    const run = newRun(8, 'brakka', { mode: 'gauntlet' });
    run.reward = { round: 5, options: ['colossus_maul', 'mountainheart', 'bramble_mail', BAG_REWARD_ID] };
    expect(claimReward(run, 'mountainheart').ok).toBe(true);
    expect(run.reward).toBeUndefined();
    expect([...run.board.items, ...run.bench].some((i) => i.defId === 'mountainheart')).toBe(true);
    run.reward = { round: 10, options: ['colossus_maul', BAG_REWARD_ID] };
    const bags = run.board.bags.length + run.bench.length;
    expect(claimReward(run, BAG_REWARD_ID).ok).toBe(true);
    expect(run.board.bags.length + run.bench.length).toBe(bags + 2);
  });

  it('keeps the reward when there is no room for it', () => {
    const run = newRun(9, 'brakka', { mode: 'gauntlet' });
    // Fill the 4x3 Backpack (two Iron Plates and two Garnet Shards) and all of storage.
    run.board.items = [
      { uid: 900, defId: 'iron_plate', x: 2, y: 1, rot: 0 }, { uid: 901, defId: 'iron_plate', x: 4, y: 1, rot: 0 },
      { uid: 902, defId: 'garnet_shard', x: 2, y: 3, rot: 1 }, { uid: 903, defId: 'garnet_shard', x: 4, y: 3, rot: 1 },
    ];
    run.bench = Array.from({ length: 8 }, (_, i) => ({ uid: 1000 + i, defId: 'garnet_shard', rot: 0 as const }));
    run.reward = { round: 5, options: ['colossus_maul', BAG_REWARD_ID] };
    const r = claimReward(run, 'colossus_maul');
    expect(r.ok).toBe(false);
    expect(run.reward).toBeDefined();
  });

  it('ends after round 15; clearing it means beating the last boss', () => {
    const run = newRun(10, 'pebble', { mode: 'gauntlet' });
    run.lives = 99;
    let guard = 0;
    while (!isOver(run) && guard++ < 40) {
      applyResult(run, forced(fight(run, false), true));
      run.reward = undefined;
    }
    expect(run.history.length).toBe(GAUNTLET_ROUNDS);
    expect(run.bosses).toBe(3);
    expect(runWon(run)).toBe(true);
    expect(runWon(summarize(run))).toBe(true);
    expect(summarize(run).mode).toBe('gauntlet');
  });

  it('records into its own ghost pool, kept apart from normal runs', () => {
    const g1 = newRun(11, 'brakka', { mode: 'gauntlet' });
    applyResult(g1, fight(g1, false));
    const n1 = newRun(14, 'lyra');
    applyResult(n1, fight(n1, false));
    expect(ghosts.all().find((r) => r.runId === g1.runId)?.mode).toBe('gauntlet');
    expect(ghosts.all().find((r) => r.runId === n1.runId)?.mode).toBeUndefined();
    // Round 1 opponents: another Gauntlet run only sees Gauntlet ghosts, a normal run only normal ones.
    const g2 = newRun(15, 'kesh', { mode: 'gauntlet' });
    const n2 = newRun(16, 'wren');
    expect(ghosts.matchup(g2).ghosts.map((r) => r.runId)).toContain(g1.runId);
    expect(ghosts.matchup(g2).ghosts.every((r) => r.mode === 'gauntlet')).toBe(true);
    expect(ghosts.matchup(n2).ghosts.map((r) => r.runId)).toContain(n1.runId);
    expect(ghosts.matchup(n2).ghosts.some((r) => r.mode === 'gauntlet')).toBe(false);
  });

  it('saves in its own slot, separate from a normal run', () => {
    const normal = newRun(12, 'brakka');
    const g = newRun(13, 'lyra', { mode: 'gauntlet' });
    saveRun(normal);
    saveRun(g);
    expect(loadRun()?.seed).toBe(12);
    expect(loadRun('gauntlet')?.seed).toBe(13);
  });
});

describe('gauntlet spoils', () => {
  beforeEach(() => store.clear());

  it('offers 3 items of the round tier or a little less gold after each fight, and costs that much income', () => {
    const run = newRun(9, 'kesh', { mode: 'gauntlet', day: '2026-12-02' });
    const normal = newRun(9, 'kesh');
    const g0 = run.gold, n0 = normal.gold;
    applyResult(run, forced(fight(run, false), true));
    applyResult(normal, forced(fight(normal, false), true));
    expect(run.spoils?.tier).toBe(spoilsTier(2));
    expect(run.spoils?.options.length).toBe(3);
    expect(new Set(run.spoils!.options).size).toBe(3);
    for (const id of run.spoils!.options) expect(ITEM_BY_ID[id].rarity).toBe('Common');
    expect(run.gold - g0).toBe(normal.gold - n0 - PRICE.Common);
    // Taking the gold ends up 1 short of a normal run's income.
    const gold = run.gold;
    expect(claimSpoils(run, 'gold').ok).toBe(true);
    expect(run.gold).toBe(gold + PRICE.Common - 1);
    expect(run.spoils).toBeUndefined();
  });

  it('puts a picked item in the bag or storage; unpicked spoils turn into gold at the next fight', () => {
    const run = newRun(10, 'brakka', { mode: 'gauntlet', day: '2026-12-02' });
    applyResult(run, forced(fight(run, false), false));
    const id = run.spoils!.options[0];
    expect(claimSpoils(run, id).ok).toBe(true);
    expect([...run.board.items, ...run.bench].some((i) => i.defId === id)).toBe(true);
    applyResult(run, forced(fight(run, false), true));
    const sp = run.spoils!;
    const before = run.gold;
    applyResult(run, forced(fight(run, false), true));
    expect(run.gold).toBeGreaterThan(before + sp.gold - 1);
    // By the fight just played: 1-4 Common, 5 Rare, 6-9 Common, 10 Epic, 11-14 Rare.
    expect([2, 5, 6, 7, 10, 11, 12, 15].map(spoilsTier)).toEqual(['Common', 'Common', 'Rare', 'Common', 'Common', 'Epic', 'Rare', 'Rare']);
  });

  it('normal runs get no spoils', () => {
    const run = newRun(11, 'lyra');
    applyResult(run, forced(fight(run, false), true));
    expect(run.spoils).toBeUndefined();
  });
});

describe('gauntlet boss boons', () => {
  it('scale with lives at the boss', () => {
    expect(bossBoons(5)).toBeUndefined();
    expect(bossBoons(6)).toEqual({ shield: 0.1 });
    expect(bossBoons(8)).toEqual({ shield: 0.1, ult: 0.5 });
    expect(bossBoons(10)).toEqual({ shield: 0.1, ult: 0.5, damage: 0.15 });
  });

  it('start the boss fight with the shield and ult charge', () => {
    const run = newRun(12, 'brakka', { mode: 'gauntlet', day: '2026-12-02' });
    run.round = 5;
    run.lives = 10;
    const s = fight(run).result.snapshots[0];
    expect(s.shield[0]).toBeGreaterThan(0);
    expect(s.ult[0]).toBeGreaterThanOrEqual(0.5);
    run.lives = 5;
    expect(fight(run).result.snapshots[0].shield[0]).toBe(0);
  });
});
