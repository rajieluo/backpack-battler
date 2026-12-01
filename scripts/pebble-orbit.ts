// Pebble's swinging boulder: overall win rate and autos landed per second by round.
// `N=100 npx vite-node scripts/pebble-orbit.ts`; knobs: HP, HPR (base HP, HP per round), AD, Growth (CAP cap at r1, CPR cap per round, MAX, GHP/GAD/GSP/GSZ per stack), LEN (reach past body), REVS (turns/s), ADR (AD ratio), CPA (ult charge per hit).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { PEBBLE } from '../src/data/champions';
const e = process.env;
const N = +(e.N ?? 100);
const o = PEBBLE.auto?.orbit;
if (e.OFF) PEBBLE.auto = undefined;
if (o && e.LEN) o.length = +e.LEN;
if (e.REVS) PEBBLE.attackSpeed = +e.REVS;
if (e.ADR) PEBBLE.auto = { ...PEBBLE.auto, adRatio: +e.ADR };
if (e.CPA) PEBBLE.ult.chargePerAuto = +e.CPA;
if (e.US && PEBBLE.ult.kind === 'grow') PEBBLE.ult.stacks = +e.US;
if (e.UXS && PEBBLE.ult.kind === 'grow') PEBBLE.ult.extraSize = +e.UXS;
if (e.UXM) PEBBLE.growth!.maxUltSize = +e.UXM;
if (e.HP) PEBBLE.baseHp = +e.HP;
if (e.HPR) PEBBLE.hpPerRound = +e.HPR;
if (e.AD) PEBBLE.baseAd = +e.AD;
const gr = PEBBLE.growth!;
for (const [k, f] of [['CAP', 'capStart'], ['CPR', 'capPerRound'], ['MAX', 'maxStacks'], ['GHP', 'hp'], ['GAD', 'ad'], ['GSP', 'speed'], ['GSZ', 'size']] as const)
  if (e[k]) (gr as any)[f] = +e[k]!;
const foes = ['brakka', 'lyra', 'wren', 'kesh'];
const out: string[] = [];
let allW = 0, allN = 0;
for (const round of (e.R ?? '1,5,8,14').split(',').map(Number)) {
  let w = 0, hits = 0, dur = 0, stacks = 0;
  for (const foe of foes) for (let i = 0; i < N; i++) {
    const a = botBoard(round, i * 7 + 1, undefined, 'pebble');
    const b = botBoard(round, i * 13 + 5, undefined, foe);
    const side = i % 2;
    const A = { name: 'a', championId: 'pebble', round, board: a.board }, B = { name: 'b', championId: foe, round, board: b.board };
    const r = side === 0 ? simulate(A, B, i) : simulate(B, A, i);
    if (r.winner === side) w++;
    hits += r.events.filter((x) => x.kind === 'hit' && x.side === side && !x.skill).length;
    dur += r.duration;
    const g = r.events.filter((x) => x.kind === 'grow' && x.side === side).pop();
    stacks += g && g.kind === 'grow' ? g.stacks : 0;
  }
  allW += w; allN += N * foes.length;
  out.push(`r${round} ${((100 * w) / (N * foes.length)).toFixed(0)}% g${(stacks / (N * foes.length)).toFixed(1)}`);
}
console.log(`${out.join('  ')}  overall ${((100 * allW) / allN).toFixed(1)}%`);
