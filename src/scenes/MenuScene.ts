import Phaser from 'phaser';
import { CHAMPION_LIST, ITEM_BY_ID } from '../data';
import { loadRun, newRun, saveRun } from '../game/run';
import { session } from '../game/session';
import { ghosts } from '../game/ghosts';
import { C, H, W, button, hex, text } from '../ui/theme';
import { volumeSlider } from '../ui/soundButton';
import { sfx } from '../audio/sfx';
import { champIcon } from '../ui/championView';

const PICK_KEY = 'backpack-battler:champion';

export class MenuScene extends Phaser.Scene {
  private picked = CHAMPION_LIST[0].id;
  private detail?: Phaser.GameObjects.Container;
  private cards: Phaser.GameObjects.Graphics[] = [];

  constructor() {
    super('menu');
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    try {
      const saved = localStorage.getItem(PICK_KEY);
      if (saved && CHAMPION_LIST.some((c) => c.id === saved)) this.picked = saved;
    } catch { /* storage blocked: keep the default */ }
    text(this, W / 2, 120, '🎒', 90).setOrigin(0.5);
    volumeSlider(this, W - 250, 44, 180);
    text(this, W / 2, 222, 'Backpack Battler', 56, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 278, 'Core prototype · pick your champion', 22, '#a59fc0').setOrigin(0.5);

    // Champion cards side by side.
    const n = CHAMPION_LIST.length, gap = 16, cw = (W - 80 - gap * (n - 1)) / n, cy = 320, ch = 120;
    this.cards = CHAMPION_LIST.map((c, i) => {
      const x = 40 + i * (cw + gap);
      const g = this.add.graphics();
      // Icon on top, short name and role below, so four or more cards still fit across.
      champIcon(this, x + cw / 2, cy + 34, c.id, 58);
      text(this, x + cw / 2, cy + 76, c.name.split(' ')[0], 20, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
      text(this, x + cw / 2, cy + 102, c.role, 15, hex(C.accent)).setOrigin(0.5);
      this.add.zone(x, cy, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', () => { sfx.play('click'); this.pick(c.id); });
      g.setData('rect', [x, cy, cw, ch]);
      return g;
    });
    this.pick(this.picked);

    const saved = loadRun();
    let y = 990;
    if (saved) {
      const sc = CHAMPION_LIST.find((c) => c.id === saved.championId);
      button(this, W / 2, y, 500, 86, `Continue run (${sc?.name ?? 'Brakka'}, round ${saved.round})`, () => {
        session.run = saved;
        this.scene.start('shop');
      }, { size: 26, fill: 0x166534 });
      y += 110;
    }
    button(this, W / 2, y, 500, 86, 'New run', () => {
      session.run = newRun(undefined, this.picked);
      saveRun(session.run);
      this.scene.start('shop');
    }, { size: 30, fill: saved ? C.button : 0x166534 });

    text(this, W / 2, H - 40, 'Placeholder art · numbers will change in playtesting', 16, '#6b6585').setOrigin(0.5);
    // Async PvP pool: other players' recorded runs you can be matched against.
    const poolText = text(this, W / 2, H - 70, '', 16, '#a59fc0').setOrigin(0.5);
    const showPool = () => {
      const where = ghosts.kind === 'shared' ? 'shared with everyone on this page' : ghosts.kind === 'local' ? 'on this device only' : '';
      poolText.setText(ghosts.loaded
        ? `👻 ${ghosts.size} recorded ${ghosts.size === 1 ? 'run' : 'runs'} to fight (${where}) · 🤖 bots fill the gaps`
        : '👻 Loading recorded player runs…');
    };
    showPool();
    this.time.addEvent({ delay: 1000, repeat: 9, callback: showPool });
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
    g.fillStyle(C.panel, 1).fillRoundedRect(40, 460, W - 80, 490, 20);
    root.add(g);
    root.add(champIcon(this, 92, 501, c.id, 46).root);
    root.add(text(this, 126, 484, `${c.name}, ${c.title}`, 28, '#f3efe0', { fontStyle: 'bold' }));
    const starter = c.starter.map((s) => ITEM_BY_ID[s]?.name ?? s).join(' and ');
    const reach = c.body.attackRange >= 200 ? 'long range' : 'melee range';
    const sub = text(this, 70, 526, `${c.role} · ${c.baseHp} HP · ${reach} · starts with ${starter}`, 18, hex(C.accent), { wordWrap: { width: W - 140 } });
    root.add(sub);
    root.add(text(this, 70, 526 + sub.height + 16,
      `Passive: ${c.passive}\n\nQ · ${c.skills[0].desc}\n\nW · ${c.skills[1].desc}\n\nR · ${c.ultimate}`,
      17, '#e7e2f7', { wordWrap: { width: W - 140 }, lineSpacing: 3 }));
    root.add(text(this, 70, 900, 'Win 10 battles before you lose 5 lives. Drag a recipe part onto its partner to combine them.', 16, '#a59fc0', { wordWrap: { width: W - 140 } }));
  }
}
