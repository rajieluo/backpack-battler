import { describe, expect, it } from 'vitest';
import { applyResult, fight, isOver, newRun } from '../src/game/run';
import { summarize } from '../src/game/runHistory';
import { PUBLIC_URL, bestStreak, decodeBoard, decodeShare, encodeBoard, encodeShare, idHash, shareBase, shareText, shareUrl } from '../src/game/shareRun';
import { BAGS, ITEMS, RENAMED_IDS } from '../src/data';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

function finishedRun(seed = 11, champ = 'varro') {
  const run = newRun(seed, champ);
  let guard = 0;
  while (!isOver(run) && guard++ < 30) applyResult(run, fight(run, false));
  return summarize(run, 1_764_800_000_000);
}

describe('share run', () => {
  it('round-trips a finished run through the link code', () => {
    const r = finishedRun();
    const back = decodeShare(encodeShare(r, 'Roger the Great'))!;
    expect(back).not.toBeNull();
    expect(back.championId).toBe('varro');
    expect(back.runId).toBe(r.runId);
    expect(back.wins).toBe(r.wins);
    expect(back.lives).toBe(r.lives);
    expect(back.endedAt).toBe(r.endedAt);
    expect(back.playerName).toBe('Roger the Great');
    expect(back.history.map((h) => h.won)).toEqual(r.history.map((h) => h.won));
    expect(back.history.map((h) => h.champions?.[1])).toEqual(r.history.map((h) => h.champions?.[1]));
    expect(back.history.map((h) => !!h.ghost)).toEqual(r.history.map((h) => !!h.ghost));
    expect(back.history[back.history.length - 1].wins).toBe(r.wins);
  });

  it('keeps the link short', () => {
    const url = shareUrl(finishedRun(), 'Roger');
    expect(url.startsWith(PUBLIC_URL + '?r=')).toBe(true);
    expect(url.length).toBeLessThan(400);
  });

  it('marks ghost opponents and unknown champions', () => {
    const base = finishedRun();
    const r = { ...base, history: [
      { round: 1, won: true, enemy: 'x', ghost: 'g1', champions: ['varro', 'kesh'] as [string, string] },
      { round: 2, won: false, enemy: 'x', champions: ['varro', 'boss_tyrant'] as [string, string] },
    ] };
    const code = encodeShare(r);
    expect(code.split('.')[3]).toBe('1K0_');
    const back = decodeShare(code)!;
    expect(back.history[0]).toMatchObject({ won: true, ghost: '?', champions: ['varro', 'kesh'] });
    expect(back.history[1]).toMatchObject({ won: false, enemy: 'Bot' });
    expect(back.history[1].champions).toBeUndefined();
    expect(back.wins).toBe(1);
    expect(back.lives).toBe(4);
  });

  it('rejects broken codes', () => {
    for (const bad of ['', 'abc', 'id.nobody.1.1k', 'id.varro.1.1', 'id.varro.1.2k', 'id.varro.1.1k1']) expect(decodeShare(bad)).toBeNull();
  });

  it('drops offensive or invalid names', () => {
    const code = encodeShare(finishedRun(), '<script>');
    expect(code.split('.')[4]).toBe('script');
    const parts = code.split('.');
    parts[4] = 'a$b';
    expect(decodeShare(parts.join('.'))?.playerName).toBe('ab');
  });

  it('writes format A text', () => {
    const r = { ...finishedRun(), wins: 10, history: [true, true, false, true, true, true, false, true, true, true, true, true].map((won, i) => ({ round: i + 1, won, enemy: 'x' })) };
    const txt = shareText(r, 'URL');
    expect(txt).toBe('Backpack Battler ⚔ Varrie\n🟩🟩🟥🟩🟩🟩🟥🟩🟩🟩🟩🟩\n10–2 🏆 Best streak 🔥5\nURL');
    expect(bestStreak([{ won: false }])).toBe(0);
  });

  it('links to the page itself on the hosted game, else the public game', () => {
    expect(shareBase({ protocol: 'https:', hostname: 'rajieluo.github.io', origin: 'https://rajieluo.github.io', pathname: '/backpack-battler/' })).toBe('https://rajieluo.github.io/backpack-battler/');
    expect(shareBase({ protocol: 'https:', hostname: 'abc.claudeusercontent.com', origin: 'https://abc.claudeusercontent.com', pathname: '/' })).toBe(PUBLIC_URL);
  });

  it('gives every item and bag a distinct board code', () => {
    const ids = [...ITEMS, ...BAGS].map((d) => d.id);
    expect(new Set(ids.map(idHash)).size).toBe(ids.length);
    // Renamed ids must not collide with a different current item.
    for (const [old, now] of Object.entries(RENAMED_IDS)) {
      const clash = ids.find((id) => idHash(id) === idHash(old));
      expect(clash === undefined || clash === now).toBe(true);
    }
  });

  it('carries both boards of the last fight', () => {
    const r = finishedRun();
    const last = r.history[r.history.length - 1];
    const back = decodeShare(encodeShare(r, ''))!;
    const got = back.history[back.history.length - 1];
    const norm = (b: any) => ({ bags: b.bags.map(({ defId, x, y, rot }: any) => [defId, x, y, rot]), items: b.items.map(({ defId, x, y, rot }: any) => [defId, x, y, rot]) });
    expect(norm(got.board)).toEqual(norm(last.board));
    expect(norm(got.enemyBoard)).toEqual(norm(last.enemyBoard));
    expect(back.history.slice(0, -1).every((h) => !h.board)).toBe(true);
    expect(back.playerName).toBeUndefined();
    expect(decodeBoard(encodeBoard({ bags: [], items: [{ uid: 1, defId: 'seedstone', x: 2, y: 3, rot: 1 }] }))?.items[0].defId).toBe('garnet_shard');
    expect(shareUrl(r, 'Roger').length).toBeLessThan(400);
  });
});
