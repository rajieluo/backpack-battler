import { describe, expect, it } from 'vitest';
import { applyResult, buy, fight, newRun, reroll, sell, isOver, move, rotate, combine, combineOnto, combinePartner, buyTo, rollShop, MAX_SHOP_BAGS } from '../src/game/run';
import { priceOf, BAG_BY_ID } from '../src/data';

describe('run', () => {
  it('starts with a backpack, Iron Plate, Wooden Sword and 6 gold', () => {
    const run = newRun(123);
    expect(run.gold).toBe(6);
    expect(run.board.items.map((i) => i.defId).sort()).toEqual(['iron_plate', 'wooden_sword']);
    expect(run.shop.every((o) => o.defId)).toBe(true);
  });

  it('shop rolls are reproducible from the seed', () => {
    expect(newRun(5).shop).toEqual(newRun(5).shop);
  });

  it('buying spends gold and selling refunds half', () => {
    const run = newRun(77);
    run.gold = 50;
    const before = run.gold;
    const r = buy(run, 0);
    expect(r.ok).toBe(true);
    expect(run.gold).toBeLessThan(before);
    const uid = run.uidCounter - 1;
    const g = run.gold;
    expect(sell(run, uid)).toBe(true);
    expect(run.gold).toBeGreaterThan(g);
  });

  it('reroll costs 1 gold and keeps locked offers', () => {
    const run = newRun(9);
    run.shop[0].locked = true;
    const kept = run.shop[0].defId;
    reroll(run);
    expect(run.gold).toBe(5);
    expect(run.shop[0].defId).toBe(kept);
  });

  it('a locked offer stays through rerolls and into the next round', () => {
    const run = newRun(11);
    run.gold = 20;
    run.shop[2].locked = true;
    const kept = run.shop[2].defId;
    reroll(run);
    reroll(run);
    expect(run.shop[2].defId).toBe(kept);
    applyResult(run, fight(run));
    expect(run.shop[2].defId).toBe(kept);
    expect(run.shop[2].locked).toBe(true);
    // Buying it clears the lock
    run.gold = 99;
    buy(run, 2);
    expect(run.shop[2].locked).toBe(false);
  });

  it('items move between storage and backpack and rotate', () => {
    const run = newRun(3);
    const sword = run.board.items.find((i) => i.defId === 'wooden_sword')!;
    expect(move(run, sword.uid, { where: 'bench' })).toBe(true);
    expect(run.bench).toHaveLength(1);
    expect(move(run, sword.uid, { where: 'board', x: 4, y: 3, rot: 1 })).toBe(true);
    // turning upright at the bottom edge nudges it up instead of hanging off the bag
    expect(rotate(run, sword.uid)).toBe(true);
    expect(run.board.items.find((i) => i.uid === sword.uid)).toMatchObject({ rot: 2, x: 4, y: 2 });
  });

  it('rotation steps through all four quarter turns', () => {
    const run = newRun(3);
    const sword = run.board.items.find((i) => i.defId === 'wooden_sword')!;
    move(run, sword.uid, { where: 'bench' });
    const seen = [sword.rot];
    for (let i = 0; i < 4; i++) { rotate(run, sword.uid); seen.push(run.bench[0].rot); }
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });

  it('a full run finishes', () => {
    const run = newRun(2024);
    let guard = 0;
    while (!isOver(run) && guard++ < 30) applyResult(run, fight(run));
    expect(isOver(run)).toBe(true);
  });

  it('combines an adjacent recipe pair in the shop', () => {
    const run = newRun(5);
    run.board.items = [
      { uid: 900, defId: 'iron_plate', x: 2, y: 1, rot: 0 },
      { uid: 901, defId: 'warded_bracer', x: 4, y: 1, rot: 0 },
    ];
    run.board.bags.push({ uid: 902, defId: 'satchel', x: 6, y: 1, rot: 0 });
    const r = combine(run, 901);
    expect(r).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.board.items.map((i) => i.defId)).toEqual(['chain_hauberk']);
    expect(combine(run, 999).ok).toBe(false);
  });

  it('does not auto-merge recipe pairs when the fight starts', () => {
    const run = newRun(5);
    run.board.items = [
      { uid: 900, defId: 'iron_plate', x: 2, y: 1, rot: 0 },
      { uid: 901, defId: 'warded_bracer', x: 4, y: 1, rot: 0 },
    ];
    run.board.bags.push({ uid: 902, defId: 'satchel', x: 6, y: 1, rot: 0 });
    const setup = fight(run);
    expect(setup.merged).toHaveLength(0);
    expect(run.board.items.map((i) => i.defId).sort()).toEqual(['iron_plate', 'warded_bracer']);
  });

  it('combines by dropping one part onto its partner, from the backpack or storage', () => {
    const run = newRun(6);
    run.board.items = [
      { uid: 900, defId: 'iron_plate', x: 2, y: 1, rot: 0 },
      { uid: 901, defId: 'wooden_sword', x: 4, y: 1, rot: 0 },
    ];
    run.bench = [{ uid: 902, defId: 'warded_bracer', rot: 0 }];
    expect(combineOnto(run, 901, 900).ok).toBe(false); // not a recipe
    expect(combineOnto(run, 902, 900)).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.bench).toHaveLength(0);
    expect(run.board.items.map((i) => i.defId).sort()).toEqual(['chain_hauberk', 'wooden_sword']);
  });

  it('combines items in storage: the result keeps the storage slot', () => {
    const run = newRun(6);
    run.board.items = [{ uid: 900, defId: 'wooden_sword', x: 2, y: 1, rot: 0 }];
    run.bench = [
      { uid: 901, defId: 'apple', rot: 0 },
      { uid: 902, defId: 'iron_plate', rot: 0 },
      { uid: 903, defId: 'warded_bracer', rot: 0 },
    ];
    // storage onto storage
    expect(combineOnto(run, 903, 902)).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.bench.map((b) => b.defId)).toEqual(['apple', 'chain_hauberk']);
    expect(run.board.items.map((i) => i.defId)).toEqual(['wooden_sword']);
    // backpack onto storage: result goes to storage, backpack spot frees up
    run.bench.push({ uid: 904, defId: 'leech_fang', rot: 0 });
    expect(combineOnto(run, 900, 904)).toEqual({ ok: true, result: 'leech_blade' });
    expect(run.board.items).toHaveLength(0);
    expect(run.bench.map((b) => b.defId)).toEqual(['apple', 'chain_hauberk', 'leech_blade']);
  });

  it('Combine button works for storage items, preferring a storage partner', () => {
    const run = newRun(6);
    run.board.items = [{ uid: 900, defId: 'iron_plate', x: 2, y: 1, rot: 0 }];
    run.bench = [
      { uid: 901, defId: 'warded_bracer', rot: 0 },
      { uid: 902, defId: 'iron_plate', rot: 0 },
    ];
    expect(combinePartner(run, 901)).toEqual({ partner: 902, result: 'chain_hauberk' });
    expect(combine(run, 901)).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.bench.map((b) => b.defId)).toEqual(['chain_hauberk']);
    expect(run.board.items.map((i) => i.defId)).toEqual(['iron_plate']);
    // A backpack item with its partner only in storage: the result stays in the backpack.
    run.bench.push({ uid: 903, defId: 'warded_bracer', rot: 0 });
    expect(combine(run, 900)).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.board.items.map((i) => i.defId)).toEqual(['chain_hauberk']);
    expect(run.bench.map((b) => b.defId)).toEqual(['chain_hauberk']);
  });

  it('drag-to-buy can combine with a storage item', () => {
    const run = newRun(8);
    run.gold = 20;
    run.bench = [{ uid: 900, defId: 'iron_plate', rot: 0 }];
    run.shop[0] = { defId: 'warded_bracer', locked: false };
    expect(buyTo(run, 0, { combine: 900 })).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.bench.map((b) => b.defId)).toEqual(['chain_hauberk']);
  });

  it('drag-to-buy places the offer where it is dropped, or combines it', () => {
    const run = newRun(8);
    run.gold = 20;
    run.board.items = [{ uid: 900, defId: 'iron_plate', x: 2, y: 1, rot: 0 }];
    run.shop[0] = { defId: 'apple', locked: false };
    run.shop[1] = { defId: 'warded_bracer', locked: true };
    run.shop[2] = { defId: 'wooden_sword', locked: false };
    expect(buyTo(run, 0, { where: 'board', x: 0, y: 0, rot: 0 }).ok).toBe(false); // off the bag
    expect(buyTo(run, 0, { where: 'board', x: 5, y: 3, rot: 0 }).ok).toBe(true);
    expect(run.board.items.some((i) => i.defId === 'apple' && i.x === 5 && i.y === 3)).toBe(true);
    expect(buyTo(run, 1, { combine: 900 })).toEqual({ ok: true, result: 'chain_hauberk' });
    expect(run.shop[1]).toEqual({ defId: null, locked: false });
    expect(buyTo(run, 2, { where: 'bench' }).ok).toBe(true);
    expect(run.bench.map((b) => b.defId)).toEqual(['wooden_sword']);
    expect(run.gold).toBe(20 - 3 - 3 - 3);
  });

  it('buys a bag into storage, then places it next to the backpack from there', () => {
    const run = newRun(9);
    run.gold = 10;
    run.board.bags = [{ uid: 800, defId: 'backpack', x: 0, y: 0, rot: 0 }];
    run.shop[0] = { defId: 'satchel', locked: false };
    expect(buyTo(run, 0, { where: 'bench' }).ok).toBe(true);
    expect(run.bench.map((b) => b.defId)).toEqual(['satchel']);
    expect(run.board.bags).toHaveLength(1);
    expect(run.gold).toBe(10 - priceOf('satchel'));
    const uid = run.bench[0].uid;
    expect(move(run, uid, { where: 'board', x: 7, y: 4, rot: 0 })).toBe(false); // not touching a bag
    expect(move(run, uid, { where: 'board', x: 4, y: 0, rot: 0 })).toBe(true);
    expect(run.bench).toHaveLength(0);
    expect(run.board.bags.some((b) => b.defId === 'satchel' && b.x === 4)).toBe(true);
  });

  it('a shop never holds more than MAX_SHOP_BAGS bags, locked ones included', () => {
    for (const round of [1, 3, 6, 10]) {
      const run = newRun(11);
      run.round = round;
      for (let k = 0; k < 3000; k++) {
        run.rerolls = k;
        rollShop(run);
        const bags = run.shop.filter((o) => o.defId && BAG_BY_ID[o.defId]);
        expect(bags.length).toBeLessThanOrEqual(MAX_SHOP_BAGS);
        // Lock any bags so they count against the cap on the next roll.
        for (const o of run.shop) o.locked = !!(o.defId && BAG_BY_ID[o.defId]);
      }
    }
  });
});
