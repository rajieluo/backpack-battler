/**
 * Gauntlet bosses (Roger, Dec 3): their own characters with their own mechanics, fought at rounds 10 and 15
 * (round 5 is a champion-board Gatekeeper). Never playable: they are in CHAMPIONS (so fights and portraits
 * resolve them) but not in CHAMPION_LIST. Each day picks one of the two for each round (game/gauntlet.ts).
 * Numbers are tuned with `npx vite-node scripts/gauntlet.ts`.
 */
import type { ChampionDef } from './types';

const boss = (d: Omit<ChampionDef, 'armorMult' | 'baseArmor' | 'baseMr' | 'hpPerRound' | 'starter' | 'role'> & Partial<ChampionDef>): ChampionDef => ({
  role: 'Boss', armorMult: 1, baseArmor: 10, baseMr: 10, hpPerRound: 0, starter: [], ...d,
});

export const MORWEN = boss({
  id: 'morwen',
  name: 'Morwen',
  title: 'the Lich',
  baseHp: 230,
  baseAd: 10,
  attackSpeed: 0.7,
  body: { radius: 50, speed: 230, attackRange: 300, chase: 0 },
  icon: '💀',
  passive: 'Phylactery: a soul jar sits in the arena. While it is whole, Morwen comes back once at half HP. Bounce into it to smash it. Bone bolts deal magic damage.',
  ultimate: 'Raise Dead: with the enemy in reach, a frost blast and a skeleton that chases the enemy for 6s.',
  mana: { start: 30, regen: 10, max: 100 },
  auto: { projectile: { speed: 650 }, adRatio: 1, apRatio: 0.15, magic: true },
  skills: [
    {
      name: 'Frost Nova', desc: 'Frost Nova (30 mana, 6s cooldown): 15 + 60% AP magic damage around her; the enemy moves 40% slower for 2s.',
      cost: 30, cooldown: 6, range: 170, fx: 'ring', damage: { base: 15, ap: 0.6, magic: true }, moveSlow: { pct: 0.4, duration: 2 },
    },
    {
      name: 'Bone Spear', desc: 'Bone Spear (35 mana, 5s cooldown): a spear of bone for 20 + 80% AP magic damage.',
      cost: 35, cooldown: 5, range: 420, fx: 'bolt', projectile: { speed: 700 }, damage: { base: 20, ap: 0.8, magic: true },
    },
  ],
  ult: {
    kind: 'nova', name: 'Raise Dead', icon: '🦴', charge: 90, chargePerAuto: 6, range: 400, look: 'raise',
    damage: { base: 10, ap: 0.3, magic: true },
    summon: { radius: 18, speed: 250, duration: 6, every: 0.6, dmg: { base: 6, ap: 0.15 } },
  },
  boss: {
    traits: ['Revives once at half HP while her phylactery stands: bounce into it to smash it.', 'At half HP: Soul Fury, attacks 40% faster.'],
    phylactery: { radius: 24, hpPct: 0.5 },
    phase: { at: 0.5, name: 'SOUL FURY', as: 0.4 },
  },
});

export const COLOSSUS = boss({
  id: 'colossus',
  name: 'Clockwork Colossus',
  title: 'the Iron Engine',
  baseHp: 500,
  baseAd: 24,
  attackSpeed: 0.8,
  body: { radius: 64, speed: 150, attackRange: 120, chase: 0.3 },
  icon: '⚙️',
  passive: 'Armor plates: starts with huge armor and magic resist in 5 plates; one falls off for every 20% HP it loses. Grinding gears orbit it and hit whatever they sweep over.',
  ultimate: 'Overheat Beam: with the enemy in reach, a long beam of scalding steam for big magic damage.',
  mana: { start: 20, regen: 9, max: 100 },
  auto: { orbit: { length: 50, look: 'gears' } },
  skills: [
    {
      name: 'Piston Punch', desc: 'Piston Punch (30 mana, 5s cooldown): 15 + 80% AD physical damage and a big shove.',
      cost: 30, cooldown: 5, range: 120, fx: 'fist', damage: { base: 15, ad: 0.8 }, knockback: { speed: 650, duration: 0.35 },
    },
    {
      name: 'Steam Vent', desc: 'Steam Vent (40 mana, 7s cooldown): 10 + 3% max HP magic damage around it; enemy attacks 25% slower for 3s.',
      cost: 40, cooldown: 7, range: 200, fx: 'ring', damage: { base: 10, maxHp: 0.03, magic: true }, slow: { pct: 0.25, duration: 3 },
    },
  ],
  ult: {
    kind: 'nova', name: 'Overheat Beam', icon: '🔥', charge: 100, chargePerAuto: 8, range: 520, look: 'beam',
    damage: { base: 40, maxHp: 0.05, magic: true },
  },
  boss: {
    traits: ['Armor plates: 5 plates of armor and MR, one falls off for every 20% HP lost.', 'At half HP: Overdrive, gears spin 60% faster and it moves 40% faster.'],
    plates: { count: 5, armor: 150, mr: 75 },
    phase: { at: 0.5, name: 'OVERDRIVE', orbitSpeed: 1.6, speed: 1.4 },
  },
});

export const VYRAXIS = boss({
  id: 'vyraxis',
  name: 'Vyraxis',
  title: 'the Ember Dragon',
  baseHp: 570,
  baseAd: 25,
  attackSpeed: 0.8,
  body: { radius: 60, speed: 220, attackRange: 120, chase: 0.2 },
  icon: '🐉',
  passive: 'A spiked tail sweeps around her and hits whatever it passes. At half HP she takes flight: she can\'t be hit for 2s, then rains fireballs that leave burning ground for the rest of the fight.',
  ultimate: 'Inferno: with the enemy close, a blast of dragonfire that also slows it.',
  mana: { start: 30, regen: 10, max: 100 },
  auto: { orbit: { length: 90, look: 'tail' } },
  skills: [
    {
      name: 'Fire Breath', desc: 'Fire Breath (35 mana, 5s cooldown): 25 + 80% AP magic damage.',
      cost: 35, cooldown: 5, range: 220, fx: 'ring', damage: { base: 25, ap: 0.8, magic: true },
    },
    {
      name: 'Wing Gust', desc: 'Wing Gust (30 mana, 7s cooldown): 15 + 50% AD physical damage and blows the enemy away.',
      cost: 30, cooldown: 7, range: 160, fx: 'push', damage: { base: 15, ad: 0.5 }, knockback: { speed: 700, duration: 0.35 },
    },
  ],
  ult: {
    kind: 'nova', name: 'Inferno', icon: '🌋', charge: 100, chargePerAuto: 8, range: 230, look: 'inferno',
    damage: { base: 40, ap: 1, magic: true }, moveSlow: { pct: 0.35, duration: 2 },
  },
  boss: {
    traits: ['At half HP: takes flight (can\'t be hit for 2s), then rains fireballs. Keep moving: each leaves burning ground.'],
    phase: {
      at: 0.5, name: 'TAKES FLIGHT', fly: 2,
      fireRain: { every: 2.2, delay: 1, radius: 60, duration: 4, impact: { base: 25, ap: 0.4 }, dps: { base: 12, ap: 0.1 } },
    },
  },
});

export const HOLLOW_KING = boss({
  id: 'hollowking',
  name: 'The Hollow King',
  title: 'of the Empty Throne',
  baseHp: 225,
  baseAd: 12,
  attackSpeed: 0.85,
  body: { radius: 50, speed: 260, attackRange: 130, chase: 0.25 },
  icon: '👑',
  passive: 'Shadow Copy: fights with half the stats your own items give you, on top of his own. The stronger your board, the stronger he is.',
  ultimate: 'Crown of Ash: with the enemy close, a burst of grave magic that stuns it and heals him.',
  mana: { start: 30, regen: 10, max: 100 },
  auto: { look: 'slash' },
  skills: [
    {
      name: 'Shadow Cleave', desc: 'Shadow Cleave (30 mana, 5s cooldown): 20 + 90% AD physical damage.',
      cost: 30, cooldown: 5, range: 140, fx: 'bash', damage: { base: 20, ad: 0.9 },
    },
    {
      name: 'Grave Chill', desc: 'Grave Chill (40 mana, 7s cooldown): 15 + 60% AP magic damage around him; enemy attacks 30% slower for 3s.',
      cost: 40, cooldown: 7, range: 220, fx: 'ring', damage: { base: 15, ap: 0.6, magic: true }, slow: { pct: 0.3, duration: 3 },
    },
  ],
  ult: {
    kind: 'nova', name: 'Crown of Ash', icon: '👑', charge: 90, chargePerAuto: 7, range: 210, look: 'crown',
    damage: { base: 35, maxHp: 0.04, magic: true }, stun: 1, heal: 0.08,
  },
  boss: {
    traits: ['Shadow Copy: gains half the stats your items give you.', 'At half HP: the crown awakens, +15 AD and 20% lifesteal.'],
    mirror: { share: 0.5 },
    phase: { at: 0.5, name: 'THE CROWN AWAKENS', ad: 15, lifesteal: 0.2 },
  },
});

export const BOSS_CHAMPIONS: ChampionDef[] = [MORWEN, COLOSSUS, VYRAXIS, HOLLOW_KING];
