import Phaser from 'phaser';
import { CHAMPION_LIST, ITEM_BY_ID, isReleased } from '../data';
import { devUnlocked, playableChampions } from '../game/devUnlock';
import { loadRun, newRun, newTutorialRun, saveRun } from '../game/run';
import { markTutorialSeen, tutorialSeen } from '../game/tutorial';
import { loadPastRuns } from '../game/runHistory';
import { session } from '../game/session';
import { ghosts } from '../game/ghosts';
import { C, H, W, button, hex, text } from '../ui/theme';
import { volumeSlider } from '../ui/soundButton';
import { sfx } from '../audio/sfx';
import { champIcon } from '../ui/championView';
import { buildSummary, showBuildInfo } from '../ui/buildInfo';
import { getPlayerName, shouldAskName } from '../game/playerName';
import { askPlayerName } from '../ui/nameDialog';
import { avgWins, champStats, loadStats, type PlayerStats } from '../game/playerStats';
import { streakColors } from '../game/runHistory';
import { decodeShare, isShortCode, shareCodeFromUrl } from '../game/shareRun';

/** A run opened from a share link (`?r=`) is shown once, before the menu, on the first visit. */
let sharedPending = shareCodeFromUrl();

const PICK_KEY = 'backpack-battler:champion';
/** Test runs (Roger): `?legendary` in the URL starts new runs with the champion's Legendary in storage (never recorded as a ghost). */
const TEST_LEGENDARY = import.meta.env.VITE_LEGENDARY_TEST === '1' || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('legendary'));

export class MenuScene extends Phaser.Scene {
  private picked = CHAMPION_LIST[0].id;
  /** Champions in the picker: released ones plus this device's dev unlocks (Roger, Dec 4). */
  private champs = playableChampions();
  private detail?: Phaser.GameObjects.Container;
  private cards: Phaser.GameObjects.Graphics[] = [];
  /** Run buttons sit just under the champion panel, whose height depends on the champion. */
  private runButtons: Phaser.GameObjects.Container[] = [];
  private panelBottom = 950;
  private stats!: PlayerStats;

  constructor() {
    super('menu');
  }

  create() {
    if (sharedPending) {
      const code = sharedPending;
      sharedPending = null;
      // Short links name a stored run; long ones carry the whole result.
      const shared = isShortCode(code) ? null : decodeShare(code);
      if (shared || isShortCode(code)) {
        this.scene.start('end', shared ? { shared } : { sharedId: code });
        return;
      }
    }
    this.cameras.main.setBackgroundColor(C.bg);
    this.champs = playableChampions();
    if (!this.champs.some((c) => c.id === this.picked)) this.picked = this.champs[0].id;
    try {
      const saved = localStorage.getItem(PICK_KEY);
      if (saved && this.champs.some((c) => c.id === saved)) this.picked = saved;
    } catch { /* storage blocked: keep the default */ }
    this.stats = loadStats();
    this.streakChip();
    volumeSlider(this, W - 250, 44, 180);
    this.nameChip();
    // Past runs on this device (same screen as the end of a run, opened on the list).
    button(this, W - 100, 120, 170, 54, '📜 Past runs', () => this.scene.start('end', { browse: true }), { size: 20 });
    text(this, W / 2, 222, '🎒 Backpack Battler', 56, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 278, 'Win 10 battles before you lose 5 lives · pick your champion', 22, '#a59fc0').setOrigin(0.5);

    // Champion cards side by side.
    const n = this.champs.length, gap = 16, cw = (W - 80 - gap * (n - 1)) / n, cy = 318, ch = 130;
    this.cards = this.champs.map((c, i) => {
      const x = 40 + i * (cw + gap);
      const g = this.add.graphics();
      // Icon on top, short name and role below, so four or more cards still fit across.
      champIcon(this, x + cw / 2, cy + 32, c.id, 52);
      text(this, x + cw / 2, cy + 69, c.name.split(' ')[0], 20, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
      const roleT = text(this, x + cw / 2, cy + 92, c.role, 15, hex(C.accent)).setOrigin(0.5);
      if (roleT.width > cw - 4) roleT.setScale((cw - 4) / roleT.width); // long roles (Weaponmaster) shrink to fit the card
      if (!isReleased(c.id)) text(this, x + cw - 6, cy + 4, 'DEV', 13, '#fbbf24', { fontStyle: 'bold' }).setOrigin(1, 0).setDepth(5); // dev-unlocked, not released yet
      // Your fight record with this champion (wins–losses), or "No runs" yet.
      const cs = champStats(this.stats, c.id);
      text(this, x + cw / 2, cy + 115, cs.runs ? `${cs.fightWins}–${cs.fightLosses}` : 'No runs', 15, cs.runs ? '#c7f9d4' : '#7c7598', { fontStyle: cs.runs ? 'bold' : 'normal' }).setOrigin(0.5);
      this.add.zone(x, cy, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', () => { sfx.play('click'); this.pick(c.id); });
      g.setData('rect', [x, cy, cw, ch]);
      return g;
    });
    const saved = loadRun();
    this.runButtons = [];
    if (saved) {
      const sc = CHAMPION_LIST.find((c) => c.id === saved.championId);
      this.runButtons.push(button(this, W / 2, 0, 500, 76, `Continue run (${sc?.name ?? 'Brakka'}, round ${saved.round})`, () => {
        session.run = saved;
        this.scene.start('shop');
      }, { size: 26, fill: 0x166534 }));
    }
    this.runButtons.push(button(this, W / 2, 0, 500, 76, 'New run', () => {
      // Test run (Roger): open the game with ?legendary to start with your champion's Legendary in storage.
      session.run = newRun(undefined, this.picked, { legendary: TEST_LEGENDARY });
      saveRun(session.run);
      this.scene.start('shop');
    }, { size: 30, fill: saved ? C.button : 0x166534 }));
    // Tutorial (Roger, Dec 2): a short scripted run; offered once to new players, replayable from here.
    this.runButtons.push(button(this, W / 2, 0, 500, 60, '🎓 How to play (tutorial)', () => this.startTutorial(), { size: 22 }));
    this.pick(this.picked);
    // Dev unlocks (Roger, Dec 4): say which unreleased champions this device can play.
    const dev = devUnlocked();
    if (dev.length) text(this, W / 2, H - 98, `🧪 Dev unlock: ${dev.map((c) => c.name.split(' ')[0]).join(', ')} · their runs only meet unlocked devices`, 16, '#fbbf24').setOrigin(0.5);
    if (TEST_LEGENDARY) text(this, W / 2, H - 72, '🧪 Test mode: start with your Legendary + a Satchel · not saved as a ghost', 17, '#fbbf24').setOrigin(0.5);
    // Item index: every item's shape, price, effect and recipe (top left).
    button(this, 110, 120, 190, 54, '📚 Item index', () => this.scene.start('index'), { size: 20 });

    // Async PvP pool: other players' recorded runs you can be matched against.
    const poolText = text(this, W / 2, H - 34, '', 16, '#a59fc0').setOrigin(0.5);
    const showPool = () => {
      const where = ghosts.kind === 'shared' ? 'shared with everyone on this page' : ghosts.kind === 'local' ? 'on this device only' : '';
      poolText.setText(ghosts.loaded
        ? `👻 ${ghosts.size} recorded ${ghosts.size === 1 ? 'run' : 'runs'} to fight (${where}) · 🤖 bots fill the gaps`
        : '👻 Loading recorded player runs…');
    };
    showPool();
    this.time.addEvent({ delay: 1000, repeat: 9, callback: showPool });
  }

  /**
   * Player name (Roger, Dec 1): top bar, tap to change. Saved with your ghost runs so opponents see it.
   * Asked once on a device's first visit (Skip is fine: ghosts then show as "A player").
   */
  private startTutorial() {
    markTutorialSeen();
    session.run = newTutorialRun();
    session.battle = null;
    this.scene.start('shop');
  }

  /** First visit (no runs, never offered): suggest the tutorial. */
  private offerTutorial() {
    if (tutorialSeen() || loadRun() || loadPastRuns().length) return;
    const root = this.add.container(0, 0).setDepth(90);
    root.add(this.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0).setInteractive());
    const BW = W - 100, BH = 460, bx = 50, by = (H - BH) / 2;
    const g = this.add.graphics();
    g.fillStyle(0x221d36, 1).fillRoundedRect(bx, by, BW, BH, 22);
    g.lineStyle(3, 0xfde68a, 1).strokeRoundedRect(bx, by, BW, BH, 22);
    root.add(g);
    root.add(text(this, W / 2, by + 70, '🎒', 70).setOrigin(0.5));
    root.add(text(this, W / 2, by + 150, 'New here?', 38, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5));
    root.add(text(this, W / 2, by + 205, 'Learn by playing: 3 quick practice rounds.', 21, '#c9c2e6', { align: 'center', wordWrap: { width: BW - 60 } }).setOrigin(0.5));
    root.add(button(this, W / 2, by + BH - 150, BW - 80, 80, '🎓 Play the tutorial', () => { root.destroy(); this.startTutorial(); }, { size: 28, fill: 0x166534 }));
    root.add(button(this, W / 2, by + BH - 60, BW - 80, 56, 'Skip, I know how to play', () => { markTutorialSeen(); root.destroy(); }, { size: 20 }));
  }

  private nameChip() {
    const label = () => `👤 ${getPlayerName() || 'Set your name'} ✏️`;
    const chip = button(this, 280, 44, 290, 50, label(), () => edit(false), { size: 19 });
    const fit = () => {
      chip.label.setText(label());
      if (chip.label.width > 270) chip.label.setScale(270 / chip.label.width); else chip.label.setScale(1);
    };
    const edit = async (first: boolean) => {
      const before = playableChampions().length;
      await askPlayerName({ first });
      if (!chip.scene) return;
      // A dev code (un)locked a champion: redraw the picker.
      if (playableChampions().length !== before) this.scene.restart();
      else fit();
    };
    fit();
    // First visit: the name first, then the tutorial offer.
    if (shouldAskName()) void edit(true).then(() => { if (chip.scene) this.offerTutorial(); });
    else this.offerTutorial();
  }

  /** One line of your lifetime stats with a champion, for the champion panel. */
  private statsText(id: string, short: string): string {
    const cs = champStats(this.stats, id);
    if (!cs.runs) return `📊 No finished runs with ${short} yet`;
    const fights = cs.fightWins + cs.fightLosses;
    const pct = fights ? Math.round((cs.fightWins / fights) * 100) : 0;
    const runs = `${cs.runs} ${cs.runs === 1 ? 'run' : 'runs'}`;
    // 10-win runs if you have any, otherwise your best run so far (Roger, Dec 2).
    const top = cs.perfectRuns ? `🏆 ${cs.perfectRuns}× 10-win ${cs.perfectRuns === 1 ? 'run' : 'runs'}` : `best run ${cs.bestRun} ${cs.bestRun === 1 ? 'win' : 'wins'}`;
    return `📊 ${cs.fightWins}–${cs.fightLosses} fights (${pct}%) · ${runs} · avg ${avgWins(cs).toFixed(1)} wins/run · ${top}`;
  }

  /**
   * Overall streak (Roger, Dec 2): 10-win runs in a row with any champion, top centre of the home screen.
   * Not the in-run 🔥 fight streak, which lives on the shop and battle screens.
   */
  private streakChip() {
    const { streak, bestStreak } = this.stats;
    const w = 300, h = 58, x = W / 2 - w / 2, y = 120 - h / 2;
    const [fill, line] = streak > 0 ? streakColors(streak) : [C.panel, C.panelLine];
    const g = this.add.graphics();
    g.fillStyle(fill, 1).fillRoundedRect(x, y, w, h, 16);
    g.lineStyle(2, line, 1).strokeRoundedRect(x, y, w, h, 16);
    text(this, W / 2, 120 - 11, `🏆 10-win streak: ${streak}`, 20, streak > 0 ? '#ffffff' : '#e7e2f7', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 120 + 14, bestStreak > 0 ? `best ${bestStreak} in a row` : 'win 10 fights in a run to start one', 14, streak > 0 ? '#fff7ed' : '#a59fc0').setOrigin(0.5);
  }

  /**
   * Run buttons under the champion panel: 20px below it, 16px apart. A long champion panel plus
   * Continue run would push the last button onto the ghost-pool line, so the gaps shrink (to 6px)
   * and, if that is still not enough, the buttons shrink a little (to 75%) to fit.
   */
  private layoutRunButtons() {
    const n = this.runButtons.length;
    const full = this.runButtons.reduce((a, b) => a + b.height, 0);
    const room = H - 52 - this.panelBottom;
    const scale = Math.max(0.75, Math.min(1, (room - 6 * n) / full));
    const hs = this.runButtons.map((b) => b.height * scale);
    const k = Math.max(6 / 16, Math.min(1, (room - full * scale) / (20 + 16 * (n - 1))));
    let y = this.panelBottom + 20 * k;
    this.runButtons.forEach((b, i) => {
      b.setScale(scale).setY(y + hs[i] / 2);
      y += hs[i] + 16 * k;
    });
  }

  private pick(id: string) {
    this.picked = id;
    try { localStorage.setItem(PICK_KEY, id); } catch { /* ignore */ }
    this.champs.forEach((c, i) => {
      const g = this.cards[i];
      const [x, y, w, h] = g.getData('rect') as number[];
      const on = c.id === id;
      g.clear();
      g.fillStyle(on ? 0x2a2440 : C.panel, 1).fillRoundedRect(x, y, w, h, 18);
      g.lineStyle(on ? 4 : 2, on ? C.accent : 0x3d3560, 1).strokeRoundedRect(x, y, w, h, 18);
    });
    this.detail?.destroy();
    const c = this.champs.find((ch) => ch.id === id)!;
    const root = this.add.container(0, 0);
    this.detail = root;
    const g = this.add.graphics();
    // Panel height is set once the text below is laid out.
    root.add(g);
    root.add(champIcon(this, 92, 501, c.id, 46).root);
    root.add(text(this, 126, 484, `${c.name}, ${c.title}`, 28, '#f3efe0', { fontStyle: 'bold' }));
    const starter = c.starter.map((s) => ITEM_BY_ID[s]?.name ?? s).join(' and ');
    const reach = c.auto?.orbit ? (c.auto.orbit.look === 'boulder' ? 'swinging boulder' : 'spinning sword') : c.body.attackRange >= 200 ? 'long range' : 'melee range';
    const sub = text(this, 70, 526, `${c.role} · ${c.baseHp} HP · ${reach} · starts with ${starter}`, 18, hex(C.accent), { wordWrap: { width: W - 140 } });
    root.add(sub);
    const statsLine = text(this, 70, 526 + sub.height + 10, this.statsText(c.id, c.name.split(' ')[0]), 17, '#c7f9d4', { wordWrap: { width: W - 140 } });
    root.add(statsLine);
    const kit = text(this, 70, statsLine.y + statsLine.height + 14,
      `Passive: ${c.passive}\n\nA1 · ${c.skills[0].desc}\n\nA2 · ${c.skills[1].desc}\n\nUlt · ${c.ultimate}`,
      15, '#e7e2f7', { wordWrap: { width: W - 140 }, lineSpacing: 1 });
    root.add(kit);
    // Recommended stats and signature item: tap for the full tooltip.
    const ry = kit.y + kit.height + 14, rh = 50;
    const rg = this.add.graphics();
    rg.fillStyle(0x3b2f14, 1).fillRoundedRect(60, ry, W - 120, rh, 12);
    rg.lineStyle(2, C.gold, 1).strokeRoundedRect(60, ry, W - 120, rh, 12);
    root.add(rg);
    root.add(text(this, 76, ry + rh / 2, `⭐ ${buildSummary(c.id)}`, 16, '#fde68a', { fontStyle: 'bold', wordWrap: { width: W - 260 } }).setOrigin(0, 0.5));
    root.add(text(this, W - 76, ry + rh / 2, 'Build ›', 16, '#f3efe0').setOrigin(1, 0.5));
    root.add(this.add.zone(60, ry, W - 120, rh).setOrigin(0).setInteractive({ useHandCursor: true })
      .on('pointerup', () => { sfx.play('click'); showBuildInfo(this, c); }));
    this.panelBottom = Math.max(900, ry + rh + 18);
    g.fillStyle(C.panel, 1).fillRoundedRect(40, 460, W - 80, this.panelBottom - 460, 20);
    // Run buttons (76 tall), then the shorter tutorial button.
    this.layoutRunButtons();
  }
}

