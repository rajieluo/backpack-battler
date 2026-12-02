// Champion vs champion win rates by round, both spawn sides: `npx vite-node scripts/matchup-grid.ts` (N fights per side).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
const N = +(process.env.N ?? 200);
const CH = (process.env.CH ?? 'brakka,pebble,kesh,lyra,wren,fizzwick').split(',');
const ROUNDS = (process.env.ROUNDS ?? '1,5,9,13').split(',').map(Number);
for (const round of ROUNDS) {
  console.log(`\nround ${round}  (row champ's win rate vs column)  avg fight length`);
  console.log('        ' + CH.map((c) => c.padStart(7)).join(''));
  let dur = 0, fights = 0;
  for (const a of CH) {
    let row = a.padEnd(8);
    for (const b of CH) {
      if (a === b) { row += '      -'; continue; }
      let w = 0;
      for (let i = 0; i < N; i++) {
        const A = botBoard(round, i * 7 + 1, undefined, a, i % 2 ? 'opportunistic' : 'focused').board;
        const B = botBoard(round, i * 13 + 5, undefined, b, i % 3 ? 'focused' : 'opportunistic').board;
        const ia = { name: 'a', championId: a, round, board: A }, ib = { name: 'b', championId: b, round, board: B };
        const r1 = simulate(ia, ib, i), r2 = simulate(ib, ia, i + 99991);
        if (r1.winner === 0) w++;
        if (r2.winner === 1) w++;
        dur += r1.duration + r2.duration; fights += 2;
      }
      row += `${Math.round((100 * w) / (2 * N))}%`.padStart(7);
    }
    console.log(row);
  }
  console.log(`avg duration ${(dur / fights).toFixed(1)}s`);
}
