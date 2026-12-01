import Phaser from 'phaser';
import { streakColors } from '../game/runHistory';
import { text } from './theme';

/**
 * 🔥N win streak badge for the current run (fights won in a row). Nothing is drawn at 0.
 * Anchored by its left edge at (x, centre y), or its centre when `centered`. Returns the parts so callers can layer them.
 */
export function streakBadge(scene: Phaser.Scene, x: number, y: number, streak: number, opts: { size?: number; centered?: boolean } = {}): Phaser.GameObjects.GameObject[] {
  if (streak <= 0) return [];
  const size = opts.size ?? 22;
  const [fill, line] = streakColors(streak);
  const label = text(scene, 0, 0, `🔥${streak}`, size, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5);
  const padX = Math.round(size * 0.4), bw = label.width + padX * 2, bh = Math.round(size * 1.6);
  const left = opts.centered ? x - bw / 2 : x;
  const bg = scene.add.graphics();
  bg.fillStyle(fill, 1).fillRoundedRect(left, y - bh / 2, bw, bh, 10);
  bg.lineStyle(2, line, 1).strokeRoundedRect(left, y - bh / 2, bw, bh, 10);
  label.setPosition(left + padX, y);
  scene.children.bringToTop(label);
  return [bg, label];
}
