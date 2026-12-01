// Champion vs champion win rates with bot boards: `npx vite-node scripts/bot-matrix.ts` (N fights per pair and round).
import { simulate } from '../src/sim/combat';
import { botBoard, type BotPersona } from '../src/game/bot';
import { CHAMPION_LIST, ITEM_BY_ID } from '../src/data';
const N = +(process.env.N ?? 150);
/** PERSONA=opportunistic to score the other bot persona. */
const P = (process.env.PERSONA ?? 'focused') as BotPersona;
const ids = CHAMPION_LIST.map((c) => c.id);
for (const round of (process.env.ROUNDS ?? '3,6,9,12').split(',').map(Number)) {
  const wins: Record<string, number> = Object.fromEntries(ids.map((i) => [i, 0]));
  const games: Record<string, number> = Object.fromEntries(ids.map((i) => [i, 0]));
  let dur = 0, n = 0;
  for (const a of ids) for (const b of ids) {
    if (a >= b) continue;
    for (let i = 0; i < N; i++) {
      const A = botBoard(round, i * 7 + 1, undefined, a, P).board, B = botBoard(round, i * 13 + 5, undefined, b, P).board;
      const r = simulate({ name: 'a', championId: a, round, board: A }, { name: 'b', championId: b, round, board: B }, i);
      wins[r.winner === 0 ? a : b]++; games[a]++; games[b]++; dur += r.duration; n++;
    }
  }
  console.log(`r${round}  ` + ids.map((c) => `${c} ${Math.round((100 * wins[c]) / games[c])}%`).join('  ') + `  avg ${(dur / n).toFixed(1)}s`);
}
if (process.env.SHOW) for (const c of ids) {
  const b = botBoard(+(process.env.SHOW), 42, undefined, c).board;
  console.log(c, b.items.map((i) => ITEM_BY_ID[i.defId]?.name).join(', '));
}
