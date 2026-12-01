// Core component odds: `npx vite-node scripts/core-odds.ts` prints the chance that an item offer is a G.A. Sword or Big Staff, per round.
import { CHAMPION_LIST, ITEM_BY_ID } from '../src/data';
import { newRun, rollShop } from '../src/game/run';
const N = 20000;
const ids = ['ga_sword', 'big_staff'];
console.log('round | G.A. Sword | Big Staff | of Rare offers   (per item offer, averaged over champions)');
for (const round of [1, 3, 5, 6, 8, 10, 12]) {
  const c: Record<string, number> = { ga_sword: 0, big_staff: 0 };
  let n = 0, rare = 0;
  for (const ch of CHAMPION_LIST) {
    const run = newRun(7, ch.id);
    run.round = round;
    for (let k = 0; k < N / CHAMPION_LIST.length; k++) {
      run.rerolls = k;
      for (const o of run.shop) o.locked = false;
      rollShop(run);
      for (const o of run.shop) {
        const d = o.defId && ITEM_BY_ID[o.defId];
        if (!d) continue;
        n++;
        if (d.rarity === 'Rare') rare++;
        if (ids.includes(d.id)) c[d.id]++;
      }
    }
  }
  const p = (x: number, of: number) => `${((100 * x) / Math.max(1, of)).toFixed(2)}%`;
  console.log(`${String(round).padStart(5)} | ${p(c.ga_sword, n).padStart(10)} | ${p(c.big_staff, n).padStart(9)} | ${p(c.ga_sword, rare)} / ${p(c.big_staff, rare)}`);
}
