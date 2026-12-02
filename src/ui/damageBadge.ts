import Phaser from 'phaser';
import type { DamageProfile } from '../sim/damageProfile';

/** League-style colours: orange for physical, blue for magic. */
export const DAMAGE_COLOR = { physical: 0xe0782f, magic: 0x4f7fe8 } as const;
export const DAMAGE_TEXT = { physical: '#f3a467', magic: '#8fb0ff', mixed: '#d7c9f0' } as const;

/** Compact label with the share, e.g. "Mostly physical (89%)" or "Mixed (47% physical)". */
export function damageShort(p: DamageProfile): string {
  const ph = Math.round(p.physical * 100);
  if (p.kind === 'physical') return `Mostly physical (${ph}%)`;
  if (p.kind === 'magic') return `Mostly magic (${100 - ph}%)`;
  return `Mixed (${ph}% physical)`;
}

/** One-line explanation for tooltips and the opponent list. */
export function damageTip(p: DamageProfile): string {
  const ph = Math.round(p.physical * 100);
  if (p.kind === 'physical') return `Mostly physical damage (${ph}%): armor helps most`;
  if (p.kind === 'magic') return `Mostly magic damage (${100 - ph}%): magic resist helps most`;
  return `Mixed damage: ${ph}% physical, ${100 - ph}% magic`;
}

/**
 * Tiny round icon for an opponent's damage type, centred at (x, y): an orange disc with a sword for physical,
 * a blue disc with a star for magic, half and half for mixed.
 */
export function damageBadge(scene: Phaser.Scene, x: number, y: number, p: DamageProfile, r = 9): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  if (p.kind === 'mixed') {
    g.fillStyle(DAMAGE_COLOR.physical, 1).slice(0, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false).fillPath();
    g.fillStyle(DAMAGE_COLOR.magic, 1).slice(0, 0, r, -Math.PI / 2, Math.PI / 2, false).fillPath();
    sword(g, -r * 0.42, 0, r * 0.62);
    star(g, r * 0.42, 0, r * 0.42);
  } else {
    g.fillStyle(DAMAGE_COLOR[p.kind], 1).fillCircle(0, 0, r);
    if (p.kind === 'physical') sword(g, 0, 0, r);
    else star(g, 0, 0, r * 0.62);
  }
  g.lineStyle(Math.max(1.5, r / 6), 0x14121c, 1).strokeCircle(0, 0, r);
  return g;
}

/** Diagonal sword pointing up-right: tapered blade, crossguard, grip and pommel. */
function sword(g: Phaser.GameObjects.Graphics, cx: number, cy: number, s: number) {
  // Work along the blade axis (u, towards the tip) and across it (v).
  const ux = Math.SQRT1_2, uy = -Math.SQRT1_2, vx = Math.SQRT1_2, vy = Math.SQRT1_2;
  const P = (u: number, v: number) => ({ x: cx + (u * ux + v * vx) * s, y: cy + (u * uy + v * vy) * s });
  const bw = 0.15;
  g.fillStyle(0xffffff, 1).fillPoints([P(0.78, 0), P(0.55, bw), P(-0.2, bw), P(-0.2, -bw), P(0.55, -bw)], true);
  g.lineStyle(Math.max(1.5, s * 0.16), 0xffffff, 1);
  const a = P(-0.22, -0.36), b = P(-0.22, 0.36);
  g.lineBetween(a.x, a.y, b.x, b.y);
  const h0 = P(-0.22, 0), h1 = P(-0.58, 0);
  g.lineBetween(h0.x, h0.y, h1.x, h1.y);
  const pm = P(-0.66, 0);
  g.fillCircle(pm.x, pm.y, Math.max(1, s * 0.1));
}

/** Four-point sparkle. */
function star(g: Phaser.GameObjects.Graphics, cx: number, cy: number, s: number) {
  const w = s * 0.3;
  g.fillStyle(0xffffff, 1).fillPoints([
    { x: cx, y: cy - s }, { x: cx + w, y: cy - w }, { x: cx + s, y: cy }, { x: cx + w, y: cy + w },
    { x: cx, y: cy + s }, { x: cx - w, y: cy + w }, { x: cx - s, y: cy }, { x: cx - w, y: cy - w },
  ] as Phaser.Types.Math.Vector2Like[], true);
}
