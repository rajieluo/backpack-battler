// Gauntlet boss tuner: `ONLY=brakka-5 npx vite-node scripts/gauntlet-tune.ts`
// Hill-climbs a boss's item list (add / drop / swap) toward the target player win rate, keeping the
// win rate even across player champions. Prints the best list found; copy it into src/data/bosses.ts.
import { simulate } from '../src/sim/combat';
import { botBoard, itemFit, itemPoolFor } from '../src/game/bot';
import { CHAMPION_LIST, ITEM_BY_ID, RARITY_MIN_ROUND } from '../src/data';
import { BOSSES } from '../src/data/bosses';
import { PROXY_MULT, packBoard } from '../src/game/gauntlet';
import { cellCount } from '../src/game/grid';
import { Rng } from '../src/sim/rng';
const P = +(process.env.P ?? 16), STEPS = +(process.env.STEPS ?? 30), MOVES = +(process.env.MOVES ?? 6);
const TARGET: Record<number, number> = { 5: 0.45, 10: 0.4, 15: 0.35 };
const champs = CHAMPION_LIST.map((c) => c.id);
const proxies = new Map<string, any>();
const proxy = (round: number, pc: string, i: number) => {
  const k = `${round}|${pc}|${i}`;
  if (!proxies.has(k)) proxies.set(k, botBoard(round, 60000 + i * 17 + round, PROXY_MULT[round], pc, i % 2 ? 'opportunistic' : 'focused').board);
  return proxies.get(k);
};
function evaluate(boss: string, round: number, items: string[]) {
  let board;
  try { board = packBoard(items); } catch { return null; }
  const per = champs.map((pc) => {
    let w = 0;
    for (let i = 0; i < P; i++) {
      const r = simulate({ name: 'p', championId: pc, round, board: proxy(round, pc, i) }, { name: 'b', championId: boss, round, board: structuredClone(board) }, i * 101 + 7);
      if (r.winner === 0) w++;
    }
    return w / P;
  });
  const all = per.reduce((s, x) => s + x, 0) / per.length;
  const spread = Math.max(...per) - Math.min(...per);
  return { per, all, score: Math.abs(all - TARGET[round]) * 2 + spread * 0.5 };
}
for (const b of BOSSES) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(b.id)) continue;
  const rng = new Rng(42);
  const maxEpic = b.round === 5 ? 1 : 99;
  const pool = itemPoolFor(b.championId)
    .filter((i) => RARITY_MIN_ROUND[i.rarity] <= b.round || (b.round === 5 && i.rarity === 'Epic'))
    .filter((i) => !i.goldPerRound && !i.synergy && !['Potion', 'Food'].some((t) => i.tags?.includes(t as any)))
    .filter((i) => i.rarity !== 'Legendary' || b.round === 15)
    .sort((x, y) => itemFit(b.championId, y.id) - itemFit(b.championId, x.id))
    .slice(0, 22).map((i) => i.id);
  const valid = (items: string[]) => items.filter((i) => ITEM_BY_ID[i].rarity === 'Epic').length <= maxEpic
    && items.filter((i) => ITEM_BY_ID[i].rarity === 'Legendary').length <= 1
    && items.reduce((s, i) => s + cellCount(i), 0) <= 50;
  let cur = [...b.items];
  let best = evaluate(b.championId, b.round, cur)!;
  console.log(`\n### ${b.id} start ${Math.round(best.all * 100)}% [${best.per.map((x) => Math.round(x * 100)).join(' ')}] ${cur.join(',')}`);
  for (let step = 0; step < STEPS; step++) {
    let improved = false;
    for (let m = 0; m < MOVES; m++) {
      const next = [...cur];
      const kind = rng.next();
      if (kind < 0.35 || next.length < 3) next.push(rng.pick(pool));
      else if (kind < 0.55) next.splice(Math.floor(rng.next() * next.length), 1);
      else next[Math.floor(rng.next() * next.length)] = rng.pick(pool);
      if (!valid(next)) continue;
      const e = evaluate(b.championId, b.round, next);
      if (e && e.score < best.score) { best = e; cur = next; improved = true; }
    }
    if (improved) console.log(`  step ${step}: ${Math.round(best.all * 100)}% [${best.per.map((x) => Math.round(x * 100)).join(' ')}] ${cur.join(',')}`);
  }
  console.log(`RESULT ${b.id} ${Math.round(best.all * 100)}% [${best.per.map((x) => Math.round(x * 100)).join(' ')}] ${JSON.stringify(cur)}`);
}
