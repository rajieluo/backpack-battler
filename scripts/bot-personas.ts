// Bot personas head to head: `npx vite-node scripts/bot-personas.ts` (N fights per champion pair and round).
// Each fight: an opportunistic bot vs a focused bot, champions drawn from every pair, sides alternated.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST, RECIPES } from '../src/data';
const N = +(process.env.N ?? 40);
const ids = CHAMPION_LIST.map((c) => c.id);
const crafted = new Set(RECIPES.map((r) => r.result));
for (const round of (process.env.ROUNDS ?? '3,6,9,12').split(',').map(Number)) {
  let opp = 0, n = 0, oppCrafted = 0, focCrafted = 0;
  const byChamp: Record<string, [number, number]> = Object.fromEntries(ids.map((c) => [c, [0, 0]]));
  for (const a of ids) for (const b of ids) for (let i = 0; i < N; i++) {
    const O = botBoard(round, i * 7 + 1, undefined, a, 'opportunistic').board;
    const F = botBoard(round, i * 13 + 5, undefined, b, 'focused').board;
    oppCrafted += O.items.filter((x) => crafted.has(x.defId)).length;
    focCrafted += F.items.filter((x) => crafted.has(x.defId)).length;
    const oFirst = i % 2 === 0;
    const r = oFirst
      ? simulate({ name: 'o', championId: a, round, board: O }, { name: 'f', championId: b, round, board: F }, i)
      : simulate({ name: 'f', championId: b, round, board: F }, { name: 'o', championId: a, round, board: O }, i);
    const won = oFirst ? r.winner === 0 : r.winner === 1;
    if (won) opp++;
    n++;
    byChamp[a][0] += won ? 1 : 0;
    byChamp[a][1]++;
  }
  console.log(`r${round}  opportunist wins ${Math.round((100 * opp) / n)}% vs focused  | crafted items per board: opp ${(oppCrafted / n).toFixed(1)} focused ${(focCrafted / n).toFixed(1)}  | opp win by champ: ` +
    ids.map((c) => `${c} ${Math.round((100 * byChamp[c][0]) / byChamp[c][1])}%`).join(' '));
}
