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

/** Keeps an anonymous Supabase session alive (sign up once, refresh before expiry). */
class AnonAuth {
  private session: Session | null = readSession();
  private pending: Promise<Session> | null = null;
  constructor(private cfg: SupabaseConfig) {}

  get userId() { return this.session?.user_id ?? null; }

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
    if (!res.ok) throw new Error(`auth ${path}: ${res.status} ${await res.text()}`);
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

/**
 * One run by id, for short share links. Reads need only the public key (RLS lets anyone read runs),
 * so a visitor opening a link doesn't create an anonymous account.
 */
export async function fetchRun(cfg: SupabaseConfig, runId: string, f: typeof fetch = fetch): Promise<GhostRun | null> {
  const res = await f(`${cfg.url}/rest/v1/${TABLE}?select=data&run_id=eq.${encodeURIComponent(runId)}&limit=1`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
  });
  if (!res.ok) throw new Error(`fetch run: ${res.status}`);
  const rows: { data: GhostRun }[] = await res.json();
  return rows[0]?.data ?? null;
}

export async function supabaseBackend(cfg: SupabaseConfig): Promise<GhostBackend> {
  const auth = new AnonAuth(cfg);
  await auth.token(); // fail fast (and fall back to local) if sign-in doesn't work
  const rest = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${await auth.token()}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
    return res;
  };
  return {
    kind: 'supabase',
    ownerId: auth.userId,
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
        body: JSON.stringify(toRow(run, auth.userId!)),
      });
    },
  };
}
