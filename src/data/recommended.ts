// Recommended stats and one recommended item per champion, shown in the champion picker and the shop.
// Picked from each kit's scaling and checked with scripts/recommend.ts (win-rate gain from adding
// one stat bundle or one finished item to a round-8 bot board, vs bots of every champion).

export type RecStat = 'hp' | 'ad' | 'ap' | 'as' | 'crit' | 'armor' | 'mr' | 'haste' | 'manaRegen' | 'mana' | 'lifesteal';

export const REC_STAT: Record<RecStat, { icon: string; name: string; color: string }> = {
  hp: { icon: '❤️', name: 'Max HP', color: '#fca5a5' },
  ad: { icon: '⚔️', name: 'Attack damage', color: '#fdba74' },
  ap: { icon: '✨', name: 'Ability power', color: '#c4b5fd' },
  as: { icon: '⚡', name: 'Attack speed', color: '#fde68a' },
  crit: { icon: '🎯', name: 'Crit chance', color: '#fda4af' },
  armor: { icon: '🛡️', name: 'Armor', color: '#cbd5e1' },
  mr: { icon: '🧿', name: 'Magic resist', color: '#93c5fd' },
  haste: { icon: '⏱️', name: 'Haste', color: '#a5f3fc' },
  manaRegen: { icon: '💧', name: 'Mana regen', color: '#7dd3fc' },
  mana: { icon: '💧', name: 'Starting mana', color: '#7dd3fc' },
  lifesteal: { icon: '🩸', name: 'Lifesteal', color: '#f87171' },
};

export interface RecommendedBuild {
  /** Most important first. */
  stats: { stat: RecStat; why: string }[];
  /** Recommended item id. */
  item: string;
  why: string;
}

export const RECOMMENDED: Record<string, RecommendedBuild> = {
  brakka: {
    stats: [
      { stat: 'armor', why: 'His passive adds 20% to item armor, and Shield Bash and Ironclad Challenge\'s Thorns scale with it.' },
      { stat: 'hp', why: 'More HP means the 4% max HP shield grows and he lasts long enough to taunt again.' },
      { stat: 'ad', why: 'Shield Bash and his basic attacks hit harder, so taunted enemies take real damage.' },
    ],
    item: 'angels_bargain',
    why: 'Attack damage and armor in one item, and the revive gives Brakka a second taunt cycle.',
  },
  lyra: {
    stats: [
      { stat: 'ap', why: 'Her passive adds 10% to item AP, and Arcane Lance, Repulse and Starfall all scale with it.' },
      { stat: 'haste', why: 'Arcane Lance has a 9 s cooldown, so haste means more lances and more Starfall charge.' },
      { stat: 'hp', why: 'She is squishy. Extra HP buys time for Repulse to keep melee champions away.' },
    ],
    item: 'echoing_lantern',
    why: 'AP, mana regen and haste, and every skill that lands fires a bonus echo bolt.',
  },
  pebble: {
    stats: [
      { stat: 'hp', why: 'Growth stacks multiply max HP, and Rockfist, Stonewall and Landslide all deal max HP damage.' },
      { stat: 'ad', why: 'Each Growth stack adds 4% AD, so attack damage pays off more as he grows.' },
      { stat: 'mr', why: 'Pebble starts small and slow. Resists keep mages from killing him before he grows.' },
    ],
    item: 'mountainheart',
    why: 'His own core item: starts every fight with 2 Growth stacks, and each stack gives 50% more max HP.',
  },
  wren: {
    stats: [
      { stat: 'ad', why: 'Her arrows, Piercing Arrow and every Volley arrow scale with AD. It beats attack speed for her.' },
      { stat: 'crit', why: 'Every 4th arrow already crits, and with a Boundless item her Piercing Arrow and Volley crit too.' },
      { stat: 'manaRegen', why: 'More Piercing Arrow knockbacks and Quickdraw tumbles keep melee champions off her.' },
    ],
    item: 'boundless_edge',
    why: '+18 AD and crit chance, and Piercing Arrow and all 6 Volley arrows can crit.',
  },
  kesh: {
    stats: [
      { stat: 'ap', why: 'Shadowstep, Twin Fangs and Veil Flurry scale with AP, and his attacks add 12% AP.' },
      { stat: 'crit', why: 'Each crit adds ultimate charge, and with a Boundless item his skills crit too.' },
      { stat: 'haste', why: 'More Shadowsteps means more blinks and more time untargetable in the Veil.' },
    ],
    item: 'boundless_orb',
    why: 'His core item: AP and crit chance, and his skills and Veil Flurry can crit.',
  },
  fizzwick: {
    stats: [
      { stat: 'ap', why: 'Blast Mine, Big Boom and his blowdarts scale with AP.' },
      { stat: 'haste', why: 'Blast Mine has a short cooldown, so haste means more mines on the field for Big Boom.' },
      { stat: 'hp', why: 'He is small and squishy. Extra HP keeps him alive while the enemy walks into his mines.' },
    ],
    item: 'hollowvoid_rod',
    why: 'His core item: AP, mana regen for more mines, and 45% magic pen so every mine and Big Boom hits through magic resist.',
  },
  varro: {
    stats: [
      { stat: 'ad', why: 'Arsenal Swing, Blade Recall and her basic attacks all scale with AD, and the swing counts the swung weapon\'s AD again.' },
      { stat: 'hp', why: 'She fights in melee range and needs to live long enough to recall a full set of blades.' },
      { stat: 'crit', why: 'Arsenal Swing rolls the swung weapon\'s own crit chance, so a crit blade makes the swing spike.' },
    ],
    item: 'boundless_edge',
    why: 'Her core item: a weapon she can swing, and it lets her skills and Blade Recall crit, so the swing, Blade Step, every recalled blade and the slash can all spike. The attack speed drops blades faster.',
  },
};
