// Item catalog page: `npx vite-node scripts/item-catalog.ts` writes docs/item-catalog.html
// (every item and bag with its real shape, price, stats and recipes). Re-run whenever items change.
import { writeFileSync, mkdirSync } from 'node:fs';
import { ITEMS, BAGS, RECIPES, CHAMPIONS, priceOf, craftCost, sellValue, RARITY_MIN_ROUND } from '../src/data';
import { shapeCells, size } from '../src/game/grid';
import { artSvg } from '../src/art/itemArt';

const name = (id: string) => ITEMS.find((i) => i.id === id)?.name ?? id;

const items = ITEMS.map((d, order) => {
  const { w, h } = size(d.id, 0);
  const cells = shapeCells(d.id, 0);
  const from = RECIPES.filter((r) => r.result === d.id).map((r) => [r.a, r.b]);
  const into = RECIPES.filter((r) => r.a === d.id || r.b === d.id).map((r) => ({ result: r.result, with: r.a === d.id ? r.b : r.a }));
  const role = from.length ? 'Finished' : into.length ? 'Component' : 'Standalone';
  return {
    id: d.id, name: d.name, icon: d.icon, rarity: d.rarity, tags: d.tags, desc: d.desc, order,
    champion: d.champion ? CHAMPIONS[d.champion]?.name ?? d.champion : null,
    price: priceOf(d.id), craft: craftCost(d.id), sell: sellValue(d.id), minRound: RARITY_MIN_ROUND[d.rarity],
    w, h, cells, count: cells.length, irregular: cells.length !== w * h,
    stats: d.stats ?? {}, from, into, role,
    art: artSvg(d.id, cells, w, h, undefined, { uid: d.id }),
  };
});
const bags = BAGS.map((b) => ({ id: b.id, name: b.name, icon: b.icon, desc: b.desc, price: b.price, w: b.w, h: b.h, art: artSvg(b.id, shapeCells(b.id, 0), b.w, b.h, undefined, { uid: 'bag-' + b.id }) }));
const names = Object.fromEntries(ITEMS.map((i) => [i.id, { name: i.name, icon: i.icon, rarity: i.rarity }]));
const champs = [...new Set(items.map((i) => i.champion).filter(Boolean))];
const stamp = new Date().toISOString().slice(0, 10);

const data = JSON.stringify({ items, bags, names, champs, stamp, recipes: RECIPES.length }).replace(/</g, '\\u003c');
function write() {
const tpl = TEMPLATE.replace('__DATA__', data);
mkdirSync('docs', { recursive: true });
writeFileSync('docs/item-catalog.html', tpl);
console.log(`wrote docs/item-catalog.html (${items.length} items, ${bags.length} bags, ${RECIPES.length} recipes)`);
}
void name;

// ---------------------------------------------------------------------------------------------
const TEMPLATE = String.raw`<title>Backpack Battler Item Atlas</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500&display=swap">
<style>
/* Layout: sticky filter bar over a wrapping card grid; each card is a to-scale backpack-cell drawing of the item. Colors follow the game's own rarity palette. */
:root{
  --bg:#f3f1ec; --panel:#ffffff; --ink:#22242b; --muted:#646a78; --line:#dcd8cf; --slot:#e7e3da;
  --common:#7d8796; --rare:#2f78e6; --epic:#9b51f0; --legendary:#d48806;
  --common-f:#e9ebee; --rare-f:#dde9fb; --epic-f:#efe3fd; --legendary-f:#fbeed4;
  --accent:#9b51f0;
  --display:'Cinzel',Georgia,serif; --body:'Inter',system-ui,sans-serif; --mono:'JetBrains Mono',ui-monospace,monospace;
  --cell:21px; /* base cell; each drawing scales its own cells up so small items stay readable */
}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){
  --bg:#15161c; --panel:#1f2129; --ink:#e8e6e1; --muted:#9aa0ad; --line:#30333d; --slot:#2a2d37;
  --common:#a8b3c1; --rare:#3d8bfd; --epic:#b26bff; --legendary:#f59e0b;
  --common-f:#3a3f4b; --rare-f:#23395e; --epic-f:#3b2559; --legendary-f:#4d3510; --accent:#b26bff; color-scheme:dark}}
:root[data-theme="dark"]{
  --bg:#15161c; --panel:#1f2129; --ink:#e8e6e1; --muted:#9aa0ad; --line:#30333d; --slot:#2a2d37;
  --common:#a8b3c1; --rare:#3d8bfd; --epic:#b26bff; --legendary:#f59e0b;
  --common-f:#3a3f4b; --rare-f:#23395e; --epic-f:#3b2559; --legendary-f:#4d3510; --accent:#b26bff; color-scheme:dark}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font-family:var(--body);font-size:14px;line-height:1.45;
  padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-block:0 48px}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:10;background:var(--bg)}
.wrap{max-width:1240px;margin:0 auto}
header{padding-block:28px 12px}
h1{font-family:var(--display);font-size:clamp(26px,5vw,38px);margin:0;letter-spacing:.02em;text-wrap:balance}
.sub{color:var(--muted);margin:6px 0 0;max-width:68ch}
.sub b{color:var(--ink);font-weight:600}
.bar{position:sticky;top:env(safe-area-inset-top,0px);z-index:5;background:var(--bg);padding-block:10px;border-bottom:1px solid var(--line);
  display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
.grp{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.lbl{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-right:2px}
.chip{font:inherit;font-size:13px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:999px;padding:4px 10px;cursor:pointer}
.chip[aria-pressed="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.chip:focus-visible,select:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.chip .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;vertical-align:1px}
select,input[type=search]{font:inherit;font-size:13px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:8px;padding:5px 8px}
input[type=search]{width:160px}
.count{margin-left:auto;color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
section h2{font-family:var(--display);font-size:20px;margin:26px 0 10px;display:flex;align-items:baseline;gap:10px}
section h2 small{font-family:var(--body);font-size:12px;color:var(--muted);font-weight:500}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0;scroll-margin-top:80px}
.card.flash{box-shadow:0 0 0 2px var(--accent)}
.top{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.shape{flex:none;min-width:calc(var(--cell)*3 + 20px);padding:10px;min-height:calc(var(--cell)*3 + 22px);display:grid;place-items:center;background:var(--slot);border-radius:8px}
.cells{display:grid;gap:2px;position:relative}
.cells svg.art{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
.cells{--c:calc(var(--cell) * var(--k,1))}
.cells i{width:var(--c);height:var(--c);border-radius:3px}
.cells i.on{background:var(--rf);border:1.5px solid var(--rc)}
.cells i.ico{display:grid;place-items:center;font-style:normal;font-size:calc(var(--c)*.68);line-height:1}
.head{min-width:0;display:flex;flex-direction:column;gap:3px}
.name{font-weight:600;font-size:15px;line-height:1.2}
.meta{display:flex;flex-wrap:wrap;gap:4px;font-size:11px}
.tag{border-radius:4px;padding:1px 6px;background:var(--slot);color:var(--muted)}
.tag.r{background:var(--rf);color:var(--ink);border:1px solid var(--rc)}
.tag.ch{color:var(--ink);border:1px dashed var(--muted);background:none}
.nums{display:flex;flex-wrap:wrap;gap:2px 10px;font-family:var(--mono);font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.nums span{white-space:nowrap}
.nums b{color:var(--ink);font-weight:500}
.stats{display:flex;flex-wrap:wrap;gap:4px}
.stat{font-family:var(--mono);font-size:11.5px;background:var(--slot);border-radius:4px;padding:1px 6px}
.desc{margin:0;color:var(--ink)}
.rec{font-size:12.5px;color:var(--muted);display:flex;flex-direction:column;gap:3px;border-top:1px solid var(--line);padding-top:7px;margin-top:auto}
.rec a{color:var(--ink);text-decoration:none;border-bottom:1px dotted var(--muted)}
.rec a:hover{border-bottom-color:var(--ink)}
.rec .k{text-transform:uppercase;font-size:10.5px;letter-spacing:.07em;margin-right:4px}
.empty{color:var(--muted);padding:40px 0;text-align:center}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:var(--muted);margin-top:10px}
.legend span{display:inline-flex;align-items:center;gap:5px}
.legend i{width:12px;height:12px;border-radius:3px;display:inline-block}
@media (max-width:480px){:root{--cell:17px} .bar{position:static} .grid{grid-template-columns:1fr} .count{margin-left:0;width:100%} input[type=search]{width:100%}}
@media (prefers-reduced-motion:no-preference){.card{transition:box-shadow .25s}}
</style>
<div class="wrap">
<header>
  <h1>Item Atlas</h1>
  <p class="sub" id="sub"></p>
  <div class="legend">
    <span><i style="background:var(--slot)"></i>empty space in the bounding box (other items can use it)</span>
    <span>Shapes shown unrotated and scaled to fit the card; in game items turn in 90° steps all the way around.</span>
  </div>
</header>
<div class="bar" role="toolbar" aria-label="Filters">
  <div class="grp" id="rar"><span class="lbl">Rarity</span></div>
  <div class="grp"><span class="lbl">Type</span>
    <select id="role"><option value="">All</option><option>Component</option><option>Finished</option><option>Standalone</option></select></div>
  <div class="grp"><span class="lbl">Tag</span><select id="tag"><option value="">All</option></select></div>
  <div class="grp"><span class="lbl">Champion</span><select id="champ"><option value="">All</option><option value="-">Anyone</option></select></div>
  <div class="grp"><span class="lbl">Group</span><select id="group"><option value="rarity">By rarity</option><option value="role">By type</option><option value="cells">By size</option></select></div>
  <div class="grp"><label class="chip" style="display:inline-flex;gap:5px;align-items:center"><input type="checkbox" id="odd"> Irregular only</label></div>
  <input type="search" id="q" placeholder="Search names and effects" aria-label="Search">
  <span class="count" id="count"></span>
</div>
<main id="out"></main>
<section id="bags"><h2>Bags <small>add backpack space</small></h2><div class="grid" id="bagGrid"></div></section>
</div>
<script>
const D = __DATA__;
const RAR = ['Common','Rare','Epic','Legendary'];
const RV = r => 'style="--rc:var(--'+r.toLowerCase()+');--rf:var(--'+r.toLowerCase()+'-f)"';
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const STAT = {hp:['HP',''],ad:['AD',''],ap:['AP',''],as:['AS','%'],armor:['Armor',''],mr:['MR',''],crit:['Crit','%'],lifesteal:['Lifesteal','%'],
  regen:['HP/s',''],thorns:['Thorns',''],mana:['Mana',''],manaRegen:['Mana/s',''],haste:['Haste','']};
const fmtStat = (k,v) => { const [l,p] = STAT[k] || [k,'']; const n = p ? Math.round(v*100) : v; return '+' + n + p + ' ' + l; };

document.getElementById('sub').innerHTML = '<b>' + D.items.length + ' items</b>, <b>' + D.recipes + ' recipes</b> and <b>' + D.bags.length +
  ' bags</b>, drawn from the game data on ' + D.stamp + '. Each square is one backpack cell; the art is placeholder until real artists take over. Tap a recipe part to jump to it.';

const state = { rar: new Set(), role:'', tag:'', champ:'', group:'rarity', odd:false, q:'' };
try { Object.assign(state, JSON.parse(localStorage.getItem('atlas') || '{}'), {rar: new Set(JSON.parse(localStorage.getItem('atlas') || '{}').rar || [])}); } catch (e) {}
const save = () => { try { localStorage.setItem('atlas', JSON.stringify({...state, rar:[...state.rar]})); } catch (e) {} };

const rarBox = document.getElementById('rar');
RAR.forEach(r => { const b = document.createElement('button'); b.className='chip'; b.dataset.r=r;
  b.innerHTML = '<span class="dot" style="background:var(--'+r.toLowerCase()+')"></span>' + r;
  b.onclick = () => { state.rar.has(r) ? state.rar.delete(r) : state.rar.add(r); render(); }; rarBox.appendChild(b); });
[...new Set(D.items.flatMap(i => i.tags))].sort().forEach(t => tag.add(new Option(t, t)));
D.champs.forEach(c => champ.add(new Option(c, c)));
for (const id of ['role','tag','champ','group']) { const el = document.getElementById(id); el.value = state[id]; el.onchange = () => { state[id] = el.value; render(); }; }
odd.checked = state.odd; odd.onchange = () => { state.odd = odd.checked; render(); };
q.value = state.q; q.oninput = () => { state.q = q.value.trim().toLowerCase(); render(); };

function shape(cells, w, h, icon, art) {
  const on = new Set(cells.map(([x,y]) => x+','+y));
  // icon goes in the filled cell nearest the centre
  let best = null, bd = 1e9; const cx = (w-1)/2, cy = (h-1)/2;
  cells.forEach(([x,y]) => { const d = (x-cx)**2 + (y-cy)**2; if (d < bd) { bd = d; best = x+','+y; } });
  const k = Math.min(2.5, 7.5 / Math.max(w, h)).toFixed(2);
  let s = '<div class="cells" style="--k:'+k+';grid-template-columns:repeat('+w+',var(--c))" aria-hidden="true">';
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) { const k = x+','+y;
    s += on.has(k) ? (k===best && !art ? '<i class="on ico">'+icon+'</i>' : '<i class="on"></i>') : '<i></i>'; }
  return s + (art ? art.replace('<svg ', '<svg class="art" preserveAspectRatio="none" ') : '') + '</div>';
}
const link = id => { const n = D.names[id]; return '<a href="#'+id+'" data-go="'+id+'">'+(n ? n.icon+' '+esc(n.name) : esc(id))+'</a>'; };

function card(i) {
  const stats = Object.entries(i.stats).map(([k,v]) => '<span class="stat">'+fmtStat(k,v)+'</span>').join('');
  const rec = [];
  i.from.forEach(([a,b]) => rec.push('<div><span class="k">From</span>'+link(a)+' + '+link(b)+'</div>'));
  if (i.into.length) rec.push('<div><span class="k">Into</span>' + i.into.map(r => link(r.result)+' <span>(+ '+esc(D.names[r.with]?.name||r.with)+')</span>').join(', ') + '</div>');
  return '<article class="card" id="'+i.id+'" '+RV(i.rarity)+'>' +
    '<div class="top"><div class="shape" title="'+i.count+' cells, '+i.w+'×'+i.h+' box">'+shape(i.cells,i.w,i.h,i.icon,i.art)+'</div>' +
    '<div class="head"><div class="name">'+esc(i.name)+'</div>' +
    '<div class="meta"><span class="tag r">'+i.rarity+'</span>'+i.tags.map(t=>'<span class="tag">'+t+'</span>').join('') +
    (i.champion ? '<span class="tag ch">'+esc(i.champion)+' only</span>' : '') + '</div>' +
    '<div class="nums"><span><b>'+i.price+'g</b>'+(i.craft!==null?' built · <b>'+i.craft+'g</b> crafted':'')+'</span><span><b>'+i.count+'</b> cells</span><span>'+(i.irregular?'shaped, ':'')+i.w+'×'+i.h+' box</span></div>' +
    '<div class="nums"><span>from round <b>'+i.minRound+'</b></span><span>sells '+i.sell+'g</span></div></div></div>' +
    (stats ? '<div class="stats">'+stats+'</div>' : '') +
    '<p class="desc">'+esc(i.desc)+'</p>' +
    (rec.length ? '<div class="rec">'+rec.join('')+'</div>' : '') + '</article>';
}

function render() {
  document.querySelectorAll('#rar .chip').forEach(b => b.setAttribute('aria-pressed', state.rar.has(b.dataset.r)));
  const list = D.items.filter(i => (!state.rar.size || state.rar.has(i.rarity)) && (!state.role || i.role === state.role) &&
    (!state.tag || i.tags.includes(state.tag)) && (!state.champ || (state.champ === '-' ? !i.champion : i.champion === state.champ)) &&
    (!state.odd || i.irregular) && (!state.q || (i.name + ' ' + i.desc).toLowerCase().includes(state.q)));
  let groups;
  if (state.group === 'role') groups = ['Component','Finished','Standalone'].map(g => [g, list.filter(i => i.role === g),
    {Component:'parts that combine',Finished:'built from two parts',Standalone:'no recipe'}[g]]);
  else if (state.group === 'cells') { const ns = [...new Set(list.map(i => i.count))].sort((a,b)=>a-b);
    groups = ns.map(n => [n + (n === 1 ? ' cell' : ' cells'), list.filter(i => i.count === n), '']); }
  else groups = RAR.map(r => [r, list.filter(i => i.rarity === r), 'base price ' + {Common:3,Rare:6,Epic:10,Legendary:15}[r] + 'g; built items cost their parts + 25%']);
  const sortK = (a,b) => a.count - b.count || a.price - b.price || a.order - b.order;
  out.innerHTML = groups.filter(g => g[1].length).map(([t, l, s]) =>
    '<section><h2>'+t+' <small>'+l.length+' item'+(l.length>1?'s':'')+(s?' · '+s:'')+'</small></h2><div class="grid">'+l.sort(sortK).map(card).join('')+'</div></section>').join('')
    || '<p class="empty">No items match these filters.</p>';
  count.textContent = list.length + ' of ' + D.items.length + ' items';
  save();
}
bagGrid.innerHTML = D.bags.map(b => { const cells = []; for (let y=0;y<b.h;y++) for (let x=0;x<b.w;x++) cells.push([x,y]);
  return '<article class="card" '+RV('Common')+'><div class="top"><div class="shape">'+shape(cells,b.w,b.h,b.icon,b.art)+'</div><div class="head"><div class="name">'+esc(b.name)+'</div>' +
  '<div class="nums"><span><b>'+(b.price ? b.price+'g' : 'starter')+'</b></span><span><b>'+(b.w*b.h)+'</b> cells</span><span>'+b.w+'×'+b.h+'</span></div></div></div><p class="desc">'+esc(b.desc)+'</p></article>'; }).join('');

document.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (!a) return; e.preventDefault();
  let el = document.getElementById(a.dataset.go);
  if (!el) { Object.assign(state, {rar:new Set(), role:'', tag:'', champ:'', odd:false, q:''}); for (const id of ['role','tag','champ']) document.getElementById(id).value=''; odd.checked=false; q.value=''; render(); el = document.getElementById(a.dataset.go); }
  el.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block:'center'});
  el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); });
render();
</script>
`;
write();
