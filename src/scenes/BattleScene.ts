import Phaser from 'phaser';
import { CHAMPIONS, ITEM_BY_ID, getDef, isConsumable, type ChampionDef } from '../data';
import { BOARD_H, BOARD_W, size, type Board } from '../game/grid';
import { drawItem } from '../ui/itemView';
import { artKey } from '../ui/artTextures';
import { SKILL_ICON, scalingTag, showSkillInfo, ultTrigger } from '../ui/skillInfo';
import { applyResult, isOver, runWon, saveRun, winStreak, type BattleSetup } from '../game/run';
import { BOSS_LOSS_LIVES, BOSS_ROUNDS, GAUNTLET_ROUNDS, isGauntlet } from '../game/gauntlet';
import { FIGHT_TIPS, tutorialOver } from '../game/tutorial';
import { streakBadge } from '../ui/streakBadge';
import { session } from '../game/session';
import { reviewStats } from '../game/matchLog';
import { ARENA, TICK, computeStats, hasteMult, type BattleEvent, type Side, type Snapshot } from '../sim/combat';
import { C, H, W, button, fitText, floatText, hex, text } from '../ui/theme';
import { CRIT_GLOW, DMG_COLOR, damageKind } from '../ui/damageColors';
import { sfx, voice, type Sfx } from '../audio/sfx';
import { soundButton } from '../ui/soundButton';
import { ULT_VOICE } from '../data/voiceLines';
import { champIcon, type ChampIcon } from '../ui/championView';
import { DAMAGE_TEXT, damageBadge, damageTip } from '../ui/damageBadge';
import { damageProfile } from '../sim/damageProfile';

// Arena on screen
const AX = 40;
const AY = 262;
const AS = 640 / ARENA.w; // arena units -> pixels
const SIDE_COLOR = [0x3b82f6, 0xef4444] as const; // you, enemy
/** Gauntlet bosses' area skills are drawn as a wave in their own colour (frost, steam, fire, grave magic). */
const BOSS_TINT: Record<string, number> = { morwen: 0x7ff0ff, colossus: 0xe5e7eb, vyraxis: 0xff7a1a, hollowking: 0x8b5cf6 };

interface Bars {
  g: Phaser.GameObjects.Graphics;
  hpText: Phaser.GameObjects.Text;
  statText: Phaser.GameObjects.Text;
  y: number;
}

interface SkillTiles {
  g: Phaser.GameObjects.Graphics;
  cdText: [Phaser.GameObjects.Text, Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  y: number;
}

/** Ability tiles under the arena: slot 0 Q, 1 W, 2 R (ultimate), 3 basic attack (first in the row). */
const ATTACK = 3;
const tileX = (slot: number) => (slot === ATTACK ? 150 : 250 + slot * 100);
const TILE_W = 80;
/** Finishing blow: the last SLOWMO_SIM seconds of fight time play at SLOWMO_RATE (whatever the speed setting), then the loser's death animation. */
const SLOWMO_SIM = 0.45;
const SLOWMO_RATE = 0.4;
const DEATH_MS = 650;

export class BattleScene extends Phaser.Scene {
  private elapsed = 0;
  private speed = 1;
  private nextEvent = 0;
  private done = false;
  /** In slow motion toward the killing blow, then playing the loser's death animation. */
  private slowmo = false;
  private dying = false;
  private paused = false;
  private peek?: Phaser.GameObjects.Container;
  private bars: Bars[] = [];
  private tiles: SkillTiles[] = [];
  private balls: Phaser.GameObjects.Container[] = [];
  private shieldRing: Phaser.GameObjects.Graphics[] = [];
  /** Ball parts per side, redrawn when the body radius changes (Pebble's Growth). */
  private ballParts: { aura: Phaser.GameObjects.Graphics; body: Phaser.GameObjects.Graphics; icon: ChampIcon; r: number }[] = [];
  private ultCount: [number, number] = [0, 0];
  /** Taunt (Brakka's ultimate): when each side's taunt on the enemy ends, and the chain drawn between them. */
  private tauntEnd: [number, number] = [-1, -1];
  private chain?: Phaser.GameObjects.Graphics;
  private clock!: Phaser.GameObjects.Text;
  private frame!: Phaser.GameObjects.Graphics;
  private speedBtn!: ReturnType<typeof button>;
  /** Champion per side: [you, enemy]. */
  private champs: [ChampionDef, ChampionDef] = [CHAMPIONS.brakka, CHAMPIONS.brakka];
  /** Projectiles in flight (star bolts, Arcane Lance, Starfall). */
  private projG!: Phaser.GameObjects.Graphics;
  /** Stonewall boulders (Pebble), drawn from the snapshots under the balls. */
  private rockG!: Phaser.GameObjects.Graphics;
  private galaxyStarR?: number;
  /** Orbiting weapons (Brakka's sword, Pebble's boulder), drawn just under the balls. */
  private wpnG!: Phaser.GameObjects.Graphics;
  /** Last snapshot checked for wall and ball-to-ball bounces (sound only). */
  private bounceSnap = 0;
  /** The one ability whose range is shown on the arena (tap its tile; tap it again or anywhere else to hide). */
  private rangeSel?: { side: Side; slot: number };
  private rangeG!: Phaser.GameObjects.Graphics;
  private rangeLabel!: Phaser.GameObjects.Text;
  private infoBtn!: Phaser.GameObjects.Container;

  constructor() {
    super('battle');
  }

  create() {
    this.cameras.main.setBackgroundColor(0x0e0c16);
    const run = session.run!;
    const battle = session.battle!;
    this.elapsed = 0;
    this.nextEvent = 0;
    this.done = false;
    this.slowmo = false;
    this.dying = false;
    this.tweens.timeScale = 1;
    this.paused = false;
    this.peek = undefined;
    this.ultCount = [0, 0];
    this.tauntEnd = [-1, -1];
    this.chain = undefined;
    this.bounceSnap = 0;
    this.rangeSel = undefined;
    this.events.once('shutdown', () => voice.stop());
    const ids = battle.champions ?? [run.championId, 'brakka'];
    this.champs = [CHAMPIONS[ids[0]] ?? CHAMPIONS.brakka, CHAMPIONS[ids[1]] ?? CHAMPIONS.brakka];
    voice.preload(this.champs.flatMap((c) => ULT_VOICE[c.id]?.lines ?? []));

    const roundT = text(this, W / 2, 26, isGauntlet(run) ? `Round ${run.round}/${GAUNTLET_ROUNDS}` : `Round ${run.round}`, 24, '#a59fc0', { fontStyle: 'bold' }).setOrigin(0.5);
    // Win streak going into this fight (Roger: fights won in a row this run).
    streakBadge(this, W / 2 + roundT.width / 2 + 12, 26, winStreak(run), { size: 18 });
    // Who the opponent is: another player's recorded board (async PvP) or a generated bot.
    text(this, 30, 26, opponentTag(battle), 18, battle.enemySource === 'boss' ? '#fde68a' : battle.enemySource === 'ghost' ? '#c4b5fd' : '#6b6585', { fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.clock = text(this, W - 30, 26, '0.0s', 22, '#a59fc0').setOrigin(1, 0.5);
    // Enemy on top, you below (same order as the skill rows under the arena).
    this.bars = [this.makeBars('You', 150, 0), this.makeBars(battle.enemyName, 64, 1)];
    this.drawArena();
    this.rockG = this.add.graphics().setDepth(3);
    this.rangeG = this.add.graphics().setDepth(4);
    this.rangeLabel = text(this, 0, 0, '', 18, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 5, align: 'center' }).setOrigin(0.5).setDepth(16).setVisible(false);
    this.wpnG = this.add.graphics().setDepth(9);
    this.balls = [0, 1].map((s) => this.makeBall(s as Side));
    this.projG = this.add.graphics().setDepth(15);
    // Keep the reach circles inside the arena.
    const clip = this.make.graphics({}, false).fillStyle(0xffffff).fillRect(AX, AY, ARENA.w * AS, ARENA.h * AS);
    const mask = clip.createGeometryMask();
    this.balls.forEach((b) => b.setMask(mask));
    this.rangeG.setMask(mask);
    this.tiles = [this.makeTiles('You', 930, 0), this.makeTiles(battle.enemyName, 1032, 1)];

    this.speedBtn = button(this, 150, H - 56, 200, 70, `Speed ${this.speed}x`, () => {
      this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
      this.speedBtn.label.setText(`Speed ${this.speed}x`);
    }, { size: 24 });
    button(this, W - 150, H - 56, 200, 70, 'Skip ⏭', () => this.finish(), { size: 24 });
    soundButton(this, W / 2, H - 56, 80, 70);
    // Tutorial: one line about what to watch.
    const tip = run.tutorial ? FIGHT_TIPS[run.round] : undefined;
    if (tip) text(this, W / 2, H - 128, `🎓 ${tip}`, 19, '#fde68a', { fontStyle: 'bold', backgroundColor: '#3a2d0a', padding: { x: 14, y: 7 } }).setOrigin(0.5).setDepth(20);
    this.infoBtn = this.makeInfoButton();
    // Tapping anywhere other than an ability tile (or the Details button) hides the range.
    this.input.on('pointerup', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      // The tap on "Next round" also lands here after the fight is cleared: nothing left to redraw.
      if (!session.battle) return;
      if (!over.some((o) => o.getData('keepRange'))) this.selectRange(undefined);
    });
    this.drawState();
  }

  // ---------- layout ----------

  private makeBars(name: string, y: number, side: Side): Bars {
    const g = this.add.graphics();
    g.fillStyle(SIDE_COLOR[side], 1).fillCircle(56, y + 22, 34);
    g.lineStyle(3, 0xffffff, 0.8).strokeCircle(56, y + 22, 34);
    champIcon(this, 56, y + 22, this.champs[side].id, 64);
    // Tap the portrait (or the bag badge) to look inside this fighter's backpack.
    const badge = this.add.graphics();
    badge.fillStyle(0x2a2440, 1).fillCircle(84, y + 46, 15).lineStyle(2, 0xc8a24a, 1).strokeCircle(84, y + 46, 15);
    text(this, 84, y + 46, '🎒', 17).setOrigin(0.5);
    this.add.zone(14, y - 16, 90, 80).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', () => this.showBackpack(side));
    const nameT = text(this, 104, y - 14, this.champs[side].boss ? name : `${name} · ${this.champs[side].name}`, 18, '#f3efe0', { fontStyle: 'bold' });
    // Opponent only: mostly physical or magic damage (Roger, Dec 2). Tap for the split.
    if (side === 1 && session.battle?.enemyBoard) this.damageIcon(nameT.x + nameT.width + 16, nameT.y + nameT.height / 2);
    const hpText = text(this, W - 30, y - 14, '', 18, '#f3efe0', { fontStyle: 'bold' }).setOrigin(1, 0);
    const statText = text(this, 104, y + 46, '', 15, '#a59fc0');
    return { g: this.add.graphics(), hpText, statText, y };
  }

  private damageIcon(x: number, y: number) {
    const p = damageProfile(this.champs[1].id, session.battle!.enemyBoard, session.run!.round);
    damageBadge(this, x, y, p, 11);
    let tip: Phaser.GameObjects.Text | undefined;
    this.add.zone(x - 20, y - 20, 40, 40).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', () => {
      tip?.destroy();
      const t = text(this, x - 12, y + 18, damageTip(p), 16, DAMAGE_TEXT[p.kind], { backgroundColor: '#14121c', padding: { x: 10, y: 6 } }).setDepth(60);
      if (t.x + t.width > W - 12) t.setX(W - 12 - t.width);
      tip = t;
      this.time.delayedCall(2500, () => t.destroy());
    });
  }

  private drawArena() {
    const g = this.add.graphics();
    const w = ARENA.w * AS, h = ARENA.h * AS, c = 34;
    const oct = (inset: number) => [
      new Phaser.Math.Vector2(AX + c + inset * 0.4, AY + inset), new Phaser.Math.Vector2(AX + w - c - inset * 0.4, AY + inset),
      new Phaser.Math.Vector2(AX + w - inset, AY + c + inset * 0.4), new Phaser.Math.Vector2(AX + w - inset, AY + h - c - inset * 0.4),
      new Phaser.Math.Vector2(AX + w - c - inset * 0.4, AY + h - inset), new Phaser.Math.Vector2(AX + c + inset * 0.4, AY + h - inset),
      new Phaser.Math.Vector2(AX + inset, AY + h - c - inset * 0.4), new Phaser.Math.Vector2(AX + inset, AY + c + inset * 0.4),
    ];
    g.fillStyle(0xc8a24a, 1).fillPoints(oct(-12), true);
    g.fillStyle(0x6b5320, 1).fillPoints(oct(-6), true);
    g.fillStyle(0x1d4a6e, 1).fillPoints(oct(0), true);
    // dark vignette toward the middle
    for (let i = 0; i < 8; i++) g.fillStyle(0x0b1220, 0.12).fillCircle(AX + w / 2, AY + h / 2, (w / 2) * (1 - i * 0.09));
    this.frame = this.add.graphics();
  }

  private makeBall(side: Side): Phaser.GameObjects.Container {
    const champ = this.champs[side];
    const c = this.add.container(0, 0).setDepth(10);
    const aura = this.add.graphics();
    const body = this.add.graphics();
    const icon = champIcon(this, 0, 0, champ.id, 20);
    c.add([aura, body, icon.root]);
    this.ballParts[side] = { aura, body, icon, r: 0 };
    this.sizeBall(side, champ.body.radius);
    const ring = this.add.graphics().setDepth(11);
    this.shieldRing[side] = ring;
    return c;
  }

  /** Current body radius in arena units (grows for Pebble). */
  private rad(side: Side) {
    return this.ballParts[side]?.r || this.champs[side].body.radius;
  }

  /** Draw a ball at body radius `radius` (arena units): body and icon. */
  private sizeBall(side: Side, radius: number) {
    const parts = this.ballParts[side];
    if (Math.abs(parts.r - radius) < 0.05) return;
    parts.r = radius;
    const r = radius * AS;
    // No always-on reach ring: tap an ability tile to see its range (drawRange).
    parts.aura.clear();
    parts.body.clear();
    parts.body.fillStyle(0x15121f, 1).fillCircle(0, 0, r);
    parts.body.lineStyle(5, SIDE_COLOR[side], 1).strokeCircle(0, 0, r);
    // Gauntlet bosses: a gold rim, so they read as bosses at a glance.
    if (this.champs[side].boss) parts.body.lineStyle(3, 0xfde68a, 1).strokeCircle(0, 0, r + 4);
    parts.icon.setSize(r * 2 - 4);
  }

  private makeTiles(name: string, y: number, side: Side): SkillTiles {
    if (side === 0) text(this, 40, y + 58, 'tap to see\nits range', 12, '#6b6585');
    fitText(text(this, 40, y + 30, name, 18, hex(SIDE_COLOR[side]), { fontStyle: 'bold' }).setOrigin(0, 0.5), tileX(ATTACK) - 48);
    const labels = ['Q', 'W', 'R'];
    const champ = this.champs[side];
    const icons = [SKILL_ICON[champ.skills[0].fx], SKILL_ICON[champ.skills[1].fx], champ.ult.icon];
    const g = this.add.graphics();
    const tap = (slot: number) => () => {
      const cur = this.rangeSel;
      this.selectRange(cur && cur.side === side && cur.slot === slot ? undefined : { side, slot });
    };
    // Basic attack tile, first in the row.
    const ax = tileX(ATTACK);
    text(this, ax + 40, y + 30, champ.auto?.orbit ? ({ boulder: '🪨', gears: '⚙️', tail: '🐉', sword: '🗡️' } as const)[champ.auto.orbit.look ?? 'sword'] : champ.auto?.projectile ? '🎯' : champ.auto?.look === 'dagger' ? '🔪' : '⚔️', 30).setOrigin(0.5);
    text(this, ax + 40, y + 74, 'Attack', 13, '#a59fc0').setOrigin(0.5);
    this.add.zone(ax - 8, y - 6, 96, 96).setOrigin(0).setData('keepRange', true).setInteractive({ useHandCursor: true }).on('pointerup', tap(ATTACK));
    const cdText = [0, 1, 2].map((i) => {
      const x = tileX(i);
      text(this, x + 40, y + 30, icons[i], 34).setOrigin(0.5);
      text(this, x + 40, y + 74, i < 2 ? `${labels[i]} · ${champ.skills[i].cost}💧` : ultTrigger(champ), 13, '#a59fc0').setOrigin(0.5);
      text(this, x + 40, y + 90, scalingTag(champ, i), 12, '#fde68a').setOrigin(0.5);
      this.add.zone(x - 8, y - 6, 96, 96).setOrigin(0).setData('keepRange', true).setInteractive({ useHandCursor: true }).on('pointerup', tap(i));
      return text(this, x + 40, y + 30, '', 30, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 5 }).setOrigin(0.5).setDepth(5);
    }) as SkillTiles['cdText'];
    return { g, cdText, y };
  }

  // ---------- per-frame drawing ----------

  /** Snapshot interpolated at the current time. */
  private stateAt(): { s: Snapshot; pos: [number, number][]; wpn: (number | null)[] } {
    const snaps = session.battle!.result.snapshots;
    const f = this.elapsed / TICK;
    const i = Math.min(snaps.length - 1, Math.floor(f + 1e-6));
    const j = Math.min(snaps.length - 1, i + 1);
    const k = Math.min(1, Math.max(0, f - i));
    const a = snaps[i], b = snaps[j];
    const pos = [0, 1].map((sd) => [a.pos[sd][0] + (b.pos[sd][0] - a.pos[sd][0]) * k, a.pos[sd][1] + (b.pos[sd][1] - a.pos[sd][1]) * k]) as [number, number][];
    const wpn = [0, 1].map((sd) => {
      const w0 = a.wpn?.[sd], w1 = b.wpn?.[sd];
      return w0 == null ? null : w0 + ((w1 ?? w0) - w0) * k;
    });
    return { s: a, pos, wpn };
  }

  private screen(p: [number, number]) {
    return { x: AX + p[0] * AS, y: AY + p[1] * AS };
  }

  private drawState() {
    const { s, pos, wpn } = this.stateAt();
    for (const side of [0, 1] as Side[]) {
      const b = this.bars[side];
      const x0 = 104, bw = W - 30 - x0, y = b.y + 10;
      const frac = Math.max(0, s.hp[side] / s.maxHp[side]);
      b.g.clear();
      b.g.fillStyle(0x3b1a1a, 1).fillRoundedRect(x0, y, bw, 24, 8);
      b.g.fillStyle(C.hp, 1).fillRoundedRect(x0, y, Math.max(0.001, bw * frac), 24, 8);
      // tick marks every 50 HP, like hearts
      b.g.fillStyle(0x0e0c16, 0.6);
      for (let hp = 50; hp < s.maxHp[side]; hp += 50) b.g.fillRect(x0 + (bw * hp) / s.maxHp[side] - 1, y, 2, 24);
      if (s.shield[side] > 0) b.g.fillStyle(C.shield, 0.85).fillRoundedRect(x0, y + 18, bw * Math.min(1, s.shield[side] / s.maxHp[side]), 6, 3);
      b.g.fillStyle(0x1e2a4a, 1).fillRoundedRect(x0, y + 28, bw, 8, 4);
      b.g.fillStyle(0x60a5fa, 1).fillRoundedRect(x0, y + 28, Math.max(0.001, (bw * s.mana[side]) / this.champs[side].mana.max), 8, 4);
      b.hpText.setText(`${s.hp[side]} / ${s.maxHp[side]}`);
      b.statText.setText(`🛡️ ${s.armor[side]}   🧿 ${s.mr[side]}   🔷 ${s.shield[side]}   💧 ${s.mana[side]}`);

      const p = this.screen(pos[side]);
      this.balls[side].setPosition(p.x, p.y);
      this.sizeBall(side, s.size?.[side] ?? this.champs[side].body.radius);
      const ring = this.shieldRing[side];
      ring.clear();
      if (s.shield[side] > 0) ring.lineStyle(4, C.shield, 0.9).strokeCircle(p.x, p.y, this.rad(side) * AS + 6);

      const t = this.tiles[side];
      t.g.clear();
      t.g.fillStyle(0x2a2440, 1).fillRoundedRect(tileX(ATTACK), t.y, TILE_W, 60, 10);
      t.g.lineStyle(2, SIDE_COLOR[side], 1).strokeRoundedRect(tileX(ATTACK), t.y, TILE_W, 60, 10);
      [0, 1, 2].forEach((i) => {
        const x = tileX(i);
        const cd = i < 2 ? s.cd[side][i] : 0;
        const off = i < 2 && cd > 0;
        t.g.fillStyle(off ? 0x1b1828 : 0x2a2440, 1).fillRoundedRect(x, t.y, 80, 60, 10);
        if (i === 2) {
          // Ultimate charge fills the tile from the bottom as mana is spent on skills.
          const ch = s.ult?.[side] ?? 0;
          if (ch > 0) t.g.fillStyle(0xc8a24a, 0.55).fillRect(x + 2, t.y + 58 - 56 * ch, 76, 56 * ch);
          t.g.fillStyle(0x0e0c16, 0.9).fillRect(x + 6, t.y + 52, 68, 4);
          t.g.fillStyle(0xfde68a, 1).fillRect(x + 6, t.y + 52, 68 * ch, 4);
        }
        t.g.lineStyle(2, off ? 0x3d3560 : i === 2 ? 0xc8a24a : SIDE_COLOR[side], 1).strokeRoundedRect(x, t.y, 80, 60, 10);
        t.cdText[i].setText(i < 2 ? (cd > 0 ? String(Math.ceil(cd)) : '') : this.ultCount[side] ? `×${this.ultCount[side]}` : '');
      });
      const sel = this.rangeSel;
      if (sel?.side === side) t.g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(tileX(sel.slot) - 4, t.y - 4, TILE_W + 8, 68, 12);
    }
    this.drawRange(pos);
    this.drawChain(pos);
    this.drawWeapons(pos, wpn);
    this.clock.setText(`${s.t.toFixed(1)}s`);
    this.drawProjectiles();
    this.drawRocks();
    this.drawTraps();
    this.drawMines();
    this.drawBossStuff();
    this.drawBlades();
  }

  /**
   * Varrie's blades: small swords stuck point-down in the floor (tilted a little, a shadow at the base), in the owner's colour at
   * the hilt. During Blade Recall they fly back to him point first, with a bright streak behind them.
   */
  private drawBlades() {
    const snaps = session.battle!.result.snapshots;
    const f = this.elapsed / TICK;
    const i = Math.min(snaps.length - 1, Math.floor(f + 1e-6));
    const j = Math.min(snaps.length - 1, i + 1);
    const k = Math.min(1, Math.max(0, f - i));
    const bs = snaps[i].blades;
    if (!bs) return;
    const next = new Map((snaps[j].blades ?? []).map((b) => [b[4], b]));
    const g = this.rockG;
    for (const [bx, by, side, flying, id] of bs) {
      const nb = next.get(id);
      const x = nb ? bx + (nb[0] - bx) * k : bx, y = nb ? by + (nb[1] - by) * k : by;
      const p = this.screen([x, y]);
      const col = SIDE_COLOR[side as Side];
      if (flying) {
        const o = this.ballPos(side as Side);
        const ang = Math.atan2(o.y - p.y, o.x - p.x);
        const c = Math.cos(ang), sn = Math.sin(ang);
        g.lineStyle(10, 0xe2e8f0, 0.18).lineBetween(p.x - c * 70, p.y - sn * 70, p.x, p.y);
        g.lineStyle(3, 0xffffff, 0.5).lineBetween(p.x - c * 46, p.y - sn * 46, p.x, p.y);
        this.drawBlade(g, p.x, p.y, ang, 48, col, 1);
      } else {
        // Stuck in the ground: tip down, tilted by its id so a cluster doesn't look stamped.
        const tilt = ((id * 37) % 40 - 20) * (Math.PI / 180);
        g.fillStyle(0x000000, 0.28).fillEllipse(p.x, p.y + 2, 28, 9);
        this.drawBlade(g, p.x, p.y + 2, Math.PI / 2 + tilt, 46, col, 0.95, 0.55);
      }
    }
  }

  /** A short sword with its tip at (x, y) pointing along `ang`; `show` is how much of it is above ground (stuck blades). */
  private drawBlade(g: Phaser.GameObjects.Graphics, x: number, y: number, ang: number, len: number, hilt: number, alpha: number, show = 1) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const at = (along: number, side: number) => ({ x: x + c * along - s * side, y: y + s * along + c * side });
    const blade = len * 0.72, w = len * 0.09;
    const b0 = at(-blade * (1 - (1 - show)), 0);
    // blade: a long thin diamond from the guard to the tip
    const g1 = at(-blade, w), g2 = at(-blade, -w), m1 = at(-blade * 0.25, w * 0.9), m2 = at(-blade * 0.25, -w * 0.9);
    const visTip = show < 1 ? at(-blade * (1 - show), 0) : { x, y };
    g.fillStyle(0xcbd5e1, alpha).fillTriangle(g1.x, g1.y, g2.x, g2.y, m1.x, m1.y).fillTriangle(g2.x, g2.y, m1.x, m1.y, m2.x, m2.y);
    g.fillTriangle(m1.x, m1.y, m2.x, m2.y, visTip.x, visTip.y);
    g.lineStyle(1.5, 0x64748b, alpha).lineBetween(g1.x, g1.y, m1.x, m1.y).lineBetween(g2.x, g2.y, m2.x, m2.y);
    g.lineStyle(1.5, 0xffffff, 0.6 * alpha).lineBetween(at(-blade, 0).x, at(-blade, 0).y, b0.x, b0.y);
    // guard and grip in the owner's colour, pommel at the end
    const q1 = at(-blade, w * 3), q2 = at(-blade, -w * 3);
    g.lineStyle(4, 0x8b6b3d, alpha).lineBetween(q1.x, q1.y, q2.x, q2.y);
    const h0 = at(-blade, 0), h1 = at(-len, 0);
    g.lineStyle(5, hilt, alpha).lineBetween(h0.x, h0.y, h1.x, h1.y);
    g.fillStyle(0xfbbf24, alpha).fillCircle(h1.x, h1.y, w * 1.4);
  }

  /**
   * My Best Weapon: the weapon from the bag (its item art) whips once around Varrie, handle at her edge, with a pale arc trailing
   * behind it out to the swing's reach. No weapon (or art not loaded yet): a steel arc and a fist.
   */
  private weaponSwing(side: Side, weapon: string | null, reach: number, counter: boolean) {
    const foe = (1 - side) as Side;
    const start = Math.atan2(this.ballPos(foe).y - this.ballPos(side).y, this.ballPos(foe).x - this.ballPos(side).x) - Math.PI * (counter ? 0.5 : 1);
    const sweep = counter ? Math.PI : Math.PI * 2;
    const R0 = this.rad(side) * AS;
    const R1 = (this.rad(side) + reach) * AS;
    const trail = this.add.graphics().setDepth(11);
    let img: Phaser.GameObjects.Image | null = null;
    let vertical = false;
    if (weapon && this.textures.exists(artKey(weapon))) {
      img = this.add.image(0, 0, artKey(weapon)).setDepth(12);
      vertical = img.height > img.width;
      // Handle at Varrie's edge: the bottom of an upright item, the left end of a lying one.
      img.setOrigin(vertical ? 0.5 : 0, vertical ? 1 : 0.5);
      const long = Math.max(img.width, img.height);
      img.setScale((R1 - R0 + 10) / long);
    }
    const fist = !img ? text(this, 0, 0, weapon ? ITEM_BY_ID[weapon]?.icon ?? '⚔️' : '👊', 34).setOrigin(0.5).setDepth(12) : null;
    const o = { t: 0 };
    this.tweens.add({
      targets: o, t: 1, duration: counter ? 220 : 340, ease: 'Cubic.easeOut',
      onUpdate: () => {
        const c = this.ballPos(side);
        const a = start + sweep * o.t;
        trail.clear();
        const fade = 1 - Math.max(0, o.t - 0.7) / 0.3;
        const from = Math.max(start, a - Math.PI * 0.9);
        trail.fillStyle(counter ? 0x93c5fd : 0xe2e8f0, 0.22 * fade);
        trail.beginPath();
        trail.arc(c.x, c.y, R1, from, a, false);
        trail.arc(c.x, c.y, R0, a, from, true);
        trail.closePath().fillPath();
        trail.lineStyle(4, 0xffffff, 0.75 * fade);
        trail.beginPath().arc(c.x, c.y, R1, from, a, false).strokePath();
        if (img) img.setPosition(c.x + Math.cos(a) * R0, c.y + Math.sin(a) * R0).setRotation(a + (vertical ? Math.PI / 2 : 0)).setAlpha(fade);
        if (fist) fist.setPosition(c.x + Math.cos(a) * (R1 - 14), c.y + Math.sin(a) * (R1 - 14)).setAlpha(fade);
      },
      onComplete: () => { trail.destroy(); img?.destroy(); fist?.destroy(); },
    });
  }

  /** Blade Recall's finishing slash: a big white crescent cut across the enemy. */
  private recallSlash(side: Side) {
    const foe = (1 - side) as Side;
    const g = this.add.graphics().setDepth(13);
    const o = { t: 0 };
    const a0 = Math.random() * Math.PI;
    this.cameras.main.shake(120, 0.005);
    this.tweens.add({
      targets: o, t: 1, duration: 260, ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = this.ballPos(foe);
        const L = this.rad(foe) * AS + 60;
        const c = Math.cos(a0), s = Math.sin(a0);
        const k = Math.min(1, o.t * 1.6), fade = 1 - Math.max(0, o.t - 0.5) / 0.5;
        g.clear();
        g.lineStyle(16, 0xe2e8f0, 0.3 * fade).lineBetween(p.x - c * L, p.y - s * L, p.x - c * L + c * 2 * L * k, p.y - s * L + s * 2 * L * k);
        g.lineStyle(5, 0xffffff, fade).lineBetween(p.x - c * L, p.y - s * L, p.x - c * L + c * 2 * L * k, p.y - s * L + s * 2 * L * k);
      },
      onComplete: () => g.destroy(),
    });
  }


  /**
   * Fizzwick's traps. Mines: a small dark disc with a fuse cap; once armed a red light blinks and a faint ring shows how close
   * the enemy must come. Tar Pot puddles: a glossy dark-brown blob. Drawn half see-through, since they are hidden traps.
   */
  private drawMines() {
    const snaps = session.battle!.result.snapshots;
    const i = Math.min(snaps.length - 1, Math.floor(this.elapsed / TICK + 1e-6));
    const g = this.rockG;
    const ms = snaps[i].mines ?? [];
    for (const [x, y, r, side, armed, look] of ms) {
      if (look !== 1) continue;
      const p = this.screen([x, y]);
      const R = r * AS * 0.85;
      g.fillStyle(0x2b1a0e, armed ? 0.6 : 0.35).fillEllipse(p.x, p.y, R * 2.1, R * 1.6);
      g.fillStyle(0x4a2d16, armed ? 0.55 : 0.3).fillEllipse(p.x - R * 0.25, p.y - R * 0.1, R * 1.1, R * 0.7);
      g.fillStyle(0xffffff, 0.25).fillEllipse(p.x - R * 0.35, p.y - R * 0.3, R * 0.5, R * 0.2);
      g.lineStyle(2, SIDE_COLOR[side as Side], 0.4).strokeEllipse(p.x, p.y, R * 2.1, R * 1.6);
    }
    const blink = Math.sin(this.elapsed * 12) > 0;
    for (const [x, y, r, side, armed, look] of ms) {
      if (look === 1) continue;
      const p = this.screen([x, y]);
      // Blast Powder Barrel: bouncing mines glow orange and pulse as they roll.
      if (look === 2) {
        g.fillStyle(0xff7a1a, 0.4 + 0.2 * Math.sin(this.elapsed * 14)).fillCircle(p.x, p.y, r * AS * 0.65);
        g.lineStyle(4, 0xffb347, 0.9).strokeCircle(p.x, p.y, r * AS * 0.65);
      }
      // Body is about 40% of the trigger reach (Roger: bigger mines); the faint ring shows the full reach once armed.
      const B = Math.round(r * AS * 0.4);
      if (armed) {
        g.fillStyle(SIDE_COLOR[side as Side], 0.06).fillCircle(p.x, p.y, r * AS);
        g.lineStyle(2, SIDE_COLOR[side as Side], 0.3).strokeCircle(p.x, p.y, r * AS);
      }
      g.fillStyle(0x000000, 0.3).fillEllipse(p.x + 3, p.y + B * 0.65, B * 2.3, B * 0.75);
      g.fillStyle(0x2a2a36, armed ? 0.95 : 0.55).fillCircle(p.x, p.y, B);
      g.lineStyle(3, 0x8796a8, armed ? 1 : 0.5).strokeCircle(p.x, p.y, B);
      g.fillStyle(0xffffff, armed ? 0.25 : 0.12).fillCircle(p.x - B * 0.35, p.y - B * 0.35, B * 0.28);
      g.fillStyle(0x8796a8, 1).fillRect(p.x - B * 0.3, p.y - B - 7, B * 0.6, 9);
      g.fillStyle(armed ? (blink ? 0xff3b30 : 0x7f1d1d) : 0x6b7280, 1).fillCircle(p.x, p.y, B * 0.3);
    }
  }

  /** A mine blowing up: an orange fireball that swells and fades, with sparks and a small shake. */
  private explosion(x: number, y: number, radius: number, big: boolean) {
    const g = this.add.graphics().setDepth(17).setPosition(x, y);
    const o = { r: 10, a: 1 };
    this.tweens.add({
      targets: o, r: radius, a: 0, duration: big ? 520 : 380, ease: 'Cubic.easeOut',
      onUpdate: () => {
        g.clear();
        g.fillStyle(0xff7a1a, o.a * 0.55).fillCircle(0, 0, o.r);
        g.fillStyle(0xffd84d, o.a * 0.8).fillCircle(0, 0, o.r * 0.55);
        g.lineStyle(5, 0xfff1c2, o.a).strokeCircle(0, 0, o.r);
      },
      onComplete: () => g.destroy(),
    });
    this.burst(x, y, 0xff9a3d, big ? 12 : 8);
    this.cameras.main.shake(big ? 160 : 90, big ? 0.006 : 0.003);
  }

  /** Trapper's Snarebow snare traps: a toothed ring in the owner's colour. */
  private drawTraps() {
    const snaps = session.battle!.result.snapshots;
    const i = Math.min(snaps.length - 1, Math.floor(this.elapsed / TICK + 1e-6));
    const g = this.rockG;
    for (const [x, y, r, side] of snaps[i].traps ?? []) {
      const p = this.screen([x, y]);
      const R = r * AS;
      g.fillStyle(0x000000, 0.25).fillCircle(p.x, p.y + 3, R);
      g.lineStyle(6, 0x6b7280, 1).strokeCircle(p.x, p.y, R * 0.8);
      g.lineStyle(3, SIDE_COLOR[side as Side], 0.9).strokeCircle(p.x, p.y, R);
      g.fillStyle(0xd1d5db, 1);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const cx = p.x + Math.cos(a) * R * 0.8, cy = p.y + Math.sin(a) * R * 0.8;
        g.fillTriangle(cx + Math.cos(a + 1.6) * 5, cy + Math.sin(a + 1.6) * 5, cx - Math.cos(a + 1.6) * 5, cy - Math.sin(a + 1.6) * 5, p.x + Math.cos(a) * R * 0.45, p.y + Math.sin(a) * R * 0.45);
      }
    }
    // Starcaller's Galaxy: spinning 5-point stars (Roger), each with a glow in the owner's colour; they turn as they orbit.
    const R = (this.galaxyStarR ??= Math.max(0, ...Object.values(ITEM_BY_ID).map((d) => d.starTrap?.starR ?? 0))) * AS * 1.25;
    for (const [x, y, side] of snaps[i].stars ?? []) {
      const p = this.screen([x, y]);
      g.fillStyle(SIDE_COLOR[side as Side], 0.3).fillCircle(p.x, p.y, R + 4);
      this.drawStar(g, p.x, p.y, R, snaps[i].t * 4 + x * 0.01);
    }
  }

  /** A gold 5-point star (Lyra's Starfall stars and Starcaller's Galaxy), turned `turn` radians. */
  private drawStar(g: Phaser.GameObjects.Graphics, x: number, y: number, R: number, turn: number) {
    const pts: Phaser.Math.Vector2[] = [];
    for (let k = 0; k < 10; k++) {
      const a = turn - Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? R * 0.45 : R;
      pts.push(new Phaser.Math.Vector2(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
    }
    g.fillStyle(0xfde047, 1).fillPoints(pts, true);
    g.lineStyle(2, 0x92400e, 1).strokePoints(pts, true, true);
    g.fillStyle(0xfffbeb, 1).fillCircle(x, y, R * 0.22);
  }

  /** Stonewall boulders: a lumpy stone with a ring in the owner's colour; cracks show as it takes hits. */
  private drawRocks() {
    const snaps = session.battle!.result.snapshots;
    const i = Math.min(snaps.length - 1, Math.floor(this.elapsed / TICK + 1e-6));
    const g = this.rockG;
    g.clear();
    const maxHits = this.champs.map((c) => c.skills.find((k) => k.rock)?.rock?.hits ?? 1);
    for (const [x, y, r, side, left] of snaps[i].rocks ?? []) {
      const p = this.screen([x, y]);
      const R = r * AS;
      // Same lumpy outline every frame for the same boulder.
      const seed = x * 7 + y * 13;
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const wob = 0.86 + 0.14 * Math.abs(Math.sin(seed + k * 2.3));
        pts.push(new Phaser.Math.Vector2(p.x + Math.cos(a) * R * wob, p.y + Math.sin(a) * R * wob));
      }
      g.fillStyle(0x000000, 0.3).fillEllipse(p.x + 4, p.y + R * 0.75, R * 2, R * 0.7);
      g.lineStyle(5, SIDE_COLOR[side as Side], 0.55).strokeCircle(p.x, p.y, R + 4);
      g.fillStyle(0x6b5d4f, 1).fillPoints(pts, true);
      g.fillStyle(0x8a7a66, 1).fillCircle(p.x - R * 0.2, p.y - R * 0.22, R * 0.55);
      g.fillStyle(0xb3a58f, 0.8).fillCircle(p.x - R * 0.35, p.y - R * 0.38, R * 0.2);
      g.lineStyle(3, 0x3b3128, 1).strokePoints(pts, true, true);
      // Cracks: one per hit taken.
      const hits = maxHits[side] - left;
      g.lineStyle(3, 0x2a221b, 0.9);
      for (let c = 0; c < hits; c++) {
        const a = seed * 0.37 + c * 2.1;
        const x1 = p.x + Math.cos(a) * R * 0.85, y1 = p.y + Math.sin(a) * R * 0.85;
        const xm = p.x + Math.cos(a + 0.4) * R * 0.4, ym = p.y + Math.sin(a + 0.4) * R * 0.4;
        g.lineBetween(x1, y1, xm, ym).lineBetween(xm, ym, p.x + Math.cos(a - 0.3) * R * 0.1, p.y + Math.sin(a - 0.3) * R * 0.1);
      }
    }
  }

  /**
   * Kesh's basic attack: a dagger thrusts out of his side of the ball, stabs into the enemy and snaps back,
   * leaving a thin violet streak and a sharp spark where it lands. Follows both balls while they move.
   */
  private daggerJab(side: Side, crit: boolean) {
    const foe = (1 - side) as Side;
    const g = this.add.graphics().setDepth(12);
    const o = { t: 0 };
    const len = crit ? 84 : 70;
    let sparked = false;
    const draw = () => {
      const a = this.ballPos(side), b = this.ballPos(foe);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const start = this.rad(side) * AS - len * 0.55; // grip tucked just inside Kesh's edge
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const reach = Math.max(start, dist - this.rad(foe) * AS + len * 0.25 - len); // tip sinks a little into the enemy
      // 0..0.45 thrust out, 0.45..0.6 hold, 0.6..1 pull back
      const t = o.t;
      const k = t < 0.45 ? 1 - Math.pow(1 - t / 0.45, 3) : t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const base = start + (reach - start) * k;
      const at = (along: number, side2: number) => ({ x: a.x + ux * (base + along) - uy * side2, y: a.y + uy * (base + along) + ux * side2 });
      const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      g.clear();
      // motion streak behind the blade while it travels
      // lunge streak from Kesh's edge to the blade, so the jab reads as his reach rather than a thrown knife
      if (t < 0.75) {
        const sf = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.15;
        const s0x = a.x + ux * this.rad(side) * AS, s0y = a.y + uy * this.rad(side) * AS, s1 = at(len * 0.6, 0);
        if ((s1.x - s0x) * ux + (s1.y - s0y) * uy > 0) {
          g.lineStyle(14, 0x7c3aed, 0.22 * sf).lineBetween(s0x, s0y, s1.x, s1.y);
          g.lineStyle(4, 0xe9d5ff, 0.5 * sf).lineBetween(s0x, s0y, s1.x, s1.y);
        }
      }
      const bw = len * 0.11; // blade half-width
      // hilt + pommel
      const h0 = at(0, 0), h1 = at(len * 0.3, 0);
      g.lineStyle(bw * 1.3, 0x3b2a1e, fade).lineBetween(h0.x, h0.y, h1.x, h1.y);
      g.fillStyle(0x7c3aed, fade).fillCircle(h0.x, h0.y, bw * 0.95);
      // crossguard
      const c0 = at(len * 0.3, bw * 2.4), c1 = at(len * 0.3, -bw * 2.4);
      g.lineStyle(bw * 0.9, 0xa78bfa, fade).lineBetween(c0.x, c0.y, c1.x, c1.y);
      // blade: steel with a bright edge, coming to a point
      const p0 = at(len * 0.32, bw), p1 = at(len * 0.32, -bw), tip = at(len, 0);
      g.fillStyle(crit ? 0xfde68a : 0xe2e8f0, fade).fillTriangle(p0.x, p0.y, p1.x, p1.y, tip.x, tip.y);
      const m0 = at(len * 0.32, 0);
      g.lineStyle(1.5, 0x64748b, fade).lineBetween(m0.x, m0.y, tip.x, tip.y);
      g.lineStyle(2, 0x1e1b2e, 0.8 * fade).strokeTriangle(p0.x, p0.y, p1.x, p1.y, tip.x, tip.y);
      if (!sparked && t >= 0.45) {
        sparked = true;
        this.stabSpark(tip.x, tip.y, ang, crit);
      }
    };
    draw();
    this.tweens.add({ targets: o, t: 1, duration: 260, onUpdate: draw, onComplete: () => g.destroy() });
  }

  /** Alternates Varrie's slash direction (forehand, backhand) per side. */
  private slashFlip: [number, number] = [0, 0];

  /**
   * Varrie's basic attack: a curved sword slash cuts across the enemy. A tapered crescent (white edge, steel glow) sweeps through
   * the target, curving around it from Varrie's side, alternating forehand and backhand; a crit is gold, wider and adds a cross cut.
   * Follows the enemy while it moves.
   */
  private swordSlash(side: Side, crit: boolean) {
    const foe = (1 - side) as Side;
    const dir = this.slashFlip[side]++ % 2 ? 1 : -1;
    const cuts = crit ? [dir, -dir] : [dir];
    cuts.forEach((d, n) => {
      const g = this.add.graphics().setDepth(13);
      const o = { t: 0 };
      let sparked = false;
      const draw = () => {
        const a = this.ballPos(side), b = this.ballPos(foe);
        const ang = Math.atan2(b.y - a.y, b.x - a.x) + d * 0.35 + (n ? d * 0.5 : 0);
        const fr = this.rad(foe) * AS;
        // Arc centre sits on Varrie's side so the cut bows through the target.
        const R = fr + (crit ? 70 : 58);
        const cx = b.x - Math.cos(ang) * R * 0.9, cy = b.y - Math.sin(ang) * R * 0.9;
        const span = 1; // radians either side
        const head = Math.min(1, o.t / 0.35), tail = Math.max(0, (o.t - 0.2) / 0.6);
        if (head <= tail) { g.clear(); return; }
        const W = (crit ? 26 : 20) * (1 - Math.max(0, o.t - 0.55) / 0.45);
        const N = 22;
        const outer: Phaser.Math.Vector2[] = [], inner: Phaser.Math.Vector2[] = [], edge: Phaser.Math.Vector2[] = [];
        for (let k = 0; k <= N; k++) {
          const u = tail + ((head - tail) * k) / N;
          const th = ang + d * span * (2 * u - 1);
          const w = W * Math.sin(Math.PI * ((k / N) * 0.85 + 0.15)) * (0.35 + 0.65 * (k / N)); // thin tail, fat just behind the pointed tip
          const ox = Math.cos(th), oy = Math.sin(th);
          outer.push(new Phaser.Math.Vector2(cx + ox * (R + w * 0.3), cy + oy * (R + w * 0.3)));
          inner.push(new Phaser.Math.Vector2(cx + ox * (R - w), cy + oy * (R - w)));
          edge.push(new Phaser.Math.Vector2(cx + ox * R, cy + oy * R));
        }
        const fade = 1 - Math.max(0, o.t - 0.6) / 0.4;
        g.clear();
        const glow = crit ? 0xfbbf24 : 0x94a3b8;
        g.lineStyle(W * 1.4, glow, 0.15 * fade).strokePoints(edge, false, false);
        g.fillStyle(crit ? 0xfde68a : 0xe2e8f0, 0.85 * fade).fillPoints([...outer, ...inner.reverse()], true);
        g.lineStyle(2.5, 0xffffff, fade).strokePoints(outer, false, false);
        if (!sparked && head >= 0.5) {
          sparked = true;
          this.stabSpark(b.x, b.y, ang + d * Math.PI / 2, crit);
        }
      };
      draw();
      this.tweens.add({ targets: o, t: 1, delay: n * 70, duration: crit ? 300 : 250, ease: 'Sine.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
    });
  }

  /** A four-point flash where a blade lands, stretched along the stab direction. */
  private stabSpark(x: number, y: number, ang: number, crit: boolean) {
    const g = this.add.graphics().setDepth(13).setPosition(x, y).setRotation(ang);
    const color = crit ? 0xfde047 : 0xe9d5ff;
    const o = { s: 0.4, a: 1 };
    this.tweens.add({
      targets: o, s: 1, a: 0, duration: 220, ease: 'Cubic.easeOut',
      onUpdate: () => {
        const L = (crit ? 34 : 24) * o.s, w = (crit ? 7 : 5) * o.s;
        g.clear().fillStyle(color, o.a);
        g.fillTriangle(-L * 0.4, 0, 0, -w, L, 0).fillTriangle(-L * 0.4, 0, 0, w, L, 0);
        g.fillTriangle(0, -L * 0.7, -w, 0, w, 0).fillTriangle(0, L * 0.7, -w, 0, w, 0);
        g.fillStyle(0xffffff, o.a).fillCircle(0, 0, w * 0.8);
      },
      onComplete: () => g.destroy(),
    });
  }

  /**
   * Pebble's Rockfist: a big punch icon drops onto the enemy and lands with a shockwave, ground cracks,
   * rubble and a short screen shake. Follows the enemy while it moves; scales with Pebble's size.
   */
  private rockfist(side: Side) {
    const foe = (1 - side) as Side;
    const F = Math.max(16, this.rad(side) * AS * 0.62);
    const size = Math.round(Math.max(56, this.rad(foe) * AS * 1.5));
    const fist = text(this, 0, 0, '👊', size).setOrigin(0.5).setDepth(13);
    const o = { t: 0 };
    let landed = false;
    const place = () => {
      const a = this.ballPos(side), b = this.ballPos(foe);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      // 0..0.3 drop in from above the enemy (big and faint -> full size), 0.3..0.65 sit on them, 0.65..1 fade
      const t = o.t;
      const k = Math.min(1, t / 0.3);
      const ease = k * k;
      const bump = t >= 0.3 && t < 0.42 ? Math.sin(((t - 0.3) / 0.12) * Math.PI) * 0.12 : 0; // squash on landing
      fist.setPosition(b.x, b.y - (1 - ease) * 90);
      fist.setScale((2.1 - 1.1 * ease) * (1 + bump), (2.1 - 1.1 * ease) * (1 - bump));
      fist.setAlpha(t < 0.65 ? 0.35 + 0.65 * ease : 1 - (t - 0.65) / 0.35);
      if (!landed && t >= 0.3) {
        landed = true;
        this.fistImpact(b.x, b.y, ang, F);
      }
    };
    place();
    this.tweens.add({ targets: o, t: 1, duration: 560, onUpdate: place, onComplete: () => fist.destroy() });
  }

  /** Rockfist landing: an orange shockwave, ground cracks fanning out past the enemy, rubble and a screen shake. */
  private fistImpact(x: number, y: number, ang: number, F: number) {
    const ring = this.add.graphics().setDepth(11).setPosition(x, y);
    const o = { r: F * 0.6, a: 1 };
    this.tweens.add({
      targets: o, r: F * 3.2, a: 0, duration: 380, ease: 'Cubic.easeOut',
      onUpdate: () => {
        ring.clear();
        ring.fillStyle(0xf59e0b, o.a * 0.3).fillCircle(0, 0, o.r);
        ring.lineStyle(7, 0xfdba74, o.a).strokeCircle(0, 0, o.r);
        ring.lineStyle(3, 0xffffff, o.a * 0.8).strokeCircle(0, 0, o.r * 0.7);
      },
      onComplete: () => ring.destroy(),
    });
    // cracks: jagged lines fanning forward from the impact
    const cracks = this.add.graphics().setDepth(9);
    for (let i = 0; i < 5; i++) {
      const a0 = ang + (i - 2) * 0.42 + (Math.random() - 0.5) * 0.2;
      let px = x, py = y;
      const segs = 3, seg = F * (0.7 + Math.random() * 0.5);
      for (let j = 0; j < segs; j++) {
        const aj = a0 + (Math.random() - 0.5) * 0.7;
        const nx = px + Math.cos(aj) * seg, ny = py + Math.sin(aj) * seg;
        cracks.lineStyle(4 - j, 0x1c1712, 0.85).lineBetween(px, py, nx, ny);
        px = nx; py = ny;
      }
    }
    this.tweens.add({ targets: cracks, alpha: 0, delay: 250, duration: 450, onComplete: () => cracks.destroy() });
    this.rubble(x, y, 12, F * 2.2);
    this.cameras.main.shake(140, 0.007);
  }

  /**
   * Brakka's Shield Bash: a steel shield thrusts out from Brakka toward the enemy (up to the skill's reach),
   * slams with a flat impact flash and kicks the enemy's outline. Stun stars come from the 'stun' event.
   */
  private shieldBash(side: Side, reach: number) {
    const foe = (1 - side) as Side;
    const g = this.add.graphics().setDepth(12);
    const S = Math.max(26, this.rad(side) * AS * 0.95); // shield half-height
    const o = { t: 0 };
    let hit = false;
    const draw = () => {
      const a = this.ballPos(side), b = this.ballPos(foe);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const start = this.rad(side) * AS * 0.6;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const end = Math.max(start, Math.min(reach, dist - this.rad(foe) * AS - S * 0.25));
      // 0..0.35 thrust, 0.35..0.6 hold against the enemy, 0.6..1 pull back and fade
      const t = o.t;
      const k = t < 0.35 ? 1 - Math.pow(1 - t / 0.35, 3) : t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const d = start + (end - start) * k;
      const cx = a.x + ux * d, cy = a.y + uy * d;
      const at = (fwd: number, lat: number) => ({ x: cx + ux * fwd - uy * lat, y: cy + uy * fwd + ux * lat });
      g.clear();
      // speed lines behind the shield while it travels
      if (t < 0.6 && d > start + 8) {
        for (const lat of [-0.6, 0, 0.6]) {
          const p0 = at(-(d - start) * 0.9, lat * S), p1 = at(-S * 0.3, lat * S);
          g.lineStyle(lat === 0 ? 5 : 3, 0xcbd5e1, 0.55 * fade).lineBetween(p0.x, p0.y, p1.x, p1.y);
        }
      }
      // steel heater shield seen edge-on toward the enemy: flat top at the back, point facing forward
      const w = S * 0.55; // depth along the thrust
      const pts = [at(-w, -S), at(-w, S), at(w * 0.2, S * 0.9), at(w, 0), at(w * 0.2, -S * 0.9)];
      g.fillStyle(0x374151, fade).fillPoints(pts, true);
      const inner = [at(-w * 0.7, -S * 0.75), at(-w * 0.7, S * 0.75), at(w * 0.1, S * 0.66), at(w * 0.65, 0), at(w * 0.1, -S * 0.66)];
      g.fillStyle(0x9ca3af, fade).fillPoints(inner, true);
      const r0 = at(-w * 0.55, 0), r1 = at(w * 0.55, 0), c0 = at(-w * 0.1, -S * 0.55), c1 = at(-w * 0.1, S * 0.55);
      g.lineStyle(4, 0xf1f5f9, 0.9 * fade).lineBetween(r0.x, r0.y, r1.x, r1.y).lineBetween(c0.x, c0.y, c1.x, c1.y);
      g.lineStyle(3, 0x1c1917, fade).strokePoints(pts, true);
      const boss = at(-w * 0.1, 0);
      g.fillStyle(0xe5e7eb, fade).fillCircle(boss.x, boss.y, S * 0.16).lineStyle(2, 0x1c1917, fade).strokeCircle(boss.x, boss.y, S * 0.16);
      if (!hit && t >= 0.35) {
        hit = true;
        const tip = at(w, 0);
        if (dist - this.rad(foe) * AS <= reach + S) this.bashImpact(tip.x, tip.y, ang, S);
      }
    };
    draw();
    this.tweens.add({ targets: o, t: 1, duration: 420, onUpdate: draw, onComplete: () => g.destroy() });
  }

  /** Shield Bash landing: a flat orange-white burst, a crescent shock in the thrust direction and a little shake. */
  private bashImpact(x: number, y: number, ang: number, S: number) {
    const g = this.add.graphics().setDepth(13).setPosition(x, y).setRotation(ang);
    const o = { s: 0.4, a: 1 };
    this.tweens.add({
      targets: o, s: 1, a: 0, duration: 300, ease: 'Cubic.easeOut',
      onUpdate: () => {
        const R = S * 1.9 * o.s;
        g.clear();
        // jagged comic-book burst
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < 16; i++) {
          const r = i % 2 ? R * 0.5 : R;
          const a2 = (i / 16) * Math.PI * 2;
          pts.push({ x: Math.cos(a2) * r, y: Math.sin(a2) * r });
        }
        g.fillStyle(0xf59e0b, o.a * 0.85).fillPoints(pts, true);
        g.fillStyle(0xfffbeb, o.a).fillCircle(0, 0, R * 0.35);
        // forward shock arc
        g.lineStyle(6, 0xfdba74, o.a).beginPath().arc(R * 0.4, 0, R * 1.1, -0.9, 0.9).strokePath();
      },
      onComplete: () => g.destroy(),
    });
    this.cameras.main.shake(100, 0.005);
  }

  /** Stun stars: little yellow stars circling over the stunned champion for the stun's duration. */
  private stunStars(side: Side, duration: number) {
    const g = this.add.graphics().setDepth(14);
    const o = { t: 0 };
    const ms = Math.max(450, duration * 1000);
    const star = (cx: number, cy: number, r: number, a: number) => {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.45 : r, aa = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        pts.push({ x: cx + Math.cos(aa) * rr, y: cy + Math.sin(aa) * rr });
      }
      g.fillStyle(0xfde047, a).fillPoints(pts, true).lineStyle(2, 0x713f12, a).strokePoints(pts, true);
    };
    const draw = () => {
      const p = this.ballPos(side);
      const R = this.rad(side) * AS;
      const a = o.t < 0.8 ? 1 : 1 - (o.t - 0.8) / 0.2;
      g.clear();
      for (let i = 0; i < 3; i++) {
        const ang = o.t * Math.PI * 2.5 + (i * Math.PI * 2) / 3;
        star(p.x + Math.cos(ang) * R * 0.8, p.y - R - 10 + Math.sin(ang) * R * 0.25, 9, a);
      }
    };
    draw();
    this.tweens.add({ targets: o, t: 1, duration: ms, onUpdate: draw, onComplete: () => g.destroy() });
  }

  /**
   * Brakka's Seismic Slam: the ground caves in around Brakka. A brown quake ring rolls out to the skill's
   * full range (so the reach stays readable), radial cracks split the floor, dust puffs rise along the ring
   * and rock chips are flung out, with a heavy screen shake.
   */
  private seismicSlam(side: Side, reach: number) {
    const { x, y } = this.ballPos(side);
    const R0 = this.rad(side) * AS;
    // cracks: jagged lines in every direction, out to about 2/3 of the range
    const cracks = this.add.graphics().setDepth(7).setPosition(x, y);
    const n = 9;
    for (let i = 0; i < n; i++) {
      let a0 = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      let r = R0 * 0.8;
      const end = reach * (0.5 + Math.random() * 0.25);
      let px = Math.cos(a0) * r, py = Math.sin(a0) * r;
      let wdt = 6;
      while (r < end) {
        a0 += (Math.random() - 0.5) * 0.5;
        r += 18 + Math.random() * 14;
        const nx = Math.cos(a0) * r, ny = Math.sin(a0) * r;
        cracks.lineStyle(wdt + 4, 0xb45309, 0.35).lineBetween(px, py, nx, ny); // warm glow in the crack
        cracks.lineStyle(wdt, 0x1c1712, 0.9).lineBetween(px, py, nx, ny);
        px = nx; py = ny;
        wdt = Math.max(2, wdt - 1);
      }
    }
    cracks.setScale(0.2);
    this.tweens.add({ targets: cracks, scale: 1, duration: 220, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: cracks, alpha: 0, delay: 500, duration: 500, onComplete: () => cracks.destroy() });
    // crater flash under Brakka
    const crater = this.add.graphics().setDepth(7).setPosition(x, y);
    crater.fillStyle(0x3f2a14, 0.55).fillCircle(0, 0, R0 * 1.25).lineStyle(4, 0x1c1712, 0.7).strokeCircle(0, 0, R0 * 1.25);
    this.tweens.add({ targets: crater, alpha: 0, delay: 350, duration: 450, onComplete: () => crater.destroy() });
    // quake ring rolling out to the full range, a second ripple just behind it
    for (const [delay, w] of [[0, 9], [110, 4]] as const) {
      const ring = this.add.graphics().setDepth(9).setPosition(x, y);
      const o = { r: R0, a: 0.95 };
      this.tweens.add({
        targets: o, r: reach, a: 0, delay, duration: 520, ease: 'Quad.easeOut',
        onUpdate: () => {
          ring.clear();
          if (w > 5) ring.fillStyle(0x92400e, o.a * 0.22).fillCircle(0, 0, o.r);
          ring.lineStyle(w, 0xd6a76c, o.a).strokeCircle(0, 0, o.r);
          ring.lineStyle(Math.max(2, w - 5), 0x5c3a1a, o.a).strokeCircle(0, 0, o.r - w);
        },
        onComplete: () => ring.destroy(),
      });
    }
    // dust puffs that pop up along the ring as it passes
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const d = R0 + (reach - R0) * (0.45 + Math.random() * 0.5);
      const puff = this.add.circle(x + Math.cos(a) * d, y + Math.sin(a) * d, 10 + Math.random() * 8, 0xb8a58c, 0.75).setDepth(10).setScale(0.3);
      this.tweens.add({
        targets: puff, scale: 1.6, alpha: 0, y: puff.y - 14, delay: 120 + ((d - R0) / (reach - R0)) * 380, duration: 420,
        ease: 'Cubic.easeOut', onComplete: () => puff.destroy(),
      });
    }
    this.rubble(x, y, 14, reach * 0.55);
    this.cameras.main.shake(200, 0.009);
  }

  /** Stone chips flying out of a point (boulder landing, blocking or crumbling). */
  private rubble(x: number, y: number, n: number, spread: number) {
    for (let i = 0; i < n; i++) {
      const sq = this.add.rectangle(x, y, 6 + Math.random() * 8, 6 + Math.random() * 6, i % 3 ? 0x6b5d4f : 0xb3a58f).setDepth(20).setAngle(Math.random() * 90);
      const a = Math.random() * Math.PI * 2, d = spread * (0.5 + Math.random());
      this.tweens.add({ targets: sq, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, angle: sq.angle + 160, duration: 450 + Math.random() * 300, ease: 'Cubic.easeOut', onComplete: () => sq.destroy() });
    }
  }

  /** Orbiting weapons: Brakka's long sword (with a faint trail behind the blade) or Pebble's boulder on a chain. */
  private drawWeapons(pos: [number, number][], wpn: (number | null)[]) {
    const g = this.wpnG;
    g.clear();
    for (const side of [0, 1] as Side[]) {
      const ang = wpn[side];
      const orbit = this.champs[side].auto?.orbit;
      if (ang == null || !orbit) continue;
      const c = this.screen(pos[side]);
      const r = this.rad(side) * AS;
      const tip = r + orbit.length * AS;
      if (orbit.look === 'boulder') {
        this.drawBoulderFlail(g, side, c, r, tip, ang);
        continue;
      }
      if (orbit.look === 'gears' || orbit.look === 'tail') {
        this.drawBossOrbit(g, side, c, r, tip, ang, orbit.look);
        continue;
      }
      const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
      const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux;
      const at = (d: number, w = 0) => V(c.x + ux * d + px * w, c.y + uy * d + py * w);
      // Trail: a fading wedge over the arc the blade just swept.
      for (let i = 1; i <= 5; i++) {
        const a0 = ang - i * 0.09, a1 = ang - (i - 1) * 0.09;
        g.fillStyle(SIDE_COLOR[side], 0.16 * (1 - i / 6));
        g.slice(c.x, c.y, tip, a0, a1, false).fillPath();
      }
      // Grip from under the ball, crossguard just past the edge, then the blade out to the point.
      const guard = r + 6, w = 7;
      g.lineStyle(8, 0x3b2414, 1).lineBetween(c.x + ux * r * 0.5, c.y + uy * r * 0.5, c.x + ux * guard, c.y + uy * guard);
      const blade = [at(guard, w), at(tip - 16, w), at(tip, 0), at(tip - 16, -w), at(guard, -w)];
      g.fillStyle(0xd1d5db, 1).fillPoints(blade, true);
      g.lineStyle(2, 0x374151, 1).strokePoints(blade, true, true);
      // Fuller: a darker groove down the middle of the blade.
      const f0 = at(guard + 6), f1 = at(tip - 22);
      g.lineStyle(2, 0x9ca3af, 1).lineBetween(f0.x, f0.y, f1.x, f1.y);
      // Crossguard in the owner's colour.
      const g0 = at(guard, 16), g1 = at(guard, -16);
      g.lineStyle(7, 0x1f2937, 1).lineBetween(g0.x, g0.y, g1.x, g1.y);
      g.lineStyle(4, SIDE_COLOR[side], 1).lineBetween(g0.x, g0.y, g1.x, g1.y);
    }
  }

  /**
   * Pebble's basic attack: a boulder on a chain, its far edge at the reach `tip`. The boulder scales with the body,
   * so it grows with Growth like the Stonewall boulders do. It rolls as it swings and leaves a dusty trail.
   */
  private drawBoulderFlail(g: Phaser.GameObjects.Graphics, side: Side, c: { x: number; y: number }, r: number, tip: number, ang: number) {
    const R = Math.max(9, r * 0.55);
    const d = tip - R;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const bx = c.x + ux * d, by = c.y + uy * d;
    // Trail: fading dust puffs over the arc the boulder just swept.
    for (let i = 1; i <= 5; i++) {
      const a = ang - i * 0.11;
      g.fillStyle(SIDE_COLOR[side], 0.18 * (1 - i / 6)).fillCircle(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, R * (1 - i * 0.1));
    }
    // Chain: dark links from the body's edge to the boulder.
    g.lineStyle(4, 0x2a221b, 1).lineBetween(c.x + ux * r, c.y + uy * r, bx - ux * R * 0.8, by - uy * R * 0.8);
    for (let s = r + 4; s < d - R * 0.8; s += 12) {
      g.fillStyle(s % 24 < 12 ? 0x8a7a66 : 0x5b4e42, 1).fillCircle(c.x + ux * s, c.y + uy * s, 3.5);
    }
    // Lumpy boulder that turns with the swing, outlined in the owner's colour.
    const pts: Phaser.Math.Vector2[] = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + ang * 1.6;
      const wob = 0.84 + 0.16 * Math.abs(Math.sin(k * 2.3 + 1));
      pts.push(new Phaser.Math.Vector2(bx + Math.cos(a) * R * wob, by + Math.sin(a) * R * wob));
    }
    g.lineStyle(4, SIDE_COLOR[side], 0.7).strokeCircle(bx, by, R + 3);
    g.fillStyle(0x6b5d4f, 1).fillPoints(pts, true);
    g.fillStyle(0x8a7a66, 1).fillCircle(bx - R * 0.2, by - R * 0.22, R * 0.55);
    g.fillStyle(0xb3a58f, 0.8).fillCircle(bx - R * 0.35, by - R * 0.38, R * 0.2);
    g.lineStyle(3, 0x3b3128, 1).strokePoints(pts, true, true);
  }

  /**
   * Boss orbits: the Clockwork Colossus's two grinding gears on opposite sides, or Vyraxis's spiked tail sweeping out
   * from her body.
   */
  private drawBossOrbit(g: Phaser.GameObjects.Graphics, side: Side, c: { x: number; y: number }, r: number, tip: number, ang: number, look: 'gears' | 'tail') {
    if (look === 'gears') {
      const R = (tip - r) / 2 + 4;
      const d = tip - R;
      for (const off of [0, Math.PI]) {
        const a = ang + off;
        const gx = c.x + Math.cos(a) * d, gy = c.y + Math.sin(a) * d;
        // fading trail
        for (let i = 1; i <= 4; i++) {
          const b = a - i * 0.12;
          g.fillStyle(SIDE_COLOR[side], 0.14 * (1 - i / 5)).fillCircle(c.x + Math.cos(b) * d, c.y + Math.sin(b) * d, R);
        }
        const teeth: Phaser.Math.Vector2[] = [];
        for (let k = 0; k < 20; k++) {
          const ta = (k / 20) * Math.PI * 2 + ang * 3;
          const rr = k % 2 ? R : R * 0.78;
          teeth.push(new Phaser.Math.Vector2(gx + Math.cos(ta) * rr, gy + Math.sin(ta) * rr));
        }
        g.fillStyle(0xb08a3a, 1).fillPoints(teeth, true);
        g.lineStyle(3, 0x4a3418, 1).strokePoints(teeth, true, true);
        g.fillStyle(0x5a4020, 1).fillCircle(gx, gy, R * 0.32);
        g.lineStyle(3, SIDE_COLOR[side], 0.8).strokeCircle(gx, gy, R * 0.55);
      }
      return;
    }
    // Tail: a tapering line of crimson segments out to a spiked tip.
    const n = 9;
    for (let i = 1; i <= 5; i++) {
      const a0 = ang - i * 0.1, a1 = ang - (i - 1) * 0.1;
      g.fillStyle(0xff7a1a, 0.12 * (1 - i / 6));
      g.slice(c.x, c.y, tip, a0, a1, false).fillPath();
    }
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      const d = r * 0.7 + (tip - 14 - r * 0.7) * u;
      // a slight curve: later segments lag behind the swing
      const a = ang - u * 0.35;
      const w = 18 * (1 - u * 0.55);
      g.fillStyle(k % 2 ? 0xc0281f : 0x9a1f1a, 1).fillCircle(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, w);
    }
    const ta = ang - 0.35;
    const tx = c.x + Math.cos(ta) * (tip - 14), ty = c.y + Math.sin(ta) * (tip - 14);
    const ux = Math.cos(ta), uy = Math.sin(ta), px = -uy, py = ux;
    g.fillStyle(0xf2b631, 1).fillTriangle(tx + px * 18, ty + py * 18, tx - px * 18, ty - py * 18, tx + ux * 32, ty + uy * 32);
    g.lineStyle(3, 0x3a1a10, 1).strokeTriangle(tx + px * 18, ty + py * 18, tx - px * 18, ty - py * 18, tx + ux * 32, ty + uy * 32);
  }

  /** Boss pieces from the snapshots: Morwen's phylactery and skeleton, Vyraxis's fireball targets and burning ground. */
  private drawBossStuff() {
    const snaps = session.battle!.result.snapshots;
    const i = Math.min(snaps.length - 1, Math.floor(this.elapsed / TICK + 1e-6));
    const s = snaps[i];
    if (!s.phyl && !s.zones && !s.minions) return;
    const g = this.rockG;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6);
    for (const [x, y, r, side, landed] of s.zones ?? []) {
      const p = this.screen([x, y]);
      const R = r * AS;
      if (!landed) {
        // Target circle: a red ring that pulses until the fireball lands.
        g.fillStyle(0xef4444, 0.12 + 0.1 * pulse).fillCircle(p.x, p.y, R);
        g.lineStyle(4, 0xef4444, 0.9).strokeCircle(p.x, p.y, R);
        g.lineStyle(2, 0xfca5a5, 0.7).strokeCircle(p.x, p.y, R * (0.3 + 0.7 * ((this.elapsed * 2) % 1)));
      } else {
        // Burning ground: layered flames that flicker.
        g.fillStyle(0x7c2d12, 0.55).fillCircle(p.x, p.y, R);
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + this.elapsed * 1.5;
          const fr = R * (0.25 + 0.15 * Math.sin(this.elapsed * 9 + k * 2));
          g.fillStyle(k % 2 ? 0xff7a1a : 0xffd84d, 0.55).fillCircle(p.x + Math.cos(a) * R * 0.5, p.y + Math.sin(a) * R * 0.5, fr);
        }
        g.lineStyle(3, SIDE_COLOR[side as Side], 0.35).strokeCircle(p.x, p.y, R);
      }
    }
    for (const [x, y, r, side] of s.phyl ?? []) {
      // Phylactery: a glowing soul jar on a little plinth.
      const p = this.screen([x, y]);
      const R = r * AS;
      g.fillStyle(0x7ff0ff, 0.12 + 0.12 * pulse).fillCircle(p.x, p.y, R * 1.6);
      g.fillStyle(0x3c3560, 1).fillRect(p.x - R * 0.8, p.y + R * 0.55, R * 1.6, R * 0.4);
      g.fillStyle(0x7ff0ff, 0.85).fillEllipse(p.x, p.y, R * 1.2, R * 1.5);
      g.fillStyle(0xe0fdff, 0.9).fillEllipse(p.x - R * 0.15, p.y - R * 0.2, R * 0.35, R * 0.5);
      g.lineStyle(3, 0x1a1428, 1).strokeEllipse(p.x, p.y, R * 1.2, R * 1.5);
      g.fillStyle(0xd8cfb2, 1).fillRect(p.x - R * 0.35, p.y - R * 0.95, R * 0.7, R * 0.25);
      g.lineStyle(2, SIDE_COLOR[side as Side], 0.7).strokeCircle(p.x, p.y, R * 1.6);
    }
    for (const [x, y, r] of s.minions ?? []) {
      // Skeleton: a small skull ball.
      const p = this.screen([x, y]);
      const R = r * AS;
      g.fillStyle(0x000000, 0.3).fillEllipse(p.x + 3, p.y + R * 0.8, R * 2, R * 0.6);
      g.fillStyle(0xe9e4d4, 1).fillCircle(p.x, p.y, R);
      g.lineStyle(3, 0x241a14, 1).strokeCircle(p.x, p.y, R);
      g.fillStyle(0x1a1428, 1).fillCircle(p.x - R * 0.38, p.y - R * 0.1, R * 0.26).fillCircle(p.x + R * 0.38, p.y - R * 0.1, R * 0.26);
      g.fillStyle(0x7ff0ff, 1).fillCircle(p.x - R * 0.38, p.y - R * 0.1, R * 0.1).fillCircle(p.x + R * 0.38, p.y - R * 0.1, R * 0.1);
      g.lineStyle(2, 0x241a14, 1).lineBetween(p.x - R * 0.4, p.y + R * 0.5, p.x + R * 0.4, p.y + R * 0.5);
    }
  }

  /** Taunt: a glowing chain from the taunter to the enemy it is dragging in. */
  private drawChain(pos: [number, number][]) {
    this.chain ??= this.add.graphics().setDepth(4);
    const g = this.chain;
    g.clear();
    for (const side of [0, 1] as Side[]) {
      if (this.elapsed > this.tauntEnd[side]) continue;
      const a = this.screen(pos[side]), b = this.screen(pos[1 - side]);
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
      g.lineStyle(10, 0xef4444, 0.25).lineBetween(a.x, a.y, b.x, b.y);
      // Chain links: alternating short dashes along the line.
      for (let s = 0; s < d; s += 18) {
        const e = Math.min(d, s + 11);
        g.lineStyle(s % 36 === 0 ? 5 : 3, s % 36 === 0 ? 0xfbbf24 : 0xcbd5e1, 0.95);
        g.lineBetween(a.x + ux * s, a.y + uy * s, a.x + ux * e, a.y + uy * e);
      }
    }
  }

  /** Projectiles from the sim snapshots, interpolated when the same bolt is in both snapshots. */
  private drawProjectiles() {
    const snaps = session.battle!.result.snapshots;
    const f = this.elapsed / TICK;
    const i = Math.min(snaps.length - 1, Math.floor(f + 1e-6));
    const a = snaps[i].proj ?? [], b = snaps[Math.min(snaps.length - 1, i + 1)].proj ?? [];
    const k = Math.min(1, Math.max(0, f - i));
    const g = this.projG;
    g.clear();
    a.forEach((q, n) => {
      const nb = b[n];
      const same = nb && nb[2] === q[2] && nb[3] === q[3] && Math.hypot(nb[0] - q[0], nb[1] - q[1]) < 90;
      const x = same ? q[0] + (nb[0] - q[0]) * k : q[0], y = same ? q[1] + (nb[1] - q[1]) * k : q[1];
      const p = this.screen([x, y]);
      if (this.champs[q[2] as Side].id === 'wren') {
        // Wren shoots arrows: they home on the foe, so point at them (else along the bolt's motion).
        const foe = this.ballPos((1 - q[2]) as Side);
        let ang = Math.atan2(foe.y - p.y, foe.x - p.x);
        if (Math.hypot(foe.x - p.x, foe.y - p.y) < 4 && same) ang = Math.atan2(nb[1] - q[1], nb[0] - q[0]);
        this.drawArrow(g, p.x, p.y, ang, q[3] as 0 | 1 | 2 | 3);
        return;
      }
      const [r, color] = q[3] === 0 ? [7, 0xc4b5fd] : q[3] === 1 ? [13, 0xe879f9] : [11, 0xfde047];
      // Starfall (Lyra's bolt ultimate) flies as spinning gold stars, like the Galaxy's (Roger).
      if (q[3] === 2 && this.champs[q[2] as Side].ult.kind === 'barrage') {
        g.fillStyle(color, 0.25).fillCircle(p.x, p.y, r * 2);
        this.drawStar(g, p.x, p.y, r * 1.6, this.elapsed * 4 + n);
        return;
      }
      g.fillStyle(color, 0.25).fillCircle(p.x, p.y, r * 2);
      g.fillStyle(color, 1).fillCircle(p.x, p.y, r);
      g.fillStyle(0xffffff, 0.9).fillCircle(p.x, p.y, r * 0.45);
    });
  }

  /** An arrow with its tip at (x, y) pointing along `ang`: plain for autos, big glowing shaft for Piercing Arrow, gold for Volley,
   * and a huge crimson arrow with a long streak for the Snarebow's empowered Piercing Arrow (3). */
  private drawArrow(g: Phaser.GameObjects.Graphics, x: number, y: number, ang: number, kind: 0 | 1 | 2 | 3) {
    const [len, w, shaft, head, glow] =
      kind === 3 ? [84, 6, 0xfee2e2, 0xef4444, 0xf43f5e]
      : kind === 1 ? [64, 5, 0xe0f2fe, 0x38bdf8, 0x38bdf8] : kind === 2 ? [40, 3, 0xfef3c7, 0xfbbf24, 0xfde047] : [42, 3, 0xd6b38a, 0xe5e7eb, 0];
    const c = Math.cos(ang), s = Math.sin(ang);
    const at = (along: number, side: number) => ({ x: x + c * along - s * side, y: y + s * along + c * side });
    const tail = at(-len, 0), neck = at(-len * 0.3, 0);
    if (kind === 3) {
      // a long fading streak behind it, and a pulsing glow at the tip
      for (let i = 1; i <= 4; i++) {
        const a0 = at(-len - i * 40, 0), a1 = at(-len - (i - 1) * 40, 0);
        g.lineStyle(w * (5 - i), glow, 0.35 - i * 0.07).lineBetween(a0.x, a0.y, a1.x, a1.y);
      }
      g.fillStyle(glow, 0.3 + 0.15 * Math.sin(this.elapsed * 30)).fillCircle(x, y, 18);
    }
    if (glow) g.lineStyle(w * 4, glow, 0.25).lineBetween(tail.x, tail.y, x, y);
    // shaft
    g.lineStyle(w, shaft, 1).lineBetween(tail.x, tail.y, neck.x, neck.y);
    // head
    const hl = len * 0.32, hw = w * 2.4;
    const b1 = at(-hl, hw), b2 = at(-hl, -hw);
    g.fillStyle(head, 1).fillTriangle(x, y, b1.x, b1.y, b2.x, b2.y);
    // fletching
    const fl = len * 0.22, fw = w * 2;
    for (const sd of [1, -1]) {
      const f0 = at(-len + fl * 0.2, 0), f1 = at(-len - fl * 0.2, sd * fw), f2 = at(-len + fl, 0);
      g.fillStyle(kind === 2 ? 0xfbbf24 : 0xf8fafc, 0.95).fillTriangle(f0.x, f0.y, f1.x, f1.y, f2.x, f2.y);
    }
  }

  // ---------- effects ----------

  private ballPos(side: Side) {
    return { x: this.balls[side].x, y: this.balls[side].y };
  }

  private burst(x: number, y: number, color: number, n = 8) {
    for (let i = 0; i < n; i++) {
      const sq = this.add.rectangle(x, y, 8, 8, color).setDepth(20).setAngle(Math.random() * 90);
      const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 50;
      this.tweens.add({ targets: sq, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, angle: sq.angle + 180, duration: 500 + Math.random() * 300, onComplete: () => sq.destroy() });
    }
  }

  private wave(side: Side, radius: number, color: number, filled: boolean) {
    const { x, y } = this.ballPos(side);
    const g = this.add.graphics().setDepth(9).setPosition(x, y);
    const o = { r: this.rad(side) * AS, a: 0.9 };
    this.tweens.add({
      targets: o, r: radius, a: 0, duration: 450, ease: 'Cubic.easeOut',
      onUpdate: () => {
        g.clear();
        if (filled) g.fillStyle(color, o.a * 0.45).fillCircle(0, 0, o.r);
        g.lineStyle(6, color, o.a).strokeCircle(0, 0, o.r);
      },
      onComplete: () => g.destroy(),
    });
  }

  private show(e: BattleEvent) {
    switch (e.kind) {
      case 'hit': {
        const foe = (1 - e.side) as Side;
        const p = this.ballPos(foe);
        const dmg = Math.round(e.amount - e.blocked);
        const ranged = !e.skill && !!this.champs[e.side].auto?.projectile;
        const hs: Sfx = e.crit ? (e.magic ? 'critMagic' : 'crit') : e.magic ? 'hitMagic' : ranged ? 'hitRanged' : 'hit';
        sfx.play(hs, e.side === 0 ? 1 : 0.9);
        if (e.skill === 'Split Shot') {
          // Tempest Bow's extra arrow lands with the main one: a smaller, paler number beside the target so the two don't stack (Roger, Dec 1).
          floatText(this, p.x + this.rad(foe) * AS + 30, p.y - 8, `-${dmg}`, DMG_COLOR.auto, 22, e.crit ? CRIT_GLOW : undefined);
          break;
        }
        // Number color shows where the damage came from (Roger, Dec 3): autos white, physical skills orange, magic skills purple
        // (ults, burns and item procs count as skills). A crit keeps that color and gets a gold glow, so a crit auto and a crit skill differ.
        floatText(this, p.x + (Math.random() - 0.5) * 40, p.y - 50, `${e.crit ? 'CRIT ' : ''}-${dmg}`, DMG_COLOR[damageKind(e)],
          e.crit ? 38 : e.skill ? 34 : 28, e.crit ? CRIT_GLOW : undefined);
        this.burst(p.x, p.y, e.magic ? 0xa855f7 : 0xdc2626, e.skill ? 12 : 6);
        if (e.skill === 'Recall Slash') this.recallSlash(e.side);
        if (!e.skill && this.champs[e.side].auto?.look === 'dagger') this.daggerJab(e.side, e.crit);
        else if (!e.skill && this.champs[e.side].auto?.look === 'slash') this.swordSlash(e.side, e.crit);
        else if (!e.skill && !this.champs[e.side].auto?.projectile && !this.champs[e.side].auto?.orbit) {
          // swing: a quick line from attacker to target
          const a = this.ballPos(e.side);
          const l = this.add.graphics().setDepth(8);
          l.lineStyle(6, SIDE_COLOR[e.side], 0.9).lineBetween(a.x, a.y, p.x, p.y);
          this.tweens.add({ targets: l, alpha: 0, duration: 200, onComplete: () => l.destroy() });
        }
        break;
      }
      case 'cast': {
        const sk = this.champs[e.side].skills[e.slot];
        sfx.cast(this.champs[e.side].id, e.slot);
        const reach = (this.rad(e.side) + sk.range) * AS;
        const bossTint = BOSS_TINT[this.champs[e.side].id];
        if (bossTint && (sk.fx === 'ring' || sk.fx === 'push')) this.wave(e.side, reach, bossTint, true); // boss area skills: a wave in the boss's colour
        else if (sk.fx === 'bash') this.shieldBash(e.side, reach); // Shield Bash: a shield thrusts into the enemy
        else if (sk.fx === 'ring') this.seismicSlam(e.side, reach); // Seismic Slam: the ground quakes out to the range
        else if (sk.fx === 'push') this.wave(e.side, reach, 0x67e8f9, true);
        else if (sk.fx === 'blink') this.wave(e.side, this.rad(e.side) * AS + 50, 0x6d28d9, true); // Shadowstep: a dark burst where Kesh lands
        else if (sk.fx === 'fist') this.rockfist(e.side); // Rockfist: a punch lands on the enemy
        else if (sk.fx === 'rock') { /* Stonewall: the boulder's landing ('rock' event) is the effect */ }
        else if (sk.fx === 'mine' || sk.fx === 'tar') this.wave(e.side, this.rad(e.side) * AS + 22, sk.fx === 'mine' ? 0xff9a3d : 0x6b4423, false); // traps: a small ring where it is set
        else if (sk.fx === 'buff') this.wave(e.side, this.rad(e.side) * AS + 40, 0xfacc15, true); // Quickdraw: a yellow pulse on the caster
        else this.wave(e.side, this.rad(e.side) * AS + 24, 0xe879f9, false); // bolt: a small flash; the bolt itself flies
        const p = this.ballPos(e.side);
        floatText(this, p.x, p.y - 64, e.skill, sk.fx === 'bash' || sk.fx === 'fist' ? '#fdba74' : '#c4b5fd', 22);
        break;
      }
      case 'heal': {
        const p = this.ballPos(e.side);
        floatText(this, p.x + 30, p.y - 30, `+${Math.round(e.amount)}`, '#86efac', 20);
        break;
      }
      case 'armor': {
        if (e.t === 0) break;
        const p = this.ballPos(e.side);
        floatText(this, p.x, p.y + 50, e.stat === 'dr' ? `🛡️ -${e.amount}% dmg` : `+${e.amount} ${e.stat === 'mr' ? '🧿' : '🛡️'}`, '#cbd5e1', 18);
        break;
      }
      case 'shield': {
        if (e.t > 0) sfx.play('shield');
        const p = this.ballPos(e.side);
        floatText(this, p.x - 30, p.y - 30, `+${e.amount} 🔷`, '#93c5fd', 18);
        break;
      }
      case 'thorns': {
        sfx.play('thorns');
        const p = this.ballPos((1 - e.side) as Side);
        floatText(this, p.x, p.y + 40, `-${e.amount} 🌵`, '#bef264', 18);
        break;
      }
      case 'taunt': {
        this.tauntEnd[e.side] = e.t + e.duration;
        const p = this.ballPos((1 - e.side) as Side);
        floatText(this, p.x, p.y + 56, 'Taunted!', '#f87171', 22);
        break;
      }
      case 'stun': {
        sfx.play('stun');
        // stars circle the target only for Shield Bash's stun (matched by duration), so other stuns look as before
        if (this.champs[e.side].skills.some((s) => s.fx === 'bash' && s.stun === e.duration)) this.stunStars((1 - e.side) as Side, e.duration);
        const p = this.ballPos((1 - e.side) as Side);
        floatText(this, p.x, p.y + 56, 'Stunned', '#fde68a', 18);
        break;
      }
      case 'swing': {
        sfx.play('swing');
        this.weaponSwing(e.side, e.weapon, e.reach, !!e.counter);
        break;
      }
      case 'dash': {
        // Blade Step: a steel wake that follows Varrie from where she started as she charges, then fades.
        sfx.play('swing');
        const a = this.screen([e.x0, e.y0]);
        const g = this.add.graphics().setDepth(8);
        const o = { k: 0 };
        this.tweens.add({
          targets: o, k: 1, duration: (e.dur * 1000 + 350) / this.speed,
          onUpdate: () => {
            const b = this.ballPos(e.side);
            const fade = Math.min(1, Math.max(0, (1 - o.k) * 3));
            g.clear();
            g.lineStyle(this.rad(e.side) * AS * 1.6, 0xe2e8f0, 0.16 * fade).lineBetween(a.x, a.y, b.x, b.y);
            g.lineStyle(5, 0xffffff, 0.7 * fade).lineBetween(a.x, a.y, b.x, b.y);
          },
          onComplete: () => g.destroy(),
        });
        break;
      }
      case 'block': {
        sfx.play('block');
        const p = this.ballPos(e.side);
        this.wave(e.side, this.rad(e.side) * AS + 30, 0x93c5fd, false);
        floatText(this, p.x, p.y - 60, 'Blocked!', '#93c5fd', 24);
        break;
      }
      case 'rock': {
        // Boulder drops in from above: a falling shadow-stone that lands with dust and a thud.
        sfx.play('rockDrop');
        const p = this.screen([e.x, e.y]);
        const R = e.r * AS;
        const fall = this.add.circle(p.x, p.y - 160, R, 0x8a7a66).setDepth(16).setStrokeStyle(3, 0x3b3128);
        this.tweens.add({
          targets: fall, y: p.y, duration: 140, ease: 'Quad.easeIn',
          onComplete: () => {
            fall.destroy();
            this.rubble(p.x, p.y, 10, R + 30);
            this.cameras.main.shake(120, 0.004);
          },
        });
        break;
      }
      case 'rockBlock': {
        sfx.play(e.left > 0 ? 'rockBlock' : 'rockBreak');
        const p = this.screen([e.x, e.y]);
        this.rubble(p.x, p.y, 4, 28);
        break;
      }
      case 'rockGone': {
        const p = this.screen([e.x, e.y]);
        if (e.broke) {
          sfx.play('rockBreak');
          this.rubble(p.x, p.y, 14, 70);
          floatText(this, p.x, p.y - 30, 'Crumbled', '#d6c3a5', 18);
        } else this.rubble(p.x, p.y, 6, 30);
        break;
      }
      case 'trap': {
        const p = this.screen([e.x, e.y]);
        floatText(this, p.x, p.y - 30, 'Trap set', '#d1d5db', 16);
        break;
      }
      case 'trapGone':
        break;
      case 'mine': {
        sfx.play('mineSet');
        break;
      }
      case 'mineGone': {
        const p = this.screen([e.x, e.y]);
        if (e.how === 'pop') {
          sfx.play('minePop');
          this.burst(p.x, p.y, 0x9ca3af, 4);
        } else if (e.look === 'tar') {
          sfx.play('slow');
          this.burst(p.x, p.y, 0x4a2d16, 10);
          const foe = this.ballPos((1 - e.side) as Side);
          floatText(this, foe.x, foe.y + 56, 'Tarred!', '#d6a56b', 22);
        } else {
          sfx.play('mineBoom');
          const ult = this.champs[e.side].ult;
          this.explosion(p.x, p.y, (e.how === 'big' && ult.kind === 'boom' ? ult.blast : 70) * AS, e.how === 'big');
        }
        break;
      }
      case 'snare': {
        sfx.play('stun');
        const p = this.ballPos((1 - e.side) as Side);
        this.wave((1 - e.side) as Side, this.rad((1 - e.side) as Side) * AS + 16, 0x9ca3af, false);
        floatText(this, p.x, p.y + 56, 'Snared!', '#e5e7eb', 22);
        break;
      }
      case 'berserk': {
        if (e.amp <= 0) break;
        const p = this.ballPos(e.side);
        this.wave(e.side, this.rad(e.side) * AS + 40, 0xdc2626, true);
        floatText(this, p.x, p.y + 60, `BERSERK +${Math.round(e.amp * 100)}% dmg`, '#f87171', 24);
        break;
      }
      case 'reset': {
        const p = this.ballPos(e.side);
        // Trapper's Snarebow snares reset Piercing Arrow; Nightfall Kris resets both skills.
        if (this.champs[e.side].id === 'wren') {
          this.wave(e.side, this.rad(e.side) * AS + 30, 0xf43f5e, false);
          floatText(this, p.x, p.y - 56, 'Piercing Arrow ready!', '#fb7185', 18);
        } else floatText(this, p.x, p.y + 56, 'Skills reset!', '#c4b5fd', 18);
        break;
      }
      case 'knock': {
        sfx.play('knock');
        const p = this.ballPos((1 - e.side) as Side);
        floatText(this, p.x, p.y + 56, 'Knocked back', '#67e8f9', 20);
        break;
      }
      case 'grow': {
        sfx.play('grow');
        const p = this.ballPos(e.side);
        this.wave(e.side, e.radius * AS + 18, 0xd6b370, false);
        floatText(this, p.x, p.y + e.radius * AS + 14, `Growth ${e.stacks} · +${e.hp} max HP`, '#e7c98a', 18);
        break;
      }
      case 'slow': {
        sfx.play('slow');
        const p = this.ballPos((1 - e.side) as Side);
        floatText(this, p.x, p.y + 56, 'Slowed', '#a5b4fc', 18);
        break;
      }
      case 'ult': {
        this.ultCount[e.side]++;
        const ult = this.champs[e.side].ult;
        const p = this.ballPos(e.side);
        sfx.ult(this.champs[e.side].id);
        this.ultLine(e.side, p);
        if (ult.kind === 'grow') {
          this.wave(e.side, (this.rad(e.side) + ult.range) * AS, 0xa16207, true);
          this.cameras.main.shake(220, 0.008);
          floatText(this, p.x, p.y - 80, `${ult.name.toUpperCase()}! ${ult.icon} +${e.amount} HP`, '#fbbf24', 30);
        } else if (ult.kind === 'taunt') {
          this.wave(e.side, 170, 0xef4444, true);
          this.cameras.main.shake(160, 0.006);
          floatText(this, p.x, p.y - 80, `${ult.name.toUpperCase()}! ${ult.icon} +${e.amount} 🔷 🌵`, hex(C.accent), 30);
        } else if (ult.kind === 'recall') {
          // Blade Recall: the flying blades are the show; a steel flash and the blade count.
          this.cameras.main.flash(160, 90, 100, 120);
          floatText(this, p.x, p.y - 80, `${ult.name.toUpperCase()}! ${ult.icon} ×${e.amount}`, '#e2e8f0', 30);
        } else if (ult.kind === 'boom') {
          // Big Boom: each mine's own explosion ('mineGone' big) is the show; a warm flash ties them together.
          this.cameras.main.flash(200, 120, 60, 10);
          floatText(this, p.x, p.y - 80, `${ult.name.toUpperCase()}! ${ult.icon} ×${e.amount}`, '#fb923c', 30);
        } else if (ult.kind === 'nova') {
          this.bossUlt(e.side, ult.look, ult.range);
          floatText(this, p.x, p.y - 80, `${ult.name.toUpperCase()}! ${ult.icon}`, '#fde68a', 30);
        } else {
          this.wave(e.side, 200, 0xfde047, false);
          this.cameras.main.flash(180, 60, 40, 120);
          floatText(this, p.x, p.y - 80, `${ult.name.toUpperCase()}! ${ult.icon}`, '#fde047', 30);
        }
        break;
      }
      case 'revive': {
        sfx.play('revive');
        const p = this.ballPos(e.side);
        this.wave(e.side, 120, 0xfde68a, true);
        floatText(this, p.x, p.y - 80, `REVIVED! ${e.amount} HP`, '#fde68a', 30);
        break;
      }
      case 'veil': {
        sfx.play('veil');
        const p = this.ballPos(e.side);
        this.wave(e.side, this.rad(e.side) * AS + 20, 0x4c1d95, false);
        floatText(this, p.x, p.y + 56, 'Veiled', '#c4b5fd', 18);
        break;
      }
      case 'stasis': {
        sfx.play('stasis');
        const p = this.ballPos(e.side);
        this.wave(e.side, 90, 0xfde68a, false);
        floatText(this, p.x, p.y - 80, `INVULNERABLE ${e.duration}s`, '#fde68a', 26);
        break;
      }
      case 'phase': {
        // A boss hits half HP and changes: a banner, a shake, and for Vyraxis a lift into the air.
        const p = this.ballPos(e.side);
        sfx.ult(this.champs[e.side].id);
        this.cameras.main.shake(260, 0.01);
        this.wave(e.side, 160, 0xfde68a, false);
        floatText(this, W / 2, AY + 80, `${this.champs[e.side].name.toUpperCase()} · ${e.name}!`, '#fde68a', 30);
        if (e.fly) {
          const ball = this.balls[e.side];
          this.tweens.add({ targets: ball, scale: 1.35, alpha: 0.45, duration: 300, yoyo: true, hold: Math.max(0, e.fly * 1000 / this.speed - 600), onComplete: () => ball.setScale(1).setAlpha(1) });
          floatText(this, p.x, p.y + 60, 'In the air', '#fca5a5', 18);
        }
        break;
      }
      case 'plate': {
        const p = this.ballPos(e.side);
        this.burst(p.x, p.y, 0xc9a24a, 10);
        sfx.play('block');
        floatText(this, p.x, p.y + 60, `Plate off! ${e.left} left`, '#fde68a', 20);
        break;
      }
      case 'phylGone': {
        const p = this.screen([e.x, e.y]);
        this.burst(p.x, p.y, 0x7ff0ff, 14);
        this.cameras.main.flash(140, 60, 160, 180);
        sfx.play('block');
        floatText(this, p.x, p.y - 40, 'Phylactery smashed!', '#7ff0ff', 22);
        break;
      }
      case 'fireball': {
        const p = this.screen([e.x, e.y]);
        this.explosion(p.x, p.y, e.r * AS * 1.1, false);
        break;
      }
      case 'fatigue': {
        sfx.play('fatigue');
        this.frame.clear();
        this.frame.lineStyle(10, 0xc084fc, 0.8).strokeRect(AX - 14, AY - 14, ARENA.w * AS + 28, ARENA.h * AS + 28);
        this.tweens.add({ targets: this.frame, alpha: { from: 1, to: 0 }, duration: 600 });
        floatText(this, W / 2, AY + 30, `Fatigue -${e.amount}`, '#c084fc', 24);
        break;
      }
    }
  }

  /** Boss ultimates: a steam beam at the enemy, a dragonfire blast, a crown of ash or a grave-cold burst. */
  private bossUlt(side: Side, look: 'beam' | 'crown' | 'raise' | 'inferno', range: number) {
    const a = this.ballPos(side), b = this.ballPos((1 - side) as Side);
    if (look === 'beam') {
      const g = this.add.graphics().setDepth(16);
      const o = { w: 34, a: 1 };
      this.tweens.add({
        targets: o, w: 6, a: 0, duration: 520, ease: 'Cubic.easeIn',
        onUpdate: () => {
          g.clear();
          g.lineStyle(o.w * 2, 0xff7a1a, o.a * 0.35).lineBetween(a.x, a.y, b.x, b.y);
          g.lineStyle(o.w, 0xffd84d, o.a).lineBetween(a.x, a.y, b.x, b.y);
          g.lineStyle(o.w * 0.35, 0xffffff, o.a).lineBetween(a.x, a.y, b.x, b.y);
        },
        onComplete: () => g.destroy(),
      });
      this.cameras.main.shake(200, 0.007);
    } else if (look === 'inferno') {
      this.wave(side, (this.rad(side) + range) * AS, 0xff7a1a, true);
      this.explosion(b.x, b.y, 90, true);
    } else if (look === 'crown') {
      this.wave(side, (this.rad(side) + range) * AS, 0x8b5cf6, true);
      this.burst(b.x, b.y, 0xc084fc, 12);
      this.cameras.main.flash(160, 60, 20, 90);
    } else {
      this.wave(side, 180, 0x7ff0ff, true);
      this.cameras.main.flash(140, 40, 120, 140);
    }
  }

  /** Ultimate voice line: a callout over the ball and a spoken cue (lines rotate; see data/voiceLines.ts). */
  private ultLine(side: Side, p: { x: number; y: number }) {
    const v = ULT_VOICE[this.champs[side].id];
    if (!v?.lines.length) return;
    const line = v.lines[(this.ultCount[side] - 1) % v.lines.length];
    const y = Math.max(AY + 30, p.y - 130);
    const t = text(this, Phaser.Math.Clamp(p.x, 200, W - 200), y, `“${line}”`, 26, v.color, { fontStyle: 'italic bold', stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5).setDepth(55).setScale(0.6);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, y: y - 30, alpha: 0, delay: 1300, duration: 600, onComplete: () => t.destroy() });
    voice.say(line, { pitch: v.pitch, rate: v.rate, voice: v.voice });
  }

  /** Wall bounces and the two balls knocking together, read from the snapshots (positions are clamped to the walls). */
  private bounceSounds() {
    const snaps = session.battle!.result.snapshots;
    const upto = Math.min(snaps.length - 1, Math.floor(this.elapsed / TICK + 1e-6));
    if (upto - this.bounceSnap > 10) this.bounceSnap = upto - 10; // after a pause or a long frame, don't replay a burst
    const atWall = (s: Snapshot, sd: Side) => {
      const [x, y] = s.pos[sd], r = s.size[sd] + 1;
      return x <= r || y <= r || x >= ARENA.w - r || y >= ARENA.h - r;
    };
    const onRock = (s: Snapshot, sd: Side) =>
      (s.rocks ?? []).some(([x, y, r]) => Math.hypot(s.pos[sd][0] - x, s.pos[sd][1] - y) <= s.size[sd] + r + 1.5);
    const touching = (s: Snapshot) => Math.hypot(s.pos[0][0] - s.pos[1][0], s.pos[0][1] - s.pos[1][1]) <= s.size[0] + s.size[1] + 1.5;
    for (let k = this.bounceSnap + 1; k <= upto; k++) {
      const a = snaps[k - 1], b = snaps[k];
      for (const sd of [0, 1] as Side[]) if (atWall(b, sd) && !atWall(a, sd)) sfx.play('wall', sd === 0 ? 1.1 : 0.9);
      if (touching(b) && !touching(a)) sfx.play('clash');
      for (const sd of [0, 1] as Side[]) if (onRock(b, sd) && !onRock(a, sd)) sfx.play('rockBump', sd === 0 ? 1.1 : 0.9);
    }
    this.bounceSnap = Math.max(this.bounceSnap, upto);
  }

  /** True while the fight is playing back (not paused, not on the results panel); read by ui/frameRate.ts. */
  get playing() {
    return !this.done && !this.paused;
  }

  update(_time: number, delta: number) {
    if (this.done || this.dying || this.paused) return;
    const battle = session.battle!;
    if (!this.slowmo && battle.result.duration - this.elapsed <= SLOWMO_SIM) this.startSlowmo();
    this.elapsed = Math.min(battle.result.duration, this.elapsed + (delta / 1000) * (this.slowmo ? SLOWMO_RATE : this.speed));
    const events = battle.result.events;
    let shown = 0;
    while (this.nextEvent < events.length && events[this.nextEvent].t <= this.elapsed) {
      this.drawState();
      if (shown++ < 8) this.show(events[this.nextEvent]);
      else if (events[this.nextEvent].kind === 'ult') this.ultCount[(events[this.nextEvent] as { side: Side }).side]++;
      this.nextEvent++;
    }
    this.bounceSounds();
    this.drawState();
    if (this.slowmo) this.followFight(delta);
    if (this.elapsed >= battle.result.duration) this.playDeath();
  }

  /** Killing blow coming: slow everything down and zoom in a little. */
  private startSlowmo() {
    this.slowmo = true;
    this.tweens.timeScale = SLOWMO_RATE;
    this.cameras.main.zoomTo(1.12, 300, 'Sine.easeOut');
  }

  /** During the slow motion the camera drifts toward the two fighters (both stay in view at this zoom). */
  private followFight(delta: number) {
    const cam = this.cameras.main;
    const [a, b] = this.balls;
    const ax = AX + (ARENA.w * AS) / 2, ay = AY + (ARENA.h * AS) / 2;
    const tx = (ax + (a.x + b.x) / 2) / 2, ty = (ay + (a.y + b.y) / 2) / 2;
    const k = Math.min(1, delta / 150);
    cam.centerOn(cam.midPoint.x + (tx - cam.midPoint.x) * k, cam.midPoint.y + (ty - cam.midPoint.y) * k);
  }

  /** The loser's ball flashes, bursts into shards and shrinks away; then the results panel opens. */
  private playDeath() {
    if (this.dying || this.done) return;
    this.dying = true;
    this.tweens.timeScale = 1;
    const battle = session.battle!;
    const won = battle.result.winner === 0;
    const loser = (1 - battle.result.winner) as Side;
    const ball = this.balls[loser];
    voice.stop();
    sfx.play('death', won ? 0.8 : 1);
    this.shieldRing[loser].clear();
    // The loser's orbiting weapon goes with them.
    const { pos, wpn } = this.stateAt();
    wpn[loser] = null;
    this.drawWeapons(pos, wpn);
    this.cameras.main.shake(180, 0.006);

    // White flash over the ball, then pop and shrink away with a spin.
    const r = this.rad(loser) * AS;
    const flash = this.add.circle(ball.x, ball.y, r + 4, 0xffffff, 0.95).setDepth(12);
    this.tweens.add({ targets: flash, alpha: 0, scale: 1.8, duration: 260, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });
    this.tweens.chain({
      targets: ball,
      tweens: [
        { scale: 1.2, duration: 110, ease: 'Quad.easeOut' },
        { scale: 0, angle: 200, alpha: 0, duration: DEATH_MS - 200, ease: 'Back.easeIn' },
      ],
    });
    // Shards in the loser's colour.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const d = r * (1.4 + Math.random() * 1.2);
      const shard = this.add.circle(ball.x, ball.y, 4 + Math.random() * 5, i % 3 ? SIDE_COLOR[loser] : 0xffffff, 1).setDepth(12);
      this.tweens.add({
        targets: shard, x: ball.x + Math.cos(a) * d, y: ball.y + Math.sin(a) * d, alpha: 0, scale: 0.3,
        duration: 380 + Math.random() * 200, ease: 'Cubic.easeOut', onComplete: () => shard.destroy(),
      });
    }
    this.time.delayedCall(DEATH_MS + 120, () => this.finish());
  }

  /** Overlay with a fighter's backpack and stats. The fight pauses while it is open. */
  private showBackpack(side: Side) {
    if (this.peek) this.peek.destroy();
    this.paused = true;
    const battle = session.battle!;
    const board: Board = side === 0 ? battle.playerBoard : battle.enemyBoard;
    const name = side === 0 ? 'Your' : `${battle.enemyName}'s`;
    const root = this.add.container(0, 0).setDepth(this.done ? 90 : 70);
    this.peek = root;
    const shade = this.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0).setInteractive();
    const PY = 150, PH = 920;
    const g = this.add.graphics();
    g.fillStyle(0x1b1828, 1).fillRoundedRect(16, PY, W - 32, PH, 18);
    g.lineStyle(3, SIDE_COLOR[side], 1).strokeRoundedRect(16, PY, W - 32, PH, 18);
    root.add([shade, g, text(this, W / 2, PY + 36, `🎒 ${name} backpack`, 28, '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5)]);

    const cell = 72, gx = (W - BOARD_W * cell) / 2, gy = PY + 76;
    const slots = this.add.graphics();
    slots.fillStyle(0x12101b, 1).fillRoundedRect(gx - 6, gy - 6, BOARD_W * cell + 12, BOARD_H * cell + 12, 10);
    root.add(slots);
    const info = text(this, 40, gy + BOARD_H * cell + 200, 'Tap an item to see what it does.', 18, '#a59fc0', { wordWrap: { width: W - 80 }, lineSpacing: 4 });
    for (const b of board.bags) {
      const t = drawItem(this, b.defId, b.rot, cell);
      t.setPosition(gx + b.x * cell, gy + b.y * cell);
      root.add(t);
    }
    for (const it of board.items) {
      const t = drawItem(this, it.defId, it.rot, cell);
      t.setPosition(gx + it.x * cell, gy + it.y * cell);
      const def = getDef(it.defId);
      const z = this.add.zone(gx + it.x * cell, gy + it.y * cell, t.getData('pw'), t.getData('ph')).setOrigin(0).setInteractive({ useHandCursor: true });
      z.on('pointerup', () => info.setText(`${def.icon} ${def.name}\n${'desc' in def ? def.desc : ''}`).setColor('#f3efe0'));
      root.add([t, z]);
    }

    const st = computeStats(this.champs[side].id, session.run!.round, board);
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const lines = [
      `❤️ ${st.maxHp} HP   ⚔️ ${st.ad} AD   ✨ ${st.ap} AP   ⚡ +${pct(st.as)} AS`,
      `🛡️ ${st.armor} armor   🧿 ${st.mr} MR   🎯 ${pct(st.crit)} crit   🩸 ${pct(st.lifesteal)} lifesteal`,
      `💧 ${st.startMana} start mana, +${st.manaRegen}/s   ⏱️ ${st.haste} haste (-${pct(1 - hasteMult(st.haste))} cooldowns)   🌿 ${st.regen} regen/s   🌵 ${st.thorns} thorns`,
      `🩸 Lifesteal: heals from basic attacks only`,
      `🌵 Thorns: hits back on enemy attacks, skills and ultimates`,
    ];
    root.add(text(this, 40, gy + BOARD_H * cell + 26, lines.join('\n'), 18, '#e7e2f7', { lineSpacing: 10 }));
    root.add(info);

    const other = (1 - side) as Side;
    const close = () => { root.destroy(); this.peek = undefined; this.paused = false; };
    const b1 = button(this, W / 2 - 160, PY + PH - 60, 280, 70, other === 0 ? '🎒 Your bag' : '🎒 Their bag', () => this.showBackpack(other), { size: 24 });
    const b2 = button(this, W / 2 + 160, PY + PH - 60, 280, 70, this.done ? '✕ Close' : '▶ Resume', close, { size: 24, fill: 0x166534 });
    root.add([b1, b2]);
  }

  /** A board drawn small and centred in the given box, cropped to its bags. */
  private miniBoard(board: Board, x: number, y: number, w: number, h: number) {
    const c = this.add.container(0, 0);
    const cells = [...board.bags, ...board.items].flatMap((p) => {
      const { w: pw, h: ph } = size(p.defId, p.rot);
      return [[p.x, p.y], [p.x + pw, p.y + ph]];
    });
    if (!cells.length) return c;
    const x0 = Math.min(...cells.map((q) => q[0])), y0 = Math.min(...cells.map((q) => q[1]));
    const x1 = Math.max(...cells.map((q) => q[0])), y1 = Math.max(...cells.map((q) => q[1]));
    const cell = Math.min(48, w / (x1 - x0), h / (y1 - y0));
    const ox = x + (w - (x1 - x0) * cell) / 2 - x0 * cell, oy = y + (h - (y1 - y0) * cell) / 2 - y0 * cell;
    for (const p of [...board.bags, ...board.items]) c.add(drawItem(this, p.defId, p.rot, cell).setPosition(ox + p.x * cell, oy + p.y * cell));
    return c;
  }

  /** Skill popup during the fight; pauses until closed. */
  /** Show one ability's range (or none). Only one is shown at a time. */
  private selectRange(sel: { side: Side; slot: number } | undefined) {
    this.rangeSel = sel;
    if (sel) {
      const champ = this.champs[sel.side];
      const name = sel.slot === ATTACK ? 'Basic attack' : sel.slot < 2 ? champ.skills[sel.slot].name : champ.ult.name;
      this.infoBtn.setY(this.tiles[sel.side].y + 30).setVisible(sel.slot !== ATTACK);
      this.rangeLabel.setText(name);
    } else this.infoBtn.setVisible(false);
    this.rangeLabel.setVisible(!!sel);
    if (this.bars.length) this.drawState();
  }

  /** Reach from the edge of the ball (arena units), or null when it reaches anywhere in the arena. */
  private reach(side: Side, slot: number): number | null {
    const champ = this.champs[side];
    if (slot === ATTACK) return champ.auto?.orbit ? champ.auto.orbit.length : champ.body.attackRange;
    if (slot < 2) {
      const sk = champ.skills[slot];
      if (sk.weaponSwing) {
        const board = side === 0 ? session.battle!.playerBoard : session.battle!.enemyBoard;
        return computeStats(champ.id, session.run!.round, board).swingReach ?? sk.range;
      }
      return sk.range;
    }
    return champ.ult.kind === 'grow' || champ.ult.kind === 'taunt' || champ.ult.kind === 'recall' || champ.ult.kind === 'nova' ? champ.ult.range : null;
  }

  /** Draw the selected ability's range around its champion, following the ball. */
  private drawRange(pos: [number, number][]) {
    const g = this.rangeG;
    g.clear();
    const sel = this.rangeSel;
    if (!sel) return;
    const col = SIDE_COLOR[sel.side];
    const reach = this.reach(sel.side, sel.slot);
    const c = this.screen(pos[sel.side]);
    const name = this.rangeLabel.text.split('\n')[0];
    if (reach == null) {
      // Ultimates that fire from anywhere: tint the whole arena.
      g.fillStyle(col, 0.12).fillRect(AX, AY, ARENA.w * AS, ARENA.h * AS);
      g.lineStyle(4, col, 0.8).strokeRect(AX + 2, AY + 2, ARENA.w * AS - 4, ARENA.h * AS - 4);
      this.rangeLabel.setText(`${name}\nreaches the whole arena`).setPosition(AX + (ARENA.w * AS) / 2, AY + 30);
      return;
    }
    const R = (this.rad(sel.side) + reach) * AS;
    g.fillStyle(col, 0.16).fillCircle(c.x, c.y, R);
    g.lineStyle(3, 0xffffff, 0.9).strokeCircle(c.x, c.y, R);
    g.lineStyle(2, col, 1).strokeCircle(c.x, c.y, R + 3);
    // Keep the label inside the arena: above the ring, or below it near the top wall.
    const above = c.y - R - 16 > AY + 14;
    const ly = Phaser.Math.Clamp(above ? c.y - R - 16 : c.y + R + 16, AY + 22, AY + ARENA.h * AS - 22);
    const lx = Phaser.Math.Clamp(c.x, AX + 90, AX + ARENA.w * AS - 90);
    this.rangeLabel.setText(`${name}\nrange ${reach}`).setPosition(lx, ly);
  }

  /** "Details" button beside the selected ability's row: opens the full skill card. */
  private makeInfoButton() {
    const x = tileX(2) + TILE_W + 16 + 50;
    const c = this.add.container(x, 0).setDepth(6).setVisible(false);
    const g = this.add.graphics();
    g.fillStyle(0x2a2440, 1).fillRoundedRect(-50, -30, 100, 60, 12);
    g.lineStyle(2, 0xc8a24a, 1).strokeRoundedRect(-50, -30, 100, 60, 12);
    const zone = this.add.zone(-56, -40, 112, 80).setOrigin(0).setData('keepRange', true).setInteractive({ useHandCursor: true });
    zone.on('pointerup', () => {
      const sel = this.rangeSel;
      if (sel && sel.slot !== ATTACK) this.showSkill(sel.side, sel.slot);
    });
    c.add([g, text(this, 0, 0, 'ⓘ Details', 17, '#fde68a', { fontStyle: 'bold' }).setOrigin(0.5), zone]);
    return c;
  }

  private showSkill(side: Side, slot: number) {
    if (this.done) return;
    this.peek?.destroy();
    this.paused = true;
    const battle = session.battle!;
    const st = computeStats(this.champs[side].id, session.run!.round, side === 0 ? battle.playerBoard : battle.enemyBoard);
    this.peek = showSkillInfo(this, this.champs[side], st, slot, {
      color: SIDE_COLOR[side],
      buildLabel: side === 0 ? 'your build' : `${battle.enemyName}'s build`,
      onClose: () => { this.peek = undefined; this.paused = false; },
    });
  }

  /** Per-side totals for the end-of-fight review. */
  private reviewStats() {
    return reviewStats(session.battle!.result, session.battle!.champions);
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    const deathPlayed = this.dying;
    this.tweens.timeScale = 1;
    const cam = this.cameras.main;
    cam.panEffect.reset();
    cam.zoomEffect.reset();
    cam.setZoom(1).centerOn(W / 2, H / 2);
    if (this.peek) { this.peek.destroy(); this.peek = undefined; this.paused = false; }
    const run = session.run!;
    const battle = session.battle!;
    this.elapsed = battle.result.duration;
    this.drawState();
    const won = battle.result.winner === 0;
    applyResult(run, battle);
    saveRun(run);
    if (!deathPlayed) {
      voice.stop();
      sfx.play('death', won ? 0.8 : 1);
    }
    this.time.delayedCall(450, () => sfx.play(won ? 'win' : 'lose'));

    const shade = this.add.graphics().setDepth(80);
    shade.fillStyle(0x000000, 0.7).fillRect(0, 0, W, H);
    shade.setInteractive(new Phaser.Geom.Rectangle(0, 0, W, H), Phaser.Geom.Rectangle.Contains);
    const box = this.add.container(W / 2, H / 2).setDepth(81);
    const BH = 1200, top = -BH / 2;
    const g = this.add.graphics();
    g.fillStyle(C.panel, 1).fillRoundedRect(-330, top, 660, BH, 24);
    g.lineStyle(4, won ? C.good : C.bad, 1).strokeRoundedRect(-330, top, 660, BH, 24);
    box.add(g);
    box.add(text(this, 0, top + 56, won ? 'Victory' : 'Defeat', 52, won ? hex(C.good) : hex(C.bad), { fontStyle: 'bold' }).setOrigin(0.5));
    const lost = battle.boss ? BOSS_LOSS_LIVES : 1;
    const rec = text(this, 0, top + 112, isGauntlet(run)
      ? `${won ? (battle.boss ? '👑 Boss down' : '+1 win') : `-${lost} ${lost === 1 ? 'life' : 'lives'}`}    👑 ${run.bosses ?? 0}/${BOSS_ROUNDS.length}    ❤️ ${run.lives}`
      : `${won ? '+1 trophy' : '-1 life'}    🏆 ${run.wins}/10    ❤️ ${run.lives}`, 24, '#e7e2f7').setOrigin(0.5);
    box.add(rec);
    // Streak after this fight; a loss ends it, so the badge only shows on a win.
    box.add(streakBadge(this, rec.width / 2 + 16, top + 112, winStreak(run), { size: 20 }));
    let y = top + 150;
    {
      const g0 = battle.ghost;
      const line = battle.boss
        ? won
          ? run.reward ? `👑 You beat ${battle.enemyName}! Pick your reward in the shop: 1 of 3 Epics or 2 Satchels.` : runWon(run) ? `👑 You beat ${battle.enemyName} and cleared the Gauntlet!` : `👑 You beat ${battle.enemyName}!`
          : `👑 ${battle.enemyName} was too strong: bosses cost ${BOSS_LOSS_LIVES} lives.`
        : g0
        ? `👻 You fought ${battle.enemyName}'s recorded board from round ${run.history[run.history.length - 1].round} (they had 🏆${g0.wins} ❤️${g0.lives})` +
          (g0.dropped.length ? `\nNo longer in the game, left out: ${g0.dropped.join(', ')}` : '')
        : run.tutorial ? '🎓 Practice fight. In real runs you fight other players\' recorded boards.'
        : '🤖 No player board recorded for this round yet, so you fought a bot';
      box.add(text(this, 0, y, line, 16, battle.boss ? '#fde68a' : g0 ? '#c4b5fd' : '#a59fc0', { align: 'center', wordWrap: { width: 620 } }).setOrigin(0.5, 0));
      y += g0?.dropped.length ? 50 : 28;
    }
    const used = battle.playerBoard.items.filter((i) => isConsumable(i.defId)).map((i) => ITEM_BY_ID[i.defId].name);
    if (used.length) {
      box.add(text(this, 0, y, `🍽️ Used up: ${used.join(', ')}`, 16, '#fca5a5', { align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5, 0));
      y += 28;
    }
    if (battle.merged.length) {
      box.add(text(this, 0, y, `✨ Merged: ${battle.merged.join(', ')}`, 18, '#fde68a', { align: 'center', wordWrap: { width: 600 } }).setOrigin(0.5, 0));
      y += 34;
    }

    // Both bags first (tap one for item details), then the fight review.
    y += 6;
    for (const side of [0, 1] as Side[]) {
      const bx = side === 0 ? -316 : 8, bw = 308, bh = 230;
      const pg = this.add.graphics();
      pg.fillStyle(0x12101b, 1).fillRoundedRect(bx, y, bw, bh, 12);
      pg.lineStyle(2, SIDE_COLOR[side], 1).strokeRoundedRect(bx, y, bw, bh, 12);
      box.add(pg);
      const who = side === 0 ? 'You' : battle.enemyName;
      box.add(fitText(text(this, bx + 12, y + 8, `🎒 ${who}`, 18, hex(SIDE_COLOR[side]), { fontStyle: 'bold' }), bw - 130));
      box.add(text(this, bx + bw - 12, y + 10, 'tap for details', 13, '#6b6585').setOrigin(1, 0));
      box.add(this.miniBoard(side === 0 ? battle.playerBoard : battle.enemyBoard, bx + 10, y + 38, bw - 20, bh - 48));
      const z = this.add.zone(bx, y, bw, bh).setOrigin(0).setInteractive({ useHandCursor: true });
      z.on('pointerup', () => this.showBackpack(side));
      box.add(z);
    }
    y += 230 + 8;

    // Fight review: You vs enemy.
    const st = this.reviewStats();
    const last = battle.result.snapshots[battle.result.snapshots.length - 1];
    const T = battle.result.totals;
    const n = (v: number) => Math.round(v);
    const both = (f: (x: (typeof T)[0]) => number) => [n(f(T[0])), n(f(T[1]))] as const;
    const row = (label: string, f: (x: (typeof T)[0]) => number): [string, number, number] => [label, ...both(f)];
    const anyOf = (f: (x: (typeof T)[0]) => number) => both(f).some((v) => v > 0);
    const dealt = (x: (typeof T)[0]) => x.dealt.auto + x.dealt.skill + (x.dealt.ult ?? 0) + x.dealt.thorns;
    const taken = (x: (typeof T)[0]) => x.taken.enemy + x.taken.fatigue;
    const healed = (x: (typeof T)[0]) => x.healed.regen + x.healed.lifesteal + x.healed.items + x.healed.revive;
    const rows: [string, string | number, string | number][] = [
      ['Fight length', `${battle.result.duration.toFixed(1)}s`, ''],
      ['HP left', `${last.hp[0]} / ${last.maxHp[0]}`, `${last.hp[1]} / ${last.maxHp[1]}`],
      row('Damage dealt', dealt),
      row('  Basic attacks', (x) => x.dealt.auto),
      row('  Skills', (x) => x.dealt.skill),
      ...(anyOf((x) => x.dealt.ult ?? 0) ? [row('  Ultimate', (x) => x.dealt.ult ?? 0)] : []),
      ...(anyOf((x) => x.dealt.thorns) ? [row('  Thorns', (x) => x.dealt.thorns)] : []),
      ['  Physical / magic', `${n(T[0].dealt.physical)} / ${n(T[0].dealt.magic)}`, `${n(T[1].dealt.physical)} / ${n(T[1].dealt.magic)}`],
      ['Biggest hit', st[0].biggest, st[1].biggest],
      row('Damage taken', taken),
      ...(anyOf((x) => x.taken.fatigue) ? [row('  From fatigue', (x) => x.taken.fatigue)] : []),
      row('  Soaked by shields', (x) => x.absorbed),
      row('Stopped by armor / MR', (x) => x.mitigated),
      ...(anyOf((x) => x.invulnerable) ? [row('Stopped by invulnerability', (x) => x.invulnerable)] : []),
      row('Healing', healed),
      row('  Regen', (x) => x.healed.regen),
      row('  Lifesteal', (x) => x.healed.lifesteal),
      ...(anyOf((x) => x.healed.items) ? [row('  Potions', (x) => x.healed.items)] : []),
      ...(anyOf((x) => x.healed.revive) ? [row('  Revive', (x) => x.healed.revive)] : []),
      row('Shields gained', (x) => x.shieldGained),
      ['Basic attacks / crits', `${st[0].autos} / ${st[0].crits}`, `${st[1].autos} / ${st[1].crits}`],
      ['Skills cast / stuns', `${st[0].casts} / ${st[0].stuns}`, `${st[1].casts} / ${st[1].stuns}`],
      ['Ultimates fired', ...st.map((x) => (x.ultTimes.length ? `${x.ultTimes.length}× (first ${x.ultTimes[0].toFixed(1)}s)` : '—'))] as [string, string, string],
    ];
    // Lower is better for damage taken.
    const lowerBetter = new Set(['Damage taken', '  From fatigue']);
    const cx = [-300, 130, 250];
    const tg = this.add.graphics();
    box.add(tg);
    y += 14;
    box.add(text(this, cx[1], y, 'You', 20, hex(SIDE_COLOR[0]), { fontStyle: 'bold' }).setOrigin(0.5, 0));
    box.add(fitText(text(this, cx[2], y, battle.enemyName, 20, hex(SIDE_COLOR[1]), { fontStyle: 'bold' }).setOrigin(0.5, 0), 116));
    y += 30;
    rows.forEach(([label, a, b], i) => {
      if (i % 2 === 0) tg.fillStyle(0xffffff, 0.04).fillRect(-316, y - 3, 632, 28);
      const sub = label.startsWith('  ');
      box.add(text(this, cx[0] + (sub ? 20 : 0), y, label.trim(), sub ? 15 : 17, sub ? '#a59fc0' : '#e7e2f7'));
      const na = typeof a === 'number' ? a : NaN, nb = typeof b === 'number' ? b : NaN;
      const lb = lowerBetter.has(label);
      const better = (v: number, o: number) => (!isNaN(v) && !isNaN(o) && (lb ? v < o : v > o) ? '#86efac' : '#f3efe0');
      box.add(text(this, cx[1], y, String(a), sub ? 15 : 17, better(na, nb), { fontStyle: 'bold' }).setOrigin(0.5, 0));
      box.add(text(this, cx[2], y, String(b), sub ? 15 : 17, better(nb, na), { fontStyle: 'bold' }).setOrigin(0.5, 0));
      y += 28;
    });
    box.add(text(this, -316, y + 6, 'Damage is counted after the target\'s armor and MR. "Stopped by armor / MR" is what your own defenses blocked.', 13, '#6b6585', { wordWrap: { width: 632 } }));

    const over = isOver(run);
    box.add(button(this, 0, BH / 2 - 52, 440, 72, over ? 'See results' : tutorialOver(run) ? 'Finish tutorial' : 'Next round', () => {
      session.battle = null;
      // Always pass data: Phaser reuses a scene's last start data otherwise (an old run's history).
      this.scene.start(over ? 'end' : 'shop', over ? { finished: true } : undefined);
    }, { size: 30, fill: 0x166534 }));
    box.setScale(0.8).setAlpha(0);
    this.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 220, ease: 'Back.easeOut' });
  }
}

/** Short label for the opponent's source, shown at the top of the fight. */
function opponentTag(battle: BattleSetup): string {
  if (session.run?.tutorial) return '🎓 Practice fight';
  if (battle.enemySource === 'boss') return '👑 Gauntlet boss';
  if (battle.enemySource !== 'ghost' || !battle.ghost) return '🤖 Bot opponent';
  return `👻 Player ghost · 🏆${battle.ghost.wins} ❤️${battle.ghost.lives}`;
}
