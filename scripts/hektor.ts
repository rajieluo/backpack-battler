// Hektor matchups vs bots of every champion: `N=80 npx vite-node scripts/hektor.ts` (ROUNDS=1,3,..., FOES=a,b).
// What-if overrides (no code edits): HP, HPR, AD, AS, L (Lazer AP ratio), LB (Lazer base), W (wall AP/s), CHG (ult charge),
// O (Orbital AP ratio), OB (Orbital base), LOCK, FOL (circle follow speed), SPREAD (Lazer aim spread, degrees), DELAY (Lazer warning), PICK=a1|a2 (force the first pick).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { upgradesFor } from '../src/game/upgrades';
import { CHAMPIONS } from '../src/data';
const H = CHAMPIONS.hektor as any;
const e = process.env, num = (k: string) => (e[k] !== undefined ? +e[k]! : undefined);
const set = (k: string, f: (v: number) => void) => { const v = num(k); if (v !== undefined) f(v); };
set('HP', (v) => (H.baseHp = v)); set('HPR', (v) => (H.hpPerRound = v)); set('AD', (v) => (H.baseAd = v)); set('AS', (v) => (H.attackSpeed = v));
set('L', (v) => (H.skills[0].damage.ap = v)); set('LB', (v) => (H.skills[0].damage.base = v)); set('W', (v) => (H.skills[0].beam.wall.ap = v));
set('CHG', (v) => (H.ult.charge = v)); set('O', (v) => (H.ult.damage.ap = v)); set('OB', (v) => (H.ult.damage.base = v));
set('LOCK', (v) => (H.ult.lock = v)); set('FOL', (v) => (H.ult.follow = v)); set('SPREAD', (v) => (H.skills[0].beam.spread = (v * Math.PI) / 180));
set('DELAY', (v) => (H.skills[0].beam.delay = v)); set('WB', (v) => (H.skills[0].beam.wall.base = v)); set('PULL', (v) => (H.skills[1].field.pull = v));
set('PB', (v) => (H.ult.upgrade.pool.base = v)); set('PA', (v) => (H.ult.upgrade.pool.ap = v)); set('DM', (v) => (H.doomMark = v)); set('AMP', (v) => (H.skills[1].field.autoAmp = v));
const N = +(e.N ?? 100);
const ROUNDS = (e.ROUNDS ?? '1,3,5,7,9,11,13').split(',').map(Number);
const foes = (e.FOES ?? 'brakka,lyra,pebble,wren,kesh,fizzwick,varro').split(',');
let grand = 0, gn = 0;
for (const round of ROUNDS) {
  const row: string[] = [];
  let all = 0, dur = 0, fights = 0;
  const dmg = { auto: 0, skill: 0, ult: 0 };
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const A = botBoard(round, i * 7 + 1, undefined, 'hektor', i % 2 ? 'opportunistic' : 'focused').board;
      if (e.PICK) A.upgrades = upgradesFor('hektor', round, e.PICK as 'a1' | 'a2');
      const B = botBoard(round, i * 13 + 5, undefined, foe, i % 3 ? 'focused' : 'opportunistic').board;
      const ia = { name: 'a', championId: 'hektor', round, board: A }, ib = { name: 'b', championId: foe, round, board: B };
      const r1 = simulate(ia, ib, i), r2 = simulate(ib, ia, i + 99991);
      if (r1.winner === 0) w++;
      if (r2.winner === 1) w++;
      dur += r1.duration + r2.duration; fights += 2;
      for (const k of ['auto', 'skill', 'ult'] as const) dmg[k] += r1.totals[0].dealt[k] + r2.totals[1].dealt[k];
    }
    all += w;
    row.push(`${foe} ${Math.round((100 * w) / (2 * N))}%`);
  }
  grand += all / (2 * N * foes.length); gn++;
  const t = dmg.auto + dmg.skill + dmg.ult;
  console.log(`r${round} ${Math.round((100 * all) / (2 * N * foes.length))}% | ${row.join('  ')} | ${(dur / fights).toFixed(1)}s | auto/skill/ult ${(100 * dmg.auto / t).toFixed(0)}/${(100 * dmg.skill / t).toFixed(0)}/${(100 * dmg.ult / t).toFixed(0)}`);
}
console.log(`avg ${Math.round((100 * grand) / gn)}%`);
