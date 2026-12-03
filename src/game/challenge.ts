/**
 * "Beat my profile" challenges (Roger, Dec 3): a normal run where every round's opponent is one of
 * the challenged player's saved runs (up to 5) at random, at that round. Runs that ended before the
 * round sit out; the same run never comes twice in a row. You beat the profile by finishing with
 * more wins than its runs' average.
 *
 * Challenge runs keep their own save slot, are never recorded into the ghost pool and never count
 * toward lifetime stats (like the tutorial), but they are kept in Past runs.
 */
import type { GhostRun } from './ghosts';
import { restoreBoard } from './ghosts';
import { safeName } from './playerName';
import { Rng, hashSeed } from '../sim/rng';
import type { Board } from './grid';

export interface ChallengeState {
  /** The profile being challenged. */
  ownerId: string;
  ownerName: string;
  /** Its saved runs as they were when the challenge started. */
  runs: (GhostRun & { savedName?: string })[];
  /** Average final wins of those runs: beat it to win the challenge. */
  target: number;
  /** Set once the result has been posted. */
  posted?: boolean;
}

export function newChallenge(ownerId: string, ownerName: string, runs: (GhostRun & { savedName?: string })[]): ChallengeState {
  const target = runs.length ? runs.reduce((s, r) => s + (r.finalWins ?? 0), 0) / runs.length : 0;
  return { ownerId, ownerName: safeName(ownerName) || 'A player', runs, target: Math.round(target * 10) / 10 };
}

export interface ChallengeOpponent {
  runId: string;
  championId: string;
  board: Board;
  dropped: string[];
  name: string;
  wins: number;
  lives: number;
}

/**
 * This round's opponent: one of the profile's runs that reached the round, at random (seeded by
 * the run), skipping the one fought last round when there's another. If every run ended before this
 * round, the deepest run's final board stands in.
 */
export function challengeOpponent(c: ChallengeState, seed: number, round: number, lastRunId?: string): ChallengeOpponent | null {
  const key = String(round);
  let pool = c.runs.filter((r) => r.rounds[key]);
  if (pool.length > 1) pool = pool.filter((r) => r.runId !== lastRunId);
  let chosen: GhostRun | undefined;
  let snapKey = key;
  if (pool.length) {
    const rng = new Rng(hashSeed(seed, 'challenge', round));
    chosen = pool[Math.floor(rng.next() * pool.length)];
  } else {
    const lastRound = (r: GhostRun) => Math.max(0, ...Object.keys(r.rounds).map(Number));
    chosen = [...c.runs].sort((a, b) => lastRound(b) - lastRound(a))[0];
    if (chosen) snapKey = String(lastRound(chosen));
  }
  const snap = chosen?.rounds[snapKey];
  if (!chosen || !snap) return null;
  const { board, dropped } = restoreBoard(snap.board);
  if (!board.bags.length) return null;
  return { runId: chosen.runId, championId: chosen.championId, board, dropped, name: c.ownerName, wins: snap.wins, lives: snap.lives };
}

/** True when a finished run beat the profile. */
export const beatsProfile = (c: ChallengeState, wins: number) => wins > c.target;
