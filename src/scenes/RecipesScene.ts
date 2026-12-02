import Phaser from 'phaser';
import { ITEM_BY_ID, RECIPES, craftCost, priceOf } from '../data';
import { session } from '../game/session';
import { saveRun } from '../game/run';
import { setTarget } from '../game/target';
import { C, H, RARITY_COLOR, RARITY_FILL, W, button, hex, text } from '../ui/theme';
import { inlineItems, itemIcon } from '../ui/itemView';

const TOP = 96;
const ROW = 96;

/** Every recipe in one list. Items you already own (backpack or storage) are marked. */
export class RecipesScene extends Phaser.Scene {
  constructor() {
    super('recipes');
  }

  create(data: { scroll?: number } = {}) {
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

    // 🎯 chips: pick the item you're building toward (Roger, Dec 1); the shop then highlights its parts.
    const chips: { zone: Phaser.GameObjects.Zone; id: string }[] = [];
    RECIPES.forEach((r, i) => {
      const res = ITEM_BY_ID[r.result];
      const a = ITEM_BY_ID[r.a];
      const b = ITEM_BY_ID[r.b];
      const y = TOP + i * ROW;
      const g = this.add.graphics();
      list.add(g);
      const isTarget = run?.target === r.result;
      g.fillStyle(C.panel, 1).fillRoundedRect(16, y, W - 32, ROW - 8, 14);
      if (isTarget) g.lineStyle(3, C.target, 1).strokeRoundedRect(16, y, W - 32, ROW - 8, 14);
      g.fillStyle(RARITY_FILL[res.rarity], 1).fillRoundedRect(26, y + 10, 68, 68, 12);
      g.lineStyle(2, RARITY_COLOR[res.rarity], 1).strokeRoundedRect(26, y + 10, 68, 68, 12);
      list.add(itemIcon(this, 60, y + 44, res.id, 58, 38));

      const part = (id: string) => ` ${ITEM_BY_ID[id].name}${owned.has(id) ? ' ✓' : ''}`;
      const both = owned.has(r.a) && owned.has(r.b);
      list.add(text(this, W - 34, y + 10, `🔨 ${craftCost(res.id)}  ·  built 🪙 ${priceOf(res.id)}`, 15, '#86efac').setOrigin(1, 0));
      list.add(text(this, 110, y + 8, `${res.name}`, 20, hex(RARITY_COLOR[res.rarity]), { fontStyle: 'bold' }));
      list.add(inlineItems(this, 110, y + 30, [{ id: a.id }, part(a.id), '  +  ', { id: b.id }, part(b.id)], 16, both ? '#86efac' : '#e7e2f7'));
      list.add(text(this, 110, y + 57, res.desc, 13, '#a59fc0', { wordWrap: { width: run ? W - 250 : W - 150 }, maxLines: 2 }));
      if (run) {
        const cx = W - 34 - 96, cy = y + 44;
        g.fillStyle(isTarget ? C.target : 0x000000, isTarget ? 1 : 0.3).fillRoundedRect(cx, cy, 96, 36, 10);
        g.lineStyle(2, C.target, 1).strokeRoundedRect(cx, cy, 96, 36, 10);
        list.add(text(this, cx + 48, cy + 18, isTarget ? '🎯 Target' : '🎯 Build', 15, isTarget ? '#0b1f26' : '#a5f3fc', { fontStyle: 'bold' }).setOrigin(0.5));
        const zone = this.add.zone(cx - 6, cy - 6, 108, 48).setOrigin(0).setInteractive({ useHandCursor: true });
        list.add(zone);
        chips.push({ zone, id: r.result });
      }
    });
    for (const { zone, id } of chips)
      zone.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (!run || p.getDistance() > 10 || p.y < viewTop || p.y > viewBottom) return;
        // The tutorial keeps its own target (Angel's Bargain).
        if (run.tutorial) return;
        const on = run.target === id;
        setTarget(run, on ? null : id);
        saveRun(run);
        // Picking a target goes straight back to the shop to show its parts; clearing stays here.
        if (on) this.scene.restart({ scroll: list.y });
        else this.scene.start('shop');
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
    scrollTo(data.scroll ?? 0);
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
