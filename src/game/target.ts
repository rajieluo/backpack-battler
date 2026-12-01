import { RECIPES } from '../data';
import type { RunState } from './run';

/**
 * Build target (Roger, Dec 1): the player picks a blue or purple item they are building toward,
 * and the parts they still need are highlighted in the shop, with the parts they already own marked
 * in the backpack and storage. Stored on the run so it carries across rounds.
 */

/** One step of a target's recipe tree. `have` = an owned item covers it, so its own parts aren't needed. */
export interface TargetNode {
  id: string;
  have: boolean;
  parts?: [TargetNode, TargetNode];
}

export interface TargetPlan {
  target: string;
  /** The finished item is already owned. */
  done: boolean;
  tree: TargetNode;
  /** Owned items (uids) that count toward the target. */
  uids: Set<number>;
  /** Item ids still missing at any level: buying any of these gets you closer (the target itself included). */
  want: Set<string>;
  /** The lowest-level missing parts, in recipe order: what is left to buy if you craft everything. */
  missing: string[];
}

const recipeOf = (id: string) => RECIPES.find((r) => r.result === id);

/** Only crafted items (made from two parts) can be targets. */
export const canTarget = (id: string) => !!recipeOf(id);

/** Works out which owned items count toward `target` and which parts are still needed. */
export function planFor(target: string, owned: { uid: number; defId: string }[]): TargetPlan {
  const pool = [...owned];
  const uids = new Set<number>();
  const want = new Set<string>();
  const missing: string[] = [];
  const walk = (id: string): TargetNode => {
    const i = pool.findIndex((p) => p.defId === id);
    if (i >= 0) {
      uids.add(pool[i].uid);
      pool.splice(i, 1);
      return { id, have: true };
    }
    want.add(id);
    const r = recipeOf(id);
    if (!r) {
      missing.push(id);
      return { id, have: false };
    }
    return { id, have: false, parts: [walk(r.a), walk(r.b)] };
  };
  const tree = walk(target);
  return { target, done: tree.have, tree, uids, want, missing };
}

/** The run's current target plan, or null without a target. Everything you own (backpack and storage) counts. */
export function targetPlan(run: RunState): TargetPlan | null {
  if (!run.target || !canTarget(run.target)) return null;
  return planFor(run.target, [...run.board.items, ...run.bench]);
}

/** Sets (or with null clears) the run's build target. */
export function setTarget(run: RunState, id: string | null): void {
  run.target = id && canTarget(id) ? id : undefined;
}
