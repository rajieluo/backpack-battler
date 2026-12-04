// Worldspine Core impact: `N=150 npx vite-node scripts/worldspine.ts`. Pebble win rate vs every champion,
// both sides, with: no Core / Core stats only / full Core, plus bounce share of Pebble's damage.
// Knobs for the full Core: BASE, MAXHP (bounce), ROCKS (extra Landslide boulders), HP (stat), MODES, ROUNDS.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST, ITEM_BY_ID } from '../src/data';
import type { Board } from '../src/game/grid';
const N = +(process.env.N ?? 150);
const C = ITEM_BY_ID['worldspine_core'] as any;
const e = process.env;
const fullBuff = { base: +(e.BASE ?? C.rockBuff.base), maxHp: +(e.MAXHP ?? C.rockBuff.maxHp) };
const fullRocks = +(e.ROCKS ?? C.ultRocks);
if (e.HP) C.stats = { ...C.stats, hp: +e.HP };
const others = CHAMPION_LIST.map((c) => c.id).filter((c) => c !== 'pebble' && (e.ONLY ? e.ONLY.split(',').includes(c) : true));
const withCore = (b: Board): Board => ({ ...b, items: [...b.items.filter((p) => p.defId !== 'worldspine_core'), { uid: 99999, defId: 'worldspine_core', x: 50, y: 50, rot: 0 }] });
const strip = (b: Board): Board => ({ ...b, items: b.items.filter((p) => p.defId !== 'worldspine_core') });
const modes = (e.MODES ?? 'none,stats,full').split(',');
console.log('round  mode   overall bounce%  bnc/fight ' + others.map((c) => c.padStart(8)).join(''));
for (const round of (e.ROUNDS ?? '9,11,13').split(',').map(Number)) {
  for (const mode of modes) {
    C.rockBuff = mode === 'full' ? fullBuff : null;
    C.ultRocks = mode === 'full' ? fullRocks : 0;
    let tw = 0, tg = 0, row = '', bnc = 0, all = 0, nb = 0;
    for (const o of others) {
      let w = 0;
      for (let i = 0; i < N; i++) {
        let A = botBoard(round, i * 7 + 1, undefined, 'pebble', i % 2 ? 'opportunistic' : 'focused').board;
        A = mode === 'none' ? strip(A) : withCore(A);
        const B = botBoard(round, i * 13 + 5, undefined, o, i % 3 ? 'focused' : 'opportunistic').board;
        const ia = { name: 'a', championId: 'pebble', round, board: A }, ib = { name: 'b', championId: o, round, board: B };
        for (const [x, y, s, me] of [[ia, ib, i, 0], [ib, ia, i + 99991, 1]] as const) {
          const r = simulate(x as any, y as any, s);
          if (r.winner === me) w++;
          for (const ev of r.events as any[]) if (ev.kind === 'hit' && ev.side === me) { all += ev.amount; if (ev.skill === 'Rock Bounce') { bnc += ev.amount; nb++; } }
        }
      }
      tw += w; tg += 2 * N; row += `${Math.round((100 * w) / (2 * N))}%`.padStart(8);
    }
    console.log(`r${String(round).padEnd(5)} ${mode.padEnd(6)} ${`${Math.round((100 * tw) / tg)}%`.padStart(7)} ${`${Math.round((100 * bnc) / all)}%`.padStart(7)} ${(nb / tg).toFixed(1).padStart(9)} ${row}`);
  }
}
