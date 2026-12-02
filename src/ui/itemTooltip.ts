import Phaser from 'phaser';
import { getDef } from '../data';
import { cellsOf, type Board, type Placed } from '../game/grid';
import { inlineItems } from './itemView';
import { cellsLabel, hasRecipes, showRecipesFor } from './recipeView';
import { RARITY_COLOR, W, H, hex, text } from './theme';
import { sfx } from '../audio/sfx';

const TIP_W = 440;
const MARGIN = 16;

/**
 * Item tooltips for read-only boards (fight recaps, Past runs). Roger, Dec 2.
 * Desktop: hovering an item shows its tooltip. Mobile: tap an item to show it, tap it (or the tooltip) again
 * for its full recipe popup, tap anywhere else to hide it. One tooltip at a time, shared by every board added.
 */
export class BoardTips {
  private tip: Phaser.GameObjects.Container | null = null;
  private shownId: string | null = null;
  private pinned = false;

  /** `parent` holds the boards; the tooltip is added to it last so it draws on top and dies with it. */
  constructor(private scene: Phaser.Scene, private parent: Phaser.GameObjects.Container, private depth = 60) {}

  /** Makes a drawn board hoverable/tappable. (ox, oy) is where board cell (0,0) is drawn, `cell` the cell size. */
  addBoard(board: Board, ox: number, oy: number, cell: number, area: { x: number; y: number; w: number; h: number }) {
    const at = (p: Phaser.Input.Pointer) => {
      const cx = Math.floor((p.x - ox) / cell), cy = Math.floor((p.y - oy) / cell);
      const hit = (q: Placed) => cellsOf(q).some(([x, y]) => x === cx && y === cy);
      return board.items.find(hit) ?? board.bags.find(hit) ?? null;
    };
    const z = this.scene.add.zone(area.x, area.y, area.w, area.h).setOrigin(0).setInteractive();
    z.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown || p.wasTouch || this.pinned) return;
      const q = at(p);
      if (q) this.show(q, ox, oy, cell, false);
      else this.hide();
    });
    z.on('pointerout', () => { if (!this.pinned) this.hide(); });
    z.on('pointerup', (p: Phaser.Input.Pointer) => {
      const q = at(p);
      if (!q) return this.hide();
      // Second tap on the same item: open its recipes, like tapping an item in the shop.
      if (this.pinned && this.shownId === q.defId) return this.openRecipes(q.defId);
      sfx.play('click');
      this.show(q, ox, oy, cell, true);
    });
    this.parent.add(z);
    // Keep the tooltip above any board added after it.
    if (this.tip) this.parent.bringToTop(this.tip);
  }

  hide() {
    this.tip?.destroy();
    this.tip = null;
    this.shownId = null;
    this.pinned = false;
  }

  private openRecipes(id: string) {
    if (!hasRecipes(id)) return;
    sfx.play('click');
    this.hide();
    showRecipesFor(this.scene, id, new Set(), this.depth + 10);
  }

  private show(q: Placed, ox: number, oy: number, cell: number, pinned: boolean) {
    if (this.shownId === q.defId && this.tip) {
      this.pinned = this.pinned || pinned;
      return this.place(q, ox, oy, cell);
    }
    this.tip?.destroy();
    const def = getDef(q.defId);
    const s = this.scene;
    const c = s.add.container(0, 0);
    const title = inlineItems(s, 16, 12, [{ id: def.id }, ` ${def.name}`], 20, hex(RARITY_COLOR[def.rarity]), { fontStyle: 'bold', box: 30 });
    const meta = text(s, 16, 12 + title.getData('h') + 4, `${def.rarity} · ${def.kind === 'bag' ? 'bag, ' : ''}${cellsLabel(def.id)}`, 14, '#fde68a');
    const desc = text(s, 16, meta.y + meta.height + 6, def.desc, 16, '#e7e2f7', { wordWrap: { width: TIP_W - 32 }, lineSpacing: 2 });
    let h = desc.y + desc.height + 12;
    const parts: Phaser.GameObjects.GameObject[] = [title, meta, desc];
    if (def.kind === 'item' && hasRecipes(def.id)) {
      parts.push(text(s, 16, h - 2, pinned ? 'Tap again for recipes' : 'Click for recipes', 13, '#a59fc0'));
      h += 18;
    }
    const g = s.add.graphics();
    g.fillStyle(0x1f1b30, 0.97).fillRoundedRect(0, 0, TIP_W, h, 12);
    g.lineStyle(2, RARITY_COLOR[def.rarity], 1).strokeRoundedRect(0, 0, TIP_W, h, 12);
    // The tooltip swallows taps (so the board under it doesn't get them); tapping it opens the recipes.
    const hit = s.add.zone(0, 0, TIP_W, h).setOrigin(0).setInteractive();
    hit.on('pointerup', () => this.openRecipes(def.id));
    c.add([g, hit, ...parts]);
    c.setData('h', h);
    this.tip = c;
    this.shownId = q.defId;
    this.pinned = pinned;
    this.parent.add(c);
    this.place(q, ox, oy, cell);
  }

  /** Above the item when there is room, else below it; centred on it and kept on screen. */
  private place(q: Placed, ox: number, oy: number, cell: number) {
    if (!this.tip) return;
    const cells = cellsOf(q);
    const left = ox + Math.min(...cells.map((k) => k[0])) * cell, right = ox + (Math.max(...cells.map((k) => k[0])) + 1) * cell;
    const top = oy + Math.min(...cells.map((k) => k[1])) * cell, bottom = oy + (Math.max(...cells.map((k) => k[1])) + 1) * cell;
    const h = this.tip.getData('h') as number;
    const x = Phaser.Math.Clamp((left + right) / 2 - TIP_W / 2, MARGIN, W - MARGIN - TIP_W);
    const y = top - h - 8 >= MARGIN ? top - h - 8 : Math.min(bottom + 8, H - MARGIN - h);
    this.tip.setPosition(x, y);
  }
}
