// Fizzwick matchups: `npx vite-node scripts/fizzwick.ts` (N fights per side per foe, ROUNDS=1,3,5,...).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
const N = +(process.env.N ?? 150);
const ROUNDS = (process.env.ROUNDS ?? '1,3,5,7,9,11,13').split(',').map(Number);
const foes = ['brakka', 'lyra', 'pebble', 'wren', 'kesh'];
for (const round of ROUNDS) {
  const row: string[] = [];
  let all = 0, dur = 0, fights = 0;
  const dmg = { auto: 0, skill: 0, ult: 0 };
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const A = botBoard(round, i * 7 + 1, undefined, 'fizzwick', i % 2 ? 'opportunistic' : 'focused').board;
      const B = botBoard(round, i * 13 + 5, undefined, foe, i % 3 ? 'focused' : 'opportunistic').board;
      const ia = { name: 'a', championId: 'fizzwick', round, board: A }, ib = { name: 'b', championId: foe, round, board: B };
      const r1 = simulate(ia, ib, i), r2 = simulate(ib, ia, i + 99991);
      if (r1.winner === 0) w++;
      if (r2.winner === 1) w++;
      dur += r1.duration + r2.duration; fights += 2;
      for (const k of ['auto', 'skill', 'ult'] as const) dmg[k] += r1.totals[0].dealt[k] + r2.totals[1].dealt[k];
    }
    all += w;
    row.push(`${foe} ${Math.round((100 * w) / (2 * N))}%`);
  }
  const t = dmg.auto + dmg.skill + dmg.ult;
  console.log(`r${round} ${Math.round((100 * all) / (2 * N * foes.length))}% | ${row.join('  ')} | ${(dur / fights).toFixed(1)}s | auto/skill/ult ${(100 * dmg.auto / t).toFixed(0)}/${(100 * dmg.skill / t).toFixed(0)}/${(100 * dmg.ult / t).toFixed(0)}`);
}
