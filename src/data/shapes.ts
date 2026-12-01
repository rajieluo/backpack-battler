/**
 * Irregular item shapes (Roger: strong Epic items should be awkward to pack).
 * Rows top to bottom; '#' is a filled cell, '.' is empty. Cell counts match the old rectangles
 * so the price/space balance rule still holds. Roger wants a good chunk of items to stay rectangles,
 * so only some signature Epics are listed; everything else is a plain w x h rectangle.
 */
export const SHAPES: Record<string, string[]> = {
  // Legendaries: awkward shapes
  berserkers_heart: ['#.#', '###', '.#.'], // heart (6 cells, same as the old 2x3 Heart of Stone)
  starcallers_galaxy: ['#..', '###', '.#.', '.##'], // a planet on its arm over a ring of stars, on a stand with a foot
  worldspine_core: ['..#', '.##', '###', '#..'], // jagged crag
  trappers_snarebow: ['#.#', '###', '.#.', '.#.'], // crossbow pointing up: limb tips, bow, long stock
  nightfall_kris: ['#..', '##.', '.#.', '.##', '..#'], // wavy kris blade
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
  // 5 cells (was 2x3; Roger Nov 30: T shape, stats nerfed a little)
  war_hammer: ['###', '.#.', '.#.'], // T: hammer head on a haft

};

/** Shaped items whose cell count differs from their w x h rectangle, and their real cell count. */
export const SHAPE_CELLS_CHANGED: Record<string, number> = {
  tempest_bow: 7, fallen_kings_edge: 7, specter_waltz: 7, frostcore_aegis: 7, leviathan_slayer: 7, // grew a cell
  war_hammer: 5, // shrank to a 5-cell T
  starcallers_galaxy: 7, worldspine_core: 7, trappers_snarebow: 7, nightfall_kris: 7, // Legendaries, 7-cell shapes
};
