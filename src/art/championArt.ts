/**
 * Placeholder champion portraits (Roger, Nov 30): one hand-authored flat SVG bust per champion, until real artists take over.
 * Each drawing is 200 x 200 units and is clipped to a circle, so it works as the picker art, the fight portrait
 * and the bouncing ball token. Bold shapes and one background colour per champion keep them readable when tiny.
 * Style matches src/art/itemArt.ts: flat 2D high fantasy, dark ink outline. Original designs, no League likenesses.
 */

const O = '#241a14'; // ink outline
const NS = 'stroke="none"';
const HI = 'rgba(255,255,255,0.35)';

const path = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const circ = (cx: number, cy: number, r: number, fill: string, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
const ell = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" ${extra}/>`;
const line = (d: string, color: string, w: number, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" ${extra}/>`;
/** A 4-point sparkle. */
const spark = (x: number, y: number, r: number, fill = '#fff6c9') => {
  const k = r * 0.26;
  return `<polygon points="${[x, y - r, x + k, y - k, x + r, y, x + k, y + k, x, y + r, x - k, y + k, x - r, y, x - k, y - k].join(' ')}" fill="${fill}" ${NS}/>`;
};
/** A 5-point star. */
const star = (x: number, y: number, r: number, fill: string, extra = '') => {
  const p: number[] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; p.push(+(x + Math.cos(a) * rr).toFixed(1), +(y + Math.sin(a) * rr).toFixed(1)); }
  return `<polygon points="${p.join(' ')}" fill="${fill}" ${extra}/>`;
};
/** Mirror markup left-to-right around x = 100. */
const flip = (body: string) => `<g transform="translate(200 0) scale(-1 1)">${body}</g>`;
const both = (body: string) => body + flip(body);

interface Portrait { bg: [string, string]; art: string }

export const CHAMPION_ART: Record<string, Portrait> = {
  // Brakka, the Ironhide (Tank): an iron-skinned brute in a horned, riveted helm. Tusks, ember eyes, big pauldrons.
  brakka: {
    bg: ['#b8473a', '#4a1a16'],
    art:
      // pauldrons and chest
      path('M-4 204 Q4 142 66 138 L134 138 Q196 142 204 204Z', '#8796a8') +
      both(path('M-6 204 Q-4 140 56 136 Q64 170 44 204Z', '#cfd8e3') + circ(26, 172, 6, '#f2b631', 'stroke-width="3"')) +
      // horns
      both(path('M56 70 Q14 66 8 22 Q34 46 70 46Z', '#f1e4c3') + line('M22 44 Q30 54 44 58', '#b9a77c', 3)) +
      // face
      path('M50 96 Q46 150 76 170 Q100 182 124 170 Q154 150 150 96 Q148 60 100 58 Q52 60 50 96Z', '#8fa79b') +
      path('M62 132 Q70 160 100 166 Q130 160 138 132 Q120 150 100 150 Q80 150 62 132Z', '#6f8a7f', NS) +
      // mouth and tusks
      line('M74 148 Q100 138 126 148', O, 5) +
      both(path('M76 152 L72 120 L90 146Z', '#fff4d6')) +
      // eyes under the helm
      both(ell(78, 108, 10, 6, '#ffb23e', 'stroke-width="4"') + circ(79, 108, 2.5, O, NS) + line('M62 96 L92 104', O, 7)) +
      // helm with nose guard
      path('M42 98 Q38 32 100 28 Q162 32 158 98 L128 90 L110 90 L100 124 L90 90 L72 90Z', '#cfd8e3') +
      path('M54 84 Q54 46 92 38 Q70 54 68 86Z', HI, NS) +
      path('M92 30 L108 30 L106 90 L100 120 L94 90Z', '#8796a8', 'stroke-width="3"') +
      both(circ(56, 80, 4, '#f2b631', 'stroke-width="2.5"') + circ(74, 76, 4, '#f2b631', 'stroke-width="2.5"')),
  },

  // Lyra Vex, the Starcaller (Mage): starlight hair, a tall bent wizard hat with a gold star, glowing eyes.
  lyra: {
    bg: ['#5a48c8', '#1b1245'],
    art:
      spark(34, 56, 11) + spark(170, 96, 9) + spark(158, 150, 6) + spark(30, 128, 6) + circ(52, 26, 2.5, '#fff6c9', NS) + circ(176, 54, 2.5, '#fff6c9', NS) +
      // hair behind
      path('M58 84 Q28 140 44 204 L156 204 Q172 140 142 84Z', '#efeaff') +
      line('M64 120 Q54 160 62 198 M136 120 Q146 160 138 198', '#b9aee8', 3) +
      // robe
      path('M34 204 Q44 164 100 160 Q156 164 166 204Z', '#7a3fd0') +
      path('M78 162 L100 190 L122 162 Q100 156 78 162Z', '#f2b631', 'stroke-width="4"') +
      // face
      ell(100, 122, 36, 40, '#f6d3b4') +
      both(ell(84, 126, 7, 9, '#7ee8ff', 'stroke-width="4"') + circ(85, 124, 2.5, '#ffffff', NS)) +
      line('M90 146 Q100 153 110 146', O, 4) +
      both(circ(72, 140, 5, 'rgba(240,120,140,0.5)', NS)) +
      // fringe
      path('M64 108 Q72 86 100 84 Q128 86 136 108 Q118 96 104 104 Q88 94 64 108Z', '#efeaff') +
      // hat: cone then brim
      path('M54 80 Q70 26 150 8 Q128 40 146 80Z', '#4b2fb0') +
      path('M70 74 Q82 40 122 22 Q100 44 96 76Z', HI, NS) +
      path('M60 66 Q100 54 142 66 L146 80 L54 80Z', '#f2b631', 'stroke-width="4"') +
      ell(100, 82, 80, 16, '#5b3bd0') +
      star(100, 50, 15, '#ffd95a', 'stroke-width="3.5"'),
  },

  // Pebble, the Rising Mountain (Juggernaut): a small, cheerful boulder with a mossy peak, a sprout and amber eyes.
  pebble: {
    bg: ['#8fd6f2', '#2f6f9e'],
    art:
      ell(40, 60, 26, 9, 'rgba(255,255,255,0.75)', NS) + ell(160, 40, 22, 8, 'rgba(255,255,255,0.6)', NS) +
      // sprout
      line('M100 46 Q98 30 102 18', '#2f7d3a', 5) +
      path('M102 22 Q118 6 130 16 Q118 30 102 22Z', '#6bd05a', 'stroke-width="3.5"') +
      path('M100 30 Q84 18 76 30 Q88 40 100 30Z', '#6bd05a', 'stroke-width="3.5"') +
      // body
      path('M22 176 L36 112 L62 68 L98 42 L134 60 L162 104 L178 174 Q100 206 22 176Z', '#9c9186') +
      path('M36 112 L62 68 L98 42 L92 96 L58 124Z', '#c2b8aa', NS) +
      path('M134 60 L162 104 L178 174 L146 186 L140 112Z', '#756b62', NS) +
      path('M22 176 L36 112 L62 68 L98 42 L134 60 L162 104 L178 174 Q100 206 22 176Z', 'none') +
      // moss cap
      path('M60 70 L98 42 L136 62 L122 78 L108 64 L96 82 L82 68 L70 84Z', '#5fb84e') +
      // cracks
      line('M140 112 L150 130 L144 146 M52 140 L62 152', '#5a5048', 3.5) +
      // face
      both(circ(74, 124, 15, '#2a1d14', 'stroke-width="3"') + circ(74, 124, 9, '#ffc53d', NS) + circ(77, 120, 3.5, '#fff6c9', NS)) +
      path('M82 152 Q100 168 118 152Z', '#2a1d14', 'stroke-width="4"') +
      // fists
      both(path('M2 178 Q0 150 24 148 Q46 150 46 176 Q44 204 20 204Z', '#aba094') + line('M14 168 Q24 162 34 168', '#5a5048', 3.5)),
  },

  // Wren Woodcrest, the Far-Sight (Marksman): green ranger hood with a red feather, auburn hair, bow and quiver.
  wren: {
    bg: ['#f4d67a', '#b0762a'],
    art:
      // quiver arrows over the right shoulder
      line('M150 110 L166 40 M162 116 L184 54', '#74492a', 5) +
      path('M160 60 L154 34 L172 28 L174 54Z', '#e0393e', 'stroke-width="3.5"') + path('M178 74 L174 50 L190 46 L190 70Z', '#f1e4c3', 'stroke-width="3.5"') +
      // hood and cloak
      path('M30 204 Q30 112 58 70 Q82 34 112 38 Q156 46 160 112 Q166 160 172 204Z', '#2f7d3a') +
      path('M52 190 Q46 116 68 80 Q84 54 104 50 Q74 84 74 190Z', 'rgba(255,255,255,0.18)', NS) +
      // hood opening and face
      ell(106, 116, 38, 44, '#173d22') +
      ell(106, 122, 31, 36, '#f0c19a') +
      // hair
      path('M74 112 Q84 78 124 84 Q140 90 138 112 Q122 96 108 110 Q94 100 74 112Z', '#c8552b') +
      path('M134 112 Q150 148 132 178 L122 168 Q134 148 130 124Z', '#c8552b') +
      // eyes, freckles, smirk
      ell(93, 124, 5.5, 7, '#1f7a3a', 'stroke-width="3.5"') + ell(119, 124, 5.5, 7, '#1f7a3a', 'stroke-width="3.5"') +
      circ(94, 122, 2, '#ffffff', NS) + circ(120, 122, 2, '#ffffff', NS) +
      line('M84 112 L100 114 M112 114 L128 110', O, 4) +
      circ(88, 138, 1.6, '#b9764e', NS) + circ(96, 141, 1.6, '#b9764e', NS) + circ(118, 141, 1.6, '#b9764e', NS) + circ(126, 138, 1.6, '#b9764e', NS) +
      line('M96 146 Q108 154 118 144', O, 4) +
      // clasp
      path('M92 176 L106 166 L120 176 L106 190Z', '#f2b631', 'stroke-width="4"') +
      // feather on the hood
      path('M112 40 Q138 6 172 14 Q160 40 126 56Z', '#e0393e') + line('M120 48 Q144 28 166 18', '#8f1c22', 3) +
      // bow
      line('M50 20 Q-2 100 42 184', O, 15) + line('M50 20 Q-2 100 42 184', '#b57a44', 8) +
      line('M50 20 L42 184', '#f1e4c3', 2.5),
  },

  // Kesh, the Veilblade (Assassin): pointed shadow hood, violet veil over the face, cyan eyes and a glowing dagger.
  kesh: {
    bg: ['#b05ad8', '#35165e'],
    art:
      // crescent moon
      path('M150 20 A44 44 0 1 0 186 84 A34 34 0 1 1 150 20Z', '#fff2b8', 'stroke-width="4"') +
      // hood and cloak
      path('M24 204 Q30 104 100 26 Q170 104 176 204Z', '#2c2a4e') +
      path('M48 196 Q52 116 98 54 Q76 120 74 196Z', 'rgba(255,255,255,0.14)', NS) +
      // face in shadow
      path('M62 122 Q62 82 100 72 Q138 82 138 122 Q138 154 100 166 Q62 154 62 122Z', '#120f1c') +
      path('M68 106 Q100 92 132 106 L132 126 Q100 118 68 126Z', '#8a5f4c', NS) +
      // eyes
      both(path('M72 110 L94 116 Q86 126 74 122Z', '#5af0e0', 'stroke-width="3.5"') + line('M68 104 L96 111', O, 5)) +
      // veil
      path('M64 124 Q100 112 136 124 Q142 164 110 178 L100 196 L90 178 Q58 164 64 124Z', '#9a55e8') +
      line('M82 132 Q84 156 94 172 M118 132 Q116 156 106 172', '#5f2fa8', 3.5) +
      path('M70 128 Q100 118 130 128 L130 136 Q100 126 70 136Z', '#f2b631', NS) +
      // dagger
      path('M40 204 L40 176 L60 176 L60 204Z', '#4a2a1c', 'stroke-width="4"') +
      path('M28 166 L72 166 L70 178 L30 178Z', '#f2b631', 'stroke-width="4"') +
      path('M36 166 Q30 116 50 84 Q68 118 64 166Z', '#7ef0e4') +
      path('M50 96 Q58 122 56 162 L50 162Z', 'rgba(255,255,255,0.6)', NS) +
      spark(50, 74, 10, '#eafffb'),
  },

  // Varrie, the Hundred Blades (Weaponmaster): a battle-scarred swordswoman with a long dark-blue braid over her shoulder, a steel circlet,
  // a scar over one eye, two crossed swords behind her and small blades stuck in her bandolier.
  varro: {
    bg: ['#5b7fa6', '#18243a'],
    art:
      // crossed swords behind her
      both(line('M30 196 L150 26', '#c9d2dc', 11) + line('M30 196 L150 26', 'rgba(255,255,255,0.55)', 3) +
        line('M54 150 L80 168', '#8b6b3d', 9) + line('M38 176 L24 196', '#3a2a1a', 9)) +
      // hair falling behind the head
      path('M58 96 Q50 150 70 168 L130 168 Q150 150 142 96 Q140 52 100 48 Q60 52 58 96Z', '#14244a') +
      // shoulders: leather coat, steel pauldron on one side
      path('M-4 204 Q6 150 66 144 L134 144 Q194 150 204 204Z', '#6b3f2a') +
      path('M120 144 Q178 144 196 188 Q160 172 124 170Z', '#9aa8b8') + line('M134 154 Q166 156 184 178', HI, 4) +
      // bandolier with little blades
      path('M44 160 L150 204 L134 204 L40 172Z', '#3a2a1a', 'stroke-width="3"') +
      [70, 92, 114].map((x, i) => path(`M${x} ${174 + i * 9} l6 -22 l6 22Z`, '#d8dee6', 'stroke-width="3"')).join('') +
      // neck and face: narrower jaw, pointed chin
      rect(88, 122, 24, 26, '#d99a74') +
      path('M66 92 Q66 132 100 146 Q134 132 134 92 Q132 58 100 56 Q68 58 66 92Z', '#e8b08c') +
      // cheeks
      both(ell(80, 118, 7, 4, 'rgba(214,96,96,0.35)', NS)) +
      // firm mouth
      path('M90 128 Q100 133 110 128 Q100 131 90 128Z', '#b44a4a', 'stroke-width="2.5"') +
      // nose
      path('M100 98 L96 114 L103 114', 'none', `stroke="${O}" stroke-width="3"`) +
      // eyes: focused, with lashes and sharp brows
      both(path('M74 100 Q82 93 91 99 Q82 104 74 100Z', '#fff', 'stroke-width="3"') + circ(83, 99, 3.2, '#3b6ea5', NS) + circ(83, 99, 1.4, O, NS) +
        line('M73 99 L68 95', O, 3) + line('M72 89 Q82 84 92 90', O, 4.5)) +
      // scar over the left eye
      line('M76 82 L88 112', '#b5523b', 3) +
      // fringe and a steel circlet with a red gem
      path('M64 92 Q60 52 100 48 Q140 52 136 92 Q126 72 108 70 Q96 82 74 80 Q68 86 64 92Z', '#1e3a6e') +
      path('M64 74 Q100 62 136 74 L136 81 Q100 69 64 81Z', '#b9c3cf', 'stroke-width="3"') +
      path('M100 60 L107 69 L100 78 L93 69Z', '#c0392b', 'stroke-width="3"') +
      // long braid over her right shoulder, tied with red
      [0, 1, 2, 3, 4].map((k) => ell(56 - k * 3, 118 + k * 16, 11 - k, 10, '#1e3a6e')).join('') +
      rect(37, 196, 12, 7, '#c0392b', 'stroke-width="3"') +
      path('M70 64 Q86 54 102 56', 'rgba(160,200,255,0.35)', NS),
  },

  // Fizzwick, the Sapper Gnome (Trapper): a tiny gnome with huge pointed ears, brass goggles pushed up on a leather cap,
  // a wild orange beard, and a lit round bomb held up beside him.
  fizzwick: {
    bg: ['#e0812f', '#5a2410'],
    art:
      // body and apron
      path('M34 204 Q40 150 100 144 Q160 150 166 204Z', '#5d7a3a') +
      path('M70 204 L74 160 L126 160 L130 204Z', '#a0703f') + rect(90, 170, 20, 14, '#f2b631', 'stroke-width="3"') +
      // ears
      both(path('M58 104 Q8 84 2 54 Q34 70 64 86Z', '#f0b48a') + path('M54 96 Q26 82 18 68 Q38 78 60 88Z', '#d98a68', NS)) +
      // face
      path('M56 104 Q54 150 100 156 Q146 150 144 104 Q140 64 100 62 Q60 64 56 104Z', '#f0b48a') +
      // beard
      path('M54 112 Q50 170 100 184 Q150 170 146 112 Q138 140 120 138 Q100 150 80 138 Q62 140 54 112Z', '#e8682a') +
      path('M80 146 Q100 154 120 146 Q112 136 100 138 Q88 136 80 146Z', '#c24d18', NS) +
      // nose and grin
      ell(100, 120, 14, 11, '#e89a74') + path('M84 136 Q100 148 116 136', 'none', `stroke="${O}" stroke-width="4"`) +
      // eyes
      both(circ(80, 104, 7, '#fff', 'stroke-width="3"') + circ(81, 105, 3.5, O, NS) + line('M68 92 L90 96', O, 5)) +
      // cap
      path('M52 92 Q48 40 100 34 Q152 40 148 92 Q100 76 52 92Z', '#7a4a26') +
      path('M62 74 Q70 46 96 42 Q76 56 72 78Z', HI, NS) +
      // goggles on the cap
      rect(56, 62, 88, 10, '#3a2a1a', 'stroke-width="3"') +
      both(circ(78, 62, 16, '#c9a24a') + circ(78, 62, 10, '#7fe0f0', 'stroke-width="3"') + circ(74, 58, 3.5, '#fff', NS)) +
      // bomb with a lit fuse
      circ(166, 156, 26, '#2a2a36') + circ(158, 147, 7, 'rgba(255,255,255,0.3)', NS) + path('M160 126 L172 126 L172 134 L160 134Z', '#8796a8', 'stroke-width="3"') +
      line('M166 126 Q170 108 186 104', '#c9b48a', 4) +
      spark(188, 102, 13, '#ffd84d') + spark(194, 94, 6, '#ff7a1a'),
  },
  // ---- Gauntlet bosses (Roger, Dec 3) ----

  // Morwen, the Lich: a hooded skull with cold blue eye-fires, a jagged bone crown and a frosted collar.
  morwen: {
    bg: ['#3fa0b8', '#0c1d2e'],
    art:
      // robe and frost collar
      path('M10 204 Q20 140 100 132 Q180 140 190 204Z', '#2f2a4a') +
      both(path('M36 160 L58 132 L66 168 L84 136 L90 172Z', '#bfe8f2')) +
      // hood
      path('M30 150 Q20 40 100 22 Q180 40 170 150 Q150 120 140 90 Q100 70 60 90 Q50 120 30 150Z', '#3c3560') +
      path('M48 120 Q44 56 96 34 Q62 66 60 110Z', 'rgba(255,255,255,0.18)', NS) +
      // skull
      path('M62 104 Q60 64 100 60 Q140 64 138 104 Q138 128 124 138 L122 156 L78 156 L76 138 Q62 128 62 104Z', '#e9e4d4') +
      // eye sockets with blue fire
      both(path('M70 98 Q84 88 94 102 Q86 116 72 110Z', '#1a1428') + circ(84, 102, 6, '#7ff0ff', NS) + circ(84, 100, 2.5, '#ffffff', NS)) +
      path('M94 118 L100 110 L106 118 L100 124Z', '#1a1428') +
      // teeth
      [80, 90, 100, 110, 120].map((x) => rect(x - 4, 140, 8, 12, '#f8f4e6', 'stroke-width="2.5"')).join('') +
      // bone crown
      path('M66 66 L72 40 L82 60 L92 30 L100 56 L108 30 L118 60 L128 40 L134 66 Q100 54 66 66Z', '#d8cfb2') +
      circ(100, 50, 6, '#7ff0ff', 'stroke-width="3"') +
      spark(150, 52, 10, '#bff6ff') + spark(44, 70, 7, '#bff6ff'),
  },

  // The Clockwork Colossus: a riveted brass head with a furnace mouth, one big lens eye and gears on its shoulders.
  colossus: {
    bg: ['#c98a2e', '#3a210c'],
    art:
      // shoulders with gears
      path('M-4 204 Q0 140 60 132 L140 132 Q200 140 204 204Z', '#7a5a2a') +
      both(circ(30, 150, 26, '#b08a3a') + circ(30, 150, 9, '#5a4020') +
        [0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = (k * Math.PI) / 4; return rect(30 + Math.cos(a) * 28 - 5, 150 + Math.sin(a) * 28 - 5, 10, 10, '#b08a3a', 'stroke-width="3"'); }).join('')) +
      // head block
      path('M48 54 L152 54 L160 140 L40 140Z', '#c9a24a') +
      path('M56 62 L100 62 L96 76 L58 76Z', HI, NS) +
      // rivets
      [56, 76, 124, 144].map((x) => circ(x, 64, 4, '#7a5a2a', 'stroke-width="2.5"')).join('') +
      [52, 148].map((x) => circ(x, 122, 4, '#7a5a2a', 'stroke-width="2.5"')).join('') +
      // lens eye and a small eye
      circ(78, 92, 20, '#2a2a36') + circ(78, 92, 13, '#ff7a1a', 'stroke-width="3"') + circ(74, 88, 4, '#ffe6a0', NS) +
      circ(128, 92, 11, '#2a2a36') + circ(128, 92, 6, '#ff7a1a', NS) +
      // furnace mouth grille
      rect(66, 112, 68, 22, '#2a1a10') +
      [76, 88, 100, 112, 124].map((x) => line(`M${x} 114 L${x} 132`, '#ff9a3a', 4)).join('') +
      // smokestacks
      both(rect(56, 22, 16, 34, '#5a4a3a') + circ(64, 16, 9, 'rgba(200,200,210,0.5)', NS) + circ(70, 6, 7, 'rgba(200,200,210,0.35)', NS)),
  },

  // Vyraxis, the Ember Dragon: a crimson dragon head with swept-back horns, a gold eye and smoke curling from the nostrils.
  vyraxis: {
    bg: ['#e8552a', '#3a0c08'],
    art:
      // neck
      path('M60 204 Q70 150 100 140 Q140 150 150 204Z', '#9a1f1a') +
      [0, 1, 2].map((k) => path(`M${82 + k * 4} ${178 - k * 16} Q100 ${170 - k * 16} ${118 - k * 4} ${178 - k * 16}`, 'none', `stroke="#f2b631" stroke-width="4"`)).join('') +
      // horns
      both(path('M70 70 Q30 50 14 10 Q50 34 80 56Z', '#3a2a24') + path('M66 86 Q28 86 8 62 Q44 70 70 76Z', '#3a2a24')) +
      // head and snout
      path('M56 96 Q56 52 100 48 Q144 52 144 96 Q150 130 128 150 Q100 166 72 150 Q50 130 56 96Z', '#c0281f') +
      path('M70 126 Q100 118 130 126 Q132 150 100 160 Q68 150 70 126Z', '#d8462f') +
      // spines on the brow
      path('M92 48 L100 26 L108 48Z', '#f2b631') +
      // eyes
      both(path('M66 92 Q80 80 92 94 Q80 102 66 92Z', '#ffd84d') + line('M80 86 L80 98', O, 4) + line('M60 80 L92 88', O, 6)) +
      // nostrils and smoke
      both(ell(88, 138, 5, 3.5, '#4a0c08', NS)) +
      circ(70, 172, 9, 'rgba(80,60,60,0.45)', NS) + circ(132, 170, 9, 'rgba(80,60,60,0.45)', NS) +
      // teeth
      both(path('M78 152 L82 162 L86 153Z', '#fff4d6', 'stroke-width="2.5"')) +
      spark(168, 128, 11, '#ffd84d') + spark(30, 132, 8, '#ff9a3a'),
  },

  // The Hollow King: an empty, shadow-filled helm under a tall dark crown, two pale points of light for eyes.
  hollowking: {
    bg: ['#6a4ea0', '#120a22'],
    art:
      // cloak and pauldrons
      path('M-4 204 Q4 140 64 134 L136 134 Q196 140 204 204Z', '#2a2238') +
      both(path('M-6 204 Q-2 140 58 132 Q66 166 46 204Z', '#4a4060') + circ(30, 168, 6, '#c9a24a', 'stroke-width="3"')) +
      // helm
      path('M52 150 Q44 70 100 58 Q156 70 148 150 Q126 140 100 140 Q74 140 52 150Z', '#5a5470') +
      path('M62 120 Q60 78 94 66 Q72 86 72 118Z', HI, NS) +
      // face slit full of shadow
      path('M70 92 L130 92 L124 132 Q100 142 76 132Z', '#08060e') +
      both(circ(86, 108, 5, '#e8e4ff', NS) + circ(86, 108, 10, 'rgba(232,228,255,0.25)', NS)) +
      // crown
      path('M56 68 L62 18 L78 48 L90 8 L100 40 L110 8 L122 48 L138 18 L144 68 Q100 54 56 68Z', '#2a2238') +
      path('M58 66 Q100 54 142 66 L142 74 Q100 62 58 74Z', '#c9a24a') +
      both(circ(90, 8, 4, '#c084fc', NS) + circ(62, 18, 4, '#c084fc', NS)) +
      circ(100, 64, 6, '#c084fc', 'stroke-width="3"'),
  },
};

/** A full SVG document for one champion portrait, `px` pixels square and clipped to a circle. Null if there is no art. */
export function championSvg(id: string, px = 256): string | null {
  const p = CHAMPION_ART[id];
  if (!p) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="${px}" height="${px}">` +
    `<defs><radialGradient id="bg-${id}" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></radialGradient>` +
    `<clipPath id="c-${id}"><circle cx="100" cy="100" r="100"/></clipPath></defs>` +
    `<g clip-path="url(#c-${id})"><rect width="200" height="200" fill="url(#bg-${id})"/>` +
    `<g stroke="${O}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${p.art}</g></g></svg>`;
}
