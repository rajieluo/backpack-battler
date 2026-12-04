/**
 * Unreleased champions (Roger, Dec 4): hidden from the champion picker, from bot opponents and from
 * other players' ghost pools until they're released. A dev can still play one on live, against the
 * current ghosts, by entering the champion's code as their player name (see game/devUnlock.ts).
 *
 * Each entry maps a champion id to a hash of its code (devCodeHash), so the code itself isn't
 * sitting in the page source. This is only obscurity: the game runs in the player's browser, so
 * anyone who digs into it can unlock a champion for themselves. It never changes what other players
 * see, because the pool filter runs on their own device.
 *
 * To release a champion, delete its line. Its recorded dev runs then join everyone's pool.
 */
export const UNRELEASED: Record<string, string> = {
  hektor: '2f31396b',
};

/** FNV-1a (32-bit) of the lowercased code, as 8 hex digits. */
export function devCodeHash(code: string): string {
  let h = 0x811c9dc5;
  const s = `bb-dev:${code.trim().toLowerCase()}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const isReleased = (championId: string) => !(championId in UNRELEASED);
