// Varrie matchups vs bots of every champion: `N=80 npx vite-node scripts/varro.ts` (ROUNDS=1,3,..., FOES=a,b).
// What-if overrides (no code edits): AD, AS, HP, HPR (HP per round), ARS (Arsenal AD per weapon), WAD (swing weapon-AD ratio),
// SAD (swing AD ratio), BAD (Blade Step AD ratio), CHG (ult charge), PB (AD per blade), SL (slash AD), ARM/MR (base).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPIONS } from '../src/data';
const V = CHAMPIONS.varro as any;
const e = process.env, num = (k: string) => (e[k] !== undefined ? +e[k]! : undefined);
if (num('AD') !== undefined) V.baseAd = num('AD');
if (num('AS') !== undefined) V.attackSpeed = num('AS');
if (num('HP') !== undefined) V.baseHp = num('HP');
if (num('HPR') !== undefined) V.hpPerRound = num('HPR');
if (num('ARS') !== undefined) V.arsenal.adPer = num('ARS');
if (num('WAD') !== undefined) V.skills[0].weaponSwing.wpnAd = num('WAD');
if (num('SAD') !== undefined) V.skills[0].weaponSwing.ad = num('SAD');
if (num('BAD') !== undefined) V.skills[1].damage.ad = num('BAD');
if (num('CHG') !== undefined) V.ult.charge = num('CHG');
if (num('PB') !== undefined) V.ult.perBlade.ad = num('PB');
if (num('SL') !== undefined) V.ult.slash.ad = num('SL');
if (num('ARM') !== undefined) V.baseArmor = num('ARM');
if (num('MR') !== undefined) V.baseMr = num('MR');
const N = +(e.N ?? 150);
const ROUNDS = (e.ROUNDS ?? '1,3,5,7,9,11,13').split(',').map(Number);
const foes = (e.FOES ?? 'brakka,lyra,pebble,wren,kesh,fizzwick').split(',');
let grand = 0, gn = 0;
for (const round of ROUNDS) {
  const row: string[] = [];
  let all = 0, dur = 0, fights = 0;
  const dmg = { auto: 0, skill: 0, ult: 0 };
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const A = botBoard(round, i * 7 + 1, undefined, 'varro', i % 2 ? 'opportunistic' : 'focused').board;
      const B = botBoard(round, i * 13 + 5, undefined, foe, i % 3 ? 'focused' : 'opportunistic').board;
      const ia = { name: 'a', championId: 'varro', round, board: A }, ib = { name: 'b', championId: foe, round, board: B };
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
