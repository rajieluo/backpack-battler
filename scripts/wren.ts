// Wren (marksman) matchups: `npx vite-node scripts/wren.ts` (N fights per row). WCH=charge overrides Volley charge.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { WREN, CHAMPION_LIST } from '../src/data';
if (process.env.WCH) WREN.ult.charge = +process.env.WCH;
const N = +(process.env.N ?? 300);
const foes = CHAMPION_LIST.filter((c) => c.id !== 'wren').map((c) => c.id);
for (const round of [1, 3, 5, 8, 11, 14]) {
  const parts: string[] = [];
  const dmg = { auto: 0, skill: 0, ult: 0 };
  let ults = 0, mirror = 0;
  for (const foe of foes) {
    let w = 0, dur = 0;
    for (let i = 0; i < N; i++) {
      const a = botBoard(round, i * 7 + 1, undefined, 'wren');
      const b = botBoard(round, i * 13 + 5, undefined, foe);
      const r = simulate({ name: 'a', championId: 'wren', round, board: a.board }, { name: 'b', championId: foe, round, board: b.board }, i);
      if (r.winner === 0) w++; dur += r.duration;
      dmg.auto += r.totals[0].dealt.auto; dmg.skill += r.totals[0].dealt.skill; dmg.ult += r.totals[0].dealt.ult;
      ults += r.events.filter((e) => e.kind === 'ult' && e.side === 0).length;
    }
    parts.push(`vs ${foe} ${(100 * w / N).toFixed(0)}% ${(dur / N).toFixed(1)}s`);
  }
  for (let i = 0; i < N; i++) {
    mirror += simulate({ name: 'a', championId: 'wren', round, board: botBoard(round, i * 7 + 2, undefined, 'wren').board },
      { name: 'b', championId: 'wren', round, board: botBoard(round, i * 7 + 3, undefined, 'wren').board }, i).duration;
  }
  const t = dmg.auto + dmg.skill + dmg.ult;
  console.log(`r${round} ${parts.join(' | ')} | mirror ${(mirror / N).toFixed(1)}s | ults/fight ${(ults / N / foes.length).toFixed(1)} | auto/skill/ult ${(100 * dmg.auto / t).toFixed(0)}/${(100 * dmg.skill / t).toFixed(0)}/${(100 * dmg.ult / t).toFixed(0)}`);
}
