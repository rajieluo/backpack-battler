// Angel's Bargain value: `npx vite-node scripts/angel.ts` (N=600 by default).
// Win-rate gain from adding the item at rounds 7 and 10, per champion, vs a stronger bot (130% gold), same method as balance.ts.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPIONS } from '../src/data';
import type { Board } from '../src/game/grid';

const N = Number(process.env.N ?? 600);
const ID = process.env.ITEM ?? 'angels_bargain';
console.log(`${ID}: win-rate gain from adding it (N=${N} per cell)`);
console.log('champion  round  without  with   gain   revives  avg fight s');
for (const ch of process.env.CHAMPS?.split(',') ?? Object.keys(CHAMPIONS)) {
  for (const round of [7, 10]) {
    let wT = 0, wC = 0, rev = 0, dur = 0;
    for (let i = 0; i < N; i++) {
      const base = botBoard(round, 20000 + i, undefined, ch).board;
      const enemy = botBoard(round, 30000 + i, 1.3, ch).board;
      const withItem: Board = { bags: base.bags, items: [...base.items, { uid: 900, defId: ID, x: 40, y: 40, rot: 0 }] };
      const fight = (b: Board) => simulate({ name: 'a', championId: ch, round, board: b }, { name: 'b', championId: ch, round, board: enemy }, i);
      const r = fight(withItem);
      if (r.winner === 0) wT++;
      if (r.events.some((e) => e.kind === 'revive' && e.side === 0)) rev++;
      dur += r.duration;
      if (fight(base).winner === 0) wC++;
    }
    const p = (x: number) => `${((x / N) * 100).toFixed(1)}%`.padStart(6);
    console.log(`${ch.padEnd(9)} ${String(round).padStart(5)}  ${p(wC)}  ${p(wT)}  ${(((wT - wC) / N) * 100).toFixed(1).padStart(5)}  ${p(rev)}   ${(dur / N).toFixed(1)}`);
  }
}
