/**
 * Gauntlet bosses: a champion board (Gatekeeper) at round 5, and a unique boss with its own kit at rounds 10 and 15
 * (Roger, Dec 3). Each day one boss per round is picked (see game/gauntlet.ts), the same for everyone.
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
  /** Shown before the champion's name, e.g. "Gatekeeper Brakka" (empty for unique bosses). */
  title: string;
  /** One line on how the board plays, for the scouting popup. */
  plan: string;
  items: string[];
}

export const BOSS_TITLES: Record<5 | 10 | 15, string> = { 5: 'Gatekeeper', 10: 'Warlord', 15: 'Tyrant' };

const unique = (championId: string, round: 10 | 15, plan: string, items: string[]): BossDef => ({
  id: `${championId}-${round}`, championId, round, title: '', plan, items,
});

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


  // ---- Rounds 10 and 15: unique bosses (Roger, Dec 3), see data/bossChampions.ts. Their boards are small: the kit is the threat. ----
  unique('morwen', 10, 'Smash her phylactery early or she gets back up at half HP. Her skeleton chases you, so keep moving.',
    ['hollowvoid_rod', 'wraith_cowl', 'runic_codex']),
  unique('colossus', 10, 'Massive armor and MR that fall off plate by plate: armor pen and magic pen pay off, and it speeds up at half HP.',
    ['colossus_maul', 'giants_belt', 'ga_sword']),
  unique('vyraxis', 15, 'At half HP she flies up and rains fire: bring HP and sustain for the second half, and do not stand in the flames.',
    ['crimson_drinker', 'sorrowveil', 'gloomfire_staff', 'bramble_mail']),
  unique('hollowking', 15, 'He copies half your item stats, so raw stat stacking helps him too: effects, pen and lifesteal beat him.',
    ['fallen_kings_edge', 'spirit_mantle', 'chain_hauberk']),
];
