import Phaser from 'phaser';
import { BAGS, CHAMPIONS, ITEMS, RECIPES, craftCost, getDef, priceOf, type Rarity } from '../data';
import { cellCount, size } from '../game/grid';
import { sfx } from '../audio/sfx';
import { drawShapeFit, recipesUsing, showRecipesFor } from '../ui/recipeView';
import { inlineItems } from '../ui/itemView';
import { C, H, RARITY_COLOR, W, button, hex, text } from '../ui/theme';

const RARITIES: Rarity[] = ['Common', 'Rare', 'Epic', 'Legendary'];
type Filter = 'All' | Rarity | 'Bags';
const FILTERS: Filter[] = ['All', ...RARITIES, 'Bags'];
const FILTER_KEY = 'backpack-battler:index-filter';

const HEAD = 196;      // list starts below the title and filter tabs
const BOX = 112;       // widest shape drawing area
const GAP = 10;

/** Every item and bag in the game, read from the live item data so it never goes stale. Opened from the main menu. */
export class IndexScene extends Phaser.Scene {
  private filter: Filter = 'All';
  private list?: Phaser.GameObjects.Container;
  private tabs: { f: Filter; g: Phaser.GameObjects.Graphics; t: Phaser.GameObjects.Text; x: number; w: number }[] = [];
  private bar!: Phaser.GameObjects.Graphics;
  private minY = 0;
  private contentH = 0;
  private rows: { id: string; y: number; h: number }[] = [];

  constructor() {
    super('index');
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    try {
      const f = localStorage.getItem(FILTER_KEY) as Filter | null;
      if (f && FILTERS.includes(f)) this.filter = f;
    } catch { /* storage blocked */ }

    text(this, W / 2, 40, '📚 Item Index', 34, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 80, `${ITEMS.length} items · ${BAGS.filter((b) => b.price > 0).length} bags · ${RECIPES.length} recipes · tap a part to see what it builds into`, 15, '#a59fc0').setOrigin(0.5);

    // Filter tabs.
    const gap = 8, tw = (W - 32 - gap * (FILTERS.length - 1)) / FILTERS.length, ty = 112, th = 52;
    this.tabs = FILTERS.map((f, i) => {
      const x = 16 + i * (tw + gap);
      const g = this.add.graphics();
      const t = text(this, x + tw / 2, ty + th / 2, f === 'Legendary' ? 'Legend.' : f, 17, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
      this.add.zone(x, ty, tw, th).setOrigin(0).setInteractive({ useHandCursor: true })
        .on('pointerup', () => { if (this.filter !== f) { sfx.play('click'); this.setFilter(f); } });
      return { f, g, t, x, w: tw };
    });

    const viewTop = HEAD, viewBottom = H - 104;
    const clip = this.make.graphics({}, false);
    clip.fillStyle(0xffffff).fillRect(0, viewTop, W, viewBottom - viewTop);
    const mask = clip.createGeometryMask();
    this.bar = this.add.graphics().setDepth(5);

    this.setFilter(this.filter, mask);

    // Drag / wheel scrolling; a tap (little movement) on a part opens what it builds into.
    let dragFrom: number | null = null, listFrom = 0, moved = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.y >= viewTop && p.y <= viewBottom && this.list && !this.children.getByName('popup')) { dragFrom = p.y; listFrom = this.list.y; moved = 0; }
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (dragFrom === null || !p.isDown || !this.list) return;
      moved = Math.max(moved, Math.abs(p.y - dragFrom));
      this.scrollTo(listFrom + (p.y - dragFrom));
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const was = dragFrom;
      dragFrom = null;
      if (was === null || moved > 12 || !this.list) return;
      const y = p.y - this.list.y;
      const row = this.rows.find((r) => y >= r.y && y < r.y + r.h);
      if (row && recipesUsing(row.id).length) {
        sfx.play('click');
        showRecipesFor(this, row.id, new Set()).setName('popup');
      }
    });
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.list && this.scrollTo(this.list.y - dy));

    button(this, W / 2, H - 56, W - 48, 76, '← Back to menu', () => this.scene.start('menu'), { size: 28 });
  }

  private ids(f: Filter): string[] {
    if (f === 'Bags') return BAGS.filter((b) => b.price > 0).map((b) => b.id);
    const pool = f === 'All' ? ITEMS : ITEMS.filter((i) => i.rarity === f);
    return [...pool].sort((a, b) => RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity)).map((i) => i.id);
  }

  private setFilter(f: Filter, mask?: Phaser.Display.Masks.GeometryMask) {
    this.filter = f;
    try { localStorage.setItem(FILTER_KEY, f); } catch { /* ignore */ }
    for (const tab of this.tabs) {
      const on = tab.f === f;
      const color = tab.f === 'All' || tab.f === 'Bags' ? C.accent : RARITY_COLOR[tab.f];
      tab.g.clear();
      tab.g.fillStyle(on ? 0x3b3260 : C.panel, 1).fillRoundedRect(tab.x, 112, tab.w, 52, 12);
      tab.g.lineStyle(on ? 3 : 2, on ? color : C.panelLine, 1).strokeRoundedRect(tab.x, 112, tab.w, 52, 12);
      tab.t.setColor(on ? hex(color) : '#e7e2f7');
    }
    const keep = mask ?? (this.list?.mask as Phaser.Display.Masks.GeometryMask);
    this.list?.destroy();
    const list = this.add.container(0, 0);
    list.setMask(keep);
    this.list = list;
    const ids = this.ids(f);
    this.rows = [];
    let y = HEAD;
    for (const id of ids) {
      const h = this.drawRow(list, id, y);
      this.rows.push({ id, y, h });
      y += h + GAP;
    }
    this.contentH = y - HEAD;
    this.minY = Math.min(0, H - 104 - HEAD - this.contentH);
    this.scrollTo(0);
  }

  /** Draws one item row at y and returns its height (rows grow to fit their text). */
  private drawRow(list: Phaser.GameObjects.Container, id: string, y: number): number {
    const def = getDef(id);
    const bag = def.kind === 'bag';
    const color = bag ? '#f3efe0' : hex(RARITY_COLOR[def.rarity]);
    const g = this.add.graphics();
    list.add(g);

    const tx = 40 + BOX, right = W - 34;
    list.add(text(this, tx, y + 10, def.name, 21, color, { fontStyle: 'bold' }));
    const craft = bag ? null : craftCost(id);
    list.add(text(this, right, y + 12, craft !== null ? `🔨 ${craft} · built 🪙 ${priceOf(id)}` : `🪙 ${priceOf(id)}`, 16, craft !== null ? '#86efac' : '#fde68a').setOrigin(1, 0));

    const { w, h } = size(id, 0);
    const n = cellCount(id);
    const cells = n === w * h ? `${w}×${h}` : `${n} cells, odd shape`;
    const meta = bag
      ? `Bag · adds ${n} cells (${w}×${h})`
      : [def.rarity, def.tags.join(' '), cells, def.champion ? `🔒 ${CHAMPIONS[def.champion]?.name.split(' ')[0] ?? def.champion} only` : ''].filter(Boolean).join(' · ');
    list.add(text(this, tx, y + 38, meta, 14, '#a59fc0'));
    const desc = text(this, tx, y + 60, def.desc, 14, '#e7e2f7', { wordWrap: { width: right - tx }, maxLines: 3 });
    list.add(desc);
    let bottom = desc.y + desc.height + 12;

    // Recipe line: what it's made from, or what it builds into (tap the row for the details).
    if (!bag) {
      const from = RECIPES.find((r) => r.result === id);
      const into = recipesUsing(id);
      let line: Phaser.GameObjects.Container | null = null;
      if (from) {
        line = inlineItems(this, tx, bottom - 4, ['From ', { id: from.a }, ` ${getDef(from.a).name}  +  `, { id: from.b }, ` ${getDef(from.b).name}`], 14, '#fde68a');
      } else if (into.length) {
        const segs: (string | { id: string })[] = ['Builds into '];
        for (const u of into) segs.push({ id: u.result });
        segs.push('  ›');
        line = inlineItems(this, tx, bottom - 4, segs, 14, '#fde68a', { box: 24 });
      }
      if (line) {
        list.add(line);
        bottom = line.y + line.getData('h') + 10;
      }
    }

    // Shape drawn to scale: bigger items get smaller cells so every row stays readable.
    const rowH = Math.max(bottom - y, 96);
    const box = Math.min(BOX, rowH - 16);
    const shape = drawShapeFit(this, id, BOX, box, 44);
    shape.setPosition(28 + (BOX - shape.getData('pw')) / 2, y + (rowH - shape.getData('ph')) / 2);
    list.add(shape);

    g.fillStyle(C.panel, 1).fillRoundedRect(16, y, W - 32, rowH, 14);
    if (!bag) g.fillStyle(RARITY_COLOR[def.rarity], 1).fillRoundedRect(16, y, 6, rowH, { tl: 14, bl: 14, tr: 0, br: 0 });
    return rowH;
  }

  private scrollTo(y: number) {
    if (!this.list) return;
    this.list.setY(Phaser.Math.Clamp(y, this.minY, 0));
    this.bar.clear();
    if (this.minY === 0) return;
    const viewH = H - 104 - HEAD;
    const bh = Math.max(40, (viewH * viewH) / this.contentH);
    this.bar.fillStyle(0xffffff, 0.25).fillRoundedRect(W - 10, HEAD + (this.list.y / this.minY) * (viewH - bh), 5, bh, 3);
  }
}
