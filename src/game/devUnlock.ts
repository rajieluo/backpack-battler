/**
 * Dev unlocks (Roger, Dec 4): entering an unreleased champion's code as your player name unlocks
 * that champion on this device (entering it again locks it). Your real name is left as it was.
 * Unlocked champions show in the picker with a 🧪 tag; their runs are recorded as usual, but only
 * devices that have unlocked the champion are ever matched against them (see GhostPool.matchup).
 */
import { CHAMPION_LIST, UNRELEASED, devCodeHash, isReleased, type ChampionDef } from '../data';

const KEY = 'backpack-battler:dev-unlocks';

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}

function save(ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids));
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked */ }
}

/** True if this device may play the champion and meet its ghosts: released, or dev-unlocked here. */
export const isUnlocked = (championId: string) => isReleased(championId) || load().includes(championId);

/** Unreleased champions unlocked on this device (that exist in this build). */
export const devUnlocked = (): ChampionDef[] => CHAMPION_LIST.filter((c) => !isReleased(c.id) && load().includes(c.id));

/** Champions in the picker: released ones plus this device's dev unlocks. */
export const playableChampions = (): ChampionDef[] => CHAMPION_LIST.filter((c) => isUnlocked(c.id));

/** Champions bots may play: released only, so no one meets an unreleased champion through a bot. */
export const releasedChampions = (): ChampionDef[] => CHAMPION_LIST.filter((c) => isReleased(c.id));

/**
 * If the text is an unreleased champion's code, toggles that champion's unlock and says what
 * happened; otherwise null (it's an ordinary name).
 */
export function tryDevCode(raw: string): { championId: string; name: string; unlocked: boolean } | null {
  const h = devCodeHash(raw);
  const id = Object.keys(UNRELEASED).find((k) => UNRELEASED[k] === h);
  if (!id) return null;
  const ids = load();
  const unlocked = !ids.includes(id);
  save(unlocked ? [...ids, id] : ids.filter((x) => x !== id));
  const name = CHAMPION_LIST.find((c) => c.id === id)?.name ?? id;
  return { championId: id, name, unlocked };
}
