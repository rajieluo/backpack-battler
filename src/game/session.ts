import type { BattleSetup, RunState } from './run';

/** The run in progress, shared between scenes. */
export const session: { run: RunState | null; battle: BattleSetup | null } = { run: null, battle: null };
