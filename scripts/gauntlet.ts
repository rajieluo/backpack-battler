// Gauntlet boss check: `npx vite-node scripts/gauntlet.ts` (P stand-ins per player champion, default 60).
// Win rate of an average full-income board of each champion (plus earlier boss rewards) against every boss,
// and how many stand-in runs reach and clear the gauntlet.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST } from '../src/data';
import { BOSSES } from '../src/data/bosses';
import { PROXY_MULT, bossBoard, bossName } from '../src/game/gauntlet';
const P = +(process.env.P ?? 60);
const only = process.env.ONLY?.split(',');
const champs = CHAMPION_LIST.map((c) => c.id);
const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
console.log(`Player win rate vs each boss (${P} boards per champion). Target: r5 ~45%, r10 ~40%, r15 ~35% overall.`);
console.log('boss'.padEnd(22) + champs.map((c) => c.padStart(7)).join('') + '    all   fight s');
for (const b of BOSSES) {
  if (only && !only.includes(b.id)) continue;
  const board = bossBoard(b);
  let all = 0, dur = 0;
  const row = champs.map((pc) => {
    let w = 0;
    for (let i = 0; i < P; i++) {
      const pb = botBoard(b.round, 60000 + i * 17 + b.round, PROXY_MULT[b.round], pc, i % 2 ? 'opportunistic' : 'focused').board;
      const r = simulate({ name: 'p', championId: pc, round: b.round, board: pb }, { name: 'boss', championId: b.championId, round: b.round, board: structuredClone(board) }, i * 101 + 7);
      if (r.winner === 0) w++;
      dur += r.duration;
    }
    all += w;
    return w / P;
  });
  console.log(bossName(b).padEnd(22) + row.map((x) => pct(x).padStart(7)).join('') + pct(all / (P * champs.length)).padStart(7) + (dur / (P * champs.length)).toFixed(1).padStart(9));
}
