/**
 * Shareable run results (Roger, Dec 3): a Wordle-style text with one square per fight, plus a
 * link that opens a read-only view of the run's end screen.
 *
 * The link carries the whole result in the URL (`?r=...`), so it works on GitHub Pages (no server
 * routes), offline, and for runs that were never uploaded. It also carries the run id, which is
 * the run's key in the ghost pool (Supabase `ghost_runs.run_id` / artifact `ghostRuns3/<id>`),
 * so a later "fight this ghost" can load its boards from there.
 *
 * Format, dot separated: `<runId>.<champion>.<endedAt base36 s>.<rounds>[.<name>]`
 * - rounds: two characters per fight: `1`/`0` (won/lost), then the enemy champion's letter
 *   (uppercase = player ghost, lowercase = bot, `_`/`-` = unknown champion).
 * - name: the player's name with spaces as `_` (names are A-Z a-z 0-9 and spaces only).
 */
import { CHAMPIONS } from '../data';
import { START_LIVES, WINS_TO_WIN, type RoundRecord } from './run';
import type { PastRun } from './runHistory';
import { cleanName, safeName } from './playerName';

export const SHARE_PARAM = 'r';
/** The public game, used for links shared from anywhere else (the artifact prototype, a saved copy). */
export const PUBLIC_URL = 'https://rajieluo.github.io/backpack-battler/';

/** One letter per champion, fixed forever so old links keep decoding. New champions get a new letter. */
const LETTER: Record<string, string> = { brakka: 'b', lyra: 'l', pebble: 'p', wren: 'w', kesh: 'k', fizzwick: 'f', varro: 'v' };
const BY_LETTER = Object.fromEntries(Object.entries(LETTER).map(([id, l]) => [l, id]));

/** A run opened from a shared link. History rows have no boards or fight stats. */
export interface SharedRun extends PastRun {
  playerName?: string;
  /** Marks a run that came from a link (never saved to this device's past runs). */
  shared: true;
}

const losses = (h: RoundRecord[]) => h.filter((r) => !r.won).length;

/** Longest run of wins in a row. */
export function bestStreak(history: Pick<RoundRecord, 'won'>[]): number {
  let best = 0, cur = 0;
  for (const h of history) {
    cur = h.won ? cur + 1 : 0;
    best = Math.max(best, cur);
  }
  return best;
}

export function encodeShare(run: PastRun, playerName = ''): string {
  const rounds = run.history.map((h) => {
    const l = LETTER[h.champions?.[1] ?? ''];
    const c = l ? (h.ghost ? l.toUpperCase() : l) : h.ghost ? '-' : '_';
    return (h.won ? '1' : '0') + c;
  }).join('');
  const name = cleanName(playerName).replace(/ /g, '_');
  const parts = [run.runId.replace(/[^A-Za-z0-9-]/g, ''), run.championId, Math.floor(run.endedAt / 1000).toString(36), rounds];
  if (name) parts.push(name);
  return parts.join('.');
}

export function decodeShare(code: string | null | undefined): SharedRun | null {
  if (!code) return null;
  const [runId, championId, ended, rounds, name] = code.split('.');
  if (!runId || !championId || !CHAMPIONS[championId] || !rounds || rounds.length % 2 || !/^([01][A-Za-z_-])+$/.test(rounds)) return null;
  const history: RoundRecord[] = [];
  let wins = 0, lives = START_LIVES;
  for (let i = 0; i < rounds.length; i += 2) {
    const won = rounds[i] === '1';
    const c = rounds[i + 1];
    const enemyChamp = BY_LETTER[c.toLowerCase()];
    const ghost = c === '-' || (c !== '_' && c === c.toUpperCase());
    won ? wins++ : lives--;
    history.push({
      round: i / 2 + 1, won, wins, lives,
      enemy: enemyChamp ? CHAMPIONS[enemyChamp].name : ghost ? 'Player ghost' : 'Bot',
      ...(ghost ? { ghost: '?' } : {}),
      ...(enemyChamp ? { champions: [championId, enemyChamp] as [string, string] } : {}),
    });
  }
  const endedS = parseInt(ended ?? '', 36);
  const playerName = name ? safeName(name.replace(/_/g, ' ')) : '';
  return {
    shared: true, runId, championId, wins, lives: Math.max(0, lives),
    endedAt: Number.isFinite(endedS) ? endedS * 1000 : Date.now(), history,
    ...(playerName ? { playerName } : {}),
  };
}

/** Where a shared link points: this page when it is the hosted game or a dev server, else the public game. */
export function shareBase(loc: Pick<Location, 'protocol' | 'hostname' | 'origin' | 'pathname'> | undefined = typeof location !== 'undefined' ? location : undefined): string {
  if (loc && /^https?:$/.test(loc.protocol) && (loc.hostname.endsWith('github.io') || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1')) {
    return loc.origin + loc.pathname;
  }
  return PUBLIC_URL;
}

export function shareUrl(run: PastRun, playerName = '', base = shareBase()): string {
  return `${base}?${SHARE_PARAM}=${encodeShare(run, playerName)}`;
}

/**
 * The text to paste (format A, Roger's pick):
 *   Backpack Battler ⚔ Varrie
 *   🟩🟩🟥🟩🟩🟩🟥🟩🟩🟩🟩🟩
 *   10–2 🏆 Best streak 🔥6
 *   <link>
 */
export function shareText(run: PastRun, url: string): string {
  const champ = CHAMPIONS[run.championId]?.name.split(/[ ,]/)[0] ?? run.championId;
  const grid = run.history.map((h) => (h.won ? '🟩' : '🟥')).join('');
  const won = run.wins >= WINS_TO_WIN;
  const streak = bestStreak(run.history);
  const record = `${run.wins}–${losses(run.history)} ${won ? '🏆' : '💀'}${streak ? ` Best streak 🔥${streak}` : ''}`;
  return [`Backpack Battler ⚔ ${champ}`, grid, record, url].join('\n');
}

/** The shared run in this page's URL, if it was opened from a share link. */
export function sharedRunFromUrl(): SharedRun | null {
  if (typeof location === 'undefined') return null;
  try {
    return decodeShare(new URLSearchParams(location.search).get(SHARE_PARAM));
  } catch {
    return null;
  }
}

/** Drops the share code from the address bar once the visitor moves on to play. */
export function clearShareFromUrl() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has(SHARE_PARAM)) return;
    u.searchParams.delete(SHARE_PARAM);
    history.replaceState(null, '', u.toString());
  } catch { /* sandboxed page: leave the URL */ }
}
