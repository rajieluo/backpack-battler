import Phaser from 'phaser';
import { CHAMPIONS } from '../data';
import { WINS_TO_WIN, isOver, saveRun, type RoundRecord } from '../game/run';
import { drawableBoard, loadPastRuns, rememberRun, summarize, type PastRun } from '../game/runHistory';
import { size, type Board } from '../game/grid';
import { session } from '../game/session';
import { champIcon } from '../ui/championView';
import { drawItem } from '../ui/itemView';
import { BoardTips } from '../ui/itemTooltip';
import { C, H, W, button, hex, text } from '../ui/theme';
import { sfx } from '../audio/sfx';
import { getPlayerName } from '../game/playerName';
import { clearShareFromUrl, sharedFromGhost, shareText, shareUrl, shortShareUrl, type SharedRun } from '../game/shareRun';
import { ghosts } from '../game/ghosts';
import { fetchRun, supabaseConfig } from '../game/supabaseStore';
import { canNativeShare, copyText, nativeShare, showCopyBox } from '../ui/shareText';

export type EndData = { finished?: boolean; browse?: boolean; past?: PastRun; current?: boolean; shared?: SharedRun; sharedId?: string };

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
  /** Opened from the menu: shows the past runs list first, and Back returns to the menu. */
  private browse = false;
  /** Opened from someone's share link: read-only, no boards, and the way out is "Play". */
  private shared: SharedRun | null = null;
  /** A short share link's run id, loaded from the ghost pool before the run is shown. */
  private loadingId: string | null = null;

  constructor() {
    super('end');
  }

  /**
   * Phaser keeps the last data a scene was started with when it is started again without data,
   * so every caller says which mode it wants: `finished` (the run that just ended, from the fight),
   * `browse` (past runs, from the menu) or `past` (one earlier run).
   */
  init(data: EndData) {
    this.overlay = null;
    this.browse = false;
    this.shared = null;
    this.loadingId = null;
    if (data?.sharedId) {
      this.loadingId = data.sharedId;
      this.viewing = null!;
      return;
    }
    if (data?.shared) {
      this.viewing = this.shared = data.shared;
      this.past = true;
      return;
    }
    const run = session.run;
    if (data?.finished && run && isOver(run)) {
      this.past = false;
      saveRun(null);
      this.viewing = justFinished = summarize(run);
      rememberRun(this.viewing);
      sfx.play(run.wins >= WINS_TO_WIN ? 'runWon' : 'runLost');
      return;
    }
    if (data?.past) {
      this.viewing = data.past;
      this.past = !data.current;
      return;
    }
    // From the menu (or anything unexpected): browse past runs, never a stale one as if it just ended.
    justFinished = null;
    this.browse = true;
    this.past = true;
    this.viewing = loadPastRuns()[0] ?? null!;
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    if (this.loadingId) return this.loadShared(this.loadingId);
    const r = this.viewing;
    if (!r) {
      text(this, W / 2, 400, '📜', 90).setOrigin(0.5);
      text(this, W / 2, 520, 'No finished runs yet', 36, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
      text(this, W / 2, 576, 'Finish a run and it will show up here.', 22, '#a59fc0').setOrigin(0.5);
      button(this, W / 2, H - 110, 440, 90, '← Back to menu', () => this.scene.start('menu'), { size: 28 });
      return;
    }
    const won = r.wins >= WINS_TO_WIN;

    champIcon(this, 110, 120, r.championId, 110);
    text(this, 190, 70, won ? '🏆 Run complete!' : '💀 Run over', 44, won ? hex(C.gold) : '#f3efe0', { fontStyle: 'bold' });
    text(this, 190, 130, `${champName(r.championId)} · ${plural(r.wins, 'win')} · ${plural(losses(r), 'loss')}`, 26, '#e7e2f7');
    const when = (t: number) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    if (this.shared) {
      text(this, 190, 168, `${this.shared.playerName ? `👤 ${this.shared.playerName}` : 'Shared run'} · ${when(r.endedAt)}`, 22, '#a59fc0');
      text(this, 60, 260, 'Run history', 30, '#f3efe0', { fontStyle: 'bold' });
      // Builds (Roger, Dec 4): the player's own build only. Rows with a board open it; "Final build" opens the last.
      const last = r.history.length - 1;
      if (this.hasBoard(last)) button(this, W - 165, 278, 250, 60, '🔎 Final build', () => this.showRound(last), { size: 23, fill: 0x166534 });
      // Links made before builds were added (or by a page loaded before that update) carry results only.
      else text(this, W - 60, 278, 'No builds in this link\n(shared from an older version)', 17, '#a59fc0', { align: 'right' }).setOrigin(1, 0.5);
      this.drawRounds(r.history, (i) => this.hasBoard(i));
      // Hook for ghost challenges (accounts work): `this.shared.runId` is the run's key in the ghost
      // pool, so a "⚔ Fight this ghost" button can go next to Play once challenges exist.
      button(this, W / 2, H - 110, 500, 90, '🎒 Play Backpack Battler', () => {
        clearShareFromUrl();
        this.scene.start('menu');
      }, { size: 28, fill: 0x166534 });
      return;
    }
    text(this, 190, 168, this.past ? new Date(r.endedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : `❤️ ${r.lives} ${r.lives === 1 ? 'life' : 'lives'} left`, 22, '#a59fc0');

    text(this, 60, 260, 'Run history', 30, '#f3efe0', { fontStyle: 'bold' });
    if (r.history.length) {
      const last = r.history.length - 1;
      button(this, W - 290, 278, 210, 56, this.past ? '🔎 Last fight' : '🔎 Final fight', () => this.showRound(last), { size: 22, fill: C.buttonHi });
      button(this, W - 115, 278, 120, 56, '📤 Share', () => this.showShare(), { size: 22, fill: 0x166534 });
    }
    this.drawRounds(r.history);
    if (this.browse) this.showPastRuns();

    const by = H - 110;
    if (this.past) {
      button(this, W / 2 - 165, by, 300, 90, justFinished ? '← Back' : '← Menu', () => {
        if (justFinished) this.scene.start('end', { past: justFinished, current: true } satisfies EndData);
        else this.scene.start('menu');
      }, { size: 28 });
      button(this, W / 2 + 165, by, 300, 90, '📜 Past runs', () => this.showPastRuns(), { size: 28 });
    } else {
      button(this, W / 2 - 165, by, 300, 90, '📜 Past runs', () => this.showPastRuns(), { size: 28 });
      button(this, W / 2 + 165, by, 300, 90, 'Back to menu', () => {
        session.run = null;
        justFinished = null;
        this.scene.start('menu');
      }, { size: 28, fill: 0x166534 });
    }
  }

  private hasBoard(i: number) {
    const h = this.viewing?.history[i];
    return !!(this.shared ? h?.board : h?.board || h?.enemyBoard);
  }

  /** Short share link: fetch the stored run, then show it like any shared run. */
  private loadShared(id: string) {
    this.cameras.main.setBackgroundColor(C.bg);
    const msg = text(this, W / 2, H / 2 - 40, '⏳ Loading run…', 34, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    const play = () => button(this, W / 2, H - 110, 500, 90, '🎒 Play Backpack Battler', () => {
      clearShareFromUrl();
      this.scene.start('menu');
    }, { size: 28, fill: 0x166534 });
    const fail = (why: string) => {
      if (!this.scene.isActive()) return;
      msg.setText('😕 Couldn\'t open this run');
      text(this, W / 2, H / 2 + 20, why, 22, '#a59fc0', { align: 'center', wordWrap: { width: W - 120 } }).setOrigin(0.5, 0);
      play();
    };
    const cfg = supabaseConfig();
    // The game the link came from may be on another page (the prototype): only the hosted game has the pool.
    const local = ghosts.get(id);
    if (!cfg && !local) return fail('Shared runs open on the hosted game.');
    (cfg ? fetchRun(cfg, id).then((g) => g ?? local ?? null) : Promise.resolve(local ?? null))
      .then((g) => {
        const shared = g && sharedFromGhost(g);
        if (!shared) return fail('This run wasn\'t found. It may not have finished uploading.');
        if (this.scene.isActive()) this.scene.start('end', { shared } satisfies EndData);
      })
      .catch(() => fail('Check your connection and try again.'));
  }

  private drawRounds(history: RoundRecord[], tappable: boolean | ((i: number) => boolean) = true) {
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
      const canTap = typeof tappable === 'function' ? tappable(i) : tappable;
      if (rec.wins !== undefined) row.add(text(this, canTap ? W - 100 : W - 72, ROW_H / 2 - 2, `🏆${rec.wins} ❤️${rec.lives}`, 20, '#e7e2f7').setOrigin(1, 0.5));
      if (!canTap) return;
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
    // Hover (desktop) or tap (mobile) an item on either board for its tooltip (Roger, Dec 2).
    const tips = new BoardTips(this, o);
    dim.on('pointerup', () => tips.hide());

    const [me, them] = rec.champions ?? [this.viewing.championId, undefined];
    o.add(text(this, W / 2, 80, `Round ${rec.round} · ${rec.won ? 'Victory' : 'Defeat'}`, 36, rec.won ? '#86efac' : '#fca5a5', { fontStyle: 'bold' }).setOrigin(0.5, 0));
    const sub = [rec.ghost ? `👻 ${this.shared ? rec.enemy : 'Player ghost'}` : '🤖 Bot opponent'];
    if (rec.duration !== undefined) sub.push(`⏱ ${rec.duration.toFixed(1)}s`);
    if (rec.wins !== undefined) sub.push(`record 🏆${rec.wins} ❤️${rec.lives}`);
    o.add(text(this, W / 2, 128, sub.join('   '), 20, '#a59fc0').setOrigin(0.5, 0));

    const boxW = W - 96;
    const boxH = 466;
    const side = (y: number, k: 0 | 1, who: string, champ: string | undefined, board: Board | undefined, boxH = 466) => {
      o.add(this.add.graphics().fillStyle(0x12101b, 1).fillRoundedRect(48, y, boxW, boxH, 16));
      if (champ) o.add(champIcon(this, 84, y + 32, champ, 46).root);
      const label = `${who}${champ ? ` · ${champName(champ)}` : ''}`;
      o.add(text(this, champ ? 118 : 64, y + 32, label.length > 30 ? label.slice(0, 29) + '…' : label, 24, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0, 0.5));
      if (rec.hp && rec.maxHp) o.add(text(this, W - 68, y + 32, `❤️ ${rec.hp[k]}/${rec.maxHp[k]}`, 20, rec.hp[k] > 0 ? '#86efac' : '#fca5a5').setOrigin(1, 0.5));
      // Fight recap line: what this side did in the fight.
      const parts: string[] = [];
      if (rec.dealt) parts.push(`⚔️ ${rec.dealt[k]} dealt`);
      if (rec.taken) parts.push(`💢 ${rec.taken[k]} taken`);
      if (rec.healed?.[k]) parts.push(`💚 ${rec.healed[k]} healed`);
      if (rec.shields?.[k]) parts.push(`🛡️ ${rec.shields[k]} shield`);
      if (parts.length) o.add(text(this, 64, y + 64, parts.join('   '), 18, '#c9c3e0'));
      const top = y + (parts.length ? 92 : 62);
      const b = drawableBoard(board);
      if (b && (b.bags.length || b.items.length)) {
        const area = { x: 60, y: top, w: boxW - 24, h: y + boxH - 10 - top };
        const mb = miniBoard(this, b, area.x, area.y, area.w, area.h);
        o.add(mb);
        tips.addBoard(b, mb.getData('ox'), mb.getData('oy'), mb.getData('cell'), area);
      }
      else o.add(text(this, W / 2, (top + y + boxH) / 2, 'Board not recorded for this round.', 20, '#a59fc0').setOrigin(0.5));
    };
    // Shared links (Roger, Dec 4): only the player's own build, round by round; no opponent boards.
    const sh = this.shared;
    if (sh) side(166, 0, sh.playerName || 'Player', me, rec.board, boxH * 2 + 14);
    else {
      side(166, 0, 'You', me, rec.board);
      side(166 + boxH + 14, 1, rec.enemy, them, rec.enemyBoard);
    }

    const by = H - 100;
    const prev = button(this, 130, by, 170, 76, '‹ Prev', () => this.showRound(i - 1), { size: 24 });
    const next = button(this, W - 130, by, 170, 76, 'Next ›', () => this.showRound(i + 1), { size: 24 });
    // A long shared link only carries the last fight's board.
    prev.setEnabled(i > 0 && (!this.shared || this.hasBoard(i - 1)));
    next.setEnabled(i < hist.length - 1 && (!this.shared || this.hasBoard(i + 1)));
    o.add([prev, next, button(this, W / 2, by, 220, 76, 'Close', () => this.closeOverlay(), { size: 24, fill: C.buttonHi })]);
  }

  /**
   * Share card (Roger, Dec 3): the Wordle-style text with its link, a Copy button and, on phones,
   * the system share sheet. The link opens this run's results for whoever taps it.
   */
  private showShare(run: PastRun = this.viewing, back?: () => void) {
    this.closeOverlay();
    // Short link when the run is stored online (Roger, Dec 4); the long self-contained one otherwise.
    const long = shareText(run, shareUrl(run, getPlayerName()));
    let msg = long;
    const o = this.add.container(0, 0).setDepth(50);
    this.overlay = o;
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, 0.75).setOrigin(0).setInteractive();
    const top = 300, ph = 640;
    const g = this.add.graphics().fillStyle(C.panel, 1).fillRoundedRect(24, top, W - 48, ph, 22);
    g.lineStyle(3, C.good, 0.8).strokeRoundedRect(24, top, W - 48, ph, 22);
    g.fillStyle(0x12101b, 1).fillRoundedRect(56, top + 100, W - 112, 290, 16);
    o.add([dim, g, text(this, W / 2, top + 40, '📤 Share your run', 36, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5, 0)]);
    const body = text(this, 80, top + 124, msg, 24, '#f3efe0', { lineSpacing: 10, wordWrap: { width: W - 160, useAdvancedWrap: true } });
    o.add(body);
    const status = text(this, W / 2, top + 418, 'Anyone with the link can see this run.', 20, '#a59fc0').setOrigin(0.5, 0);
    o.add(status);
    const say = (s: string, color = '#86efac') => status.setText(s).setColor(color);
    let ready = ghosts.kind !== 'supabase';
    if (!ready) {
      body.setText(shareText(run, '🔗 Making link…'));
      const last = run.history[run.history.length - 1];
      void ghosts.storeForShare(run.runId, last?.enemyBoard).then((ok) => {
        if (ok) msg = shareText(run, shortShareUrl(run.runId));
        ready = true;
        if (body.active) body.setText(msg);
      });
    }
    const copy = async () => {
      if (!ready) return say('One moment, making the link…', '#fbbf24');
      if (await copyText(msg)) say('✅ Copied! Paste it anywhere.');
      else showCopyBox(msg);
    };
    const by = top + ph - 140;
    if (canNativeShare()) {
      o.add(button(this, W / 2 - 150, by, 270, 80, '📤 Share…', async () => {
        if (!ready) return say('One moment, making the link…', '#fbbf24');
        const r = await nativeShare(msg);
        if (r === 'shared') say('✅ Shared!');
        else if (r === 'failed') await copy();
      }, { size: 26, fill: 0x166534 }));
      o.add(button(this, W / 2 + 150, by, 270, 80, '📋 Copy', () => void copy(), { size: 26 }));
    } else {
      o.add(button(this, W / 2, by, 420, 80, '📋 Copy to clipboard', () => void copy(), { size: 26, fill: 0x166534 }));
    }
    o.add(button(this, W / 2, top + ph - 50, 220, 64, back ? '‹ Back' : 'Close', () => (back ? back() : this.closeOverlay()), { size: 22, fill: C.buttonHi }));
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
      const zone = this.add.zone(48, y, W - 96 - 130, rowH - 10).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => paint(true));
      zone.on('pointerout', () => paint(false));
      zone.on('pointerup', () => {
        sfx.play('click');
        // The just-finished run stays reachable through the session, so "Back" returns to it.
        if (current) return this.closeOverlay();
        this.scene.start('end', { past: r, current: r.runId === justFinished?.runId } satisfies EndData);
      });
      o.add(zone);
      // Share any past run straight from the list (Roger, Dec 4).
      if (r.history.length) o.add(button(this, W - 124, y + (rowH - 10) / 2, 120, 52, '📤 Share', () => this.showShare(r, () => this.showPastRuns()), { size: 20, fill: 0x166534 }));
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
  return c.setData({ ox, oy, cell });
}
