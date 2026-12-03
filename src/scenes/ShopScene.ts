import Phaser from 'phaser';
import { getDef, priceOf, craftCost, sellValue, CHAMPIONS, ITEM_BY_ID, RECIPES, SHAPES } from '../data';
import { BOARD_H, BOARD_W, canPlaceBag, canPlaceItem, cellsOf, recipeFor, neighbours, pendingMerges, size, shapeCells, cellCount, type Placed, type Rot } from '../game/grid';
import { computeStats } from '../sim/combat';
import {
  BENCH_SIZE, REROLL_COST, WINS_TO_WIN, buy, opponentPool, type PoolSlot, canMove, buyTo, canSell, combineOnto, fight, find, move, reroll, rotate, saveRun, sell, toggleLock, winStreak, type Where,
} from '../game/run';
import { streakBadge } from '../ui/streakBadge';
import { session } from '../game/session';
import { drawItem, inlineItems, itemIcon, outlineCells } from '../ui/itemView';
import { SKILL_ICON, scalingTag, showSkillInfo } from '../ui/skillInfo';
import { isRecommendedItem, showBuildInfo } from '../ui/buildInfo';
import { drawShapeFit, recipesUsing, resultCard, showRecipesFor } from '../ui/recipeView';
import { C, H, RARITY_COLOR, RARITY_FILL, W, button, fitText, floatText, hex, text } from '../ui/theme';
import { sfx } from '../audio/sfx';
import { soundButton } from '../ui/soundButton';
import { champIcon } from '../ui/championView';
import { DAMAGE_TEXT, damageBadge, damageShort } from '../ui/damageBadge';
import { SECONDARY_TAP } from '../ui/singleTouch';
import { tutorialEnemy } from '../game/tutorial';
import { setTarget, targetPlan, type TargetPlan } from '../game/target';
import { BOSS_ROUNDS, GAUNTLET_ROUNDS, boonText, bossFor, bossName, dayKey, isGauntlet, nextBoss } from '../game/gauntlet';
import { showBossInfo, showRewardPicker, showSpoilsPicker } from '../ui/gauntletView';
import { tutorialAllows, type Action } from '../game/tutorial';
import { TutorialCoach, type CoachLayout } from '../ui/tutorialCoach';

const CELL = 72;
const BX = (W - BOARD_W * CELL) / 2; // board left
const BY = 404; // board top
const SHOP_Y = 104;
const CARD_W = 128;
const CARD_H = 186;
const SHOP_BOTTOM = 372;
// Dragging an owned item above this line sells it: just the shop cards row, clear of the Reroll row and the bag.
const SELL_BOTTOM = SHOP_Y + CARD_H + 10;
const BENCH_Y = BY + BOARD_H * CELL + 44;
const SLOT = 74;
const SLOT_GAP = 5;
const BENCH_X = (W - (BENCH_SIZE * SLOT + (BENCH_SIZE - 1) * SLOT_GAP)) / 2;
const INFO_Y = BENCH_Y + SLOT + 14;
const FIGHT_H = 70;
/** Bottom edge of the info panel (the Fight button sits below it). */
const INFO_BOTTOM = H - FIGHT_H - 26;
/** Opponent pool panel beside the Fight button. */
const POOL_W = 300;

export class ShopScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private preview!: Phaser.GameObjects.Graphics;
  private sellZone!: Phaser.GameObjects.Container;
  private selected: number | null = null;
  private selectedOffer: number | null = null;
  private dragging = false;
  /** Rotates whatever is being dragged; set for the length of a drag. A second-finger tap calls it. */
  private rotateDrag: (() => void) | null = null;
  private combineHint!: Phaser.GameObjects.Text;
  /** Drawn preview of the item a combine will make (shown over the shop while you aim). */
  private resultPanel: Phaser.GameObjects.Container | null = null;
  /** Tutorial runs: step text, pointing hand and glow (ui/tutorialCoach.ts). */
  private coach: TutorialCoach | null = null;

  constructor() {
    super('shop');
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    this.input.dragDistanceThreshold = 10;
    this.layer = this.add.container(0, 0);
    this.preview = this.add.graphics().setDepth(20);
    this.sellZone = this.add.container(0, 0).setDepth(15).setVisible(false);
    const sz = this.add.graphics();
    sz.fillStyle(0x7f1d1d, 0.85).fillRoundedRect(12, SHOP_Y - 8, W - 24, SELL_BOTTOM - SHOP_Y + 8, 18);
    sz.lineStyle(3, C.bad, 1).strokeRoundedRect(12, SHOP_Y - 8, W - 24, SELL_BOTTOM - SHOP_Y + 8, 18);
    this.sellZone.add([sz, text(this, W / 2, (SHOP_Y + SELL_BOTTOM) / 2, '', 34).setOrigin(0.5)]);
    this.combineHint = text(this, W / 2, BY - 24, '', 22, '#fde68a', { fontStyle: 'bold', backgroundColor: '#3a2d0a', padding: { x: 14, y: 6 } }).setOrigin(0.5).setDepth(25).setVisible(false);
    this.selected = null;
    this.selectedOffer = null;
    this.resultPanel = null;
    this.rotateDrag = null;
    this.coach = this.run.tutorial ? new TutorialCoach(this, this.coachLayout()) : null;
    // Tapping empty space (not an item, card or button) clears the selection and shows your stats again.
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.dragging || p.getDistance() > 10 || over.length) return;
      if (this.selected === null && this.selectedOffer === null) return;
      this.selected = null;
      this.selectedOffer = null;
      this.render();
    });
    // A second finger tapping while you drag rotates the dragged item (Roger, Dec 1); see ui/singleTouch.ts.
    this.input.on(SECONDARY_TAP, () => this.rotateDrag?.());
    this.render();
    // Gauntlet: a boss reward waiting to be picked opens straight away, then the fight's spoils.
    if (this.run.reward) this.openReward(true);
    else if (this.run.spoils) this.openSpoils();
  }

  /** `chain`: once the boss reward is dealt with, offer the spoils too. */
  private openReward(chain = false) {
    showRewardPicker(this, this.run, () => {
      this.commit();
      if (chain && this.run.spoils && !this.run.reward) this.openSpoils();
    });
  }

  private openSpoils() {
    showSpoilsPicker(this, this.run, () => this.commit());
  }

  /** Gauntlet scouting popup for a boss (the next one by default), marking bosses already fought. */
  private scout(boss = nextBoss(this.run)) {
    if (!boss) return;
    const hist = this.run.history.filter((h) => h.boss);
    showBossInfo(this, this.run.day ?? dayKey(), boss, { beaten: hist.filter((h) => h.won).map((h) => h.round), lost: hist.filter((h) => !h.won).map((h) => h.round) });
  }

  private get run() {
    return session.run!;
  }

  private commit() {
    saveRun(this.run);
    this.render();
  }

  /** Tutorial runs only allow the current step's action; anything else is refused with a nudge. */
  private allowed(a: Action, at?: { x: number; y: number }): boolean {
    if (tutorialAllows(this.run, a)) return true;
    sfx.play('deny');
    if (at) floatText(this, at.x, at.y - 30, 'Follow the 👆', '#fde68a', 22);
    return false;
  }

  /** Screen positions the tutorial coach points at. */
  private coachLayout(): CoachLayout {
    const fx = 24 + POOL_W + 12;
    return {
      card: (i) => ({ x: 16 + i * (CARD_W + 10), y: SHOP_Y, w: CARD_W, h: CARD_H }),
      lock: (i) => ({ x: 16 + i * (CARD_W + 10) + CARD_W - 58, y: SHOP_Y + CARD_H - 39, w: 52, h: 34 }),
      cell: (x, y) => ({ x: BX + x * CELL, y: BY + y * CELL, w: CELL, h: CELL }),
      cellSize: CELL,
      bench: (i) => ({ x: BENCH_X + i * (SLOT + SLOT_GAP), y: BENCH_Y, w: SLOT, h: SLOT }),
      reroll: { x: 96 - 80, y: SHOP_BOTTOM - 25, w: 160, h: 50 },
      target: { x: 190, y: SHOP_BOTTOM - 27, w: W - 16 - 190, h: 54 },
      fight: { x: fx, y: H - 14 - FIGHT_H, w: W - 24 - fx, h: FIGHT_H },
      panel: { x: 16, y: INFO_Y, w: W - 32, h: INFO_BOTTOM - INFO_Y },
    };
  }

  private render() {
    this.layer.removeAll(true);
    const run = this.run;
    const L = (o: Phaser.GameObjects.GameObject) => this.layer.add(o);
    // Build target (Roger, Dec 1): parts still needed glow in the shop, owned parts are outlined.
    const plan = targetPlan(run);

    // ---- header ----
    const hg = this.add.graphics();
    hg.fillStyle(C.panel, 1).fillRect(0, 0, W, 80);
    L(hg);
    // Laid out left to right so the 🔥 streak badge fits before the sound button.
    let hx = 20;
    const stat = (t: Phaser.GameObjects.Text, gap = 20) => { L(t.setPosition(hx, 40).setOrigin(0, 0.5)); hx += t.width + gap; };
    const gauntlet = isGauntlet(run);
    stat(text(this, 0, 0, gauntlet ? `Round ${run.round}/${GAUNTLET_ROUNDS}` : `Round ${run.round}`, gauntlet ? 26 : 28, '#f3efe0', { fontStyle: 'bold' }), gauntlet ? 18 : 24);
    stat(text(this, 0, 0, `🪙 ${run.gold}`, 26, hex(C.gold), { fontStyle: 'bold' }), gauntlet ? 16 : 20);
    stat(text(this, 0, 0, `❤️ ${run.lives}`, 26), gauntlet ? 16 : 20);
    // Gauntlet shows bosses beaten instead of the 10-win goal.
    stat(gauntlet ? text(this, 0, 0, `👑 ${run.bosses ?? 0}/${BOSS_ROUNDS.length}`, 26) : text(this, 0, 0, `🏆 ${run.wins}/${WINS_TO_WIN}`, 26), 14);
    // Win streak this run (Roger): fights won in a row, hidden until the first win and after a loss.
    streakBadge(this, hx, 40, winStreak(run)).forEach(L);
    L(soundButton(this, 544, 40, 46, 50));
    L(button(this, W - 120, 40, 64, 50, '📖', () => this.scene.start('recipes'), { size: 26 }));
    L(button(this, W - 46, 40, 64, 50, '☰', () => this.scene.start('menu'), { size: 28 }));

    // ---- shop ----
    run.shop.forEach((offer, i) => {
      const x = 16 + i * (CARD_W + 10);
      const card = this.add.container(x, SHOP_Y);
      const g = this.add.graphics();
      card.add(g);
      if (!offer.defId) {
        g.fillStyle(C.slot, 1).fillRoundedRect(0, 0, CARD_W, CARD_H, 14);
        g.lineStyle(2, C.slotLine, 1).strokeRoundedRect(0, 0, CARD_W, CARD_H, 14);
        card.add(text(this, CARD_W / 2, CARD_H / 2, 'Sold', 22, '#6b6585').setOrigin(0.5));
        L(card);
        return;
      }
      const def = getDef(offer.defId);
      const price = priceOf(def.id);
      const afford = run.gold >= price;
      g.fillStyle(def.kind === 'bag' ? 0x3a2a1c : RARITY_FILL[def.rarity], 1).fillRoundedRect(0, 0, CARD_W, CARD_H, 14);
      const edge = this.selectedOffer === i ? 0xffffff : offer.locked ? C.gold : def.kind === 'bag' ? C.leatherLine : RARITY_COLOR[def.rarity];
      g.lineStyle(this.selectedOffer === i || offer.locked ? 4 : 2, edge, 1);
      g.strokeRoundedRect(0, 0, CARD_W, CARD_H, 14);
      card.add(itemIcon(this, CARD_W / 2, 52, def.id, 62, 46));
      if (plan?.want.has(def.id)) {
        // Needed for the target: a cyan ring just outside the card and a 🎯 corner badge.
        g.lineStyle(3, C.target, 1).strokeRoundedRect(-3, -3, CARD_W + 6, CARD_H + 6, 16);
        g.fillStyle(C.target, 1).fillCircle(CARD_W - 8, 8, 17);
        card.add(text(this, CARD_W - 8, 9, '🎯', 18).setOrigin(0.5));
      }
      if (offer.locked) {
        g.fillStyle(C.gold, 1).fillRoundedRect(CARD_W / 2 - 40, -12, 80, 24, 12);
        card.add(text(this, CARD_W / 2, 0, 'LOCKED', 14, '#1c1829', { fontStyle: 'bold' }).setOrigin(0.5));
      }
      card.add(text(this, CARD_W / 2, 104, def.name, 17, '#f3efe0', { align: 'center', wordWrap: { width: CARD_W - 12 } }).setOrigin(0.5));
      const { w, h } = size(def.id, 0);
      card.add(text(this, CARD_W / 2, 136, SHAPES[def.id] ? `${cellCount(def.id)} cells, odd shape` : `${w}×${h}${def.kind === 'bag' ? ' bag' : ''}`, 15, SHAPES[def.id] ? '#fde68a' : '#a59fc0').setOrigin(0.5));
      card.add(text(this, 12, CARD_H - 30, `🪙 ${price}`, 20, afford ? hex(C.gold) : '#8a6d2a', { fontStyle: 'bold' }));
      // Built items cost more here than their parts do: show the crafting price as a reminder.
      const craft = craftCost(def.id);
      if (craft !== null && craft < price) card.add(text(this, 8, 8, `🔨 ${craft}`, 14, '#86efac', { fontStyle: 'bold', backgroundColor: '#14301f', padding: { x: 5, y: 2 } }));
      card.setInteractive(new Phaser.Geom.Rectangle(0, 0, CARD_W, CARD_H), Phaser.Geom.Rectangle.Contains);
      card.on('pointerup', () => {
        if (this.dragging) return;
        if (this.selectedOffer === i) {
          // Tapping the selected card again just deselects it. Buy by dragging or with the Buy button.
          this.selectedOffer = null;
          this.render();
        } else {
          this.selectedOffer = i;
          this.selected = null;
          this.render();
        }
      });
      L(card);
      this.makeCardDraggable(card, i, def.id);
      // Lock toggle: a locked offer stays through rerolls and into the next round.
      const lock = this.add.container(x + CARD_W - 32, SHOP_Y + CARD_H - 22);
      const lg = this.add.graphics();
      lg.fillStyle(offer.locked ? C.gold : 0x000000, offer.locked ? 1 : 0.35).fillRoundedRect(-26, -17, 52, 34, 10);
      lg.lineStyle(2, offer.locked ? C.gold : 0xffffff, offer.locked ? 1 : 0.35).strokeRoundedRect(-26, -17, 52, 34, 10);
      lock.add([lg, text(this, 0, 0, offer.locked ? '🔒' : '🔓', 22).setOrigin(0.5)]);
      lock.setSize(52, 34);
      lock.setInteractive({ useHandCursor: true }).on('pointerup', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        if (!this.allowed({ kind: 'lock', defId: offer.defId! }, { x: x + CARD_W / 2, y: SHOP_Y + CARD_H })) return;
        toggleLock(run, i);
        sfx.play(run.shop[i].locked ? 'lock' : 'unlock');
        this.commit();
      });
      L(lock);
    });

    const rr = button(this, 96, SHOP_BOTTOM - 0, 160, 50, `🔄 Reroll  🪙 ${REROLL_COST}`, () => {
      if (!this.allowed({ kind: 'reroll' }, { x: 96, y: SHOP_BOTTOM })) return;
      sfx.play(reroll(run) ? 'reroll' : 'deny');
      this.selectedOffer = null;
      this.commit();
    }, { size: 21 }).setEnabled(run.gold >= REROLL_COST);
    L(rr);
    if (run.reward) L(button(this, 190 + (W - 16 - 190) / 2, SHOP_BOTTOM, W - 16 - 190, 54, '🎁 Pick your boss reward', () => this.openReward(), { size: 22, fill: 0x92400e }));
    else if (run.spoils) L(button(this, 190 + (W - 16 - 190) / 2, SHOP_BOTTOM, W - 16 - 190, 54, `🎁 Spoils: 1 of 3 ${run.spoils.tier} items or 🪙 ${run.spoils.gold}`, () => this.openSpoils(), { size: 20, fill: 0x92400e }));
    else if (plan) this.renderTarget(plan, 190, SHOP_BOTTOM - 27, W - 16 - 190, 54);
    else L(text(this, 190, SHOP_BOTTOM, 'Drag a card into your bag or storage to buy it. 🔒 keeps it. Tap an item to rotate. Drop a part on its partner to combine. 📖 → 🎯 to pick an item to build.', 16, '#a59fc0', { wordWrap: { width: 510 } }).setOrigin(0, 0.5));

    // ---- board ----
    const bg = this.add.graphics();
    for (let y = 0; y < BOARD_H; y++)
      for (let x = 0; x < BOARD_W; x++) {
        bg.fillStyle(C.slot, 1).fillRoundedRect(BX + x * CELL + 2, BY + y * CELL + 2, CELL - 4, CELL - 4, 8);
      }
    L(bg);
    const merges = pendingMerges(run.board);
    const mergeUids = new Set(merges.flatMap((m) => [m.a.uid, m.b.uid]));
    const selPlaced = this.selected !== null ? run.board.items.find((i) => i.uid === this.selected) : undefined;
    const nearUids = new Set(selPlaced ? neighbours(run.board, selPlaced).map((n) => n.uid) : []);

    for (const b of run.board.bags) {
      const v = drawItem(this, b.defId, b.rot, CELL);
      v.setPosition(BX + b.x * CELL, BY + b.y * CELL);
      L(v);
      if (priceOf(b.defId) > 0) this.makeDraggable(v, b.uid); // starting bags stay put
    }
    for (const it of run.board.items) {
      const v = drawItem(this, it.defId, it.rot, CELL, { badge: mergeUids.has(it.uid) ? '✨' : undefined });
      v.setPosition(BX + it.x * CELL, BY + it.y * CELL);
      L(v);
      this.makeDraggable(v, it.uid);
      if (plan?.uids.has(it.uid)) {
        const o = this.add.graphics();
        outlineCells(o, shapeCells(it.defId, it.rot), CELL, 5, 3, C.target, BX + it.x * CELL, BY + it.y * CELL);
        L(o);
      }
      if (it.uid === this.selected || nearUids.has(it.uid)) {
        const o = this.add.graphics();
        outlineCells(o, shapeCells(it.defId, it.rot), CELL, 2, it.uid === this.selected ? 4 : 3, it.uid === this.selected ? 0xffffff : 0xfde68a, BX + it.x * CELL, BY + it.y * CELL);
        L(o);
      }
    }

    // ---- storage ----
    L(text(this, BX, BENCH_Y - 30, `Storage (${run.bench.length}/${BENCH_SIZE}), not used in battle`, 18, '#a59fc0'));
    const sg = this.add.graphics();
    for (let i = 0; i < BENCH_SIZE; i++) {
      sg.fillStyle(C.slot, 1).fillRoundedRect(BENCH_X + i * (SLOT + SLOT_GAP), BENCH_Y, SLOT, SLOT, 10);
      sg.lineStyle(2, C.slotLine, 1).strokeRoundedRect(BENCH_X + i * (SLOT + SLOT_GAP), BENCH_Y, SLOT, SLOT, 10);
    }
    L(sg);
    // ✨ on storage items whose recipe partner is also in storage.
    const benchPairs = new Set(run.bench.filter((a) => run.bench.some((b) => b.uid !== a.uid && recipeFor(a.defId, b.defId))).map((a) => a.uid));
    run.bench.forEach((it, i) => {
      const { w, h } = size(it.defId, it.rot);
      const cell = Math.min((SLOT - 6) / w, (SLOT - 6) / h);
      const v = drawItem(this, it.defId, it.rot, cell, { badge: benchPairs.has(it.uid) ? '✨' : undefined });
      const sx = BENCH_X + i * (SLOT + SLOT_GAP);
      v.setPosition(sx + (SLOT - w * cell) / 2, BENCH_Y + (SLOT - h * cell) / 2);
      L(v);
      // The whole storage slot is the hit area, so tapping anywhere in it selects/rotates (or drags) the item.
      this.makeDraggable(v, it.uid, cell, new Phaser.Geom.Rectangle(sx - v.x, BENCH_Y - v.y, SLOT, SLOT));
      if (plan?.uids.has(it.uid)) L(this.add.graphics().lineStyle(3, C.target, 1).strokeRoundedRect(sx + 2, BENCH_Y + 2, SLOT - 4, SLOT - 4, 9));
      if (it.uid === this.selected) {
        const o = this.add.graphics().lineStyle(4, 0xffffff, 1).strokeRoundedRect(BENCH_X + i * (SLOT + SLOT_GAP), BENCH_Y, SLOT, SLOT, 10);
        L(o);
      }
    });

    // ---- info panel ---- (the tutorial coach takes its place)
    if (!this.coach) this.renderInfo(merges.map((m) => getDef(m.result).name));

    // ---- fight ----
    // Fight sits beside this round's opponent pool (Roger, Dec 1: see which champions you might face).
    // Gauntlet (Roger, Dec 2): the next boss instead, so you can scout it from round 1.
    // Gauntlet rounds between bosses (Roger, Dec 3): the opponent pool too, with a small next-boss tile beside Fight.
    const bossNow = !!bossFor(run);
    const bossTile = isGauntlet(run) && !bossNow && !!nextBoss(run);
    if (isGauntlet(run) && bossNow) this.renderBoss(24, H - 14 - FIGHT_H, POOL_W, FIGHT_H);
    else this.renderPool(24, H - 14 - FIGHT_H, POOL_W, FIGHT_H);
    const fx = 24 + POOL_W + 12 + (bossTile ? 88 : 0);
    if (bossTile) this.renderBossTile(24 + POOL_W + 12, H - 14 - FIGHT_H, 76, FIGHT_H);
    L(button(this, (fx + W - 24) / 2, H - 14 - FIGHT_H / 2, W - 24 - fx, FIGHT_H, bossNow ? '👑  Fight the boss!' : '⚔️  Fight!', () => this.startFight(), { fill: bossNow ? 0x7c2d12 : 0x9a3412, size: bossNow ? 28 : 34 }));
    this.coach?.render(run);
  }

  /** Gauntlet: the next boss (portrait, name, rounds to go); tap to scout its board. */
  private renderBoss(x: number, y: number, w: number, h: number) {
    const run = this.run;
    const boss = nextBoss(run);
    if (!boss) return;
    const now = boss.round === run.round;
    const box = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(now ? 0x3b1d0f : 0x2a2414, 1).fillRoundedRect(0, 0, w, h, 14);
    g.lineStyle(now ? 3 : 2, C.gold, now ? 1 : 0.7).strokeRoundedRect(0, 0, w, h, 14);
    box.add(g);
    box.add(champIcon(this, 38, h / 2, boss.championId, 52).root);
    const left = boss.round - run.round;
    box.add(text(this, 74, 10, now ? '👑 BOSS FIGHT' : `👑 Boss in ${left} ${left === 1 ? 'round' : 'rounds'} (R${boss.round})`, 15, now ? '#fdba74' : '#fde68a', { fontStyle: 'bold' }));
    box.add(fitText(text(this, 74, 30, bossName(boss), 17, '#f3efe0', { fontStyle: 'bold' }), w - 84));
    // Boons for the lives you bring (Roger, Dec 3).
    box.add(fitText(text(this, 74, 52, boonText(run.lives), 12, '#93c5fd'), w - 84));
    box.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);
    box.on('pointerup', () => { if (!this.dragging) { sfx.play('click'); this.scout(boss); } });
    this.layer.add(box);
  }

  /** Gauntlet, between bosses: the next boss's portrait and round; tap to scout it. */
  private renderBossTile(x: number, y: number, w: number, h: number) {
    const boss = nextBoss(this.run);
    if (!boss) return;
    const box = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x2a2414, 1).fillRoundedRect(0, 0, w, h, 14);
    g.lineStyle(2, C.gold, 0.8).strokeRoundedRect(0, 0, w, h, 14);
    box.add(g);
    box.add(champIcon(this, w / 2, h / 2 - 7, boss.championId, 44).root);
    box.add(text(this, w / 2, h - 4, `👑 R${boss.round}`, 13, '#fde68a', { fontStyle: 'bold' }).setOrigin(0.5, 1));
    box.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);
    box.on('pointerup', () => { if (!this.dragging) { sfx.play('click'); this.scout(boss); } });
    this.layer.add(box);
  }

  /** Small portraits of the champions in this round's opponent pool; tap for details. */
  private renderPool(x: number, y: number, w: number, h: number) {
    if (this.run.tutorial) return this.renderTutorialFoe(x, y, w, h);
    const slots = opponentPool(this.run);
    const box = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(C.panel, 1).fillRoundedRect(0, 0, w, h, 14);
    box.add(g);
    box.add(text(this, w / 2, 11, 'Possible opponents', 13, '#a59fc0').setOrigin(0.5));
    const d = 38, gap = (w - 12 - slots.length * d) / (slots.length - 1);
    slots.forEach((s, i) => {
      const cx = 6 + d / 2 + i * (d + gap), cy = h - 6 - d / 2;
      const ring = this.add.graphics();
      ring.fillStyle(s.kind === 'ghost' ? 0x3b2f63 : 0x26233a, 1).fillCircle(cx, cy, d / 2 + 2);
      ring.lineStyle(2, s.kind === 'ghost' ? 0xc4b5fd : 0x6b6585, 1).strokeCircle(cx, cy, d / 2 + 2);
      box.add(ring);
      box.add(champIcon(this, cx, cy, s.championId, d - 4).root);
      box.add(text(this, cx + d / 2 - 2, cy + d / 2 - 4, s.kind === 'ghost' ? '👻' : '🤖', 13).setOrigin(0.5));
      // Mostly physical or magic damage (Roger, Dec 2): tiny badge on the portrait's top-right.
      box.add(damageBadge(this, cx + d / 2 - 2, cy - d / 2 + 5, s.damage, 10));
    });
    box.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);
    box.on('pointerup', () => { if (!this.dragging) showPoolInfo(this, slots, this.run.round); });
    this.layer.add(box);
  }

  /** Tutorial: the one scripted opponent this round instead of the opponent pool. */
  private renderTutorialFoe(x: number, y: number, w: number, h: number) {
    const foe = tutorialEnemy(this.run.round);
    const g = this.add.graphics();
    g.fillStyle(C.panel, 1).fillRoundedRect(x, y, w, h, 14);
    this.layer.add(g);
    this.layer.add(champIcon(this, x + 36, y + h / 2, foe.championId, 50).root);
    this.layer.add(text(this, x + 70, y + 12, 'Next opponent', 13, '#a59fc0'));
    this.layer.add(text(this, x + 70, y + 32, `🤖 ${CHAMPIONS[foe.championId].name.split(' ')[0]} (practice)`, 18, '#f3efe0', { fontStyle: 'bold' }));
  }

  private renderInfo(mergeNames: string[]) {
    const run = this.run;
    const L = (o: Phaser.GameObjects.GameObject) => this.layer.add(o);
    const pg = this.add.graphics();
    const ih = INFO_BOTTOM - INFO_Y;
    pg.fillStyle(C.panel, 1).fillRoundedRect(16, INFO_Y, W - 32, ih, 16);
    L(pg);
    let defId: string | null = null;
    let owned = false;
    let uid: number | null = null;
    if (this.selectedOffer !== null) defId = run.shop[this.selectedOffer]?.defId ?? null;
    else if (this.selected !== null) {
      const f = find(run, this.selected);
      if (f) {
        defId = f.p.defId;
        owned = true;
        uid = this.selected;
      }
    }
    if (!defId) {
      const champ = CHAMPIONS[run.championId];
      L(text(this, 36, INFO_Y + 18, `${champ.icon} ${champ.name}, ${champ.title}`, 22, '#f3efe0', { fontStyle: 'bold' }));
      // Stats as they will be in the next fight (recipes only combine when you combine them).
      const st = computeStats(champ.id, run.round, run.board);
      const asTotal = champ.attackSpeed * (1 + st.as);
      L(text(this, 36, INFO_Y + 50,
        `❤️ ${st.maxHp}   ⚔️ ${st.ad} AD   ✨ ${st.ap} AP   ⚡ ${asTotal.toFixed(2)}/s   🛡️ ${st.armor}   🧿 ${st.mr}   💧 ${st.startMana} +${st.manaRegen}/s` +
          (st.haste > 0 ? `   ⏱️ ${st.haste} haste` : '') +
          (st.crit > 0 ? `   🎯 ${Math.round(st.crit * 100)}%` : ''),
        17, '#f3efe0', { wordWrap: { width: W - 72 } }));
      // Skill buttons: tap for what each does and what it scales with.
      const icons = [SKILL_ICON[champ.skills[0].fx], SKILL_ICON[champ.skills[1].fx], champ.ult.icon];
      const names = [champ.skills[0].name, champ.skills[1].name, champ.ult.name];
      const bw = (W - 72 - 2 * 10) / 3;
      [0, 1, 2].forEach((i) => {
        const x = 36 + i * (bw + 10), y = INFO_Y + 92;
        const bg = this.add.graphics();
        bg.fillStyle(0x2a2440, 1).fillRoundedRect(x, y, bw, 56, 10);
        bg.lineStyle(2, i === 2 ? C.accent : 0x5b4f8a, 1).strokeRoundedRect(x, y, bw, 56, 10);
        L(bg);
        L(text(this, x + 10, y + 28, icons[i], 26).setOrigin(0, 0.5));
        L(text(this, x + 46, y + 8, `${['Q', 'W', 'R'][i]} · ${names[i]}`, 15, '#f3efe0', { fontStyle: 'bold' }));
        L(text(this, x + 46, y + 30, scalingTag(champ, i), 13, '#fde68a'));
        const z = this.add.zone(x, y, bw, 56).setOrigin(0).setInteractive({ useHandCursor: true });
        z.on('pointerup', () => {
          showSkillInfo(this, champ, st, i, { color: C.accent, buildLabel: 'your current build', onClose: () => {}, depth: 60 });
        });
        L(z);
      });
      // Recommended build chip (tooltip with stats + signature item).
      const bx = W - 36 - 150, by = INFO_Y + 12;
      const bg = this.add.graphics();
      bg.fillStyle(0x3b2f14, 1).fillRoundedRect(bx, by, 150, 34, 10);
      bg.lineStyle(2, C.gold, 1).strokeRoundedRect(bx, by, 150, 34, 10);
      L(bg);
      L(text(this, bx + 75, by + 17, '⭐ Best build', 15, '#fde68a', { fontStyle: 'bold' }).setOrigin(0.5));
      const bz = this.add.zone(bx, by, 150, 34).setOrigin(0).setInteractive({ useHandCursor: true });
      bz.on('pointerup', () => { sfx.play('click'); showBuildInfo(this, champ, 60); });
      L(bz);
      if (mergeNames.length)
        L(text(this, 36, INFO_Y + ih - 22, `✨ Ready to combine: ${mergeNames.join(', ')}. Drag one part onto the other.`, 14, '#fde68a'));
      return;
    }
    const def = getDef(defId);
    const color = def.kind === 'bag' ? hex(C.leatherLine) : hex(RARITY_COLOR[def.rarity]);
    // Two action buttons side by side in the top-right corner, so everything below the
    // title can use the panel's full width. Text then flows down from measured heights.
    const BTN_W = 146, BTN_H = 42, BTN_Y = INFO_Y + 33;
    const btnR = W - 36 - BTN_W / 2, btnL = btnR - BTN_W - 10;
    const title = inlineItems(this, 36, INFO_Y + 10, [{ id: defId }, ` ${def.name}`], 24, '#f3efe0', { fontStyle: 'bold' });
    const titleMax = btnL - BTN_W / 2 - 12 - 36;
    if (title.getData('w') > titleMax) title.setScale(titleMax / title.getData('w'));
    L(title);
    const tags = def.kind === 'bag' ? 'Bag' : `${def.rarity} · ${def.tags.join(', ')}`
      + (isRecommendedItem(run.championId, defId) ? `  ·  ⭐ Recommended for ${CHAMPIONS[run.championId].name.split(' ')[0]}` : '');
    const tagText = text(this, 36, BTN_Y + BTN_H / 2 + 6, tags, 17, color, { wordWrap: { width: W - 72 } });
    L(tagText);
    const descTop = tagText.y + tagText.height + 6;
    const bottom = INFO_Y + ih - 10;
    const recipeLine = recipeInfo(defId);
    /** Yellow footer line pinned to the panel bottom; returns its top edge. */
    const footerLine = (s: string, width = W - 72) => {
      const t = text(this, 36, 0, s, 16, '#fde68a', { wordWrap: { width } });
      t.setY(bottom - t.height);
      L(t);
      return t.y;
    };
    const footerStrip = () => {
      this.recipeStrip(defId!, bottom - 52);
      return bottom - 56;
    };
    let footerTop = bottom;
    if (owned && uid !== null) {
      const sellable = canSell(run, uid);
      // Combining is drag-only (Roger): drop a part onto its partner. No Combine button.
      L(button(this, btnR, BTN_Y, BTN_W, BTN_H, `Sell  🪙 ${sellValue(defId)}`, () => {
        if (sell(run, uid!)) sfx.play('sell');
        this.selected = null;
        this.commit();
      }, { size: 18, fill: 0x7f1d1d }).setEnabled(sellable));
      // Always the item's full list of combines, even with a partner next to it (Roger).
      if (recipesUsing(defId).length) footerTop = footerStrip();
      else if (recipeLine) footerTop = footerLine(recipeLine);
    } else if (this.selectedOffer !== null) {
      const price = priceOf(defId);
      const idx = this.selectedOffer;
      L(button(this, btnL, BTN_Y, BTN_W, BTN_H, `Buy  🪙 ${price}`, () => {
        const r = buy(run, idx);
        sfx.play(r.ok ? 'buy' : 'deny');
        if (!r.ok) floatText(this, btnL, INFO_Y - 10, r.reason ?? '', '#fca5a5', 20);
        this.selectedOffer = null;
        this.commit();
      }, { size: 18, fill: 0x166534 }).setEnabled(run.gold >= price));
      const locked = run.shop[idx].locked;
      L(button(this, btnR, BTN_Y, BTN_W, BTN_H, locked ? '🔓 Unlock' : '🔒 Lock', () => {
        toggleLock(run, idx);
        sfx.play(run.shop[idx].locked ? 'lock' : 'unlock');
        this.commit();
      }, { size: 18, fill: locked ? 0x6b4f12 : C.button }));
      if (recipesUsing(defId).length) footerTop = footerStrip();
      else if (recipeLine) footerTop = footerLine(recipeLine);
      else footerTop = footerLine(locked ? 'Locked: stays in the shop when you reroll and next round.' : 'Lock it to keep it in the shop for next round.');
    }
    // Description fills the space between the tags and the footer, shrinking its font
    // only as far as needed so it never runs into the yellow line below.
    const avail = footerTop - 8 - descTop;
    let desc!: Phaser.GameObjects.Text;
    for (const size of [18, 17, 16, 15, 14]) {
      desc?.destroy();
      desc = text(this, 36, descTop, def.desc, size, '#e7e2f7', { wordWrap: { width: W - 72 } });
      if (desc.height <= avail) break;
    }
    L(desc);
  }

  private makeDraggable(v: Phaser.GameObjects.Container, uid: number, startCell = CELL, hitArea?: Phaser.Geom.Rectangle) {
    // Shaped items only respond on their filled cells, so empty corners don't steal taps.
    // A custom hit area (a storage slot) responds everywhere inside it instead.
    const cells: [number, number][] | undefined = hitArea ? undefined : v.getData('cells');
    const cs = startCell;
    v.setInteractive(
      hitArea ?? new Phaser.Geom.Rectangle(0, 0, v.getData('pw'), v.getData('ph')),
      cells ? (_r: Phaser.Geom.Rectangle, x: number, y: number) => cells.some(([cx, cy]) => x >= cx * cs && x < (cx + 1) * cs && y >= cy * cs && y < (cy + 1) * cs) : Phaser.Geom.Rectangle.Contains,
    );
    this.input.setDraggable(v);
    v.setData('uid', uid);
    let offX = 0;
    let offY = 0;
    let rot: Rot = 0;
    v.on('pointerup', () => {
      if (this.dragging) return;
      // tap: select, or rotate if already selected
      if (this.selected === uid) {
        const f = find(this.run, uid);
        if (f && !this.allowed({ kind: 'rotate', defId: f.p.defId, where: f.at === 'bench' ? 'bench' : 'board' }, { x: v.x + v.getData('pw') / 2, y: v.y })) return;
        const turned = rotate(this.run, uid);
        sfx.play(turned ? 'rotate' : 'deny');
        if (!turned) floatText(this, v.x + v.getData('pw') / 2, v.y, "Doesn't fit", '#fca5a5', 20);
        this.commit();
      } else {
        this.selected = uid;
        this.selectedOffer = null;
        this.render();
      }
    });
    v.on('dragstart', (p: Phaser.Input.Pointer) => {
      this.dragging = true;
      sfx.play('pickup');
      this.selected = uid;
      this.selectedOffer = null;
      const scale = CELL / startCell;
      // Grab point keeps its relative position while the item grows to board size.
      offX = (p.x - v.x) * scale;
      offY = (p.y - v.y) * scale;
      v.setScale(scale);
      this.children.bringToTop(this.layer);
      this.layer.bringToTop(v);
      v.setAlpha(0.9);
      const f = find(this.run, uid);
      if (!f) return;
      rot = f.p.rot;
      this.rotateDrag = () => {
        // Redraw the item turned a quarter, centred on the finger; it lands with this rotation.
        rot = ((rot + 1) % 4) as Rot;
        const turned = drawItem(this, f.p.defId, rot, startCell);
        v.removeAll(true);
        v.add(turned.list.slice());
        turned.destroy();
        const { w, h } = size(f.p.defId, rot);
        offX = (w * CELL) / 2;
        offY = (h * CELL) / 2;
        v.setPosition(p.x - offX, p.y - offY);
        sfx.play('rotate');
        this.updatePreview(uid, v, p, rot);
      };
    });
    v.on('drag', (p: Phaser.Input.Pointer) => {
      v.setPosition(p.x - offX, p.y - offY);
      this.updatePreview(uid, v, p, rot);
    });
    v.on('dragend', (p: Phaser.Input.Pointer) => {
      this.preview.clear();
      this.sellZone.setVisible(false);
      this.rotateDrag = null;
      let target: Where | 'sell' | { combine: number } | null | 'refused' = this.dropTarget(uid, v, p, rot);
      this.hideCombine();
      if (target && this.run.tutorial) {
        const defId = find(this.run, uid)!.p.defId;
        const a: Action = target === 'sell' ? { kind: 'sell', defId }
          : 'combine' in target ? { kind: 'combine', defId, onto: find(this.run, target.combine)!.p.defId }
          : target.where === 'bench' ? { kind: 'move', defId, to: 'bench' }
          : { kind: 'move', defId, to: 'board', x: target.x, y: target.y, rot: target.rot };
        if (!this.allowed(a, p)) target = 'refused';
      }
      if (target === 'refused') { /* snaps back */ }
      else if (target === 'sell') sfx.play(sell(this.run, uid) ? 'sell' : 'deny');
      else if (target && 'combine' in target) {
        const r = combineOnto(this.run, uid, target.combine);
        sfx.play(r.ok ? 'combine' : 'deny');
        if (r.ok) this.time.delayedCall(0, () => floatText(this, W / 2, BY - 20, `✨ ${getDef(r.result!).name}!`, '#fde68a', 32));
      } else sfx.play(target && move(this.run, uid, target) ? 'place' : 'deny');
      this.time.delayedCall(0, () => {
        this.dragging = false;
      });
      this.commit();
    });
  }

  private gridPos(v: Phaser.GameObjects.Container) {
    return { x: Math.round((v.x - BX) / CELL), y: Math.round((v.y - BY) / CELL) };
  }

  /** The backpack item under the pointer, if dropping `uid` there would complete a recipe. */
  private combineTarget(uid: number, p: Phaser.Input.Pointer) {
    const f = find(this.run, uid);
    if (!f || f.at === 'bag') return null;
    return this.combineTargetFor(f.p.defId, p, uid);
  }

  private combineTargetFor(defId: string, p: Phaser.Input.Pointer, exclude = -1): { item: { uid: number; defId: string }; result: string; slot?: number } | null {
    if (p.y <= SHOP_BOTTOM + 20) return null;
    if (p.y >= BENCH_Y - 30) {
      // A storage item under the pointer (Roger: storage items combine too).
      const slot = this.benchSlotAt(p);
      const item = slot === null ? undefined : this.run.bench[slot];
      if (!item || item.uid === exclude) return null;
      const result = recipeFor(defId, item.defId);
      return result ? { item, result, slot: slot! } : null;
    }
    const cx = Math.floor((p.x - BX) / CELL);
    const cy = Math.floor((p.y - BY) / CELL);
    const item = this.run.board.items.find((i) => i.uid !== exclude && cellsOf(i).some(([x, y]) => x === cx && y === cy));
    if (!item) return null;
    const result = recipeFor(defId, item.defId);
    return result ? { item, result } : null;
  }

  /** Storage slot index under the pointer, if any. */
  private benchSlotAt(p: Phaser.Input.Pointer): number | null {
    if (p.y < BENCH_Y - 10 || p.y > BENCH_Y + SLOT + 20) return null;
    const i = Math.floor((p.x - BENCH_X) / (SLOT + SLOT_GAP));
    if (i < 0 || i >= BENCH_SIZE || p.x > BENCH_X + i * (SLOT + SLOT_GAP) + SLOT + SLOT_GAP / 2) return null;
    return i;
  }

  /** Gold glow on the combine target: its backpack cells, or its storage slot. */
  private glowTarget(tgt: { item: { uid: number; defId: string }; slot?: number }, hint: string, result: string) {
    if (tgt.slot === undefined) return this.drawCombineGlow(tgt.item as Placed, hint, result);
    this.showResult(result);
    const x = BENCH_X + tgt.slot * (SLOT + SLOT_GAP);
    this.preview.fillStyle(C.gold, 0.45).fillRoundedRect(x + 3, BENCH_Y + 3, SLOT - 6, SLOT - 6, 10);
    this.preview.lineStyle(4, C.gold, 1).strokeRoundedRect(x + 3, BENCH_Y + 3, SLOT - 6, SLOT - 6, 10);
    this.combineHint.setText(hint).setVisible(true);
  }

  /** Drag a shop card into the backpack, storage, or onto a recipe partner to buy it there. */
  private makeCardDraggable(card: Phaser.GameObjects.Container, idx: number, defId: string) {
    this.input.setDraggable(card);
    let ghost: Phaser.GameObjects.Container | null = null;
    let rot: Rot = 0;
    const place = (p: Phaser.Input.Pointer) => {
      const { w, h } = size(defId, rot);
      ghost!.setPosition(p.x - (w * CELL) / 2, p.y - (h * CELL) / 2);
    };
    card.on('dragstart', (p: Phaser.Input.Pointer) => {
      this.dragging = true;
      sfx.play('pickup');
      this.selectedOffer = idx;
      this.selected = null;
      rot = 0;
      ghost = drawItem(this, defId, rot, CELL).setAlpha(0.9).setDepth(30);
      place(p);
      card.setAlpha(0.4);
      this.rotateDrag = () => {
        if (!ghost) return;
        rot = ((rot + 1) % 4) as Rot;
        ghost.destroy();
        ghost = drawItem(this, defId, rot, CELL).setAlpha(0.9).setDepth(30);
        sfx.play('rotate');
        drag(p);
      };
    });
    const drag = (p: Phaser.Input.Pointer) => {
      if (!ghost) return;
      place(p);
      this.preview.clear();
      this.hideCombine();
      const tgt = this.combineTargetFor(defId, p);
      if (tgt && run().gold >= priceOf(defId)) {
        this.glowTarget(tgt, `✨ Drop to buy and combine into ${getDef(tgt.result).name}`, tgt.result);
        return;
      }
      if (p.y >= BENCH_Y - 30 || p.y <= SHOP_BOTTOM + 20) return;
      const g = this.gridPos(ghost);
      const q = { defId, x: g.x, y: g.y, rot };
      const ok = getDef(defId).kind === 'bag' ? canPlaceBag(run().board, q) : canPlaceItem(run().board, q);
      this.preview.fillStyle(ok ? C.good : C.bad, 0.35);
      for (const [cx, cy] of cellsOf(q))
        if (cx >= 0 && cy >= 0 && cx < BOARD_W && cy < BOARD_H) this.preview.fillRoundedRect(BX + cx * CELL + 3, BY + cy * CELL + 3, CELL - 6, CELL - 6, 8);
    };
    card.on('drag', drag);
    const run = () => this.run;
    card.on('dragend', (p: Phaser.Input.Pointer) => {
      this.preview.clear();
      this.hideCombine();
      const g = ghost ? this.gridPos(ghost) : { x: 0, y: 0 };
      ghost?.destroy();
      ghost = null;
      this.rotateDrag = null;
      this.time.delayedCall(0, () => (this.dragging = false));
      if (p.y <= SHOP_BOTTOM + 20) {
        this.render();
        return;
      }
      const tgt = this.combineTargetFor(defId, p);
      const to = tgt ? { combine: tgt.item.uid } : p.y >= BENCH_Y - 30 ? { where: 'bench' as const, rot } : { where: 'board' as const, x: g.x, y: g.y, rot };
      if (run().tutorial) {
        const a: Action = 'combine' in to ? { kind: 'buy', defId, to: 'combine', onto: tgt!.item.defId }
          : to.where === 'bench' ? { kind: 'buy', defId, to: 'bench' }
          : { kind: 'buy', defId, to: 'board', x: to.x, y: to.y, rot: to.rot };
        if (!this.allowed(a, p)) {
          this.selectedOffer = null;
          this.render();
          return;
        }
      }
      const r = buyTo(run(), idx, to);
      if (!r.ok) sfx.play('deny');
      else if (r.result) sfx.play('combine');
      else { sfx.play('buy'); sfx.play('place'); }
      this.selectedOffer = null;
      this.commit();
      if (!r.ok) floatText(this, p.x, p.y - 30, r.reason ?? '', '#fca5a5', 22);
      else if (r.result) floatText(this, W / 2, BY - 20, `✨ ${getDef(r.result).name}!`, '#fde68a', 32);
    });
  }

  /** Row of 'partner → result shape' chips for a component; tap it for the full recipe list. */
  private recipeStrip(defId: string, y: number) {
    const L = (o: Phaser.GameObjects.GameObject) => this.layer.add(o);
    const uses = recipesUsing(defId);
    const owned = new Set([...this.run.board.items, ...this.run.bench].map((i) => i.defId));
    const left = 36, right = W - 36, hgt = 48;
    const bg = this.add.graphics();
    bg.fillStyle(0x2a2440, 1).fillRoundedRect(left - 8, y - 4, right - left + 16, hgt + 8, 10);
    bg.lineStyle(2, C.gold, 0.6).strokeRoundedRect(left - 8, y - 4, right - left + 16, hgt + 8, 10);
    L(bg);
    const label = text(this, left, y + hgt / 2, '🧩 Builds', 15, '#fde68a', { fontStyle: 'bold' }).setOrigin(0, 0.5);
    L(label);
    const moreW = 74;
    let x = left + label.width + 10;
    let shown = 0;
    for (const u of uses) {
      const part = getDef(u.partner);
      const pt = inlineItems(this, x, y + hgt / 2 - 17, ['+', { id: part.id }], 18, owned.has(u.partner) ? '#86efac' : '#f3efe0', { box: 34 });
      const shape = drawShapeFit(this, u.result, 54, hgt - 4, 16);
      const need = pt.getData('w') + 4 + shape.getData('pw') + 14;
      if (x + need > right - (shown < uses.length - 1 ? moreW : 0)) {
        pt.destroy();
        shape.destroy();
        break;
      }
      L(pt);
      shape.setPosition(x + pt.getData('w') + 4, y + (hgt - shape.getData('ph')) / 2);
      L(shape);
      x += need;
      shown++;
    }
    L(text(this, right, y + hgt / 2, shown < uses.length ? `+${uses.length - shown} 📖` : '📖', 16, '#fde68a').setOrigin(1, 0.5));
    const z = this.add.zone(left - 8, y - 4, right - left + 16, hgt + 8).setOrigin(0).setInteractive({ useHandCursor: true });
    z.on('pointerup', () => showRecipesFor(this, defId, owned, 60, this.targetHook()));
    L(z);
  }

  /** Lets the recipe popup set the build target. */
  private targetHook() {
    return {
      current: () => this.run.target,
      set: (id: string | null) => {
        if (!this.allowed({ kind: 'target' })) return;
        setTarget(this.run, id);
        sfx.play(id ? 'lock' : 'unlock');
        this.commit();
      },
    };
  }

  /** Target chip beside Reroll: the target, the parts still to buy, and ✕ to clear. Tap it for the recipe. */
  private renderTarget(plan: TargetPlan, x: number, y: number, w: number, h: number) {
    const L = (o: Phaser.GameObjects.GameObject) => this.layer.add(o);
    const g = this.add.graphics();
    g.fillStyle(0x0b2a33, 1).fillRoundedRect(x, y, w, h, 12);
    g.lineStyle(2, C.target, 1).strokeRoundedRect(x, y, w, h, 12);
    L(g);
    const X = 46;
    const def = getDef(plan.target);
    const segs: (string | { id: string })[] = ['🎯 ', { id: plan.target }, ` ${def.name}`];
    if (plan.done) segs.push('  ✓ built!');
    else {
      segs.push('   need ');
      for (const id of plan.missing) segs.push({ id });
      // One part left: name it too.
      if (plan.missing.length === 1) segs.push(` ${getDef(plan.missing[0]).name}`);
    }
    const line = inlineItems(this, x + 12, y + (h - 34) / 2, segs, 17, plan.done ? '#86efac' : '#e0f7fb', { fontStyle: 'bold', box: 34 });
    const maxW = w - X - 20;
    if (line.getData('w') > maxW) line.setScale(maxW / line.getData('w')).setY(y + (h - 34 * line.scale) / 2);
    L(line);
    const owned = new Set([...this.run.board.items, ...this.run.bench].map((i) => i.defId));
    const z = this.add.zone(x, y, w - X, h).setOrigin(0).setInteractive({ useHandCursor: true });
    z.on('pointerup', () => showRecipesFor(this, plan.target, owned, 60, this.targetHook()));
    L(z);
    const clear = button(this, x + w - X / 2 - 4, y + h / 2, X - 4, h - 12, '✕', () => {
      if (!this.allowed({ kind: 'target' })) return;
      setTarget(this.run, null);
      this.commit();
    }, { size: 20, fill: 0x164e5c });
    L(clear);
  }

  private showResult(resultId: string) {
    if (this.resultPanel?.active && this.resultPanel.getData('id') === resultId) {
      this.resultPanel.setVisible(true);
      return;
    }
    this.resultPanel?.destroy();
    this.resultPanel = resultCard(this, resultId, 24, SHOP_Y + 6, W - 48, SHOP_BOTTOM - SHOP_Y - 20).setDepth(26).setData('id', resultId);
  }

  private hideCombine() {
    this.combineHint.setVisible(false);
    this.resultPanel?.setVisible(false);
  }

  private drawCombineGlow(item: { defId: string; x: number; y: number; rot: Rot }, hint: string, result?: string) {
    if (result) this.showResult(result);
    this.preview.fillStyle(C.gold, 0.45);
    this.preview.lineStyle(4, C.gold, 1);
    for (const [cx, cy] of cellsOf(item)) {
      this.preview.fillRoundedRect(BX + cx * CELL + 3, BY + cy * CELL + 3, CELL - 6, CELL - 6, 8);
      this.preview.strokeRoundedRect(BX + cx * CELL + 3, BY + cy * CELL + 3, CELL - 6, CELL - 6, 8);
    }
    this.combineHint.setText(hint).setVisible(true);
  }

  private dropTarget(uid: number, v: Phaser.GameObjects.Container, p: Phaser.Input.Pointer, rot: Rot): Where | 'sell' | { combine: number } | null {
    const f = find(this.run, uid);
    if (!f) return null;
    const tgt = this.combineTarget(uid, p);
    if (tgt) return { combine: tgt.item.uid };
    if (p.y < SELL_BOTTOM) return canSell(this.run, uid) ? 'sell' : null;
    if (p.y >= BENCH_Y - 30 && p.y <= BENCH_Y + SLOT + 20) return canMove(this.run, uid, { where: 'bench', rot }) ? { where: 'bench', rot } : null;
    const g = this.gridPos(v);
    const to: Where = { where: 'board', x: g.x, y: g.y, rot };
    return canMove(this.run, uid, to) ? to : null;
  }

  private updatePreview(uid: number, v: Phaser.GameObjects.Container, p: Phaser.Input.Pointer, rot: Rot) {
    this.preview.clear();
    this.hideCombine();
    const f = find(this.run, uid);
    if (!f) return;
    const overShop = p.y < SELL_BOTTOM;
    this.sellZone.setVisible(overShop);
    if (overShop) {
      const t = this.sellZone.list[1] as Phaser.GameObjects.Text;
      t.setText(canSell(this.run, uid) ? `Drop to sell for 🪙 ${sellValue(f.p.defId)}` : "Can't sell a bag with items in it");
      return;
    }
    const tgt = this.combineTarget(uid, p);
    if (tgt) {
      // Dropping on a recipe partner (backpack or storage) combines them.
      this.glowTarget(tgt, `✨ Drop to combine into ${getDef(tgt.result).name}`, tgt.result);
      return;
    }
    if (p.y >= BENCH_Y - 30) return;
    const g = this.gridPos(v);
    const ok = canMove(this.run, uid, { where: 'board', x: g.x, y: g.y, rot });
    this.preview.fillStyle(ok ? C.good : C.bad, 0.35);
    for (const [cx, cy] of cellsOf({ defId: f.p.defId, x: g.x, y: g.y, rot }))
      if (cx >= 0 && cy >= 0 && cx < BOARD_W && cy < BOARD_H) this.preview.fillRoundedRect(BX + cx * CELL + 3, BY + cy * CELL + 3, CELL - 6, CELL - 6, 8);
  }

  private startFight() {
    const run = this.run;
    if (!this.allowed({ kind: 'fight' }, { x: W - 200, y: H - 90 })) return;
    session.battle = fight(run);
    sfx.play('fightStart');
    saveRun(run);
    this.scene.start('battle');
  }
}

/** One line about where an item fits in the recipe trees. */
function recipeInfo(id: string): string | null {
  const name = (x: string) => ITEM_BY_ID[x].name;
  const made = RECIPES.find((r) => r.result === id);
  if (made) {
    const craft = craftCost(id)!;
    const save = priceOf(id) - craft;
    return `✨ Made from ${name(made.a)} + ${name(made.b)}: parts 🪙 ${craft}` + (save > 0 ? `, so crafting it saves 🪙 ${save}` : '');
  }
  const uses = RECIPES.filter((r) => r.a === id || r.b === id).map((r) => `+ ${name(r.a === id ? r.b : r.a)} → ${name(r.result)}`);
  if (!uses.length) return null;
  return uses.length > 2 ? `✨ Builds into ${uses.map((u) => u.split('→ ')[1]).join(', ')} (📖 for parts)` : `✨ ${uses.join('  ·  ')}`;
}

/** Popup listing this round's opponent pool. Tap anywhere to close. */
function showPoolInfo(scene: Phaser.Scene, slots: PoolSlot[], round: number) {
  const root = scene.add.container(0, 0).setDepth(70);
  root.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive().on('pointerup', () => root.destroy()));
  const PX = 40, PW = W - 80, ROW = 74;
  const nGhost = slots.filter((s) => s.kind === 'ghost').length;
  const PH = 130 + slots.length * ROW + 50;
  const PY = Math.max(24, (H - PH) / 2);
  const g = scene.add.graphics();
  g.fillStyle(0x1b1828, 1).fillRoundedRect(PX, PY, PW, PH, 18);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(PX, PY, PW, PH, 18);
  root.add(g);
  root.add(text(scene, PX + 28, PY + 24, `⚔️ Round ${round} opponents`, 26, '#f3efe0', { fontStyle: 'bold' }));
  root.add(text(scene, PX + 28, PY + 66,
    nGhost
      ? `${nGhost} recorded player ${nGhost === 1 ? 'run' : 'runs'} with the closest record, ${slots.length - nGhost ? `${slots.length - nGhost} ${slots.length - nGhost === 1 ? 'bot' : 'bots'} fill the rest` : 'no bots'}. You fight one of them at random.`
      : `No recorded players at this round yet, so ${slots.length} bots. You fight one of them at random.`,
    16, '#a59fc0', { wordWrap: { width: PW - 56 } }));
  slots.forEach((s, i) => {
    const y = PY + 130 + i * ROW;
    const rg = scene.add.graphics();
    rg.fillStyle(s.kind === 'ghost' ? 0x2a2440 : 0x22202f, 1).fillRoundedRect(PX + 24, y, PW - 48, ROW - 8, 12);
    root.add(rg);
    root.add(champIcon(scene, PX + 24 + 36, y + (ROW - 8) / 2, s.championId, 52).root);
    const c = CHAMPIONS[s.championId];
    root.add(text(scene, PX + 104, y + 10, `${c?.name ?? s.championId}`, 20, '#f3efe0', { fontStyle: 'bold' }));
    root.add(text(scene, PX + 104, y + 38,
      s.kind === 'ghost' ? `👻 ${s.name} · 🏆 ${s.wins} ❤️ ${s.lives}` : '🤖 Bot', 15, s.kind === 'ghost' ? '#c4b5fd' : '#8f89aa'));
    root.add(text(scene, PX + PW - 40, y + 20, c?.role ?? '', 14, '#6b6585').setOrigin(1, 0.5));
    const dl = text(scene, PX + PW - 40, y + 46, damageShort(s.damage), 14, DAMAGE_TEXT[s.damage.kind]).setOrigin(1, 0.5);
    root.add(dl);
    root.add(damageBadge(scene, dl.x - dl.width - 12, y + 46, s.damage, 9));
  });
  root.add(text(scene, W / 2, PY + PH - 26, 'Tap anywhere to close', 15, '#6b6585').setOrigin(0.5));
}
