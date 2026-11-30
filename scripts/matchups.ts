// Champion matchups: `npx vite-node scripts/matchups.ts` (N fights per row).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
const N = +(process.env.N ?? 300);
for (const round of [1, 3, 5, 8, 11, 14]) {
  let w = 0, dur = 0; const dmg = { auto: 0, skill: 0, ult: 0 };
  let mm = 0, bb = 0;
  for (let i = 0; i < N; i++) {
    const a = botBoard(round, i * 7 + 1, undefined, 'lyra');
    const b = botBoard(round, i * 13 + 5, undefined, 'brakka');
    const r = simulate({ name: 'a', championId: 'lyra', round, board: a.board }, { name: 'b', championId: 'brakka', round, board: b.board }, i);
    if (r.winner === 0) w++; dur += r.duration;
    dmg.auto += r.totals[0].dealt.auto; dmg.skill += r.totals[0].dealt.skill; dmg.ult += r.totals[0].dealt.ult;
    const a2 = botBoard(round, i * 7 + 2, undefined, 'lyra'), b2 = botBoard(round, i * 7 + 3, undefined, 'lyra');
    const r2 = simulate({ name: 'a', championId: 'lyra', round, board: a2.board }, { name: 'b', championId: 'lyra', round, board: b2.board }, i);
    mm += r2.duration;
    const r3 = simulate({ name: 'a', championId: 'brakka', round, board: botBoard(round, i * 7 + 4).board }, { name: 'b', championId: 'brakka', round, board: botBoard(round, i * 7 + 6).board }, i);
    bb += r3.duration;
  }
  const t = dmg.auto + dmg.skill + dmg.ult;
  console.log(`r${round} lyra winrate vs brakka ${(100 * w / N).toFixed(0)}%  dur ${(dur / N).toFixed(1)}s  lyra mirror ${(mm / N).toFixed(1)}s  brakka mirror ${(bb / N).toFixed(1)}s  dmg split auto/skill/ult ${(100*dmg.auto/t).toFixed(0)}/${(100*dmg.skill/t).toFixed(0)}/${(100*dmg.ult/t).toFixed(0)}`);
}
