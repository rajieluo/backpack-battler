/**
 * Champion upgrades (Hektor, Roger Dec 3): after round 4 the player picks one skill to upgrade (A1 or A2), after
 * round 7 the other skill is upgraded too, and after round 10 the ultimate. Picks live on the board
 * (Board.upgrades), so fights, ghost snapshots and history boards all carry them.
 */
import { CHAMPIONS, ITEM_BY_ID } from '../data';
import type { Board, Upgrade } from './grid';

export type SkillUpgrade = 'a1' | 'a2';

/** Upgrades a champion has at `round` when its first pick was `first`. */
export function upgradesFor(championId: string, round: number, first: SkillUpgrade): Upgrade[] {
  const u = CHAMPIONS[championId]?.upgrades;
  if (!u || round < u.first) return [];
  const out: Upgrade[] = [first];
  if (round >= u.second) out.push(first === 'a1' ? 'a2' : 'a1');
  if (round >= u.ult) out.push('ult');
  return out;
}

/**
 * The first skill upgrade a bot takes: Lazer+ (A1, more damage) on a board with real AP, Field+ (A2, holds the enemy
 * for basic attacks and the Orbital Lazer) on one built around AD, attack speed or defence.
 */
export function botFirstPick(board: Board): SkillUpgrade {
  let ap = 0, other = 0;
  for (const p of board.items) {
    const s = ITEM_BY_ID[p.defId]?.stats ?? {};
    ap += s.ap ?? 0;
    other += (s.ad ?? 0) + (s.as ?? 0) * 60 + ((s.armor ?? 0) + (s.mr ?? 0)) / 2;
  }
  return ap >= other ? 'a1' : 'a2';
}

/** Is the player due to pick their first skill upgrade (it is round `first` or later and no pick is on the board)? */
export function needsUpgradePick(championId: string, round: number, board: Board): boolean {
  const u = CHAMPIONS[championId]?.upgrades;
  return !!u && round >= u.first && !board.upgrades?.some((x) => x === 'a1' || x === 'a2');
}

/** Hand out the upgrades that come with the round (the second skill, the ultimate) on top of the player's pick. */
export function grantUpgrades(championId: string, round: number, board: Board): void {
  const u = CHAMPIONS[championId]?.upgrades;
  if (!u) return;
  const first = (board.upgrades ?? []).find((x): x is SkillUpgrade => x === 'a1' || x === 'a2');
  // No pick yet when the second upgrade arrives (never picked): both skills come anyway.
  if (!first) {
    if (round >= u.second) board.upgrades = upgradesFor(championId, round, 'a1');
    return;
  }
  board.upgrades = upgradesFor(championId, round, first);
}

/** The player's pick: upgrade skill `slot` now. */
export function pickUpgrade(championId: string, round: number, board: Board, pick: SkillUpgrade): void {
  board.upgrades = upgradesFor(championId, round, pick);
}
