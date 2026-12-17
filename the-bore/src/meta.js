// Meta-progression data: XP & talents (per run), research tech tree, companions, relics and
// achievements (permanent). Effects are written as functions of a modifier table m (see mods.js).

// ---------------------------------------------------------------- XP & levels
export function xpNeed(level) { return Math.round(30 * Math.pow(1.2, level)); }
export function blockXp(baseHp, n) { return (baseHp / 4) * Math.pow(1.07, n - 1); }

// ---------------------------------------------------------------- talents
// tier t unlocks after 4*t points in the same tree; the capstone (tier 4) needs 16.
export const TREES = [
  { id: 'gun', name: 'Gunner', color: '#ffb347', blurb: 'Damage, crits and trick shots' },
  { id: 'demo', name: 'Demolition', color: '#ff6a3a', blurb: 'Blasts, chains and cave-ins' },
  { id: 'pros', name: 'Prospector', color: '#ffd700', blurb: 'Loot, value, luck and XP' },
  { id: 'eng', name: 'Engineer', color: '#8fd8ff', blurb: 'Drones, turrets and the refinery' },
];
const T = (tree, tier, id, name, max, desc, eff) => ({ tree, tier, id, name, max, desc, eff });
export const TALENTS = [
  T('gun', 0, 'steady', 'Steady Hands', 5, r => `-${8 * r}% spread`, (m, r) => { m.spreadMul *= 1 - 0.08 * r; }),
  T('gun', 0, 'hollow', 'Hollow Points', 5, r => `+${6 * r}% damage`, (m, r) => { m.dmgMul *= 1 + 0.06 * r; }),
  T('gun', 1, 'trigger', 'Hair Trigger', 5, r => `+${5 * r}% fire rate`, (m, r) => { m.rateMul *= 1 + 0.05 * r; }),
  T('gun', 1, 'keen', 'Keen Eye', 5, r => `+${2 * r}% crit chance`, (m, r) => { m.critAdd += 2 * r; }),
  T('gun', 2, 'banker', 'Bank Shot', 5, r => `+${6 * r}% more damage per wall bounce`, (m, r) => { m.ricoAdd += 0.06 * r; }),
  T('gun', 2, 'brutal', 'Brutality', 5, r => `+${(0.2 * r).toFixed(1)}x crit damage`, (m, r) => { m.critMulAdd += 0.2 * r; }),
  T('gun', 3, 'mag', 'Extended Mag', 5, r => `+${r} balls in flight`, (m, r) => { m.ballsAdd += r; }),
  T('gun', 4, 'deadeye', 'DEADEYE', 1, () => 'The first block hit after a wall bounce always crits', (m) => { m.deadeye = true; }),

  T('demo', 0, 'powder', 'Black Powder', 5, r => `+${8 * r}% blast radius`, (m, r) => { m.blastRadMul *= 1 + 0.08 * r; }),
  T('demo', 0, 'arc', 'Arc Welder', 5, r => `+${12 * r}% chain damage`, (m, r) => { m.chainDmgMul *= 1 + 0.12 * r; }),
  T('demo', 1, 'sapper', 'Sapper', 3, r => `TNT +${40 * r}% damage, +${10 * r}% radius`, (m, r) => { m.tntMul *= 1 + 0.4 * r; m.tntRad *= 1 + 0.1 * r; }),
  T('demo', 1, 'shrap', 'Shrapnel', 5, r => `+${5 * r}% impact splash`, (m, r) => { m.splashAdd += 0.05 * r; }),
  T('demo', 2, 'quake', 'Aftershock', 5, r => `Collapsing layers drop +${20 * r}% loot`, (m, r) => { m.collapseLoot += 0.2 * r; }),
  T('demo', 2, 'wallbreak', 'Wallbreaker', 5, r => `+${12 * r}% damage to armor and Wardens`, (m, r) => { m.armorMul *= 1 + 0.12 * r; }),
  T('demo', 3, 'cryo', 'Volatile Mix', 5, r => `Frost, Acid and Blast +${15 * r}% stronger`, (m, r) => { m.elemMul *= 1 + 0.15 * r; }),
  T('demo', 4, 'reaction', 'CHAIN REACTION', 1, () => 'Every broken block has an 8% chance to explode', (m) => { m.explodeChance += 0.08; }),

  T('pros', 0, 'pockets', 'Deep Pockets', 5, r => `+${10 * r} sack capacity`, (m, r) => { m.carryAdd += 10 * r; }),
  T('pros', 0, 'lode', 'Lodestone', 5, r => `+${12 * r}% magnet radius`, (m, r) => { m.magnetMul *= 1 + 0.12 * r; }),
  T('pros', 1, 'appraise', 'Appraiser', 5, r => `+${5 * r}% sale value`, (m, r) => { m.valueMul *= 1 + 0.05 * r; }),
  T('pros', 1, 'clover', 'Four-Leaf', 5, r => `+${10 * r}% capsules`, (m, r) => { m.capsuleMul *= 1 + 0.1 * r; }),
  T('pros', 2, 'vein', 'Vein Sense', 5, r => `+${6 * r}% resources`, (m, r) => { m.dropMul *= 1 + 0.06 * r; }),
  T('pros', 2, 'scholar', 'Scholar', 5, r => `+${8 * r}% XP`, (m, r) => { m.xpMul *= 1 + 0.08 * r; }),
  T('pros', 3, 'goldnose', 'Gold Nose', 5, r => `${r}% of blocks drop gold`, (m, r) => { m.goldChance += 0.01 * r; }),
  T('pros', 4, 'motherlode', 'MOTHER LODE', 1, () => 'Every 30th block bursts into a jackpot of gold', (m) => { m.motherlode = true; }),

  T('eng', 0, 'coils', 'Hot Coils', 5, r => `+${12 * r}% refinery speed`, (m, r) => { m.refineMul *= 1 + 0.12 * r; }),
  T('eng', 0, 'rotor', 'Rotor Tuning', 5, r => `+${10 * r}% drone speed`, (m, r) => { m.droneSpeedMul *= 1 + 0.1 * r; }),
  T('eng', 1, 'feeder', 'Belt Feeder', 5, r => `+${8 * r}% turret fire rate`, (m, r) => { m.turretRateMul *= 1 + 0.08 * r; }),
  T('eng', 1, 'haggle', 'Haggler', 5, r => `Workshop ${3 * r}% cheaper`, (m, r) => { m.discount += 0.03 * r; }),
  T('eng', 2, 'barrels', 'Rifled Barrels', 5, r => `+${12 * r}% turret damage`, (m, r) => { m.turretDmgMul *= 1 + 0.12 * r; }),
  T('eng', 2, 'smelter', 'Smelter', 5, r => `+${5 * r}% refined output`, (m, r) => { m.yieldAdd += 0.05 * r; }),
  T('eng', 3, 'swarm', 'Drone Swarm', 2, r => `+${r} free drone${r > 1 ? 's' : ''}`, (m, r) => { m.droneAdd += r; }),
  T('eng', 4, 'overseer', 'OVERSEER', 1, () => 'Turrets crit like you and fire 2 balls; drones +50% speed', (m) => { m.overseer = true; m.droneSpeedMul *= 1.5; }),
];
export function tierNeed(tier) { return tier === 4 ? 16 : 4 * tier; }
export function treeSpent(S, tree) { let n = 0; for (const t of TALENTS) if (t.tree === tree) n += S.talents[t.id] || 0; return n; }
export function respecCost(S) { return Math.round(50 * Math.pow(1.6, S.level / 3)); }

// ---------------------------------------------------------------- research tech tree (permanent)
// x, y are grid coordinates for the tree view. cost: [credits, bars, lenses, ingots], time in seconds.
const R = (id, name, x, y, req, cost, time, desc, eff) => ({ id, name, x, y, req, cost, time, desc, eff });
export const RESEARCH = [
  R('notes', 'Field Notes', 2, 0, [], [150, 5, 0, 0], 20, '+10% XP. Opens the tech tree', m => { m.xpMul *= 1.1; }),
  // automation
  R('chute', 'Ore Chute', 0, 1, ['notes'], [600, 20, 4, 0], 60, 'Use the front cart to send your sack to the refinery without riding', m => { m.chute = true; }),
  R('autochute', 'Pneumatic Line', 0, 2, ['chute'], [4000, 80, 20, 0], 300, 'Your sack empties itself into the refinery when full', m => { m.autochute = true; }),
  R('dronebay', 'Drone Bay', 0, 3, ['autochute'], [20000, 200, 60, 10], 900, '+2 max drones, drones carry +50%', m => { m.droneMaxAdd += 2; m.droneCargoMul *= 1.5; }),
  R('foreman', 'Foreman', 0, 4, ['dronebay'], [80000, 400, 120, 30], 1800, 'Unlocks auto-buy: the cheapest upgrade in a chosen tab is bought for you', m => { m.foreman = true; }),
  R('turretai', 'Turret AI', 1, 4, ['dronebay'], [60000, 300, 150, 30], 1500, 'Turrets target the richest blocks and +1 max turret', m => { m.turretAI = true; m.turretMaxAdd += 1; }),
  // ballistics
  R('optics', 'Crit Optics', 1, 1, ['notes'], [800, 25, 6, 0], 90, '+5% crit chance', m => { m.critAdd += 5; }),
  R('capacitor', 'Combo Capacitor', 1, 2, ['optics'], [3000, 60, 15, 0], 240, 'Combos last 2x longer and give +50% more damage', m => { m.comboTime *= 2; m.comboMul *= 1.5; }),
  R('alloy', 'Tungsten Alloy', 1, 3, ['capacitor'], [15000, 150, 50, 5], 600, '+25% all damage', m => { m.dmgMul *= 1.25; }),
  R('reactor', 'Fusion Reactor', 2, 3, ['capacitor'], [12000, 120, 60, 5], 600, 'Fusions only need both mods at Lv 2', m => { m.fusionLvl = 2; }),
  R('ballcomp', 'Ballistic Computer', 2, 4, ['reactor'], [50000, 300, 120, 20], 1200, '-35% spread, +15% ball speed', m => { m.spreadMul *= 0.65; m.speedMul *= 1.15; }),
  // mining
  R('scanner', 'Rare Scanner', 3, 1, ['notes'], [700, 25, 5, 0], 90, '+25% rare blocks', m => { m.rareMul *= 1.25; }),
  R('excavator', 'Excavator', 3, 2, ['scanner'], [3500, 70, 18, 0], 300, 'Layers collapse at 30% instead of 20%', m => { m.collapseAt = 0.3; }),
  R('seismic', 'Seismic Charges', 3, 3, ['excavator'], [18000, 160, 50, 8], 900, 'Collapsing layers drop double loot', m => { m.collapseLoot += 1; }),
  R('capsynth', 'Capsule Synth', 4, 2, ['scanner'], [4000, 60, 25, 0], 300, '+30% capsules, power-ups last +30%', m => { m.capsuleMul *= 1.3; m.powerMul *= 1.3; }),
  R('relicology', 'Relicology', 4, 3, ['capsynth'], [25000, 150, 80, 15], 1200, 'Fossils twice as common; relic finds count double', m => { m.fossilMul *= 2; m.relicDouble = true; }),
  // companions
  R('kennel', 'Companion Kennel', 5, 1, ['notes'], [1200, 30, 10, 0], 120, 'Unlocks companions, starting with Sparky', m => { m.companions.push('sparky'); }),
  R('mole', 'Burrow Kit', 5, 2, ['kennel'], [5000, 80, 25, 2], 360, 'Unlocks the Digger Mole', m => { m.companions.push('mole'); }),
  R('magpie', 'Nesting Box', 6, 2, ['kennel'], [5000, 60, 30, 2], 360, 'Unlocks the Magpie', m => { m.companions.push('magpie'); }),
  R('hauler', 'Hauler Chassis', 5, 3, ['mole'], [20000, 200, 60, 10], 900, 'Unlocks the Hauler bot', m => { m.companions.push('hauler'); }),
  R('pack', 'Pack Bond', 6, 3, ['magpie'], [30000, 150, 100, 20], 1200, 'A second companion can join you', m => { m.compSlots += 1; }),
  // meta
  R('matrix', 'Talent Matrix', 2, 1, ['notes'], [1000, 30, 8, 0], 120, '+1 bonus talent point every 5 levels', m => { m.talentBonus = true; }),
  R('labspeed', 'Quantum Lab', 2, 2, ['matrix'], [6000, 80, 40, 4], 480, 'Research runs 2x faster', m => { m.labSpeed *= 2; }),
  R('overtime', 'Overtime', 6, 4, ['pack'], [40000, 200, 100, 30], 1500, 'Offline earnings x2', m => { m.offlineMul *= 2; }),
  R('capbank', 'Capacitor Bank', 4, 1, ['notes'], [1500, 30, 10, 0], 180, 'Barrage and Shockwave recharge 30% faster', m => { m.abilityCd *= 0.7; }),
  R('salvo', 'Salvo Rack', 4, 4, ['relicology'], [12000, 120, 60, 10], 900, 'Barrage fires 8 more balls', m => { m.barrageAdd += 8; }),
  R('resonance', 'Core Resonance', 3, 4, ['seismic'], [100000, 500, 200, 50], 2400, '+30% Core shards from Depth Resets', m => { m.shardMul *= 1.3; }),
];
export function researchDone(S, id) { return S.research.done.includes(id); }
export function researchAvailable(S, r) { return !researchDone(S, r.id) && r.req.every(q => researchDone(S, q)); }

// ---------------------------------------------------------------- companions (permanent, level 1-10)
export const COMPANIONS = {
  sparky: { name: 'Sparky', color: 0x9fe8ff, role: 'Zapper drone', desc: l => `Zaps ${1 + Math.floor(l / 3)} block${l >= 3 ? 's' : ''} every ${(2.2 * Math.pow(0.9, l)).toFixed(2)} s for ${40 + 15 * l}% of your damage` },
  mole: { name: 'Digger Mole', color: 0xb07a4a, role: 'Melee digger', desc: l => `Gnaws the wall for ${60 + 25 * l}% of your damage per second, +${10 * l}% drops from its kills` },
  magpie: { name: 'Magpie', color: 0x6a8aff, role: 'Collector', desc: l => `Fetches drops within ${10 + 2 * l} m, ${(1 + 0.3 * l).toFixed(1)} items per trip, sometimes finds gold` },
  hauler: { name: 'Hauler', color: 0xffb347, role: 'Logistics bot', desc: l => `+${20 * l} sack space; hauls your sack to the refinery when it fills` },
};
export function companionCost(l) { return [Math.round(500 * Math.pow(2.2, l)), Math.round(10 * Math.pow(1.7, l)), Math.round(5 * Math.pow(1.6, l)), l >= 4 ? Math.round(2 * Math.pow(1.6, l - 4)) : 0]; }
export const COMP_MAX = 10;

// ---------------------------------------------------------------- relics (permanent collection)
const L = (id, name, rarity, desc, eff) => ({ id, name, rarity, desc, eff });
export const RARITY = { common: { w: 60, color: '#d4c4a8' }, rare: { w: 28, color: '#6fb6ff' }, epic: { w: 10, color: '#c77dff' }, legendary: { w: 2, color: '#ffb347' } };
export const RELICS = [
  L('trilobite', 'Trilobite', 'common', l => `+${4 * l}% sale value`, (m, l) => { m.valueMul *= 1 + 0.04 * l; }),
  L('pick', "Miner's Pick", 'common', l => `+${4 * l}% damage`, (m, l) => { m.dmgMul *= 1 + 0.04 * l; }),
  L('lantern', 'Old Lantern', 'common', l => `+${8 * l}% magnet radius`, (m, l) => { m.magnetMul *= 1 + 0.08 * l; }),
  L('amber', 'Amber Fly', 'common', l => `+${1.5 * l}% crit chance`, (m, l) => { m.critAdd += 1.5 * l; }),
  L('spring', 'Coil Spring', 'common', l => `+${l} bounce${l > 1 ? 's' : ''}`, (m, l) => { m.bounceAdd += l; }),
  L('tooth', 'Golden Tooth', 'common', l => `${(0.5 * l).toFixed(1)}% of blocks drop gold`, (m, l) => { m.goldChance += 0.005 * l; }),
  L('clock', 'Clockwork Heart', 'rare', l => `+${4 * l}% fire rate`, (m, l) => { m.rateMul *= 1 + 0.04 * l; }),
  L('ember', 'Ember Core', 'rare', l => `+${8 * l}% blast radius`, (m, l) => { m.blastRadMul *= 1 + 0.08 * l; }),
  L('starmap', 'Star Map', 'rare', l => `+${6 * l}% XP`, (m, l) => { m.xpMul *= 1 + 0.06 * l; }),
  L('coin', 'Lucky Coin', 'rare', l => `+${8 * l}% capsules`, (m, l) => { m.capsuleMul *= 1 + 0.08 * l; }),
  L('lens', 'Prism Lens', 'rare', l => `-${6 * l}% spread`, (m, l) => { m.spreadMul *= Math.pow(0.94, l); }),
  L('eye', 'Warden Eye', 'epic', l => `+${15 * l}% damage to armor and Wardens`, (m, l) => { m.armorMul *= 1 + 0.15 * l; }),
  L('anvil', 'Star Anvil', 'epic', l => `+${8 * l}% refined output`, (m, l) => { m.yieldAdd += 0.08 * l; }),
  L('hourglass', 'Hourglass', 'epic', l => `Combos last +${25 * l}% longer`, (m, l) => { m.comboTime *= 1 + 0.25 * l; }),
  L('stone', "Philosopher's Stone", 'legendary', l => `+${20 * l}% damage and value`, (m, l) => { m.dmgMul *= 1 + 0.2 * l; m.valueMul *= 1 + 0.2 * l; }),
  L('crown', 'Deep Crown', 'legendary', l => `+${l} ball${l > 1 ? 's' : ''} per shot`, (m, l) => { m.extraShots += l; }),
];
// Relic sets: own every relic in a set (any level) for its bonus.
export const RELIC_SETS = [
  { id: 'miner',   name: "Miner's Kit",     of: ['pick', 'lantern', 'spring'],        desc: '+25% damage, +1 bounce',             eff: m => { m.dmgMul *= 1.25; m.bounceAdd += 1; } },
  { id: 'fortune', name: 'Fortune Hunter',  of: ['trilobite', 'tooth', 'coin'],       desc: '+40% sale value, +2% gold chance',  eff: m => { m.valueMul *= 1.4; m.goldChance += 0.02; } },
  { id: 'gunner',  name: 'Gunsmith',        of: ['amber', 'clock', 'lens'],           desc: '+10% crit, +15% fire rate',         eff: m => { m.critAdd += 10; m.rateMul *= 1.15; } },
  { id: 'sage',    name: 'Deep Sage',       of: ['starmap', 'hourglass', 'anvil'],    desc: '+50% XP, research 25% faster',      eff: m => { m.xpMul *= 1.5; m.labSpeed *= 1.25; } },
  { id: 'warden',  name: 'Wardenbane',      of: ['eye', 'ember', 'stone'],            desc: 'x2 damage to armor and Wardens',    eff: m => { m.armorMul *= 2; } },
];
export function setsOwned(S) { return RELIC_SETS.filter(z => z.of.every(id => (S.relicN[id] || 0) > 0)); }

export function rollRelic(minRarity) {
  const order = ['common', 'rare', 'epic', 'legendary'];
  const pool = RELICS.filter(r => order.indexOf(r.rarity) >= order.indexOf(minRarity || 'common'));
  let t = 0; for (const r of pool) t += RARITY[r.rarity].w;
  let x = Math.random() * t; for (const r of pool) { x -= RARITY[r.rarity].w; if (x <= 0) return r; }
  return pool[0];
}
// Relic level from copies found: 1, 3, 6, 10, 15 ... copies
export function relicLevel(copies) { let l = 0, need = 1; while (copies >= need) { l++; need += l + 1; } return l; }

// ---------------------------------------------------------------- achievements (permanent, +2% dmg & value each point)
const A = (id, name, desc, pts, check) => ({ id, name, desc, pts, check });
const steps = (base, name, key, vals, fmtv, get) => vals.map((v, i) => A(`${base}${i}`, `${name} ${['I', 'II', 'III', 'IV', 'V', 'VI'][i]}`, `${fmtv(v)}`, i + 1, S => get(S) >= v));
export const ACHIEVEMENTS = [
  ...steps('blk', 'Wallbreaker', 'blocks', [100, 1000, 10000, 50000, 250000], v => `Break ${v.toLocaleString('en')} blocks`, S => S.stats.blocks),
  ...steps('dep', 'Deep Diver', 'deepest', [10, 20, 30, 50, 75, 100], v => `Reach layer ${v}`, S => S.deepest),
  ...steps('cmb', 'Combo Artist', 'combo', [25, 50, 100, 200, 400], v => `Reach a x${v} combo`, S => S.stats.bestCombo),
  ...steps('ern', 'Tycoon', 'earned', [1e3, 1e5, 1e7, 1e9, 1e11], v => `Earn ${v >= 1e9 ? v / 1e9 + 'B' : v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : v} credits in total`, S => S.stats.earned),
  ...steps('wdn', 'Warden Slayer', 'wardens', [1, 3, 6, 10], v => `Kill ${v} different Wardens`, S => S.wardensEver.length),
  ...steps('eli', 'Elite Hunter', 'elites', [3, 15, 60, 200], v => `Break ${v} elite walls`, S => S.stats.elites || 0),
  ...steps('bon', 'Boon Collector', 'boons', [3, 8, 15], v => `Hold ${v} boon stacks in one run`, S => Object.values(S.boons || {}).reduce((a, b) => a + b, 0)),
  ...steps('prs', 'Under Pressure', 'pressure', [0.3, 0.75, 1.2], v => `Depth Reset under +${Math.round(v * 100)}% Pressure`, S => S.stats.maxPressure || 0),
  ...steps('fus', 'Alchemist', 'fusions', [1, 4, 8, 15, 23], v => `Discover ${v} fusions`, S => S.fusionsSeen.length),
  ...steps('rel', 'Curator', 'relics', [3, 10, 25, 60], v => `Find ${v} relics`, S => S.relics),
  ...steps('rst', 'Reborn', 'resets', [1, 3, 10], v => `Depth Reset ${v} time${v > 1 ? 's' : ''}`, S => S.resets),
  ...steps('lvl', 'Veteran', 'level', [10, 25, 50, 80], v => `Reach level ${v} in a run`, S => S.stats.bestLevel || 0),
  ...steps('res', 'Scientist', 'research', [3, 10, 25], v => `Finish ${v} research projects`, S => S.research.done.length),
  ...steps('crm', 'Carom', 'caroms', [100, 2000, 25000], v => `Make ${v.toLocaleString('en')} caroms (balls hitting balls)`, S => S.stats.caroms || 0),
  A('bank5', 'Billiards', 'Break 5 blocks with one ball after a wall bounce', 2, S => (S.stats.bestBank || 0) >= 5),
  A('tnt', 'Pyromaniac', 'Break 200 TNT blocks', 2, S => (S.stats.kinds.tnt || 0) >= 200),
  A('mirror', 'Hall of Mirrors', 'Break 100 mirror blocks', 2, S => (S.stats.kinds.mirror || 0) >= 100),
  A('comp', 'Best Friend', 'Raise a companion to level 10', 3, S => Object.values(S.comp.lv).some(l => l >= 10)),
  A('legend', 'Legendary', 'Find a legendary relic', 3, S => RELICS.some(r => r.rarity === 'legendary' && (S.relicN[r.id] || 0) > 0)),
];
