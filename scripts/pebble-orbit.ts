// Pebble's swinging boulder: overall win rate and autos landed per second by round.
// `N=100 npx vite-node scripts/pebble-orbit.ts`; knobs: LEN (reach past body), REVS (turns/s), ADR (AD ratio), CPA (ult charge per hit).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { PEBBLE } from '../src/data/champions';
const e = process.env;
const N = +(e.N ?? 100);
const o = PEBBLE.auto?.orbit;
if (e.OFF) PEBBLE.auto = undefined;
if (o && e.LEN) o.length = +e.LEN;
if (o && e.REVS) o.revs = +e.REVS;
if (e.ADR) PEBBLE.auto = { ...PEBBLE.auto, adRatio: +e.ADR };
if (e.CPA) PEBBLE.ult.chargePerAuto = +e.CPA;
const foes = ['brakka', 'lyra', 'wren', 'kesh'];
const out: string[] = [];
let allW = 0, allN = 0;
for (const round of (e.R ?? '1,5,8,14').split(',').map(Number)) {
  let w = 0, hits = 0, dur = 0;
  for (const foe of foes) for (let i = 0; i < N; i++) {
    const a = botBoard(round, i * 7 + 1, undefined, 'pebble');
    const b = botBoard(round, i * 13 + 5, undefined, foe);
    const side = i % 2;
    const A = { name: 'a', championId: 'pebble', round, board: a.board }, B = { name: 'b', championId: foe, round, board: b.board };
    const r = side === 0 ? simulate(A, B, i) : simulate(B, A, i);
    if (r.winner === side) w++;
    hits += r.events.filter((x) => x.kind === 'hit' && x.side === side && !x.skill).length;
    dur += r.duration;
  }
  allW += w; allN += N * foes.length;
  out.push(`r${round} ${((100 * w) / (N * foes.length)).toFixed(0)}% (${(hits / dur).toFixed(2)}/s)`);
}
console.log(`${out.join('  ')}  overall ${((100 * allW) / allN).toFixed(1)}%`);
