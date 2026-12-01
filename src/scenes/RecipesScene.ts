import Phaser from 'phaser';
import { ITEM_BY_ID, RECIPES, craftCost, priceOf } from '../data';
import { session } from '../game/session';
import { C, H, RARITY_COLOR, RARITY_FILL, W, button, hex, text } from '../ui/theme';
import { inlineItems, itemIcon } from '../ui/itemView';

const TOP = 96;
const ROW = 96;

/** Every recipe in one list. Items you already own (backpack or storage) are marked. */
export class RecipesScene extends Phaser.Scene {
  constructor() {
    super('recipes');
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    const run = session.run;
    const owned = new Set([...(run?.board.items ?? []), ...(run?.bench ?? [])].map((i) => i.defId));

    text(this, W / 2, 34, '📖 Recipes', 32, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 72, 'Combine parts to make an item. 🔨 = parts cost, cheaper than buying it built. ✓ = you have it', 15, '#a59fc0').setOrigin(0.5);

    // Scrollable list: rows live in a masked container between the header and the back button.
    const viewTop = TOP;
    const viewBottom = H - 104;
    const list = this.add.container(0, 0);
    const clip = this.make.graphics({}, false);
    clip.fillStyle(0xffffff).fillRect(0, viewTop, W, viewBottom - viewTop);
    list.setMask(clip.createGeometryMask());

    RECIPES.forEach((r, i) => {
      const res = ITEM_BY_ID[r.result];
      const a = ITEM_BY_ID[r.a];
      const b = ITEM_BY_ID[r.b];
      const y = TOP + i * ROW;
      const g = this.add.graphics();
      list.add(g);
      g.fillStyle(C.panel, 1).fillRoundedRect(16, y, W - 32, ROW - 8, 14);
      g.fillStyle(RARITY_FILL[res.rarity], 1).fillRoundedRect(26, y + 10, 68, 68, 12);
      g.lineStyle(2, RARITY_COLOR[res.rarity], 1).strokeRoundedRect(26, y + 10, 68, 68, 12);
      list.add(itemIcon(this, 60, y + 44, res.id, 58, 38));

      const part = (id: string) => ` ${ITEM_BY_ID[id].name}${owned.has(id) ? ' ✓' : ''}`;
      const both = owned.has(r.a) && owned.has(r.b);
      list.add(text(this, W - 34, y + 10, `🔨 ${craftCost(res.id)}  ·  built 🪙 ${priceOf(res.id)}`, 15, '#86efac').setOrigin(1, 0));
      list.add(text(this, 110, y + 8, `${res.name}`, 20, hex(RARITY_COLOR[res.rarity]), { fontStyle: 'bold' }));
      list.add(inlineItems(this, 110, y + 30, [{ id: a.id }, part(a.id), '  +  ', { id: b.id }, part(b.id)], 16, both ? '#86efac' : '#e7e2f7'));
      list.add(text(this, 110, y + 57, res.desc, 13, '#a59fc0', { wordWrap: { width: W - 150 }, maxLines: 2 }));
    });

    const contentH = RECIPES.length * ROW;
    const minY = Math.min(0, viewBottom - viewTop - contentH);
    const scrollTo = (y: number) => list.setY(Phaser.Math.Clamp(y, minY, 0));

    // Scroll bar (only when the list is longer than the view).
    const bar = this.add.graphics();
    const drawBar = () => {
      bar.clear();
      if (minY === 0) return;
      const viewH = viewBottom - viewTop;
      const h = Math.max(40, (viewH * viewH) / contentH);
      const t = list.y / minY;
      bar.fillStyle(0xffffff, 0.25).fillRoundedRect(W - 10, viewTop + t * (viewH - h), 5, h, 3);
    };
    drawBar();

    // Touch / mouse drag and mouse wheel.
    let dragFrom: number | null = null;
    let listFrom = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.y >= viewTop && p.y <= viewBottom) {
        dragFrom = p.y;
        listFrom = list.y;
      }
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (dragFrom === null || !p.isDown) return;
      scrollTo(listFrom + (p.y - dragFrom));
      drawBar();
    });
    this.input.on('pointerup', () => (dragFrom = null));
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      scrollTo(list.y - dy);
      drawBar();
    });

    button(this, W / 2, H - 56, W - 48, 76, '← Back to shop', () => this.scene.start(run ? 'shop' : 'menu'), { size: 28 });
  }
}
