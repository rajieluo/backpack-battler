/**
 * Irregular item shapes (Roger: strong Epic items should be awkward to pack).
 * Rows top to bottom; '#' is a filled cell, '.' is empty. Cell counts match the old rectangles
 * so the price/space balance rule still holds. Roger wants a good chunk of items to stay rectangles,
 * so only some signature Epics are listed; everything else is a plain w x h rectangle.
 */
export const SHAPES: Record<string, string[]> = {
  // 8 cells (were 2x4)
  boundless_edge: ['####..', '..####'], // long blade: two 4-cell rows offset by two (Roger)
  crimson_drinker: ['.#.', '###', '.#.', '.#.', '.#.', '.#.'], // sword with crossguard
  angels_bargain: ['.##.', '####', '.##.'], // cross
  galeshot_longbow: ['#.#.#', '#####'], // W: three prongs (Roger: W for bows)
  wizards_overhat: ['.##.', '.##.', '####'], // hat
  gloomfire_staff: ['#.', '##', '##', '##', '.#'], // crooked staff
  boundless_orb: ['###', '#.#', '###'], // ring: something small can sit in the hole (Roger)
  stillstone_hourglass: ['###', '.#.', '.#.', '###'], // hourglass
  echoing_lantern: ['.#.', '###', '###', '.#.'], // lantern
  wardveil_scepter: ['#####', '..#..', '..#..', '..#..'], // T
  hollowvoid_rod: ['###.', '.##.', '.###'], // Z
  colossus_maul: ['###', '###', '.#.', '.#.'], // maul: big head on a short haft
  // 7 cells (stronger Epics, were 2x3; stats raised ~12% for the extra cell, Roger Nov 30)
  tempest_bow: ['#...#', '#####'], // wide bow
  fallen_kings_edge: ['.#.', '###', '.#.', '.#.', '.#.'], // sword with crossguard
  specter_waltz: ['###', '.#.', '.#.', '.#.', '.#.'], // T
  frostcore_aegis: ['.#.', '###', '###'], // pointed shield
  leviathan_slayer: ['#...', '##..', '.##.', '..##'], // zigzag harpoon, symmetric (Roger: 7th cell bottom right, same stats)
  // 6 cells (were 2x3)
  natures_bulwark: ['#...', '#...', '####'], // L

};

/** Shaped items whose cell count differs from their w x h rectangle (they grew a cell). */
export const SHAPE_CELLS_CHANGED = ['tempest_bow', 'fallen_kings_edge', 'specter_waltz', 'frostcore_aegis', 'leviathan_slayer'];
