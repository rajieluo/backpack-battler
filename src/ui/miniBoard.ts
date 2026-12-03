import Phaser from 'phaser';
import { size, type Board } from '../game/grid';
import { drawItem } from './itemView';

/** A board drawn as large as fits in the box (cells up to 56 px), centred and cropped to its bags. */
export function miniBoard(scene: Phaser.Scene, board: Board, x: number, y: number, w: number, h: number) {
  const c = scene.add.container(0, 0);
  const all = [...board.bags, ...board.items];
  const pts = all.flatMap((p) => {
    const s = size(p.defId, p.rot);
    return [[p.x, p.y], [p.x + s.w, p.y + s.h]];
  });
  const x0 = Math.min(...pts.map((q) => q[0])), y0 = Math.min(...pts.map((q) => q[1]));
  const x1 = Math.max(...pts.map((q) => q[0])), y1 = Math.max(...pts.map((q) => q[1]));
  const cell = Math.min(56, w / (x1 - x0), h / (y1 - y0));
  const ox = x + (w - (x1 - x0) * cell) / 2 - x0 * cell, oy = y + (h - (y1 - y0) * cell) / 2 - y0 * cell;
  for (const p of all) c.add(drawItem(scene, p.defId, p.rot, cell).setPosition(ox + p.x * cell, oy + p.y * cell));
  return c.setData({ ox, oy, cell });
}
