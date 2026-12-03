import type { Board, Rot } from './grid';
import { starterBoard } from './bot';
import type { RunState } from './run';

/**
 * Tutorial run (Roger, Dec 2): a short scripted Brakka run that shows a new player how to play.
 * Show, don't tell: each step is one short line plus a pointing hand, and the player does the action.
 * The shop, gold and opponents are fixed, actions other than the current step's are refused, and the
 * fights are seeded so the player wins them. Tutorial runs are never saved, recorded as ghosts or kept
 * in the run history.
 */

export const TUTORIAL_CHAMPION = 'brakka';
/** Fixed seed: same shop rolls and the same fights on every device (tests check that every fight is won). */
export const TUTORIAL_SEED = 20261202;
export const TUTORIAL_ROUNDS = 3;
/** Build target the tutorial works toward: Brakka's recommended item (src/data/recommended.ts). */
export const TUTORIAL_TARGET = 'angels_bargain';

const SEEN_KEY = 'backpack-battler:tutorial-seen';
export function tutorialSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true; // storage blocked: don't nag every visit
  }
}
export function markTutorialSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch { /* ignore */ }
}

/** Tutorial progress kept on the run: steps the player tapped "Next" on. */
export interface TutorialState {
  acked: string[];
}

/** Starting board: the usual Brakka start, laid out the same way every time. */
export function tutorialBoard(nextUid: () => number): Board {
  return {
    bags: [{ uid: nextUid(), defId: 'backpack', x: 2, y: 1, rot: 0 }],
    items: [
      { uid: nextUid(), defId: 'iron_plate', x: 2, y: 1, rot: 0 },
      { uid: nextUid(), defId: 'wooden_sword', x: 4, y: 1, rot: 0 },
    ],
  };
}

/** Shop offers per round, and after the round-2 reroll. Locked offers keep their slot. */
const SHOPS: Record<string, string[]> = {
  '1:0': ['garnet_shard', 'warded_bracer', 'quill_dagger', 'apple', 'primer_tome'],
  '2:0': ['satchel', 'ga_sword', 'garnet_shard', 'pouch', 'apple'],
  '2:1': ['troll_hide', 'ga_sword', 'quill_dagger', 'garnet_shard', 'warded_bracer'],
  '3:0': ['garnet_shard', 'ga_sword', 'apple', 'quill_dagger', 'spiked_shield'],
};
export function tutorialShop(round: number, rerolls: number): string[] {
  return SHOPS[`${round}:${rerolls}`] ?? SHOPS[`${round}:0`] ?? SHOPS['3:0'];
}

/** Gold at the start of each tutorial round: exactly what the step needs (round 2: bags + one reroll, not the sword). */
export const TUTORIAL_GOLD: Record<number, number> = { 1: 6, 2: 7, 3: 7 };

/** Scripted opponents, weakest first. Boards are the champions' own starting items. */
const ENEMIES: { name: string; championId: string; extra?: { defId: string; x: number; y: number; rot: Rot }[] }[] = [
  { name: 'Practice dummy', championId: 'lyra' },
  { name: 'Practice dummy', championId: 'wren' },
  { name: 'Practice dummy', championId: 'kesh' },
];
export function tutorialEnemy(round: number): { name: string; championId: string; board: Board } {
  const e = ENEMIES[Math.min(ENEMIES.length, Math.max(1, round)) - 1];
  let uid = 1;
  const board = starterBoard(() => uid++, e.championId);
  for (const x of e.extra ?? []) board.items.push({ ...x, uid: uid++ });
  return { name: e.name, championId: e.championId, board };
}

/** One line shown during each tutorial fight. */
export const FIGHT_TIPS: Record<number, string> = {
  1: 'Fights play out on their own. Your items power Brakka.',
  2: 'Tap Q, W or R below to see a skill\'s range.',
  3: "Angel's Bargain brings Brakka back once if he falls.",
};

// ---------------------------------------------------------------------------------------------
// Steps

/** Where the pointing hand and glow go. The shop scene turns these into screen positions. */
export type Anchor =
  | { at: 'card'; defId: string }
  | { at: 'lock'; defId: string }
  | { at: 'spot'; defId: string; x: number; y: number; rot: Rot }
  | { at: 'item'; defId: string }
  | { at: 'bench'; defId: string }
  | { at: 'benchFree' }
  | { at: 'reroll' }
  | { at: 'fight' }
  | { at: 'target' };

/** Something the player tries in the shop; the tutorial allows only what the current step asks for. */
export type Action =
  | { kind: 'buy'; defId: string; to: 'board'; x: number; y: number; rot: Rot }
  | { kind: 'buy'; defId: string; to: 'bench' }
  | { kind: 'buy'; defId: string; to: 'combine'; onto: string }
  | { kind: 'move'; defId: string; to: 'board'; x: number; y: number; rot: Rot }
  | { kind: 'move'; defId: string; to: 'bench' }
  | { kind: 'combine'; defId: string; onto: string }
  | { kind: 'rotate'; defId: string; where: 'board' | 'bench' }
  | { kind: 'sell'; defId: string }
  | { kind: 'lock'; defId: string }
  | { kind: 'reroll' }
  | { kind: 'fight' }
  | { kind: 'target' };

export interface TutorialStep {
  id: string;
  round: number;
  /** One short line. */
  text: string;
  /** Optional smaller second line. */
  tip?: string;
  /** Drag from -> to (animated hand), or tap. */
  from?: Anchor;
  to?: Anchor;
  tap?: Anchor;
  /** Step needs a "Got it" tap (nothing to do in the shop). */
  ack?: boolean;
  done: (run: RunState) => boolean;
  allows: (a: Action) => boolean;
}

const owned = (run: RunState, defId: string) => [...run.board.items, ...run.bench].some((i) => i.defId === defId);
const inBench = (run: RunState, defId: string) => run.bench.find((i) => i.defId === defId);
const bagAt = (run: RunState, defId: string, x: number, y: number, odd?: boolean) =>
  run.board.bags.some((b) => b.defId === defId && b.x === x && b.y === y && (odd === undefined || b.rot % 2 === (odd ? 1 : 0)));
const itemAt = (run: RunState, defId: string, x: number, y: number) => run.board.items.some((i) => i.defId === defId && i.x === x && i.y === y);
const acked = (run: RunState, id: string) => !!run.tutorial?.acked.includes(id);
const sameRot = (a: Rot, b: Rot) => a % 2 === b % 2;

const BRACER = { defId: 'warded_bracer', x: 5, y: 1, rot: 0 as Rot };
const SATCHEL = { defId: 'satchel', x: 6, y: 1, rot: 0 as Rot };
const POUCH = { defId: 'pouch', x: 6, y: 3, rot: 1 as Rot };
/** Round 3: the Wooden Sword turned sideways fills the Pouch. */
const SWORD_SPOT = { defId: 'wooden_sword', x: 6, y: 3, rot: 1 as Rot };
const swordTurned = (r: RunState) => r.board.items.some((i) => i.defId === 'wooden_sword' && i.rot % 2 === 1);

export const STEPS: TutorialStep[] = [
  // ---- round 1: buy, combine, build target, fight ----
  {
    id: 'buy', round: 1,
    text: 'Drag the Warded Bracer into your backpack.',
    tip: 'Buying is just dragging a card. 🪙 is your gold.',
    from: { at: 'card', defId: 'warded_bracer' }, to: { at: 'spot', ...BRACER },
    done: (r) => owned(r, 'warded_bracer') || owned(r, 'chain_hauberk'),
    allows: (a) => a.kind === 'buy' && a.defId === 'warded_bracer' &&
      ((a.to === 'board' && a.x === BRACER.x && a.y === BRACER.y && sameRot(a.rot, BRACER.rot)) || (a.to === 'combine' && a.onto === 'iron_plate')),
  },
  {
    id: 'combine', round: 1,
    text: 'Drop the Bracer onto the Iron Plate.',
    tip: 'Two parts make a stronger item.',
    from: { at: 'item', defId: 'warded_bracer' }, to: { at: 'item', defId: 'iron_plate' },
    done: (r) => owned(r, 'chain_hauberk'),
    allows: (a) => a.kind === 'combine' && a.defId === 'warded_bracer' && a.onto === 'iron_plate',
  },
  {
    id: 'target', round: 1, ack: true,
    text: "🎯 Your goal: Angel's Bargain, Brakka's best item.",
    tip: 'Shop cards it needs get a 🎯. One part to go: an H.A. Sword.',
    tap: { at: 'target' },
    done: (r) => acked(r, 'target'),
    allows: () => false,
  },
  {
    id: 'fight1', round: 1,
    text: 'Ready? Fight!',
    tip: 'Fights play out on their own.',
    tap: { at: 'fight' },
    done: () => false,
    allows: (a) => a.kind === 'fight',
  },
  // ---- round 2: bags, storage, rotating, lock, reroll ----
  {
    id: 'satchel', round: 2,
    text: 'Bags add room. Drag the Satchel to the glow.',
    tip: 'Bags go next to your backpack.',
    from: { at: 'card', defId: 'satchel' }, to: { at: 'spot', ...SATCHEL },
    done: (r) => bagAt(r, 'satchel', SATCHEL.x, SATCHEL.y),
    allows: (a) => a.kind === 'buy' && a.defId === 'satchel' && a.to === 'board' && a.x === SATCHEL.x && a.y === SATCHEL.y,
  },
  {
    id: 'pouch', round: 2,
    text: 'Now drag the Pouch into storage.',
    tip: 'Storage holds items and bags for later. It is not used in fights.',
    from: { at: 'card', defId: 'pouch' }, to: { at: 'benchFree' },
    done: (r) => owned(r, 'pouch') || r.board.bags.some((b) => b.defId === 'pouch'),
    allows: (a) => a.kind === 'buy' && a.defId === 'pouch' && a.to === 'bench',
  },
  {
    id: 'turn', round: 2,
    text: 'Tap the Pouch twice to turn it.',
    tip: 'While dragging, a second-finger tap turns it too.',
    tap: { at: 'bench', defId: 'pouch' },
    done: (r) => (inBench(r, 'pouch')?.rot ?? 0) % 2 === 1 || r.board.bags.some((b) => b.defId === 'pouch'),
    allows: (a) => a.kind === 'rotate' && a.defId === 'pouch',
  },
  {
    id: 'place-pouch', round: 2,
    text: 'Drag the Pouch to the glow.',
    from: { at: 'bench', defId: 'pouch' }, to: { at: 'spot', ...POUCH },
    done: (r) => bagAt(r, 'pouch', POUCH.x, POUCH.y, true),
    allows: (a) => (a.kind === 'move' && a.defId === 'pouch' && a.to === 'board' && a.x === POUCH.x && a.y === POUCH.y && sameRot(a.rot, POUCH.rot)) ||
      (a.kind === 'rotate' && a.defId === 'pouch'),
  },
  {
    id: 'lock', round: 2,
    text: 'Short on 🪙 for the H.A. Sword? Lock it.',
    tip: 'Locked cards stay through rerolls and into next round.',
    tap: { at: 'lock', defId: 'ga_sword' },
    done: (r) => r.shop.some((o) => o.defId === 'ga_sword' && o.locked) || owned(r, 'ga_sword') || owned(r, TUTORIAL_TARGET),
    allows: (a) => a.kind === 'lock' && a.defId === 'ga_sword',
  },
  {
    id: 'reroll', round: 2,
    text: 'Reroll for new cards.',
    tip: 'See? The locked sword stays.',
    tap: { at: 'reroll' },
    done: (r) => r.rerolls > 0,
    allows: (a) => a.kind === 'reroll',
  },
  {
    id: 'fight2', round: 2,
    text: 'Fight!',
    tip: 'Opponents get tougher each round.',
    tap: { at: 'fight' },
    done: () => false,
    allows: (a) => a.kind === 'fight',
  },
  // ---- round 3: turn a weapon, move it, finish the build, fight ----
  {
    id: 'turn-sword', round: 3,
    text: 'Weapons turn too. Tap the Wooden Sword twice.',
    tip: 'Or, while dragging it, tap with a second finger.',
    tap: { at: 'item', defId: 'wooden_sword' },
    done: (r) => swordTurned(r) || owned(r, TUTORIAL_TARGET),
    allows: (a) => (a.kind === 'rotate' && a.defId === 'wooden_sword') ||
      (a.kind === 'move' && a.defId === 'wooden_sword' && a.to === 'board' && a.x === SWORD_SPOT.x && a.y === SWORD_SPOT.y && sameRot(a.rot, SWORD_SPOT.rot)),
  },
  {
    id: 'move', round: 3,
    text: 'Make room: drag it sideways into the Pouch.',
    from: { at: 'item', defId: 'wooden_sword' }, to: { at: 'spot', ...SWORD_SPOT },
    done: (r) => itemAt(r, 'wooden_sword', SWORD_SPOT.x, SWORD_SPOT.y) && swordTurned(r) || owned(r, TUTORIAL_TARGET),
    allows: (a) => (a.kind === 'move' && a.defId === 'wooden_sword' && a.to === 'board' && a.x === SWORD_SPOT.x && a.y === SWORD_SPOT.y && sameRot(a.rot, SWORD_SPOT.rot)) ||
      (a.kind === 'rotate' && a.defId === 'wooden_sword'),
  },
  {
    id: 'build', round: 3,
    text: 'Drop the H.A. Sword onto your Chain Hauberk.',
    tip: 'Buy and combine in one drag.',
    from: { at: 'card', defId: 'ga_sword' }, to: { at: 'item', defId: 'chain_hauberk' },
    done: (r) => owned(r, TUTORIAL_TARGET),
    allows: (a) => a.kind === 'buy' && a.defId === 'ga_sword' && a.to === 'combine' && a.onto === 'chain_hauberk',
  },
  {
    id: 'fight3', round: 3,
    text: "Angel's Bargain built! Fight!",
    tip: 'It revives Brakka once per fight.',
    tap: { at: 'fight' },
    done: () => false,
    allows: (a) => a.kind === 'fight',
  },
];

/** The step the player is on, or null once the scripted rounds are over. */
export function currentStep(run: RunState): TutorialStep | null {
  if (!run.tutorial) return null;
  return STEPS.find((s) => s.round === run.round && !s.done(run)) ?? null;
}

/** 1-based position of a step and the total, for the "3 / 14" counter. */
export const stepNumber = (s: TutorialStep) => ({ n: STEPS.indexOf(s) + 1, of: STEPS.length });

export const tutorialOver = (run: RunState) => !!run.tutorial && run.round > TUTORIAL_ROUNDS;

/** Can the player do `a` right now? Outside the tutorial everything is allowed. */
export function tutorialAllows(run: RunState, a: Action): boolean {
  if (!run.tutorial) return true;
  const s = currentStep(run);
  return !!s && s.allows(a);
}

export function ackStep(run: RunState, id: string): void {
  if (run.tutorial && !run.tutorial.acked.includes(id)) run.tutorial.acked.push(id);
}
