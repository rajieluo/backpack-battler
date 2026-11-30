// Pebble matchups: `npx vite-node scripts/pebble.ts` (N fights per row). Win rate vs each champion, fight length, end-of-fight Growth.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
const N = +(process.env.N ?? 200);
const foes = (process.env.FOES ?? 'brakka,lyra').split(',');
for (const round of [1, 3, 5, 8, 11, 14]) {
  const parts: string[] = [];
  for (const foe of foes) {
    let w = 0, dur = 0, stacks = 0;
    for (let i = 0; i < N; i++) {
      const a = botBoard(round, i * 7 + 1, undefined, 'pebble');
      const b = botBoard(round, i * 13 + 5, undefined, foe);
      const side = i % 2;
      const A = { name: 'a', championId: 'pebble', round, board: a.board }, B = { name: 'b', championId: foe, round, board: b.board };
      const r = side === 0 ? simulate(A, B, i) : simulate(B, A, i);
      if (r.winner === side) w++;
      dur += r.duration;
      const g = r.events.filter((e) => e.kind === 'grow' && e.side === side).pop();
      stacks += g && g.kind === 'grow' ? g.stacks : 0;
    }
    parts.push(`vs ${foe} ${((100 * w) / N).toFixed(0)}% ${(dur / N).toFixed(1)}s growth ${(stacks / N).toFixed(1)}`);
  }
  let mm = 0;
  for (let i = 0; i < N; i++) mm += simulate({ name: 'a', championId: 'pebble', round, board: botBoard(round, i * 7 + 2, undefined, 'pebble').board }, { name: 'b', championId: 'pebble', round, board: botBoard(round, i * 7 + 3, undefined, 'pebble').board }, i).duration;
  console.log(`r${round}  ${parts.join('  |  ')}  |  mirror ${(mm / N).toFixed(1)}s`);
}
