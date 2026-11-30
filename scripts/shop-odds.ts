// Shop odds report: `npx vite-node scripts/shop-odds.ts` prints the chance that an item offer (bags excluded) is each rarity, per round.
import { CHAMPION_LIST, RECIPES, ITEM_BY_ID, BAG_BY_ID } from '../src/data';
import { newRun, rollShop, MAX_SHOP_BAGS } from '../src/game/run';
const comps = new Set(RECIPES.flatMap((r) => [r.a, r.b]));
const N = 4000;
console.log(`round | Common | Rare (comp) | Epic | Legendary | bags (cap ${MAX_SHOP_BAGS})   (averaged over champions)`);
for (const round of [1, 3, 5, 6, 8, 10, 12]) {
  const c: Record<string, number> = { Common: 0, Rare: 0, RareComp: 0, Epic: 0, Legendary: 0 };
  let n = 0, rolls = 0, bagOffers = 0, maxBags = 0;
  for (const ch of CHAMPION_LIST) {
    const run = newRun(7, ch.id);
    run.round = round;
    for (let k = 0; k < N / CHAMPION_LIST.length; k++) {
      run.rerolls = k;
      for (const o of run.shop) o.locked = false;
      rollShop(run);
      rolls++;
      const nb = run.shop.filter((o) => o.defId && BAG_BY_ID[o.defId]).length;
      maxBags = Math.max(maxBags, nb);
      for (const o of run.shop) {
        if (o.defId && BAG_BY_ID[o.defId]) bagOffers++;
        const d = o.defId && ITEM_BY_ID[o.defId];
        if (!d) continue;
        n++;
        c[d.rarity]++;
        if (d.rarity === 'Rare' && comps.has(d.id)) c.RareComp++;
      }
    }
  }
  const p = (x: number) => `${Math.round((100 * x) / n)}%`;
  console.log(`${String(round).padStart(5)} | ${p(c.Common).padStart(6)} | ${p(c.Rare).padStart(4)} (${p(c.RareComp)}) | ${p(c.Epic).padStart(4)} | ${p(c.Legendary).padStart(9)} | bags/shop ${(bagOffers / rolls).toFixed(2)}, max ${maxBags}`);
}
