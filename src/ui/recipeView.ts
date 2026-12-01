import Phaser from 'phaser';
import { getDef, ITEM_BY_ID, RECIPES, craftCost, priceOf } from '../data';
import { cellCount, size } from '../game/grid';
import { drawItem, inlineItems } from './itemView';
import { C, H, RARITY_COLOR, W, hex, text } from './theme';

/** Recipes that use `id` as a part (Roger: tap a component to plan what it builds into). */
export function recipesUsing(id: string) {
  return RECIPES.filter((r) => r.a === id || r.b === id).map((r) => ({ partner: r.a === id ? r.b : r.a, result: r.result }));
}

/** Draws an item's real shape scaled to fit inside maxW x maxH (top-left at 0,0). */
export function drawShapeFit(scene: Phaser.Scene, defId: string, maxW: number, maxH: number, maxCell = 40): Phaser.GameObjects.Container {
  const { w, h } = size(defId, 0);
  const cell = Math.max(8, Math.floor(Math.min(maxW / w, maxH / h, maxCell)));
  return drawItem(scene, defId, 0, cell);
}

const cellsLabel = (id: string) => {
  const { w, h } = size(id, 0);
  const n = cellCount(id);
  return n === w * h ? `${n} cells (${w}×${h})` : `${n} cells, odd shape`;
};

/** A card showing what a combine will make: drawn shape, name, size and effect. */
export function resultCard(scene: Phaser.Scene, resultId: string, x: number, y: number, w: number, h: number): Phaser.GameObjects.Container {
  const def = getDef(resultId);
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(0x15121f, 0.96).fillRoundedRect(0, 0, w, h, 16);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(0, 0, w, h, 16);
  c.add(g);
  const box = h - 32;
  const shape = drawShapeFit(scene, resultId, box, box, 48);
  shape.setPosition(16 + (box - shape.getData('pw')) / 2, 16 + (box - shape.getData('ph')) / 2);
  c.add(shape);
  const tx = 32 + box;
  const color = def.kind === 'bag' ? '#f3efe0' : hex(RARITY_COLOR[def.rarity]);
  c.add(text(scene, tx, 14, `✨ ${def.name}`, 22, color, { fontStyle: 'bold' }));
  c.add(text(scene, tx, 44, cellsLabel(resultId), 15, '#fde68a'));
  c.add(text(scene, tx, 68, def.desc, 15, '#e7e2f7', { wordWrap: { width: w - tx - 14 }, maxLines: Math.max(1, Math.floor((h - 76) / 19)) }));
  return c;
}

/** Full-screen list of everything `id` builds into, with the partner part and the result's shape.
 *  Basic items also list the next tier (Roger): under each blue, the purples it builds into and their partner. */
export function showRecipesFor(scene: Phaser.Scene, id: string, owned: Set<string>, depth = 60): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0).setDepth(depth);
  const close = () => root.destroy();
  const uses = recipesUsing(id).map((u) => ({ ...u, next: recipesUsing(u.result) }));
  const ROW = 118, SUB = 38, SUB_HEAD = 30;
  const rowH = (n: number) => ROW + (n ? SUB_HEAD + n * SUB + 8 : 0);
  const PH = Math.min(H - 40, 110 + uses.reduce((s, u) => s + rowH(u.next.length), 0) + 50);
  const PY = (H - PH) / 2;
  const PX = 24, PW = W - 48;
  root.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.65).setOrigin(0).setInteractive().on('pointerup', close));
  const g = scene.add.graphics();
  g.fillStyle(C.panel, 1).fillRoundedRect(PX, PY, PW, PH, 18);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(PX, PY, PW, PH, 18);
  // Swallow taps on the panel so only the shade closes it.
  const block = scene.add.zone(PX, PY, PW, PH).setOrigin(0).setInteractive();
  root.add([g, block]);
  const me = getDef(id);
  const title = inlineItems(scene, 0, PY + 18, [{ id }, ` ${me.name} builds into`], 26, '#f3efe0', { fontStyle: 'bold' });
  title.setX((W - title.getData('w')) / 2);
  root.add(title);
  root.add(text(scene, W / 2, PY + 60, 'Drag one part onto the other to combine. ✓ = you have the partner', 15, '#a59fc0').setOrigin(0.5, 0));
  let y = PY + 96;
  for (const u of uses) {
    const res = getDef(u.result);
    const part = ITEM_BY_ID[u.partner];
    const h = rowH(u.next.length);
    const rg = scene.add.graphics();
    rg.fillStyle(0x2a2440, 1).fillRoundedRect(PX + 12, y, PW - 24, h - 10, 12);
    root.add(rg);
    const box = ROW - 26;
    const shape = drawShapeFit(scene, u.result, box, box, 30);
    shape.setPosition(PX + 22 + (box - shape.getData('pw')) / 2, y + 8 + (box - shape.getData('ph')) / 2);
    root.add(shape);
    const tx = PX + 34 + box;
    root.add(text(scene, tx, y + 8, res.name, 20, hex(RARITY_COLOR[res.rarity]), { fontStyle: 'bold' }));
    root.add(text(scene, PX + PW - 24, y + 11, cellsLabel(u.result), 14, '#fde68a').setOrigin(1, 0));
    root.add(text(scene, PX + PW - 24, y + 34, `🔨 ${craftCost(u.result)} · built 🪙 ${priceOf(u.result)}`, 14, '#86efac').setOrigin(1, 0));
    root.add(inlineItems(scene, tx, y + 30, ['+ ', { id: part.id }, ` ${part.name}${owned.has(u.partner) ? ' ✓' : ''}`], 16, owned.has(u.partner) ? '#86efac' : '#e7e2f7'));
    root.add(text(scene, tx, y + 58, res.desc, 13, '#a59fc0', { wordWrap: { width: PX + PW - 24 - tx }, maxLines: 2 }));
    if (u.next.length) {
      // Next tier: what this blue builds into, as "+ partner = result" lines with item pictures.
      const sy = y + ROW - 8;
      const sx = PX + 28;
      const sg = scene.add.graphics();
      sg.fillStyle(0x1d1930, 1).fillRoundedRect(sx - 6, sy, PW - 44, SUB_HEAD + u.next.length * SUB, 10);
      root.add(sg);
      root.add(inlineItems(scene, sx, sy + 4, ['Then ', { id: u.result }, ` ${res.name} builds into`], 15, '#fde68a', { fontStyle: 'bold', box: 22 }));
      u.next.forEach((n, j) => {
        const top = getDef(n.result);
        const have = owned.has(n.partner);
        const line = inlineItems(scene, sx + 12, sy + SUB_HEAD + j * SUB + 2, [
          '+ ', { id: n.partner }, ` ${getDef(n.partner).name}${have ? ' ✓' : ''}  →  `, { id: n.result },
        ], 15, have ? '#86efac' : '#e7e2f7', { box: 30 });
        root.add(line);
        root.add(text(scene, sx + 12 + line.getData('w') + 4, sy + SUB_HEAD + j * SUB + 17, top.name, 16, hex(RARITY_COLOR[top.rarity]), { fontStyle: 'bold' }).setOrigin(0, 0.5));
      });
    }
    y += h;
  }
  root.add(text(scene, W / 2, PY + PH - 34, 'Tap outside to close', 15, '#6b6585').setOrigin(0.5, 0));
  return root;
}
