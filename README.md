# Backpack Battler: core prototype (v0.1)

Phase 1 of the roadmap in the design doc: a playable loop with one champion, 15 items and bot opponents.

## What's in it

- **Brakka, the Ironhide**, the tank champion: armor items give 20% more armor and magic resist, and Ironclad Challenge taunts the enemy (it charges in and can only basic attack) while Brakka gains a shield and Thorns.
- **Champions fight, items give stats** (League-style): items add HP, attack damage (AD), ability power (AP), attack speed, armor, magic resist, crit, lifesteal, regen, starting mana and mana regen. The champion basic-attacks with AD and casts two skills in turn. A skill fires only when there is enough mana and it is off its own cooldown. Mana starts at the champion's flat mana (plus items) and regenerates every second.
- **Consumables** (Potion and Food items: Apple, Healing Draught, Stamina Tonic) are used up by the fight: after each fight they are removed from the backpack. Items in storage are kept.
  - **Shield Bash** (30 mana, 5 s cooldown): 6 + 60% AD + 15% armor physical damage, stun 0.5 s.
  - **Seismic Slam** (40 mana, 7 s cooldown): 8 + 100% AP + 15% magic resist magic damage, enemy attacks 25% slower for 3 s.
- **Lyra Vex, the Starcaller**, the mage: picked on the menu. Long range (240 vs Brakka's 130), 115 HP +8/round, AP from items +15%.
  - Basic attacks are homing star bolts: AD + 10% AP magic damage.
  - **Arcane Lance** (Q, 40 mana, 5 s cooldown): a projectile, 14 + 25% AP magic damage.
  - **Repulse** (W, 30 mana, 6 s cooldown, range 140): a blast, 5 + 15% AP magic damage, 0.25 s stun, knocks the enemy away.
  - **Starfall** (R, at 8 s): 5 homing stars over 2 s, each 3 + 8% AP magic damage.
  - Starts with Primer Tome and Garnet Shard. Shops only offer neutral items and your own champion's items. Bots play a random champion.
  - `npx vite-node scripts/matchups.ts` prints Lyra vs Brakka win rates and fight lengths by round.
- **Pebble, the Rising Mountain**, the growing juggernaut: starts as the smallest ball (radius 22) and grows all fight. 82 HP +5/round. Starts with Garnet Shard + Glimmering Mote in the standard 4x3 Backpack like everyone else (no recipe between them, so no instant War Hammer). Basic attack: a boulder on a chain orbits him at 120 reach past his body (1.1 turns/s at base attack speed, faster with attack speed) and hits once per pass for magic damage (AD); the boulder and reach grow with Growth. No reach ring. Growth cap: 4 stacks in round 1, +1.2 per round, up to 15.
  - **Growth** (passive): +1 stack per skill, +5 per ultimate, up to 15. Each stack: 7% bigger, +2% max HP (healed), +3.5% AD, 1.5% slower. Bigger Pebble is pushed back less.
  - **Rockfist** (Q, 25 mana, 4 s cooldown): 4 + 60% AD + 3% max HP physical damage.
  - **Stonewall** (W, 35 mana, 6 s cooldown, range 240): slams for 3 + 50% AD + 3% max HP magic (attacks 20% slower 2 s) and drops a boulder (radius 30, +5% per Growth stack) in front of Pebble toward the enemy, kept a ball-wide lane from every wall. Pebble bounces off it freely; it stays until it blocks one enemy projectile or the enemy bounces off it (1 + 3% Pebble max HP magic). Max 2. `npx vite-node scripts/stonewall.ts` prints boulders, blocks and bounces per fight.
  - **Landslide** (R, 70 charge): +5 Growth, +20% extra size on top (up to +80% a fight), heal 10% max HP, slam for 4 + 5% max HP physical if the enemy is within 160.
  - Items: **Seedstone** (Common 1x1, +20 HP, start with 1 Growth) builds with **Ogre's Sash** into **Mountainheart** (Epic 2x3, +75 HP, start with 2 Growth, each stack gives 50% more HP).
- **HP items** for everyone (League's Ruby Crystal → Giant's Belt line): **Garnet Shard** (Common 1x1, +25 HP) and **Ogre's Sash** (Rare 1x3, +70 HP).
  - `npx vite-node scripts/pebble.ts` prints Pebble's win rates, fight lengths and end-of-fight Growth by round.
- **35 items**: 7 neutral, Brakka's 8, a League-style tree (**H.A. Sword** and **Unnecessarily Big Staff** 2x4 bases, 6 components, 7 finished 2x4 items) and 5 magic resist items. Plus the **Pouch** and **Satchel** bags.
- **Armor and magic resist work like League**: physical damage (basic attacks, Shield Bash) is multiplied by 100 / (100 + armor), magic damage (Seismic Slam) by 100 / (100 + magic resist). Every fighter starts with 10 of each. Shield is a separate flat pool that soaks damage after the reduction.
- **11 recipes** merge when the pair is adjacent at the start of a fight:

| Base | + Component | = Finished item (2x4) | League inspiration |
| --- | --- | --- | --- |
| H.A. Sword | Nimble Cloak | Boundless Edge (skills and ultimate can crit) | Infinity Edge |
| H.A. Sword | Leech Fang | Crimson Drinker (lifesteal, overheal shield) | Bloodthirster |
| H.A. Sword | Iron Plate | Angel's Bargain (revive once) | Guardian Angel |
| H.A. Sword | Hunter's Recurve | Leviathan Slayer (every 3rd hit deals bonus damage) | Kraken Slayer |
| Unnecessarily Big Staff | Sparkcaster Wand | Wizard's Overhat (+35% magic damage) | Rabadon's Deathcap |
| Unnecessarily Big Staff | Warded Bracer | Stillstone Hourglass (invulnerable at low HP) | Zhonya's Hourglass |
| Unnecessarily Big Staff | Dark Shard | Gloomfire Staff (+60% magic damage below 50% HP) | Shadowflame |
| Iron Plate | Spiked Shield | Thornweave Mail | |
| Iron Plate | Troll Hide | Titan's Girdle | |
| Wraith Cowl | Troll Hide | Spirit Mantle (MR, HP, regen) | Spirit Visage |
| Warding Cloak | Null Mantle | Nature's Bulwark (big MR, some armor) | Force of Nature |
| Garnet Shard | Wooden Sword | War Hammer (5-cell T: AD, HP, stun at most once per second) | |
| Ogre's Sash | War Hammer | Colossus Maul (bruiser: AD, HP, Crushing Blow for 2% of your max HP + stun every 2s) | Titanic Hydra / Sterak's |
- **A full run**: shop (5 offers, reroll, lock), a 9x6 board, storage, auto-battle, and 10 wins or 5 lives.
- **👑 Gauntlet** (second menu button, its own save slot; `src/game/gauntlet.ts`, bosses in `src/data/bosses.ts`): 15 rounds with 10 lives and a boss at rounds 5, 10 and 15.
  - Round 5 is a Gatekeeper: a champion's signature board. Rounds 10 and 15 are unique bosses with their own kits (`src/data/bossChampions.ts`, never playable): Morwen the Lich (revives at half HP unless you smash her phylactery; summons a skeleton) or the Clockwork Colossus (armor plates that fall off as it loses HP) at round 10, Vyraxis the Ember Dragon (takes flight at half HP, then rains fireballs that leave burning ground) or the Hollow King (copies half your item stats) at round 15. Each has a 50% HP phase. Each UTC day picks one boss per round, the same for everyone; a run keeps the bosses of the day it started.
  - Losing to a boss costs 2 lives (other fights 1). Beating one offers a pick of 1 of 3 Epics that suit your champion, or 2 free Satchels. "Decide later" keeps the reward in the shop.
  - Boons for lives (`bossBoons`): reaching a boss with 6+ lives starts the fight with a 10% max HP shield, 8+ also half the ultimate charged, 10 also +15% damage.
  - Spoils after every fight (`spoilsFor` / `claimSpoils` in `run.ts`): pick 1 of 3 items of the round's tier (by the fight just played: 1-4 Common, 5 Rare, 6-9 Common, 10 Epic, 11-14 Rare), or gold worth 1 less than that tier's price. That tier's price comes out of the round's income, so taking the gold ends 1 below normal income. Unpicked spoils turn into the gold when the next fight starts.
  - Damage Switcher (`switch_potion`, Gauntlet only via `gauntletOnly`): a 4-gold consumable potion; for the fight it is in your bag, your physical damage hits as magic and your magic as physical (Thorns unchanged). Made for armored or MR-heavy bosses.
  - Scouting: between bosses the shop shows the opponent pool (like normal runs) plus a small next-boss tile; on boss rounds the boss card with your boons. Tap either for the boss's board, kit and items. The menu shows today's three.
  - Rounds in between are ghost fights from a separate Gauntlet pool: Gauntlet runs are recorded like normal ones (`GhostRun.mode = 'gauntlet'`, in Supabase inside `data`) but only ever meet other Gauntlet runs, with bots filling empty slots. Supabase's `won` column means "beat the round 15 boss" for them; filter `data->>'mode'` to separate the modes in SQL.
  - Boards are packed from item lists. `npx vite-node scripts/gauntlet.ts` prints player win rates vs every boss; `scripts/gauntlet-tune.ts` hill-climbs a boss's item list toward the target; `scripts/gauntlet-search.ts` searches strong simulated boards for ideas.
- **Async PvP ghosts** (Backpack Battles style, `src/game/ghosts.ts`): every fight records your whole board (champion, bags, item positions and rotations, round, wins, lives, result) into a ghost run. Later players at the same round fight a recorded board from another run, drawn from a pool of 6 slots per round: the 6 ghosts with the closest record, with bots filling any empty slots. With one ghost you meet it about 1 round in 6, so repeats happen but not every round, and never two rounds in a row (`POOL_SIZE` in ghosts.ts). In the published artifact the runs are pooled in the artifact's shared database (`ghostRuns/<runId>`, one doc per run), so everyone who plays it feeds the pool; elsewhere they stay in localStorage. Snapshots store item ids only: on load, items that no longer exist are dropped and items whose shape changed are re-placed or dropped, and the fight result says what was left out. The fight screen shows 👻 Player ghost or 🤖 Bot, and the menu shows the pool size.
- **Bot opponents** fill in when no ghost exists for a round. They spend about what a player would have earned by that round.
- **Deterministic combat**: the same boards and seed always give the same fight, so a server can verify results later.

## Controls

- Drag a shop card into your backpack, onto storage, or onto a recipe partner to buy it right there. Or tap a card to see it, then tap again (or press Buy). It goes straight into your backpack if there's room, otherwise into storage.
- Drag items between the backpack and storage. Drag onto the shop to sell.
- Tap an item to select it. It highlights the items next to it (adjacency effects). Tap it again to rotate.
- Bags go next to your backpack. You can move a bag only when it's empty.
- ✨ marks a recipe pair that's ready. Drag one part onto the other (from the backpack or storage) to combine them in the shop, or select one and press **Combine**; pairs left adjacent also merge when you fight.
- 📖 in the shop header opens the recipe list. Items you own are ticked. Selecting an item shows what it builds into or is made from.

## Develop

```bash
npm install
npm run dev        # local dev server with hot reload
npm test           # vitest: grid rules, combat sim, run flow
npm run build      # dist/index.html (one self-contained file) + dist/artifact.html
npx vite-node scripts/balance.ts   # balance report (N=400 fights per row by default; set N=100 for a quick run)
npx vite-node scripts/recommend.ts # recommended builds: win-rate gain per stat bundle and finished item, per champion (feeds src/data/recommended.ts)
```

## Host it online (GitHub Pages + Supabase)

The hosted game pools every player's ghost runs in Supabase, so you can analyze them with SQL.
Without Supabase settings the game still works and keeps runs on each device. The claude.ai
artifact build keeps using the artifact's shared database.

1. **Create the Supabase project** at supabase.com (free tier is fine).
2. **Create the table**: SQL Editor > New query > paste `supabase/migrations/0001_ghost_runs.sql` > Run.
   It creates `ghost_runs` (one row per run: `champion`, `build`, `rounds_played`, `last_round`,
   `wins`, `lives`, `done`, `won`, timestamps, and the full run in `data`), the analytics views
   `ghost_rounds` (one row per fight) and `ghost_round_items` (one row per item per fight), and
   row-level security: anyone can read runs, a player can insert and update only their own,
   and nobody can delete through the API.
3. **Turn on anonymous sign-ins**: Authentication > Sign In / Providers > "Allow anonymous sign-ins".
   Each browser signs in once as an anonymous user; that id is the run's `owner_id`.
4. **Copy the keys**: Project Settings > API Keys. You need the project URL
   (`https://<ref>.supabase.co`) and the **publishable** key (`sb_publishable_...`, or the legacy
   `anon` key). Both are meant to be public. Never use the secret / service_role key here.
5. **GitHub**: in the repo, Settings > Secrets and variables > Actions > **Variables**, add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. Then Settings > Pages > Source: **GitHub Actions**.
6. **Push to `main`**. `.github/workflows/deploy.yml` runs the tests, builds, and publishes
   `dist/index.html` to `https://<user>.github.io/<repo>/`.

Local dev against Supabase: copy `.env.example` to `.env.local` and fill in the two values.

The browser console says which pool loaded (`[ghosts] supabase pool: N runs`). If Supabase is
unreachable or anonymous sign-in is off, the game falls back to localStorage and logs why.

Example queries are at the bottom of the migration file (win rate by champion and round,
items on winning boards, average final wins).

### Match-by-match analysis

Every fight is saved with its run (`data -> rounds -> <n> -> fight`): the opponent (recorded
player board or bot, its champion, its items, and for players its run id and record), fight
length, and both sides' HP left, damage split, armor/MR blocked, healing, shields, attacks, crits,
casts, stuns and ultimates, the same numbers as the Victory / Defeat screen.

- **SQL**: run `supabase/migrations/0002_ghost_matches.sql` once in the SQL Editor. It adds the
  view `ghost_matches`, one row per fight with all of that as columns. Example queries
  (champion vs champion, fight length by round, ghost vs bot) are at the bottom of the file.
  To save results as a spreadsheet, use Export > Download CSV under the query results.
- **CSV without SQL**: `npx vite-node scripts/export-matches.ts` writes `matches.csv` with the
  same columns (`-- --build <build>` to start from a build, `--out <file>` to rename it).

Fights recorded before match logging (Dec 2026) still get rows, with the match columns empty.

## Balance rule

Each item's value is measured as the win-rate gain it adds to a typical board. The target is
`price × 1.1 × (1 + 0.1 × (cells − 1)) × tier`, where tier is Common 1.0, Rare 1.1, Epic 1.3 and Legendary 1.4.
So bigger items must be stronger to justify their space, and combined or Legendary items are more efficient per gold.
The latest report is in `docs/balance-report.txt`.

## Code map

| Path | What it does |
| --- | --- |
| `src/data/` | Champions, items, bags, recipes, prices. Tune numbers here. |
| `src/game/grid.ts` | Placement, rotation, adjacency, recipe merges |
| `src/game/ghosts.ts`, `ghostStore.ts`, `supabaseStore.ts` | Ghost runs and where they're stored (artifact db, Supabase, localStorage) |
| `src/game/matchLog.ts` | Per-fight numbers saved with each round, and the match CSV export |
| `supabase/migrations/` | Supabase table, row-level security and analytics views |
| `src/game/run.ts` | Run state: shop, gold, buy/sell/move, fight, save/load |
| `src/game/bot.ts` | Bot boards for each round |
| `src/sim/combat.ts` | Deterministic battle sim (0.1 s ticks, 60 s cap, fatigue from 30 s) |
| `src/scenes/` | Phaser scenes: menu, shop/backpack, battle playback, run end |
| `src/art/itemArt.ts` | Placeholder item and bag art: one SVG per id, 100 units per cell, clipped to the item's cells. Rasterised to textures by `src/ui/artTextures.ts`; emoji is the fallback |
| `tests/` | Unit tests |

## Known gaps (next steps)

- Bots, not real players: async snapshots need a backend (roadmap phase 2).
- Emoji placeholders instead of flat 2D art.
- Brakka and Lyra are playable. Kesh and Wren come in the vertical slice. Lyra has no champion-specific items yet (she uses the neutral AP tree).
- Neighbour-based items (Whetstone, Dark Shard, Leech Fang, Hornbow, Titan's Girdle) are scored with 3/4 of their best-case neighbours.
- Cheap 3-gold items move only a few win-rate points, so their scores are noisy at N=300.
- Lucky Coin pays gold, which the report doesn't score.
