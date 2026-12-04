// Berserker's Heart impact: `N=150 npx vite-node scripts/berserk.ts`. Brakka win rate vs every champion,
// both sides, with: no Heart / Heart stats only / full Heart. Knobs: SHARE, ASPER, DUR (Berserk), ARM, MRS (base armor / magic resist), MODES, ROUNDS.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST, ITEM_BY_ID } from '../src/data';
import type { Board } from '../src/game/grid';
const N = +(process.env.N ?? 150);
const H = ITEM_BY_ID['berserkers_heart'] as any;
const full = { ...H.berserk };
const e = process.env;
if (e.SHARE) full.share = +e.SHARE;
if (e.ASPER) full.asPer = +e.ASPER;
if (e.DUR) full.duration = +e.DUR;
if (e.ARM) H.stats = { ...H.stats, armor: +e.ARM };
if (e.MRS) H.stats = { ...H.stats, mr: +e.MRS };
const others = CHAMPION_LIST.map((c) => c.id).filter((c) => c !== 'brakka');
const withHeart = (b: Board): Board => ({ ...b, items: [...b.items.filter((p) => p.defId !== 'berserkers_heart'), { uid: 99999, defId: 'berserkers_heart', x: 50, y: 50, rot: 0 }] });
const strip = (b: Board): Board => ({ ...b, items: b.items.filter((p) => p.defId !== 'berserkers_heart') });
const modes = (e.MODES ?? 'none,stats,full').split(',');
console.log('round  mode   overall ' + others.map((c) => c.padStart(8)).join(''));
for (const round of (e.ROUNDS ?? '9,11,13').split(',').map(Number)) {
  for (const mode of modes) {
    H.berserk = mode === 'full' ? full : undefined;
    let tw = 0, tg = 0, row = '';
    for (const o of others) {
      let w = 0;
      for (let i = 0; i < N; i++) {
        let A = botBoard(round, i * 7 + 1, undefined, 'brakka', i % 2 ? 'opportunistic' : 'focused').board;
        A = mode === 'none' ? strip(A) : withHeart(A);
        const B = botBoard(round, i * 13 + 5, undefined, o, i % 3 ? 'focused' : 'opportunistic').board;
        const ia = { name: 'a', championId: 'brakka', round, board: A }, ib = { name: 'b', championId: o, round, board: B };
        if (simulate(ia, ib, i).winner === 0) w++;
        if (simulate(ib, ia, i + 99991).winner === 1) w++;
      }
      tw += w; tg += 2 * N; row += `${Math.round((100 * w) / (2 * N))}%`.padStart(8);
    }
    console.log(`r${String(round).padEnd(5)} ${mode.padEnd(6)} ${`${Math.round((100 * tw) / tg)}%`.padStart(7)} ${row}`);
  }
}
