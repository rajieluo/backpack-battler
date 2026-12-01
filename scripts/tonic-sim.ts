// Stamina Tonic value: `DUR=10 npx vite-node scripts/tonic-sim.ts`. Mirror fights where one side swaps an Apple for the Tonic.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST } from '../src/data/champions';
import { ITEMS } from '../src/data';
const dur = +(process.env.DUR ?? 20);
const tonic = ITEMS.find((i) => i.id === 'stamina_tonic')!;
tonic.haste!.duration = dur;
const SWAP = new Set(['apple', 'health_potion', 'whetstone', 'stamina_tonic']);
for (const round of [1, 3, 6, 10]) {
  let w = 0, n = 0;
  for (const c of CHAMPION_LIST) for (let i = 0; i < 120; i++) {
    const b = botBoard(round, i * 11 + 3, undefined, c.id).board;
    const slot = b.items.find((p) => SWAP.has(p.defId));
    if (!slot) continue;
    const base = { ...b, items: b.items.map((p) => p === slot ? { ...p, defId: 'apple' } : p) };
    const withT = { ...b, items: b.items.map((p) => p === slot ? { ...p, defId: 'stamina_tonic' } : p) };
    const r1 = simulate({ name: 'a', championId: c.id, round, board: withT }, { name: 'b', championId: c.id, round, board: base }, i);
    const r2 = simulate({ name: 'a', championId: c.id, round, board: base }, { name: 'b', championId: c.id, round, board: withT }, i + 999);
    if (r1.winner === 0) w++; if (r2.winner === 1) w++; n += 2;
  }
  console.log(`dur ${dur}s round ${round}: tonic vs apple mirror win ${(100 * w / n).toFixed(1)}% (n=${n})`);
}
