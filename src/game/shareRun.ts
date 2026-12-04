/**
 * Shareable run results (Roger, Dec 3): a Wordle-style text with one square per fight, plus a
 * link that opens a read-only view of the run's end screen.
 *
 * The link carries the whole result in the URL (`?r=...`), so it works on GitHub Pages (no server
 * routes), offline, and for runs that were never uploaded. It also carries the run id, which is
 * the run's key in the ghost pool (Supabase `ghost_runs.run_id` / artifact `ghostRuns3/<id>`),
 * so a later "fight this ghost" can load its boards from there.
 *
 * Format, dot separated: `<runId>.<champion>.<endedAt base36 s>.<rounds>[.<name>[.<my board>.<enemy board>]]`
 * - rounds: two characters per fight: `1`/`0` (won/lost), then the enemy champion's letter
 *   (uppercase = player ghost, lowercase = bot, `_`/`-` = unknown champion).
 * - name: the player's name with spaces as `_` (names are A-Z a-z 0-9 and spaces only); may be empty.
 * - boards (Roger, Dec 4): both boards of the last fight, 6 characters per bag/item: a 3-character
 *   hash of its id, then x, y and rotation digits. Decoded against today's catalog; unknown pieces
 *   are dropped, so the link stays short and renamed items still show (old ids hash to the new item).
 */
import { BAGS, BAG_BY_ID, CHAMPIONS, ITEMS, RENAMED_IDS } from '../data';
import type { Board, Placed, Rot } from './grid';
import { START_LIVES, WINS_TO_WIN, type RoundRecord } from './run';
import type { PastRun } from './runHistory';
import type { GhostRun } from './ghosts';
import { cleanName, safeName } from './playerName';

export const SHARE_PARAM = 'r';
/** The public game, used for links shared from anywhere else (the artifact prototype, a saved copy). */
export const PUBLIC_URL = 'https://rajieluo.github.io/backpack-battler/';

/** One letter per champion, fixed forever so old links keep decoding. New champions get a new letter. */
const LETTER: Record<string, string> = { brakka: 'b', lyra: 'l', pebble: 'p', wren: 'w', kesh: 'k', fizzwick: 'f', varro: 'v', hektor: 'h' };
const BY_LETTER = Object.fromEntries(Object.entries(LETTER).map(([id, l]) => [l, id]));

/** A run opened from a shared link. History rows have no boards or fight stats. */
export interface SharedRun extends PastRun {
  playerName?: string;
  /** Marks a run that came from a link (never saved to this device's past runs). */
  shared: true;
}

/** 3-character base36 hash of an item or bag id (djb2). */
export function idHash(id: string): string {
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
  return (h % 46656).toString(36).padStart(3, '0');
}
let byHash: Record<string, string> | null = null;
function idFromHash(h: string): string | undefined {
  if (!byHash) {
    byHash = {};
    for (const d of [...ITEMS, ...BAGS]) byHash[idHash(d.id)] = d.id;
    for (const [old, now] of Object.entries(RENAMED_IDS)) byHash[idHash(old)] ??= now;
  }
  return byHash[h];
}

export function encodeBoard(b: Board | undefined): string {
  if (!b) return '';
  return [...(b.bags ?? []), ...(b.items ?? [])]
    .filter((p) => p.x >= 0 && p.x < 10 && p.y >= 0 && p.y < 10)
    .map((p) => idHash(p.defId) + p.x + p.y + ((p.rot ?? 0) & 3)).join('');
}

export function decodeBoard(code: string | undefined): Board | undefined {
  if (!code || code.length % 6 || !/^[0-9a-z]+$/.test(code)) return undefined;
  const board: Board = { bags: [], items: [] };
  for (let i = 0, uid = 1; i < code.length; i += 6) {
    const id = idFromHash(code.slice(i, i + 3));
    if (!id) continue;
    const p: Placed = { uid: uid++, defId: id, x: +code[i + 3], y: +code[i + 4], rot: (+code[i + 5] & 3) as Rot };
    (BAG_BY_ID[id] ? board.bags : board.items).push(p);
  }
  return board.bags.length || board.items.length ? board : undefined;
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
  const last = run.history[run.history.length - 1];
  const boards = [encodeBoard(last?.board), encodeBoard(last?.enemyBoard)];
  if (name || boards.some(Boolean)) parts.push(name);
  if (boards.some(Boolean)) parts.push(...boards);
  return parts.join('.');
}

export function decodeShare(code: string | null | undefined): SharedRun | null {
  if (!code) return null;
  const [runId, championId, ended, rounds, name, mine, theirs] = code.split('.');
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
  const last = history[history.length - 1];
  const board = decodeBoard(mine), enemyBoard = decodeBoard(theirs);
  if (last && board) last.board = board;
  if (last && enemyBoard) last.enemyBoard = enemyBoard;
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
 * Short links (Roger, Dec 4): just the run id, e.g. `?r=mx87l9bm-14wbufm-j5zx`. The page loads the
 * run from the ghost pool (Supabase `ghost_runs`). Used whenever the run is stored there; otherwise
 * the long self-contained link above.
 */
export const shortShareUrl = (runId: string, base = shareBase()) => `${base}?${SHARE_PARAM}=${runId}`;
/** A short link's code is a bare run id (no dots); long codes always have dots. */
export const isShortCode = (code: string | null | undefined): code is string => !!code && /^[a-z0-9-]{6,40}$/.test(code);

/** A stored run as the shared results page shows it: every round with your board, both boards in the last fight. */
export function sharedFromGhost(g: GhostRun): SharedRun | null {
  if (!g || !CHAMPIONS[g.championId]) return null;
  const rounds = Object.values(g.rounds ?? {}).filter((r) => typeof r.won === 'boolean').sort((a, b) => a.round - b.round);
  if (!rounds.length) return null;
  const history: RoundRecord[] = rounds.map((r, i) => {
    const opp = r.fight?.opp;
    const champ = opp?.champion && CHAMPIONS[opp.champion] ? opp.champion : undefined;
    const ghost = opp?.kind === 'ghost';
    const last = i === rounds.length - 1;
    return {
      round: r.round, won: !!r.won,
      wins: r.wins + (r.won ? 1 : 0), lives: r.lives - (r.won ? 0 : 1),
      // Opponent's player name (Roger, Dec 4); runs logged before names were saved say "Player ghost".
      enemy: ghost ? safeName(opp?.name) || 'Player ghost' : 'Bot',
      ...(ghost ? { ghost: opp?.runId ?? '?' } : {}),
      ...(champ ? { champions: [g.championId, champ] as [string, string] } : {}),
      ...(r.fight ? { duration: r.fight.duration } : {}),
      board: r.board,
      ...(last && g.final?.enemyBoard ? { enemyBoard: g.final.enemyBoard } : {}),
    };
  });
  const end = history[history.length - 1];
  const name = safeName(g.playerName);
  return {
    shared: true, runId: g.runId, championId: g.championId,
    wins: g.finalWins ?? end.wins ?? 0, lives: Math.max(0, end.lives ?? 0),
    endedAt: rounds[rounds.length - 1].at ?? g.updatedAt, history,
    ...(name ? { playerName: name } : {}),
  };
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

/** The share code in this page's URL, if it was opened from a share link. */
export function shareCodeFromUrl(): string | null {
  if (typeof location === 'undefined') return null;
  try {
    return new URLSearchParams(location.search).get(SHARE_PARAM);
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
