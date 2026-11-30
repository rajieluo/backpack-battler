import type Phaser from 'phaser';
import { BAGS, ITEMS } from '../data';
import { shapeCells, size } from '../game/grid';
import { artSvg } from '../art/itemArt';

/** Pixels per backpack cell for the rasterised item art (cells are 72 px at up to 2x resolution). */
const PX = 128;
export const artKey = (id: string) => `art:${id}`;

/**
 * Rasterises the placeholder SVG art (src/art/itemArt.ts) into Phaser textures in the background.
 * drawItem uses a texture once it exists and falls back to the emoji icon until then (or if one fails).
 */
export function loadItemArt(game: Phaser.Game) {
  for (const d of [...ITEMS, ...BAGS]) {
    const { w, h } = size(d.id, 0);
    const svg = artSvg(d.id, shapeCells(d.id, 0), w, h, PX);
    if (!svg) continue;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = w * PX;
      canvas.height = h * PX;
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (!game.textures.exists(artKey(d.id))) game.textures.addCanvas(artKey(d.id), canvas);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
}
