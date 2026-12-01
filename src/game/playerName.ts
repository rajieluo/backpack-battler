/**
 * The player's chosen name (Roger, Dec 1): entered on the main menu, kept on this device, and saved
 * with every ghost run so opponents see it. Names from other players are untrusted, so the same
 * cleanup runs when a ghost's name is shown.
 */

import { isOffensiveName } from './nameFilter';

export const NAME_MAX = 12;
const KEY = 'backpack-battler:player-name';
const ASKED_KEY = 'backpack-battler:player-name-asked';

/**
 * Names are letters, numbers and spaces only (Roger, Dec 1): anything else is dropped, spaces are
 * collapsed and trimmed, and the result is capped at NAME_MAX characters. Returns '' when nothing is left.
 */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9 ]+/g, '').replace(/ +/g, ' ').trim().slice(0, NAME_MAX).trim();
}

/** A cleaned name that is fine to show other players, or '' (offensive or empty). */
export function safeName(raw: unknown): string {
  const n = cleanName(raw);
  return n && !isOffensiveName(n) ? n : '';
}

/** Why a name can't be saved, or null if it can ('' is allowed: it clears the name). */
export function nameProblem(raw: string): string | null {
  const n = cleanName(raw);
  return n && isOffensiveName(n) ? 'Please pick a different name.' : null;
}

export function getPlayerName(): string {
  try { return safeName(localStorage.getItem(KEY)); } catch { return ''; }
}

/** Saves the cleaned name (an empty name clears it) and returns what was saved. */
export function setPlayerName(raw: string): string {
  const name = safeName(raw);
  try {
    if (name) localStorage.setItem(KEY, name);
    else localStorage.removeItem(KEY);
    localStorage.setItem(ASKED_KEY, '1');
  } catch { /* storage blocked: the name lasts this session only */ }
  return name;
}

/** True until the player has saved or skipped the name prompt once on this device. */
export function shouldAskName(): boolean {
  try { return !localStorage.getItem(ASKED_KEY) && !localStorage.getItem(KEY); } catch { return false; }
}
export function markNameAsked() {
  try { localStorage.setItem(ASKED_KEY, '1'); } catch { /* ignore */ }
}
