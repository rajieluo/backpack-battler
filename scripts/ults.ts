// Ultimate charge tuning: `BCH=100 LCH=100 npx vite-node scripts/ults.ts`
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA, LYRA } from '../src/data';
if (process.env.BCH) BRAKKA.ult.charge = +process.env.BCH;
if (process.env.LCH) LYRA.ult.charge = +process.env.LCH;
if (process.env.BSH && BRAKKA.ult.kind === 'taunt') BRAKKA.ult.shieldMaxHp = +process.env.BSH;
const N = +(process.env.N ?? 300);
for (const round of [1, 5, 9, 13]) {
  let w = 0, dur = 0; const n = [0, 0], first = [0, 0], had = [0, 0];
  let bb = 0, ll = 0;
  for (let i = 0; i < N; i++) {
    const r = simulate({ name: 'a', championId: 'lyra', round, board: botBoard(round, i * 7 + 1, undefined, 'lyra').board },
      { name: 'b', championId: 'brakka', round, board: botBoard(round, i * 13 + 5, undefined, 'brakka').board }, i);
    if (r.winner === 0) w++; dur += r.duration;
    for (const sd of [0, 1]) {
      const u = r.events.filter((e) => e.kind === 'ult' && e.side === sd);
      n[sd] += u.length; if (u.length) { had[sd]++; first[sd] += u[0].t; }
    }
    bb += simulate({ name: 'a', championId: 'brakka', round, board: botBoard(round, i * 7 + 4).board }, { name: 'b', championId: 'brakka', round, board: botBoard(round, i * 7 + 6).board }, i).duration;
    ll += simulate({ name: 'a', championId: 'lyra', round, board: botBoard(round, i * 7 + 2, undefined, 'lyra').board }, { name: 'b', championId: 'lyra', round, board: botBoard(round, i * 7 + 3, undefined, 'lyra').board }, i).duration;
  }
  console.log(`r${round}: lyra win ${(100 * w / N).toFixed(0)}% dur ${(dur / N).toFixed(1)}s | ults/fight lyra ${(n[0] / N).toFixed(2)} (first ${(first[0] / Math.max(1, had[0])).toFixed(1)}s) brakka ${(n[1] / N).toFixed(2)} (first ${(first[1] / Math.max(1, had[1])).toFixed(1)}s) | mirrors brakka ${(bb / N).toFixed(1)}s lyra ${(ll / N).toFixed(1)}s`);
}
