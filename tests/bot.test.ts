import { describe, expect, it } from 'vitest';
import { botBoard, botPersona } from '../src/game/bot';
import { CHAMPION_LIST, RECIPES } from '../src/data';

const crafted = new Set(RECIPES.map((r) => r.result));
const craftedCount = (persona: 'focused' | 'opportunistic') => {
  let n = 0;
  for (const c of CHAMPION_LIST) for (let s = 0; s < 8; s++) n += botBoard(8, s * 31 + 7, undefined, c.id, persona).board.items.filter((i) => crafted.has(i.defId)).length;
  return n;
};

describe('bot personas', () => {
  it('opportunistic bots end up with more combined items than focused ones', () => {
    expect(craftedCount('opportunistic')).toBeGreaterThan(craftedCount('focused'));
  }, 20000);
  it('bot opponents use both personas', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, s) => botPersona(s * 977 + 3)));
    expect(seen).toEqual(new Set(['focused', 'opportunistic']));
  });
  it('boards are the same for the same seed and persona', () => {
    const a = botBoard(9, 123, undefined, 'kesh', 'opportunistic').board;
    const b = botBoard(9, 123, undefined, 'kesh', 'opportunistic').board;
    expect(a).toEqual(b);
  });
});
