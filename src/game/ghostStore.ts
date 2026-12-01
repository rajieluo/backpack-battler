/**
 * Connects the ghost pool to storage in the browser.
 * In the published artifact: the artifact's shared database (`ghostRuns3/<runId>`), so every
 * playtester's runs are pooled. In the hosted build (GitHub Pages): Supabase, when the build
 * has VITE_SUPABASE_URL / VITE_SUPABASE_KEY. Anywhere else (local dev, a saved copy): localStorage.
 */
import { ghosts, localBackend, type GhostBackend, type GhostRun } from './ghosts';
import { supabaseBackend, supabaseConfig } from './supabaseStore';

/** Fresh collection per pool reset (v3: Dec 1 item tree restructure + legendaries; v2: basic components became 2 cells, Nov 30), so old boards never load. */
const COLLECTION = 'ghostRuns3';
const LOAD_LIMIT = 400;

type Use = (name: string) => Promise<any>;

async function sharedBackend(): Promise<GhostBackend | null> {
  const use: Use | undefined = (window as any).claude?.use?.bind((window as any).claude);
  if (!use) return null;
  const [db, user] = await Promise.all([use('db').catch(() => null), use('user').catch(() => null)]);
  if (!db) return null;
  const ownerId: string | null = user ? await user.id().catch(() => null) : null;
  const col = db.collection(COLLECTION);
  return {
    kind: 'shared',
    ownerId,
    async load() {
      const snap = await col.orderBy('updatedAt', 'desc').limit(LOAD_LIMIT).get();
      return snap.docs.filter((d: any) => d.exists).map((d: any) => d.data() as GhostRun);
    },
    async save(run) {
      // One document per run; written once per round, one write at a time (the pool queues them).
      await col.doc(run.runId).set(run as unknown as Record<string, unknown>);
    },
    async names(ids) {
      if (!user?.profiles) return {};
      const ps = await user.profiles(ids);
      const out: Record<string, string> = {};
      for (const id of ids) if (ps?.[id]?.name) out[id] = ps[id].name;
      return out;
    },
  };
}

/** Called once at boot. Never blocks the game: it plays against bots until the pool loads. */
export async function initGhostStore(): Promise<void> {
  let backend: GhostBackend | null = null;
  try {
    backend = await sharedBackend();
  } catch (e) {
    console.warn('[ghosts] shared database unavailable', e);
  }
  const sb = backend ? null : supabaseConfig();
  if (sb) {
    try {
      backend = await supabaseBackend(sb);
    } catch (e) {
      console.warn('[ghosts] Supabase unavailable, keeping runs on this device', e);
    }
  }
  await ghosts.use(backend ?? localBackend());
  console.info(`[ghosts] ${ghosts.kind} pool: ${ghosts.size} runs`);
}
