import Phaser from 'phaser';
import { cellsOf, shapeCells, type Rot } from '../game/grid';
import type { RunState } from '../game/run';
import { session } from '../game/session';
import { ackStep, currentStep, markTutorialSeen, stepNumber, tutorialOver, type Anchor } from '../game/tutorial';
import { sfx } from '../audio/sfx';
import { drawItem, itemIcon, outlineCells } from './itemView';
import { C, H, W, button, text } from './theme';

/**
 * Tutorial coach (Roger, Dec 2): on a tutorial run the shop's info panel becomes a short step line,
 * and a pointing hand shows the action (a drag from -> to, or a tap), with the target glowing.
 */

type Rect = { x: number; y: number; w: number; h: number };
export interface CoachLayout {
  card: (i: number) => Rect;
  lock: (i: number) => Rect;
  cell: (x: number, y: number) => Rect;
  cellSize: number;
  bench: (i: number) => Rect;
  reroll: Rect;
  target: Rect;
  fight: Rect;
  panel: Rect;
}

const GLOW = 0xfde68a;
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export class TutorialCoach {
  private root: Phaser.GameObjects.Container;

  constructor(private scene: Phaser.Scene, private L: CoachLayout) {
    this.root = scene.add.container(0, 0).setDepth(40);
  }

  /** Redraws for the run's current step (called after every shop render). */
  render(run: RunState) {
    const s = this.scene;
    s.tweens.killTweensOf(this.root.list);
    this.root.removeAll(true);
    s.children.bringToTop(this.root);
    if (tutorialOver(run)) return this.finished(run);
    const step = currentStep(run);
    if (!step) return;

    // ---- step panel (in place of the info panel) ----
    const P = this.L.panel;
    const g = s.add.graphics();
    g.fillStyle(0x221d36, 1).fillRoundedRect(P.x, P.y, P.w, P.h, 16);
    g.lineStyle(3, GLOW, 0.9).strokeRoundedRect(P.x, P.y, P.w, P.h, 16);
    this.root.add(g);
    const { n, of } = stepNumber(step);
    this.root.add(text(s, P.x + 20, P.y + 16, `🎓 Tutorial · ${n}/${of}`, 16, '#a59fc0', { fontStyle: 'bold' }));
    // Progress dots.
    const dots = s.add.graphics();
    for (let i = 0; i < of; i++) dots.fillStyle(i < n - 1 ? C.good : i === n - 1 ? GLOW : 0x3d3560, 1).fillCircle(P.x + 190 + i * 14, P.y + 27, 4);
    this.root.add(dots);
    this.root.add(button(s, P.x + P.w - 74, P.y + 27, 124, 36, 'Skip ⏭', () => leaveTutorial(s), { size: 16 }));
    const line = text(s, P.x + 20, P.y + 56, step.text, 27, '#f3efe0', { fontStyle: 'bold', wordWrap: { width: P.w - 40 } });
    this.root.add(line);
    if (step.tip) this.root.add(text(s, P.x + 20, line.y + line.height + 10, step.tip, 18, '#c9c2e6', { wordWrap: { width: P.w - (step.ack ? 210 : 40) } }));
    if (step.ack) {
      this.root.add(button(s, P.x + P.w - 92, P.y + P.h - 38, 160, 52, 'Got it ›', () => {
        ackStep(run, step.id);
        this.render(run);
      }, { size: 22, fill: 0x166534 }));
    }

    // ---- glow + hand ----
    if (step.tap) {
      const r = this.rect(run, step.tap);
      if (r) {
        this.glow(run, step.tap, r);
        this.tapHand(r);
      }
    } else if (step.from && step.to) {
      const a = this.rect(run, step.from), b = this.rect(run, step.to);
      if (a && b) {
        this.glow(run, step.from, a, 0.5);
        this.glow(run, step.to, b);
        this.dragHand(step.from, a, step.to, b);
      }
    }
  }

  /** Screen rectangle of an anchor (null if it isn't on screen, e.g. an item already used). */
  private rect(run: RunState, a: Anchor): Rect | null {
    const L = this.L;
    switch (a.at) {
      case 'card': case 'lock': {
        const i = run.shop.findIndex((o) => o.defId === a.defId);
        return i < 0 ? null : a.at === 'card' ? L.card(i) : L.lock(i);
      }
      case 'spot': return this.cellsRect(cellsOf(a));
      case 'item': {
        const it = run.board.items.find((i) => i.defId === a.defId);
        if (it) return this.cellsRect(cellsOf(it));
        const bi = run.bench.findIndex((i) => i.defId === a.defId);
        return bi < 0 ? null : L.bench(bi);
      }
      case 'bench': {
        const i = run.bench.findIndex((o) => o.defId === a.defId);
        return i < 0 ? null : L.bench(i);
      }
      case 'benchFree': return L.bench(Math.min(run.bench.length, 7));
      case 'reroll': return L.reroll;
      case 'fight': return L.fight;
      case 'target': return L.target;
    }
  }

  private cellsRect(cells: [number, number][]): Rect {
    const xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y);
    const tl = this.L.cell(Math.min(...xs), Math.min(...ys));
    const c = this.L.cellSize;
    return { x: tl.x, y: tl.y, w: (Math.max(...xs) - Math.min(...xs) + 1) * c, h: (Math.max(...ys) - Math.min(...ys) + 1) * c };
  }

  /** Pulsing outline: the exact cells for a board spot or item, a rounded box for everything else. */
  private glow(run: RunState, a: Anchor, r: Rect, alpha = 1) {
    const s = this.scene;
    const g = s.add.graphics();
    if (a.at === 'spot') {
      // Where it goes: a faint picture of the thing in place, and its outline.
      const ghost = drawItem(s, a.defId, a.rot, this.L.cellSize).setPosition(r.x, r.y).setAlpha(0.28);
      this.root.add(ghost);
      g.fillStyle(GLOW, 0.18);
      for (const [x, y] of cellsOf(a)) {
        const c = this.L.cell(x, y);
        g.fillRoundedRect(c.x + 3, c.y + 3, c.w - 6, c.h - 6, 8);
      }
      outlineCells(g, shapeCells(a.defId, a.rot), this.L.cellSize, 1, 5, GLOW, r.x, r.y);
    } else if (a.at === 'item' && run.board.items.some((i) => i.defId === a.defId)) {
      const it = run.board.items.find((i) => i.defId === a.defId)!;
      outlineCells(g, shapeCells(it.defId, it.rot), this.L.cellSize, 1, 5, GLOW, r.x, r.y);
    } else {
      g.lineStyle(5, GLOW, 1).strokeRoundedRect(r.x - 5, r.y - 5, r.w + 10, r.h + 10, 16);
    }
    g.setAlpha(alpha);
    this.root.add(g);
    s.tweens.add({ targets: g, alpha: alpha * 0.35, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** A hand tapping the target: below it pointing up, or above it (pointing down) near the bottom of the screen. */
  private tapHand(r: Rect) {
    const s = this.scene;
    const c = center(r);
    const below = c.y < H * 0.6;
    const hand = text(s, c.x, below ? r.y + r.h - 6 : r.y + 6, below ? '👆' : '👇', 54).setOrigin(0.5, below ? 0 : 1);
    this.root.add(hand);
    s.tweens.add({ targets: hand, y: hand.y + (below ? 14 : -14), duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** A hand carrying the item from `a` to `b`, over and over. */
  private dragHand(fa: Anchor, a: Rect, tb: Anchor, b: Rect) {
    const s = this.scene;
    const p0 = center(a), p1 = center(b);
    const id = 'defId' in fa ? fa.defId : null;
    const g = s.add.container(p0.x, p0.y);
    if (id) {
      // The thing being carried: its picture at board size, turned the way it should land.
      const rot: Rot = tb.at === 'spot' ? tb.rot : 0;
      const box = itemPreview(s, id, rot, this.L.cellSize * 0.8);
      if (box) g.add(box);
      else g.add(itemIcon(s, 0, 0, id, 56));
    }
    g.add(text(s, 6, 4, '👆', 54).setOrigin(0.3, 0));
    g.setAlpha(0);
    this.root.add(g);
    s.tweens.chain({
      targets: g,
      loop: -1,
      tweens: [
        { alpha: 1, duration: 250 },
        { x: p1.x, y: p1.y, duration: 1100, ease: 'Cubic.easeInOut', delay: 200 },
        { alpha: 0, duration: 300, delay: 350 },
        { x: p0.x, y: p0.y, duration: 0 },
      ],
    });
  }

  /** Tutorial complete: a card over the shop with what's next. */
  private finished(run: RunState) {
    const s = this.scene;
    markTutorialSeen();
    const shade = s.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0).setInteractive();
    this.root.add(shade);
    const BW = W - 100, BH = 520, bx = 50, by = (H - BH) / 2;
    const g = s.add.graphics();
    g.fillStyle(0x221d36, 1).fillRoundedRect(bx, by, BW, BH, 22);
    g.lineStyle(3, GLOW, 1).strokeRoundedRect(bx, by, BW, BH, 22);
    this.root.add(g);
    this.root.add(text(s, W / 2, by + 70, '🎉', 70).setOrigin(0.5));
    this.root.add(text(s, W / 2, by + 150, 'Tutorial complete!', 38, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5));
    this.root.add(text(s, W / 2, by + 245,
      `🏆 ${run.wins} wins! Real runs: win 10 fights before you lose 5 lives, against other players' recorded boards.`,
      21, '#c9c2e6', { align: 'center', wordWrap: { width: BW - 50 } }).setOrigin(0.5));
    this.root.add(button(s, W / 2, by + BH - 90, BW - 80, 80, 'Pick your champion ›', () => leaveTutorial(s), { size: 28, fill: 0x166534 }));
    sfx.play('runWon');
  }
}

/** Board-size picture of an item (or bag), centred on (0, 0). */
function itemPreview(s: Phaser.Scene, defId: string, rot: Rot, cell: number) {
  const v = drawItem(s, defId, rot, cell).setAlpha(0.85);
  v.setPosition(-v.getData('pw') / 2, -v.getData('ph') / 2);
  return v;
}

/** Ends the tutorial (skipped or finished) and goes back to the menu. It is not offered again on its own. */
export function leaveTutorial(s: Phaser.Scene) {
  markTutorialSeen();
  session.run = null;
  session.battle = null;
  s.scene.start('menu');
}
