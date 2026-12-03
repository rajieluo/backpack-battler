/** Gauntlet popups: boss scouting and the boss reward pick. */
import Phaser from 'phaser';
import { CHAMPIONS, ITEM_BY_ID, priceOf } from '../data';
import type { BossDef } from '../data/bosses';
import { BAG_REWARD_ID, BOSS_LOSS_LIVES, bossBoard, bossName, bossShortName, dailyBosses, isUniqueBoss, rewardName } from '../game/gauntlet';
import { claimReward, claimSpoils, type RunState } from '../game/run';
import { champIcon } from './championView';
import { itemIcon } from './itemView';
import { miniBoard } from './miniBoard';
import { C, H, RARITY_COLOR, RARITY_FILL, W, button, floatText, hex, text } from './theme';
import { sfx } from '../audio/sfx';

/**
 * Scouting popup (Roger, Dec 2): a boss's board, plan and stakes, with the day's three bosses on top
 * (tap one to switch). `beaten` marks rounds already won in this run.
 */
export function showBossInfo(scene: Phaser.Scene, day: string, focus: BossDef, opts: { beaten?: number[]; lost?: number[] } = {}) {
  const root = scene.add.container(0, 0).setDepth(70);
  const close = () => root.destroy();
  root.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0).setInteractive().on('pointerup', close));
  const PX = 28, PW = W - 56, PY = 90, PH = H - 180;
  const g = scene.add.graphics();
  g.fillStyle(0x1b1828, 1).fillRoundedRect(PX, PY, PW, PH, 20);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(PX, PY, PW, PH, 20);
  root.add(g);
  // Swallow taps on the panel itself so only the dim background closes it.
  root.add(scene.add.zone(PX, PY, PW, PH).setOrigin(0).setInteractive());
  root.add(text(scene, W / 2, PY + 22, `👑 Today's Gauntlet · ${day}`, 24, '#fde68a', { fontStyle: 'bold' }).setOrigin(0.5, 0));

  const bosses = dailyBosses(day);
  const tabW = (PW - 48 - 16) / 3;
  bosses.forEach((b, i) => {
    const x = PX + 24 + i * (tabW + 8), y = PY + 64, on = b.id === focus.id;
    const tg = scene.add.graphics();
    const done = opts.beaten?.includes(b.round), lost = opts.lost?.includes(b.round);
    tg.fillStyle(on ? 0x3b2f14 : 0x26233a, 1).fillRoundedRect(x, y, tabW, 76, 12);
    tg.lineStyle(on ? 3 : 1, on ? C.gold : 0x4a4466, 1).strokeRoundedRect(x, y, tabW, 76, 12);
    root.add(tg);
    root.add(champIcon(scene, x + 34, y + 38, b.championId, 48).root);
    root.add(text(scene, x + 66, y + 14, `Round ${b.round}`, 15, '#a59fc0'));
    root.add(text(scene, x + 66, y + 36, `${bossShortName(b)}${done ? ' ✅' : lost ? ' ❌' : ''}`, 17, '#f3efe0', { fontStyle: 'bold' }));
    root.add(scene.add.zone(x, y, tabW, 76).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', () => {
      if (on) return;
      sfx.play('click');
      close();
      showBossInfo(scene, day, b, opts);
    }));
  });

  let y = PY + 162;
  const c = CHAMPIONS[focus.championId];
  root.add(champIcon(scene, PX + 64, y + 36, focus.championId, 72).root);
  root.add(text(scene, PX + 116, y + 6, bossName(focus), 30, '#f3efe0', { fontStyle: 'bold' }));
  const unique = isUniqueBoss(focus);
  root.add(text(scene, PX + 116, y + 46, unique ? `Unique boss · round ${focus.round}` : `${c?.name ?? focus.championId}, ${c?.title ?? ''} · ${c?.role ?? ''}`, 17, hex(C.accent)));
  y += 92;
  // Unique bosses: what makes them different, then their ultimate.
  if (unique && c?.boss) {
    const kit = text(scene, PX + 28, y, [...c.boss.traits.map((t) => `• ${t}`), `• ${c.ult.icon} ${c.ultimate}`].join('\n'), 17, '#fde68a', { wordWrap: { width: PW - 56 }, lineSpacing: 4 });
    root.add(kit);
    y += kit.height + 12;
  }
  const plan = text(scene, PX + 28, y, focus.plan, 18, '#e7e2f7', { wordWrap: { width: PW - 56 } });
  root.add(plan);
  y += plan.height + 14;
  const stakes = text(scene, PX + 28, y, `Lose: −${BOSS_LOSS_LIVES} lives.   Win: pick 1 of 3 Epics or 2 free Satchels.\nBoons for lives you bring: 6+ a 10% HP shield, 8+ half ult charge, 10 +15% damage.`, 17, '#fca5a5', { wordWrap: { width: PW - 56 } });
  root.add(stakes);
  y += stakes.height + 16;

  // The board, as big as fits, then the item list.
  const board = bossBoard(focus);
  const boardH = unique ? 330 : 470;
  root.add(scene.add.graphics().fillStyle(0x12101b, 1).fillRoundedRect(PX + 20, y, PW - 40, boardH, 14));
  root.add(miniBoard(scene, board, PX + 32, y + 12, PW - 64, boardH - 24));
  y += boardH + 16;
  const rank = { Legendary: 0, Epic: 1, Rare: 2, Common: 3 } as const;
  const ids = [...board.items].sort((a, b) => rank[ITEM_BY_ID[a.defId].rarity] - rank[ITEM_BY_ID[b.defId].rarity]).map((i) => i.defId);
  const names = [...new Set(ids)].map((id) => {
    const n = ids.filter((x) => x === id).length;
    return `${ITEM_BY_ID[id].name}${n > 1 ? ` ×${n}` : ''}`;
  });
  root.add(text(scene, PX + 28, y, names.join(' · '), 16, '#c9c3e0', { wordWrap: { width: PW - 56 } }));
  root.add(button(scene, W / 2, PY + PH - 50, 240, 64, 'Close', close, { size: 24, fill: C.buttonHi }));
  return root;
}

interface PickOption { id: string; name: string; desc: string; icon: string; fill: number; line: number; price?: string }

/** A popup list of options to pick one from, with "Decide later". `claim` returns why a pick failed, if it did. */
function pickPopup(scene: Phaser.Scene, title: string, sub: string, options: PickOption[], claim: (id: string) => { ok: boolean; reason?: string }, onDone: () => void) {
  const root = scene.add.container(0, 0).setDepth(75);
  root.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.75).setOrigin(0).setInteractive());
  const ROW = options.length > 4 ? 136 : 150;
  const PX = 36, PW = W - 72, PH = 170 + options.length * ROW + 100, PY = Math.max(10, (H - PH) / 2);
  const g = scene.add.graphics();
  g.fillStyle(0x1b1828, 1).fillRoundedRect(PX, PY, PW, PH, 20);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(PX, PY, PW, PH, 20);
  root.add(g);
  root.add(text(scene, W / 2, PY + 28, title, 36, '#fde68a', { fontStyle: 'bold' }).setOrigin(0.5, 0));
  root.add(text(scene, W / 2, PY + 84, sub, 20, '#a59fc0', { align: 'center', wordWrap: { width: PW - 48 } }).setOrigin(0.5, 0));
  options.forEach((o, i) => {
    const x = PX + 24, y = PY + 140 + i * ROW, w = PW - 48, h = ROW - 14;
    const cg = scene.add.graphics();
    const paint = (hi: boolean) => {
      cg.clear();
      cg.fillStyle(o.fill, hi ? 1 : 0.85).fillRoundedRect(x, y, w, h, 14);
      cg.lineStyle(hi ? 4 : 2, o.line, 1).strokeRoundedRect(x, y, w, h, 14);
    };
    paint(false);
    root.add(cg);
    if (o.icon.length > 3) root.add(itemIcon(scene, x + 64, y + h / 2, o.icon, 96, 64) as Phaser.GameObjects.GameObject);
    else root.add(text(scene, x + 64, y + h / 2, o.icon, 54).setOrigin(0.5));
    root.add(text(scene, x + 130, y + 14, o.name, 24, '#f3efe0', { fontStyle: 'bold' }));
    if (o.price) root.add(text(scene, x + w - 16, y + 16, o.price, 18, '#fde68a', { fontStyle: 'bold' }).setOrigin(1, 0));
    root.add(text(scene, x + 130, y + 48, o.desc, 15, '#e7e2f7', { wordWrap: { width: w - 150 }, maxLines: 4 } as Phaser.Types.GameObjects.Text.TextStyle));
    const zone = scene.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => paint(true));
    zone.on('pointerout', () => paint(false));
    zone.on('pointerup', () => {
      const res = claim(o.id);
      if (!res.ok) {
        sfx.play('deny');
        floatText(scene, W / 2, y + h / 2, res.reason ?? "Can't take that", '#fca5a5', 22);
        return;
      }
      sfx.play('buy');
      root.destroy();
      onDone();
    });
    root.add(zone);
  });
  root.add(button(scene, W / 2, PY + PH - 56, 260, 64, 'Decide later', () => { root.destroy(); onDone(); }, { size: 22 }));
  return root;
}

/**
 * Boss reward (Roger, Dec 2): pick 1 of 3 Epics or the bag expansion. Picking claims it straight away;
 * "Later" closes the popup and the reward waits (the shop shows a button to reopen it).
 */
export function showRewardPicker(scene: Phaser.Scene, run: RunState, onDone: () => void) {
  const r = run.reward;
  if (!r) return null;
  const options = r.options.map((id): PickOption => {
    const bag = id === BAG_REWARD_ID;
    const def = ITEM_BY_ID[id];
    return {
      id, name: rewardName(id), icon: bag ? 'satchel' : id,
      desc: bag ? 'A free bag expansion: two Satchels (+8 backpack cells). They go next to your backpack if they fit, else into storage.' : def.desc,
      fill: bag ? 0x3a2a1c : RARITY_FILL[def.rarity], line: bag ? C.leatherLine : RARITY_COLOR[def.rarity],
    };
  });
  return pickPopup(scene, '👑 Boss defeated!', `Round ${r.round} reward: pick one`, options, (id) => claimReward(run, id), onDone);
}

/**
 * Gauntlet spoils (Roger, Dec 3): after every fight, 1 of 3 items of the round's tier, or gold (a little less than an item costs).
 * "Decide later" keeps the choice; it turns into the gold if the next fight starts first.
 */
export function showSpoilsPicker(scene: Phaser.Scene, run: RunState, onDone: () => void) {
  const sp = run.spoils;
  if (!sp) return null;
  const options = sp.options.map((id): PickOption => {
    const def = ITEM_BY_ID[id];
    return { id, name: def.name, icon: id, desc: def.desc, fill: RARITY_FILL[def.rarity], line: RARITY_COLOR[def.rarity], price: `worth 🪙 ${priceOf(id)}` };
  });
  options.push({ id: 'gold', name: `🪙 ${sp.gold} gold`, icon: '🪙', desc: 'Take the gold instead and spend it in the shop. Unpicked spoils become this gold when the next fight starts.', fill: 0x3a2f14, line: C.gold });
  return pickPopup(scene, '🎁 Spoils', `Pick one: a ${sp.tier} item or the gold`, options, (id) => claimSpoils(run, id), onDone);
}
