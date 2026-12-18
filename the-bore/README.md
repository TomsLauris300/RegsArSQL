# The Bore

A first-person, PS1-style block breaker crossed with a mining tycoon. You fire balls down an endless mine tunnel and break walls of blocks. Collect what drops, refine it, sell it, upgrade, automate, then go deeper.

`npm install && npm run build` writes one self-contained `dist/index.html` with three.js inlined. `npm run dev` rebuilds on save.

## Ball physics

Collision is continuous (swept), not overlap-based (`src/balls.js`):

- Each frame a ball moves in a straight line. The sweep finds the earliest time of impact against:
  - world planes;
  - the solid boxes around the tunnel mouth;
  - camp buildings;
  - every block, expanded by the ball radius (a Minkowski sum).
- The ball moves exactly to the contact point and reflects with `v' = v - 2(v·n)n`. Only the normal component flips, so the angle out equals the angle in. It then continues with the time left in the frame.
- A ball can bounce up to 12 times per frame and can't tunnel through anything. The test suite checks this with 400 m/s balls.
- Pierce, Railgun and Overpenetration let a ball keep going through a block. The block goes into an ignore set until the ball's next wall bounce.
- Aim:
  - The crosshair ray is swept first, and the ball is fired from the muzzle at that exact point.
  - The spread is a uniform cone whose size comes from Accuracy, plus bloom while the trigger is held (reduced by Stabilizer). The crosshair ring shows the live cone.
- Feedback:
  - Trails bend exactly at bounce points.
  - The ball squashes along the contact normal, and impact rings appear on contact.
  - Blocks wobble in the ball's direction.
  - Each wall bounce of the same ball plays a pitch one step higher.
  - Crits trigger hit-stop.
- Caroms: live balls collide elastically with each other. Mass scales with volume, and speed is exchanged along the contact normal, so energy is conserved. Each carom charges both balls with +25% damage for their next block, up to 4 stacks.
- Charge shot (Slug): from level 8, hold right mouse (LT) and release. Damage grows with the square of the charge; a full charge pierces. The crosshair tightens as it charges. The Slug chamber upgrade makes it stronger and faster.

## Systems

| Area | What's there |
|---|---|
| Launcher | Damage (x2 every 10 levels), fire rate, muzzle velocity, accuracy, stabilizer, magazine, multishot, crit chance, crit damage |
| Ballistics | Caliber, rubber core (bounces), momentum (speed per bounce), ricochet (damage per wall bounce, rewards bank shots), overpenetration, impact shock |
| Ball Lab | 13 mods: Rubber, Chain, Blast, Pierce, Split, Drill, Frost, Acid, Seeker, Heavy, Midas, Echo (bounces spawn echo balls) and Quake (bounces shake the wall). 23 fusions unlock when two matching mods reach Lv 3. A third slot can run three fusions at once |
| Blocks | Stone, ore, geode, gold, armored, TNT, capsule, keystone, mirror, magma (regrows), ward stone (shields neighbours), fossil (relics), bumper (pinball kick), prism (splits balls), vault (gold strongbox), spore pod (acid burst), void shard (swallows balls) and gravity well (bends passing balls toward it; Sunken Ruins, Void Seam and every deep cycle). There are seven strata, and a Warden every 10 layers |
| Economy | Raw drops are refined into bars, lenses and ingots. Market prices drift, and dumping lowers them. Contracts pay extra. The broker auto-sells, and its later levels wait for good prices |
| Automation | Collector drones, Bore turrets (fire your recipe), refinery coils and yield |
| Containment field | An amber force field 1.6 m in front of the current wall. Balls rattle between the field and the bricks, but can't fly through holes to break deeper layers early |
| Prestige | A Depth Reset from layer 15 gives Core shards: `((deepest-10)/2)^1.3 x 1.02^(deepest-15) + 2 per Warden`, so the best rate sits at the natural wall. Perks include Core Might (x1.2 damage per level), Deep Greed, Thrift, Mod memory, Express shaft and Night shift (offline earnings), plus mechanic perks: Tunneler (burrow through filler), Vein Sight (thicker veins) and Seam Charges (filler blows up) |
| Foreman's Orders | A chain of 43 hand-written objectives that teaches every system in order, then endless generated orders. There is always one visible goal in the HUD. Rewards are credits (scaled to your income), lenses, shards and relics. An order can be skipped after 10 minutes |
| Tunnel events | About every 1.5–2.5 minutes while you dig: Gold Rush, Vault Gremlin, Tremor, Power Surge, Crystal Rain, Blackout (lamps die, +30% crit) or Meteor Strike (a glowing meteor to pound for ore and ingots). The Vault Gremlin is a moving target that balls collide with properly; hit it 8 times to catch it |
| Wardens | Each stratum has its own boss: Stone (armor shell), Molten (fast regen, magma shell), Prism (mirrors and wards), Ancient (immune shield every 9 s), Glacier (blizzards slow balls), Spore Mother (heals from pods) and Void (shell swallows balls) |
| Abilities | **F** Barrage (from level 5) fires a fan of 12+ balls. **R** Shockwave (from level 15) hits the whole wall. Research can shorten both cooldowns |
| Ascension | The second prestige layer. After two Depth Resets, break layer 60 in one run to earn Void Essence (paid for progress and for shards earned since the last ascension). Spend it on a 12-node Reforge chart: x2 damage per level, x2 value per level, head starts, automation that survives resets, a higher mod cap, companion slots, and The Singular Bore capstone. Ascending wipes shards and perks |
| Warden Boons | Every Warden kill opens a draft: pick 1 of 3 run-only boons (keys 1–3, X to reroll). There are 22 boons across common, rare and epic, such as Whetstone, Twin Barrel, Arc Coil, Glass Cannon, Hydra and Blood Frenzy. They stack and reset with a Depth Reset. The Oracle Core ascension node adds choices and rerolls |
| Elite walls | 20% of layers from layer 6 on roll an affix: Reinforced (2.5x HP, double loot), Gilded, Volatile (blocks blow up), Bounty (pays 90 s of income), Charged (capsules) or Ancient (fossils, relic roll). The blocks glow and the HUD names the affix |
| Camp labels | Each station floats a label with its live state: the refinery queue and ETA, how many upgrades you can afford, and research progress |
| Music | A procedural chiptune sequencer. Each stratum has its own mode and root. Intensity follows Wardens, events and combos: drums come in, the tempo rises and the filter opens. **N** toggles it |
| Pressure | After three Depth Resets, choose handicaps for the next run (Dense Rock, Lean Veins, Wrathful Wardens, Thin Magazine and more) for up to +162% Core shards |
| Block mastery | Each block type earns stars at 100/1k/10k/100k breaks. Each star gives +1% damage and value (shown in the Codex) |
| Deep cycles | Past layer 70 the strata repeat as The Quarry II, Magma Veins II and so on, with a redder cast and Elder Wardens that regenerate faster |
| Settings | In the pause menu: mouse sensitivity, FOV, sound and music volume, render lines (180–480p), screen shake and invert Y |
| Touch | On phones and tablets: a floating stick on the left 40%, drag anywhere else to look, FIRE (with auto-fire whenever the crosshair is on a block), CHARGE, USE and JUMP, plus a top row for the workshop, caches, Barrage, Shockwave and pause that only shows what is unlocked. Tap the prompt to use a station, tap the XP bar for Talents, tap a mod slot to cycle or open the Ball Lab; drags that start on them still look or move. First-play coach marks, fullscreen with landscape lock, a turn-sideways screen in portrait, safe-area insets for notches, vibration on big moments, and touch wording in every hint. Menus keep their header and tabs fixed and scroll the body. Leaving the app pauses and mutes; coming back pays the night shift. Render lines drop automatically if the frame rate sinks, and a 30 fps cap saves battery |
| Overdrive | The endless credit sink, unlocked at layer 25 or after a Depth Reset: +6% damage per level, compounding |
| Controller | Gamepad support: left stick moves, right stick looks, RT fires, A jumps, X uses a station, Y opens the workshop, LB/RB fire abilities, the D-pad swaps slot B, and Start pauses. In a boon draft, X/A/B pick and Y rerolls |
| Foreman's Journal | 15 log pages found on reaching each stratum, on each Warden's first kill and on ascending. Together they tell a short mystery about what the Bore is digging toward. Read them in the Codex |
| Daily Dig | Each calendar day brings one world modifier (Golden Hour, Glass Cannon, Gremlin Season, …) and one daily goal. A streak of finished days pays lenses and shards, plus an epic relic every 7th day |
| Run report | After every Depth Reset or Ascension, a summary card shows the run's numbers plus speed records to each 10th layer |
| Core Caches | Iron, Silver and Core caches drop from Wardens, elite walls, meteors, gremlins, the Daily Dig, the Dig Pass and expeditions. Press **C** to open: three reels spin and land on credits (scaled to your income), refined goods, XP, relics, Core shards or a jackpot. "Open all" opens the whole stack at once |
| Dig Pass | A weekly 30-tier track that resets every Monday. Pass XP comes from minutes of active digging, orders, Wardens, elite walls, events and the Daily Dig. Every tier pays caches; tier 30 adds 5 shards |
| Expeditions | Send an idle companion away for 15 min, 1 h or 4 h (real time, also while the game is closed). It comes back with caches; higher companion levels bring bonus caches |
| Ball trails | 10 cosmetic trails (Ember, Comet, Hoarfrost, Glitch, Spectrum, Bullion, Regalia, Event Horizon, Sovereign) unlocked by long-term milestones and equipped in the Ball Lab |
| Save codes | The pause menu can copy the whole save as a text code and load one back, to move a save between browsers |
| Damage meter | The Codex shows each damage source's share over roughly the last minute (direct, chain, blast, TNT, acid, turrets, companions and more) |


## The solid mine

Each layer is a 3-deep voxel slab (`src/layers.js`). Veins of ore, crystal, gold and special blocks run through filler (dirt, gravel, loose rock), so you bore through solid rock rather than flat walls.

- Only exposed blocks are drawn. They are instanced per type and stratum (`src/mine.js`), so the whole mine costs about 6–8 draw calls.
- Collision is a rounded swept sphere against the voxel grid (`src/collide.js`), with face, edge and corner normals and 0.45 m substeps. `node tools/collide-test.mjs` fuzzes it against dense grids at 5–400 m/s.
- Balls burrow through a few filler blocks before bouncing.

## Prestige ladder

Workshop > Deep Core, Ascension, Core Breach and Monument. Each tier has its own currency, shop and colour, and shows what carries over and what resets before you confirm.

1. **Depth Reset** pays Core shards.
2. **Ascension** pays Void Essence for the Reforge chart. The first one takes two Depth Resets, later ones take one.
3. **Core Breach** (layer 100 after two Ascensions) pays Embers for the Ember Forge. Its nodes are mechanics: Twin Bore, auto-Ascension, Rekindle, Stoke, Deep Time and the Second Sun. A Breach keeps a quarter of the Reforge chart.

**Legacy Marks** are paid by every prestige and are never reset. They buy Monument upgrades, including Old Hands (start-of-run levels) and Standing Orders (the Foreman from minute one).

Auto-prestige (Echo Protocol, Eternal Return) fires when a run stalls: no new layer for a minute, or fewer than 2 layers in 5 minutes. It holds while a higher tier is ready.

## The Works

Workshop > Works, and the Grotto Garden and Fabricator stations in camp (`src/works.js`, `src/works-ui.js`, `src/works-view.js`).

- **Rare finds and seeds** come out of the rock and ride the tailings belt home, so they don't fill the sack:
  - soil from filler;
  - fossils from loose rock and stone;
  - geodes from crystal;
  - star iron from gold and ember;
  - amber from magma;
  - void pearls from void, well and rift blocks;
  - four kinds of seed.
- **Grotto Garden:** beds grow Rootmoss, Glowcaps, Firepetals and Fernglass in real time, including while you're away. Seeds come back at harvest, and compost doubles growth.
- **Fabricator:** a job queue, with one or more assembly lines working from the front of it. It turns bars, lenses, ingots, scrap, crops and finds into:
  - parts: alloy plates, focus coils, drill bits and catalysts;
  - consumables: rations, fuel cells and flux;
  - geode cracks, which pay lenses and sometimes a void pearl.
- **Uses:**
  - Works upgrades: garden beds, grow lamps, drip irrigation, gears, assembly lines, the seam scanner, Refinery coils II, the Star drill and the plated sack.
  - Rations feed the crew, so companions work 2 levels higher.
  - Fuel cells run Overdrive (refinery x3).
  - Flux gives +50% refined output.
  - Catalysts, fossils and pearls awaken companions past their level cap.
- **Stores:** every item sells at a live price, from the Works tab or the Exchange. Dumping dents the price. Bulk and broker sales hold back the Fabricator's reserve.
- **Logistics:**
  - Harvest drone: harvests and replants.
  - Auto-composter.
  - Fabricator autoloader: crafts to stock targets.
  - Works brokers: sell rules per item.
  - Crew feeder.
  - Furnace stoker: burns fuel and flux while the refinery is busy.
  - Dispatch board: auto-expeditions.
  - Contract clerk.
  - Cache cracker.
  - Lab scheduler.
- **Across prestige:** the Works survive Depth Resets and Ascensions. A Core Breach melts the machines but keeps the beds, stores and seeds.

## Effects

Effects are batched (`src/batch.js`, `src/debris.js`, `src/fx.js`). Ball cores, drops, particles, rings, decals, trails and debris cubes cost about 4 draw calls in total, with budgets that shrink on phones.

- **Per-material feedback:** dust, sparks, shards, splashing blobs or glints, plus crack decals.
- **Big moments:** collapse waves, TNT rain, a Warden death chain, and a prestige cinematic for each tier.

## Meta progression

These systems all write into one modifier table, `computeMods()` in `src/mods.js`. Every other system reads from that table.

| System | What's there |
|---|---|
| XP and Talents (T) | Every block gives XP, and every level gives a talent point. There are four trees: Gunner, Demolition, Prospector and Engineer, with 8 talents each across 5 tiers. A tier unlocks after 4 points are spent in that tree, and the capstones need 16: Deadeye, Chain Reaction, Mother Lode and Overseer. Talents reset with a Depth Reset; a manual respec costs credits |
| Research Lab | 25 timed projects in a tree, paid in credits plus refined goods. They keep running while you're away and survive Depth Resets. Highlights: Ore Chute and Pneumatic Line (send the sack without walking), Foreman (auto-buys upgrades), Fusion Reactor (fusions at Lv 2), Excavator, Talent Matrix, Quantum Lab, companion unlocks |
| Companions | Sparky zaps blocks, the Mole gnaws the bottom row, the Magpie fetches drops and the Hauler carries full sacks to the refinery. Each trains to Lv 10 (Awakening in the Works lifts the cap by up to 5), and Pack Tactics lets more of them follow you |
| Relics | 16 relics across common, rare, epic and legendary. Fossil blocks drop them, and Wardens drop epic or better. Duplicates level a relic up at 1, 3, 6 and 10 copies |
| Milestones | Tiered achievements, each worth +2% damage and +2% value, so long-term goals always pay something |
| Moments | Frenzy (every 50 combo: 6 s of extra fire rate and damage), rich veins (14% of layers), and Mother Lode jackpots |

## Balance bots

`NODE_PATH=$(npm root -g) node tools/bot.cjs [minutes] [greedy,damage,idle] [--chaos]` loads the built page in headless Chromium and plays it.

- Time runs fast: an hour of play takes about 10 s.
- Each strategy has its own buying policy. The bots aim, collect drops, walk home, sell, take contracts, spend talents and research, and reset when progress stalls.
- `--chaos` adds 60 s of random keys and clicks.
- Milestone times and any page errors go to `reports/bots.json` (or `BOT_OUT`). `node tools/pacing.cjs` summarises the time to each prestige tier.
- Other tools: `tools/collide-test.mjs` (collision fuzz), `tools/oldsave-test.cjs` (a pre-mine save must load) and `tools/smoke.cjs` (plays the rendered game on phone and desktop viewports: ride, fire, unload, every shop tab, the Works, the stations, a prestige; fails on any page error, since the bots run without rendering).

What the bots found:
- A soft-lock at the first boss: balls broke layers behind the front layer.
- Runaway compounding ricochet.
- Chain and blast dealing about 80% of all damage.

Later runs also caught:
- A crash in the new boss code.
- A Shockwave crash when it cleared the whole wall.
- Lone Ball trial bypassed by Multiball and Barrage, ascension double-counting lifetime shards, and an instant endless combo order (found by an independent review agent).
- A refinery queue that grew to tens of thousands of items, because refining didn't scale with depth.

The tuning in `config.js` came out of these runs: `hpScale = 1.24^n × 1.9^stratum`, `valueScale = 1.09^n`, additive ricochet, and a 2× combo cap. Current bot pacing (humans will be slower):
- First Warden at about 6–9 min.
- Layer 20 at about 8–11 min.
- First Depth Reset at about 20–28 min.
- Second Depth Reset at about 35–42 min.
- First Ascension at about 58–62 min (it now needs two Depth Resets first).

Design references:
- Idle Breakout: ball archetypes, and skill points from first boss kills.
- BALL x PIT: fusions gated on level 3.
- The Game Developer "Math of Idle Games" series: exponential costs against linear stats with milestones, and fractional-exponent prestige.
- Diablo, Path of Exile and Vampire Survivors: gated talent tiers, capstones and relic rarity.
- Melvor and Cookie Clicker: timed research that runs offline, and achievements that pay a stat bonus.
- Jonasson and Purho, "Juice it or Lose it": hit-stop, shake, squash and trails.

Debug: `window.__bore` exposes the game context.
