/**
 * Exports every saved match from Supabase to a CSV, one row per fight (same columns as the
 * ghost_matches view in supabase/migrations/0002_ghost_matches.sql).
 *
 *   npx vite-node scripts/export-matches.ts                      -> matches.csv
 *   npx vite-node scripts/export-matches.ts -- --build 2026-12-01.2 --out dec1.csv
 *
 * --build keeps runs from that build on (builds compare as strings). Reads the public ghost_runs
 * table with the publishable key, the same access the game has. VITE_SUPABASE_URL / _KEY override
 * the defaults from .github/workflows/deploy.yml.
 */
import { writeFileSync } from 'node:fs';
import { matchRows, toCsv } from '../src/game/matchLog';
import type { GhostRun } from '../src/game/ghosts';

const URL_ = (process.env.VITE_SUPABASE_URL ?? 'https://vprvhfsccbtbsuyuowda.supabase.co').replace(/\/+$/, '');
const KEY = process.env.VITE_SUPABASE_KEY ?? 'sb_publishable_VK2iPnpY9P5FI7WM7B54RA_2UqWnaDN';
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const build = arg('build');
const out = arg('out') ?? 'matches.csv';
const PAGE = 500;

const runs: GhostRun[] = [];
for (let from = 0; ; from += PAGE) {
  const q = `select=data&order=created_at.asc${build ? `&build=gte.${encodeURIComponent(build)}` : ''}`;
  const res = await fetch(`${URL_}/rest/v1/ghost_runs?${q}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + PAGE - 1}` },
  });
  if (!res.ok) throw new Error(`ghost_runs: ${res.status} ${await res.text()}`);
  const page: { data: GhostRun }[] = await res.json();
  runs.push(...page.map((r) => r.data));
  if (page.length < PAGE) break;
}
const rows = runs.flatMap(matchRows);
writeFileSync(out, toCsv(rows));
const logged = rows.filter((r) => r.opp_kind !== null).length;
console.log(`${runs.length} runs, ${rows.length} fights (${logged} with full match details) -> ${out}`);
