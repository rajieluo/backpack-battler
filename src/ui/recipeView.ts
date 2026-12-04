import Phaser from 'phaser';
import { getDef, ITEM_BY_ID, RECIPES, craftCost, priceOf } from '../data';
import { cellCount, size } from '../game/grid';
import { drawItem, inlineItems } from './itemView';
import { C, H, RARITY_COLOR, W, button, hex, text } from './theme';
import { canTarget } from '../game/target';

/** Lets the popup set the run's build target (shop only): a "Build this" button on crafted items. */
export interface TargetHook {
  current: () => string | undefined;
  set: (id: string | null) => void;
}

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

export const cellsLabel = (id: string) => {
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

/** Does `id` have any recipe to show (made from something, or builds into something)? */
export const hasRecipes = (id: string) => RECIPES.some((r) => r.result === id || r.a === id || r.b === id);

/** Full-screen recipe view for `id`: what it is made from, and everything it builds into with the partner part.
 *  Basic items also list the next tier (Roger): under each blue, the purples it builds into and their partner.
 *  Every item shown is tappable and replaces the popup with that item's view, so players can walk the tree. */
export function showRecipesFor(scene: Phaser.Scene, id: string, owned: Set<string>, depth = 60, target?: TargetHook): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0).setDepth(depth).setName('popup');
  root.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.65).setOrigin(0).setInteractive().on('pointerup', () => root.destroy()));
  let body: Phaser.GameObjects.Container | null = null;
  // Tapping an item just swaps what the popup shows (Roger: no Back button, no history).
  const show = (cur: string) => {
    body?.destroy();
    body = recipeBody(scene, cur, owned, show, target && { ...target, set: (t) => { target.set(t); root.destroy(); } });
    root.add(body);
  };
  show(id);
  return root;
}

function recipeBody(
  scene: Phaser.Scene, id: string, owned: Set<string>, go: (id: string) => void, target?: TargetHook,
): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0);
  const from = RECIPES.find((r) => r.result === id);
  const uses = recipesUsing(id).map((u) => ({ ...u, next: recipesUsing(u.result) }));
  const ROW = 118, SUB = 38, SUB_HEAD = 30, LABEL = 34, FROM = 84;
  const rowH = (n: number) => ROW + (n ? SUB_HEAD + n * SUB + 8 : 0);
  // The item itself (Roger): shape, rarity/size and its description, above the recipes.
  const me = getDef(id);
  const PX = 24, PW = W - 48;
  const INFO_BOX = 84;
  const infoX = PX + 34 + INFO_BOX;
  const meta = text(scene, infoX, 0, `${me.rarity} · ${cellsLabel(id)}`, 14, '#fde68a');
  const desc = text(scene, infoX, 0, me.desc, 15, '#e7e2f7', { wordWrap: { width: PX + PW - 24 - infoX } });
  const INFO = Math.max(INFO_BOX + 16, 22 + desc.height + 22);
  // Build target button (Roger, Dec 1): pick a blue/purple and the shop highlights its parts.
  const TARGET = target && canTarget(id) ? 64 : 0;
  const content = INFO + TARGET + (from ? LABEL + FROM : 0) + (uses.length ? LABEL + uses.reduce((s, u) => s + rowH(u.next.length), 0) : 0);
  const PH = Math.min(H - 40, 110 + content + 50);
  const PY = (H - PH) / 2;
  const g = scene.add.graphics();
  g.fillStyle(C.panel, 1).fillRoundedRect(PX, PY, PW, PH, 18);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(PX, PY, PW, PH, 18);
  // Swallow taps on the panel so only the shade closes it.
  const block = scene.add.zone(PX, PY, PW, PH).setOrigin(0).setInteractive();
  root.add([g, block]);
  const zones: Phaser.GameObjects.Zone[] = [];
  /** Tap area that opens another item's recipes (added last so it sits above the panel). */
  const tap = (x: number, y: number, w: number, h: number, target: string) => {
    if (target === id || !hasRecipes(target)) return;
    zones.push(scene.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', () => go(target)));
  };
  const title = inlineItems(scene, 0, PY + 18, [{ id }, ` ${me.name}`], 26, hex(RARITY_COLOR[me.rarity]), { fontStyle: 'bold' });
  title.setX((W - title.getData('w')) / 2);
  root.add(title);
  root.add(text(scene, W / 2, PY + 60, 'Tap any item to see its recipes. ✓ = you have it', 15, '#a59fc0').setOrigin(0.5, 0));
  const label = (y: number, s: string) => root.add(text(scene, PX + 20, y + 6, s, 18, '#fde68a', { fontStyle: 'bold' }));
  let y = PY + 92;
  {
    const ig = scene.add.graphics();
    ig.fillStyle(0x2a2440, 1).fillRoundedRect(PX + 12, y, PW - 24, INFO - 10, 12);
    root.add(ig);
    const shape = drawShapeFit(scene, id, INFO_BOX, INFO_BOX, 30);
    shape.setPosition(PX + 22 + (INFO_BOX - shape.getData('pw')) / 2, y + (INFO - 10 - shape.getData('ph')) / 2);
    meta.setY(y + 8);
    desc.setY(y + 30);
    root.add([shape, meta, desc]);
    y += INFO;
  }

  if (from) {
    label(y, 'Made from');
    root.add(text(scene, PX + PW - 24, y + 9, `🔨 ${craftCost(id)} · built 🪙 ${priceOf(id)}`, 15, '#86efac').setOrigin(1, 0));
    y += LABEL;
    const rg = scene.add.graphics();
    rg.fillStyle(0x2a2440, 1).fillRoundedRect(PX + 12, y, PW - 24, FROM - 10, 12);
    root.add(rg);
    let x = PX + 26;
    [from.a, from.b].forEach((part, i) => {
      const have = owned.has(part);
      const line = inlineItems(scene, x, y + 14, [i ? '+  ' : '', { id: part }, ` ${getDef(part).name}${have ? ' ✓' : ''}`], 17, have ? '#86efac' : hex(RARITY_COLOR[getDef(part).rarity]), { box: 46 });
      root.add(line);
      tap(x + (i ? 28 : 0), y, line.getData('w') - (i ? 28 : 0) + 8, FROM - 10, part);
      x += line.getData('w') + 18;
    });
    y += FROM;
  }

  if (uses.length) label(y, 'Builds into');
  if (uses.length) y += LABEL;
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
    root.add(text(scene, tx, y + 8, `${res.name} ›`, 20, hex(RARITY_COLOR[res.rarity]), { fontStyle: 'bold' }));
    root.add(text(scene, PX + PW - 24, y + 11, cellsLabel(u.result), 14, '#fde68a').setOrigin(1, 0));
    root.add(text(scene, PX + PW - 24, y + 34, `🔨 ${craftCost(u.result)} · built 🪙 ${priceOf(u.result)}`, 14, '#86efac').setOrigin(1, 0));
    const pl = inlineItems(scene, tx, y + 30, ['+ ', { id: part.id }, ` ${part.name}${owned.has(u.partner) ? ' ✓' : ''}`], 16, owned.has(u.partner) ? '#86efac' : '#e7e2f7');
    root.add(pl);
    root.add(text(scene, tx, y + 58, res.desc, 13, '#a59fc0', { wordWrap: { width: PX + PW - 24 - tx }, maxLines: 2 }));
    // Whole row opens the result; the partner line opens the partner.
    tap(PX + 12, y, PW - 24, ROW - 10, u.result);
    tap(tx, y + 28, pl.getData('w') + 8, 30, u.partner);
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
        const ly = sy + SUB_HEAD + j * SUB;
        const line = inlineItems(scene, sx + 12, ly + 2, ['+ ', { id: n.partner }, ` ${getDef(n.partner).name}${have ? ' ✓' : ''}`], 15, have ? '#86efac' : '#e7e2f7', { box: 30 });
        root.add(line);
        const arrowX = sx + 12 + line.getData('w');
        const rl = inlineItems(scene, arrowX, ly + 2, ['  →  ', { id: n.result }], 15, '#e7e2f7', { box: 30 });
        root.add(rl);
        const nx = arrowX + rl.getData('w') + 4;
        const nt = text(scene, nx, ly + 17, `${top.name} ›`, 16, hex(RARITY_COLOR[top.rarity]), { fontStyle: 'bold' }).setOrigin(0, 0.5);
        root.add(nt);
        tap(sx, ly, arrowX - sx, SUB, n.partner);
        tap(arrowX, ly, nx + nt.width - arrowX + 8, SUB, n.result);
      });
    }
    y += h;
  }
  root.add(text(scene, W / 2, PY + PH - 34, 'Tap outside to close', 15, '#6b6585').setOrigin(0.5, 0));
  root.add(zones);
  if (TARGET && target) {
    const on = target.current() === id;
    root.add(button(scene, W / 2, y + 28, PW - 24, 52, on ? '🎯 Your target · tap to clear' : '🎯 Build this: highlight its parts', () => target.set(on ? null : id), { size: 20, fill: on ? 0x6b4f12 : 0x0e7490 }));
  }
  return root;
}
