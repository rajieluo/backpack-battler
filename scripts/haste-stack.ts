// Haste stacking: win-rate gain from adding K Glimmering Motes (or other items) to a round bot board, vs a 130% gold bot.
// `CHAMP=lyra ITEM=glimmer_mote npx vite-node scripts/haste-stack.ts`
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import type { Board, Placed } from '../src/game/grid';
const N = Number(process.env.N ?? 600);
const round = Number(process.env.ROUND ?? 9);
const champs = (process.env.CHAMP ?? 'lyra,kesh,brakka,pebble,wren').split(',');
const item = process.env.ITEM ?? 'glimmer_mote';
const counts = (process.env.K ?? '1,2,4,6').split(',').map(Number);
const extra = (k: number): Placed[] => Array.from({ length: k }, (_, j) => ({ uid: 900 + j, defId: item, x: 40 + j * 3, y: 40, rot: 0 }));
for (const ch of champs) {
  const win = (k: number) => {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const base = botBoard(round, 20000 + i, undefined, ch).board;
      const enemy = botBoard(round, 30000 + i, 1.3, ch).board;
      const b: Board = { bags: base.bags, items: [...base.items, ...extra(k)] };
      if (simulate({ name: 'a', championId: ch, round, board: b }, { name: 'b', championId: ch, round, board: enemy }, i).winner === 0) w++;
    }
    return (100 * w) / N;
  };
  const w0 = win(0);
  console.log(`${ch.padEnd(7)} base ${w0.toFixed(0)}%  ` + counts.map((k) => { const d = win(k) - w0; return `+${k}: ${d.toFixed(1).padStart(5)} (${(d / k).toFixed(1)}/ea)`; }).join('  '));
}
