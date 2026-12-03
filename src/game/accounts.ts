/**
 * Player accounts, saved ghosts and ghost challenges (Roger, Dec 3).
 *
 * - Account: a unique username + password. In the hosted game (Supabase) it upgrades the player's
 *   anonymous user in place, so its id, ghost runs and everything else carry over. Signing in on
 *   another device brings the same account back. In the prototype artifact, the claude.ai profile
 *   is the account (no sign-up).
 * - Profile: up to MAX_SAVED finished runs the player saved (every round's board), each named.
 * - Challenges ("Beat my profile", Roger): a player's profile sent to another player by username, or
 *   shared as a link. The challenger plays a normal run where every round's opponent is one of the
 *   profile's runs at random, at that round (game/challenge.ts). They beat the profile with more
 *   wins than its runs' average, and the result goes back to the profile's owner.
 *
 * Tables and policies: supabase/migrations/0003_accounts.sql.
 */
import type { GhostRun, GhostRound } from './ghosts';
import { GAME_BUILD, GHOST_VERSION } from './ghosts';
import type { PastRun } from './runHistory';
import { cleanName, safeName } from './playerName';
import { isOffensiveName } from './nameFilter';
import { AuthError, RestError, supabaseAuth, supabaseConfig, supabaseRest, type AnonAuth, type SupabaseConfig } from './supabaseStore';

export const MAX_SAVED = 5;
export const USERNAME_MIN = 3;
export const GHOST_NAME_MAX = 30;
export const PASSWORD_MIN = 6;

export interface Profile { id: string; username: string }

export interface SavedGhost {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  championId: string;
  /** Final record of the run. */
  wins: number;
  lives: number;
  rounds: number;
  createdAt: number;
  run: GhostRun;
}

export interface Challenge {
  id: string;
  fromId: string;
  fromName: string;
  createdAt: number;
}

export interface ChallengeResult {
  id: string;
  /** The profile that was challenged. */
  ownerId: string;
  ownerName: string;
  playerName: string;
  championId: string;
  wins: number;
  lives: number;
  /** The profile's average wins when the run started. */
  target: number;
  beat: boolean;
  createdAt: number;
  /** Played by you (vs. someone playing your ghost). */
  mine: boolean;
}

export interface AccountService {
  kind: 'supabase' | 'shared';
  /** Username + password sign-up and sign-in (hosted game). False in the artifact, where the claude.ai profile is the account. */
  passwords: boolean;
  /** Sending to a player by username, and challenge links. */
  sendByName: boolean;
  links: boolean;
  me(): Promise<Profile | null>;
  register(username: string, password: string): Promise<Profile>;
  signIn(username: string, password: string): Promise<Profile>;
  signOut(): Promise<void>;
  myGhosts(): Promise<SavedGhost[]>;
  /** Everyone's saved runs, newest first (artifact only: there are no links or names to send to there). */
  browse?(): Promise<SavedGhost[]>;
  saveGhost(run: GhostRun, name: string): Promise<SavedGhost>;
  deleteGhost(id: string): Promise<void>;
  /** A player's profile and its saved runs (for a challenge), or null if there's no such player. */
  profile(ownerId: string): Promise<{ owner: Profile; ghosts: SavedGhost[] } | null>;
  /** Sends your profile to a player's challenge inbox. */
  send(username: string): Promise<void>;
  inbox(): Promise<Challenge[]>;
  dismiss(challengeId: string): Promise<void>;
  /** Results on your profile and your own challenge runs, newest first. */
  results(): Promise<ChallengeResult[]>;
  postResult(r: Omit<ChallengeResult, 'id' | 'createdAt' | 'mine' | 'ownerName'>): Promise<void>;
}

/** A message for the player (wrong password, name taken, ...). */
export class AccountError extends Error {}

/** Why a username can't be used, or null. Same characters as player names (Roger): letters, numbers, spaces. */
export function usernameProblem(raw: string): string | null {
  const n = cleanName(raw);
  if (n.length < USERNAME_MIN) return `At least ${USERNAME_MIN} letters or numbers.`;
  if (isOffensiveName(n)) return 'Please pick a different name.';
  return null;
}

/**
 * Supabase sign-in needs an email, so the username becomes a placeholder address that nobody
 * receives mail at ("Confirm email" is off). Hex-encoded so any name maps to a valid address,
 * case-insensitively, the same way the unique index on profiles compares names.
 */
export const EMAIL_DOMAIN = (import.meta.env?.VITE_ACCOUNT_EMAIL_DOMAIN as string | undefined)?.trim() || 'players.backpackbattler.app';
export function usernameEmail(username: string): string {
  const hex = [...new TextEncoder().encode(cleanName(username).toLowerCase())].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `u${hex}@${EMAIL_DOMAIN}`;
}

/**
 * A saved-ghost copy of a finished run, rebuilt from its round history (each round's board and
 * record going into that fight). Rounds without a stored board are left out. Null if none have one.
 */
export function ghostFromPastRun(past: PastRun, ownerId: string | null = null, playerName?: string): GhostRun | null {
  const rounds: Record<string, GhostRound> = {};
  for (const h of past.history) {
    if (!h.board || h.wins === undefined || h.lives === undefined) continue;
    rounds[String(h.round)] = {
      round: h.round, won: h.won, board: h.board,
      wins: h.wins - (h.won ? 1 : 0), lives: h.lives + (h.won ? 0 : 1),
    };
  }
  if (!Object.keys(rounds).length) return null;
  return {
    v: GHOST_VERSION, runId: past.runId, championId: past.championId, ownerId,
    ...(playerName ? { playerName } : {}),
    source: 'player', build: GAME_BUILD, createdAt: past.endedAt, updatedAt: past.endedAt,
    rounds, done: true, finalWins: past.wins,
  };
}

export function cleanGhostName(raw: string): string {
  return raw.replace(/[^A-Za-z0-9 '!?.,&-]+/g, '').replace(/ +/g, ' ').trim().slice(0, GHOST_NAME_MAX).trim();
}

const roundCount = (run: GhostRun) => Object.keys(run.rounds).length;

// --- Supabase --------------------------------------------------------------------------------

const PROFILE_KEY = 'backpack-battler:account:v1';

function readCachedProfile(): Profile | null {
  try { return JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null'); } catch { return null; }
}
function writeCachedProfile(p: Profile | null) {
  try { p ? localStorage.setItem(PROFILE_KEY, JSON.stringify(p)) : localStorage.removeItem(PROFILE_KEY); } catch { /* blocked */ }
}

interface GhostRow {
  id: string; owner_id: string; name: string; champion: string; wins: number; lives: number; rounds: number;
  created_at: string; data: GhostRun; owner?: { username: string } | null;
}
const fromGhostRow = (r: GhostRow): SavedGhost => ({
  id: r.id, ownerId: r.owner_id, ownerName: safeName(r.owner?.username) || 'A player', name: r.name,
  championId: r.champion, wins: r.wins, lives: r.lives, rounds: r.rounds, createdAt: Date.parse(r.created_at), run: r.data,
});
const GHOST_SELECT = 'id,owner_id,name,champion,wins,lives,rounds,created_at,data,owner:profiles(username)';

export function supabaseAccounts(cfg: SupabaseConfig, auth: AnonAuth = supabaseAuth(cfg)): AccountService {
  const rest = supabaseRest(auth);
  const json = async (path: string, init?: RequestInit) => (await rest(path, init)).json();
  let profile: Profile | null = readCachedProfile();
  if (profile && auth.userId && profile.id !== auth.userId) profile = null;

  const loadProfile = async (id: string): Promise<Profile | null> => {
    const rows: { id: string; username: string }[] = await json(`profiles?select=id,username&id=eq.${id}`);
    return rows[0] ? { id: rows[0].id, username: rows[0].username } : null;
  };
  const setProfile = (p: Profile | null) => { profile = p; writeCachedProfile(p); return p; };
  const needProfile = async () => {
    const p = await svc.me();
    if (!p) throw new AccountError('Create an account first.');
    return p;
  };

  const svc: AccountService = {
    kind: 'supabase',
    passwords: true,
    sendByName: true,
    links: true,

    async me() {
      await auth.token();
      const id = auth.userId;
      if (!id) return null;
      if (profile?.id === id) return profile;
      return setProfile(await loadProfile(id));
    },

    async register(username, password) {
      const name = cleanName(username);
      const problem = usernameProblem(name);
      if (problem) throw new AccountError(problem);
      if (password.length < PASSWORD_MIN) throw new AccountError(`Password: at least ${PASSWORD_MIN} characters.`);
      if (await svc.me()) throw new AccountError('You already have an account. Sign out first.');
      // Claim the name first (unique, case-insensitive), as the current anonymous user.
      try {
        await rest('profiles', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id: auth.userId, username: name }) });
      } catch (e) {
        if (e instanceof RestError && e.status === 409) throw new AccountError('That name is taken.');
        throw e;
      }
      // Then make the anonymous user permanent: placeholder email, then the password.
      try {
        await auth.updateUser({ email: usernameEmail(name) });
        await auth.updateUser({ password });
        await auth.refreshNow();
      } catch (e) {
        await rest(`profiles?id=eq.${auth.userId}`, { method: 'DELETE' }).catch(() => {});
        throw authMessage(e);
      }
      return setProfile({ id: auth.userId!, username: name })!;
    },

    async signIn(username, password) {
      const name = cleanName(username);
      if (!name || !password) throw new AccountError('Enter your name and password.');
      try {
        await auth.signIn(usernameEmail(name), password);
      } catch (e) {
        throw authMessage(e);
      }
      const p = await loadProfile(auth.userId!);
      return setProfile(p ?? { id: auth.userId!, username: name })!;
    },

    async signOut() {
      auth.signOut();
      setProfile(null);
      await auth.token(); // a fresh anonymous player
    },

    async myGhosts() {
      const p = await svc.me();
      if (!p) return [];
      const rows: GhostRow[] = await json(`saved_ghosts?select=${GHOST_SELECT}&owner_id=eq.${p.id}&order=created_at.desc`);
      return rows.map(fromGhostRow);
    },

    async saveGhost(run, name) {
      const p = await needProfile();
      const label = cleanGhostName(name) || 'My run';
      const row = {
        owner_id: p.id, name: label, run_id: run.runId, champion: run.championId,
        wins: run.finalWins ?? 0, lives: lastLives(run), rounds: roundCount(run), build: run.build,
        data: { ...run, ownerId: p.id, playerName: p.username },
      };
      try {
        const rows: GhostRow[] = await json(`saved_ghosts?select=${GHOST_SELECT}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
        return fromGhostRow(rows[0]);
      } catch (e) {
        if (e instanceof RestError && e.status === 409) throw new AccountError('This run is already saved.');
        if (e instanceof RestError && /up to 5 runs/.test(e.message)) throw new AccountError(`Your profile holds up to ${MAX_SAVED} runs. Delete one first.`);
        throw e;
      }
    },

    async deleteGhost(id) {
      await rest(`saved_ghosts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async profile(ownerId) {
      if (!/^[0-9a-f-]{36}$/i.test(ownerId)) return null;
      const owner = await loadProfile(ownerId);
      if (!owner) return null;
      const rows: GhostRow[] = await json(`saved_ghosts?select=${GHOST_SELECT}&owner_id=eq.${ownerId}&order=created_at.desc`);
      return { owner, ghosts: rows.map(fromGhostRow) };
    },

    async send(username) {
      const me = await needProfile();
      const name = cleanName(username);
      if (!name) throw new AccountError('Enter a player name.');
      const found: { id: string; username: string }[] = await json(`profiles?select=id,username&username=ilike.${encodeURIComponent(name.replace(/[%_]/g, ''))}`);
      const to = found.find((f) => f.username.toLowerCase() === name.toLowerCase());
      if (!to) throw new AccountError(`No player called "${name}".`);
      if (to.id === me.id) throw new AccountError("That's you!");
      if (!(await svc.myGhosts()).length) throw new AccountError('Save a run to your profile first.');
      try {
        await rest('challenges', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ from_id: me.id, to_id: to.id }) });
      } catch (e) {
        if (e instanceof RestError && e.status === 409) throw new AccountError(`Already sent to ${to.username}.`);
        throw e;
      }
    },

    async inbox() {
      const p = await svc.me();
      if (!p) return [];
      const rows: { id: string; from_id: string; created_at: string; from: { username: string } | null }[] = await json(
        `challenges?select=id,from_id,created_at,from:profiles!challenges_from_id_fkey(username)&to_id=eq.${p.id}&order=created_at.desc&limit=50`);
      return rows.map((r) => ({ id: r.id, fromId: r.from_id, fromName: safeName(r.from?.username) || 'A player', createdAt: Date.parse(r.created_at) }));
    },

    async dismiss(id) {
      await rest(`challenges?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async results() {
      await auth.token();
      const me = auth.userId;
      const rows: { id: string; owner_id: string; player_id: string; player_name: string | null; champion: string; wins: number; lives: number; target: number; beat: boolean; created_at: string; owner: { username: string } | null }[] =
        await json('challenge_results?select=*,owner:profiles(username)&order=created_at.desc&limit=100');
      return rows.map((r) => ({
        id: r.id, ownerId: r.owner_id, ownerName: safeName(r.owner?.username) || 'A player', target: Number(r.target), playerName: safeName(r.player_name) || 'A player', championId: r.champion,
        wins: r.wins, lives: r.lives, beat: r.beat, createdAt: Date.parse(r.created_at), mine: r.player_id === me,
      }));
    },

    async postResult(r) {
      await auth.token();
      await rest('challenge_results', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ owner_id: r.ownerId, player_id: auth.userId, player_name: safeName(r.playerName) || null, champion: r.championId, wins: r.wins, lives: r.lives, target: r.target, beat: r.beat }),
      });
    },
  };
  return svc;
}

/** Lives left at the end of a run (the last round's lives going in, minus a loss). */
export function lastLives(run: GhostRun): number {
  const last = Object.values(run.rounds).sort((a, b) => b.round - a.round)[0];
  return last ? last.lives - (last.won ? 0 : 1) : 0;
}

function authMessage(e: unknown): Error {
  if (!(e instanceof AuthError)) return e as Error;
  const code = e.code;
  if (code === 'invalid_credentials' || /invalid login/i.test(e.body)) return new AccountError('Wrong name or password.');
  if (code === 'weak_password') return new AccountError('Pick a longer password.');
  if (code === 'email_exists' || code === 'user_already_exists') return new AccountError('That name is taken.');
  if (code === 'over_request_rate_limit' || e.status === 429) return new AccountError('Too many tries. Wait a minute and try again.');
  console.warn('[accounts]', e);
  return new AccountError("Couldn't reach the account server. Try again.");
}

// --- Prototype artifact (claude.ai profile is the account) -----------------------------------

type Use = (name: string) => Promise<any>;
const GHOSTS_COL = 'savedGhosts1';
const RESULTS_COL = 'challengeResults1';

async function sharedAccounts(): Promise<AccountService | null> {
  const use: Use | undefined = (window as any).claude?.use?.bind((window as any).claude);
  if (!use) return null;
  const [db, user] = await Promise.all([use('db').catch(() => null), use('user').catch(() => null)]);
  const id: string | null = user ? await user.id().catch(() => null) : null;
  if (!db || !id) return null;
  const myName = async () => safeName(await user.name().catch(() => '')) || 'You';
  const names = async (ids: string[]): Promise<Record<string, string>> => {
    try {
      const ps = await user.profiles([...new Set(ids)]);
      const out: Record<string, string> = {};
      for (const i of ids) out[i] = safeName(ps?.[i]?.name) || 'A player';
      return out;
    } catch { return {}; }
  };
  const ghostsCol = db.collection(GHOSTS_COL);
  const resultsCol = db.collection(RESULTS_COL);
  type Doc = Omit<SavedGhost, 'ownerName'>;
  const withNames = async (docs: Doc[]): Promise<SavedGhost[]> => {
    const n = await names(docs.map((d) => d.ownerId));
    return docs.map((d) => ({ ...d, ownerName: n[d.ownerId] || 'A player' }));
  };
  const read = (snap: any): Doc[] => snap.docs.filter((d: any) => d.exists).map((d: any) => d.data() as Doc);
  const no = async () => { throw new AccountError('Not available here.'); };
  const svc: AccountService = {
    kind: 'shared',
    passwords: false,
    sendByName: false,
    links: false,
    me: async () => ({ id, username: await myName() }),
    register: no,
    signIn: no,
    signOut: async () => {},
    async myGhosts() {
      return withNames(read(await ghostsCol.where('ownerId', '==', id).get()).sort((a, b) => b.createdAt - a.createdAt));
    },
    async browse() {
      return withNames(read(await ghostsCol.orderBy('createdAt', 'desc').limit(60).get()));
    },
    async saveGhost(run, name) {
      const mine = await svc.myGhosts();
      if (mine.some((g) => g.run.runId === run.runId)) throw new AccountError('This run is already saved.');
      if (mine.length >= MAX_SAVED) throw new AccountError(`Your profile holds up to ${MAX_SAVED} runs. Delete one first.`);
      const doc: Doc = {
        id: `${id.slice(0, 12)}-${run.runId}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80), ownerId: id, name: cleanGhostName(name) || 'My run',
        championId: run.championId, wins: run.finalWins ?? 0, lives: lastLives(run), rounds: roundCount(run),
        createdAt: Date.now(), run: { ...run, ownerId: id },
      };
      await ghostsCol.doc(doc.id).set(doc);
      return (await withNames([doc]))[0];
    },
    async deleteGhost(gid) { await ghostsCol.doc(gid).delete(); },
    async profile(ownerId) {
      const list = await withNames(read(await ghostsCol.where('ownerId', '==', ownerId).get()));
      if (!list.length) return null;
      return { owner: { id: ownerId, username: list[0].ownerName }, ghosts: list.sort((a, b) => b.createdAt - a.createdAt) };
    },
    send: no,
    inbox: async () => [],
    dismiss: async () => {},
    async results() {
      const all = read(await resultsCol.orderBy('createdAt', 'desc').limit(200).get()) as unknown as (ChallengeResult & { playerId: string })[];
      const mineOrOnMe = all.filter((r) => r.playerId === id || r.ownerId === id);
      const n = await names([...mineOrOnMe.map((r) => r.playerId), ...mineOrOnMe.map((r) => r.ownerId)]);
      return mineOrOnMe.map((r) => ({ ...r, playerName: n[r.playerId] || 'A player', ownerName: n[r.ownerId] || 'A player', mine: r.playerId === id }));
    },
    async postResult(r) {
      const rid = `${id.slice(0, 12)}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9_-]/g, '');
      await resultsCol.doc(rid).set({ ...r, id: rid, playerId: id, playerName: '', createdAt: Date.now() });
    },
  };
  return svc;
}

// --- The game's one account service ----------------------------------------------------------

let service: Promise<AccountService | null> | null = null;

/** The account service for this page, or null when there is none (local dev, a saved copy). */
export function accounts(): Promise<AccountService | null> {
  service ??= (async () => {
    try {
      const shared = await sharedAccounts();
      if (shared) return shared;
    } catch (e) { console.warn('[accounts] artifact database unavailable', e); }
    const cfg = supabaseConfig();
    return cfg ? supabaseAccounts(cfg) : null;
  })();
  return service;
}

/** Tests only. */
export function resetAccountsForTests() { service = null; }
