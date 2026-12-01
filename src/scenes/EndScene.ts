import Phaser from 'phaser';
import { CHAMPIONS } from '../data';
import { WINS_TO_WIN, saveRun, type RoundRecord } from '../game/run';
import { drawableBoard, loadPastRuns, rememberRun, summarize, type PastRun } from '../game/runHistory';
import { size, type Board } from '../game/grid';
import { session } from '../game/session';
import { champIcon } from '../ui/championView';
import { drawItem } from '../ui/itemView';
import { C, H, W, button, hex, text } from '../ui/theme';
import { sfx } from '../audio/sfx';

const ROW_H = 54;
/** The run that just ended, so "Back" from an older run returns to it. */
let justFinished: PastRun | null = null;
const LIST_Y = 330;

const champName = (id?: string) => (id && CHAMPIONS[id]?.name) || '';
const losses = (r: PastRun) => r.history.filter((h) => !h.won).length;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : w.endsWith('s') ? 'es' : 's'}`;

/**
 * End of a run: the result and the run's history, one row per round. Tap a round to see both boards.
 * "Past runs" lists earlier runs on this device; picking one shows its history on this same screen.
 */
export class EndScene extends Phaser.Scene {
  private viewing!: PastRun;
  /** True when showing an earlier run rather than the one just finished. */
  private past = false;
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('end');
  }

  init(data: { past?: PastRun; current?: boolean }) {
    this.overlay = null;
    if (data?.past) {
      this.viewing = data.past;
      this.past = !data.current;
      return;
    }
    const run = session.run!;
    this.past = false;
    saveRun(null);
    this.viewing = justFinished = summarize(run);
    rememberRun(this.viewing);
    sfx.play(run.wins >= WINS_TO_WIN ? 'runWon' : 'runLost');
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    const r = this.viewing;
    const won = r.wins >= WINS_TO_WIN;

    champIcon(this, 110, 120, r.championId, 110);
    text(this, 190, 70, won ? '🏆 Run complete!' : '💀 Run over', 44, won ? hex(C.gold) : '#f3efe0', { fontStyle: 'bold' });
    text(this, 190, 130, `${champName(r.championId)} · ${plural(r.wins, 'win')} · ${plural(losses(r), 'loss')}`, 26, '#e7e2f7');
    text(this, 190, 168, this.past ? new Date(r.endedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : `❤️ ${r.lives} ${r.lives === 1 ? 'life' : 'lives'} left`, 22, '#a59fc0');

    text(this, 60, 260, 'Run history', 30, '#f3efe0', { fontStyle: 'bold' });
    text(this, W - 60, 268, 'Tap a round to see both boards', 18, '#a59fc0').setOrigin(1, 0);
    this.drawRounds(r.history);

    const by = H - 110;
    if (this.past) {
      button(this, W / 2 - 165, by, 300, 90, '← Back', () => {
        if (justFinished) this.scene.start('end', { past: justFinished, current: true });
        else this.scene.start('menu');
      }, { size: 28 });
      button(this, W / 2 + 165, by, 300, 90, '📜 Past runs', () => this.showPastRuns(), { size: 28 });
    } else {
      button(this, W / 2 - 165, by, 300, 90, '📜 Past runs', () => this.showPastRuns(), { size: 28 });
      button(this, W / 2 + 165, by, 300, 90, 'Back to menu', () => {
        session.run = null;
        this.scene.start('menu');
      }, { size: 28, fill: 0x166534 });
    }
  }

  private drawRounds(history: RoundRecord[]) {
    const g = this.add.graphics();
    const h = Math.max(1, history.length) * ROW_H + 20;
    g.fillStyle(C.panel, 1).fillRoundedRect(40, LIST_Y - 10, W - 80, h, 18);
    if (!history.length) text(this, W / 2, LIST_Y + 17, 'No fights recorded.', 22, '#a59fc0').setOrigin(0.5);
    history.forEach((rec, i) => {
      const y = LIST_Y + i * ROW_H;
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      const paint = (hi: boolean) => {
        bg.clear();
        bg.fillStyle(rec.won ? 0x14532d : 0x7f1d1d, hi ? 0.55 : 0.32).fillRoundedRect(52, 2, W - 104, ROW_H - 6, 12);
      };
      paint(false);
      row.add(bg);
      row.add(text(this, 70, ROW_H / 2 - 2, `R${rec.round}`, 22, '#a59fc0').setOrigin(0, 0.5));
      row.add(text(this, 130, ROW_H / 2 - 2, rec.won ? 'WIN' : 'LOSS', 20, rec.won ? '#86efac' : '#fca5a5', { fontStyle: 'bold' }).setOrigin(0, 0.5));
      const enemyChamp = rec.champions?.[1];
      if (enemyChamp) row.add(champIcon(this, 222, ROW_H / 2 - 2, enemyChamp, 38).root);
      const name = `${rec.ghost ? '👻' : '🤖'} ${rec.enemy}`;
      row.add(text(this, 250, ROW_H / 2 - 2, name.length > 22 ? name.slice(0, 21) + '…' : name, 22, '#f3efe0').setOrigin(0, 0.5));
      if (rec.wins !== undefined) row.add(text(this, W - 100, ROW_H / 2 - 2, `🏆${rec.wins} ❤️${rec.lives}`, 20, '#e7e2f7').setOrigin(1, 0.5));
      row.add(text(this, W - 70, ROW_H / 2 - 2, '›', 30, '#a59fc0').setOrigin(0.5));
      const zone = this.add.zone(52, 2, W - 104, ROW_H - 6).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => paint(true));
      zone.on('pointerout', () => paint(false));
      zone.on('pointerup', () => {
        if (this.overlay) return;
        sfx.play('click');
        this.showRound(i);
      });
      row.add(zone);
    });
  }

  /** Full-screen card for one round: result, fight stats, your board and theirs. */
  private showRound(i: number) {
    this.closeOverlay();
    const hist = this.viewing.history;
    const rec = hist[i];
    const o = this.add.container(0, 0).setDepth(50);
    this.overlay = o;
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, 0.75).setOrigin(0).setInteractive();
    const g = this.add.graphics().fillStyle(C.panel, 1).fillRoundedRect(24, 40, W - 48, H - 80, 22);
    g.lineStyle(3, rec.won ? C.good : C.bad, 0.8).strokeRoundedRect(24, 40, W - 48, H - 80, 22);
    o.add([dim, g]);

    const [me, them] = rec.champions ?? [this.viewing.championId, undefined];
    o.add(text(this, W / 2, 80, `Round ${rec.round} · ${rec.won ? 'Victory' : 'Defeat'}`, 36, rec.won ? '#86efac' : '#fca5a5', { fontStyle: 'bold' }).setOrigin(0.5, 0));
    const sub = [rec.ghost ? '👻 Player ghost' : '🤖 Bot opponent'];
    if (rec.duration !== undefined) sub.push(`⏱ ${rec.duration.toFixed(1)}s`);
    if (rec.wins !== undefined) sub.push(`record 🏆${rec.wins} ❤️${rec.lives}`);
    o.add(text(this, W / 2, 128, sub.join('   '), 20, '#a59fc0').setOrigin(0.5, 0));

    const boxW = W - 96;
    const boxH = 380;
    const side = (y: number, who: string, champ: string | undefined, board: Board | undefined, dealt: number | undefined) => {
      o.add(this.add.graphics().fillStyle(0x12101b, 1).fillRoundedRect(48, y, boxW, boxH + 64, 16));
      if (champ) o.add(champIcon(this, 84, y + 32, champ, 46).root);
      o.add(text(this, champ ? 118 : 64, y + 32, `${who}${champ ? ` · ${champName(champ)}` : ''}`, 24, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0, 0.5));
      if (dealt !== undefined) o.add(text(this, W - 68, y + 32, `⚔️ ${dealt} dmg`, 20, '#e7e2f7').setOrigin(1, 0.5));
      const b = drawableBoard(board);
      if (b && (b.bags.length || b.items.length)) o.add(miniBoard(this, b, 60, y + 60, boxW - 24, boxH - 8));
      else o.add(text(this, W / 2, y + 60 + boxH / 2, 'Board not recorded for this round.', 20, '#a59fc0').setOrigin(0.5));
    };
    side(170, 'You', me, rec.board, rec.dealt?.[0]);
    side(170 + boxH + 84, rec.enemy, them, rec.enemyBoard, rec.dealt?.[1]);

    const by = H - 100;
    const prev = button(this, 130, by, 170, 76, '‹ Prev', () => this.showRound(i - 1), { size: 24 });
    const next = button(this, W - 130, by, 170, 76, 'Next ›', () => this.showRound(i + 1), { size: 24 });
    prev.setEnabled(i > 0);
    next.setEnabled(i < hist.length - 1);
    o.add([prev, next, button(this, W / 2, by, 220, 76, 'Close', () => this.closeOverlay(), { size: 24, fill: C.buttonHi })]);
  }

  /** Earlier runs on this device; tap one to view its history. */
  private showPastRuns() {
    this.closeOverlay();
    const runs = loadPastRuns();
    const o = this.add.container(0, 0).setDepth(50);
    this.overlay = o;
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, 0.75).setOrigin(0).setInteractive();
    const g = this.add.graphics().fillStyle(C.panel, 1).fillRoundedRect(24, 80, W - 48, H - 160, 22);
    o.add([dim, g, text(this, W / 2, 120, '📜 Past runs', 36, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5, 0)]);
    o.add(text(this, W / 2, 172, `Your last ${runs.length > 1 ? runs.length + ' runs' : 'run'} on this device`, 20, '#a59fc0').setOrigin(0.5, 0));
    const rowH = 82;
    runs.forEach((r, i) => {
      const y = 220 + i * rowH;
      const won = r.wins >= WINS_TO_WIN;
      const current = r.runId === this.viewing.runId;
      const bg = this.add.graphics();
      const paint = (hi: boolean) => {
        bg.clear();
        bg.fillStyle(current ? C.buttonHi : C.button, hi ? 1 : 0.7).fillRoundedRect(48, y, W - 96, rowH - 10, 14);
      };
      paint(false);
      o.add(bg);
      o.add(champIcon(this, 92, y + (rowH - 10) / 2, r.championId, 52).root);
      o.add(text(this, 132, y + 12, `${won ? '🏆' : '💀'} ${champName(r.championId)} · ${r.wins}-${losses(r)}`, 24, won ? hex(C.gold) : '#f3efe0', { fontStyle: 'bold' }));
      o.add(text(this, 132, y + 44, new Date(r.endedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + (current ? ' · showing' : ''), 18, '#a59fc0'));
      o.add(text(this, W - 76, y + (rowH - 10) / 2, '›', 30, '#a59fc0').setOrigin(0.5));
      const zone = this.add.zone(48, y, W - 96, rowH - 10).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => paint(true));
      zone.on('pointerout', () => paint(false));
      zone.on('pointerup', () => {
        sfx.play('click');
        // The just-finished run stays reachable through the session, so "Back" returns to it.
        if (current) return this.closeOverlay();
        this.scene.start('end', { past: r, current: r.runId === justFinished?.runId });
      });
      o.add(zone);
    });
    if (!runs.length) o.add(text(this, W / 2, 400, 'No finished runs yet.', 22, '#a59fc0').setOrigin(0.5));
    o.add(button(this, W / 2, H - 150, 260, 76, 'Close', () => this.closeOverlay(), { size: 24, fill: C.buttonHi }));
  }

  private closeOverlay() {
    this.overlay?.destroy();
    this.overlay = null;
  }
}

/** A board drawn as large as fits in the box (cells up to 56 px), centred and cropped to its bags. */
function miniBoard(scene: Phaser.Scene, board: Board, x: number, y: number, w: number, h: number) {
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
  return c;
}
