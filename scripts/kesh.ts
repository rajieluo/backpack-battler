// Kesh matchups: `CORE=1 npx vite-node scripts/kesh.ts` (CORE=1 swaps Kesh's biggest item for Boundless Orb from round 6).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
const N = +(process.env.N ?? 300);
const foes = ['brakka', 'lyra', 'pebble', 'wren'];
for (const round of [1, 3, 5, 8, 11, 14]) {
  const row: string[] = [];
  let dur = 0, n = 0;
  const dmg = { auto: 0, skill: 0, ult: 0 };
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const a = botBoard(round, i * 7 + 1, undefined, 'kesh');
      const b = botBoard(round, i * 13 + 5, undefined, foe);
      const r = simulate({ name: 'a', championId: 'kesh', round, board: a.board }, { name: 'b', championId: foe, round, board: b.board }, i);
      if (r.winner === 0) w++;
      dur += r.duration; n++;
      dmg.auto += r.totals[0].dealt.auto; dmg.skill += r.totals[0].dealt.skill; dmg.ult += r.totals[0].dealt.ult;
    }
    row.push(`${foe} ${(100 * w / N).toFixed(0)}%`);
  }
  const t = dmg.auto + dmg.skill + dmg.ult;
  console.log(`r${round} kesh vs ${row.join('  ')}  dur ${(dur / n).toFixed(1)}s  auto/skill/ult ${(100 * dmg.auto / t).toFixed(0)}/${(100 * dmg.skill / t).toFixed(0)}/${(100 * dmg.ult / t).toFixed(0)}`);
}
