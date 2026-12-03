import Phaser from 'phaser';
import { CHAMPION_LIST, ITEM_BY_ID } from '../data';
import { loadChallengeRun, loadRun, newRun, newTutorialRun, saveRun } from '../game/run';
import { accounts } from '../game/accounts';
import { openAccountPanel } from '../ui/accountPanel';
import { startChallenge } from '../ui/challengeFlow';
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
import { sharedRunFromUrl } from '../game/shareRun';

/** A run opened from a share link (`?r=`) is shown once, before the menu, on the first visit. */
let sharedPending = sharedRunFromUrl();

const PICK_KEY = 'backpack-battler:champion';
/** A challenge link opens once per page load, not every time the menu shows. */
let challengeLinkHandled = false;
/** Test runs (Roger): `?legendary` in the URL starts new runs with the champion's Legendary in storage (never recorded as a ghost). */
const TEST_LEGENDARY = import.meta.env.VITE_LEGENDARY_TEST === '1' || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('legendary'));

export class MenuScene extends Phaser.Scene {
  private picked = CHAMPION_LIST[0].id;
  private detail?: Phaser.GameObjects.Container;
  private cards: Phaser.GameObjects.Graphics[] = [];
  /** Run buttons sit just under the champion panel, whose height depends on the champion. */
  private runButtons: Phaser.GameObjects.Container[] = [];
  private panelBottom = 950;

  constructor() {
    super('menu');
  }

  create() {
    if (sharedPending) {
      const shared = sharedPending;
      sharedPending = null;
      this.scene.start('end', { shared });
      return;
    }
    this.cameras.main.setBackgroundColor(C.bg);
    try {
      const saved = localStorage.getItem(PICK_KEY);
      if (saved && CHAMPION_LIST.some((c) => c.id === saved)) this.picked = saved;
    } catch { /* storage blocked: keep the default */ }
    // A challenge run in progress takes the 🎒's place (its own save slot, beside a normal run).
    const challengeRun = loadChallengeRun();
    if (challengeRun?.challenge) {
      button(this, W / 2, 120, 300, 64, `🎯 ${challengeRun.challenge.ownerName} · round ${challengeRun.round}`, () => {
        session.run = challengeRun;
        session.battle = null;
        this.scene.start('shop');
      }, { size: 19, fill: 0x854d0e }).label.setWordWrapWidth(280);
    } else text(this, W / 2, 120, '🎒', 90).setOrigin(0.5);
    this.openChallengeLink();
    volumeSlider(this, W - 250, 44, 180);
    this.nameChip();
    // Past runs on this device (same screen as the end of a run, opened on the list).
    button(this, W - 100, 120, 170, 54, '📜 Past runs', () => this.scene.start('end', { browse: true }), { size: 20 });
    text(this, W / 2, 222, 'Backpack Battler', 56, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 278, 'Win 10 battles before you lose 5 lives · pick your champion', 22, '#a59fc0').setOrigin(0.5);

    // Champion cards side by side.
    const n = CHAMPION_LIST.length, gap = 16, cw = (W - 80 - gap * (n - 1)) / n, cy = 320, ch = 120;
    this.cards = CHAMPION_LIST.map((c, i) => {
      const x = 40 + i * (cw + gap);
      const g = this.add.graphics();
      // Icon on top, short name and role below, so four or more cards still fit across.
      champIcon(this, x + cw / 2, cy + 34, c.id, 58);
      text(this, x + cw / 2, cy + 76, c.name.split(' ')[0], 20, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
      const roleT = text(this, x + cw / 2, cy + 102, c.role, 15, hex(C.accent)).setOrigin(0.5);
      if (roleT.width > cw - 4) roleT.setScale((cw - 4) / roleT.width); // long roles (Weaponmaster) shrink to fit the card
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
    if (TEST_LEGENDARY) text(this, W / 2, H - 72, '🧪 Test mode: start with your Legendary + a Satchel · not saved as a ghost', 17, '#fbbf24').setOrigin(0.5);
    // Item index: every item's shape, price, effect and recipe (top left).
    button(this, 110, 120, 190, 54, '📚 Item index', () => this.scene.start('index'), { size: 20 });

    // Async PvP pool: other players' recorded runs you can be matched against.
    const poolText = text(this, W / 2, H - 34, '', 16, '#a59fc0').setOrigin(0.5);
    const showPool = () => {
      const where = ghosts.kind === 'shared' ? 'shared with everyone on this page' : ghosts.kind === 'supabase' ? 'from players online' : ghosts.kind === 'local' ? 'on this device only' : '';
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

  /** `?challenge=<player id>` (a shared challenge link): open that challenge once, then drop it from the URL. */
  private openChallengeLink() {
    if (challengeLinkHandled || typeof location === 'undefined') return;
    challengeLinkHandled = true;
    const params = new URLSearchParams(location.search);
    const id = params.get('challenge');
    if (!id) return;
    params.delete('challenge');
    try { history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash); } catch { /* sandboxed */ }
    markTutorialSeen(); // came to play a friend: don't interrupt with the tutorial offer
    void startChallenge(this, id);
  }

  /**
   * Name chip (Roger, Dec 1) and account (Roger, Dec 3): shows your account name (and challenges
   * waiting for you) or your device name; tap for the account screen.
   */
  private nameChip() {
    let account: string | null = null, waiting = 0;
    const label = () => account ? `👤 ${account}${waiting ? ` · 📬 ${waiting}` : ''}` : `👤 ${getPlayerName() || 'Set your name'} ✏️`;
    const chip = button(this, 280, 44, 290, 50, label(), () => void openAccountPanel({
      onPlay: (id) => startChallenge(this, id),
      onClose: () => void refresh(),
    }), { size: 19 });
    const fit = () => {
      if (!chip.scene) return;
      chip.label.setText(label());
      if (chip.label.width > 270) chip.label.setScale(270 / chip.label.width); else chip.label.setScale(1);
    };
    const refresh = async () => {
      try {
        const svc = await accounts();
        const me = svc ? await svc.me() : null;
        account = me && svc?.passwords ? me.username : null;
        waiting = me && svc?.sendByName ? (await svc.inbox()).length : 0;
      } catch { /* offline: keep the device name */ }
      fit();
    };
    const edit = async (first: boolean) => {
      await askPlayerName({ first });
      fit();
    };
    fit();
    void refresh();
    // First visit: the name first, then the tutorial offer.
    if (shouldAskName()) void edit(true).then(() => { if (chip.scene) this.offerTutorial(); });
    else this.offerTutorial();
  }

  private pick(id: string) {
    this.picked = id;
    try { localStorage.setItem(PICK_KEY, id); } catch { /* ignore */ }
    CHAMPION_LIST.forEach((c, i) => {
      const g = this.cards[i];
      const [x, y, w, h] = g.getData('rect') as number[];
      const on = c.id === id;
      g.clear();
      g.fillStyle(on ? 0x2a2440 : C.panel, 1).fillRoundedRect(x, y, w, h, 18);
      g.lineStyle(on ? 4 : 2, on ? C.accent : 0x3d3560, 1).strokeRoundedRect(x, y, w, h, 18);
    });
    this.detail?.destroy();
    const c = CHAMPION_LIST.find((ch) => ch.id === id)!;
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
    const kit = text(this, 70, 526 + sub.height + 16,
      `Passive: ${c.passive}\n\nQ · ${c.skills[0].desc}\n\nW · ${c.skills[1].desc}\n\nR · ${c.ultimate}`,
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
    this.runButtons.forEach((b, i) => b.setY(this.panelBottom + 58 + i * 92 - (i === this.runButtons.length - 1 ? 8 : 0)));
  }
}

