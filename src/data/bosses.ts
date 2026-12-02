/**
 * Gauntlet bosses (Roger, Dec 2): a signature board for every champion at rounds 5, 10 and 15.
 * Each day three of them are picked (see game/gauntlet.ts), the same for everyone.
 *
 * Item lists are hand-picked, starting from the strongest boards of thousands of simulated runs
 * (`npx vite-node scripts/gauntlet-search.ts`), then tuned with `npx vite-node scripts/gauntlet.ts`
 * so an average full-income board wins roughly 45% / 40% / 35% against them.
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
  // ---- Round 5: Gatekeepers (Rare parts, no Epics yet) ----
  boss('brakka', 5, 'Two War Hammers stun you while Chain Hauberk soaks hits.',
    ['war_hammer', 'war_hammer', 'chain_hauberk', 'troll_hide']),
  boss('lyra', 5, 'Runic Codex and Wailing Mask burst from range behind a Rimeguard Buckler.',
    ['runic_codex', 'wailing_mask', 'rimeguard_buckler', 'primer_tome', 'garnet_shard']),
  boss('pebble', 5, 'Hammers and HP: grows fast and shrugs off early damage.',
    ['war_hammer', 'war_hammer', 'iron_plate', 'null_mantle', 'garnet_shard']),
  boss('wren', 5, 'Fast arrows: two Hunter\'s Recurves and a Leech Blade to heal.',
    ['hunters_recurve', 'hunters_recurve', 'leech_blade', 'warded_bracer']),
  boss('kesh', 5, 'Zephyr Blade crits and a Runic Codex for fast Twin Fangs.',
    ['zephyr_charm', 'runic_codex', 'wraith_cowl', 'primer_tome', 'garnet_shard']),

  // ---- Round 10: Warlords (two or three Epics) ----
  boss('brakka', 10, 'Crimson Drinker sustain, Colossus Maul HP and an Angel\'s Bargain revive.',
    ['crimson_drinker', 'colossus_maul', 'angels_bargain', 'spiked_shield', 'garnet_shard']),
  boss('lyra', 10, 'Hollowvoid Rod pierces your MR while Echoing Lantern keeps the spells coming.',
    ['hollowvoid_rod', 'echoing_lantern', 'wailing_mask', 'rimeguard_buckler', 'primer_tome', 'garnet_shard']),
  boss('pebble', 10, 'Mountainheart and Colossus Maul: a wall of HP that only gets bigger.',
    ['mountainheart', 'colossus_maul', 'chain_hauberk', 'wraith_cowl', 'war_hammer', 'garnet_shard']),
  boss('wren', 10, 'Boundless Edge crits on every Volley arrow, Specter Waltz for speed.',
    ['boundless_edge', 'specter_waltz', 'leech_blade', 'hunters_recurve', 'null_mantle', 'warded_bracer']),
  boss('kesh', 10, 'Boundless Orb crits on skills, Echoing Lantern for haste and MR.',
    ['boundless_orb', 'echoing_lantern', 'wailing_mask', 'agility_cloak', 'agility_cloak', 'primer_tome']),

  // ---- Round 15: Tyrants (their Legendary and a full bag of Epics) ----
  boss('brakka', 15, 'Berserker\'s Heart, Fallen King\'s Edge lifesteal and a Frostcore Aegis wall.',
    ['berserkers_heart', 'fallen_kings_edge', 'colossus_maul', 'frostcore_aegis', 'wailing_mask', 'warded_bracer']),
  boss('lyra', 15, 'Starcaller\'s Galaxy, Hollowvoid Rod and Echoing Lantern: the full mage.',
    ['starcallers_galaxy', 'hollowvoid_rod', 'echoing_lantern', 'natures_bulwark', 'wailing_mask', 'ogre_sash']),
  boss('pebble', 15, 'Worldspine Core and three HP Epics: the mountain at full size.',
    ['worldspine_core', 'colossus_maul', 'mountainheart', 'natures_bulwark', 'giants_belt', 'garnet_shard']),
  boss('wren', 15, 'Trapper\'s Snarebow, Boundless Edge and Specter Waltz: crit arrows everywhere.',
    ['trappers_snarebow', 'boundless_edge', 'specter_waltz', 'fallen_kings_edge', 'null_mantle', 'chain_hauberk']),
  boss('kesh', 15, 'Nightfall Kris, Wizard\'s Overhat and Frostwaltz Fan: skills that crit for double.',
    ['nightfall_kris', 'wizards_overhat', 'frostwaltz_fan', 'gloomfire_staff', 'wraith_cowl', 'garnet_shard']),
];
