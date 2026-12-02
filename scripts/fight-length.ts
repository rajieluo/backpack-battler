// Average fight length and win rate by round with bot boards: `npx vite-node scripts/fight-length.ts`.
// HPR=brakka:10,lyra:10 overrides hpPerRound for a what-if run.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPIONS } from '../src/data';
const N = +(process.env.N ?? 40);
const CH = ['brakka', 'pebble', 'kesh', 'lyra', 'wren'];
for (const kv of (process.env.HPR ?? '').split(',').filter(Boolean)) {
  const [id, v] = kv.split(':');
  (CHAMPIONS as Record<string, { hpPerRound: number }>)[id].hpPerRound = +v;
}
console.log('round  avg   p90   timeouts  ' + CH.map((c) => c.padStart(7)).join(''));
for (const round of (process.env.ROUNDS ?? '1,3,5,7,9,11,13,15').split(',').map(Number)) {
  const ds: number[] = []; let to = 0;
  const w: Record<string, number> = {}, g: Record<string, number> = {};
  for (const a of CH) for (const b of CH) {
    if (a >= b) continue;
    for (let i = 0; i < N; i++) {
      const A = botBoard(round, i * 7 + 1, undefined, a, i % 2 ? 'opportunistic' : 'focused').board;
      const B = botBoard(round, i * 13 + 5, undefined, b, i % 3 ? 'focused' : 'opportunistic').board;
      const r = simulate({ name: 'a', championId: a, round, board: A }, { name: 'b', championId: b, round, board: B }, i);
      ds.push(r.duration); if (r.duration >= 59.9) to++;
      const win = r.winner === 0 ? a : b; w[win] = (w[win] ?? 0) + 1; g[a] = (g[a] ?? 0) + 1; g[b] = (g[b] ?? 0) + 1;
    }
  }
  ds.sort((x, y) => x - y);
  const avg = ds.reduce((s, x) => s + x, 0) / ds.length;
  console.log(`r${String(round).padEnd(5)}${avg.toFixed(1).padStart(4)}s ${ds[Math.floor(ds.length * 0.9)].toFixed(1).padStart(5)}s ${String(to).padStart(6)}    ` +
    CH.map((c) => `${Math.round((100 * (w[c] ?? 0)) / g[c])}%`.padStart(7)).join(''));
}
