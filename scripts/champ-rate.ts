// One champion's win rate by round vs every other champion, both spawn sides: `ME=lyra npx vite-node scripts/champ-rate.ts`.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST } from '../src/data';
const N = +(process.env.N ?? 200);
const ME = process.env.ME ?? 'lyra';
const others = CHAMPION_LIST.map((c) => c.id).filter((c) => c !== ME);
let tw = 0, tg = 0;
console.log('round  overall  ' + others.map((c) => c.padStart(9)).join(''));
for (const round of (process.env.ROUNDS ?? '1,3,5,7,9,11,13').split(',').map(Number)) {
  let rw = 0, rg = 0, row = '';
  for (const b of others) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const A = botBoard(round, i * 7 + 1, undefined, ME, i % 2 ? 'opportunistic' : 'focused').board;
      const B = botBoard(round, i * 13 + 5, undefined, b, i % 3 ? 'focused' : 'opportunistic').board;
      const ia = { name: 'a', championId: ME, round, board: A }, ib = { name: 'b', championId: b, round, board: B };
      if (simulate(ia, ib, i).winner === 0) w++;
      if (simulate(ib, ia, i + 99991).winner === 1) w++;
    }
    rw += w; rg += 2 * N; row += `${Math.round((100 * w) / (2 * N))}%`.padStart(9);
  }
  tw += rw; tg += rg;
  console.log(`r${String(round).padEnd(5)} ${`${Math.round((100 * rw) / rg)}%`.padStart(7)}  ${row}`);
}
console.log(`overall ${((100 * tw) / tg).toFixed(1)}%`);
