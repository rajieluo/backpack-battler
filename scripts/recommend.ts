// Recommended builds: `npx vite-node scripts/recommend.ts` (N fights per probe, ROUND, CHAMPS=lyra,kesh).
// For each champion, adds one stat probe or one finished item to its round bot board and measures the
// win-rate gain against bots of every champion (130% gold). Feeds src/data/recommended.ts.
import { simulate } from '../src/sim/combat';
import { botBoard } from '../src/game/bot';
import { CHAMPION_LIST, ITEMS, ITEM_BY_ID, priceOf } from '../src/data';
import type { ItemDef, Stats } from '../src/data/types';
import type { Board } from '../src/game/grid';

const N = Number(process.env.N ?? 150);
const ROUND = Number(process.env.ROUND ?? 8);
const ONLY = process.env.CHAMPS?.split(',');
// Stat probes of roughly equal gold value (about one Rare component's worth).
const PROBES: Record<string, Stats> = {
  'attack damage': { ad: 16 }, 'ability power': { ap: 30 }, 'attack speed': { as: 0.4 }, 'crit chance': { crit: 0.4 },
  armor: { armor: 40 }, 'magic resist': { mr: 40 }, 'max HP': { hp: 70 }, haste: { haste: 30 },
  'mana regen': { manaRegen: 4 }, 'starting mana': { mana: 40 }, lifesteal: { lifesteal: 0.15 },
};
for (const [k, stats] of Object.entries(PROBES)) {
  ITEM_BY_ID[`probe:${k}`] = { kind: 'item', id: `probe:${k}`, name: k, rarity: 'Common', w: 1, h: 1, tags: ['Trinket'], icon: '?', desc: '', stats } as ItemDef;
}
const add = (b: Board, id: string): Board => ({ bags: b.bags, items: [...b.items, { uid: 999, defId: id, x: 40, y: 40, rot: 0 }] });

for (const ch of CHAMPION_LIST) {
  if (ONLY && !ONLY.includes(ch.id)) continue;
  const games = Array.from({ length: N }, (_, i) => {
    const foe = CHAMPION_LIST[i % CHAMPION_LIST.length].id;
    const base = botBoard(ROUND, 20000 + i, undefined, ch.id).board;
    const enemy = botBoard(ROUND, 30000 + i, 1.3, foe).board;
    const f = (b: Board) => simulate({ name: 'a', championId: ch.id, round: ROUND, board: b }, { name: 'b', championId: foe, round: ROUND, board: enemy }, i).winner === 0;
    return { base, f, ctrl: f(base) };
  });
  const gain = (id: string) => (100 * games.reduce((s, g) => s + (g.f(add(g.base, id)) ? 1 : 0) - (g.ctrl ? 1 : 0), 0)) / N;
  console.log(`\n== ${ch.name} (${ch.role}), round ${ROUND} ==`);
  const stats = Object.keys(PROBES).map((k) => ({ k, g: gain(`probe:${k}`) })).sort((a, b) => b.g - a.g);
  console.log('stats: ' + stats.map((s) => `${s.k} ${s.g.toFixed(0)}`).join(', '));
  const items = ITEMS.filter((it) => (it.rarity === 'Epic' || it.rarity === 'Legendary') && (!it.champion || it.champion === ch.id))
    .map((it) => { const g = gain(it.id); return { id: it.id, g, per: g / priceOf(it.id) }; }).sort((a, b) => b.g - a.g);
  console.log('items: ' + items.map((s) => `${ITEM_BY_ID[s.id].name} ${s.g.toFixed(0)} (${s.per.toFixed(2)}/g)`).join(', '));
}
