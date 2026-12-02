/**
 * Gauntlet bosses (Roger, Dec 2): a signature board for every champion at rounds 5, 10 and 15.
 * Each day three of them are picked (see game/gauntlet.ts), the same for everyone.
 *
 * Item lists are hand-picked, starting from the strongest boards of thousands of simulated runs
 * (`npx vite-node scripts/gauntlet-search.ts`), then tuned with `npx vite-node scripts/gauntlet.ts`
 * so an average full-income bot board (plus the earlier boss rewards) wins roughly 45% / 40% / 35% against them.
 * A player who plans a build should do better than that.
 * Boards are packed automatically from the lists (just enough Satchels and Pouches for the items), so item shape changes never break a boss.
 */
export interface BossDef {
  id: string;
  championId: string;
  round: 5 | 10 | 15;
  /** Shown before the champion's name, e.g. "Gatekeeper Brakka". */
  title: string;
  /** One line on how the board plays, for the scouting popup. */
  plan: string;
  items: string[];
}

export const BOSS_TITLES: Record<5 | 10 | 15, string> = { 5: 'Gatekeeper', 10: 'Warlord', 15: 'Tyrant' };

const boss = (championId: string, round: 5 | 10 | 15, plan: string, items: string[]): BossDef => ({
  id: `${championId}-${round}`, championId, round, title: BOSS_TITLES[round], plan, items,
});

export const BOSSES: BossDef[] = [
  // ---- Round 5: Gatekeepers (Rare parts, at most one Epic) ----
  boss('brakka', 5, 'Three War Hammers: every hit can stun, and Chain Hauberk soaks the rest.',
    ['war_hammer', 'war_hammer', 'war_hammer', 'chain_hauberk']),
  boss('lyra', 5, "An early Nature's Bulwark makes her hard to burst while Runic Codex and Wailing Mask fire away.",
    ['natures_bulwark', 'wailing_mask', 'runic_codex', 'primer_tome', 'rimeguard_buckler']),
  boss('pebble', 5, 'Two War Hammers and plenty of HP: grows fast and shrugs off early damage.',
    ['war_hammer', 'war_hammer', 'iron_plate', 'null_mantle', 'garnet_shard']),
  boss('wren', 5, "A Tempest Bow already: fast crit arrows, with a Leech Blade to heal.",
    ['tempest_bow', 'hunters_recurve', 'leech_blade', 'warded_bracer']),
  boss('kesh', 5, 'Tempest Bow crits and a Runic Codex for fast Twin Fangs, Wraith Cowl against mages.',
    ['tempest_bow', 'runic_codex', 'wailing_mask', 'wraith_cowl', 'primer_tome']),
  boss('fizzwick', 5, "Runic Codex mines behind a Rimeguard Buckler, with Ogre's Sash HP: step carefully.",
    ['runic_codex', 'wailing_mask', 'ogre_sash', 'rimeguard_buckler', 'wraith_cowl']),

  // ---- Round 10: Warlords ----
  boss('brakka', 10, "Crimson Drinker sustain, Galeshot Longbow speed and Colossus Maul HP behind a Spiked Shield.",
    ['crimson_drinker', 'colossus_maul', 'leviathan_slayer', 'ga_sword', 'war_hammer', 'spiked_shield']),
  boss('lyra', 10, 'Hollowvoid Rod pierces your MR; Spirit Mantle, Frostcore and Rimeguard keep her alive.',
    ['hollowvoid_rod', 'echoing_lantern', 'spirit_mantle', 'frostcore_aegis', 'rimeguard_buckler', 'wraith_cowl', 'primer_tome']),
  boss('pebble', 10, "Colossus Maul HP, a fast-spinning boulder from Specter Waltz, and Angel's Bargain to get back up.",
    ['angels_bargain', 'colossus_maul', 'specter_waltz', 'war_hammer', 'wraith_cowl']),
  boss('wren', 10, 'Specter Waltz and Galeshot Longbow for a storm of arrows, Colossus Maul so you cannot just dive her.',
    ['colossus_maul', 'specter_waltz', 'leviathan_slayer', 'zephyr_charm', 'leech_blade', 'null_mantle', 'warded_bracer']),
  boss('kesh', 10, 'Boundless Orb lets her skills crit; Echoing Lantern and Runic Codex keep them coming.',
    ['boundless_orb', 'echoing_lantern', 'tempest_bow', 'runic_codex', 'wailing_mask', 'wraith_cowl', 'agility_cloak', 'agility_cloak']),
  boss('fizzwick', 10, 'Hollowvoid Rod mines that pierce your MR, Echoing Lantern to lay them faster.',
    ['hollowvoid_rod', 'echoing_lantern', 'frostcore_aegis', 'wailing_mask', 'primer_tome', 'blasting_wand']),

  // ---- Round 15: Tyrants ----
  boss('brakka', 15, "Berserker's Heart, Fallen King's Edge lifesteal and a Frostcore Aegis wall.",
    ['berserkers_heart', 'fallen_kings_edge', 'colossus_maul', 'frostcore_aegis', 'ga_sword']),
  boss('lyra', 15, "Starcaller's Galaxy, two Hollowvoid Rods and a Stillstone Hourglass to dodge your burst.",
    ['starcallers_galaxy', 'hollowvoid_rod', 'hollowvoid_rod', 'stillstone_hourglass', 'boundless_orb', 'wraith_cowl']),
  boss('pebble', 15, 'Worldspine Core, Mountainheart and Thornweave Mail: the mountain at full size, and it hits back.',
    ['worldspine_core', 'colossus_maul', 'mountainheart', 'bramble_mail', 'crimson_drinker', 'gloomfire_staff']),
  boss('wren', 15, "Trapper's Snarebow, Boundless Edge and Specter Waltz: crit arrows everywhere, Sorrowveil HP behind them.",
    ['trappers_snarebow', 'boundless_edge', 'specter_waltz', 'leviathan_slayer', 'sorrowveil', 'hunters_recurve', 'leech_blade']),
  boss('kesh', 15, "Wizard's Overhat, Frostwaltz Fan and Specter Waltz: skills that crit for double, Sorrowveil HP to survive yours.",
    ['wizards_overhat', 'frostwaltz_fan', 'specter_waltz', 'hollowvoid_rod', 'sorrowveil', 'wraith_cowl']),
  boss('fizzwick', 15, 'Blast Powder Barrel and two Boundless Orbs: mines that crit, a minefield that ends fights.',
    ['blast_powder_barrel', 'boundless_orb', 'boundless_orb', 'hollowvoid_rod', 'echoing_lantern', 'primer_tome']),
];
