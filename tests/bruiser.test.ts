import { describe, expect, it } from 'vitest';
import { simulate } from '../src/sim/combat';
import { ITEM_BY_ID, RECIPES, craftCost, priceOf } from '../src/data';
import { cellCount, type Board, type Placed } from '../src/game/grid';
import { itemPoolFor } from '../src/game/bot';

const bigBag = (): Placed[] => [
  { uid: 100, defId: 'backpack', x: 0, y: 0, rot: 0 },
  { uid: 101, defId: 'backpack', x: 4, y: 0, rot: 0 },
  { uid: 102, defId: 'backpack', x: 0, y: 3, rot: 0 },
  { uid: 103, defId: 'backpack', x: 4, y: 3, rot: 0 },
];
const p = (uid: number, defId: string): Placed => ({ uid, defId, x: 40 + uid * 5, y: 40, rot: 0 });
const f = (championId: string, ids: string[]) =>
  ({ name: 'x', championId, round: 8, board: { bags: bigBag(), items: ids.map((id, i) => p(i + 1, id)) } as Board });
const stunTimes = (ids: string[], champ = 'wren') =>
  simulate(f(champ, ids), f('brakka', ['spirit_mantle', 'bramble_mail']), 3)
    .events.filter((e) => e.kind === 'stun' && e.side === 0 && e.uid === -1).map((e) => e.t);

describe('bruiser tree: War Hammer → Colossus Maul', () => {
  it('Garnet Shard + Wooden Sword build the War Hammer; Ogre\'s Sash + War Hammer build the Colossus Maul', () => {
    expect(RECIPES).toContainEqual({ a: 'garnet_shard', b: 'wooden_sword', result: 'war_hammer' });
    expect(RECIPES).toContainEqual({ a: 'ogre_sash', b: 'war_hammer', result: 'colossus_maul' });
    expect(priceOf('colossus_maul')).toBe(Math.round(craftCost('colossus_maul')! * 1.25));
  });
  it('both are neutral, give HP and AD, and the Maul is an irregular 8-cell Epic', () => {
    for (const id of ['war_hammer', 'colossus_maul']) {
      const d = ITEM_BY_ID[id];
      expect(d.champion).toBeUndefined();
      expect(d.stats!.ad).toBeGreaterThan(0);
      expect(d.stats!.hp).toBeGreaterThan(0);
      for (const c of ['brakka', 'pebble', 'wren', 'lyra', 'kesh', 'fizzwick']) expect(itemPoolFor(c).some((i) => i.id === id)).toBe(true);
    }
    expect(ITEM_BY_ID.colossus_maul.rarity).toBe('Epic');
    expect(cellCount('colossus_maul')).toBe(8);
  });
  it('fast attackers cannot chain the stun: War Hammer at most once per second, Maul once per 2s', () => {
    const quick = ['quill_dagger', 'quill_dagger', 'quill_dagger', 'zephyr_charm'];
    for (const [id, cd] of [['war_hammer', 1], ['colossus_maul', 2]] as const) {
      const ts = stunTimes([id, ...quick]);
      expect(ts.length, id).toBeGreaterThan(2);
      for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1], id).toBeGreaterThanOrEqual(cd - 1e-6);
    }
  });
  it('Crushing Blow adds 2% of your own max HP to the hit', () => {
    // Wren with fast attacks: the first basic attack is a Crushing Blow, the next one (under 2s later) is not.
    // Use the first seed where nothing (e.g. a stun) delays the second auto past the 2s window.
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(f('wren', ['colossus_maul', 'quill_dagger', 'quill_dagger']), f('brakka', []), seed);
      const autos = r.events.filter((e) => e.kind === 'hit' && e.side === 0 && !e.skill && !e.magic);
      const [a, b] = autos;
      if (a?.kind !== 'hit' || b?.kind !== 'hit') throw new Error('no autos');
      if (b.t - a.t >= 2 && seed < 20) continue;
      expect(b.t - a.t).toBeLessThan(2);
      expect(a.crit || b.crit).toBe(false);
      expect(a.amount - b.amount).toBeCloseTo(r.snapshots[0].maxHp[0] * 0.02, -0.5);
      return;
    }
  });
});
