// Prints the damage split damageProfile() finds for bot boards of every champion (both personas) by round.
import { CHAMPIONS, CHAMPION_LIST } from '../src/data';
import { botBoard } from '../src/game/bot';
import { damageProfile } from '../src/sim/damageProfile';

const N = Number(process.env.N ?? 6);
const t0 = performance.now();
let runs = 0;
for (const id of CHAMPION_LIST.map((c) => c.id)) {
  const row: string[] = [];
  for (const round of [1, 3, 5, 7, 9, 11]) {
    const tally = { physical: 0, magic: 0, mixed: 0 };
    let share = 0;
    for (let s = 0; s < N; s++) {
      const { board } = botBoard(round, 1000 + s, undefined, id, s % 2 ? 'opportunistic' : 'focused');
      const p = damageProfile(id, board, round);
      tally[p.kind]++; share += p.physical; runs++;
    }
    row.push(`r${round} ${Math.round((100 * share) / N)}% phys (P${tally.physical}/X${tally.mixed}/M${tally.magic})`);
  }
  console.log(id.padEnd(9), row.join('  '));
}
console.log(`${((performance.now() - t0) / runs).toFixed(1)} ms per board (incl. bot build)`);
