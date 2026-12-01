// Brakka's orbiting weapon: win rates and hits per fight by round.
// `N=200 R=1,5,11 npx vite-node scripts/brakka-orbit.ts`; knobs: LEN (reach past body), REVS (turns/s), ADR (AD ratio), CPA (ult charge per hit), CHASE.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA } from '../src/data';
const e = process.env;
const N = +(e.N ?? 200);
const o = BRAKKA.auto?.orbit;
if (o && e.LEN) o.length = +e.LEN;
if (e.REVS) BRAKKA.attackSpeed = +e.REVS;
if (e.ADR) BRAKKA.auto = { ...BRAKKA.auto, adRatio: +e.ADR };
if (e.CPA) BRAKKA.ult.chargePerAuto = +e.CPA;
if (e.CHASE) BRAKKA.body.chase = +e.CHASE;
const foes = ['lyra', 'pebble', 'wren', 'kesh'];
let allW = 0, allN = 0;
for (const round of (e.R ?? '1,3,5,8,11,14').split(',').map(Number)) {
  const row: string[] = [];
  let hits = 0, n = 0, dur = 0;
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const a = botBoard(round, i * 7 + 1, undefined, 'brakka');
      const b = botBoard(round, i * 13 + 5, undefined, foe);
      const r = simulate({ name: 'a', championId: 'brakka', round, board: a.board }, { name: 'b', championId: foe, round, board: b.board }, i);
      if (r.winner === 0) w++;
      hits += r.events.filter((x) => x.kind === 'hit' && x.side === 0 && !x.skill).length;
      dur += r.duration; n++;
    }
    allW += w; allN += N;
    row.push(`${foe} ${(100 * w / N).toFixed(0)}%`);
  }
  console.log(`r${round} brakka vs ${row.join('  ')}  autos/s ${(hits / dur).toFixed(2)}  dur ${(dur / n).toFixed(1)}s`);
}
console.log(`overall ${(100 * allW / allN).toFixed(1)}%`);
