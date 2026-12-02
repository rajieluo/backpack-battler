// Balance report: `npx vite-node scripts/balance.ts`
import { simulate, FATIGUE_START } from '../src/sim/combat';
import { botBoard, starterBoard } from '../src/game/bot';
import { ITEMS, priceOf, ITEM_BY_ID, getDef } from '../src/data';
import { cellCount, type Board, type Placed } from '../src/game/grid';

// PATCH='id:field=json;...' tweaks item defs for what-if runs
for (const p of (process.env.PATCH ?? '').split(';').filter(Boolean)) { const [id, kv] = p.split(':'); const [k, v] = kv.split('='); (ITEM_BY_ID[id] as any)[k] = JSON.parse(v); }
const N = Number(process.env.N ?? 400);
/** Champion both sides play (CHAMP=lyra to score items on the mage). */
const CH = process.env.CHAMP ?? 'brakka';
const fight = (a: Board, b: Board, round: number, seed: number) =>
  simulate({ name: 'a', championId: CH, round, board: a }, { name: 'b', championId: CH, round, board: b }, seed);
const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

console.log('\n== Fight length (bot vs bot) and how a full-budget player does vs the round bot ==');
console.log('round | median s | reach fatigue | player(100% gold) win | starter-only win');
for (const round of (process.env.ROUNDS ?? '1,3,6,9,12').split(',').map(Number)) {
  const durs: number[] = [];
  let fat = 0, pw = 0, sw = 0;
  for (let i = 0; i < N; i++) {
    const enemy = botBoard(round, 1000 + i).board;
    const r = fight(botBoard(round, 5000 + i).board, enemy, round, i);
    durs.push(r.duration);
    if (r.duration > FATIGUE_START) fat++;
    if (fight(botBoard(round, 9000 + i, 1).board, enemy, round, i).winner === 0) pw++;
    let u = 1;
    if (fight(starterBoard(() => u++), enemy, round, i).winner === 0) sw++;
  }
  console.log(`${String(round).padStart(5)} | ${med(durs).toFixed(1).padStart(8)} | ${pct(fat / N).padStart(13)} | ${pct(pw / N).padStart(21)} | ${pct(sw / N).padStart(16)}`);
}

if (process.env.SKIP_ITEMS) process.exit(0);
console.log('\n== Item value at round 7: win-rate gain from adding the item, vs a stronger bot (130% gold) ==');
console.log('Neighbour-based items are scored with 3/4 of their best-case neighbours in place (in both runs).');
const round = Number(process.env.ITEM_ROUND ?? 7);
const NEIGHBOUR: Record<string, string> = { weapon: 'wooden_sword', magic: 'blasting_wand', armor: 'iron_plate' };
// The sim only reads coordinates, so test items go in a spare area far from the real board.
const OX = 40, OY = 40;
function cluster(id: string | null, needs: string | undefined, k: number, uid0: number): Placed[] {
  const out: Placed[] = [];
  let uid = uid0;
  if (id) out.push({ uid: uid++, defId: id, x: OX, y: OY, rot: 0 });
  if (!needs) return out;
  const n = getDef(NEIGHBOUR[needs]);
  const x = id ? getDef(id) : null;
  const wx = x?.w ?? 1, hx = x?.h ?? 1;
  const sides = [
    { x: OX - n.w, y: OY }, { x: OX + wx, y: OY }, { x: OX, y: OY - n.h }, { x: OX, y: OY + hx },
  ];
  for (const sd of sides.slice(0, k)) out.push({ uid: uid++, defId: n.id, ...sd, rot: 0 });
  return out;
}
const rows: { id: string; gain: number; note: string }[] = [];
for (const it of ITEMS) {
  if (it.goldPerRound) continue;
  if (it.champion && it.champion !== CH) continue;
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(it.id)) continue;
  const syn = it.synergy;
  const k = syn ? Math.round(syn.max * 0.75) : 0;
  let wTest = 0, wCtrl = 0;
  for (let i = 0; i < N; i++) {
    const base = botBoard(round, 20000 + i, undefined, CH).board;
    const enemy = botBoard(round, 30000 + i, 1.3, CH).board;
    // control uses the same neighbours, just without the item
    const withItem: Board = { bags: base.bags, items: [...base.items, ...cluster(it.id, syn?.needs, k, 900)] };
    const ctrlCluster = cluster(it.id, syn?.needs, k, 900).slice(1);
    const without: Board = { bags: base.bags, items: [...base.items, ...ctrlCluster] };
    if (fight(withItem, enemy, round, i).winner === 0) wTest++;
    if (fight(without, enemy, round, i).winner === 0) wCtrl++;
  }
  rows.push({ id: it.id, gain: ((wTest - wCtrl) / N) * 100, note: syn ? `${k}/${syn.max} ${syn.needs} nbrs` : '' });
}
// Value target: gain should scale with price, with extra for each cell, and higher tiers more efficient.
// target = price * PTS_PER_GOLD * (1 + SIZE_BONUS * (cells - 1)) * TIER[rarity]
const PTS_PER_GOLD = 1.1, SIZE_BONUS = 0.1; // ratio 1.0 = on target
const TIER = { Common: 1, Rare: 1.1, Epic: 1.3, Legendary: 1.4 } as const;
console.log('item                    gain  price cells target  ratio  note');
for (const r of rows.sort((a, b) => b.gain - a.gain)) {
  const d = ITEM_BY_ID[r.id];
  const cells = cellCount(d.id);
  const price = priceOf(r.id);
  const target = price * PTS_PER_GOLD * (1 + SIZE_BONUS * (cells - 1)) * TIER[d.rarity];
  console.log(`${r.id.padEnd(22)} ${r.gain.toFixed(0).padStart(5)} ${String(price).padStart(6)} ${String(cells).padStart(5)} ${target.toFixed(0).padStart(6)} ${(r.gain / target).toFixed(2).padStart(6)}  ${r.note}`);
}
