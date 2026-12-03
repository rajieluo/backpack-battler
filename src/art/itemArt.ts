/**
 * Placeholder item art (Roger, Nov 30): one hand-authored flat SVG per item and bag, until real artists take over.
 * Each drawing uses 100 units per backpack cell in the item's unrotated bounding box (w*100 x h*100),
 * and is clipped to the item's real cells, so shaped items never paint into their holes.
 * Style: flat 2D high fantasy, dark ink outline, one highlight. No League art or likenesses.
 */

// ---- palette ----
const O = '#241a14'; // ink outline
const HI = 'rgba(255,255,255,0.38)';
const steel = '#cfd8e3', steelD = '#8796a8', gold = '#f2b631', goldD = '#b8790f';
const wood = '#b57a44', woodD = '#74492a', leather = '#9a5b33', leatherD = '#6e3c1f';
const red = '#e0393e', green = '#4caf50', greenD = '#2f7d3a', cyan = '#5ad1e6', cream = '#f1e4c3';
const glass = 'rgba(225,240,250,0.92)';

// ---- small helpers ----
const pts = (p: number[]) => p.join(' ');
const poly = (p: number[], fill: string, extra = '') => `<polygon points="${pts(p)}" fill="${fill}" ${extra}/>`;
const path = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const circ = (cx: number, cy: number, r: number, fill: string, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const ell = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
const line = (d: string, color: string, w: number, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" ${extra}/>`;
/** A thick stroke with an ink outline (draws the outline wider underneath). */
const rod = (d: string, color: string, w: number) => line(d, O, w + 10) + line(d, color, w);
const NS = 'stroke="none"';
/** A 4-point sparkle. */
const spark = (x: number, y: number, r: number, fill = '#fff6c9') =>
  poly([x, y - r, x + r * 0.28, y - r * 0.28, x + r, y, x + r * 0.28, y + r * 0.28, x, y + r, x - r * 0.28, y + r * 0.28, x - r, y, x - r * 0.28, y - r * 0.28], fill, 'stroke-width="3"');
/** A 5-point star. */
const star = (x: number, y: number, r: number, fill: string, ir = 0.45) => {
  const p: number[] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * ir : r; p.push(+(x + Math.cos(a) * rr).toFixed(1), +(y + Math.sin(a) * rr).toFixed(1)); }
  return poly(p, fill, 'stroke-width="3"');
};
/** Spikes around a circle. */
const spikes = (cx: number, cy: number, r0: number, r1: number, n: number, half: number, fill: string) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2, b = half;
    const P = (ang: number, r: number) => [+(cx + Math.cos(ang) * r).toFixed(1), +(cy + Math.sin(ang) * r).toFixed(1)];
    s += poly([...P(a - b, r0), ...P(a, r1), ...P(a + b, r0)], fill);
  }
  return s;
};
/** Heart centred on (x, y), about 2r wide. */
const heart = (x: number, y: number, r: number, fill: string, extra = '') =>
  path(`M${x} ${y + r} C${x - r * 1.6} ${y - r * 0.1} ${x - r * 0.9} ${y - r * 1.3} ${x} ${y - r * 0.45} C${x + r * 0.9} ${y - r * 1.3} ${x + r * 1.6} ${y - r * 0.1} ${x} ${y + r}Z`, fill, extra);
const g = (transform: string, body: string) => `<g transform="${transform}">${body}</g>`;
/**
 * A curved katana blade along a quadratic Bezier (S -> C -> E, spine side), edge on the convex side.
 * Returns the blade polygon plus helpers for lines that follow the curve (hamon, ridge).
 */
const katana = (S: [number, number], C: [number, number], E: [number, number], w0: number, w1: number) => {
  const at = (t: number) => {
    const u = 1 - t;
    const x = u * u * S[0] + 2 * u * t * C[0] + t * t * E[0], y = u * u * S[1] + 2 * u * t * C[1] + t * t * E[1];
    let tx = 2 * u * (C[0] - S[0]) + 2 * t * (E[0] - C[0]), ty = 2 * u * (C[1] - S[1]) + 2 * t * (E[1] - C[1]);
    const l = Math.hypot(tx, ty); tx /= l; ty /= l;
    return { x, y, nx: -ty, ny: tx, w: w0 + (w1 - w0) * t };
  };
  const f = (n: number) => +n.toFixed(1);
  /** A polyline at fraction k of the blade width from the spine (0 = spine, 1 = edge), t from a to b, optional wave. */
  const along = (k: number, a: number, b: number, wave = 0, waves = 0) => {
    let d = '';
    for (let i = 0; i <= 40; i++) {
      const t = a + ((b - a) * i) / 40, p = at(t), o = p.w * k + wave * Math.sin(i / 40 * Math.PI * 2 * waves);
      d += `${i ? 'L' : 'M'}${f(p.x + p.nx * o)} ${f(p.y + p.ny * o)} `;
    }
    return d;
  };
  // blade outline: spine out to the tip, kissaki curving from the tip back to the edge, edge home
  const K = 0.9, e = at(1), ke = at(K), kc = at(0.99);
  const tip = { x: f(e.x + e.nx * e.w * 0.3), y: f(e.y + e.ny * e.w * 0.3) };
  let d = along(0, 0, 0.965) + `L${tip.x} ${tip.y} `;
  d += `Q${f(kc.x + kc.nx * kc.w * 1.1)} ${f(kc.y + kc.ny * kc.w * 1.1)} ${f(ke.x + ke.nx * ke.w)} ${f(ke.y + ke.ny * ke.w)} `;
  for (let i = 40; i >= 0; i--) { const p = at((K * i) / 40); d += `L${f(p.x + p.nx * p.w)} ${f(p.y + p.ny * p.w)} `; }
  return { d: d + 'Z', along, at, tip };
};

// ---- the art: inner SVG markup per item id ----
export const ITEM_ART: Record<string, string> = {
  // ================= Common =================
  wooden_sword: // 1x2, +AD. A training sword, wood grain and all.
    poly([50, 10, 67, 32, 64, 128, 36, 128, 33, 32], '#ddb071') +
    poly([50, 18, 58, 33, 56, 122, 50, 122], HI, NS) +
    line('M44 40 Q47 80 44 118 M56 50 Q53 84 57 116', woodD, 2.5, 'opacity=".6"') +
    rect(16, 126, 68, 15, woodD, 6) + rect(41, 141, 18, 38, '#5b3720', 3) +
    line('M41 150 L59 156 M41 162 L59 168', '#8a5a36', 3) + circ(50, 184, 10, woodD),

  health_potion: // 1x1, heals at low HP
    rect(39, 14, 22, 22, glass, 3) + rect(35, 7, 30, 12, wood, 4) +
    circ(50, 63, 31, glass) +
    path('M26 58 Q50 48 74 58 A25 25 0 1 1 26 58Z', red, NS) +
    line('M50 60 v15 M42.5 67.5 h15', '#fff', 5, 'stroke-linecap="round"') +
    ell(38, 50, 6, 10, HI, `${NS} transform="rotate(30 38 50)"`),

  apple: // 1x1, regen
    path('M50 34 C30 16 8 32 13 58 C18 84 36 93 50 86 C64 93 82 84 87 58 C92 32 70 16 50 34Z', '#e2383f') +
    ell(31, 52, 7, 13, HI, `${NS} transform="rotate(20 31 52)"`) +
    line('M50 34 Q51 20 58 11', woodD, 5, 'stroke-linecap="round"') +
    path('M55 22 Q70 8 82 18 Q68 32 55 22Z', green),

  whetstone: // 1x1
    g('rotate(-22 50 52)', rect(12, 38, 76, 30, '#8f98a3', 9) + rect(16, 41, 68, 10, '#b6bec7', 5, NS) +
      line('M24 58 h20 M52 60 h22', '#6f7782', 3)) +
    spark(80, 22, 13, '#ffd34d') + spark(64, 12, 7, '#ffe9a3'),

  stamina_tonic: // 1x1, starting mana
    rect(41, 9, 18, 20, glass, 3) + rect(38, 5, 24, 10, wood, 3) +
    rect(27, 27, 46, 64, glass, 13) + rect(31, 43, 38, 44, '#3fa7f5', 9, NS) +
    poly([55, 47, 42, 68, 51, 68, 45, 84, 61, 61, 52, 61, 58, 47], '#ffe14d', 'stroke-width="3"') +
    rect(33, 31, 7, 30, HI, 3, NS),

  lucky_coin: // 1x1, crit
    circ(50, 50, 39, gold) + circ(50, 50, 30, 'none', `stroke="${goldD}" stroke-width="3"`) +
    [[50, 39], [61, 50], [50, 61], [39, 50]].map(([x, y]) => circ(x, y, 9.5, '#3fa34d', 'stroke-width="3"')).join('') +
    line('M50 50 Q56 62 54 70', greenD, 4) +
    path('M22 38 A30 30 0 0 1 40 18', 'none', `stroke="${HI}" stroke-width="6" stroke-linecap="round"`),

  garnet_shard: // drawn 1x1, refit to 1x2 below
    poly([50, 9, 79, 34, 68, 90, 32, 90, 21, 34], '#c81f37') +
    poly([50, 9, 79, 34, 50, 44, 21, 34], '#f0566c', NS) +
    poly([50, 44, 68, 90, 32, 90], '#9d1429', NS) +
    line('M21 34 L50 44 L79 34 M50 44 L32 90 M50 44 L68 90', O, 3) +
    spark(36, 26, 8),

  primer_tome: // drawn 1x1, refit to 1x2 below
    rect(20, 76, 64, 14, cream, 3) + rect(17, 14, 64, 70, '#2f6fd6', 6) +
    rect(17, 14, 13, 70, '#2353a8', 4) + line('M84 80 v8 M22 80 h60', '#c7b48a', 2) +
    star(56, 46, 15, gold) + rect(34, 20, 6, 56, HI, 3, NS),

  agility_cloak: // drawn 1x1, refit to 1x2 below
    path('M32 16 H68 L88 88 Q50 76 12 88 Z', '#2e9e6b') +
    path('M40 22 L30 82 M60 22 L70 82 M50 24 V80', 'none', `stroke="#1d7a50" stroke-width="3"`) +
    path('M32 16 Q50 30 68 16', '#1d7a50') + circ(50, 20, 7, gold) +
    line('M6 40 h12 M4 54 h10 M84 36 h12', '#d7f5e6', 3, 'stroke-linecap="round"'),

  leech_fang: // 1x1, lifesteal on hit
    path('M24 12 H78 Q76 38 62 60 L52 90 L44 60 Q28 38 24 12Z', '#f2ead6') +
    rect(20, 8, 62, 14, '#c2405a', 7) +
    path('M46 26 Q48 50 52 80', 'none', `stroke="${HI}" stroke-width="5" stroke-linecap="round"`) +
    path('M52 86 Q60 96 52 100 Q44 96 52 86Z', red),

  glimmer_mote: // drawn 1x1, refit to 1x2 below
    circ(50, 50, 34, 'rgba(90,209,230,0.25)', NS) +
    poly([50, 8, 59, 41, 92, 50, 59, 59, 50, 92, 41, 59, 8, 50, 41, 41], cyan) +
    poly([50, 22, 55, 45, 78, 50, 55, 55, 50, 78, 45, 55, 22, 50, 45, 45], '#c9f6ff', NS) +
    spark(80, 20, 8) + spark(20, 78, 6),

  dark_shard: // 1x1
    poly([68, 34, 88, 52, 76, 90, 60, 90], '#3b1f62') +
    poly([46, 6, 66, 38, 58, 92, 34, 92, 26, 38], '#4b2a7a') +
    poly([46, 6, 66, 38, 46, 46], '#8a5ad6', NS) + poly([46, 6, 46, 46, 26, 38], '#6c40ad', NS) +
    line('M26 38 L46 46 L66 38 M46 46 V92', O, 3) + circ(46, 60, 26, 'rgba(155,93,229,0.18)', NS),

  // ---- 1x2 commons ----
  recurve_bow: // Hornbow, 1x2
    line('M38 14 L38 186', '#efe6cf', 3) +
    rod('M36 12 Q82 26 66 66 Q56 100 66 134 Q82 174 36 188', '#ddc9a0', 10) +
    rect(58, 86, 16, 28, leatherD, 4) +
    path('M36 12 q-8 -2 -10 6', 'none', `stroke="${O}" stroke-width="6" stroke-linecap="round"`) +
    path('M36 188 q-8 2 -10 -6', 'none', `stroke="${O}" stroke-width="6" stroke-linecap="round"`),

  blasting_wand: // Sparkcaster Wand, 1x2, AP + mana
    rect(43, 66, 14, 124, '#5a3d8a', 6) + rect(41, 80, 18, 8, gold, 3) + rect(41, 160, 18, 8, gold, 3) +
    star(50, 40, 30, '#ffb52e', 0.42) + star(50, 40, 14, '#fff1a8', 0.45) +
    spark(18, 16, 8) + spark(84, 70, 7, '#ffd34d') + spark(82, 14, 5),

  warded_bracer: // 1x2, armor
    path('M22 18 Q50 8 78 18 L82 182 Q50 194 18 182Z', leatherD) +
    rect(32, 42, 36, 116, steel, 8) + rect(36, 46, 8, 100, HI, 4, NS) +
    line('M18 40 h64 M18 160 h64', leather, 6) +
    path('M50 74 L64 100 L50 126 L36 100Z', '#3a86ff'),

  null_mantle: // Hexward Scarf, 1x2, MR
    path('M30 70 L24 184 L40 174 L49 190 L58 176 L66 72Z', '#2f8a9a') +
    path('M14 22 Q50 40 86 22 L80 74 Q50 86 20 74Z', '#3aa3b4') +
    path('M18 46 Q50 62 82 46', 'none', `stroke="#22707c" stroke-width="4"`) +
    [100, 140].map((y) => path(`M45 ${y - 10} h10 l5 10 l-5 10 h-10 l-5 -10z`, 'none', 'stroke="#dff8fb" stroke-width="3"')).join('') +
    line('M28 174 l-6 12 M66 174 l4 12', '#2f8a9a', 4),

  wailing_mask: // Rare 2x2 (drawn 1x2, centred below), AP + HP
    path('M50 12 C84 12 90 52 87 92 C84 142 66 186 50 190 C34 186 16 142 13 92 C10 52 16 12 50 12Z', '#e8e2f0') +
    path('M24 74 Q36 60 46 78 Q36 86 24 74Z', O) + path('M76 74 Q64 60 54 78 Q64 86 76 74Z', O) +
    ell(50, 134, 13, 26, '#2b1838') +
    line('M32 86 Q30 110 34 128 M68 86 Q70 110 66 128', '#9b5de5', 5, 'stroke-linecap="round"') +
    path('M30 26 Q40 18 52 18', 'none', `stroke="${HI}" stroke-width="6" stroke-linecap="round"`),

  runic_codex: // Rare 4x1 (drawn 3x1, stretched below), AP + mana (Sparkcaster Wand + Primer Tome)
    rect(14, 12, 272, 76, '#3b2a6e', 10) + rect(22, 18, 256, 64, '#5a3fa6', 8) + rect(140, 12, 20, 76, '#2a1d52') +
    [60, 100, 200, 240].map((x) => star(x, 50, 14, '#9fd0ff')).join('') +
    circ(150, 50, 16, gold) + circ(150, 50, 8, '#7a4cff', NS) + line('M30 22 H130', HI, 5, 'stroke-linecap="round"'),

  leech_blade: // Rare L ['#.','#.','##'], AD + lifesteal (Wooden Sword + Leech Fang): a scythe, haft up the long side, blade along the foot
    rod('M50 14 L52 262', woodD, 14) + line('M50 18 L51 250', wood, 6) +
    line('M44 60 L58 70 M44 84 L58 94 M44 108 L58 118', leatherD, 4) + circ(50, 14, 9, gold) +
    rect(36, 244, 32, 30, steelD, 6) +
    path('M62 250 Q140 222 194 262 Q160 252 120 262 Q90 270 64 280Z', steel) +
    path('M70 256 Q140 234 186 258 Q150 250 118 256 Q92 262 72 266Z', HI, NS) +
    path('M80 272 Q130 256 180 262', 'none', 'stroke="#b3202b" stroke-width="4" stroke-linecap="round"') +
    path('M120 266 Q126 282 120 294 Q114 282 120 266Z', red) + path('M160 264 Q164 276 160 286 Q156 276 160 264Z', red),

  hunters_recurve: // Rare C-shaped 2x3 bow ['##','#.','##'] (Hornbow + Quill Dagger)
    path('M180 30 Q40 20 30 150 Q40 280 180 270', 'none', `stroke="${O}" stroke-width="30" stroke-linecap="round"`) +
    path('M180 30 Q40 20 30 150 Q40 280 180 270', 'none', `stroke="${wood}" stroke-width="18" stroke-linecap="round"`) +
    path('M60 60 Q46 100 44 150', 'none', `stroke="${HI}" stroke-width="6" stroke-linecap="round"`) +
    line('M180 30 L180 270', cream, 3) + rect(16, 136, 30, 28, leatherD, 6) +
    poly([120, 50, 190, 50, 176, 40], '#9a6be0') + poly([120, 250, 190, 250, 176, 260], '#9a6be0'),

  chain_hauberk: // Rare 2x2, armor (Iron Plate + Warded Bracer)
    path('M50 18 H150 L186 56 L164 82 L150 70 V184 H50 V70 L36 82 L14 56Z', steelD) +
    Array.from({ length: 6 }, (_, r) => Array.from({ length: 5 }, (_, c) => circ(66 + c * 17 + (r % 2) * 8, 84 + r * 17, 7, 'none', `stroke="${steel}" stroke-width="4"`)).join('')).join('') +
    path('M76 18 Q100 42 124 18', '#5f6a79') + rect(50, 150, 100, 12, leatherD) + rect(92, 148, 16, 16, gold, 3),

  quill_dagger: // 1x2, attack speed
    poly([50, 8, 65, 30, 61, 106, 39, 106, 35, 30], steel) + poly([50, 14, 57, 30, 55, 102, 50, 102], HI, NS) +
    rect(24, 104, 52, 12, gold, 5) +
    path('M50 116 C74 132 74 172 52 196 C34 172 30 132 50 116Z', '#f4f0e6') +
    line('M50 120 Q54 160 52 194', '#9aa7b8', 3) +
    line('M52 134 l14 -6 M52 150 l15 -4 M52 166 l13 -2 M50 140 l-13 -6 M50 158 l-14 -4', '#c9c2b0', 2.5),

  // ---- 1x3 ----
  ogre_sash: // Rare, +HP
    path('M22 8 Q50 20 78 8 L82 292 Q50 280 18 292Z', '#6f9a3c') +
    line('M28 40 Q50 50 72 40 M26 250 Q50 260 74 250', '#55792b', 4) +
    rect(18, 118, 64, 64, '#8b5a2b', 12) + rect(30, 130, 40, 40, '#d9c7a0', 6) +
    path('M42 134 L50 160 L58 134Z', '#fffaf0') +
    line('M34 290 v-20 M50 292 v-24 M66 290 v-20', '#55792b', 5, 'stroke-linecap="round"'),

  zephyr_charm: // Zephyr Blade, Rare L ['#.','#.','##'], attack speed + crit: a slim sabre with a swept guard and wind curling into the foot
    path('M10 60 Q28 44 44 56 M66 120 Q82 106 96 118 M8 150 Q24 138 40 148', 'none', 'stroke="#e5fff0" stroke-width="4" stroke-linecap="round"') +
    path('M58 8 C76 60 70 140 58 200 H40 C50 140 52 64 58 8Z', '#bfe9cf') +
    path('M58 8 C70 60 66 140 56 200 H50 C58 140 60 64 58 8Z', HI, NS) +
    path('M54 40 C60 90 58 140 50 192', 'none', 'stroke="#64c98a" stroke-width="4" opacity=".8"') +
    path('M18 204 Q50 192 90 206 Q130 222 150 252 Q120 228 88 220 Q50 214 18 204Z', gold) + circ(50, 208, 8, '#64c98a') +
    rect(42, 216, 16, 50, '#2f7d4f', 5) + line('M42 228 L58 236 M42 244 L58 252', '#64c98a', 3) + circ(50, 276, 11, gold) +
    path('M96 262 Q130 236 162 256 Q186 272 170 288 Q154 300 146 282', 'none', 'stroke="#e5fff0" stroke-width="6" stroke-linecap="round"') +
    path('M110 286 Q140 272 168 278', 'none', 'stroke="#9ee8bd" stroke-width="5" stroke-linecap="round"') +
    spark(84, 36, 8) + spark(184, 226, 6, '#e5fff0'),

  twinquiver: // Twinblades, Rare, AD + attack speed: a matched pair of short swords, red and blue hilts
    poly([30, 8, 42, 30, 40, 176, 20, 176, 18, 30], steel) + poly([30, 14, 38, 31, 36, 170, 30, 170], HI, NS) +
    poly([70, 8, 82, 30, 80, 176, 60, 176, 58, 30], steel) + poly([70, 14, 78, 31, 76, 170, 70, 170], HI, NS) +
    line('M30 40 V164 M70 40 V164', steelD, 2.5) +
    rect(8, 176, 44, 14, gold, 5) + rect(48, 176, 44, 14, gold, 5) +
    rect(22, 190, 16, 64, red, 4) + rect(62, 190, 16, 64, '#3a86ff', 4) +
    line('M22 206 L38 214 M22 224 L38 232 M62 206 L78 214 M62 224 L78 232', O, 2.5) +
    circ(30, 266, 11, gold) + circ(70, 266, 11, gold) + circ(30, 266, 4, red, NS) + circ(70, 266, 4, '#3a86ff', NS),

  giants_belt: // Titan's Girdle, Epic, Brakka
    rect(24, 4, 52, 292, leather, 10) + line('M30 4 V296 M70 4 V296', leatherD, 3, 'stroke-dasharray="8 7"') +
    [40, 70, 230, 260].map((y) => circ(50, y, 6, O, NS)).join('') +
    rect(10, 104, 80, 92, gold, 12) + rect(24, 118, 52, 64, leather, 6) + rect(46, 112, 8, 76, steel, 3) +
    path('M14 110 Q20 106 30 108', 'none', `stroke="${HI}" stroke-width="5" stroke-linecap="round"`),

  // ---- 2x2 ----
  iron_plate: // Common, armor
    path('M42 26 Q100 48 158 26 L178 68 Q160 92 162 122 Q150 172 100 186 Q50 172 38 122 Q40 92 22 68Z', steel) +
    path('M70 34 Q100 52 130 34 L126 56 Q100 66 74 56Z', steelD) +
    line('M100 60 V182', steelD, 4) +
    [[56, 84], [144, 84], [62, 150], [138, 150]].map(([x, y]) => circ(x, y, 6, steelD)).join('') +
    path('M50 80 Q56 120 74 160', 'none', `stroke="${HI}" stroke-width="10" stroke-linecap="round"`),

  spiked_shield: // Rare, armor + thorns
    spikes(100, 100, 66, 96, 10, 0.17, steel) +
    circ(100, 100, 70, '#7f8a96') + circ(100, 100, 56, '#98a3af', NS) +
    spikes(100, 100, 18, 40, 4, 0.5, steel) + circ(100, 100, 20, steelD) +
    path('M48 70 Q60 46 88 38', 'none', `stroke="${HI}" stroke-width="8" stroke-linecap="round"`),

  troll_hide: // Rare, regen + HP (Brakka)
    path('M30 30 L48 20 L64 30 L82 14 L100 28 L118 14 L136 30 L152 20 L170 30 L176 60 L188 80 L172 104 L184 130 L168 150 L176 176 L150 172 L130 188 L110 174 L90 188 L70 174 L48 186 L28 170 L34 146 L16 124 L30 104 L14 80 L28 60Z', '#6f9450') +
    [[70, 70, 14], [126, 66, 10], [100, 116, 18], [60, 140, 9], [142, 132, 13]].map(([x, y, r]) => circ(x, y, r, '#55783a', NS)).join('') +
    line('M60 96 l10 10 M70 96 l-10 10 M124 100 l10 10 M134 100 l-10 10', cream, 3) +
    line('M90 150 v24 M78 162 h24', '#c4f2a6', 6, 'stroke-linecap="round"'),

  warding_cloak: // Rare, MR
    path('M64 18 H136 L186 182 Q100 160 14 182Z', '#4b3a8a') + path('M64 18 Q100 46 136 18 L128 40 Q100 56 72 40Z', '#35286a') +
    circ(100, 108, 32, '#2f6fd6') + circ(100, 108, 22, '#f1f6ff', NS) + circ(100, 108, 14, '#6bb1ff', NS) + circ(100, 108, 7, O, NS) +
    circ(100, 26, 9, gold) + path('M40 160 L60 60', 'none', `stroke="${HI}" stroke-width="7" stroke-linecap="round"`),

  rimeguard_buckler: // Rare 2x3, armor + haste (Iron Plate + Glimmering Mote)
    path('M100 14 L184 44 Q188 200 100 290 Q12 200 16 44Z', steelD) + path('M100 32 L166 56 Q168 190 100 266 Q32 190 34 56Z', '#bfe6f2') +
    poly([100, 70, 108, 140, 100, 230, 92, 140], '#8fd3ea', NS) + poly([40, 150, 100, 142, 160, 150, 100, 158], '#8fd3ea', NS) +
    poly([100, 110, 112, 140, 142, 150, 112, 160, 100, 190, 88, 160, 58, 150, 88, 140], cyan) +
    poly([100, 124, 106, 144, 126, 150, 106, 156, 100, 176, 94, 156, 74, 150, 94, 144], '#e9fbff', NS) +
    spark(60, 80, 7) + spark(146, 214, 6) + path('M44 70 L60 190', 'none', `stroke="${HI}" stroke-width="7" stroke-linecap="round"`),

  wraith_cowl: // Rare, MR + HP
    path('M100 12 C162 12 184 70 184 120 L190 192 L166 178 L146 194 L124 180 L100 194 L76 180 L54 194 L34 178 L10 192 L16 120 C16 70 38 12 100 12Z', '#4a4f6b') +
    path('M100 48 C140 48 152 88 148 130 Q100 162 52 130 C48 88 60 48 100 48Z', '#0f1020') +
    ell(82, 104, 9, 6, cyan, NS) + ell(118, 104, 9, 6, cyan, NS) +
    path('M40 70 Q60 26 100 20', 'none', `stroke="${HI}" stroke-width="7" stroke-linecap="round"`),

  // ---- 2x3 ----
  war_hammer: // T ['###','.#.','.#.']: wide two-faced hammer head on a wrapped haft
    rect(136, 96, 28, 196, wood, 8) + line('M136 220 L164 232 M136 242 L164 254 M136 264 L164 276', woodD, 4) +
    rect(128, 280, 44, 16, steelD, 6) +
    rect(12, 14, 276, 74, steelD, 14) + rect(12, 14, 54, 74, steel, 10) + rect(234, 14, 54, 74, steel, 10) +
    rect(122, 8, 56, 86, gold, 6) + path('M150 26 L162 51 L150 76 L138 51Z', '#ff8a3d', 'stroke-width="3"') +
    rect(20, 22, 22, 12, HI, 4, NS),

  bramble_mail: // Thornweave Mail, Epic
    path('M52 18 H148 L190 68 L168 102 L156 90 L160 284 H40 L44 90 L32 102 L10 68Z', '#8b95a2') +
    Array.from({ length: 11 }, (_, i) => line(`M48 ${66 + i * 20} H152`, '#6b7585', 4, 'stroke-dasharray="5 6"')).join('') +
    path('M76 18 Q100 44 124 18', '#5f6a79') +
    rod('M18 78 C70 120 120 56 182 92', '#3d6b2a', 6) + rod('M44 210 C90 170 120 250 160 214', '#3d6b2a', 6) +
    [[50, 94], [96, 92], [140, 74], [78, 196], [130, 226]].map(([x, y]) => poly([x - 7, y, x, y - 16, x + 7, y], '#7fb24a', 'stroke-width="3"')).join('') +
    circ(100, 140, 17, '#8e2a4a') + path('M100 124 Q112 140 100 156 Q88 140 100 124Z', '#b93a62', NS) +
    path('M98 156 Q96 176 104 190', 'none', 'stroke="#3d6b2a" stroke-width="5"'),

  berserkers_heart: // Legendary, Brakka. ['#.#','###','.#.']: a burning heart, cracked open
    circ(150, 150, 140, 'rgba(255,80,40,0.16)', NS) +
    path('M150 286 C60 230 8 160 14 96 C20 30 96 8 150 78 C204 8 280 30 286 96 C292 160 240 230 150 286Z', '#c0262d') +
    path('M60 70 C76 46 104 50 116 74', 'none', `stroke="${HI}" stroke-width="10" stroke-linecap="round"`) +
    path('M150 120 C126 150 120 176 134 200 C118 196 108 180 112 164 C96 186 100 222 150 246 C200 222 204 186 188 164 C192 180 182 196 166 200 C180 176 174 150 150 120Z', '#ffb02e') +
    path('M150 170 C140 186 140 204 150 222 C160 204 160 186 150 170Z', '#fff1a8', NS) +
    line('M150 78 L140 104 L156 118 M86 120 L104 150 M214 120 L196 150', '#4a0d10', 5) +
    poly([18, 40, 40, 18, 52, 60], steelD) + poly([282, 40, 260, 18, 248, 60], steelD) +
    spark(250, 120, 12, '#ffd27a'),

  spirit_mantle: // Epic, MR + HP + regen
    path('M52 18 Q100 40 148 18 L182 100 Q170 200 192 282 Q164 262 142 292 Q120 262 100 292 Q80 262 58 292 Q36 262 8 282 Q30 200 18 100Z', 'rgba(127,214,194,0.95)') +
    path('M60 30 Q100 50 140 30 L150 70 Q100 90 50 70Z', '#5bb8a3') + circ(100, 66, 10, gold) +
    path('M40 130 Q70 110 66 150 Q62 180 94 170 M116 200 Q150 180 150 220', 'none', 'stroke="#e7fff8" stroke-width="5" stroke-linecap="round"') +
    heart(118, 132, 16, 'rgba(255,255,255,0.55)', NS),

  mountainheart: // Epic, HP (Pebble's Growth)
    poly([8, 286, 74, 40, 112, 120, 140, 88, 194, 286], '#7b8794') +
    poly([74, 40, 92, 78, 80, 72, 70, 86, 58, 70], '#ffffff', 'stroke-width="3"') + poly([140, 88, 154, 116, 142, 110, 128, 116], '#ffffff', 'stroke-width="3"') +
    poly([74, 40, 112, 120, 94, 286, 8, 286], 'rgba(0,0,0,0.12)', NS) +
    circ(102, 212, 40, 'rgba(255,93,115,0.3)', NS) + heart(102, 210, 26, '#ff5d73') +
    path('M88 196 Q92 188 100 190', 'none', `stroke="${HI}" stroke-width="5" stroke-linecap="round"`),

  // ---- 2x4 bases (Roger's named items) ----
  ga_sword: // H.A. Sword: comically huge
    poly([100, 6, 152, 60, 148, 284, 52, 284, 48, 60], steel) +
    poly([100, 14, 124, 60, 120, 278, 100, 278], HI, NS) + line('M100 60 V270', steelD, 6) +
    `<text x="100" y="252" font-family="Georgia,serif" font-size="30" font-weight="900" text-anchor="middle" fill="${steelD}" stroke="none" transform="rotate(-90 100 252)" dx="0">H.A.</text>` +
    rect(12, 282, 176, 24, gold, 10) + rect(86, 306, 28, 66, '#5b3a29', 4) +
    line('M86 318 L114 328 M86 338 L114 348 M86 358 L114 368', '#3b2418', 4) + circ(100, 382, 14, gold),

  big_staff: // Unnecessarily Big Staff: an absurd orb on a pole
    rect(83, 104, 34, 286, wood, 14) + rect(80, 170, 40, 12, gold, 4) + rect(80, 300, 40, 12, gold, 4) +
    circ(100, 66, 70, 'rgba(155,93,229,0.18)', NS) +
    circ(100, 66, 54, '#7b5cff') + circ(84, 50, 16, HI, NS) + circ(116, 84, 8, 'rgba(255,255,255,0.2)', NS) +
    path('M60 104 Q40 70 56 24 M140 104 Q160 70 144 24 M100 120 V112', 'none', `stroke="${gold}" stroke-width="9" stroke-linecap="round"`) +
    line('M117 210 Q150 220 150 240', '#c9b48a', 2.5) + g('rotate(14 156 252)', rect(138, 238, 38, 26, cream, 4) + `<text x="157" y="257" font-family="sans-serif" font-size="14" font-weight="700" text-anchor="middle" fill="#7a4e2a" stroke="none">XL</text>`),

  // ================= Epic shaped =================
  sorrowveil: // 2x4 rect: a weeping shroud with burning hem
    path('M38 28 Q100 0 162 28 L182 322 Q100 344 18 322Z', '#3b2a55') +
    path('M18 322 Q30 380 48 340 Q60 392 80 344 Q100 396 120 344 Q140 392 152 340 Q170 380 182 322Z', '#ff7a3d') +
    path('M30 330 Q40 360 50 338 Q64 370 80 340 Q100 372 120 340 Q136 370 150 338 Q162 360 170 330Z', '#ffd36b', NS) +
    ell(100, 118, 46, 56, '#d4cbe2') +
    path('M74 106 Q84 96 94 110 M106 110 Q116 96 126 106', 'none', `stroke="${O}" stroke-width="6" stroke-linecap="round"`) +
    path('M84 148 Q100 136 116 148', 'none', `stroke="${O}" stroke-width="5" stroke-linecap="round"`) +
    line('M82 116 Q80 150 86 190 M118 116 Q120 160 114 200', '#9b5de5', 5, 'stroke-linecap="round"'),

  boundless_edge: // ['####..', '..####']: an impossibly long katana (Roger, Dec 3), handle top-left, blade curving down into the lower row
    (() => {
      const k = katana([140, 52], [370, 125], [588, 140], 24, 17);
      const wrap = Array.from({ length: 6 }, (_, i) => { const x = -98 + i * 16; return `M${x} 0 L${x + 16} 24 M${x} 24 L${x + 16} 0`; }).join(' ');
      // wind (it is built from Zephyr Blade) swirling around the blade (Roger): two strands spiral along the curve,
      // the half of each turn behind the blade is drawn under it, the half in front over it
      const f1 = (n: number) => +n.toFixed(1);
      // how far the wind can reach past the spine (side -1) and past the edge (side +1) at t before leaving the item's cells,
      // smoothed over nearby t, so the spiral leans to whichever side has room instead of being cut off
      const inCells = (x: number, y: number) => y > 6 && y < 194 && (x < 200 ? x > 6 && y < 94 : x < 400 || (x < 594 && y > 106));
      const reach = (t: number, side: 1 | -1) => {
        const p = k.at(t), base = side > 0 ? p.w : 0;
        let r = 0;
        while (r < 70 && inCells(p.x + p.nx * (base + side * (r + 6)), p.y + p.ny * (base + side * (r + 6)))) r += 2;
        return r;
      };
      const win = [-0.06, -0.045, -0.03, -0.015, 0, 0.015, 0.03, 0.045, 0.06], clampT = (t: number) => Math.min(1, Math.max(0, t));
      const low = (t: number, side: 1 | -1) => Math.min(...win.map((d) => reach(clampT(t + d), side)));
      const room = (t: number, side: 1 | -1) => win.reduce((sum, d) => sum + low(clampT(t + d), side), 0) / win.length;
      const swirl = (phase: number, a: number, b: number, turns: number, amp: number) => {
        let back = '', front = '', prev: boolean | null = null, last = '';
        for (let i = 0; i <= 160; i++) {
          const s = i / 160, t = a + (b - a) * s, p = k.at(t), ph = phase + Math.PI * 2 * turns * s;
          const up = Math.min(amp, room(t, -1)), down = Math.min(amp, room(t, 1)), r = Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.15)), 0.7);
          const o = p.w / 2 + r * ((down - up) / 2 + ((p.w + down + up) / 2) * Math.sin(ph));
          const pt = `${f1(p.x + p.nx * o)} ${f1(p.y + p.ny * o)}`, isFront = Math.cos(ph) > 0;
          if (isFront !== prev) { const seg = `M${last || pt} `; if (isFront) front += seg; else back += seg; }
          if (isFront) front += `L${pt} `; else back += `L${pt} `;
          prev = isFront; last = pt;
        }
        return { back, front };
      };
      const gust = (d: string, c: string, w: number) => path(d, 'none', `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`);
      const sA = swirl(0, 0.05, 0.95, 3, 58), sB = swirl(Math.PI * 0.8, 0.12, 0.92, 2.5, 42);
      const behind = gust(sA.back, '#c9f5dc', 5) + gust(sB.back, '#8fdcb0', 3.5);
      const inFront = gust(sA.front, '#4fae86', 8) + gust(sA.front, '#effff6', 4.5) + gust(sB.front, '#4fae86', 6.5) + gust(sB.front, '#b6f0cf', 3);
      const wind = behind;
      return wind + path(k.d, steel) +
        path(k.along(0.6, 0.02, 0.9, 2.2, 9) + k.along(1, 0.9, 0.02).replace('M', 'L') + 'Z', '#eef4fa', NS) +
        line(k.along(0.6, 0.02, 0.9, 2.2, 9), '#a9b6c6', 2) +
        path(k.along(0, 0.02, 0.97) + k.along(0.28, 0.97, 0.02).replace('M', 'L') + 'Z', HI, NS) +
        line(k.along(0.3, 0.04, 0.9), steelD, 3) +
        line(k.along(0.42, 0.16, 0.34) + k.along(0.42, 0.5, 0.68), '#b48cff', 3, 'opacity=".85"') +
        g('translate(140 52) rotate(17.6)',
          rect(-104, 0, 100, 24, '#ece4cf', 5) + line(wrap, '#2b2f52', 7, 'stroke-linecap="butt"') + rect(-104, 0, 100, 24, 'none', 5) +
          rect(-114, -1, 14, 26, gold, 5) + rect(-10, -1, 12, 26, goldD, 3) +
          ell(6, 12, 8, 31, '#3d3a4c') + line('M6 -12 V36', goldD, 2.5) +
          poly([14, 0, 28, 0, 28, 24, 14, 24], gold)) +
        inFront + spark(k.tip.x - 30, k.tip.y - 26, 15, '#fff6c9') + spark(370, 46, 9, '#e9dbff');
    })(),

  crimson_drinker: // sword with crossguard, ['.#.','###','.#.'x4]
    path('M150 6 Q170 30 166 46 A16 16 0 0 1 134 46 Q130 30 150 6Z', red) +
    rect(138, 54, 24, 70, '#4a1d1d', 6) + line('M138 70 L162 80 M138 90 L162 100 M138 110 L162 120', '#7b2f2f', 4) +
    poly([128, 178, 172, 178, 176, 520, 150, 592, 124, 520], '#cfd6df') +
    path('M128 196 l-8 14 l8 14 l-8 14 l8 14 l-8 14 l8 14 M172 196 l8 14 l-8 14 l8 14 l-8 14 l8 14 l-8 14', 'none', `stroke="${O}" stroke-width="3"`) +
    poly([143, 186, 157, 186, 157, 520, 150, 548, 143, 520], '#b3202e', NS) +
    poly([12, 150, 60, 120, 240, 120, 288, 150, 240, 180, 60, 180], '#8b1e2a') +
    path('M60 120 L240 120', 'none', `stroke="${gold}" stroke-width="5"`) +
    circ(150, 150, 18, '#ff4d5e') + circ(145, 144, 6, HI, NS) +
    path('M86 180 Q90 200 84 210 Q78 200 86 180Z M212 180 Q216 196 212 204 Q206 196 212 180Z', red),

  angels_bargain: // cross ['.##.','####','.##.']: winged sword with halo
    g('', path('M186 140 C140 98 64 96 8 118 C36 132 28 146 56 156 C34 168 56 178 88 176 C120 192 160 176 186 162Z', '#f6f3ea') +
      path('M150 132 C120 120 80 118 40 124 M150 152 C120 150 96 156 70 164', 'none', 'stroke="#c9c2b0" stroke-width="3"')) +
    g('translate(400 0) scale(-1 1)', path('M186 140 C140 98 64 96 8 118 C36 132 28 146 56 156 C34 168 56 178 88 176 C120 192 160 176 186 162Z', '#f6f3ea') +
      path('M150 132 C120 120 80 118 40 124 M150 152 C120 150 96 156 70 164', 'none', 'stroke="#c9c2b0" stroke-width="3"')) +
    ell(200, 38, 56, 16, 'none', `stroke="${O}" stroke-width="16"`) + ell(200, 38, 56, 16, 'none', `stroke="${gold}" stroke-width="8"`) +
    rect(190, 62, 20, 50, '#5b3a29', 4) + circ(200, 64, 10, gold) + rect(160, 108, 80, 16, gold, 6) +
    poly([186, 124, 214, 124, 212, 268, 200, 294, 188, 268], steel) + poly([200, 128, 208, 128, 206, 264, 200, 280], HI, NS),

  galeshot_longbow: // W ['#.#.#','#####']: bow belly along the bottom, arrow nocked in the middle prong
    path('M120 176 Q170 160 220 174 M280 174 Q330 160 380 176', 'none', 'stroke="#e9fff2" stroke-width="5" stroke-linecap="round"') +
    rod('M50 18 C48 104 90 152 250 152 C410 152 452 104 450 18', '#4f9d6a', 14) +
    path('M50 18 C48 104 90 152 250 152 C410 152 452 104 450 18', 'none', 'stroke="#f2d27a" stroke-width="4" stroke-dasharray="2 18"') +
    rect(230, 136, 40, 30, gold, 6) +
    line('M250 190 V40', woodD, 8) + poly([250, 6, 266, 40, 234, 40], steel) +
    poly([250, 194, 236, 172, 236, 150, 250, 166, 264, 150, 264, 172], '#e9fff2', 'stroke-width="3"') +
    poly([38, 18, 50, 0, 62, 18, 50, 40], '#e9fff2', 'stroke-width="3"') + poly([438, 18, 450, 0, 462, 18, 450, 40], '#e9fff2', 'stroke-width="3"'),

  tempest_bow: // ['#...#','#####']: U-bow, lightning arrow along the string
    rod('M50 10 C50 112 110 132 250 132 C390 132 450 112 450 10', '#4a5d7a', 16) +
    path('M50 10 C50 112 110 132 250 132 C390 132 450 112 450 10', 'none', 'stroke="#9fb6d9" stroke-width="4"') +
    rect(228, 118, 44, 28, '#2b3850', 6) +
    poly([62, 168, 150, 150, 140, 164, 250, 148, 240, 164, 380, 150, 372, 160, 456, 166, 372, 176, 380, 186, 240, 172, 250, 188, 140, 172, 150, 186], '#ffe14d', 'stroke-width="3"') +
    path('M18 74 Q30 50 50 58 Q62 40 80 54 Q92 66 78 80 Q50 88 18 74Z', '#c7d2e3') + path('M420 74 Q432 50 452 58 Q464 40 482 54 Q494 66 480 80 Q452 88 420 74Z', '#c7d2e3'),

  wizards_overhat: // ['.##.','.##.','####']: wizard's hat
    path('M198 10 C178 30 172 60 160 120 L112 222 H288 L240 120 C228 70 222 40 198 10Z', '#5b3fa8') +
    path('M198 10 C188 34 186 70 182 120', 'none', `stroke="${HI}" stroke-width="10" stroke-linecap="round"`) +
    path('M126 192 H274 L284 222 H116Z', gold) + rect(186, 192, 28, 30, '#ff7a3d', 4) +
    ell(200, 250, 192, 40, '#46308a') + path('M40 244 Q200 222 360 244', 'none', `stroke="${HI}" stroke-width="5"`) +
    star(220, 90, 16, gold) + star(170, 150, 11, '#fff1a8') + star(236, 158, 9, '#fff1a8'),

  stillstone_hourglass: // ['###','.#.','.#.','###']
    rect(8, 12, 284, 74, '#a39a8c', 14) + rect(8, 314, 284, 74, '#a39a8c', 14) +
    rect(14, 18, 272, 18, 'rgba(255,255,255,0.25)', 8, NS) +
    [60, 240].map((x) => circ(x, 49, 16, 'none', 'stroke="#5ad1e6" stroke-width="5"') + line(`M${x} 39 V49 L${x + 8} 55`, '#5ad1e6', 4)).join('') +
    [60, 240].map((x) => star(x, 351, 13, '#5ad1e6')).join('') +
    path('M108 86 H192 Q192 150 160 200 Q192 250 192 314 H108 Q108 250 140 200 Q108 150 108 86Z', glass) +
    path('M118 120 H182 Q178 160 155 196 H145 Q122 160 118 120Z', '#e8c170', NS) +
    line('M150 196 V300', '#e8c170', 4) + path('M114 314 Q150 262 186 314Z', '#e8c170', NS) +
    line('M116 100 Q116 150 140 186', HI, 6, 'stroke-linecap="round"'),

  gloomfire_staff: // ['#.','##','##','##','.#']: crooked staff with a dark flame
    rod('M150 494 L140 392 L162 306 L128 206 L92 128 L60 76', '#4a3b2e', 14) +
    [[141, 380], [158, 300], [104, 160]].map(([x, y]) => circ(x, y, 11, '#3a2d22')).join('') +
    path('M50 96 C16 84 14 50 32 28 C34 46 44 48 46 34 C46 18 58 8 68 2 C64 24 84 34 80 60 C78 84 66 96 50 96Z', '#6a2bd9') +
    path('M52 90 C34 82 32 62 42 48 C46 60 54 58 56 46 C64 56 70 70 66 80 C64 88 58 90 52 90Z', '#4dffb8', NS) +
    spark(86, 20, 7, '#c9a8ff') + spark(14, 12, 6, '#c9a8ff'),

  echoing_lantern: // ['.#.','###','###','.#.']
    rod('M118 100 Q118 22 150 22 Q182 22 182 100', '#7a6a4a', 8) +
    poly([108, 98, 192, 98, 236, 124, 64, 124], '#3d3a4a') +
    rect(58, 122, 184, 168, '#3d3a4a', 16) + rect(78, 138, 144, 136, '#ffd36b', 10) +
    [30, 48, 66].map((r, i) => circ(150, 206, r, 'none', `stroke="rgba(255,255,255,${0.75 - i * 0.2})" stroke-width="4" stroke-dasharray="10 8"`)).join('') +
    path('M150 168 C172 194 170 228 150 236 C130 228 128 194 150 168Z', '#ff7a3d') + path('M150 196 C160 210 158 226 150 228 C142 226 140 210 150 196Z', '#fff1a8', NS) +
    line('M150 138 V274 M78 206 H222', '#3d3a4a', 6) +
    poly([84, 290, 216, 290, 190, 320, 110, 320], '#3d3a4a') + rect(114, 318, 72, 60, '#2c2a36', 10),

  hollowvoid_rod: // Z ['###.','.##.','.###']
    rod('M30 50 L370 250', '#5d4b7a', 20) + circ(30, 50, 16, gold) + circ(370, 250, 16, gold) +
    circ(200, 150, 74, 'rgba(155,93,229,0.2)', NS) +
    circ(200, 150, 56, '#140c22') + circ(200, 150, 56, 'none', 'stroke="#9b5de5" stroke-width="8"') +
    path('M200 116 C230 118 236 150 214 160 C196 168 184 150 196 140', 'none', 'stroke="#c9a8ff" stroke-width="5" stroke-linecap="round"') +
    circ(256, 92, 6, '#c9a8ff', NS) + circ(140, 214, 5, '#c9a8ff', NS) + circ(268, 196, 4, '#c9a8ff', NS),

  wardveil_scepter: // T ['#####','..#..'x3]
    rect(238, 80, 24, 312, '#2f4a7a', 10) + rect(234, 160, 32, 12, gold, 4) + rect(234, 300, 32, 12, gold, 4) + circ(250, 384, 12, cyan) +
    path('M14 50 Q120 0 220 28 L250 8 L280 28 Q380 0 486 50 Q380 100 280 72 L250 92 L220 72 Q120 100 14 50Z', '#c6cfdd') +
    path('M40 50 Q130 22 222 44 M460 50 Q370 22 278 44', 'none', `stroke="${HI}" stroke-width="5" stroke-linecap="round"`) +
    circ(250, 50, 26, cyan) + circ(242, 42, 8, HI, NS) +
    [[60, 22, 9], [100, 78, 7], [400, 20, 8], [440, 80, 9], [160, 18, 5], [340, 84, 6]].map(([x, y, r]) => circ(x, y, r, 'rgba(173,232,255,0.6)', 'stroke-width="2.5"')).join(''),

  boundless_orb: // ring ['###','#.#','###']: a dark orbit with a hole in the middle
    path('M150 22 A128 128 0 1 1 149.9 22Z M150 78 A72 72 0 1 0 150.1 78Z', '#2a1f4a', 'fill-rule="evenodd"') +
    circ(150, 150, 100, 'none', 'stroke="#9b7bff" stroke-width="5" stroke-dasharray="14 10"') +
    [[150, 50], [250, 150], [150, 250], [50, 150]].map(([x, y]) => poly([x, y - 16, x + 12, y, x, y + 16, x - 12, y], gold, 'stroke-width="3"')).join('') +
    spark(78, 70, 9) + spark(232, 238, 8) + spark(236, 70, 6) + spark(66, 226, 6) +
    path('M54 96 A110 110 0 0 1 96 50', 'none', `stroke="${HI}" stroke-width="7" stroke-linecap="round"`),

  colossus_maul: // ['###','###','.#.','.#.']: huge two-faced maul, a ruby belt-buckle set in its head
    rect(136, 150, 28, 244, wood, 8) + line('M136 300 L164 312 M136 322 L164 334 M136 344 L164 356 M136 366 L164 378', woodD, 4) +
    rect(126, 376, 48, 18, steelD, 6) +
    rect(10, 34, 280, 150, steelD, 18) + rect(10, 34, 64, 150, steel, 14) + rect(226, 34, 64, 150, steel, 14) +
    rect(110, 22, 80, 174, leather, 10) + line('M118 22 V196 M182 22 V196', leatherD, 3, 'stroke-dasharray="8 7"') +
    rect(116, 72, 68, 70, gold, 10) + heart(150, 106, 22, red) +
    [[42, 60], [42, 158], [258, 60], [258, 158]].map(([x, y]) => circ(x, y, 8, steelD)).join('') +
    rect(18, 44, 22, 16, HI, 5, NS),

  frostcore_aegis: // ['.#.','###','###']: ice shield, point up
    poly([150, 6, 196, 96, 288, 118, 278, 232, 150, 294, 22, 232, 12, 118, 104, 96], '#9ad8f5') +
    poly([150, 6, 196, 96, 150, 120, 104, 96], '#d6f3ff', NS) + poly([12, 118, 104, 96, 150, 120, 150, 294, 22, 232], '#7cc3e8', NS) +
    line('M104 96 L150 120 L196 96 M150 120 V294 M12 118 L150 120 L288 118', '#5aa7cf', 3) +
    circ(150, 196, 40, '#e9fbff') +
    line('M150 164 V228 M122 180 L178 212 M122 212 L178 180', '#3a86c8', 5, 'stroke-linecap="round"'),

  natures_bulwark: // L ['#...','#...','####']
    path('M30 296 L36 140 Q40 90 50 70 Q60 90 64 140 L70 296Z', wood) + line('M44 120 Q48 200 46 280 M58 160 Q56 220 60 280', woodD, 3) +
    circ(50, 50, 40, greenD) + circ(34, 40, 22, green, NS) + circ(66, 56, 18, green, NS) + circ(50, 24, 14, '#7ccf6a', NS) +
    [110, 160, 210, 260, 310, 360].map((x, i) => poly([x - 22, 296, x - 22, 222 - (i % 2) * 8, x, 200 - (i % 2) * 8, x + 22, 222 - (i % 2) * 8, x + 22, 296], i % 2 ? '#a06b3c' : wood)).join('') +
    rod('M70 250 C140 226 220 270 300 236 C340 222 370 238 396 228', greenD, 6) +
    [[130, 238], [210, 252], [290, 236], [360, 230]].map(([x, y]) => path(`M${x} ${y} q12 -18 26 -10 q-10 16 -26 10z`, green, 'stroke-width="3"')).join('') +
    circ(160, 262, 10, '#7cf0c8', 'stroke-width="3"'),

  leviathan_slayer: // zigzag ['#...','##..','.##.','..##']: a sea-green bow along the diagonal, tentacle round the grip, harpoon arrow
    line('M40 40 L360 360', '#efe6cf', 3) +
    rod('M40 40 Q115 285 360 360', '#2f8f88', 16) +
    path('M40 40 Q115 285 360 360', 'none', 'stroke="#8fe3d6" stroke-width="4" stroke-dasharray="3 22"') +
    path('M40 40 q-6 -16 10 -24', 'none', `stroke="${O}" stroke-width="7" stroke-linecap="round"`) +
    path('M360 360 q16 6 24 -10', 'none', `stroke="${O}" stroke-width="7" stroke-linecap="round"`) +
    rod('M66 90 L300 324', wood, 7) + poly([300, 324, 336, 352, 322, 308], steel, 'stroke-width="3"') +
    poly([306, 312, 296, 290, 316, 318], steel, 'stroke-width="3"') + poly([312, 330, 290, 322, 318, 312], steel, 'stroke-width="3"') +
    poly([66, 90, 52, 70, 72, 74], '#e0393e', 'stroke-width="3"') + poly([66, 90, 46, 86, 62, 104], '#e0393e', 'stroke-width="3"') +
    g('translate(155 245) rotate(45)', rect(-14, -26, 28, 52, leatherD, 6)) +
    path('M112 214 C150 198 178 232 152 252 C128 272 152 300 188 286', 'none', `stroke="${O}" stroke-width="20" stroke-linecap="round"`) +
    path('M112 214 C150 198 178 232 152 252 C128 272 152 300 188 286', 'none', 'stroke="#8a55b5" stroke-width="12" stroke-linecap="round"') +
    [[126, 208], [160, 230], [142, 270], [172, 288]].map(([x, y]) => circ(x, y, 3.5, '#e7c6ff', NS)).join(''),

  specter_waltz: // T ['###','.#.'x4]: a ghost mid-dance
    path('M132 72 C80 56 50 30 10 40 C40 56 70 74 128 90Z', '#dfe7ff') + path('M168 72 C220 56 250 30 290 40 C260 56 230 74 172 90Z', '#dfe7ff') +
    path('M118 84 Q150 70 182 84 Q194 200 172 300 Q204 390 178 494 Q160 470 146 496 Q130 470 118 492 Q96 390 128 300 Q106 200 118 84Z', 'rgba(203,214,255,0.95)') +
    path('M140 120 Q124 220 140 300 Q118 390 134 470', 'none', 'stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity=".7"') +
    circ(150, 52, 32, '#eef2ff') + ell(140, 50, 5, 8, '#2b2b4a', NS) + ell(160, 50, 5, 8, '#2b2b4a', NS) + ell(150, 66, 5, 4, '#2b2b4a', NS) +
    line('M12 40 L-10 70 M288 40 L310 10', steel, 4) +
    path('M190 160 Q230 200 196 250 M108 340 Q76 380 112 420', 'none', 'stroke="#b8c6ff" stroke-width="5" stroke-linecap="round"'),

  frostwaltz_fan: // ['#.#','###','.#.','.#.']: a frosted dancer's fan, two long ribs, the spread leaf, a long handle
    circ(150, 150, 130, 'rgba(140,200,255,0.14)', NS) +
    rod('M150 230 L48 30', '#e8f4ff', 12) + rod('M150 230 L252 30', '#e8f4ff', 12) +
    path('M150 232 L18 112 Q150 50 282 112Z', '#7fb8f0') +
    path('M150 232 L18 112 Q84 84 118 82Z', '#a9d4ff', NS) + path('M150 232 L182 82 Q216 84 282 112Z', '#a9d4ff', NS) +
    path('M18 112 Q150 50 282 112', 'none', `stroke="${O}" stroke-width="8"`) +
    line('M150 232 L84 92 M150 232 L118 82 M150 232 L150 80 M150 232 L182 82 M150 232 L216 92', '#e8f4ff', 5) +
    path('M28 140 Q150 92 272 140', 'none', 'stroke="#ffffff" stroke-width="5" stroke-dasharray="10 10" opacity=".75"') +
    spark(48, 30, 18, '#f2fbff') + spark(252, 30, 18, '#f2fbff') +
    rect(136, 232, 28, 150, '#3b5b8c', 10) + rect(142, 240, 8, 130, 'rgba(255,255,255,0.3)', 4, NS) +
    rect(130, 288, 40, 14, steel, 5) + rect(130, 340, 40, 14, steel, 5) +
    circ(150, 232, 16, gold) + circ(150, 232, 6, '#fff6c9', NS) +
    path('M150 382 Q138 396 150 398 Q162 396 150 382', '#8fd4ff', 'stroke-width="3"') +
    star(100, 170, 12, '#ffffff') + star(206, 156, 9, '#dff2ff'),

  fallen_kings_edge: // ['.#.','###','.#.'x3]: crowned ghost-steel sword
    poly([108, 86, 108, 34, 128, 56, 150, 18, 172, 56, 192, 34, 192, 86], gold) +
    circ(150, 64, 8, '#4dffb8') + circ(122, 72, 5, red, 'stroke-width="2.5"') + circ(178, 72, 5, red, 'stroke-width="2.5"') +
    rect(138, 86, 24, 36, '#2c3e3a', 4) +
    poly([126, 176, 174, 176, 170, 440, 150, 494, 130, 440], '#5b7a74') + poly([150, 180, 162, 180, 160, 436, 150, 470], 'rgba(255,255,255,0.22)', NS) +
    line('M150 200 V430', '#7dffcf', 4, 'stroke-dasharray="14 12"') +
    path('M164 260 L156 280 L166 300', 'none', `stroke="${O}" stroke-width="3"`) +
    poly([14, 150, 70, 122, 230, 122, 286, 150, 230, 178, 70, 178], '#2c3e3a') + path('M70 122 L230 122', 'none', 'stroke="#7dffcf" stroke-width="4"') +
    circ(150, 150, 16, '#4dffb8') +
    path('M100 330 Q80 300 104 280 M196 380 Q220 350 198 324', 'none', 'stroke="#a8ffe0" stroke-width="5" stroke-linecap="round" opacity=".8"'),

  // ---- Legendaries (one per champion), 7-cell shapes ----
  starcallers_galaxy: // Legendary, Lyra. ['#..','###','.#.','.##']: a planet on its arm, star ring, stand with a foot
    circ(150, 150, 120, 'rgba(255,200,90,0.14)', NS) +
    rod('M60 60 L150 150', goldD, 8) +
    ell(150, 150, 138, 34, 'none', `stroke="${O}" stroke-width="16"`) + ell(150, 150, 138, 34, 'none', `stroke="${gold}" stroke-width="8"`) +
    ell(150, 150, 120, 22, 'none', 'stroke="#9fb6ff" stroke-width="4" stroke-dasharray="10 8"') +
    circ(150, 150, 34, '#ffd86b') + circ(150, 150, 20, '#fff3b8', NS) +
    circ(54, 54, 30, '#6d5bd0') + ell(54, 54, 44, 10, 'none', `stroke="${cyan}" stroke-width="5"`) + circ(44, 44, 8, HI, NS) +
    circ(270, 150, 14, '#7fd6ff') + circ(30, 150, 11, '#ff9ad5') +
    rect(138, 184, 24, 150, goldD, 6) + rect(132, 240, 36, 16, gold, 5) +
    path('M110 390 Q120 336 150 330 Q228 326 280 346 Q292 370 286 390Z', '#4a3a7a') + rect(120, 372, 160, 14, gold, 5) +
    star(236, 356, 12, '#fff6c9') + spark(250, 60, 14, '#fff6c9') + spark(100, 300, 10, '#c9d6ff'),

  worldspine_core: // Legendary, Pebble. ['..#','.##','###','#..']: a jagged crag with a molten heart
    circ(170, 210, 140, 'rgba(255,120,40,0.14)', NS) +
    poly([6, 394, 20, 296, 40, 240, 112, 214, 126, 140, 196, 104, 214, 20, 262, 6, 294, 40, 292, 140, 296, 296, 100, 298, 96, 394], '#6f6a64') +
    poly([214, 20, 262, 6, 294, 40, 250, 70, 236, 46], '#8e8880', NS) + poly([20, 296, 40, 240, 70, 250, 56, 300], '#8e8880', NS) +
    poly([126, 140, 196, 104, 214, 20, 230, 110, 180, 170], 'rgba(0,0,0,0.14)', NS) +
    circ(196, 226, 44, '#ff7a1a') + circ(196, 226, 26, '#ffd36b', NS) +
    line('M196 182 L226 120 L252 78 M196 270 L170 298 M152 226 L96 252 L56 300 L44 372 M240 226 L284 210', '#ff9a3d', 7) +
    line('M196 182 L226 120 L252 78 M196 270 L170 298 M152 226 L96 252 L56 300 L44 372 M240 226 L284 210', '#fff1c2', 2.5) +
    path('M228 36 Q246 24 262 30', 'none', `stroke="${HI}" stroke-width="8" stroke-linecap="round"`) +
    spark(270, 270, 12, '#ffd27a'),

  trappers_snarebow: // Legendary, Wren. ['#.#','###','.#.','.#.']: crossbow pointing up, eagle-feather limbs
    rod('M150 150 C110 150 50 140 40 20', '#4a5d7a', 16) + rod('M150 150 C190 150 250 140 260 20', '#4a5d7a', 16) +
    line('M40 20 L150 200 L260 20', '#e8e2cf', 3) +
    path('M18 40 Q30 6 60 14 Q54 38 40 60Z', '#f3ede0') + path('M282 40 Q270 6 240 14 Q246 38 260 60Z', '#f3ede0') +
    rect(132, 110, 36, 286, wood, 8) + line('M132 260 L168 272 M132 300 L168 312 M132 340 L168 352', woodD, 4) +
    rect(126, 150, 48, 40, steelD, 8) + circ(150, 170, 10, gold) +
    rect(144, 112, 12, 110, '#c9b48a', 3) + poly([134, 120, 150, 104, 166, 120, 158, 124, 142, 124], steel) +
    path('M138 196 L122 214 L138 218Z M162 196 L178 214 L162 218Z', '#e0393e') +
    circ(150, 384, 12, gold) +
    line('M150 100 L150 10', '#ffe14d', 4, 'stroke-dasharray="6 10" opacity=".9"'),

  nightfall_kris: // Legendary, Kesh. ['#..','##.','.#.','.##','..#']: wavy blade from the moon-hilt up to the tip
    circ(150, 250, 150, 'rgba(160,110,255,0.12)', NS) +
    path('M40 18 C30 60 80 90 70 130 C60 170 140 180 150 230 C160 280 190 300 210 330 L226 344 L194 352 C170 320 128 300 120 240 C112 190 40 170 38 130 C36 90 16 60 40 18Z', '#3b2a5c') +
    path('M40 18 C40 70 70 96 62 130 C56 168 128 186 136 232 C144 278 180 304 200 336', 'none', 'stroke="#b58cff" stroke-width="4" stroke-linecap="round"') +
    poly([176, 330, 236, 318, 248, 340, 190, 360], '#2a1f40') + path('M180 334 L242 324', 'none', 'stroke="#d9c2ff" stroke-width="3"') +
    rod('M218 352 L262 430', '#5a4630', 14) + line('M226 370 L240 362 M236 388 L250 380 M246 406 L260 398', '#8a6a46', 3) +
    path('M286 480 A30 30 0 1 1 256 446 A22 22 0 1 0 286 480Z', '#e8dcff') +
    star(96, 112, 7, '#e8dcff', 0.5) + star(168, 266, 6, '#e8dcff', 0.5) + spark(244, 290, 10, '#d9c2ff'),

  blast_powder_barrel: // Legendary, Fizzwick. 2x3: a banded powder keg with a skull label, three bombs and a lit fuse
    circ(100, 170, 110, 'rgba(255,140,40,0.14)', NS) +
    path('M40 110 Q30 190 40 270 Q100 290 160 270 Q170 190 160 110 Q100 92 40 110Z', '#8a5a32') +
    line('M44 140 Q100 156 156 140 M38 190 Q100 206 162 190 M44 240 Q100 256 156 240', '#5a3a1f', 5) +
    path('M38 124 Q100 140 162 124 L162 136 Q100 152 38 136Z', steelD, 'stroke-width="3"') +
    path('M38 250 Q100 266 162 250 L162 262 Q100 278 38 262Z', steelD, 'stroke-width="3"') +
    ell(100, 110, 60, 16, '#b07a46') + ell(100, 110, 44, 10, '#3a2414', NS) +
    rect(70, 172, 60, 44, cream, 6) + circ(100, 190, 11, O, NS) + circ(96, 188, 3, cream, NS) + circ(104, 188, 3, cream, NS) + rect(94, 198, 12, 8, O, 1, NS) +
    circ(48, 64, 26, '#2a2a36') + circ(40, 56, 7, HI, NS) + rect(42, 30, 12, 12, steelD, 2) +
    circ(152, 70, 22, '#2a2a36') + circ(146, 63, 6, HI, NS) + rect(146, 40, 12, 10, steelD, 2) +
    circ(100, 50, 18, '#2a2a36') + circ(95, 45, 5, HI, NS) +
    line('M48 30 Q60 8 84 14 Q96 18 102 6', '#c9b48a', 4) +
    spark(104, 6, 14, '#ffd84d') + spark(116, 14, 7, '#ff7a1a'),
};

/**
 * Basic components became 2 cells (Roger, Nov 30): 1x1 art is stretched to the 1x2 box
 * until these get redrawn for their new size.
 */
for (const id of ['garnet_shard', 'primer_tome', 'agility_cloak', 'glimmer_mote']) ITEM_ART[id] = g('scale(1 1.9) translate(0 2.6)', ITEM_ART[id]);
ITEM_ART.wailing_mask = g('translate(50 0)', ITEM_ART.wailing_mask);
ITEM_ART.runic_codex = g('scale(1.3333 1)', ITEM_ART.runic_codex);
ITEM_ART.twinquiver = g('scale(1 1.3333)', ITEM_ART.twinquiver); // drawn 1x3, stretched to 1x4 (Roger) // drawn 3x1, stretched to 4x1 (Roger) // 1x2 drawing centred in its 2x2 Rare frame

/**
 * Legendaries became plain 2x3 rectangles (Roger, Dec 1): their art was drawn for odd shapes, so it is scaled
 * evenly into the 200x300 box and centred.
 */
for (const [id, w, h] of [['berserkers_heart', 300, 300], ['starcallers_galaxy', 300, 400], ['worldspine_core', 300, 400], ['trappers_snarebow', 300, 400], ['nightfall_kris', 300, 500]] as const) {
  const k = Math.min(200 / w, 300 / h);
  ITEM_ART[id] = g(`translate(${(200 - w * k) / 2} ${(300 - h * k) / 2}) scale(${k})`, ITEM_ART[id]);
}

/** Bag art (atlas only; in game bags are drawn as leather slots). Same 100-units-per-cell layout. */
export const BAG_ART: Record<string, string> = {
  backpack: // 4x3
    path('M150 40 Q150 10 200 10 Q250 10 250 40', 'none', `stroke="${O}" stroke-width="14"`) + path('M150 40 Q150 10 200 10 Q250 10 250 40', 'none', `stroke="${leatherD}" stroke-width="7"`) +
    rect(40, 36, 320, 252, leather, 34) + path('M40 70 Q40 36 74 36 H326 Q360 36 360 70 V130 Q200 160 40 130Z', leatherD) +
    rect(184, 120, 32, 30, gold, 5) + rect(70, 176, 110, 90, '#b06c3c', 14) + rect(220, 176, 110, 90, '#b06c3c', 14) +
    line('M74 186 H176 M224 186 H326', cream, 3, 'stroke-dasharray="8 7"'),
  rucksack: // 4x2
    rect(30, 22, 340, 164, leather, 28) + path('M30 54 Q30 22 62 22 H338 Q370 22 370 54 V96 Q200 120 30 96Z', leatherD) +
    rect(186, 84, 28, 26, gold, 5) + rect(70, 120, 260, 54, '#b06c3c', 12) + line('M78 130 H322', cream, 3, 'stroke-dasharray="8 7"'),
  pouch: // 1x2
    path('M24 78 Q6 180 50 192 Q94 180 76 78 Q50 70 24 78Z', leather) +
    path('M24 78 L14 50 L32 60 L40 40 L50 58 L60 40 L68 60 L86 50 L76 78Z', '#b06c3c') +
    line('M24 80 Q50 92 76 80', cream, 4) + circ(76, 96, 7, gold) + line('M76 102 Q84 130 74 150', cream, 3),
  satchel: // 2x2
    path('M30 60 Q30 10 100 10 Q170 10 170 60', 'none', `stroke="${O}" stroke-width="16"`) + path('M30 60 Q30 10 100 10 Q170 10 170 60', 'none', `stroke="${leatherD}" stroke-width="8"`) +
    rect(14, 52, 172, 136, leather, 18) + path('M14 70 Q14 52 32 52 H168 Q186 52 186 70 V124 Q100 140 14 124Z', leatherD) +
    rect(86, 110, 28, 34, gold, 5) + rect(94, 118, 12, 18, leatherD, 2),
};

// ---- assembly ----
type Cell = [number, number];

/**
 * A complete standalone <svg> for an item or bag (unrotated), clipped to its cells.
 * `cells` and `w`/`h` come from shapeCells()/size() in game/grid.ts; px sets the pixel size of one cell.
 * Returns null when there is no art for this id (callers fall back to the emoji icon).
 */
export function artSvg(id: string, cells: Cell[], w: number, h: number, px?: number, opts: { uid?: string; background?: string } = {}): string | null {
  const body = ITEM_ART[id] ?? BAG_ART[id];
  if (!body) return null;
  const cid = `clip-${opts.uid ?? id}`;
  const rects = cells.map(([x, y]) => `<rect x="${x * 100}" y="${y * 100}" width="100" height="100"/>`).join('');
  const size = px ? ` width="${w * px}" height="${h * px}"` : '';
  const bg = opts.background ? `<g fill="${opts.background}">${rects}</g>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w * 100} ${h * 100}"${size}><defs><clipPath id="${cid}">${rects}</clipPath></defs>${bg}` +
    `<g clip-path="url(#${cid})" stroke="${O}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}

export const hasArt = (id: string) => id in ITEM_ART || id in BAG_ART;
