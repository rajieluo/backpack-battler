// Gauntlet boss search ("Hall of Fame" from simulated runs): `npx vite-node scripts/gauntlet-search.ts`
// For each boss champion and boss round, builds many strong bot boards and scores each against a field of
// player stand-ins (full-income bots of every champion, plus the Epic rewards from earlier bosses).
// Prints the candidates nearest the target win rate, as JSON, for src/data/bosses.ts.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST } from '../src/data';
import { PROXY_MULT } from '../src/game/gauntlet';
const C = +(process.env.C ?? 40), P = +(process.env.P ?? 10);
const ROUNDS = (process.env.ROUNDS ?? '5,10,15').split(',').map(Number);
const CHAMPS = (process.env.CHAMPS ?? CHAMPION_LIST.map((c) => c.id).join(',')).split(',');
const MULTS = (process.env.MULTS ?? '1.2,1.4,1.6').split(',').map(Number);
const t0 = Date.now();
/** Boss win rate to aim for vs the stand-ins (a thinking player does better than a bot). */
const TARGET: Record<number, number> = { 5: 0.55, 10: 0.6, 15: 0.65 };
const proxies = new Map<string, any>();
const proxy = (round: number, pc: string, i: number) => {
  const k = `${round}|${pc}|${i}`;
  if (!proxies.has(k)) proxies.set(k, botBoard(round, 50000 + i * 31 + round, PROXY_MULT[round] ?? 1, pc, i % 2 ? 'opportunistic' : 'focused').board);
  return proxies.get(k);
};
for (const round of ROUNDS) for (const boss of CHAMPS) {
  const cands: { mult: number; seed: number; persona: string; bossWin: number; per: Record<string, number>; board: any }[] = [];
  for (const mult of MULTS) for (let s = 0; s < C; s++) {
    const persona = s % 2 ? 'opportunistic' : 'focused';
    const seed = 777000 + round * 1000 + s;
    const b = botBoard(round, seed, mult, boss, persona as any).board;
    let w = 0, n = 0; const per: Record<string, number> = {};
    for (const pc of CHAMPION_LIST) {
      let pw = 0;
      for (let i = 0; i < P; i++) {
        const pb = proxy(round, pc.id, i);
        const r = simulate({ name: 'p', championId: pc.id, round, board: pb }, { name: 'boss', championId: boss, round, board: b }, i * 7 + s);
        if (r.winner === 1) { w++; pw++; }
        n++;
      }
      per[pc.id] = pw / P;
    }
    cands.push({ mult, seed, persona, bossWin: w / n, per, board: { bags: b.bags.map(({ defId, x, y, rot }) => ({ defId, x, y, rot })), items: b.items.map(({ defId, x, y, rot }) => ({ defId, x, y, rot })) } });
  }
  // Nearest the target, and even across player champions (no hopeless matchup).
  const spread = (c: (typeof cands)[0]) => Math.max(...Object.values(c.per)) - Math.min(...Object.values(c.per));
  const score = (c: (typeof cands)[0]) => Math.abs(c.bossWin - TARGET[round]) + 0.25 * spread(c);
  cands.sort((a, b) => score(a) - score(b));
  const top = cands.slice(0, +(process.env.TOP ?? 3));
  console.log(`\n### r${round} ${boss}: picked ${top.map((c) => Math.round(c.bossWin * 100)).join('/')}% (all: ${Math.round(Math.min(...cands.map((c) => c.bossWin)) * 100)}-${Math.round(Math.max(...cands.map((c) => c.bossWin)) * 100)}%)  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  for (const c of top) console.log(JSON.stringify({ round, boss, mult: c.mult, seed: c.seed, persona: c.persona, bossWin: c.bossWin, per: c.per, items: c.board.items.map((i: any) => i.defId).join(','), board: c.board }));
}
