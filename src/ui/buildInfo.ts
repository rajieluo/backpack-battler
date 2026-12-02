import Phaser from 'phaser';
import { ITEM_BY_ID, RECIPES, priceOf, type ChampionDef } from '../data';
import { RECOMMENDED, REC_STAT } from '../data/recommended';
import { drawShapeFit, type TargetHook } from './recipeView';
import { canTarget } from '../game/target';
import { C, H, RARITY_COLOR, W, button, hex, text } from './theme';

/** One-line summary for a champion card, e.g. "❤️ ⚔️ 🧿 · Spirit Mantle". */
export function buildSummary(champId: string): string {
  const r = RECOMMENDED[champId];
  if (!r) return '';
  return `${r.stats.map((s) => REC_STAT[s.stat].name).join(' · ')} · ${ITEM_BY_ID[r.item]?.name ?? r.item}`;
}

/** Whether `itemId` is the item recommended for this champion. */
export const isRecommendedItem = (champId: string, itemId: string) => RECOMMENDED[champId]?.item === itemId;

/**
 * Popup with a champion's recommended stats and item. Tap anywhere to close.
 * With `target` (shop only, Roger Dec 2): a button sets the recommended item as the build target.
 */
export function showBuildInfo(scene: Phaser.Scene, champ: ChampionDef, depth = 70, target?: TargetHook): Phaser.GameObjects.Container | null {
  const rec = RECOMMENDED[champ.id];
  if (!rec) return null;
  const root = scene.add.container(0, 0).setDepth(depth);
  const PX = 32, PW = W - 64;
  root.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive().on('pointerup', () => root.destroy()));
  const g = scene.add.graphics();
  root.add(g);
  const body = scene.add.container(0, 0);
  root.add(body);

  let y = 24;
  body.add(text(scene, PX + 28, y, `⭐ Recommended build`, 28, '#f3efe0', { fontStyle: 'bold' }));
  y += 40;
  body.add(text(scene, PX + 28, y, `${champ.name} · ${champ.role}`, 17, hex(C.accent)));
  y += 40;

  body.add(text(scene, PX + 28, y, 'Stats to stack, most important first', 17, '#f3efe0', { fontStyle: 'bold' }));
  y += 32;
  rec.stats.forEach((s, i) => {
    const L = REC_STAT[s.stat];
    const why = text(scene, PX + 50, y + 38, s.why, 15, '#e7e2f7', { wordWrap: { width: PW - 92 } });
    const rh = 46 + why.height;
    const cg = scene.add.graphics();
    cg.fillStyle(0x2a2440, 1).fillRoundedRect(PX + 28, y, PW - 56, rh, 10);
    body.add(cg);
    body.add(text(scene, PX + 42, y + 10, `${i + 1}. ${L.icon}  ${L.name}`, 18, L.color, { fontStyle: 'bold' }));
    body.add(why);
    y += rh + 8;
  });

  y += 14;
  const def = ITEM_BY_ID[rec.item];
  body.add(text(scene, PX + 28, y, 'Recommended item', 17, '#f3efe0', { fontStyle: 'bold' }));
  y += 32;
  const box = 112;
  const shape = drawShapeFit(scene, def.id, box, box, 36);
  shape.setPosition(PX + 28 + (box - shape.getData('pw')) / 2, y + (box - shape.getData('ph')) / 2);
  body.add(shape);
  const tx = PX + 28 + box + 18, tw = PX + PW - 28 - tx;
  body.add(text(scene, tx, y, `${def.icon} ${def.name}`, 21, hex(RARITY_COLOR[def.rarity]), { fontStyle: 'bold' }));
  const made = RECIPES.find((r) => r.result === def.id);
  const parts = made ? `${ITEM_BY_ID[made.a].name} + ${ITEM_BY_ID[made.b].name}` : 'shop only';
  const meta = text(scene, tx, y + 30, `${def.rarity} · 🪙 ${priceOf(def.id)} · ${parts}`, 14, '#fde68a', { wordWrap: { width: tw } });
  body.add(meta);
  const desc = text(scene, tx, y + 36 + meta.height, def.desc, 15, '#e7e2f7', { wordWrap: { width: tw } });
  body.add(desc);
  y += Math.max(box, 40 + meta.height + desc.height) + 12;
  const why = text(scene, PX + 28, y, `Why: ${rec.why}`, 16, '#86efac', { wordWrap: { width: PW - 56 } });
  body.add(why);
  y += why.height + 18;
  if (target && canTarget(def.id)) {
    const on = target.current() === def.id;
    const label = on ? '🎯 Your build target · tap to clear' : '🎯 Set as build target';
    body.add(button(scene, W / 2, y + 26, PW - 56, 52, label, () => {
      target.set(on ? null : def.id);
      root.destroy();
    }, { size: 20, fill: on ? 0x6b4f12 : 0x0e7490 }));
    y += 52 + 18;
  }
  body.add(text(scene, PX + 28, y, 'A starting point picked from the kit and from simulated fights, not a rule.', 13, '#a59fc0', { wordWrap: { width: PW - 56 } }));
  y += 30;

  const PH = y + 56;
  const PY = Math.max(24, (H - PH) / 2);
  body.setY(PY);
  g.fillStyle(0x1b1828, 1).fillRoundedRect(PX, PY, PW, PH, 18);
  g.lineStyle(3, C.gold, 1).strokeRoundedRect(PX, PY, PW, PH, 18);
  root.add(text(scene, W / 2, PY + PH - 26, 'Tap anywhere to close', 15, '#6b6585').setOrigin(0.5));
  return root;
}
