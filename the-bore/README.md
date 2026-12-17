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
| Prestige | A Depth Reset from layer 15 gives Core shards: `((deepest-10)/2)^1.3 + 2 per Warden`. Ten perks include Core Might, Deep Greed, Thrift, Mod memory, Express shaft and Night shift (offline earnings) |

Design references:
- Idle Breakout: ball archetypes, and skill points from first boss kills.
- BALL x PIT: fusions gated on level 3.
- The Game Developer "Math of Idle Games" series: exponential costs against linear stats with milestones, and fractional-exponent prestige.
- Jonasson and Purho, "Juice it or Lose it": hit-stop, shake, squash and trails.

Debug: `window.__bore` exposes the game context.
