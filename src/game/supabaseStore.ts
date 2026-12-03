/**
 * Supabase backend for the ghost pool (the hosted game on GitHub Pages).
 *
 * Talks to Supabase's REST API with plain fetch (no SDK, keeps the single-file build small).
 * Each browser signs in once as an anonymous Supabase user, so row-level security can let a
 * player insert and update only their own runs. Nobody can delete runs from the client.
 * Table and policies: supabase/migrations/0001_ghost_runs.sql.
 */
import { POOL_MIN_BUILD, type GhostBackend, type GhostRun } from './ghosts';

const TABLE = 'ghost_runs';
const LOAD_LIMIT = 400;
const SESSION_KEY = 'backpack-battler:supabase-session:v1';

export interface SupabaseConfig { url: string; key: string }

/** Reads the Vite env vars baked in at build time. Null when the game wasn't built for Supabase. */
export function supabaseConfig(): SupabaseConfig | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  const key = (import.meta.env.VITE_SUPABASE_KEY as string | undefined)?.trim();
  return url && key ? { url, key } : null;
}

interface Session { access_token: string; refresh_token: string; expires_at: number; user_id: string }

function readSession(): Session | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; }
}
function writeSession(s: Session | null) {
  try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* blocked */ }
}

/**
 * Keeps a Supabase session alive (sign up once, refresh before expiry). Starts as an anonymous
 * user; an account (game/accounts.ts) upgrades that same user with a username and password, or
 * signs in to an existing account, which replaces the session.
 */
export class AnonAuth {
  private session: Session | null = readSession();
  private pending: Promise<Session> | null = null;
  constructor(readonly cfg: SupabaseConfig) {}

  get userId() { return this.session?.user_id ?? null; }

  /** Signs in to an existing account (email + password). The session replaces the current one. */
  async signIn(email: string, password: string): Promise<string> {
    return this.store(await this.auth('token?grant_type=password', { email, password })).user_id;
  }

  /** Forgets the session; the next token() signs in as a new anonymous player. */
  signOut() {
    this.session = null;
    writeSession(null);
  }

  /** Updates the signed-in user (PUT /auth/v1/user), e.g. to add an email and password. */
  async updateUser(body: object): Promise<void> {
    const res = await fetch(`${this.cfg.url}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: this.cfg.key, Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new AuthError(res.status, await res.text());
  }

  /** Fetches a fresh token now (after an update, so claims like is_anonymous are current). */
  async refreshNow(): Promise<void> {
    if (this.session) this.session = { ...this.session, expires_at: 0 };
    await this.token();
  }

  async token(): Promise<string> {
    const s = this.session;
    if (s && s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    this.pending ??= this.renew().finally(() => { this.pending = null; });
    return (await this.pending).access_token;
  }

  private async renew(): Promise<Session> {
    if (this.session?.refresh_token) {
      try { return this.store(await this.auth('token?grant_type=refresh_token', { refresh_token: this.session.refresh_token })); }
      catch (e) { console.warn('[ghosts] session refresh failed, signing in again', e); }
    }
    // Anonymous sign-in (must be enabled in Supabase: Authentication > Sign In / Providers).
    return this.store(await this.auth('signup', { data: {} }));
  }

  private async auth(path: string, body: object) {
    const res = await fetch(`${this.cfg.url}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: this.cfg.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new AuthError(res.status, await res.text());
    return res.json();
  }

  private store(r: any): Session {
    const s: Session = {
      access_token: r.access_token, refresh_token: r.refresh_token,
      expires_at: r.expires_at ?? Math.floor(Date.now() / 1000) + (r.expires_in ?? 3600),
      user_id: r.user?.id,
    };
    if (!s.access_token || !s.user_id) throw new Error('auth: no session in response');
    this.session = s;
    writeSession(s);
    return s;
  }
}

export class AuthError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`auth ${status}: ${body}`);
  }
  /** Supabase's error code (e.g. invalid_credentials, weak_password, email_exists), if any. */
  get code(): string {
    try { const j = JSON.parse(this.body); return j.error_code ?? j.code ?? j.error ?? ''; } catch { return ''; }
  }
}

let shared: AnonAuth | null = null;
/** The one Supabase session for this page (ghost pool and accounts share it). */
export function supabaseAuth(cfg: SupabaseConfig): AnonAuth {
  if (!shared || shared.cfg.url !== cfg.url || shared.cfg.key !== cfg.key) shared = new AnonAuth(cfg);
  return shared;
}

/** REST call with the player's token; throws on a non-2xx answer. */
export function supabaseRest(auth: AnonAuth) {
  return async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`${auth.cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: auth.cfg.key,
        Authorization: `Bearer ${await auth.token()}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) throw new RestError(res.status, `${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
    return res;
  };
}
export class RestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** Flat columns for SQL analytics, alongside the full run in `data`. */
export function toRow(run: GhostRun, ownerId: string) {
  const rounds = Object.values(run.rounds).sort((a, b) => a.round - b.round);
  const last = rounds[rounds.length - 1];
  // Record after the latest fight (each round stores the record going into it, plus the result).
  const wins = last ? last.wins + (last.won ? 1 : 0) : 0;
  return {
    run_id: run.runId,
    owner_id: ownerId,
    champion: run.championId,
    build: run.build,
    source: run.source,
    rounds_played: rounds.length,
    last_round: last?.round ?? 0,
    wins: run.finalWins ?? wins,
    lives: last ? last.lives - (last.won === false ? 1 : 0) : null,
    done: !!run.done,
    won: !!run.done && (run.finalWins ?? wins) >= 10,
    created_at: new Date(run.createdAt).toISOString(),
    updated_at: new Date(run.updatedAt).toISOString(),
    data: { ...run, ownerId },
  };
}

export async function supabaseBackend(cfg: SupabaseConfig): Promise<GhostBackend> {
  const auth = supabaseAuth(cfg);
  await auth.token(); // fail fast (and fall back to local) if sign-in doesn't work
  const rest = supabaseRest(auth);
  return {
    kind: 'supabase',
    // A getter: signing in to an account switches the user id.
    get ownerId() { return auth.userId; },
    async load() {
      // Only runs from the current item set (older builds are kept for analytics but not fought).
      const res = await rest(`${TABLE}?select=data&build=gte.${encodeURIComponent(POOL_MIN_BUILD)}&order=updated_at.desc&limit=${LOAD_LIMIT}`);
      const rows: { data: GhostRun }[] = await res.json();
      return rows.map((r) => r.data);
    },
    async save(run) {
      // Upsert: insert the first round, update the same row each round after.
      await rest(`${TABLE}?on_conflict=run_id`, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(toRow(run, (await auth.token(), auth.userId!))),
      });
    },
  };
}
