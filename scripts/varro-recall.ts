// Blade Recall stats over bot fights: blades per ult, share of blades that pass through the enemy, slash rate. `npx vite-node scripts/varro-recall.ts`
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
let ults = 0, bladesOut = 0, bladeHits = 0, slashes = 0;
for (const foe of ['brakka','lyra','pebble','wren','kesh','fizzwick']) for (let i = 0; i < 40; i++) {
  const round = 1 + (i % 10);
  const A = botBoard(round, i * 7 + 1, undefined, 'varro', 'focused').board;
  const B = botBoard(round, i * 13 + 5, undefined, foe, 'focused').board;
  const r = simulate({ name: 'a', championId: 'varro', round, board: A }, { name: 'b', championId: foe, round, board: B }, i);
  for (const e of r.events) if (e.side === 0) {
    if (e.kind === 'ult') { ults++; bladesOut += e.amount; }
    if (e.kind === 'hit' && e.skill === 'Blade Recall') bladeHits++;
    if (e.kind === 'hit' && e.skill === 'Recall Slash') slashes++;
  }
}
console.log({ ults, bladesPerUlt: (bladesOut / ults).toFixed(2), bladeHitRate: (bladeHits / bladesOut).toFixed(2), slashRate: (slashes / ults).toFixed(2) });
