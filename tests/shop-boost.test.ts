import { describe, it, expect } from 'vitest';
import { CHAMPION_LIST } from '../src/data';
import { itemPoolFor } from '../src/game/bot';
import { tierWeights, CORE_COMPONENTS, CORE_COMPONENT_BOOST } from '../src/game/run';

describe('core component shop boost', () => {
  it('makes G.A. Sword and Big Staff exactly CORE_COMPONENT_BOOST (2x) as likely within the Rare tier, for every champion', () => {
    for (const ch of CHAMPION_LIST) {
      const list = itemPoolFor(ch.id).filter((i) => i.rarity === 'Rare');
      const base = list.map((i) => (i.champion === ch.id ? 1.3 : 1));
      const baseTotal = base.reduce((a, b) => a + b, 0);
      const w = tierWeights(list, ch.id);
      const total = w.reduce((a, b) => a + b, 0);
      list.forEach((i, k) => {
        if (!CORE_COMPONENTS.has(i.id)) return;
        expect(w[k] / total).toBeCloseTo((CORE_COMPONENT_BOOST * base[k]) / baseTotal, 10);
      });
    }
  });
});
