import { ITEM_BY_ID, CHAMPIONS, priceOf, type ItemDef, type ChampionDef, type SkillDef } from '../data';
import { neighbours, size, type Board, type Placed, type Upgrade } from '../game/grid';
import { Rng } from './rng';

/** Max random turn (radians) when a ball bounces off a wall. */
export const WALL_JITTER = 0.35;
export const TICK = 0.05; // seconds
/** Arena size in arena units. Champions bounce around inside it. */
export const ARENA = { w: 600, h: 600 };
export const MAX_TIME = 60;
/** Every champion gains this much armor and magic resist each round after the first (keeps late fights from ending too fast). */
export const DEFENSE_PER_ROUND = 3;
export const FATIGUE_START = 30;
export const BASE_CRIT_MULT = 1.75;
/** Attack speed cap, in basic attacks per second. */
export const MAX_ATTACKS_PER_SEC = 2.5;
/** Cooldown (s) on Fallen King's Edge's current-HP damage. */
export const HP_ON_HIT_CD = 1;
/** Blade Recall's slash still lands if the enemy is within the ult's range + this when the last blade gets back. */
export const RECALL_SLASH_LEEWAY = 80;
/** Slow Field+ (Hektor): how long the tug toward the centre lasts each time the enemy enters the field. */
export const FIELD_PULL_TIME = 0.5;
/** Most extra physical damage giant slayer can give. */
export const GIANT_SLAYER_CAP = 0.5;
/** Haste above this counts half, so stacking lots of haste gives less and less. */
export const HASTE_SOFT_CAP = 40;
/** Haste after the soft cap: full value up to HASTE_SOFT_CAP, half value beyond it. */
export const effectiveHaste = (haste: number) => {
  const h = Math.max(0, haste);
  return h <= HASTE_SOFT_CAP ? h : HASTE_SOFT_CAP + (h - HASTE_SOFT_CAP) / 2;
};
/** League-style haste with a soft cap: cooldown multiplier for a haste value. 25 haste = 0.8x, 40 = 0.71x, 100 haste = 0.59x. */
export const hasteMult = (haste: number) => 100 / (100 + effectiveHaste(haste));

export interface FighterInput {
  name: string;
  championId: string;
  round: number;
  board: Board;
}

export type Side = 0 | 1;

/** uid is the item that caused the event, or -1 for the champion itself. */
export type BattleEvent =
  | { t: number; kind: 'hit'; side: Side; uid: number; amount: number; blocked: number; crit: boolean; magic: boolean; skill?: string }
  | { t: number; kind: 'cast'; side: Side; skill: string; slot: 0 | 1 }
  | { t: number; kind: 'heal'; side: Side; uid: number; amount: number }
  | { t: number; kind: 'armor'; side: Side; uid: number; amount: number; stat?: 'armor' | 'mr' | 'dr' }
  | { t: number; kind: 'shield'; side: Side; uid: number; amount: number }
  | { t: number; kind: 'thorns'; side: Side; amount: number }
  | { t: number; kind: 'stun'; side: Side; uid: number; duration: number }
  | { t: number; kind: 'taunt'; side: Side; duration: number }
  | { t: number; kind: 'slow'; side: Side; duration: number }
  | { t: number; kind: 'ult'; side: Side; amount: number }
  | { t: number; kind: 'revive'; side: Side; uid: number; amount: number }
  | { t: number; kind: 'stasis'; side: Side; uid: number; duration: number }
  | { t: number; kind: 'veil'; side: Side; duration: number }
  | { t: number; kind: 'knock'; side: Side }
  /** Growth (Pebble): side now has `stacks` stacks and body radius `radius`. */
  | { t: number; kind: 'grow'; side: Side; stacks: number; radius: number; hp: number }
  /** A spell shield blocked a hit on `side`; `by` = the burn that popped it (Fire Wall, Burning Ground), if it was one. */
  | { t: number; kind: 'block'; side: Side; by?: string }
  /** Stonewall (Pebble): `side` dropped boulder `id` at x, y with radius r (arena units). */
  | { t: number; kind: 'rock'; side: Side; id: number; x: number; y: number; r: number }
  /** A projectile hit `side`'s boulder `id` and was stopped; `left` more hits before it crumbles. */
  | { t: number; kind: 'rockBlock'; side: Side; id: number; x: number; y: number; left: number }
  /** `side`'s boulder `id` is gone: crumbled from hits (`broke`) or its time ran out. */
  | { t: number; kind: 'rockGone'; side: Side; id: number; x: number; y: number; broke: boolean }
  /** Trapper's Snarebow: `side` laid snare trap `id` at x, y (radius r); it went off (`sprung`) or ran out. */
  | { t: number; kind: 'trap'; side: Side; id: number; x: number; y: number; r: number }
  | { t: number; kind: 'trapGone'; side: Side; id: number; sprung: boolean }
  /** `side`'s trap snared the enemy for `duration` s. */
  | { t: number; kind: 'snare'; side: Side; duration: number }
  /** Berserker's Heart: `side` went Berserk (+amp damage, 0 = it ended). */
  | { t: number; kind: 'berserk'; side: Side; amp: number; duration: number }
  /** Nightfall Kris: `side`'s ultimate reset skill `slot`. */
  | { t: number; kind: 'reset'; side: Side; slot: 0 | 1 }
  /** Fizzwick: `side` dropped trap `id` (a Blast Mine or a Tar Pot puddle) at x, y, radius r. */
  | { t: number; kind: 'mine'; side: Side; id: number; x: number; y: number; r: number; look: 'mine' | 'tar' }
  /** `side`'s trap `id` is gone: the enemy set it off (`boom`), the ultimate blew it (`big`), or a newer one popped it (`pop`). */
  | { t: number; kind: 'mineGone'; side: Side; id: number; x: number; y: number; look: 'mine' | 'tar'; how: 'boom' | 'big' | 'pop' }
  /** My Best Weapon (Varrie): `side` swung `weapon` (item id, null = fists) reaching `reach` past its body's edge. */
  | { t: number; kind: 'swing'; side: Side; weapon: string | null; reach: number; counter?: boolean }
  /** Blade Step (Varrie): `side` charges (for `dur` s) from (x0, y0) to (x1, y1). */
  | { t: number; kind: 'dash'; side: Side; x0: number; y0: number; x1: number; y1: number; dur: number }
  /** Doom Laser (Hektor): `side` fired a beam from (x0, y0) to (x1, y1); `wall` = it left a fire wall. */
  | { t: number; kind: 'beam'; side: Side; x0: number; y0: number; x1: number; y1: number; wall: boolean }
  /** Orbital Laser (Hektor): `side`'s beam struck x, y (radius r); `hit` = it caught the enemy. */
  | { t: number; kind: 'orbital'; side: Side; x: number; y: number; r: number; hit: boolean }
  | { t: number; kind: 'fatigue'; amount: number };

export interface Snapshot {
  t: number;
  hp: [number, number];
  maxHp: [number, number];
  armor: [number, number];
  mr: [number, number];
  shield: [number, number];
  mana: [number, number];
  pos: [[number, number], [number, number]];
  /** Skill cooldowns left, per side. */
  cd: [[number, number], [number, number]];
  /** Ultimate charge, 0 to 1. */
  ult: [number, number];
  /** Body radius per side (changes when a champion grows). */
  size: [number, number];
  /** Projectiles in flight: x, y, owner side, kind (0 basic attack, 1 skill, 2 ultimate). */
  proj: [number, number, Side, 0 | 1 | 2 | 3][];
  /** Boulders on the field (Stonewall): x, y, radius, owner side, hits left before it crumbles. */
  rocks?: [number, number, number, Side, number][];
  /** Snare traps (Trapper's Snarebow): x, y, radius, owner. */
  traps?: [number, number, number, Side][];
  /** Fizzwick's traps: x, y, radius, owner, armed (1) or not yet (0), look (0 mine, 1 tar, 2 bouncing mine). */
  mines?: [number, number, number, Side, 0 | 1, 0 | 1 | 2][];
  /** Spinning Galaxy stars (Starcaller's Galaxy): x, y, owner. */
  stars?: [number, number, Side][];
  /** Varrie's blades: x, y, owner, flying back (1) or stuck in the ground (0), id (stable, for drawing). */
  blades?: [number, number, Side, 0 | 1, number][];
  /**
   * Hektor's zones. beams: x0, y0, x1, y1, owner, 0 = warning line / 1 = firing. walls: fire walls x0, y0, x1, y1, owner.
   * fields: Slow Fields x, y, r, owner. pools: fire pools x, y, r, owner. reticles: Orbital Laser circles x, y, r, owner, share of the countdown gone (0 to 1).
   */
  doom?: {
    beams?: [number, number, number, number, Side, 0 | 1][];
    walls?: [number, number, number, number, Side][];
    fields?: [number, number, number, Side][];
    pools?: [number, number, number, Side][];
    reticles?: [number, number, number, Side, number][];
  };
  /** Orbiting weapon angle per side in radians, ever increasing (null for champions without one). */
  wpn?: [number | null, number | null];
}

/** Exact per-fighter totals for the end-of-fight review (not rounded tick by tick). */
export interface FightTotals {
  /** Damage this fighter landed on the enemy after the enemy's armor / magic resist (shielded damage included). */
  dealt: { auto: number; skill: number; ult: number; thorns: number; physical: number; magic: number };
  /** Damage this fighter's own armor / magic resist stopped. */
  mitigated: number;
  /** Damage blocked while invulnerable. */
  invulnerable: number;
  /** Damage soaked by this fighter's shields. */
  absorbed: number;
  /** Damage this fighter took to HP or shield, by source. */
  taken: { enemy: number; fatigue: number };
  healed: { regen: number; lifesteal: number; items: number; revive: number };
  shieldGained: number;
}

export interface BattleResult {
  winner: Side;
  duration: number;
  events: BattleEvent[];
  snapshots: Snapshot[];
  totals: [FightTotals, FightTotals];
}

const emptyTotals = (): FightTotals => ({
  dealt: { auto: 0, skill: 0, ult: 0, thorns: 0, physical: 0, magic: 0 },
  mitigated: 0,
  invulnerable: 0,
  absorbed: 0,
  taken: { enemy: 0, fatigue: 0 },
  healed: { regen: 0, lifesteal: 0, items: 0, revive: 0 },
  shieldGained: 0,
});

interface ItemRt {
  p: Placed;
  def: ItemDef;
  cd: number;
  /** Armor/MR multiplier: champion passive plus neighbour bonuses. */
  armorMult: number;
  used: boolean;
}

/** Final champion stats after items. */
export interface FighterStats {
  maxHp: number;
  ad: number;
  ap: number;
  as: number; // bonus attack speed
  armor: number;
  mr: number;
  crit: number;
  critMult: number;
  /** Crit damage for skills and the ultimate: the higher of critMult and a skillCritMult item (Frostwaltz Fan). */
  skillCritMult: number;
  lifesteal: number;
  regen: number;
  thorns: number;
  startMana: number;
  manaRegen: number;
  /** Haste: skill cooldowns × 100 / (100 + haste). */
  haste: number;
  /** Skills and ultimate can crit. Only items with skillCrit (Boundless Edge, Boundless Orb, Frostwaltz Fan) turn this on. */
  skillCrit: boolean;
  /** Basic attacks roll crit chance. Frostwaltz Fan (critToSkills) turns this off and moves crits to skills. */
  autoCrit: boolean;
  /** Varrie: the strongest Weapon in the bag (My Best Weapon swings it), and how far the swing reaches. */
  weapon?: { id: string; ad: number; ap: number; crit: number; lifesteal: number; cells: number } | null;
  swingReach?: number;
}

interface FighterRt extends FighterStats {
  champ: ChampionDef;
  /** Current body radius and move speed (Growth changes them mid-fight). */
  radius: number;
  speed: number;
  /** Growth stacks, and the max HP / AD they are measured from. */
  growth: number;
  /** Extra body size from ultimates (Pebble's Landslide), as a share of base radius, on top of Growth. */
  ultSize: number;
  growBaseHp: number;
  growBaseAd: number;
  /** Items: extra HP per Growth stack (multiplier), and stacks at the start of battle. */
  growthHpMult: number;
  /** Most Growth stacks this fight (rises with the round). */
  growthCap: number;
  startGrowth: number;
  knockUntil: number;
  /** Orbiting weapon (Brakka): its angle, and the angle at its last hit (one hit per pass). */
  wpnAngle: number;
  wpnHitAt: number;
  knockSpeed: number;
  knockDur: number;
  ultBoltsLeft: number;
  nextUltBolt: number;
  /** Mana spent on skills since the ultimate last fired. */
  ultCharge: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  shield: number;
  mana: number;
  attackCd: number;
  nextSkill: 0 | 1;
  skillCd: [number, number];
  rampStacks: number;
  rampAs: { perAttack: number; max: number } | null;
  attackStun: number;
  overhealCap: number;
  overhealGiven: number;
  hasteAs: number;
  hasteUntil: number;
  slowPct: number;
  slowUntil: number;
  stunUntil: number;
  /** Taunted until this time (Brakka's ultimate). */
  tauntUntil: number;
  /** Stun that landed during a taunt: it waits and applies when the taunt ends (taunt takes priority). */
  pendingStun: number;
  /** Ultimate Thorns (Brakka) and how much, until this time. */
  ultThornsUntil: number;
  ultThorns: number;
  ultUsed: boolean;
  magicAmp: number;
  echo: { base: number; ap: number } | null;
  burn: { pctMaxHp: number; duration: number } | null;
  magicPen: number;
  armorPen: number;
  chillAura: number;
  spellShieldCd: number;
  spellShieldReadyAt: number;
  /** Burn on this fighter: until when, share of max HP per second, damage not yet reported. */
  burnUntil: number;
  burnPct: number;
  burnAcc: { amount: number; blocked: number };
  execute: { threshold: number; bonus: number } | null;
  revive: ItemRt | null;
  stasis: ItemRt | null;
  stasisUntil: number;
  /** Invulnerable from an item (stasis), not from Kesh's Veil. Fizzwick's traps still hit a Veiled enemy (Roger). */
  itemStasisUntil: number;
  /** Untargetable (Kesh's Veil) until this time: the enemy holds its attacks and skills. */
  veilUntil: number;
  items: ItemRt[];
  /** Basic attacks fired (Wren's Bullseye) and landed (Leviathan Slayer). */
  autosFired: number;
  autosLanded: number;
  /** Quickdraw-style self haste from a skill. */
  skillHasteAs: number;
  skillHasteUntil: number;
  splitShot: number;
  nthHit: { every: number; base: number; ad: number } | null;
  currentHpOnHit: number;
  /** War Hammer / Colossus Maul: Crushing Blow (strongest one), and when it last fired. */
  crushingBlow: { maxHpPct: number; stun: number; cooldown: number } | null;
  crushingAt: number;
  /** Last time the current-HP on-hit bonus applied (it has a short cooldown so fast attackers don't multiply it). */
  hpOnHitAt: number;
  giantSlayer: number;
  /** Legendaries (Unique, strongest copy applies). Starcaller's Galaxy: the ultimate lays a ring of spinning stars. */
  starTrap: { stars: number; ring: number; starR: number; revs: number; duration: number; startCharge: number } | null;
  /** Berserker's Heart: the Berserk effect, how much armor/MR it took away, its damage bonus and when it ends. */
  berserk: { share: number; ampPer: number; duration: number } | null;
  berserkLost: [number, number];
  berserkAmp: number;
  berserkUntil: number;
  /** Worldspine Core: boulders the ultimate drops. */
  ultRocks: number;
  rockBuff: { base: number; maxHp: number } | null;
  /** Trapper's Snarebow: trap left by a dash skill. */
  snareTrap: { radius: number; root: number; duration: number; qBonus: number } | null;
  /** A trap went off: the next basic attack that lands deals this much more damage. */
  /** Trapper's Snarebow: the next first-skill cast is empowered (unlimited range, bonus damage). */
  snareQ: boolean;
  /** Can't move (snared) until this time; can still attack and cast. */
  rootUntil: number;
  /** Nightfall Kris: the ultimate resets both skills; this slot is cast next. */
  ultResetSkill: 0 | 1 | null;
  /** Nightfall Kris: the next cast of this skill slot costs no mana. */
  freeSkill: 0 | 1 | null;
  /** Tar Pot on this fighter: moves this much slower until moveSlowUntil, and its next mine hit takes mineAmp more damage. */
  moveSlowPct: number;
  moveSlowUntil: number;
  mineAmp: number;
  /** Blast Powder Barrel (Fizzwick legendary): the ultimate's mines bounce around and blast the enemy away. */
  bouncingMines: { speed: number; knock: { speed: number; duration: number } } | null;
  /** Blade Recall: blades are flying back; the slash lands when the last one arrives. */
  recalling: boolean;
  /** Blade Step: charging straight ahead until `until` (ignores the enemy's body), dropping blades along the way. */
  charge: { until: number; vx: number; vy: number; land: (t: number) => void; hit: boolean; lastX: number; lastY: number; every: number } | null;
  /** Blade Step: bonus armor and magic resist (already added to armor/mr) and when it comes off. */
  chargeReduce: { amount: number; until: number } | null;
  /** Hundredfold Scabbard (Varrie legendary): more blades allowed, and My Best Weapon drops extra. */
  bladeSheath: { max: number; swing: number; slash?: number } | null;
  /** Hektor: upgrades taken this run (from the board). */
  up: Set<Upgrade>;
  /** Slow Field: the next basic attack that lands deals this much more. */
  /** Slow Field: the next basic attack that lands adds this skill hit (Roger: skill damage with an AP ratio). */
  fieldShot: { base: number; ap: number } | null;
  /** Doomsday Array: Orbital Laser leaves burning ground. */
  orbitalBurn: { radius: number; duration: number; base: number; ap: number } | null;
  /** Orbital Laser: the target circle while it counts down. */
  orbital: { x: number; y: number; start: number; lockAt: number; r: number } | null;
}

/** Varrie's My Best Weapon weapon: the Weapon in the bag with the highest shop price; ties go to more AD. */
export function strongestWeapon(board: Board): ItemDef | null {
  const ws = board.items.map((p) => ITEM_BY_ID[p.defId]).filter((d) => d?.tags.includes('Weapon'));
  ws.sort((a, b) => priceOf(b.id) - priceOf(a.id) || (b.stats?.ad ?? 0) - (a.stats?.ad ?? 0) || (b.stats?.ap ?? 0) - (a.stats?.ap ?? 0) || a.id.localeCompare(b.id));
  return ws[0] ?? null;
}

/** Champion stats for a board, before the fight starts. Also used by the shop to show totals. */
export function computeStats(championId: string, round: number, board: Board): FighterStats {
  return buildFighter({ name: '', championId, round, board });
}

function buildFighter(f: FighterInput): FighterRt {
  const champ = CHAMPIONS[f.championId];
  const items: ItemRt[] = f.board.items.map((p) => ({ p, def: ITEM_BY_ID[p.defId], cd: 0, armorMult: champ.armorMult, used: false }));
  const st: FighterStats = {
    maxHp: champ.baseHp + champ.hpPerRound * (f.round - 1),
    ad: champ.baseAd,
    ap: 0,
    as: 0,
    armor: champ.baseArmor + DEFENSE_PER_ROUND * (f.round - 1),
    mr: champ.baseMr + DEFENSE_PER_ROUND * (f.round - 1),
    crit: 0,
    critMult: BASE_CRIT_MULT,
    skillCritMult: BASE_CRIT_MULT,
    lifesteal: 0,
    regen: 0,
    thorns: 0,
    startMana: champ.mana.start,
    manaRegen: champ.mana.regen,
    haste: 0,
    skillCrit: false,
    autoCrit: true,
  };
  // Neighbour effects are worked out once at the start of battle.
  for (const it of items) {
    for (const n of neighbours(f.board, it.p).map((q) => ITEM_BY_ID[q.defId])) {
      const tags = it.def.tags;
      if (tags.includes('Weapon')) {
        st.ad += n.adjWeaponAd ?? 0;
        st.as += n.adjWeaponAs ?? 0;
        st.lifesteal += n.adjWeaponLifesteal ?? 0;
      }
      if (tags.includes('Magic')) st.ap += n.adjMagicAp ?? 0;
      if (tags.includes('Armor')) it.armorMult += n.adjArmorPct ?? 0;
    }
  }
  for (const it of items) {
    const s = it.def.stats ?? {};
    st.maxHp += s.hp ?? 0;
    if (!champ.growth) st.maxHp += it.def.noGrowthHp ?? 0;
    st.ad += s.ad ?? 0;
    st.ap += (s.ap ?? 0) * (champ.apMult ?? 1);
    st.as += s.as ?? 0;
    st.armor += Math.round((s.armor ?? 0) * it.armorMult);
    st.mr += Math.round((s.mr ?? 0) * it.armorMult);
    st.crit += s.crit ?? 0;
    st.lifesteal += s.lifesteal ?? 0;
    st.regen += s.regen ?? 0;
    st.thorns += s.thorns ?? 0;
    st.startMana += s.mana ?? 0;
    st.manaRegen += s.manaRegen ?? 0;
    st.haste += s.haste ?? 0;
    if (it.def.critMult) st.critMult = Math.max(st.critMult, it.def.critMult);
    if (it.def.skillCrit) st.skillCrit = true;
    if (it.def.critToSkills) st.autoCrit = false;
    if (it.def.skillCritMult) st.skillCritMult = Math.max(st.skillCritMult, it.def.skillCritMult);
  }
  // Skill and ult crits use the best crit damage available (Specter Waltz's 2x applies to them too).
  st.skillCritMult = Math.max(st.skillCritMult, st.critMult);
  st.ap = Math.round(st.ap);
  // Arsenal (Varrie): AD for each different Weapon in the bag.
  if (champ.arsenal) {
    const kinds = new Set(items.filter((i) => i.def.tags.includes('Weapon')).map((i) => i.def.id)).size;
    st.ad += champ.arsenal.adPer * Math.min(champ.arsenal.max ?? Infinity, kinds);
  }
  // League-style caps: crit chance tops out at 100%.
  st.crit = Math.min(1, st.crit);
  const ramp = items.find((i) => i.def.rampAs)?.def.rampAs ?? null;
  const haste = items.map((i) => i.def.haste).filter((h) => h).sort((a, b) => b!.as - a!.as)[0];
  return {
    ...st,
    champ,
    radius: champ.body.radius,
    speed: champ.body.speed,
    growth: 0,
    ultSize: 0,
    growBaseHp: st.maxHp,
    growBaseAd: st.ad,
    growthCap: champ.growth ? Math.min(champ.growth.maxStacks, Math.floor(champ.growth.capStart + champ.growth.capPerRound * (f.round - 1))) : 0,
    // Unique: the per-stack HP bonus and the starting Growth of items that have one (Mountainheart) count once per item kind;
    // plain startGrowth items (Garnet Shard) still add up.
    growthHpMult: 1 + Math.max(0, ...items.map((i) => i.def.growthHp ?? 0)),
    startGrowth: [...new Map(items.map((i) => [i.def.growthHp ? i.def.id : `#${i.p.uid}`, i.def.startGrowth ?? 0])).values()].reduce((s, n) => s + n, 0),
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    hp: st.maxHp,
    shield: 0,
    mana: Math.min(champ.mana.max, st.startMana),
    attackCd: 1 / champ.attackSpeed,
    nextSkill: 0,
    skillCd: [0, 0],
    rampStacks: 0,
    rampAs: ramp,
    attackStun: Math.max(0, ...items.map((i) => i.def.attackStun ?? 0)),
    overhealCap: Math.max(0, ...items.map((i) => i.def.overhealShieldCap ?? 0)),
    overhealGiven: 0,
    hasteAs: haste?.as ?? 0,
    hasteUntil: haste?.duration ?? 0,
    slowPct: 0,
    slowUntil: -1,
    stunUntil: -1,
    tauntUntil: -1,
    pendingStun: 0,
    ultThornsUntil: -1,
    ultThorns: 0,
    ultUsed: false,
    magicAmp: items.reduce((s, i) => s + (i.def.magicAmp ?? 0), 0),
    echo: items.map((i) => i.def.skillEcho).find((e) => e) ?? null,
    burn: items.map((i) => i.def.skillBurn).find((e) => e) ?? null,
    chillAura: Math.min(0.4, items.reduce((s, i) => s + (i.def.chillAura ?? 0), 0)),
    magicPen: Math.min(0.8, items.reduce((s, i) => s + (i.def.magicPen ?? 0), 0)),
    // Unique (armor pen doesn't stack): highest applies.
    armorPen: Math.max(0, ...items.map((i) => i.def.armorPen ?? 0)),
    spellShieldCd: Math.min(Infinity, ...items.map((i) => i.def.spellShield?.cooldown ?? Infinity)),
    spellShieldReadyAt: 0,
    burnUntil: -1,
    burnPct: 0,
    burnAcc: { amount: 0, blocked: 0 },
    execute: items.map((i) => i.def.executeMagic).filter((e) => e).sort((a, b) => b!.bonus - a!.bonus)[0] ?? null,
    revive: items.find((i) => i.def.revive) ?? null,
    stasis: items.find((i) => i.def.stasis) ?? null,
    stasisUntil: -1,
    itemStasisUntil: -1,
    veilUntil: -1,
    knockUntil: -1,
    wpnAngle: 0,
    wpnHitAt: -Infinity,
    knockSpeed: 0,
    knockDur: 1,
    ultBoltsLeft: 0,
    nextUltBolt: 0,
    // Starcaller's Galaxy: the ultimate starts part charged.
    ultCharge: champ.ult.charge * Math.max(0, ...items.map((i) => i.def.starTrap?.startCharge ?? 0)),
    items,
    autosFired: 0,
    autosLanded: 0,
    skillHasteAs: 0,
    skillHasteUntil: -1,
    splitShot: Math.max(0, ...items.map((i) => i.def.splitShot ?? 0)),
    nthHit: items.map((i) => i.def.nthHit).filter((e) => e).sort((a, b) => b!.base - a!.base)[0] ?? null,
    currentHpOnHit: items.reduce((s, i) => s + (i.def.currentHpOnHit ?? 0), 0),
    crushingBlow: items.map((i) => i.def.crushingBlow).filter((c) => !!c).sort((a, b) => b!.maxHpPct - a!.maxHpPct || b!.stun - a!.stun)[0] ?? null,
    crushingAt: -Infinity,
    hpOnHitAt: -Infinity,
    giantSlayer: Math.max(0, ...items.map((i) => i.def.giantSlayer ?? 0)),
    // Legendaries are Unique: the strongest copy applies.
    starTrap: items.map((i) => i.def.starTrap).find((x) => !!x) ?? null,
    berserk: items.map((i) => i.def.berserk).filter((b) => !!b).sort((a, b) => b!.ampPer - a!.ampPer)[0] ?? null,
    berserkLost: [0, 0],
    berserkAmp: 0,
    berserkUntil: -1,
    ultRocks: Math.max(0, ...items.map((i) => i.def.ultRocks ?? 0)),
    rockBuff: items.map((i) => i.def.rockBuff).find((b) => !!b) ?? null,
    snareTrap: items.map((i) => i.def.snareTrap).filter((b) => !!b).sort((a, b) => b!.root - a!.root)[0] ?? null,
    rootUntil: -1,
    snareQ: false,
    ultResetSkill: items.find((i) => i.def.ultResetSkill !== undefined)?.def.ultResetSkill ?? null,
    freeSkill: null,
    moveSlowPct: 0,
    moveSlowUntil: -1,
    mineAmp: 0,
    bouncingMines: items.map((i) => i.def.bouncingMines).find((b) => !!b) ?? null,
    ...weaponOf(champ, f.board),
    recalling: false,
    charge: null,
    chargeReduce: null,
    bladeSheath: items.map((i) => i.def.bladeSheath).filter((b) => !!b).sort((a, b) => b!.max - a!.max)[0] ?? null,
    up: new Set(champ.upgrades ? (f.board.upgrades ?? []).filter((u) => u === 'a1' || u === 'a2') : []),
    fieldShot: null,
    orbitalBurn: items.map((i) => i.def.orbitalBurn).find((e) => !!e) ?? null,
    orbital: null,
  };
}

function weaponOf(champ: ChampionDef, board: Board): { weapon: FighterStats['weapon']; swingReach: number } {
  const sw = champ.skills.find((k) => k.weaponSwing)?.weaponSwing;
  if (!sw) return { weapon: null, swingReach: 0 };
  const w = strongestWeapon(board);
  if (!w) return { weapon: null, swingReach: sw.reach };
  const { w: cw, h: ch } = size(w.id, 0);
  const cells = Math.max(cw, ch);
  const s = w.stats ?? {};
  return { weapon: { id: w.id, ad: s.ad ?? 0, ap: s.ap ?? 0, crit: s.crit ?? 0, lifesteal: s.lifesteal ?? 0, cells }, swingReach: sw.reach + sw.perCell * Math.max(0, Math.min(6, cells) - 2) };
}

/** Starcaller's Galaxy: inner corners of the star sit at this share of the outer points' distance. */
const GALAXY_INNER = 0.45;

const round1 = (n: number) => Math.round(n * 100) / 100;

/** Half-width of the banned starting heading zones (Roger: 15°). */
export const START_BAN = (15 * Math.PI) / 180;

/**
 * Starting heading in radians (screen axes, y down) from one roll `u` in [0, 1), uniform over the allowed angles.
 * Melee may not start within START_BAN of horizontal (left or right); ranged (projectile autos) may not start within
 * START_BAN of vertical (up or down).
 */
export function startAngle(ranged: boolean, u: number): number {
  const arc = Math.PI - 2 * START_BAN;
  const a = u * 2 * arc;
  const ang = a < arc ? START_BAN + a : Math.PI + START_BAN + (a - arc);
  return ranged ? ang + Math.PI / 2 : ang;
}

/**
 * Deterministic battle: the same two boards and seed always give the same result.
 * Each champion basic-attacks on its attack speed, generates mana every second, and casts its two skills in turn
 * (a skill needs enough mana and must be off cooldown). The ultimate fires on its own condition.
 */
export function simulate(a: FighterInput, b: FighterInput, seed: number): BattleResult {
  const rng = new Rng(seed);
  const F: [FighterRt, FighterRt] = [buildFighter(a), buildFighter(b)];
  const events: BattleEvent[] = [];
  // Start in opposite corners (side 0 bottom-left, side 1 top-right), heading off at a random angle, except that melee
  // never starts within 15° of horizontal and ranged never within 15° of vertical (Roger).
  for (const side of [0, 1] as const) {
    const f = F[side];
    const r = f.radius;
    f.x = side === 0 ? r + 60 : ARENA.w - r - 60;
    f.y = side === 0 ? ARENA.h - r - 60 : r + 60;
    const ang = startAngle(!!f.champ.auto?.projectile, rng.next());
    f.vx = Math.cos(ang) * f.speed;
    f.vy = Math.sin(ang) * f.speed;
  }
  const gap = () => Math.hypot(F[0].x - F[1].x, F[0].y - F[1].y) - F[0].radius - F[1].radius;

  /** Stonewall boulders: static obstacles. Champions bounce off them; they stop the other side's projectiles. */
  /** `sturdy` boulders (Worldspine Core) never break from projectiles; `bounce` overrides the skill's bounce damage. */
  interface Rock { id: number; side: Side; x: number; y: number; r: number; until: number; hits: number; sturdy?: boolean; bounce?: { base: number; maxHp: number } }
  let rocks: Rock[] = [];
  let rockIds = 0;
  /** Trapper's Snarebow traps: the enemy touching one is snared (can't move) and the trap is used up. */
  interface Trap { id: number; side: Side; x: number; y: number; r: number; until: number }
  let traps: Trap[] = [];
  let trapIds = 0;
  /** Trapper's Snarebow: Volley drops a snare trap where Wren stands (Roger). */
  const dropTrap = (side: Side, t: number) => {
    const f = F[side];
    if (!f.snareTrap) return;
    const k: Trap = { id: trapIds++, side, x: f.x, y: f.y, r: f.snareTrap.radius, until: t + f.snareTrap.duration };
    traps.push(k);
    events.push({ t, kind: 'trap', side, id: k.id, x: Math.round(k.x), y: Math.round(k.y), r: k.r });
  };
  const checkTraps = (t: number) => {
    for (const k of [...traps]) {
      if (t >= k.until - 1e-9) {
        traps = traps.filter((q) => q !== k);
        events.push({ t, kind: 'trapGone', side: k.side, id: k.id, sprung: false });
        continue;
      }
      const foe = F[1 - k.side];
      if (foe.hp <= 0 || t <= foe.stasisUntil) continue;
      if (Math.hypot(foe.x - k.x, foe.y - k.y) > foe.radius + k.r) continue;
      const root = F[k.side].snareTrap?.root ?? 0;
      // Snaring resets Piercing Arrow and lines it up next, empowered (Roger).
      const own = F[k.side];
      own.skillCd[0] = 0;
      own.nextSkill = 0;
      own.snareQ = true;
      own.freeSkill = 0; // and costs no mana, so it is never stuck waiting
      events.push({ t, kind: 'reset', side: k.side, slot: 0 });
      foe.rootUntil = Math.max(foe.rootUntil, t + root);
      foe.vx *= 0.001;
      foe.vy *= 0.001;
      traps = traps.filter((q) => q !== k);
      events.push({ t, kind: 'trapGone', side: k.side, id: k.id, sprung: true });
      events.push({ t, kind: 'snare', side: k.side, duration: root });
    }
  };

  /** Fizzwick's traps (Blast Mine, Tar Pot): hidden until the enemy touches an armed one, then the skill lands. */
  /** vx/vy: Blast Powder Barrel's bouncing mines roll around the arena. */
  interface Mine { id: number; side: Side; x: number; y: number; r: number; armAt: number; look: 'mine' | 'tar'; vx?: number; vy?: number; land: (t: number, mult?: number, src?: 'skill' | 'ult', name?: string) => void }
  let mines: Mine[] = [];
  let mineIds = 0;
  const removeMine = (m: Mine, t: number, how: 'boom' | 'big' | 'pop') => {
    mines = mines.filter((q) => q !== m);
    events.push({ t, kind: 'mineGone', side: m.side, id: m.id, x: Math.round(m.x), y: Math.round(m.y), look: m.look, how });
  };
  const placeMine = (side: Side, sk: SkillDef, t: number, x: number, y: number, armed: boolean, land: Mine['land']) => {
    const tr = sk.trap!;
    const f = F[side];
    const max = tr.max;
    const mine = mines.filter((m) => m.side === side && m.look === tr.look);
    // Volatile: a new trap pops the oldest of its kind once the limit is reached.
    for (let n = mine.length; n >= max; n--) removeMine(mine[mine.length - n], t, 'pop');
    const m: Mine = {
      id: mineIds++, side, look: tr.look, r: tr.radius, land,
      x: Math.min(ARENA.w - tr.radius, Math.max(tr.radius, x)), y: Math.min(ARENA.h - tr.radius, Math.max(tr.radius, y)),
      armAt: armed ? t : t + tr.arm,
    };
    // Blast Powder Barrel: Big Boom's mines roll off away from the enemy and bounce around the arena.
    if (armed && tr.look === 'mine' && f.bouncingMines) {
      const foe = F[1 - side];
      const a = Math.atan2(m.y - foe.y, m.x - foe.x);
      m.vx = Math.cos(a) * f.bouncingMines.speed;
      m.vy = Math.sin(a) * f.bouncingMines.speed;
    }
    mines.push(m);
    events.push({ t, kind: 'mine', side, id: m.id, x: Math.round(m.x), y: Math.round(m.y), r: m.r, look: m.look });
  };
  /** The enemy touching an armed trap sets it off. */
  const checkMines = (t: number) => {
    for (const m of mines) {
      if (m.vx === undefined || m.vy === undefined) continue;
      m.x += m.vx * TICK;
      m.y += m.vy * TICK;
      if (m.x < m.r || m.x > ARENA.w - m.r) { m.vx = -m.vx; m.x = Math.min(ARENA.w - m.r, Math.max(m.r, m.x)); }
      if (m.y < m.r || m.y > ARENA.h - m.r) { m.vy = -m.vy; m.y = Math.min(ARENA.h - m.r, Math.max(m.r, m.y)); }
    }
    for (const m of [...mines]) {
      if (t < m.armAt - 1e-9) continue;
      const foe = F[1 - m.side];
      if (foe.hp <= 0 || F[m.side].hp <= 0 || t <= foe.itemStasisUntil) continue;
      if (Math.hypot(foe.x - m.x, foe.y - m.y) > foe.radius + m.r) continue;
      removeMine(m, t, 'boom');
      m.land(t);
      // Blast Powder Barrel: a bouncing mine blasts the enemy away from it.
      const bm = F[m.side].bouncingMines;
      if (bm && m.vx !== undefined && foe.hp > 0 && t > foe.itemStasisUntil) {
        const dx = foe.x - m.x, dy = foe.y - m.y;
        const d = Math.hypot(dx, dy) || 1;
        const kb = bm.knock.speed * (foe.champ.body.radius / foe.radius);
        foe.vx = (dx / d) * kb;
        foe.vy = (dy / d) * kb;
        foe.knockSpeed = kb;
        foe.knockUntil = t + bm.knock.duration;
        foe.knockDur = bm.knock.duration;
        events.push({ t, kind: 'knock', side: m.side });
      }
      checkSaves(0, t);
      checkSaves(1, t);
    }
  };

  /** Varrie's blades: stuck in the ground past the enemy until Blade Recall pulls them back through it. */
  interface Blade { id: number; side: Side; x: number; y: number; flying: boolean; hit: boolean; since: number }
  let blades: Blade[] = [];
  let bladeIds = 0;
  /** Drop `n` blades a little past the enemy (seen from the caster), so the recall line crosses it. */
  /** Blade Step: a blade stuck exactly at (x, y). */
  const dropBladeAt = (side: Side, x: number, y: number) => {
    const f = F[side];
    const bd = f.champ.blades;
    if (!bd) return;
    blades.push({ id: bladeIds++, side, flying: false, hit: false, since: 0, x: Math.min(ARENA.w - 14, Math.max(14, x)), y: Math.min(ARENA.h - 14, Math.max(14, y)) });
    const grounded = blades.filter((b) => b.side === side && !b.flying);
    if (grounded.length > (f.bladeSheath?.max ?? bd.max)) blades = blades.filter((b) => b !== grounded[0]);
  };
  const dropBlades = (side: Side, n: number) => {
    const f = F[side], foe = F[1 - side];
    const bd = f.champ.blades;
    if (!bd || n <= 0) return;
    for (let i = 0; i < n; i++) {
      const base = Math.atan2(foe.y - f.y, foe.x - f.x);
      const a = base + (rng.next() - 0.5) * 1.2;
      const d = foe.radius + bd.past[0] + rng.next() * (bd.past[1] - bd.past[0]);
      const m = 14;
      blades.push({
        id: bladeIds++, side, flying: false, hit: false, since: 0,
        x: Math.min(ARENA.w - m, Math.max(m, foe.x + Math.cos(a) * d)),
        y: Math.min(ARENA.h - m, Math.max(m, foe.y + Math.sin(a) * d)),
      });
      const grounded = blades.filter((b) => b.side === side && !b.flying);
      if (grounded.length > (f.bladeSheath?.max ?? bd.max)) blades = blades.filter((b) => b !== grounded[0]);
    }
  };
  /** Blade Recall: flying blades home in on Varrie, hitting the enemy once each on the way; the slash follows the last one. */
  const stepBlades = (t: number) => {
    for (const side of [0, 1] as const) {
      const f = F[side], foe = F[1 - side];
      const ult = f.champ.ult;
      if (ult.kind !== 'recall') continue;
      for (const b of blades.filter((q) => q.side === side && q.flying)) {
        const dx = f.x - b.x, dy = f.y - b.y;
        const d = Math.hypot(dx, dy);
        const step = ult.speed * TICK;
        const len = Math.min(step, d);
        const ex = b.x + (dx / (d || 1)) * len, ey = b.y + (dy / (d || 1)) * len;
        if (!b.hit && foe.hp > 0 && f.hp > 0 && segmentHitsCircle(b.x, b.y, ex, ey, foe.x, foe.y, foe.radius + 16)) {
          b.hit = true;
          const crit = ultCrit(f);
          const dmg = Math.round((ult.perBlade.base + ult.perBlade.ad * f.ad) * (crit ? f.skillCritMult : 1));
          const { blocked } = takeDamage(foe, dmg, t, false, 'ult');
          events.push({ t, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: false, skill: ult.name });
          reflectThorns(side, t);
          checkSaves((1 - side) as Side, t);
          checkSaves(side, t);
        }
        b.x = ex;
        b.y = ey;
        // Back in Varrie's hand (or a safety cut-off so a recall never hangs).
        if (d - len <= f.radius || t - b.since > 1.5) blades = blades.filter((q) => q !== b);
      }
      if (f.recalling && !blades.some((q) => q.side === side && q.flying)) {
        f.recalling = false;
        recallSlash(side, t);
      }
    }
  };
  const recallSlash = (side: Side, t: number) => {
    const f = F[side], foe = F[1 - side];
    const ult = f.champ.ult;
    if (ult.kind !== 'recall' || f.hp <= 0 || foe.hp <= 0) return;
    // The slash follows the last blade home, so the enemy gets a little leeway to have drifted out of the trigger range.
    if (gap() > ult.range + RECALL_SLASH_LEEWAY || t <= foe.veilUntil) return;
    const crit = ultCrit(f);
    const dmg = Math.round((ult.slash.base + (f.bladeSheath?.slash ?? 0) + ult.slash.ad * f.ad) * (crit ? f.skillCritMult : 1));
    const { blocked } = takeDamage(foe, dmg, t, false, 'ult');
    events.push({ t, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: false, skill: 'Recall Slash' });
    reflectThorns(side, t);
    checkSaves((1 - side) as Side, t);
    checkSaves(side, t);
  };

  /**
   * One My Best Weapon hit from `side`: physical from AD and the weapon's AD,
   * plus a magic hit from a staff's AP. Rolls the weapon's crit chance and heals by its lifesteal.
   */
  const swingHit = (side: Side, t: number, name: string) => {
    const f = F[side], foeSide = (1 - side) as Side, foe = F[foeSide];
    const sw = f.champ.skills.find((k) => k.weaponSwing)?.weaponSwing;
    if (!sw || foe.hp <= 0) return;
    const w = f.weapon;
    const crit = !!w && w.crit > 0 && rng.next() < Math.min(1, w.crit);
    const phys = Math.round((sw.base + sw.ad * f.ad + sw.wpnAd * (w?.ad ?? 0)) * (crit ? f.critMult : 1));
    const { blocked, dealt } = takeDamage(foe, phys, t, false, 'skill');
    events.push({ t, kind: 'hit', side, uid: -1, amount: phys, blocked, crit, magic: false, skill: name });
    if (w && w.lifesteal > 0 && dealt > 0) {
      const healed = heal(f, dealt * w.lifesteal, 'lifesteal');
      if (healed > 0) events.push({ t, kind: 'heal', side, uid: -1, amount: round1(healed) });
    }
    // Magic part: a share of her total AP on every swing, plus a share of a swung staff's own AP.
    if ((sw.ap ?? 0) * f.ap > 0 || (w && w.ap > 0)) {
      // A crit swing crits its magic part too.
      const mag = Math.round(((sw.ap ?? 0) * f.ap + sw.wpnAp * (w?.ap ?? 0)) * magicMult(f, foe) * (crit ? f.critMult : 1));
      if (mag > 0) {
        const r = takeDamage(foe, mag, t, true, 'skill');
        events.push({ t, kind: 'hit', side, uid: -1, amount: mag, blocked: r.blocked, crit, magic: true, skill: name });
      }
    }
    reflectThorns(side, t);
  };

  /** Starcaller's Galaxy: stars spinning around a fixed point; each hits the enemy once on touch. */
  interface Galaxy {
    id: number; side: Side; x: number; y: number; ring: number; starR: number; spin: number; start: number; until: number;
    alive: boolean[]; dmg: { base: number; ap: number }; name: string;
  }
  let galaxies: Galaxy[] = [];
  let galaxyIds = 0;
  /** The balls sit on a spinning 5-point star (Roger): even ones on the points (`ring`), odd ones in the inner corners. */
  const starPos = (o: Galaxy, i: number, t: number): [number, number] => {
    const a = (i / o.alive.length) * 2 * Math.PI + o.spin * (t - o.start);
    const rr = i % 2 ? o.ring * GALAXY_INNER : o.ring;
    return [o.x + Math.cos(a) * rr, o.y + Math.sin(a) * rr];
  };
  const stepOrreries = (t: number) => {
    for (const o of [...galaxies]) {
      if (t >= o.until - 1e-9 || !o.alive.some((a) => a)) {
        galaxies = galaxies.filter((q) => q !== o);
        continue;
      }
      const f = F[o.side], foe = F[1 - o.side];
      if (foe.hp <= 0 || f.hp <= 0) continue;
      o.alive.forEach((alive, i) => {
        if (!alive) return;
        const [x, y] = starPos(o, i, t);
        if (Math.hypot(foe.x - x, foe.y - y) > foe.radius + o.starR) return;
        o.alive[i] = false;
        const crit = ultCrit(f);
        const dmg = Math.round((o.dmg.base + o.dmg.ap * f.ap) * magicMult(f, foe) * (crit ? f.skillCritMult : 1));
        const { blocked } = takeDamage(foe, dmg, t, true, 'ult');
        events.push({ t, kind: 'hit', side: o.side, uid: -1, amount: dmg, blocked, crit, magic: true, skill: o.name });
        reflectThorns(o.side, t);
        checkSaves((1 - o.side) as Side, t);
      });
    }
  };

  /** Hektor's zones: Doom Laser beams (warning, then firing), fire walls and pools, Slow Fields. */
  interface Beam { side: Side; x0: number; y0: number; x1: number; y1: number; fireAt: number; shots: number; firedAt: number; land: (t: number) => void; wall: boolean; dps: number; wallFor: number; width: number }
  interface Burner { side: Side; kind: 'wall' | 'pool'; x0: number; y0: number; x1: number; y1: number; r: number; until: number; dps: number; name: string }
  interface Field { side: Side; x: number; y: number; r: number; until: number; slow: number; pull: number; caught: boolean; inside: boolean; pullUntil: number; land: (t: number) => void }
  let beams: Beam[] = [];
  let burners: Burner[] = [];
  let fields: Field[] = [];
  /** How long a fired beam stays drawn. */
  const BEAM_FLASH = 0.2;
  /** Is `side`'s enemy standing in one of `side`'s Slow Fields? */
  const inField = (side: Side) => {
    const foe = F[1 - side];
    return fields.some((z) => z.side === side && Math.hypot(foe.x - z.x, foe.y - z.y) <= z.r);
  };
  const touchesBurner = (z: Burner, foe: FighterRt) =>
    z.kind === 'pool' ? Math.hypot(foe.x - z.x0, foe.y - z.y0) <= z.r + foe.radius : segmentHitsCircle(z.x0, z.y0, z.x1, z.y1, foe.x, foe.y, foe.radius + z.r);
  /** Doom Mark: `side`'s enemy is standing in one of `side`'s zones. */
  const inDoomZone = (side: Side) => {
    const foe = F[1 - side];
    return inField(side) || burners.some((z) => z.side === side && touchesBurner(z, foe));
  };
  /** Burn from fire walls and pools, reported twice a second (the strongest one burning counts, they don't stack). */
  const burnAcc: [{ amount: number; blocked: number; name: string }, { amount: number; blocked: number; name: string }] = [
    { amount: 0, blocked: 0, name: '' }, { amount: 0, blocked: 0, name: '' },
  ];
  const stepZones = (t: number) => {
    // Beams: the warning line, then the shot(s).
    for (const b of [...beams]) {
      const f = F[b.side], foe = F[1 - b.side];
      if (f.hp <= 0) { beams = beams.filter((q) => q !== b); continue; }
      if (b.shots > 0 && t >= b.fireAt - 1e-9) {
        b.shots--;
        b.firedAt = t;
        events.push({ t, kind: 'beam', side: b.side, x0: Math.round(b.x0), y0: Math.round(b.y0), x1: Math.round(b.x1), y1: Math.round(b.y1), wall: b.wall });
        // Laser+ (Roger): no second shot any more, the line just catches fire; the wall lasts until the next Doom Laser's wall replaces it.
        if (b.wall) burners = burners.filter((z) => !(z.side === b.side && z.kind === 'wall'));
        if (b.wall) burners.push({ side: b.side, kind: 'wall', x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, r: b.width / 2, until: t + b.wallFor, dps: b.dps, name: 'Fire Wall' });
        if (foe.hp > 0 && segmentHitsCircle(b.x0, b.y0, b.x1, b.y1, foe.x, foe.y, foe.radius + b.width / 2)) {
          b.land(t);
          checkSaves((1 - b.side) as Side, t);
          checkSaves(b.side, t);
        }
      }
      if (b.shots <= 0 && t >= b.firedAt + BEAM_FLASH - 1e-9) beams = beams.filter((q) => q !== b);
    }
    burners = burners.filter((z) => t < z.until - 1e-9);
    fields = fields.filter((z) => t < z.until - 1e-9);
    for (const side of [0, 1] as const) {
      const f = F[side], foe = F[1 - side];
      if (f.hp <= 0 || foe.hp <= 0) continue;
      for (const z of fields.filter((q) => q.side === side)) {
        const d = Math.hypot(foe.x - z.x, foe.y - z.y);
        if (d > z.r) { z.inside = false; continue; }
        // Field+ (Roger): only the enemy's first step into each field gets the tug.
        if (!z.inside) { if (!z.caught) z.pullUntil = t + FIELD_PULL_TIME; z.inside = true; }
        // Inside: slowed (the slow lingers a moment after it steps out).
        foe.moveSlowPct = Math.max(t <= foe.moveSlowUntil ? foe.moveSlowPct : 0, z.slow);
        foe.moveSlowUntil = Math.max(foe.moveSlowUntil, t + 0.2);
        if (!z.caught) {
          z.caught = true;
          z.land(t);
        }
        // Field+: pulled toward the centre.
        if (z.pull > 0 && t <= z.pullUntil && d > 1 && t > foe.itemStasisUntil) {
          const step = Math.min(d, z.pull * TICK);
          foe.x += ((z.x - foe.x) / d) * step;
          foe.y += ((z.y - foe.y) / d) * step;
        }
      }
      const burning = burners.filter((z) => z.side === side && touchesBurner(z, foe)).sort((a, b) => b.dps - a.dps)[0];
      const acc = burnAcc[side];
      // A burn tick pops a ready spell shield (Wardveil Scepter) like a skill hit does (Roger): that tick is blocked, the next ones burn.
      if (burning && t > foe.itemStasisUntil && Number.isFinite(foe.spellShieldCd) && t >= foe.spellShieldReadyAt) {
        foe.spellShieldReadyAt = t + foe.spellShieldCd;
        events.push({ t, kind: 'block', side: (1 - side) as Side, by: burning.name });
      } else if (burning && t > foe.itemStasisUntil) {
        const raw = burning.dps * TICK * magicMult(f, foe);
        const { blocked } = takeDamage(foe, raw, t, true, burning.kind === 'pool' ? 'ult' : 'skill', true);
        acc.amount += raw;
        acc.blocked += blocked;
        acc.name = burning.name;
        checkSaves((1 - side) as Side, t);
      }
      if (acc.amount > 0 && (Math.round(t / TICK) % 10 === 0 || !burning)) {
        events.push({ t, kind: 'hit', side, uid: -1, amount: round1(acc.amount), blocked: round1(acc.blocked), crit: false, magic: true, skill: acc.name });
        burnAcc[side] = { amount: 0, blocked: 0, name: '' };
      }
    }
  };
  /** One orbital beam (Orbital Laser) strikes a circle at x, y. */
  const strikeAt = (side: Side, t: number, x: number, y: number, r: number, mult: number, name: string) => {
    const f = F[side], foe = F[1 - side];
    const ult = f.champ.ult;
    if (ult.kind !== 'orbital' || f.hp <= 0) return;
    const hit = foe.hp > 0 && t > foe.itemStasisUntil && Math.hypot(foe.x - x, foe.y - y) <= r + foe.radius;
    events.push({ t, kind: 'orbital', side, x: Math.round(x), y: Math.round(y), r, hit });
    if (hit) {
      const crit = ultCrit(f);
      const dmg = Math.round((ult.damage.base + ult.damage.ap * f.ap) * mult * magicMult(f, foe) * (crit ? f.skillCritMult : 1));
      const { blocked } = takeDamage(foe, dmg, t, true, 'ult', true);
      events.push({ t, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: true, skill: name });
      reflectThorns(side, t);
      checkSaves((1 - side) as Side, t);
      checkSaves(side, t);
    }
  };
  /** Orbital Laser strikes x, y. */
  const orbitalStrike = (side: Side, t: number, x: number, y: number) => {
    const f = F[side];
    const ult = f.champ.ult;
    if (ult.kind !== 'orbital') return;
    const r = f.orbital?.r ?? ult.radius;
    f.orbital = null;
    strikeAt(side, t, x, y, r, 1, ult.name);
    // Doomsday Array (Roger): the strike burns the ground underneath.
    const lb = f.orbitalBurn;
    if (lb) burners.push({ side, kind: 'pool', x0: x, y0: y, x1: x, y1: y, r: lb.radius, until: t + lb.duration, dps: lb.base + lb.ap * f.ap, name: 'Burning Ground' });
  };

  /** Push a ball out of every boulder it overlaps and reflect its velocity, like a wall bounce. */
  const bounceOffRocks = (f: FighterRt, t: number) => {
    const side = F.indexOf(f) as Side;
    for (const k of [...rocks]) {
      const dx = f.x - k.x, dy = f.y - k.y;
      const d = Math.hypot(dx, dy);
      const overlap = f.radius + k.r - d;
      if (overlap <= 0) continue;
      // Exactly on the centre (rare): push straight up.
      const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1;
      f.x += nx * overlap;
      f.y += ny * overlap;
      const dot = f.vx * nx + f.vy * ny;
      if (dot < 0) { f.vx -= 2 * dot * nx; f.vy -= 2 * dot * ny; }
      // Like a wall: a shove ends when it slams into the boulder, and the ball rebounds at its normal speed.
      if (t <= f.knockUntil) {
        f.knockUntil = t;
        const v = Math.hypot(f.vx, f.vy) || 1;
        f.vx = (f.vx / v) * f.speed;
        f.vy = (f.vy / v) * f.speed;
      }
      f.x = Math.min(ARENA.w - f.radius, Math.max(f.radius, f.x));
      f.y = Math.min(ARENA.h - f.radius, Math.max(f.radius, f.y));
      // An enemy bouncing off the boulder takes a knock and the boulder is used up.
      if (k.side !== side && f.hp > 0) {
        const rockSkill = F[k.side].champ.skills.find((sk) => sk.rock);
        const bd = k.bounce ?? rockSkill?.rock?.bounceDamage;
        if (bd) {
          // Same damage type as the skill that dropped the boulder (Stonewall is magic).
          const magic = !!rockSkill?.damage?.magic;
          // The AP ratio always comes from Stonewall, also when Worldspine Core raises the base and max HP parts.
          let raw = bd.base + bd.maxHp * F[k.side].maxHp + (rockSkill?.rock?.bounceDamage?.ap ?? 0) * F[k.side].ap;
          if (magic) raw *= magicMult(F[k.side], f);
          const dmg = Math.round(raw);
          const { blocked } = takeDamage(f, dmg, t, magic, 'skill');
          events.push({ t, kind: 'hit', side: k.side, uid: -1, amount: dmg, blocked, crit: false, magic, skill: 'Rock Bounce' });
          checkSaves(side, t);
        }
        removeRock(k, t, true);
      }
    }
  };

  /** Move both balls one tick: steer toward the enemy by `chase` (0 = free bounce), bounce off walls and each other. */
  const physics = (t: number) => {
    for (const side of [0, 1] as const) {
      const f = F[side];
      const foe = F[1 - side];
      // Blade Step: a straight charge that passes through the enemy's body.
      if (f.charge) {
        const c = f.charge;
        const x0 = f.x, y0 = f.y;
        f.x += c.vx * TICK;
        f.y += c.vy * TICK;
        const r = f.radius;
        const wall = f.x < r || f.x > ARENA.w - r || f.y < r || f.y > ARENA.h - r;
        f.x = Math.min(ARENA.w - r, Math.max(r, f.x));
        f.y = Math.min(ARENA.h - r, Math.max(r, f.y));
        if (!c.hit && f.hp > 0 && segmentHitsCircle(x0, y0, f.x, f.y, foe.x, foe.y, foe.radius + r)) {
          c.hit = true;
          c.land(t);
          checkSaves((1 - side) as Side, t);
          checkSaves(side, t);
        }
        while (Math.hypot(f.x - c.lastX, f.y - c.lastY) >= c.every) {
          const k = c.every / Math.hypot(f.x - c.lastX, f.y - c.lastY);
          c.lastX += (f.x - c.lastX) * k;
          c.lastY += (f.y - c.lastY) * k;
          dropBladeAt(side, c.lastX, c.lastY);
        }
        if (wall || t >= c.until - 1e-9) {
          // Back to bouncing at normal speed, same heading.
          const v = Math.hypot(c.vx, c.vy) || 1;
          f.vx = (c.vx / v) * f.speed;
          f.vy = (c.vy / v) * f.speed;
          f.charge = null;
        }
        continue;
      }
      const knocked = t <= f.knockUntil;
      // Stunned or snared (Trapper's Snarebow's trap): can't move.
      const frozen = !knocked && (t <= f.stunUntil || t <= f.rootUntil);
      // Knockback starts fast and eases off, so the shove reads as a push rather than a launch.
      // Tar Pot: moves slower for a while.
      const tarred = t <= f.moveSlowUntil ? 1 - f.moveSlowPct : 1;
      const sp = knocked ? f.knockSpeed * Math.max(0.2, (f.knockUntil - t) / f.knockDur) : f.speed * (frozen ? 0 : tarred);
      if (sp > 0) {
        const dx = foe.x - f.x, dy = foe.y - f.y;
        const d = Math.hypot(dx, dy) || 1;
        // Taunted: charge straight at the taunter.
        const taunted = !knocked && t < f.tauntUntil;
        const c = knocked ? 0 : taunted ? 1e6 : f.champ.body.chase * TICK * 4;
        let vx = f.vx + (dx / d) * sp * c, vy = f.vy + (dy / d) * sp * c;
        const v = Math.hypot(vx, vy) || 1;
        f.vx = (vx / v) * sp;
        f.vy = (vy / v) * sp;
        f.x += f.vx * TICK;
        f.y += f.vy * TICK;
      }
      const r = f.radius;
      let hitWall = false;
      if (f.x < r) { f.x = r; f.vx = Math.abs(f.vx); hitWall = true; }
      if (f.x > ARENA.w - r) { f.x = ARENA.w - r; f.vx = -Math.abs(f.vx); hitWall = true; }
      if (f.y < r) { f.y = r; f.vy = Math.abs(f.vy); hitWall = true; }
      if (f.y > ARENA.h - r) { f.y = ARENA.h - r; f.vy = -Math.abs(f.vy); hitWall = true; }
      // Small random kick off walls so free bouncers never lock into a loop that misses the enemy.
      // A knocked-back ball that hits a wall stops being shoved and rebounds at its normal speed.
      if (hitWall && t <= f.knockUntil) {
        f.knockUntil = t;
        const v = Math.hypot(f.vx, f.vy) || 1;
        f.vx = (f.vx / v) * f.speed;
        f.vy = (f.vy / v) * f.speed;
      }
      if (hitWall && sp > 0) {
        const a = (rng.next() - 0.5) * WALL_JITTER;
        const c = Math.cos(a), s = Math.sin(a);
        [f.vx, f.vy] = [f.vx * c - f.vy * s, f.vx * s + f.vy * c];
      }
    }
    for (const f of F) bounceOffRocks(f, t);
    const [A, B] = F;
    const dx = B.x - A.x, dy = B.y - A.y;
    const d = Math.hypot(dx, dy) || 1;
    const overlap = A.radius + B.radius - d;
    // A Blade Step charge passes straight through the other ball.
    if (overlap > 0 && !A.charge && !B.charge) {
      const nx = dx / d, ny = dy / d;
      A.x -= (nx * overlap) / 2; A.y -= (ny * overlap) / 2;
      B.x += (nx * overlap) / 2; B.y += (ny * overlap) / 2;
      // Bounce apart: reflect each velocity off the contact normal.
      const da = A.vx * nx + A.vy * ny, db = B.vx * nx + B.vy * ny;
      if (da > 0) { A.vx -= 2 * da * nx; A.vy -= 2 * da * ny; }
      if (db < 0) { B.vx -= 2 * db * nx; B.vy -= 2 * db * ny; }
      // Boulders are solid: a ball shoved into one by the other ball is pushed back out.
      if (rocks.length) for (const f of F) bounceOffRocks(f, t);
    }
  };
  /** Homing projectiles: they always reach their target, and their effects apply on impact. */
  interface Projectile { side: Side; x: number; y: number; speed: number; kind: 0 | 1 | 2 | 3; land: (t: number) => void }
  let projs: Projectile[] = [];
  const launch = (side: Side, speed: number, kind: 0 | 1 | 2 | 3, land: (t: number) => void) => {
    const f = F[side];
    projs.push({ side, x: f.x, y: f.y, speed, kind, land });
  };
  const stepProjectiles = (t: number) => {
    const keep: Projectile[] = [];
    for (const q of projs) {
      const target = F[1 - q.side];
      const dx = target.x - q.x, dy = target.y - q.y;
      const d = Math.hypot(dx, dy);
      const step = q.speed * TICK;
      // The path this tick: up to the target's edge if it lands, else one step.
      const len = Math.min(step, Math.max(0, d - target.radius));
      const ex = q.x + (dx / (d || 1)) * len, ey = q.y + (dy / (d || 1)) * len;
      const wall = rocks.find((k) => k.side !== q.side && segmentHitsCircle(q.x, q.y, ex, ey, k.x, k.y, k.r));
      if (wall) {
        // Any enemy projectile (basic attack, skill shot or ultimate bolt) is stopped, and chips the boulder.
        if (!wall.sturdy) wall.hits--;
        events.push({ t, kind: 'rockBlock', side: wall.side, id: wall.id, x: Math.round(q.x), y: Math.round(q.y), left: wall.hits });
        if (wall.hits <= 0) removeRock(wall, t, true);
        continue;
      }
      if (d - target.radius <= step) {
        q.land(t);
        checkSaves(0, t);
        checkSaves(1, t);
      } else {
        q.x += (dx / d) * step;
        q.y += (dy / d) * step;
        keep.push(q);
      }
    }
    projs = keep;
  };
  const removeRock = (k: Rock, t: number, broke: boolean) => {
    rocks = rocks.filter((r) => r !== k);
    events.push({ t, kind: 'rockGone', side: k.side, id: k.id, x: Math.round(k.x), y: Math.round(k.y), broke });
  };
  /** Stonewall: drop a boulder just in front of the caster, toward the enemy. */
  const dropRock = (side: Side, sk: SkillDef, t: number, scatter = false) => {
    const rk = sk.rock!;
    const f = F[side], foe = F[1 - side];
    const r = rk.radius * (1 + rk.growthSize * f.growth);
    let dx = foe.x - f.x, dy = foe.y - f.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const off = f.radius + r + 6;
    // Always leave a lane wide enough for either ball between the boulder and every wall, so nobody gets wedged
    // in behind it (a ball under the boulder is pushed out into open space).
    const ball = Math.max(F[0].radius, F[1].radius);
    const lane = 2 * ball * 1.3 + 8;
    let x = Math.min(ARENA.w - r - lane, Math.max(r + lane, f.x + dx * off));
    let y = Math.min(ARENA.h - r - lane, Math.max(r + lane, f.y + dy * off));
    // Worldspine Core (Roger): the ultimate's boulders land at random open spots, clear of both champions and of
    // other boulders by a ball's width, so nobody gets boxed in. No open spot found: no boulder.
    if (scatter) {
      let found = false;
      for (let tries = 0; tries < 80 && !found; tries++) {
        // Anywhere in the arena; a boulder too close to a wall for a ball to slip past is pushed flush against it.
        const snap = (v: number, max: number) => (v - r < 2 * ball + 4 ? r : max - v - r < 2 * ball + 4 ? max - r : v);
        const cx = snap(r + rng.next() * (ARENA.w - 2 * r), ARENA.w), cy = snap(r + rng.next() * (ARENA.h - 2 * r), ARENA.h);
        const clearOfBalls = F.every((b) => Math.hypot(b.x - cx, b.y - cy) >= b.radius + r + ball * 1.2);
        const clearOfRocks = rocks.every((k) => Math.hypot(k.x - cx, k.y - cy) >= k.r + r + 2 * ball + 4);
        if (clearOfBalls && clearOfRocks) { x = cx; y = cy; found = true; }
      }
      if (!found) return false;
    }
    // Worldspine Core raises the limit by the boulders its ultimate drops.
    const mine = rocks.filter((k) => k.side === side);
    for (let n = mine.length; n >= rk.max + f.ultRocks; n--) removeRock(mine[mine.length - n], t, true);
    // Worldspine Core: every boulder is sturdy (projectiles never break it) and hits harder on a bounce.
    const k: Rock = { id: rockIds++, side, x, y, r, until: t + rk.duration, hits: rk.hits, ...(f.rockBuff ? { sturdy: true, bounce: f.rockBuff } : {}) };
    rocks.push(k);
    events.push({ t, kind: 'rock', side, id: k.id, x: Math.round(x), y: Math.round(y), r: round1(r) });
    // Did it land on (or right next to) the enemy?
    return Math.hypot(foe.x - x, foe.y - y) - foe.radius - r <= rk.impact;
  };

  const snapshots: Snapshot[] = [];
  const totals: [FightTotals, FightTotals] = [emptyTotals(), emptyTotals()];
  let fatigueDmg = 0;
  let nextFatigue = FATIGUE_START;

  const snap = (t: number) =>
    snapshots.push({
      t: round1(t),
      hp: [Math.max(0, Math.ceil(F[0].hp)), Math.max(0, Math.ceil(F[1].hp))],
      maxHp: [F[0].maxHp, F[1].maxHp],
      armor: [Math.round(F[0].armor), Math.round(F[1].armor)],
      mr: [Math.round(F[0].mr), Math.round(F[1].mr)],
      shield: [Math.round(F[0].shield), Math.round(F[1].shield)],
      mana: [Math.floor(F[0].mana), Math.floor(F[1].mana)],
      pos: [[Math.round(F[0].x), Math.round(F[0].y)], [Math.round(F[1].x), Math.round(F[1].y)]],
      cd: [[round1(F[0].skillCd[0]), round1(F[0].skillCd[1])], [round1(F[1].skillCd[0]), round1(F[1].skillCd[1])]],
      ult: [Math.min(1, round1(F[0].ultCharge / F[0].champ.ult.charge)), Math.min(1, round1(F[1].ultCharge / F[1].champ.ult.charge))],
      size: [round1(F[0].radius), round1(F[1].radius)],
      proj: projs.map((q) => [Math.round(q.x), Math.round(q.y), q.side, q.kind]),
      ...(F[0].champ.auto?.orbit || F[1].champ.auto?.orbit
        ? { wpn: F.map((f) => (f.champ.auto?.orbit ? round1(f.wpnAngle) : null)) as [number | null, number | null] }
        : {}),
      ...(galaxies.length
        ? { stars: galaxies.flatMap((o) => o.alive.flatMap((a, i) => (a ? [[...starPos(o, i, t).map(Math.round), o.side] as [number, number, Side]] : []))) }
        : {}),
      ...(mines.length ? { mines: mines.map((m) => [Math.round(m.x), Math.round(m.y), m.r, m.side, t >= m.armAt - 1e-9 ? 1 : 0, m.look === 'tar' ? 1 : m.vx !== undefined ? 2 : 0] as [number, number, number, Side, 0 | 1, 0 | 1 | 2]) } : {}),
      ...(blades.length ? { blades: blades.map((b) => [Math.round(b.x), Math.round(b.y), b.side, b.flying ? 1 : 0, b.id] as [number, number, Side, 0 | 1, number]) } : {}),
      ...(traps.length ? { traps: traps.map((k) => [Math.round(k.x), Math.round(k.y), round1(k.r), k.side] as [number, number, number, Side]) } : {}),
      ...(rocks.length ? { rocks: rocks.map((k) => [Math.round(k.x), Math.round(k.y), round1(k.r), k.side, k.hits] as [number, number, number, Side, number]) } : {}),
      ...(beams.length || burners.length || fields.length || F[0].orbital || F[1].orbital
        ? {
            doom: {
              ...(beams.length ? { beams: beams.map((b) => [Math.round(b.x0), Math.round(b.y0), Math.round(b.x1), Math.round(b.y1), b.side, t - b.firedAt < BEAM_FLASH - 1e-9 ? 1 : 0] as [number, number, number, number, Side, 0 | 1]) } : {}),
              ...(burners.some((z) => z.kind === 'wall') ? { walls: burners.filter((z) => z.kind === 'wall').map((z) => [Math.round(z.x0), Math.round(z.y0), Math.round(z.x1), Math.round(z.y1), z.side] as [number, number, number, number, Side]) } : {}),
              ...(burners.some((z) => z.kind === 'pool') ? { pools: burners.filter((z) => z.kind === 'pool').map((z) => [Math.round(z.x0), Math.round(z.y0), z.r, z.side] as [number, number, number, Side]) } : {}),
              ...(fields.length ? { fields: fields.map((z) => [Math.round(z.x), Math.round(z.y), z.r, z.side] as [number, number, number, Side]) } : {}),
              ...(F[0].orbital || F[1].orbital
                ? { reticles: F.flatMap((f, i) => (f.orbital ? [[Math.round(f.orbital.x), Math.round(f.orbital.y), f.orbital.r, i as Side, round1(Math.min(1, (t - f.orbital.start) / Math.max(0.01, f.orbital.lockAt - f.orbital.start)))] as [number, number, number, Side, number]] : [])) }
                : {}),
            },
          }
        : {}),
    });

  /**
   * League-style mitigation: armor cuts physical damage and magic resist cuts magic damage
   * by 100 / (100 + stat). What's left hits shield first, then HP.
   */
  const takeDamage = (f: FighterRt, amount: number, t: number, magic = false, src: 'auto' | 'skill' | 'ult' | 'thorns' = 'auto', pierceVeil = false) => {
    const me = totals[F.indexOf(f)];
    const them = totals[1 - F.indexOf(f)];
    if (t <= (pierceVeil ? f.itemStasisUntil : f.stasisUntil)) {
      me.invulnerable += amount;
      return { dealt: 0, hpLost: 0, blocked: amount };
    }
    const attacker = F[1 - F.indexOf(f)];
    // Kesh: bonus damage against ranged champions.
    if (src !== 'thorns' && attacker.champ.bonusVsRanged && f.champ.auto?.projectile) amount *= 1 + attacker.champ.bonusVsRanged;
    // Fallen King's Edge: physical damage grows against enemies with more max HP than you (answers Pebble's HP stacking).
    if (src !== 'thorns' && !magic && attacker.giantSlayer > 0 && f.maxHp > attacker.maxHp)
      amount *= 1 + Math.min(GIANT_SLAYER_CAP, (attacker.giantSlayer * (f.maxHp - attacker.maxHp)) / 100);
    // Berserker's Heart: Berserk raises all damage the attacker deals.
    if (t <= attacker.berserkUntil) amount *= 1 + attacker.berserkAmp;
    // Doom Mark (Hektor): skills and the ultimate hit harder on an enemy standing in his zones.
    if (attacker.champ.doomMark && (src === 'skill' || src === 'ult') && inDoomZone(F.indexOf(attacker) as Side)) amount *= 1 + attacker.champ.doomMark;
    const pen = magic ? attacker.magicPen : src === 'thorns' ? 0 : attacker.armorPen;
    const stat = Math.max(0, (magic ? f.mr : f.armor) * (1 - pen));
    // Blade Step (Varrie): less damage taken during the charge and a little after.
    const landed = ((amount * 100) / (100 + stat)) * (f.chargeReduce ? 1 - f.chargeReduce.amount : 1);
    const fromShield = Math.min(f.shield, landed);
    f.shield -= fromShield;
    const hpLost = landed - fromShield;
    f.hp -= hpLost;
    me.mitigated += amount - landed;
    me.absorbed += fromShield;
    me.taken.enemy += landed;
    them.dealt[src] += landed;
    them.dealt[magic ? 'magic' : 'physical'] += landed;
    return { dealt: landed, hpLost, blocked: amount - landed };
  };

  const heal = (f: FighterRt, amount: number, src: 'regen' | 'lifesteal' | 'items' = 'items') => {
    const before = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + amount);
    totals[F.indexOf(f)].healed[src] += f.hp - before;
    return f.hp - before;
  };
  const addShield = (f: FighterRt, amount: number) => {
    f.shield += amount;
    totals[F.indexOf(f)].shieldGained += amount;
  };

  /** Thorns: the defender hurts `side` back for each basic attack, skill hit and ultimate hit it lands (Roger, Dec 1). Not burns, boulder bounces or Split Shot. */
  const reflectThorns = (side: Side, t: number) => {
    const f = F[side];
    const foeSide = (1 - side) as Side;
    const foe = F[foeSide];
    // Thorns loses ties to damage (Roger, Dec 1): a hit that kills the defender (with no revive left) reflects nothing.
    if (foe.hp <= 0 && !(foe.revive && !foe.revive.used)) return;
    const thorns = foe.thorns + (t <= foe.ultThornsUntil ? foe.ultThorns : 0);
    if (thorns > 0 && t > foe.stasisUntil && f.hp > 0) {
      takeDamage(f, thorns, t, false, 'thorns');
      events.push({ t, kind: 'thorns', side: foeSide, amount: thorns });
    }
  };

  /** Once-per-battle saves: stasis at low HP, revive at 0 HP. */
  const checkSaves = (side: Side, t: number) => {
    const f = F[side];
    if (f.stasis && !f.stasis.used && f.hp > 0 && f.hp <= f.maxHp * f.stasis.def.stasis!.threshold) {
      f.stasis.used = true;
      const d = f.stasis.def.stasis!.duration;
      f.stasisUntil = t + d;
      f.itemStasisUntil = t + d;
      events.push({ t, kind: 'stasis', side, uid: f.stasis.p.uid, duration: d });
    }
    if (f.revive && !f.revive.used && f.hp <= 0) {
      f.revive.used = true;
      const before = Math.max(0, f.hp);
      f.hp = Math.round(f.maxHp * f.revive.def.revive!.hpPct);
      totals[side].healed.revive += f.hp - before;
      events.push({ t, kind: 'revive', side, uid: f.revive.p.uid, amount: f.hp });
    }
  };

  const magicMult = (f: FighterRt, foe: FighterRt) => {
    let amp = 1 + f.magicAmp;
    if (f.execute && foe.hp <= foe.maxHp * f.execute.threshold) amp += f.execute.bonus;
    return amp;
  };

  const basicAttack = (side: Side, t: number) => {
    const f = F[side];
    const auto = f.champ.auto;
    f.autosFired++;
    // Bullseye (Wren): every Nth basic attack is a sure crit.
    const crit = (f.champ.critEvery ? f.autosFired % f.champ.critEvery === 0 : false) || (f.autoCrit && rng.next() < f.crit);
    const dmg = Math.round(((auto?.adRatio ?? 1) * f.ad + (auto?.apRatio ?? 0) * f.ap) * (crit ? f.critMult : 1));
    // Kind 3 on a non-Wren bolt: Hektor's charged Field Shot (drawn in its own colour, Roger).
    if (auto?.projectile) launch(side, auto.projectile.speed, f.fieldShot ? 3 : 0, (t2) => landAuto(side, t2, dmg, crit, !!auto.magic));
    else landAuto(side, t, dmg, crit, !!auto?.magic);
    // Tempest Bow: a second arrow for a share of the damage (no further on-hit effects).
    if (f.splitShot > 0) {
      const extra = Math.round(dmg * f.splitShot);
      launch(side, auto?.projectile?.speed ?? 800, 0, (t2) => {
        const { blocked } = takeDamage(F[1 - side], extra, t2, !!auto?.magic);
        events.push({ t: t2, kind: 'hit', side, uid: -1, amount: extra, blocked, crit, magic: !!auto?.magic, skill: 'Split Shot' });
      });
    }
  };

  /** A basic attack lands: on-hit effects, lifesteal, Thorns and ult charge. */
  const landAuto = (side: Side, t: number, dmg: number, crit: boolean, magic: boolean) => {
    const f = F[side];
    const foeSide = (1 - side) as Side;
    const foe = F[foeSide];
    // On-hit bonus physical damage from items (Leviathan Slayer, Fallen King's Edge).
    f.autosLanded++;
    // Fallen King's Edge: current-HP damage at most once every HP_ON_HIT_CD s, so fast attackers don't stack it.
    let bonus = 0;
    if (f.currentHpOnHit > 0 && t - f.hpOnHitAt >= HP_ON_HIT_CD - 1e-9) {
      bonus = Math.max(0, foe.hp) * f.currentHpOnHit;
      f.hpOnHitAt = t;
    }
    // War Hammer / Colossus Maul: Crushing Blow, bonus damage from your own max HP (grows with Pebble's Growth) plus a stun, once per cooldown.
    // The stun is melee only (Roger): ranged champions (projectile autos) keep the bonus damage but never stun.
    const melee = !f.champ.auto?.projectile;
    let crushStun = 0;
    if (f.crushingBlow && t - f.crushingAt >= f.crushingBlow.cooldown - 1e-9) {
      bonus += f.maxHp * f.crushingBlow.maxHpPct;
      if (melee) crushStun = f.crushingBlow.stun;
      f.crushingAt = t;
    }
    if (f.nthHit && f.autosLanded % f.nthHit.every === 0) bonus += f.nthHit.base + f.nthHit.ad * f.ad;
    dmg = Math.round(dmg + bonus);
    const { blocked, dealt } = takeDamage(foe, dmg, t, magic);
    events.push({ t, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic });
    // Slow Field: the next basic attack after the enemy is caught adds a skill hit (Roger: skill damage, AP ratio, Doom Mark applies).
    if (f.fieldShot && foe.hp > 0) {
      const fs = f.fieldShot;
      f.fieldShot = null;
      const extra = Math.round((fs.base + fs.ap * f.ap) * magicMult(f, foe));
      const r = takeDamage(foe, extra, t, true, 'skill');
      events.push({ t, kind: 'hit', side, uid: -1, amount: extra, blocked: r.blocked, crit: false, magic: true, skill: 'Field Shot' });
    }
    // Berserker's Heart: hits while Berserk don't charge the ultimate, else max attack speed refills it and Berserk never ends (Roger).
    if (t > f.berserkUntil && ultCharging(f, t)) f.ultCharge += f.champ.ult.chargePerAuto + (crit ? f.champ.critCharge ?? 0 : 0);
    if (f.rampAs && f.rampStacks < f.rampAs.max) f.rampStacks++;
    if (f.lifesteal > 0 && dealt > 0) {
      const want = dealt * f.lifesteal;
      const healed = heal(f, want, 'lifesteal');
      if (healed > 0) events.push({ t, kind: 'heal', side, uid: -1, amount: round1(healed) });
      const extra = Math.min(want - healed, f.overhealCap - f.overhealGiven);
      if (extra > 0.5) {
        f.overhealGiven += extra;
        addShield(f, Math.round(extra));
        events.push({ t, kind: 'shield', side, uid: -1, amount: Math.round(extra) });
      }
    }
    reflectThorns(side, t);
    // Varrie: every few basic attacks drop a blade past the enemy.
    if (f.champ.blades && f.autosLanded % f.champ.blades.perAutos === 0) dropBlades(side, 1);
    const stun = Math.max(melee ? f.attackStun : 0, crushStun);
    if (stun > 0) {
      stunFoe(foe, stun, t);
      events.push({ t, kind: 'stun', side, uid: -1, duration: stun });
    }
  };

  /** `drop` (Big Boom's reseed): place this trap skill's trap at x, y, already armed, without a cast. */
  const castSkill = (side: Side, slot: 0 | 1, sk: SkillDef, t: number, drop?: { x: number; y: number }) => {
    const f = F[side];
    const foeSide = (1 - side) as Side;
    const foe = F[foeSide];
    if (!drop) events.push({ t, kind: 'cast', side, skill: sk.name, slot });
    // Damage is worked out when cast; it applies when the skill lands.
    let dmg = 0;
    if (sk.damage) {
      const d = sk.damage;
      dmg = d.base + (d.ad ?? 0) * f.ad + (d.ap ?? 0) * f.ap + (d.armor ?? 0) * f.armor + (d.mr ?? 0) * f.mr + (d.maxHp ?? 0) * f.maxHp;
      if (d.magic) dmg *= magicMult(f, foe);
      dmg = Math.round(dmg);
    }
    // Skills crit only with a skillCrit item (Boundless Edge, Boundless Orb, Frostwaltz Fan).
    const skillCrit = !!sk.damage && f.skillCrit && rng.next() < f.crit;
    if (skillCrit) dmg = Math.round(dmg * f.skillCritMult);
    // Trapper's Snarebow: the arrow after a snare hits harder (and flew from any range).
    const empowered = slot === 0 && f.snareQ && !!f.snareTrap;
    if (empowered) {
      dmg = Math.round(dmg * (1 + f.snareTrap!.qBonus));
      f.snareQ = false;
    }
    // Quickdraw: attack faster for a while, and the next basic attack is ready now.
    if (sk.selfHaste) {
      f.skillHasteAs = sk.selfHaste.as;
      f.skillHasteUntil = t + sk.selfHaste.duration;
      f.attackCd = 0;
    }
    // My Best Weapon: one full circle with the best weapon in the bag.
    if (sk.weaponSwing) {
      events.push({ t, kind: 'swing', side, weapon: f.weapon?.id ?? null, reach: f.swingReach ?? 0 });
      if (t <= foe.stasisUntil) return;
      if (Number.isFinite(foe.spellShieldCd) && t >= foe.spellShieldReadyAt) {
        foe.spellShieldReadyAt = t + foe.spellShieldCd;
        events.push({ t, kind: 'block', side: foeSide });
        return;
      }
      const sw = sk.weaponSwing;
      swingHit(side, t, sk.name);
      dropBlades(side, sw.blades + (f.bladeSheath?.swing ?? 0));
      return;
    }
    // Quickdraw's tumble: dash away from the enemy to keep the distance.
    if (sk.dash) {
      const dx = f.x - foe.x, dy = f.y - foe.y;
      const d = Math.hypot(dx, dy) || 1;
      f.vx = (dx / d) * sk.dash.speed;
      f.vy = (dy / d) * sk.dash.speed;
      f.knockSpeed = sk.dash.speed;
      f.knockUntil = t + sk.dash.duration;
      f.knockDur = sk.dash.duration;
    }
    const isMine = sk.trap?.look === 'mine';
    const land = (t: number, mult = 1, src: 'skill' | 'ult' = 'skill', name = sk.name) => {
      // Traps go off under a Veiled enemy too (Roger): only item stasis protects from them.
      const guardUntil = sk.trap ? foe.itemStasisUntil : foe.stasisUntil;
      // A spell shield (Wardveil Scepter) eats the whole skill.
      if (Number.isFinite(foe.spellShieldCd) && t >= foe.spellShieldReadyAt && t > guardUntil) {
        foe.spellShieldReadyAt = t + foe.spellShieldCd;
        events.push({ t, kind: 'block', side: foeSide });
        return;
      }
      if (f.echo) {
        const e = f.echo;
        const echoDmg = Math.round((e.base + e.ap * f.ap) * magicMult(f, foe));
        launch(side, 800, 1, (t2) => {
          const { blocked } = takeDamage(foe, echoDmg, t2, true, 'skill');
          events.push({ t: t2, kind: 'hit', side, uid: -1, amount: echoDmg, blocked, crit: false, magic: true, skill: 'Echo' });
          reflectThorns(side, t2);
        });
      }
      if (f.burn && t > guardUntil) {
        foe.burnUntil = t + f.burn.duration;
        foe.burnPct = f.burn.pctMaxHp;
      }
      if (sk.damage) {
        // Tar Pot: the next mine hit on a tarred enemy is stronger.
        if (isMine && foe.mineAmp > 0) {
          mult *= 1 + foe.mineAmp;
          foe.mineAmp = 0;
        }
        const amount = Math.round(dmg * mult);
        const { blocked } = takeDamage(foe, amount, t, sk.damage.magic, src, !!sk.trap);
        events.push({ t, kind: 'hit', side, uid: -1, amount, blocked, crit: skillCrit, magic: !!sk.damage.magic, skill: name });
        reflectThorns(side, t);
        if (skillCrit && ultCharging(f, t)) f.ultCharge += f.champ.critCharge ?? 0;
      }
      if (sk.stun && t > guardUntil) {
        stunFoe(foe, sk.stun, t);
        events.push({ t, kind: 'stun', side, uid: -1, duration: sk.stun });
      }
      if (sk.moveSlow && t > guardUntil) {
        foe.moveSlowPct = Math.max(t <= foe.moveSlowUntil ? foe.moveSlowPct : 0, sk.moveSlow.pct);
        foe.moveSlowUntil = t + sk.moveSlow.duration;
      }
      // Tar stacks (Roger): each puddle the enemy steps in adds its bonus until a mine hit uses them all up.
      if (sk.mineAmp) foe.mineAmp += sk.mineAmp;
      if (sk.slow) {
        foe.slowPct = Math.max(foe.slowPct, sk.slow.pct);
        foe.slowUntil = t + sk.slow.duration;
        events.push({ t, kind: 'slow', side, duration: sk.slow.duration });
      }
      if (sk.knockback && t > guardUntil) {
        const dx = foe.x - f.x, dy = foe.y - f.y;
        const d = Math.hypot(dx, dy) || 1;
        // Bigger bodies are heavier: a grown Pebble is shoved less far.
        const kb = sk.knockback.speed * (foe.champ.body.radius / foe.radius);
        foe.vx = (dx / d) * kb;
        foe.vy = (dy / d) * kb;
        foe.knockSpeed = kb;
        foe.knockUntil = t + sk.knockback.duration;
        foe.knockDur = sk.knockback.duration;
        // The caster recoils the other way at its normal speed, so the two separate instead of the caster following.
        if (t > f.stunUntil) {
          f.vx = (-dx / d) * f.speed;
          f.vy = (-dy / d) * f.speed;
        }
        events.push({ t, kind: 'knock', side });
      }
    };
    // Doom Laser (Hektor): a warning line from the enemy along (roughly) its heading, then the beam.
    if (sk.beam) {
      const bm = sk.beam;
      const heading = Math.hypot(foe.vx, foe.vy) > 1 ? Math.atan2(foe.vy, foe.vx) : rng.next() * 2 * Math.PI;
      const a = heading + (rng.next() * 2 - 1) * bm.spread;
      // Starts a little behind the enemy so a turn or a bounce doesn't slip off the end (Roger: it should land).
      const x0 = Math.min(ARENA.w, Math.max(0, foe.x - Math.cos(a) * bm.back)), y0 = Math.min(ARENA.h, Math.max(0, foe.y - Math.sin(a) * bm.back));
      const x1 = Math.min(ARENA.w, Math.max(0, foe.x + Math.cos(a) * bm.length)), y1 = Math.min(ARENA.h, Math.max(0, foe.y + Math.sin(a) * bm.length));
      const upg = f.up.has(slot === 0 ? 'a1' : 'a2');
      beams.push({
        side, x0, y0, x1, y1, fireAt: t + bm.delay, shots: 1, firedAt: -Infinity, land, wall: upg,
        dps: bm.wall.base + bm.wall.ap * f.ap, wallFor: bm.wall.duration, width: bm.width,
      });
      return;
    }
    // Slow Field (Hektor): lands on the enemy; catching it primes the next basic attack.
    if (sk.field) {
      const fd = sk.field;
      const upg = f.up.has(slot === 0 ? 'a1' : 'a2');
      // Each Slow Field lasts until the next one replaces it (Roger).
      fields = fields.filter((z) => z.side !== side);
      // It lands a little ahead of the enemy along its path, so the enemy walks through more of it (Roger).
      const sp = Math.hypot(foe.vx, foe.vy);
      const lead = sp > 1 ? fd.lead ?? 0 : 0;
      // ...and never pokes into a wall: the whole circle stays inside the arena (Roger).
      const fx = Math.max(fd.radius, Math.min(ARENA.w - fd.radius, foe.x + (foe.vx / Math.max(sp, 1)) * lead));
      const fy = Math.max(fd.radius, Math.min(ARENA.h - fd.radius, foe.y + (foe.vy / Math.max(sp, 1)) * lead));
      fields.push({
        side, x: fx, y: fy, r: fd.radius, until: t + fd.duration, slow: fd.slow, pull: upg ? fd.pull : 0, caught: false, inside: false, pullUntil: -1,
        land: (t2) => {
          if (t2 <= foe.itemStasisUntil) return;
          f.fieldShot = fd.shot;
          events.push({ t: t2, kind: 'slow', side, duration: Math.min(fd.duration, MAX_TIME) });
          land(t2);
        },
      });
      return;
    }
    if (sk.trap) {
      // Volatile (Fizzwick): the skill waits in a trap at the caster's feet until the enemy walks into it.
      placeMine(side, sk, t, drop?.x ?? f.x, drop?.y ?? f.y, !!drop, land);
      return;
    }
    // Blade Step (Varrie): charge through the enemy, leaving a line of blades; the damage lands as the charge passes it.
    if (sk.dashThrough) {
      const ds = sk.dashThrough;
      const dx = foe.x - f.x, dy = foe.y - f.y;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const travel = d + foe.radius + f.radius + ds.past;
      const dur = travel / ds.speed;
      // Where the charge really ends: along its line, stopping at a wall (so the drawn wake matches the path).
      let reachT = travel;
      if (ux > 1e-9) reachT = Math.min(reachT, (ARENA.w - f.radius - f.x) / ux);
      if (ux < -1e-9) reachT = Math.min(reachT, (f.radius - f.x) / ux);
      if (uy > 1e-9) reachT = Math.min(reachT, (ARENA.h - f.radius - f.y) / uy);
      if (uy < -1e-9) reachT = Math.min(reachT, (f.radius - f.y) / uy);
      reachT = Math.max(0, reachT);
      const x1 = f.x + ux * reachT, y1 = f.y + uy * reachT;
      events.push({ t, kind: 'dash', side, x0: Math.round(f.x), y0: Math.round(f.y), x1: Math.round(x1), y1: Math.round(y1), dur: round1(dur) });
      dropBladeAt(side, f.x, f.y);
      // Toughen up for the charge: takes less damage until a little after it ends (a re-cast refreshes, never stacks).
      f.chargeReduce = { amount: ds.reduce, until: t + dur + ds.reduceFor };
      events.push({ t, kind: 'armor', side, uid: -1, amount: Math.round(ds.reduce * 100), stat: 'dr' });
      f.charge = { until: t + dur, vx: ux * ds.speed, vy: uy * ds.speed, land, hit: false, lastX: f.x, lastY: f.y, every: ds.every };
      return;
    }
    if (sk.blink && t > foe.stasisUntil) blinkBehind(side, t);
    // Stonewall: the boulder always drops; its crush (damage and on-land effects) only if the enemy is close to it.
    if (sk.rock) {
      if (dropRock(side, sk, t)) land(t);
    } else if (sk.projectile) launch(side, sk.projectile.speed, empowered ? 3 : 1, land);
    else land(t);
  };

  /** Stun `foe`; while it is taunted the stun waits and applies in full when the taunt ends. */
  const stunFoe = (foe: FighterRt, duration: number, t: number) => {
    if (t < foe.tauntUntil - 1e-9) foe.pendingStun += duration;
    else foe.stunUntil = Math.max(foe.stunUntil, t + duration);
  };
  /** Shadowstep-style blink: appear just past the enemy (inside the walls) and keep moving away from it. */
  const blinkBehind = (side: Side, t: number) => {
    const f = F[side];
    // Veil: untargetable for a moment after the blink (no damage, no stuns), while Kesh slips away.
    const veil = f.champ.blinkVeil ?? 0;
    if (veil > 0) {
      f.stasisUntil = Math.max(f.stasisUntil, t + veil);
      f.veilUntil = Math.max(f.veilUntil, t + veil);
      events.push({ t, kind: 'veil', side, duration: veil });
    }
    const foe = F[1 - side];
    let dx = foe.x - f.x, dy = foe.y - f.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const reach = foe.radius + f.radius + 6;
    f.x = Math.min(ARENA.w - f.radius, Math.max(f.radius, foe.x + dx * reach));
    f.y = Math.min(ARENA.h - f.radius, Math.max(f.radius, foe.y + dy * reach));
    f.vx = dx * f.speed;
    f.vy = dy * f.speed;
  };
  /** Ultimate crits need a skillCrit item. */
  const ultCrit = (f: FighterRt) => f.skillCrit && rng.next() < f.crit;

  /** Growth (Pebble): add stacks; each makes the body bigger, adds max HP (healed too) and AD, and slows it a little. */
  const grow = (side: Side, n: number, t: number, extraSize = 0) => {
    const f = F[side];
    const g = f.champ.growth;
    if (!g || n <= 0 || f.hp <= 0) return;
    const add = Math.min(n, f.growthCap - f.growth);
    if (add <= 0 && extraSize <= 0) return;
    f.growth += Math.max(0, add);
    f.ultSize = Math.min(g.maxUltSize ?? 0, f.ultSize + extraSize);
    const hpGain = Math.round(f.growBaseHp * g.hp * f.growthHpMult * Math.max(0, add));
    f.maxHp += hpGain;
    f.hp += hpGain;
    f.ad = f.growBaseAd * (1 + g.ad * f.growth);
    f.radius = f.champ.body.radius * (1 + g.size * f.growth + f.ultSize);
    f.speed = f.champ.body.speed * (1 - g.speed * f.growth);
    // Keep the new, bigger body inside the walls.
    f.x = Math.min(ARENA.w - f.radius, Math.max(f.radius, f.x));
    f.y = Math.min(ARENA.h - f.radius, Math.max(f.radius, f.y));
    const v = Math.hypot(f.vx, f.vy);
    if (v > 0 && t > f.knockUntil) {
      f.vx = (f.vx / v) * f.speed;
      f.vy = (f.vy / v) * f.speed;
    }
    events.push({ t, kind: 'grow', side, stacks: f.growth, radius: round1(f.radius), hp: hpGain });
  };

  /** Ironclad Challenge (Brakka): no ult charge from autos, skills or crits while it is active; charging resumes when it ends (Roger). */
  function ultCharging(f: FighterRt, t: number): boolean {
    if (f.recalling) return false;
    return !(f.champ.ult.kind === 'taunt' && t <= f.ultThornsUntil);
  }

  /** Berserker's Heart: give back the armor and magic resist Berserk took. */
  const endBerserk = (side: Side, t: number) => {
    const f = F[side];
    f.armor += f.berserkLost[0];
    f.mr += f.berserkLost[1];
    f.berserkLost = [0, 0];
    f.berserkAmp = 0;
    f.berserkUntil = -1;
    events.push({ t, kind: 'berserk', side, amp: 0, duration: 0 });
  };

  // Items that start a Growth champion bigger (Garnet Shard, Mountainheart).
  for (const side of [0, 1] as const) grow(side, F[side].startGrowth, 0);
  snap(0);

  let t = 0;
  let winner: Side | null = null;
  while (t < MAX_TIME - 1e-9 && winner === null) {
    t = round1(t + TICK);
    for (const k of rocks.filter((r) => t >= r.until - 1e-9)) removeRock(k, t, false);
    physics(t);
    if (traps.length) checkTraps(t);
    if (mines.length) checkMines(t);
    if (galaxies.length) stepOrreries(t);
    stepProjectiles(t);
    if (blades.length) stepBlades(t);
    if (beams.length || burners.length || fields.length || burnAcc[0].amount || burnAcc[1].amount) stepZones(t);
    const g = gap();
    for (const side of [0, 1] as Side[]) {
      const f = F[side];
      const foeSide = (1 - side) as Side;
      // Taunt takes priority over stuns: stuns that land during it wait and apply in full once it ends.
      const taunted = t < f.tauntUntil - 1e-9;
      if (!taunted && f.pendingStun > 0) {
        f.stunUntil = Math.max(f.stunUntil, t + f.pendingStun);
        f.pendingStun = 0;
      }
      const stunned = t <= f.stunUntil;

      f.mana = Math.min(f.champ.mana.max, f.mana + f.manaRegen * TICK);
      f.skillCd[0] = Math.max(0, f.skillCd[0] - TICK);
      f.skillCd[1] = Math.max(0, f.skillCd[1] - TICK);

      // An untargetable enemy (Veil) can't be attacked or targeted by skills; the swing and skills wait.
      const canTarget = t > F[foeSide].veilUntil;
      if (!stunned) {
        // Basic attacks
        let as = 1 + f.as * (f.champ.asRatio ?? 1) + f.rampStacks * (f.rampAs?.perAttack ?? 0);
        if (t <= f.hasteUntil) as += f.hasteAs;
        if (t <= f.skillHasteUntil) as += f.skillHasteAs;
        // Berserker's Heart: attack speed maxed out while Berserk (the cap below applies), back to normal after.
        if (t <= f.berserkUntil) as = Infinity;
        // League-style cap: at most MAX_ATTACKS_PER_SEC basic attacks per second.
        as = Math.min(as, MAX_ATTACKS_PER_SEC / f.champ.attackSpeed);
        if (t <= f.slowUntil) as *= 1 - f.slowPct;
        as *= 1 - F[foeSide].chillAura;
        const orbit = f.champ.auto?.orbit;
        if (orbit) {
          // Orbiting weapon: spins faster with attack speed and hits whenever it sweeps over the enemy.
          const a0 = f.wpnAngle;
          f.wpnAngle += 2 * Math.PI * f.champ.attackSpeed * as * TICK;
          if (canTarget && orbitSweepHits(f, F[foeSide], a0, f.wpnAngle, orbit.length) && a0 - f.wpnHitAt >= Math.PI) {
            f.wpnHitAt = f.wpnAngle;
            basicAttack(side, t);
            checkSaves(foeSide, t);
            checkSaves(side, t);
          }
        }
        // The swing timer charges, then waits until the enemy is in reach.
        else f.attackCd = Math.max(0, f.attackCd - TICK * as);
        if (!orbit && f.attackCd <= 1e-9 && canTarget && g <= f.champ.body.attackRange) {
          f.attackCd += 1 / f.champ.attackSpeed;
          basicAttack(side, t);
          checkSaves(foeSide, t);
          checkSaves(side, t);
        }
        // Skills, cast in turn
        const slot = f.nextSkill;
        const sk = f.champ.skills[slot];
        // Nightfall Kris: the next cast of the reset skill is free.
        const cost = f.freeSkill === slot ? 0 : sk.cost;
        // My Best Weapon reaches as far as the weapon is long.
        const reach = sk.weaponSwing ? f.swingReach ?? sk.range : sk.range;
        if (!taunted && f.skillCd[slot] <= 1e-9 && canTarget && f.mana >= cost && (g <= reach || (slot === 0 && f.snareQ))) {
          if (f.freeSkill === slot) f.freeSkill = null;
          f.mana -= cost;
          if (ultCharging(f, t)) f.ultCharge += cost;
          f.skillCd[slot] = sk.cooldown * hasteMult(f.haste);
          f.nextSkill = (1 - slot) as 0 | 1;
          // Fizzwick: the other skill waits a beat so mine and tar don't stack on one spot.
          if (f.champ.skillGap) f.skillCd[1 - slot] = Math.max(f.skillCd[1 - slot], f.champ.skillGap);
          castSkill(side, slot, sk, t);
          checkSaves(foeSide, t);
          grow(side, f.champ.growth?.perSkill ?? 0, t);
        }
      }

      // Blade Step: the charge's damage reduction wears off.
      if (f.chargeReduce && t >= f.chargeReduce.until - 1e-9) f.chargeReduce = null;
      // Berserker's Heart: Berserk ends, the armor and magic resist come back.
      if (f.berserkUntil >= 0 && t >= f.berserkUntil - 1e-9) endBerserk(side, t);

      // Item passives
      for (const it of f.items) {
        const def = it.def;
        if (def.lowHpHeal && !it.used && f.hp > 0 && f.hp <= f.maxHp * def.lowHpHeal.threshold) {
          it.used = true;
          const amt = heal(f, def.lowHpHeal.amount);
          events.push({ t, kind: 'heal', side, uid: it.p.uid, amount: round1(amt) });
        }
      }

      if (f.regen > 0 && f.hp > 0) heal(f, f.regen * TICK, 'regen');

      // Burn from the enemy's Sorrowveil: magic damage every tick, shown twice a second.
      if (t <= f.burnUntil && f.hp > 0) {
        const raw = f.burnPct * f.maxHp * TICK * magicMult(F[foeSide], f);
        const { blocked } = takeDamage(f, raw, t, true, 'skill');
        f.burnAcc.amount += raw;
        f.burnAcc.blocked += blocked;
        if (Math.round(t / TICK) % 10 === 0 || t + TICK > f.burnUntil) {
          events.push({ t, kind: 'hit', side: foeSide, uid: -1, amount: round1(f.burnAcc.amount), blocked: round1(f.burnAcc.blocked), crit: false, magic: true, skill: 'Burn' });
          f.burnAcc = { amount: 0, blocked: 0 };
        }
        checkSaves(side, t);
      }

      // Champion ultimate
      const ult = f.champ.ult;
      // Fills from mana spent on skills; fires every time it is full.
      // Ironclad Challenge (Brakka) waits, fully charged, until the enemy is within its range (Roger).
      // Blade Recall (Varrie) also waits for the enemy to come close, and never overlaps itself.
      const ultReady = f.hp > 0 && f.ultCharge >= ult.charge - 1e-9 && ((ult.kind !== 'taunt' && ult.kind !== 'recall') || g <= ult.range) && !f.recalling && !f.orbital;
      if (ultReady) {
        f.ultCharge -= ult.charge;
        f.ultUsed = true;
      }
      if (ult.kind === 'orbital') {
        // Orbital Laser (Hektor): a target circle drifts after the enemy, then the beam strikes.
        const foe = F[foeSide];
        if (ultReady) {
          f.orbital = { x: foe.x, y: foe.y, start: t, lockAt: t + ult.lock, r: ult.radius };
          events.push({ t, kind: 'ult', side, amount: 1 });
        }
        const o = f.orbital;
        if (o && f.hp > 0) {
          // It always charges up and only ever drifts after the enemy (Roger: a Slow Field never re-centres it); slowed enemies just can't outrun it.
          const dx = foe.x - o.x, dy = foe.y - o.y;
          const d = Math.hypot(dx, dy);
          const step = Math.min(d, ult.follow * TICK);
          if (d > 1e-6) { o.x += (dx / d) * step; o.y += (dy / d) * step; }
          if (t >= o.lockAt - 1e-9) orbitalStrike(side, t, o.x, o.y);
        }
      } else if (ult.kind === 'taunt') {
        // Taunt (Brakka): the enemy charges in and swings into the thorns.
        if (ultReady) {
          const foe = F[foeSide];
          if (t > foe.stasisUntil) {
            // A stun already running is paused, not lost: it resumes once the taunt ends.
            if (t < foe.stunUntil) {
              foe.pendingStun += foe.stunUntil - t;
              foe.stunUntil = t;
            }
            foe.tauntUntil = Math.max(foe.tauntUntil, t + ult.taunt);
            events.push({ t, kind: 'taunt', side, duration: ult.taunt });
          }
          f.ultThorns = Math.round(ult.thorns.base + ult.thorns.armor * f.armor);
          f.ultThornsUntil = t + ult.thorns.duration;
          const amt = Math.round(f.maxHp * ult.shieldMaxHp);
          addShield(f, amt);
          events.push({ t, kind: 'ult', side, amount: amt });
          // Berserker's Heart: trade armor and magic resist for damage while the ultimate lasts.
          if (f.berserk) {
            if (f.berserkUntil >= 0) endBerserk(side, t);
            const lostA = Math.round(Math.max(0, f.armor) * f.berserk.share);
            const lostM = Math.round(Math.max(0, f.mr) * f.berserk.share);
            f.armor -= lostA;
            f.mr -= lostM;
            f.berserkLost = [lostA, lostM];
            f.berserkAmp = (lostA + lostM) * f.berserk.ampPer;
            f.berserkUntil = t + f.berserk.duration;
            events.push({ t, kind: 'berserk', side, amp: round1(f.berserkAmp), duration: f.berserk.duration });
          }
        }
      } else if (ult.kind === 'grow') {
        if (ultReady) {
          grow(side, ult.stacks, t, ult.extraSize ?? 0);
          const healed = heal(f, f.maxHp * ult.healPct);
          events.push({ t, kind: 'ult', side, amount: Math.round(healed) });
          // Worldspine Core: boulders at random open spots.
          const rockSkill = f.champ.skills.find((k) => k.rock);
          if (rockSkill) for (let n = 0; n < f.ultRocks; n++) dropRock(side, rockSkill, t, true);
          if (g <= ult.range) {
            const crit = ultCrit(f);
            const dmg = Math.round((ult.damage.base + ult.damage.maxHp * f.maxHp) * (crit ? f.skillCritMult : 1));
            const { blocked } = takeDamage(F[foeSide], dmg, t, false, 'ult');
            events.push({ t, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: false, skill: ult.name });
            reflectThorns(side, t);
            checkSaves(foeSide, t);
          }
        }
      } else if (ult.kind === 'volley') {
        // Volley (Wren): rapid physical arrows that hit like a skill (crit only with a skillCrit item).
        if (ultReady) {
          if (f.ultBoltsLeft === 0) f.nextUltBolt = t;
          f.ultBoltsLeft += ult.arrows;
          events.push({ t, kind: 'ult', side, amount: ult.arrows });
          dropTrap(side, t);
        }
        if (f.ultBoltsLeft > 0 && f.hp > 0 && t >= f.nextUltBolt - 1e-9) {
          f.ultBoltsLeft--;
          f.nextUltBolt += ult.interval;
          const crit = ultCrit(f);
          const dmg = Math.round((ult.damage.base + ult.damage.ad * f.ad) * (crit ? f.skillCritMult : 1));
          // Volley arrows are skill hits (Roger, Dec 1): no on-hit effects, lifesteal or attack counters, but they do trigger Thorns.
          launch(side, ult.speed, 2, (t2) => {
            const { blocked } = takeDamage(F[foeSide], dmg, t2, false, 'ult');
            events.push({ t: t2, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: false, skill: ult.name });
            reflectThorns(side, t2);
          });
        }
      } else if (ult.kind === 'boom') {
        // Big Boom (Fizzwick): every mine blows at once (the ones near the enemy hit it harder), then fresh armed mines land around the enemy.
        if (ultReady) {
          const foe = F[foeSide];
          events.push({ t, kind: 'ult', side, amount: mines.filter((m) => m.side === side && m.look === 'mine').length });
          let caught = false;
          for (const m of mines.filter((q) => q.side === side && q.look === 'mine')) {
            removeMine(m, t, 'big');
            if (foe.hp > 0 && t > foe.itemStasisUntil && Math.hypot(foe.x - m.x, foe.y - m.y) <= ult.blast + foe.radius) {
              m.land(t, ult.mult, 'ult', ult.name);
              caught = true;
            }
          }
          // The blasts stun (Roger): once per ultimate, however many mines caught the enemy.
          if (caught && ult.stun > 0 && foe.hp > 0) {
            stunFoe(foe, ult.stun, t);
            events.push({ t, kind: 'stun', side, uid: -1, duration: ult.stun });
          }
          checkSaves(foeSide, t);
          checkSaves(side, t);
          const slot = f.champ.skills.findIndex((k) => k.trap?.look === 'mine');
          if (slot >= 0 && foe.hp > 0) {
            const a0 = rng.next() * 2 * Math.PI;
            for (let n = 0; n < ult.reseed; n++) {
              const a = a0 + (n / ult.reseed) * 2 * Math.PI;
              const d = foe.radius + ult.ring;
              castSkill(side, slot as 0 | 1, f.champ.skills[slot], t, { x: foe.x + Math.cos(a) * d, y: foe.y + Math.sin(a) * d });
            }
          }
        }
      } else if (ult.kind === 'recall') {
        // Blade Recall (Varrie): every grounded blade flies home through the enemy; the slash follows the last one.
        if (ultReady) {
          const mine = blades.filter((b) => b.side === side && !b.flying);
          for (const b of mine) { b.flying = true; b.since = t; }
          events.push({ t, kind: 'ult', side, amount: mine.length });
          if (mine.length) f.recalling = true;
          else recallSlash(side, t);
        }
      } else if (ult.kind === 'flurry') {
        // Flurry (Kesh): blink past the enemy, then a quick run of magic strikes that crit with a skillCrit item.
        if (ultReady) {
          if (t > F[foeSide].stasisUntil) blinkBehind(side, t);
          // Nightfall Kris: the ultimate resets both skills (so the rotation never sticks on the second one), Shadowstep first.
          if (f.ultResetSkill !== null) {
            f.skillCd = [0, 0];
            f.nextSkill = f.ultResetSkill;
            f.freeSkill = f.ultResetSkill;
            events.push({ t, kind: 'reset', side, slot: f.ultResetSkill });
          }
          if (f.ultBoltsLeft === 0) f.nextUltBolt = t;
          f.ultBoltsLeft += ult.strikes;
          events.push({ t, kind: 'ult', side, amount: ult.strikes });
        }
        if (f.ultBoltsLeft > 0 && f.hp > 0 && t >= f.nextUltBolt - 1e-9) {
          f.ultBoltsLeft--;
          f.nextUltBolt += ult.interval;
          const crit = ultCrit(f);
          const dmg = Math.round((ult.damage.base + ult.damage.ap * f.ap) * magicMult(f, F[foeSide]) * (crit ? f.skillCritMult : 1));
          const { blocked } = takeDamage(F[foeSide], dmg, t, true, 'ult');
          events.push({ t, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: true, skill: ult.name });
          reflectThorns(side, t);
          checkSaves(foeSide, t);
        }
      } else {
        if (ultReady && f.starTrap) {
          // Starcaller's Galaxy: a ring of spinning stars around where Lyra stands, instead of the homing bolts.
          const st = f.starTrap;
          galaxies.push({
            // Centred where Lyra stands, snapped into the middle 4 of the arena's 4x4 squares (Roger).
            id: galaxyIds++, side, x: Math.min(ARENA.w * 0.75, Math.max(ARENA.w * 0.25, f.x)), y: Math.min(ARENA.h * 0.75, Math.max(ARENA.h * 0.25, f.y)), ring: st.ring, starR: st.starR, spin: 2 * Math.PI * st.revs,
            start: t, until: t + st.duration, alive: Array.from({ length: st.stars }, () => true),
            dmg: { base: ult.damage.base, ap: ult.damage.ap }, name: ult.name,
          });
          events.push({ t, kind: 'ult', side, amount: st.stars });
        } else if (ultReady) {
          if (f.ultBoltsLeft === 0) f.nextUltBolt = t;
          f.ultBoltsLeft += ult.bolts;
          events.push({ t, kind: 'ult', side, amount: ult.bolts });
        }
        if (f.ultBoltsLeft > 0 && f.hp > 0 && t >= f.nextUltBolt - 1e-9) {
          f.ultBoltsLeft--;
          f.nextUltBolt += ult.interval;
          const crit = ultCrit(f);
          const dmg = Math.round((ult.damage.base + ult.damage.ap * f.ap) * magicMult(f, F[foeSide]) * (crit ? f.skillCritMult : 1));
          launch(side, ult.speed, 2, (t2) => {
            const { blocked } = takeDamage(F[foeSide], dmg, t2, true, 'ult');
            events.push({ t: t2, kind: 'hit', side, uid: -1, amount: dmg, blocked, crit, magic: true, skill: ult.name });
            reflectThorns(side, t2);
          });
        }
      }
    }

    if (t >= nextFatigue - 1e-9) {
      fatigueDmg += 2;
      nextFatigue += 1;
      for (const sd of [0, 1] as Side[]) {
        if (t > F[sd].stasisUntil) {
          F[sd].hp -= fatigueDmg;
          totals[sd].taken.fatigue += fatigueDmg;
        } else totals[sd].invulnerable += fatigueDmg;
      }
      checkSaves(0, t);
      checkSaves(1, t);
      events.push({ t, kind: 'fatigue', amount: fatigueDmg });
    }

    snap(t);
    const dead0 = F[0].hp <= 0;
    const dead1 = F[1].hp <= 0;
    if (dead0 && dead1) winner = F[0].hp > F[1].hp ? 0 : 1;
    else if (dead0) winner = 1;
    else if (dead1) winner = 0;
  }

  if (winner === null) winner = F[0].hp / F[0].maxHp > F[1].hp / F[1].maxHp ? 0 : 1;
  return { winner, duration: t, events, snapshots, totals };
}

/**
 * Did an orbiting weapon, turning from angle a0 to a1 around `f`, sweep over `foe`? The weapon is a spoke from the
 * centre out to the body's edge + `length`; it hits if the enemy's body is in reach and the turn crosses its angular width.
 */
export function orbitSweepHits(
  f: { x: number; y: number; radius: number },
  foe: { x: number; y: number; radius: number },
  a0: number,
  a1: number,
  length: number,
): boolean {
  const dx = foe.x - f.x, dy = foe.y - f.y;
  const d = Math.hypot(dx, dy);
  if (d - foe.radius > f.radius + length) return false;
  const TAU = 2 * Math.PI;
  // Half the angle the enemy body covers as seen from the centre (all of it when they overlap).
  const hw = d <= foe.radius ? Math.PI : Math.asin(Math.min(1, foe.radius / d));
  const start = (((Math.atan2(dy, dx) - hw - a0) % TAU) + TAU) % TAU;
  return start <= a1 - a0 || start + 2 * hw >= TAU;
}

/** Does the segment (x0,y0)-(x1,y1) pass within r of (cx,cy)? */
export function segmentHitsCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): boolean {
  const vx = x1 - x0, vy = y1 - y0;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((cx - x0) * vx + (cy - y0) * vy) / l2)) : 0;
  return Math.hypot(x0 + vx * u - cx, y0 + vy * u - cy) <= r;
}

