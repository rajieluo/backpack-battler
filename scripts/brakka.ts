// Brakka matchups: `npx vite-node scripts/brakka.ts` (N fights per cell).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA } from '../src/data';
const N = +(process.env.N ?? 300);
// Tuning knobs: CH (charge), CPA (charge per auto), TA (taunt s), SH (shield % max HP), TB/TR/TD (thorns base / armor ratio / duration).
const U = BRAKKA.ult;
if (U.kind === 'taunt') {
  const e = process.env;
  if (e.CH) U.charge = +e.CH;
  if (e.CPA) U.chargePerAuto = +e.CPA;
  if (e.TA) U.taunt = +e.TA;
  if (e.SH) U.shieldMaxHp = +e.SH;
  if (e.TB) U.thorns.base = +e.TB;
  if (e.TR) U.thorns.armor = +e.TR;
  if (e.TD) U.thorns.duration = +e.TD;
}
const foes = ['lyra', 'pebble', 'wren', 'kesh'];
for (const round of (process.env.R ?? '1,3,5,8,11,14').split(',').map(Number)) {
  const row: string[] = [];
  let dur = 0, n = 0, ults = 0, ultDmg = 0, dealt = 0, stuns = 0;
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const a = botBoard(round, i * 7 + 1, undefined, 'brakka');
      const b = botBoard(round, i * 13 + 5, undefined, foe);
      const r = simulate({ name: 'a', championId: 'brakka', round, board: a.board }, { name: 'b', championId: foe, round, board: b.board }, i);
      if (r.winner === 0) w++;
      dur += r.duration; n++;
      ults += r.events.filter((e) => e.kind === 'ult' && e.side === 0).length;
      const d = r.totals[0].dealt;
      ultDmg += d.ult; dealt += d.auto + d.skill + d.ult + d.thorns;
    }
    row.push(`${foe} ${(100 * w / N).toFixed(0)}%`);
  }
  console.log(`r${round} brakka vs ${row.join('  ')}  dur ${(dur / n).toFixed(1)}s  ults/fight ${(ults / n).toFixed(2)}  ult share ${(100 * ultDmg / dealt).toFixed(0)}%`);
}
