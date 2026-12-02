import type { Board } from '../game/grid';
import { simulate } from './combat';
import { hashSeed } from './rng';

/** How an opponent mostly deals damage (Roger, Dec 2: shown as a small icon on enemy previews). */
export type DamageKind = 'physical' | 'magic' | 'mixed';

export interface DamageProfile {
  kind: DamageKind;
  /** Share of raw (pre-armor/MR) damage that is physical, 0..1. */
  physical: number;
}

/** At or above this physical share the opponent counts as physical; at or below 1 - this, magic. */
export const MOSTLY = 0.65;

export const kindOf = (physical: number): DamageKind => (physical >= MOSTLY ? 'physical' : physical <= 1 - MOSTLY ? 'magic' : 'mixed');

const SEEDS = 2;
const cache = new Map<string, DamageProfile>();

/**
 * Damage split of a champion + board, measured from real fights rather than guessed from stats: the board fights a
 * copy of itself (so the answer doesn't depend on who is looking) and every hit's raw damage, before armor and MR,
 * is counted as physical or magic. That covers champion skills, item procs, burns, crit and attack speed alike.
 */
export function damageProfile(championId: string, board: Board, round: number): DamageProfile {
  const key = `${championId}|${round}|${boardKey(board)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let phys = 0, magic = 0;
  for (let s = 0; s < SEEDS; s++) {
    const r = simulate(
      { name: 'A', championId, round, board },
      { name: 'B', championId, round, board },
      hashSeed('damage-profile', s),
    );
    for (const e of r.events) {
      if (e.kind !== 'hit') continue;
      const raw = e.amount + e.blocked;
      if (e.magic) magic += raw; else phys += raw;
    }
  }
  const physical = phys + magic > 0 ? phys / (phys + magic) : 0.5;
  const p = { kind: kindOf(physical), physical };
  if (cache.size > 200) cache.clear();
  cache.set(key, p);
  return p;
}

const boardKey = (b: Board) =>
  JSON.stringify([b.bags.map((g) => [g.defId, g.x, g.y, g.rot]), b.items.map((i) => [i.defId, i.x, i.y, i.rot])]);
