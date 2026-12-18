// All tunable game data lives here. Numbers follow idle-game conventions:
// exponential costs (base * growth^level), mostly linear stats with x2 milestones,
// and a sqrt-style prestige currency so resets stay worth it.

export const TUN = {
  halfW: 4,        // tunnel interior half width (m)
  h: 6,            // tunnel interior height
  cols: 8,
  rows: 6,
  depth: 3,        // cells deep per layer: the mine is a solid volume, layer after layer
  gap: 3,          // distance between layers (= depth: no empty space, you bore through rock)
  seg: 9,          // tunnel dressing segment length (ribs, lamps, signs)
  firstZ: -8,      // z of layer 1's front slice
  ahead: 2,        // layers generated beyond the front one
  collapseAt: 0.2, // layer collapses when this share of blocks is left
};

export const ARENA = { minX: -14, maxX: 14, minZ: 0, maxZ: 20, h: 12 };
export const BLOCK_HALF = 0.5;

export function layerZ(n) { return TUN.firstZ - (n - 1) * TUN.gap; }
// the layer whose rock fills depth z (z of a slice centre or anywhere inside it)
export function layerAt(z) { return Math.max(1, Math.floor((TUN.firstZ + 0.5 - z) / TUN.gap) + 1); }
// each stratum past the first is a wall: +90% hp on top of the per-layer curve
export function overdriveMul(l) { return Math.pow(1.06, l) * Math.pow(2, Math.floor(l / 25)); }
export function hpScale(n) { return Math.pow(1.24, n - 1) * Math.pow(1.9, Math.floor((n - 1) / 10)); }
// The mid-game climb. Past the first Warden every cheap workshop line, ball mod and AoE effect opens at
// once, so plain rock used to fall in seconds between Wardens (layers 10 -> 60 in ~6 minutes). Ordinary
// rock now thickens steeply from layer 10 to 30 (x62), eases 3% a layer to 60, then fades 8% a layer back
// onto the classic curve by ~layer 100, so the deep game and the prestige tiers keep their old tuning.
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
export function wallHump(n) {
  return Math.max(1, Math.pow(1.35, clampN(n - 10, 0, 10)) * Math.pow(1.12, clampN(n - 20, 0, 10))
    / Math.pow(1.03, clampN(n - 30, 0, 30)) / Math.pow(1.08, clampN(n - 60, 0, 60)));
}
// rock (and explosions sized to rock: TNT, seams, chain reactions) vs Wardens. Wardens take a softer share
// of the hump: they stay the gate of each stratum without making the rock behind them free.
export function blockScale(n) { return hpScale(n) * wallHump(n); }
export function wardenScale(n) { return hpScale(n) * Math.pow(wallHump(n), 0.6); }
// sale value keeps pace a little better in the deep cycles (past layer 70)
export function valueScale(n) { return Math.pow(1.09, n - 1) * (n > 70 ? Math.pow(1.03, n - 70) : 1); }
export function isBossLayer(n) { return n % 10 === 0; }

// ---------------------------------------------------------------- blocks
// hp is multiplied by hpScale(layer). drop: [resource, min, max]
export const BLOCKS = {
  stone:    { name: 'Stone',     hp: 6,  drop: ['scrap', 1, 2] },
  // filler: the rock you chew through between veins. Soft, nearly worthless, satisfying in bulk
  dirt:     { name: 'Dirt',      hp: 1.2, drop: null, filler: true },
  gravel:   { name: 'Gravel',    hp: 2,  drop: ['scrap', 1, 1], dropChance: 0.25, filler: true },
  rubble:   { name: 'Loose rock',hp: 3,  drop: ['scrap', 1, 1], dropChance: 0.5, filler: true },
  ore:      { name: 'Ore vein',  hp: 10, drop: ['ore', 2, 3] },
  crystal:  { name: 'Geode',     hp: 16, drop: ['crystal', 1, 2] },
  gold:     { name: 'Gold seam', hp: 24, drop: ['gold', 1, 2] },
  armor:    { name: 'Armored',   hp: 26, drop: ['scrap', 3, 5], armor: true },
  tnt:      { name: 'TNT',       hp: 3,  drop: ['scrap', 1, 1], explode: true },
  capsule:  { name: 'Capsule',   hp: 5,  drop: null, capsule: true },
  lucky:    { name: 'Lucky stone', hp: 12, drop: ['gold', 1, 2], lucky: true },
  keystone: { name: 'Keystone',  hp: 22, drop: ['ore', 4, 6], keystone: true },
  mirror:   { name: 'Mirror',    hp: 14, drop: ['crystal', 1, 1], mirror: true },
  magma:    { name: 'Magma',     hp: 18, drop: ['ore', 1, 3], regrow: true },
  ward:     { name: 'Ward stone',hp: 20, drop: ['crystal', 2, 3], ward: true },
  relic:    { name: 'Fossil',    hp: 30, drop: ['relic', 1, 1] },
  bumper:   { name: 'Bumper',    hp: 12, drop: ['scrap', 1, 2], bumper: true },
  prism:    { name: 'Prism',     hp: 14, drop: ['crystal', 2, 3], prism: true },
  vault:    { name: 'Vault',     hp: 70, drop: ['gold', 5, 8], vault: true, armor: true },
  spore:    { name: 'Spore pod', hp: 10, drop: ['ore', 1, 2], spore: true },
  void:     { name: 'Void shard',hp: 16, drop: ['crystal', 3, 5], void: true },
  rift:     { name: 'Rift geode', hp: 28, drop: ['crystal', 3, 5], rift: true },
  ember:    { name: 'Ember ore',  hp: 20, drop: ['gold', 2, 3], ember: true },
  well:     { name: 'Gravity well', hp: 22, drop: ['crystal', 2, 4], well: true },
  warden:   { name: 'WARDEN',    hp: 900, drop: ['gold', 10, 14], boss: true, armor: true },
};
export const BLOCK_INFO = {
  stone: 'Plain rock. Drops scrap.',
  dirt: 'Soft filler. Balls burrow straight through it',
  gravel: 'Loose filler. Sometimes drops scrap',
  rubble: 'Loose rock filler. Often drops scrap',
  ore: 'Iron ore. Refines into bars',
  crystal: 'Geode. Refines into lenses',
  armor: 'Takes 25% damage unless pierced or blasted',
  mirror: 'Ball keeps its bounce and gains +25% damage',
  magma: 'Regrows health when left alone',
  ward: 'Shields its neighbours: they take half damage',
  relic: 'Drops a relic: +3% value forever',
  gold: 'Gold ore refines into ingots',
  keystone: 'Breaking it caves in the whole column',
  tnt: 'Explodes and chains',
  capsule: 'Drops a power-up',
  lucky: 'Jackpot! Gold fountain, triple power-up, a cache, a boost or an XP surge',
  bumper: 'Pinball bumper: kicks the ball faster, +35% ricochet, keeps the bounce',
  prism: 'Splits every full-size ball that hits it into two more',
  vault: 'Armored strongbox full of gold. Pays 3 lenses',
  spore: 'Bursts into acid that eats its neighbours',
  void: 'Swallows any ball that touches it. Drops rich crystal',
  well: 'Bends passing balls toward it: curve shots around armor. Drops crystal',
  rift: 'Rift geode (Reforge chart): each one adds Core shards to your next Depth Reset',
  ember: 'Ember ore (Ember Forge): bursts into fire and pays 5x gold',
  warden: 'Boss every 10 layers. Armored core, rebuilds its shell at 66% and 33%. First kill gives a Core shard',
};

// Every 10 layers a new stratum. Weights pick block types.
export const STRATA = [
  { name: 'The Quarry', rock: 0x5a4c3e, rock2: 0x4b4036, rib: 0x5a3a22, lamp: 0xffb347, fog: 0x15110d,
    stone: 0x7a6e62, w: { stone: 58, ore: 18, armor: 8, crystal: 4, tnt: 5, capsule: 3, lucky: 0.5, gold: 1, relic: 0.4 } },
  { name: 'Magma Veins', rock: 0x3a2620, rock2: 0x2a1d1a, rib: 0x26262a, lamp: 0xff6a2a, fog: 0x2a0b04,
    stone: 0x5e463c, w: { stone: 44, ore: 20, armor: 10, crystal: 4, tnt: 8, capsule: 3, lucky: 0.5, magma: 9, gold: 2, relic: 0.6 } },
  { name: 'Crystal Caves', rock: 0x2e2860, rock2: 0x241f50, rib: 0x6a66a8, lamp: 0x9ff4ff, fog: 0x0e0b26,
    stone: 0x5a5490, w: { stone: 40, ore: 12, armor: 10, crystal: 16, tnt: 5, capsule: 4, lucky: 0.5, mirror: 8, ward: 3, bumper: 3, gold: 2, relic: 0.8 } },
  { name: 'Sunken Ruins', rock: 0x3c4436, rock2: 0x2c3428, rib: 0x7a6a4a, lamp: 0xc8ff8a, fog: 0x0b120a,
    stone: 0x6a7262, w: { well: 3,  stone: 36, ore: 16, armor: 16, crystal: 8, tnt: 5, capsule: 4, lucky: 0.5, mirror: 4, ward: 6, magma: 3, gold: 4, relic: 1.5, prism: 3, vault: 1 } },
  { name: 'Frozen Abyss', rock: 0x2a3a48, rock2: 0x1e2c38, rib: 0x8ab0c8, lamp: 0xbfe8ff, fog: 0x0a1420,
    stone: 0x7a96aa, w: { stone: 34, ore: 12, armor: 12, crystal: 12, tnt: 4, capsule: 4, lucky: 0.5, mirror: 6, bumper: 8, prism: 5, gold: 3, relic: 1.5 } },
  { name: 'Fungal Hollows', rock: 0x30283a, rock2: 0x241e2c, rib: 0x6a4a7a, lamp: 0xd08aff, fog: 0x120a18,
    stone: 0x5e5068, w: { stone: 32, ore: 14, armor: 12, crystal: 8, tnt: 5, capsule: 4, lucky: 0.5, spore: 10, magma: 4, bumper: 4, vault: 2, gold: 4, relic: 1.8 } },
  { name: 'The Void Seam', rock: 0x16121e, rock2: 0x0e0b14, rib: 0x4a3a6a, lamp: 0x9a7aff, fog: 0x06040a,
    stone: 0x3a344a, w: { well: 5, stone: 28, ore: 12, armor: 16, crystal: 10, tnt: 5, capsule: 4, lucky: 0.5, void: 6, prism: 5, ward: 6, bumper: 4, vault: 3, gold: 5, relic: 2 } },
];
// Each stratum's Warden fights differently. shell: block type it rebuilds at 66% and 33%.
export const WARDENS = [
  { name: 'Stone Warden',   shell: 'armor',  tip: 'Rebuilds an armored shell. Blast, Pierce and Acid hit its core in full' , accent: 0xff3a2a, base: 0x2a1a1a },
  { name: 'Molten Warden',  shell: 'magma',  tip: 'Its shell regrows. It heals twice as fast when left alone: keep the pressure on', regen: 2 , accent: 0xffb020, base: 0x3a0e04 },
  { name: 'Prism Warden',   shell: 'mirror', tip: 'Mirrors and wards guard it. Mirrors add ricochet: bank your shots', ward: true , accent: 0xbfe8ff, base: 0x1a2430 },
  { name: 'Ancient Warden', hpMul: 0.65, shell: 'armor',  tip: 'Raises an immune shield every 9 s. Hold fire, then burst', shield: true , accent: 0xf0e0a0, base: 0x2a2418 },
  { name: 'Glacier Warden', shell: 'bumper', tip: 'Blizzards slow every ball. Bumpers in its shell kick them back to speed', blizzard: true , accent: 0x8fe8ff, base: 0x0e2230 },
  { name: 'Spore Mother',   hpMul: 0.55, shell: 'spore',  tip: 'Heals while spore pods touch it. Pop the pods: their acid eats the shell', spore: true , accent: 0xb8ff5a, base: 0x1a2a0e },
  { name: 'Void Warden',    shell: 'void',   tip: 'Void shards swallow balls. Pierce through with Railgun or Voidwalker', accent: 0xc07aff, base: 0x140a22 },
];
// Past the last stratum the Bore cycles: deeper cycles get a numeral, a redder cast, and Elder Wardens.
const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
const cyc = new Map();
function tint(c, k) { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, f = Math.min(0.5, 0.15 * k); return (Math.min(255, Math.round(r + (255 - r) * f * 0.4)) << 16) | (Math.round(g * (1 - f)) << 8) | Math.round(b * (1 - f)); }
export function deepCycle(n) { return Math.floor((n - 1) / (10 * STRATA.length)); }
export function stratumOf(n) {
  const i = Math.floor((n - 1) / 10) % STRATA.length, k = deepCycle(n), base = STRATA[i];
  if (!k) return base;
  const key = i + ':' + k; if (!cyc.has(key)) cyc.set(key, { ...base, name: base.name + (ROMAN[k + 1] || ' ' + (k + 1)), lamp: tint(base.lamp, k), fog: tint(base.fog, k), rib: tint(base.rib, k) });
  return cyc.get(key);
}
export function wardenOf(n) {
  const W = WARDENS[Math.floor((n - 1) / 10) % WARDENS.length], k = deepCycle(n);
  if (!k) return W;
  const key = 'w' + W.name + k; if (!cyc.has(key)) cyc.set(key, { ...W, name: (k > 1 ? 'Primeval ' : 'Elder ') + W.name, regen: (W.regen || 1) * (1 + 0.5 * k) });
  return cyc.get(key);
}

// ---------------------------------------------------------------- economy
export const RAW = ['scrap', 'ore', 'crystal', 'gold'];
export const GOODS = ['scrap', 'bar', 'lens', 'ingot'];
export const PRICES = { scrap: 1, bar: 6, lens: 22, ingot: 60 };
export const REFINE = { ore: 'bar', crystal: 'lens', gold: 'ingot' };
export const GOOD_NAME = { scrap: 'Scrap', bar: 'Iron bars', lens: 'Lenses', ingot: 'Gold ingots' };

// ---------------------------------------------------------------- ball mods
// Level 0 = locked. unlock: [credits, bars, lenses]
export const MODS = {
  bounce: { name: 'Springback', color: 0xffe08a, desc: l => `+${2 * l} bounces per ball, +${5 * l}% speed per wall bounce`, unlock: [40, 1, 0] },
  chain:  { name: 'Chain',   color: 0xbfefff, desc: l => `Lightning jumps to ${Math.min(1 + l, 6)} blocks for ${30 + 6 * l}% damage`, unlock: [60, 2, 0] },
  blast:  { name: 'Blast',   color: 0xff7a1a, desc: l => `Explodes on hit: ${(0.9 + 0.25 * l).toFixed(2)} m, ${40 + 10 * l}% damage`, unlock: [260, 14, 0] },
  pierce: { name: 'Pierce',  color: 0xe8e8ff, desc: l => `Passes through ${l} block${l > 1 ? 's' : ''}, ignores armor`, unlock: [420, 10, 4] },
  split:  { name: 'Split',   color: 0x9aff9a, desc: l => `First hit splits into ${Math.min(l + 1, 5)} mini balls`, unlock: [650, 20, 6] },
  drill:  { name: 'Prospector', color: 0xffb347, desc: l => `+${25 * l}% resources, +${20 * l}% damage vs ore and gold`, unlock: [900, 25, 10] },
  frost:  { name: 'Frost',   color: 0x8fd8ff, desc: l => `Freezes blocks ${(2 + 0.5 * l).toFixed(1)} s: frozen take +${20 + 10 * l}% damage`, unlock: [1300, 30, 12] },
  acid:   { name: 'Acid',    color: 0x9cff3a, desc: l => `Corrodes ${(1.5 + 0.5 * l).toFixed(1)}x damage over 3 s, spreads on kill`, unlock: [1800, 40, 16] },
  seeker: { name: 'Seeker',  color: 0xff6ad5, desc: l => `After a wall bounce, re-aims at a block ${Math.min(30 + 14 * l, 100)}% of the time`, unlock: [2600, 50, 20] },
  heavy:  { name: 'Heavy',   color: 0xb0b0b0, desc: l => `+${20 * l}% size, +${30 * l}% damage, -${8 * l}% speed`, unlock: [3500, 60, 26] },
  midas:  { name: 'Midas',   color: 0xffd700, desc: l => `${4 * l}% chance a broken block turns to gold, +${10 * l}% value`, unlock: [5000, 80, 34] },
  echo:   { name: 'Echo',    color: 0xc0a0ff, desc: l => `${15 + 7 * l}% of wall bounces spawn an echo ball (65% damage)`, unlock: [6500, 100, 40] },
  quake:  { name: 'Quake',   color: 0xd08a50, desc: l => `Wall bounces shake ${l >= 4 ? 2 : 1} wall block${l >= 4 ? 's' : ''} for ${5 + 2 * l}% damage`, unlock: [8000, 120, 50] },
};
export const MOD_MAX = 5;
const MOD_BASE = { bounce: 40, chain: 90, blast: 140, pierce: 200, split: 260, drill: 320, frost: 420, acid: 520, seeker: 650, heavy: 800, midas: 1000, echo: 1200, quake: 1400 };
export function modCost(id, lvl) { // cost to go from lvl to lvl+1 (lvl >= 1)
  return [Math.round(MOD_BASE[id] * Math.pow(2.1, lvl - 1)), Math.round(3 * lvl * lvl), lvl >= 3 ? lvl * 2 : 0];
}
export const SLOT_C_COST = [6000, 60, 30];

// Named fusions: two specific mods in the recipe, both at level 3+. A three-slot recipe can run up to three.
export const FUSION_LVL = 3;
export const FUSIONS = [
  { id: 'storm',      name: 'Storm Mine',     a: 'chain',  b: 'blast',  color: 0x9fd8ff, desc: 'Every blast arcs lightning to 3 blocks' },
  { id: 'lance',      name: 'Ricochet Lance', a: 'bounce', b: 'pierce', color: 0xfff4c0, desc: 'Each wall bounce adds +1 pierce' },
  { id: 'prospector', name: 'Prospector',     a: 'split',  b: 'drill',  color: 0xffd060, desc: 'Mini balls double drops' },
  { id: 'cluster',    name: 'Cluster Bomb',   a: 'split',  b: 'blast',  color: 0xff9a5a, desc: 'Mini balls explode too' },
  { id: 'tesla',      name: 'Tesla Coil',     a: 'bounce', b: 'chain',  color: 0xd0f4ff, desc: 'Every wall bounce zaps the nearest block' },
  { id: 'permafrost', name: 'Permafrost',     a: 'frost',  b: 'blast',  color: 0xc8f0ff, desc: 'Blasts freeze everything they touch' },
  { id: 'shatter',    name: 'Shatter',        a: 'frost',  b: 'chain',  color: 0xaee8ff, desc: 'Lightning deals triple damage to frozen blocks' },
  { id: 'plague',     name: 'Plague',         a: 'acid',   b: 'split',  color: 0xb8ff6a, desc: 'Mini balls carry acid and spread it twice as far' },
  { id: 'corrosion',  name: 'Corrosion',      a: 'acid',   b: 'drill',  color: 0xd4ff5a, desc: 'Acid kills drop double resources' },
  { id: 'swarm',      name: 'Hornet Swarm',   a: 'seeker', b: 'split',  color: 0xff9ae6, desc: 'Mini balls always seek' },
  { id: 'railgun',    name: 'Railgun',        a: 'heavy',  b: 'pierce', color: 0xffffff, desc: 'Pierces every block in a straight line until a wall' },
  { id: 'singularity',name: 'Singularity',    a: 'heavy',  b: 'blast',  color: 0x6a4aff, desc: 'Blasts double in radius and pull drops to you' },
  { id: 'goldrush',   name: 'Gold Rush',      a: 'midas',  b: 'drill',  color: 0xffe066, desc: 'Midas triggers 3x as often' },
  { id: 'pinball',    name: 'Pinball Wizard', a: 'bounce', b: 'seeker', color: 0xff4fa0, desc: 'Every block hit also counts as a bank shot for Ricochet' },
  { id: 'voidwalk',   name: 'Voidwalker',     a: 'pierce', b: 'seeker', color: 0xb08aff, desc: 'Void shards cannot swallow it, and it seeks after each pierce' },
  { id: 'supernova',  name: 'Supernova',      a: 'blast',  b: 'midas',  color: 0xffc04a, desc: 'Blasts turn blocks to gold 12% of the time' },
  { id: 'reverb',     name: 'Reverb',         a: 'echo',   b: 'bounce', color: 0xe0c8ff, desc: 'Echo balls deal full damage' },
  { id: 'mirrorhall', name: 'Hall of Mirrors',a: 'echo',   b: 'split',  color: 0xd0b0ff, desc: 'Echoes trigger twice as often' },
  { id: 'aftershock', name: 'Aftershock',     a: 'quake',  b: 'blast',  color: 0xff9a50, desc: 'Every quake tremor detonates' },
  { id: 'seismic',    name: 'Seismic Slam',   a: 'quake',  b: 'heavy',  color: 0xb07040, desc: 'Quake deals +60% damage and ignores armor' },
  { id: 'venom',      name: 'Venom Arc',      a: 'chain',  b: 'acid',   color: 0x8aff6a, desc: 'Lightning leaves acid on every block it hits' },
  { id: 'avalanche',  name: 'Avalanche',      a: 'frost',  b: 'heavy',  color: 0xdff4ff, desc: 'Frozen blocks under 30% health shatter on impact' },
  { id: 'meteor',     name: 'Meteor',         a: 'heavy',  b: 'seeker', color: 0xff8a4a, desc: 'Seeks after every bounce and grows heavier each hit' },
];
export function fusionsOf(recipe, mods, lvl = FUSION_LVL) {
  const ids = recipe.filter(id => id && mods[id] >= lvl);
  const out = [];
  for (const f of FUSIONS) if (ids.includes(f.a) && ids.includes(f.b)) out.push(f);
  return out;
}

// ---------------------------------------------------------------- workshop upgrades
// cost = base * growth^level (credits). x2 milestones every 10 levels on damage.
export const UPGRADES = [
  { id: 'dmg',    cat: 'Launcher', name: 'Ball damage',     base: 20,  growth: 1.42, max: 60, desc: l => `${fmtN(baseDmg(l))} per hit${l >= 10 ? ` (x${Math.pow(2, Math.floor(l / 10))} milestone)` : ''}` },
  { id: 'rate',   cat: 'Launcher', name: 'Reload speed',    base: 15,  growth: 1.5,  max: 25, desc: l => `One ball reloads every ${fireInterval(l).toFixed(2)} s` },
  { id: 'speed',  cat: 'Launcher', name: 'Muzzle velocity', base: 35,  growth: 1.5,  max: 20, desc: l => `${ballSpeed(l).toFixed(0)} m/s` },
  { id: 'acc',    cat: 'Launcher', name: 'Accuracy',        base: 25,  growth: 1.5,  max: 20, desc: l => `${spreadDeg(l).toFixed(2)} deg spread cone` },
  { id: 'stab',   cat: 'Launcher', name: 'Stabilizer',      base: 45,  growth: 1.55, max: 15, desc: l => `Spread bloom ${bloomDeg(l).toFixed(2)} deg per shot` },
  { id: 'balls',  cat: 'Launcher', name: 'Magazine',        base: 30,  growth: 1.62, max: 25, desc: l => `Holds ${magCap(l)} ball${magCap(l) === 1 ? '' : 's'}: fire them in a burst, they reload one by one` },
  { id: 'multi',  cat: 'Launcher', name: 'Multishot',       base: 150, growth: 1.75, max: 20, desc: l => `${multiChance(l)}% chance to fire an extra ball` },
  { id: 'crit',   cat: 'Launcher', name: 'Crit chance',     base: 80,  growth: 1.6,  max: 20, desc: l => `${critChance(l)}% chance to crit` },
  { id: 'critd',  cat: 'Launcher', name: 'Crit damage',     base: 120, growth: 1.65, max: 20, desc: l => `Crits deal x${critMul(l).toFixed(1)}` },
  { id: 'slug',   cat: 'Launcher', name: 'Slug chamber',    base: 300, growth: 1.7,  max: 20, desc: l => `Charge shot (hold right mouse): x${(1 + 0.25 * l).toFixed(2)} damage, ${(1.1 * Math.pow(0.95, l)).toFixed(2)} s to full${l >= 10 ? ', +1 pierce' : ''}${l >= 20 ? ', +2 pierce' : ''}` },
  { id: 'overdrive', cat: 'Launcher', name: 'Overdrive', base: 50000, growth: 1.25, max: 1000, req: S => S.deepest >= 25 || S.resets > 0, desc: l => `x${fmtBig(overdriveMul(l))} damage (+6% per level, x2 every 25 levels; next x2 at ${(Math.floor(l / 25) + 1) * 25})` },
  { id: 'size',   cat: 'Ballistics', name: 'Ball caliber',  base: 90,  growth: 1.8,  max: 10, desc: l => `${(ballRadius(l) * 200).toFixed(0)} cm balls` },
  { id: 'rubber', cat: 'Ballistics', name: 'Rubber core',   base: 60,  growth: 1.5,  max: 20, desc: l => l ? `Balls bounce ${l} time${l === 1 ? '' : 's'} before they fizzle` : 'Balls fizzle on their first hit. Rubber lets them bounce' },
  { id: 'drill',  cat: 'Ballistics', name: 'Drill tip',     base: 45,  growth: 1.9,  max: 6,  desc: l => l ? `Balls chew straight through ${l} soft filler block${l === 1 ? '' : 's'}` : 'Balls stop at the first block, even soft dirt' },
  { id: 'mom',    cat: 'Ballistics', name: 'Momentum',      base: 100, growth: 1.7,  max: 15, desc: l => `+${(3 * l)}% speed per bounce (max x2.5)` },
  { id: 'rico',   cat: 'Ballistics', name: 'Ricochet',      base: 70,  growth: 1.6,  max: 20, desc: l => `+${10 * l}% damage per wall bounce (adds up)` },
  { id: 'overpen',cat: 'Ballistics', name: 'Overpenetration', base: 200, growth: 1.75, max: 15, desc: l => `${4 * l}% chance to keep flying after a kill` },
  { id: 'impact', cat: 'Ballistics', name: 'Impact shock',  base: 160, growth: 1.7,  max: 15, desc: l => `${12 * l}% of damage splashes to touching blocks` },
  { id: 'move',   cat: 'Suit',     name: 'Boots',           base: 40,  growth: 1.8,  max: 10, desc: l => `${(5.5 * (1 + 0.1 * l)).toFixed(1)} m/s walk` },
  { id: 'magnet', cat: 'Suit',     name: 'Magnet',          base: 30,  growth: 1.6,  max: 15, desc: l => `${(1.8 + 0.6 * l).toFixed(1)} m pickup radius` },
  { id: 'carry',  cat: 'Suit',     name: 'Ore sack',        base: 35,  growth: 1.55, max: 25, desc: l => `Carry ${carryCap(l)} items` },
  { id: 'luck',   cat: 'Suit',     name: 'Lucky charm',     base: 120, growth: 1.8,  max: 15, desc: l => `+${10 * l}% capsules, +${5 * l}% double drops` },
  { id: 'power',  cat: 'Suit',     name: 'Power cell',      base: 150, growth: 1.7,  max: 10, desc: l => `Power-ups last ${(10 * (1 + 0.15 * l)).toFixed(1)} s` },
  { id: 'drone',  cat: 'Automation', name: 'Collector drone', base: 400, growth: 2.4, max: 8,  desc: l => `${l} drone${l === 1 ? '' : 's'} haul drops to the refinery` },
  { id: 'dspeed', cat: 'Automation', name: 'Drone thrusters', base: 250, growth: 1.8, max: 15, desc: l => `${(7 * (1 + 0.15 * l)).toFixed(1)} m/s, carry ${10 + 4 * l}` },
  { id: 'turret', cat: 'Automation', name: 'Crawler turret',  base: 900, growth: 2.6, max: 6,  desc: l => l ? `${l} wheeled crawler${l === 1 ? '' : 's'} on the side rails plink the front with your recipe, then roll deeper as each layer falls` : 'A slow wheeled turret on rails: shoots the front by itself and drives deeper every layer' },
  { id: 'trate',  cat: 'Automation', name: 'Crawler feeders', base: 500, growth: 1.8, max: 20, desc: l => `Crawlers fire every ${turretInterval(l).toFixed(2)} s` },
  { id: 'tdmg',   cat: 'Automation', name: 'Crawler barrels', base: 600, growth: 1.75, max: 20, desc: l => `Crawler balls deal ${Math.round(turretDmg(l) * 100)}% of yours` },
  { id: 'tspeed', cat: 'Automation', name: 'Crawler treads',  base: 800, growth: 1.9, max: 10, desc: l => `Crawlers drive ${turretSpeed(l).toFixed(1)} m/s${l ? ` and fire 2x for ${turretRush(l).toFixed(1)} s after parking` : ''}` },
  { id: 'tburst', cat: 'Automation', name: 'Crawler drum',    base: 4000, growth: 4.5, max: 4, desc: l => `${1 + l} ball${l ? 's' : ''} per crawler volley` },
  { id: 'refine', cat: 'Automation', name: 'Refinery coils',  base: 60,  growth: 1.6, max: 30, desc: l => `${refineRate(l).toFixed(1)} items refined per second` },
  { id: 'yield',  cat: 'Automation', name: 'Smelter yield',   base: 300, growth: 1.9, max: 10, desc: l => `${Math.round(100 + 8 * l)}% refined output` },
  { id: 'autosell', cat: 'Automation', name: 'Broker contract', base: 1500, growth: 4, max: 3, desc: l => ['Hire a broker to sell automatically', 'Broker sells everything every 4 s', 'Broker waits for prices at 1.0x or better', 'Broker waits for 1.2x or better'][l] },
];
export const UPGRADE_TABS = ['Launcher', 'Ballistics', 'Suit', 'Automation'];

// One number style for the whole game: 12.3k, 4.56M, 7.89B, 1.23T ... up to No (1e30), then 1.23e45.
const SUFFIX = ['', 'k', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No'];
export function fmtBig(n, small = 0) {
  if (!isFinite(n)) return n > 0 ? '∞' : '-∞';
  if (n < 0) return '-' + fmtBig(-n, small);
  if (n < 1e4) return n >= 100 || Number.isInteger(n) ? Math.floor(n).toString() : n.toFixed(small);
  const e = Math.floor(Math.log10(n) / 3);
  if (e >= SUFFIX.length) { const x = n.toExponential(2); return x.replace('e+', 'e'); }
  const v = n / Math.pow(1000, e);
  return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + SUFFIX[e];
}
function fmtN(n) { return fmtBig(n, 1); }
export function baseDmg(l) { return 4 * (1 + 0.35 * l) * Math.pow(2, Math.floor(l / 10)); }
export function fireInterval(l) { return 1.25 * Math.pow(0.885, l); }   // seconds to reload one ball
export function magCap(l) { return 1 + l + Math.floor(l / 5); }          // magazine size: 1 ball at the start
export function ballSpeed(l) { return 24 * (1 + 0.07 * l); }
export function spreadDeg(l) { return 4.5 * Math.pow(0.82, l); }
export function bloomDeg(l) { return 0.9 * Math.pow(0.84, l); }
export function multiChance(l) { return 5 * l; }
export function critChance(l) { return 5 + 3 * l; }
export function critMul(l) { return 2.5 + 0.25 * l; }
export function ballRadius(l) { return 0.15 * (1 + 0.08 * l); }
export function carryCap(l) { return Math.round(20 + 10 * l + 0.4 * l * l); }
export function refineRate(l) { return 1 + 0.6 * l; }
// Crawler turrets: slow at first (one ball every 3 s), feeders make them a real second gun
export function turretInterval(l) { return 3 * Math.pow(0.88, l); }
export function turretDmg(l) { return 0.6 + 0.12 * l; }
export function turretSpeed(l) { return 1.5 * (1 + 0.25 * (l || 0)); }   // m/s along the side rails
export function turretRush(l) { return 0.8 * (l || 0); }                 // seconds of double fire after parking
export function upgradeCost(u, lvl, disc = 0) { return Math.round(u.base * Math.pow(u.growth, lvl) * (1 - disc)); }

// ---------------------------------------------------------------- prestige: Depth Reset -> Core shards
export const PRESTIGE_MIN_LAYER = 15;
const fmtMight = l => { const v = Math.pow(1.2, l); return v < 100 ? v.toFixed(2) : v < 1e6 ? Math.round(v).toLocaleString('en-US') : v.toExponential(1); };
export function shardsFor(maxLayer, wardens) {
  if (maxLayer < PRESTIGE_MIN_LAYER) return 0;
  return Math.floor(Math.pow((maxLayer - 10) / 2, 1.3) * Math.pow(1.02, maxLayer - 15)) + wardens * 2;   // deep runs pay: the best shard rate sits at the natural wall
}
export const PERKS = [
  { id: 'might',   name: 'Core Might',     base: 1, growth: 1.5, max: 50, desc: l => `x${fmtMight(l)} all damage` },
  { id: 'greed',   name: 'Deep Greed',     base: 1, growth: 1.5, max: 50, desc: l => `x${(1 + 0.2 * l).toFixed(2)} all sale value` },
  { id: 'haste',   name: 'Overclock',      base: 2, growth: 1.6, max: 20, desc: l => `x${(1 + 0.08 * l).toFixed(2)} fire rate` },
  { id: 'thrift',  name: 'Thrift',         base: 3, growth: 1.8, max: 10, desc: l => `Workshop upgrades ${4 * l}% cheaper` },
  { id: 'seed',    name: 'Seed money',     base: 1, growth: 1.7, max: 15, desc: l => `Start runs with ${fmtN(seedMoney(l))} credits` },
  { id: 'memory',  name: 'Mod memory',     base: 5, growth: 2.2, max: 4,  desc: l => l ? `Keep ${['', 'unlocked mods', 'mods up to Lv 2', 'mods up to Lv 3', 'all mod levels'][l]} on reset` : 'Mods reset with the run' },
  { id: 'express', name: 'Express shaft',  base: 4, growth: 2.0, max: 8,  desc: l => `Start runs at layer ${1 + 3 * l}` },
  { id: 'offline', name: 'Night shift',    base: 2, growth: 1.8, max: 10, desc: l => `Earn ${10 + 8 * l}% of your rate while away, up to ${2 + 2 * l} h` },
  { id: 'luck',    name: 'Lucky strata',   base: 2, growth: 1.7, max: 15, desc: l => `+${6 * l}% rare block chance` },
  { id: 'crew',    name: 'Veteran crew',   base: 6, growth: 2.5, max: 3,  desc: l => `Start runs with ${l} drone${l === 1 ? '' : 's'}` },
  // mechanics, not multipliers: how the bore eats the rock
  { id: 'tunnel',  name: 'Tunneler',       base: 2, growth: 1.8, max: 6,  desc: l => `Balls chew through +${l} more filler block${l === 1 ? '' : 's'} per bounce` },
  { id: 'veinsight', name: 'Vein Sight',   base: 3, growth: 2.0, max: 5,  desc: l => `Veins run ${6 * l}% thicker: more ore, crystal and gold, less filler` },
  { id: 'seams',   name: 'Seam Charges',   base: 3, growth: 1.9, max: 5,  desc: l => `${2 * l}% of broken filler sets off a small blast` },
];
export function seedMoney(l) { return l ? 100 * Math.pow(2.2, l) : 0; }
export function perkCost(p, l) { return Math.round(p.base * Math.pow(p.growth, l)); }

// ---------------------------------------------------------------- power-ups
export const POWERUPS = [
  { id: 'multi', name: 'Multiball x3', time: 10 },
  { id: 'over', name: 'Overcharge x2 dmg', time: 10 },
  { id: 'vacuum', name: 'Vacuum: all drops pulled', time: 0 },
  { id: 'rapid', name: 'Rapid fire', time: 10 },
  { id: 'laser', name: 'Laser sight: zero spread', time: 12 },
  { id: 'gold', name: 'Gold fever: x3 value', time: 10 },
];

// ---------------------------------------------------------------- contracts
export const CONTRACT_KINDS = [
  { k: 'break', make: (n, r) => { const t = ['ore', 'crystal', 'armor', 'tnt', 'stone'][Math.floor(r() * 5)]; return { t, need: Math.round((t === 'stone' ? 60 : t === 'ore' ? 30 : 10) * (1 + n / 10)), text: `Break ${'{need}'} ${BLOCKS[t].name.toLowerCase()} blocks` }; } },
  { k: 'deliver', make: (n, r) => { const t = ['bar', 'lens', 'bar'][Math.floor(r() * 3)]; return { t, need: Math.round((t === 'bar' ? 25 : 8) * (1 + n / 8)), text: `Deliver ${'{need}'} ${GOOD_NAME[t].toLowerCase()}` }; } },
  { k: 'combo', make: (n) => ({ need: 20 + 5 * Math.floor(n / 3), text: `Reach a x${'{need}'} combo` }) },
  { k: 'depth', make: (n) => ({ need: n + 3, text: `Break through layer ${'{need}'}` }) },
  { k: 'bank', make: (n) => ({ need: 3 + Math.floor(n / 6), text: `Kill ${'{need}'} blocks with one ball after a wall bounce` }) },
  { k: 'elite', make: (n, r) => ({ need: n < 6 ? 0 : 1 + Math.floor(r() * 2), text: `Break ${'{need}'} elite wall${'{s}'}` }) },
  { k: 'event', make: (n, r) => ({ need: 1 + Math.floor(r() * 2), text: `Live through ${'{need}'} tunnel event${'{s}'}` }) },
];

// Elite walls: some layers roll an affix that changes how they fight back and what they pay.
export const AFFIXES = {
  reinforced: { name: 'Reinforced', color: 0x7ac8ff, desc: 'blocks have 2.5x HP, loot x2', hp: 2.5, loot: 2 },
  gilded: { name: 'Gilded', color: 0xffd700, desc: '12% of blocks drop gold', gold: 0.12 },
  volatile: { name: 'Volatile', color: 0xff7a1a, desc: 'blocks can blow up when broken, +50% XP', boom: 0.14, xp: 1.5 },
  bounty: { name: 'Bounty', color: 0x8fe07a, desc: 'breaking it pays a 90 second income bounty', bounty: 90 },
  charged: { name: 'Charged', color: 0x40e0d0, desc: 'power capsules x5', w: { capsule: 5 } },
  ancient: { name: 'Ancient', color: 0xf0e0c0, desc: 'fossils x4, +1 relic chance on collapse', w: { relic: 4 }, relicRoll: 0.25 },
};
export const AFFIX_IDS = Object.keys(AFFIXES);

// Block mastery: every block type ranks up as you break more of it. Each rank: +1% damage and value.
export const MASTERY_AT = [100, 1000, 10000, 100000];
export function masteryOf(n) { let r = 0; while (r < MASTERY_AT.length && n >= MASTERY_AT[r]) r++; return r; }
export function masteryTotal(S) { let t = 0; for (const k in S.stats.kinds) if (k !== 'warden') t += masteryOf(S.stats.kinds[k]); return t; }
