import { describe, expect, it } from 'vitest';
import { newRun, saveRun, loadRun } from '../src/game/run';
import { canTarget, planFor, setTarget, targetPlan } from '../src/game/target';

const own = (...ids: string[]) => ids.map((defId, uid) => ({ uid, defId }));

describe('build target', () => {
  it('only crafted items can be targets', () => {
    expect(canTarget('frostcore_aegis')).toBe(true);
    expect(canTarget('rimeguard_buckler')).toBe(true);
    expect(canTarget('iron_plate')).toBe(false);
    const run = newRun(1);
    setTarget(run, 'iron_plate');
    expect(run.target).toBeUndefined();
  });

  it('a purple with nothing owned needs both blues and their parts', () => {
    // Frostcore Aegis = Rimeguard Buckler (Iron Plate + Glimmering Mote) + Spiked Shield (shop-only blue).
    const p = planFor('frostcore_aegis', []);
    expect(p.done).toBe(false);
    expect([...p.want].sort()).toEqual(['frostcore_aegis', 'glimmer_mote', 'iron_plate', 'rimeguard_buckler', 'spiked_shield'].sort());
    expect(p.missing).toEqual(['iron_plate', 'glimmer_mote', 'spiked_shield']);
  });

  it('owned parts count and stop that branch', () => {
    const p = planFor('frostcore_aegis', own('iron_plate', 'wooden_sword', 'spiked_shield'));
    expect(p.uids).toEqual(new Set([0, 2]));
    expect(p.missing).toEqual(['glimmer_mote']);
    expect(p.want.has('iron_plate')).toBe(false);
    // An owned blue covers its own parts.
    const q = planFor('frostcore_aegis', own('rimeguard_buckler'));
    expect(q.want.has('iron_plate')).toBe(false);
    expect(q.missing).toEqual(['spiked_shield']);
  });

  it('owning the target means done', () => {
    expect(planFor('frostcore_aegis', own('frostcore_aegis')).done).toBe(true);
  });

  it('uses the backpack and storage, and survives save/load', () => {
    const run = newRun(9); // starts with Iron Plate in the backpack
    setTarget(run, 'rimeguard_buckler');
    const plan = targetPlan(run)!;
    expect(plan.missing).toEqual(['glimmer_mote']);
    const store: Record<string, string> = {};
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v), removeItem: (k: string) => delete store[k],
    };
    saveRun(run);
    expect(loadRun()!.target).toBe('rimeguard_buckler');
  });
});
