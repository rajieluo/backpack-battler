// Thorns tuning: `TS=2 TW=4 TF=2 TB=2 TR=0.02 npx vite-node scripts/thorns-tune.ts` (Spiked Shield / Thornweave / Frostcore / ult base / ult armor ratio).
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { BRAKKA, ITEM_BY_ID } from '../src/data';
const e = process.env;
const N = +(e.N ?? 150);
const set = (id: string, v?: string) => { const d = ITEM_BY_ID[id] as { stats?: { thorns?: number } }; if (v && d?.stats) d.stats.thorns = +v; };
set('spiked_shield', e.TS); set('bramble_mail', e.TW); set('frostcore_aegis', e.TF);
const U = BRAKKA.ult;
if (U.kind === 'taunt') { if (e.TB) U.thorns.base = +e.TB; if (e.TR) U.thorns.armor = +e.TR; }
const foes = ['lyra', 'pebble', 'wren', 'kesh'];
for (const round of (e.R ?? '1,3,5,8,11,14').split(',').map(Number)) {
  const row: string[] = [];
  for (const foe of foes) {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const a = botBoard(round, i * 7 + 1, undefined, 'brakka');
      const b = botBoard(round, i * 13 + 5, undefined, foe);
      const r = simulate({ name: 'a', championId: 'brakka', round, board: a.board }, { name: 'b', championId: foe, round, board: b.board }, i);
      if (r.winner === 0) w++;
    }
    row.push(`${foe} ${(100 * w / N).toFixed(0)}%`);
  }
  console.log(`r${round} brakka vs ${row.join('  ')}`);
}
