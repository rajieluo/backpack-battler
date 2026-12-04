import Phaser from 'phaser';
import { ITEM_BY_ID, type ChampionDef } from '../data';
import type { Upgrade } from '../game/grid';
import { hasteMult, type FighterStats } from '../sim/combat';
import { C, H, W, hex, text } from './theme';

export const SKILL_ICON: Record<string, string> = { bash: '💥', ring: '🌋', bolt: '☄️', push: '🌬️', arrow: '🏹', buff: '⚡', blink: '🌘', rock: '🪨', fist: '👊', mine: '💣', tar: '🛢️', swing: '⚔️', dash: '💨', beam: '🔴', field: '🌀' };
/** Ultimate icon for a champion. */
export const ultIcon = (champ: ChampionDef) => champ.ult.icon;
/** Short trigger label for the ultimate tile, e.g. "Ult · 90 charge". */
export const ultTrigger = (champ: ChampionDef) => `Ult · ${champ.ult.charge} charge`;

const STAT_LABEL = {
  ad: { icon: '⚔️', name: 'AD', color: '#fdba74' },
  ap: { icon: '✨', name: 'AP', color: '#c4b5fd' },
  armor: { icon: '🛡️', name: 'Armor', color: '#cbd5e1' },
  mr: { icon: '🧿', name: 'MR', color: '#93c5fd' },
  maxHp: { icon: '❤️', name: 'Max HP', color: '#fca5a5' },
} as const;
type ScaleKey = keyof typeof STAT_LABEL;

/** Whether this build's skills and ultimate can crit (only Boundless Orb / Boundless Edge / Frostwaltz Fan allow it). */
const critNote = (st: FighterStats) =>
  st.skillCrit
    ? `Crits: yes, with this build (${Math.round(st.crit * 100)}% chance, ${st.skillCritMult}x damage).`
    : `Crits: skills and ultimates only crit with Boundless Orb (Big Staff + Zephyr Blade), Boundless Edge (H.A. Sword + Zephyr Blade) or Frostwaltz Fan (Zephyr Blade + Rimeguard Buckler).`;

/** Is ability `slot` (0, 1, or 2 = ultimate) upgraded on this board (Hektor)? */
export const isUpgraded = (upgrades: Upgrade[] | undefined, slot: number) => !!upgrades?.includes((['a1', 'a2', 'ult'] as const)[slot]);
/** Tile label with a gold star for an upgraded ability, e.g. "A1✦". */
export const upgradedLabel = (label: string, upgrades: Upgrade[] | undefined, slot: number) => (isUpgraded(upgrades, slot) ? `${label}✦` : label);

/** Short "what does it scale with" label for a skill button, e.g. "AD · Armor". Slot 2 is the ultimate. */
export function scalingTag(champ: ChampionDef, slot: number): string {
  if (slot === 2) return champ.ult.kind === 'taunt' ? 'Armor'  : champ.ult.kind === 'grow' ? 'Max HP' : champ.ult.kind === 'volley' || champ.ult.kind === 'recall' ? 'AD' : 'AP';
  if (champ.skills[slot].weaponSwing) return 'AD · Weapon';
  const d = champ.skills[slot].damage;
  if (!d) return '';
  return (Object.keys(STAT_LABEL) as ScaleKey[]).filter((k) => d[k]).map((k) => STAT_LABEL[k].name).join(' · ');
}

/**
 * Popup explaining a skill (slot 0/1) or the ultimate (slot 2): cost, cooldown, range, what it does,
 * and a "scales with" table showing how much each stat adds with the given build.
 * Tapping anywhere closes it and calls onClose.
 */
export function showSkillInfo(
  scene: Phaser.Scene,
  champ: ChampionDef,
  st: FighterStats,
  slot: number,
  opts: { color: number; buildLabel: string; onClose: () => void; depth?: number; upgrades?: Upgrade[] },
): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0).setDepth(opts.depth ?? 70);
  const close = () => {
    root.destroy();
    opts.onClose();
  };
  const PW = W - 64, PX = 32, PY = 330;
  const shade = scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive().on('pointerup', close);
  const g = scene.add.graphics();
  root.add([shade, g]);

  const clean = (s: string) => {
    const b = s.replace(/^[^:]*:\s*/, '');
    return b.charAt(0).toUpperCase() + b.slice(1);
  };
  let icon: string, title: string, meta: string, body: string;
  const scales: { key: ScaleKey; label: string; value: number }[] = [];
  let total = '';
  if (slot < 2) {
    const sk = champ.skills[slot];
    icon = SKILL_ICON[sk.fx];
    title = sk.name + (isUpgraded(opts.upgrades, slot) ? ' ✦' : '');
    const cd = Math.round(sk.cooldown * hasteMult(st.haste) * 10) / 10;
    const range = sk.weaponSwing ? st.swingReach ?? sk.range : sk.range;
    meta = `${['A1', 'A2'][slot]} · ${sk.cost} mana · ${cd}s cooldown${st.haste > 0 ? ` (${sk.cooldown}s base, ${st.haste} haste)` : ''} · range ${range}`;
    const up = champ.upgrades;
    const upNote = sk.upgradeDesc && up
      ? isUpgraded(opts.upgrades, slot)
        ? `\n\n✦ Upgraded. ${sk.upgradeDesc}`
        : `\n\nUpgrade (pick one after round ${up.first - 1}, the other comes after round ${up.second - 1}): ${sk.upgradeDesc}`
      : '';
    body = clean(sk.desc) + upNote + (sk.damage ? `\n\n${critNote(st)}` : '') + `\n\nSkills alternate A1, A2, A1, A2. A skill fires when you have the mana, it is off cooldown, and the enemy is inside its range.`;
    const d = sk.damage;
    const sw = champ.skills.find((k) => k.weaponSwing)?.weaponSwing;
    if (sw && sk.weaponSwing) {
      // My Best Weapon: damage comes from AD and the swung weapon.
      const w = st.weapon ?? null;
      const name = w ? ITEM_BY_ID[w.id]?.name ?? w.id : 'fists (no Weapon in the bag)';
      const vAd = sw.ad * st.ad;
      scales.push({ key: 'ad', label: `${Math.round(sw.ad * 100)}% of AD (${Math.round(st.ad)})`, value: vAd });
      const vW = sw.wpnAd * (w?.ad ?? 0);
      if (w?.ad) scales.push({ key: 'ad', label: `${Math.round(sw.wpnAd * 100)}% of ${name}'s AD (${w.ad})`, value: vW });
      const vTot = (sw.ap ?? 0) * st.ap;
      if (vTot) scales.push({ key: 'ap', label: `${Math.round((sw.ap ?? 0) * 100)}% of AP (${Math.round(st.ap)}) as magic`, value: vTot });
      const vAp = sw.wpnAp * (w?.ap ?? 0) + vTot;
      if (w?.ap && sw.wpnAp) scales.push({ key: 'ap', label: `${Math.round(sw.wpnAp * 100)}% of ${name}'s AP (${w.ap}) as magic`, value: sw.wpnAp * w.ap });
      const extras = [w?.crit ? `${Math.round(w.crit * 100)}% crit chance` : '', w?.lifesteal ? `${Math.round(w.lifesteal * 100)}% lifesteal` : ''].filter(Boolean).join(' and ');
      total = `Weapon: ${name}${w ? ` (reach ${st.swingReach})` : ''}. ${Math.round(sw.base)} base + scaling = ${Math.round(sw.base + vAd + vW)} physical${vAp ? ` + ${Math.round(vAp)} magic` : ''} damage, before the target's armor${extras ? `. Uses the weapon's ${extras}` : ''}`;
    } else if (d) {
      let sum = d.base;
      for (const k of Object.keys(STAT_LABEL) as ScaleKey[]) {
        const r = d[k];
        if (!r) continue;
        const v = r * st[k];
        sum += v;
        scales.push({ key: k, label: `${Math.round(r * 100)}% of ${STAT_LABEL[k].name} (${Math.round(st[k])})`, value: v });
      }
      total = `${d.base} base + scaling = ${Math.round(sum)} ${d.magic ? 'magic' : 'physical'} damage, before the target's ${d.magic ? 'MR' : 'armor'}${st.skillCrit ? `. Can crit (${Math.round(st.crit * 100)}% chance, ${st.skillCritMult}x)` : ''}`;
      const bd = sk.rock?.bounceDamage;
      if (bd) total += `. Boulder bounce: ${bd.base} + ${Math.round(bd.maxHp * 100)}% Max HP${bd.ap ? ` + ${Math.round(bd.ap * 100)}% AP` : ''} = ${Math.round(bd.base + bd.maxHp * st.maxHp + (bd.ap ?? 0) * st.ap)} ${d.magic ? 'magic' : 'physical'} damage`;
    }
  } else {
    const ult = champ.ult;
    icon = ult.icon;
    title = `${ult.name} (ultimate)` + (isUpgraded(opts.upgrades, 2) ? ' ✦' : '');
    meta = `Ult · ${ult.charge} charge · fires every time it fills${ult.kind === 'taunt' || ult.kind === 'grow' || ult.kind === 'recall' ? ` · range ${ult.range}` : ''}`;
    body = clean(champ.ultimate) + `\n\nCharge: +1 for each mana spent on A1 and A2, and +${ult.chargePerAuto} for each basic attack that lands. More mana and more attack speed both mean more ultimates.`;
    if (ult.kind === 'orbital' && champ.upgrades) {
      const p = ult.upgrade.pool;
      const what = `the circle locks on after ${ult.upgrade.lock}s instead of ${ult.lock}s, and the strike leaves a fire pool for ${p.duration}s (${p.base} + ${Math.round(p.ap * 100)}% AP magic damage per second).`;
      body += isUpgraded(opts.upgrades, 2) ? `\n\n✦ Upgraded: ${what}` : `\n\nUpgrade (after round ${champ.upgrades.ult - 1}): ${what}`;
    }
    body += `\n\n${critNote(st)}`;
    body += `\n\nPassive: ${champ.passive}`;
    if (ult.kind === 'taunt') {
      const v = st.armor * ult.thorns.armor;
      scales.push({ key: 'armor', label: `${Math.round(ult.thorns.armor * 100)}% of Armor (${st.armor}) as Thorns`, value: v });
      total = `Taunt ${ult.taunt}s, Thorns ${Math.round(ult.thorns.base + v)} for ${ult.thorns.duration}s (on top of item Thorns) and about ${Math.round(st.maxHp * ult.shieldMaxHp)} shield. A taunted enemy charges in and keeps swinging, so it hits your Thorns over and over.`;
    } else if (ult.kind === 'grow') {
      const g = champ.growth!;
      const hpAfter = st.maxHp * (1 + g.hp * ult.stacks);
      const v = ult.damage.maxHp * hpAfter;
      scales.push({ key: 'maxHp', label: `${Math.round(ult.damage.maxHp * 100)}% of Max HP (${Math.round(hpAfter)} after growing)`, value: v });
      total = `${ult.damage.base} base + scaling = ${Math.round(ult.damage.base + v)} physical damage before armor, plus a ${Math.round(ult.healPct * 100)}% max HP heal. Both get bigger as Pebble grows.`;
    } else if (ult.kind === 'volley') {
      const v = ult.damage.ad * st.ad;
      scales.push({ key: 'ad', label: `${Math.round(ult.damage.ad * 100)}% of AD (${Math.round(st.ad)}) per arrow`, value: v });
      const each = ult.damage.base + v;
      total = `${ult.damage.base} base + scaling = ${Math.round(each)} physical damage per arrow, ${Math.round(each * ult.arrows)} if all ${ult.arrows} land, before crits and the target's armor. Arrows are skill hits: no on-hit effects or lifesteal`;
    } else if (ult.kind === 'flurry') {
      const v = ult.damage.ap * st.ap;
      scales.push({ key: 'ap', label: `${Math.round(ult.damage.ap * 100)}% of AP (${st.ap}) per strike`, value: v });
      const each = ult.damage.base + v;
      total = `${ult.damage.base} base + scaling = ${Math.round(each)} magic damage per strike, ${Math.round(each * ult.strikes)} for all ${ult.strikes}, before crits and the target's MR`;
    } else if (ult.kind === 'recall') {
      const vB = ult.perBlade.ad * st.ad, vS = ult.slash.ad * st.ad;
      scales.push({ key: 'ad', label: `${Math.round(ult.perBlade.ad * 100)}% of AD (${Math.round(st.ad)}) per blade`, value: vB });
      scales.push({ key: 'ad', label: `${Math.round(ult.slash.ad * 100)}% of AD (${Math.round(st.ad)}) on the slash`, value: vS });
      const max = champ.blades?.max ?? 8;
      total = `${Math.round(ult.perBlade.base + vB)} physical damage per blade that passes through the enemy (up to ${max} blades: ${Math.round((ult.perBlade.base + vB) * max)}), then a ${Math.round(ult.slash.base + vS)} damage slash, before crits and armor`;
    } else if (ult.kind === 'orbital') {
      const v = ult.damage.ap * st.ap;
      scales.push({ key: 'ap', label: `${Math.round(ult.damage.ap * 100)}% of AP (${st.ap})`, value: v });
      total = `${ult.damage.base} base + scaling = ${Math.round(ult.damage.base + v)} magic damage, before crits and the target's MR (+${Math.round((champ.doomMark ?? 0) * 100)}% from Doom Mark when the enemy is in a Slow Field)`;
    } else if (ult.kind === 'boom') {
      const mine = champ.skills.find((k) => k.trap?.look === 'mine')?.damage ?? { base: 0, ap: 0 };
      const v = (mine.ap ?? 0) * st.ap * ult.mult;
      scales.push({ key: 'ap', label: `${Math.round((mine.ap ?? 0) * ult.mult * 100)}% of AP (${st.ap}) per mine`, value: v });
      const each = mine.base * ult.mult + v;
      total = `${Math.round(mine.base * ult.mult)} base + scaling = ${Math.round(each)} magic damage per mine within ${ult.blast} of the enemy, before the target's MR. More mines out means a bigger boom, so haste pays off. Then ${ult.reseed} fresh armed mines land around the enemy`;
    } else {
      const v = ult.damage.ap * st.ap;
      scales.push({ key: 'ap', label: `${Math.round(ult.damage.ap * 100)}% of AP (${st.ap}) per star`, value: v });
      const each = ult.damage.base + v;
      total = `${ult.damage.base} base + scaling = ${Math.round(each)} magic damage per star, ${Math.round(each * ult.bolts)} if all ${ult.bolts} land, before the target's MR`;
    }
  }

  root.add(text(scene, PX + 56, PY + 56, icon, 48).setOrigin(0.5));
  root.add(text(scene, PX + 100, PY + 24, title, 28, '#f3efe0', { fontStyle: 'bold' }));
  root.add(text(scene, PX + 100, PY + 62, meta, 16, hex(C.accent)));
  const bodyT = text(scene, PX + 28, PY + 112, body, 18, '#e7e2f7', { wordWrap: { width: PW - 56 }, lineSpacing: 5 });
  root.add(bodyT);

  let y = PY + 112 + bodyT.height + 22;
  if (scales.length) {
    root.add(text(scene, PX + 28, y, `Scales with (${opts.buildLabel})`, 17, '#f3efe0', { fontStyle: 'bold' }));
    y += 32;
    for (const s of scales) {
      const L = STAT_LABEL[s.key];
      const cg = scene.add.graphics();
      cg.fillStyle(0x2a2440, 1).fillRoundedRect(PX + 28, y, PW - 56, 36, 10);
      root.add(cg);
      root.add(text(scene, PX + 42, y + 18, `${L.icon}  ${s.label}`, 17, L.color, { fontStyle: 'bold' }).setOrigin(0, 0.5));
      root.add(text(scene, PX + PW - 42, y + 18, `+${Math.round(s.value)}`, 18, L.color, { fontStyle: 'bold' }).setOrigin(1, 0.5));
      y += 42;
    }
    const tt = text(scene, PX + 28, y + 4, total, 16, '#86efac', { wordWrap: { width: PW - 56 } });
    root.add(tt);
    y += tt.height + 8;
  }
  const PH = y - PY + 56;
  g.fillStyle(0x1b1828, 1).fillRoundedRect(PX, PY, PW, PH, 18);
  g.lineStyle(3, opts.color, 1).strokeRoundedRect(PX, PY, PW, PH, 18);
  root.add(text(scene, W / 2, PY + PH - 26, 'Tap anywhere to close', 15, '#6b6585').setOrigin(0.5));
  return root;
}
