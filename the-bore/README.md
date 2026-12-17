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

## Systems

| Area | What's there |
|---|---|
| Launcher | Damage (x2 every 10 levels), fire rate, muzzle velocity, accuracy, stabilizer, magazine, multishot, crit chance, crit damage |
| Ballistics | Caliber, rubber core (bounces), momentum (speed per bounce), ricochet (damage per wall bounce, rewards bank shots), overpenetration, impact shock |
| Ball Lab | 11 mods: Rubber, Chain, Blast, Pierce, Split, Drill, Frost, Acid, Seeker, Heavy, Midas. 14 fusions unlock when two matching mods reach Lv 3. A third slot can run three fusions at once |
| Blocks | Stone, ore, geode, gold, armored, TNT, capsule, keystone, mirror, magma (regrows), ward stone (shields neighbours), fossil (relics). A Warden boss every 10 layers rebuilds its shell at 66% and 33% |
| Economy | Raw drops are refined into bars, lenses and ingots. Market prices drift, and dumping lowers them. Contracts pay extra. The broker auto-sells, and its later levels wait for good prices |
| Automation | Collector drones, Bore turrets (fire your recipe), refinery coils and yield |
| Containment field | An amber force field 1.6 m in front of the current wall. Balls rattle between the field and the bricks, but can't fly through holes to break deeper layers early |
| Prestige | A Depth Reset from layer 15 gives Core shards: `((deepest-10)/2)^1.3 + 2 per Warden`. Ten perks include Core Might, Deep Greed, Thrift, Mod memory, Express shaft and Night shift (offline earnings) |


## Meta progression

These systems all write into one modifier table, `computeMods()` in `src/mods.js`. Every other system reads from that table.

| System | What's there |
|---|---|
| XP and Talents (T) | Every block gives XP, and every level gives a talent point. There are four trees: Gunner, Demolition, Prospector and Engineer, with 8 talents each across 5 tiers. A tier unlocks after 4 points are spent in that tree, and the capstones need 16: Deadeye, Chain Reaction, Mother Lode and Overseer. Talents reset with a Depth Reset; a manual respec costs credits |
| Research Lab | 25 timed projects in a tree, paid in credits plus refined goods. They keep running while you're away and survive Depth Resets. Highlights: Ore Chute and Pneumatic Line (send the sack without walking), Foreman (auto-buys upgrades), Fusion Reactor (fusions at Lv 2), Excavator, Talent Matrix, Quantum Lab, companion unlocks |
| Companions | Sparky zaps blocks, the Mole gnaws the bottom row, the Magpie fetches drops and the Hauler carries full sacks to the refinery. Each trains to Lv 10, and Pack Tactics lets more of them follow you |
| Relics | 16 relics across common, rare, epic and legendary. Fossil blocks drop them, and Wardens drop epic or better. Duplicates level a relic up at 1, 3, 6 and 10 copies |
| Milestones | Tiered achievements, each worth +2% damage and +2% value, so long-term goals always pay something |
| Moments | Frenzy (every 50 combo: 6 s of extra fire rate and damage), rich veins (14% of layers), and Mother Lode jackpots |

## Balance bots

`NODE_PATH=$(npm root -g) node tools/bot.cjs [minutes] [greedy,damage,idle] [--chaos]` loads the built page in headless Chromium and plays it.

- Time runs fast: an hour of play takes about 10 s.
- Each strategy has its own buying policy. The bots aim, collect drops, walk home, sell, take contracts, spend talents and research, and reset when progress stalls.
- `--chaos` adds 60 s of random keys and clicks.
- Milestone times and any page errors go to `reports/bots.json`.

What the bots found:
- A soft-lock at the first boss: balls broke layers behind the front layer.
- Runaway compounding ricochet.
- Chain and blast dealing about 80% of all damage.

Each finding led to the tuning in `config.js`: `hpScale = 1.24^n × 1.6^stratum`, additive ricochet, and a 2× combo cap. Current pacing:
- First Warden at about 9–13 min.
- Layer 20 at about 11–16 min.
- First Depth Reset at about 21–25 min.
- Each later run goes deeper than the last.

Design references:
- Idle Breakout: ball archetypes, and skill points from first boss kills.
- BALL x PIT: fusions gated on level 3.
- The Game Developer "Math of Idle Games" series: exponential costs against linear stats with milestones, and fractional-exponent prestige.
- Diablo, Path of Exile and Vampire Survivors: gated talent tiers, capstones and relic rarity.
- Melvor and Cookie Clicker: timed research that runs offline, and achievements that pay a stat bonus.
- Jonasson and Purho, "Juice it or Lose it": hit-stop, shake, squash and trails.

Debug: `window.__bore` exposes the game context.
