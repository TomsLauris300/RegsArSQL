// The prestige ladder. Every tier resets more, pays its own currency and buys things no other tier can:
//   1. Depth Reset  -> Core shards  -> Deep Core perks (config.js PERKS)       cyan
//   2. Ascension    -> Void Essence -> the Reforge chart (ascend.js)           violet
//   3. Core Breach  -> Embers       -> the Ember Forge (here)                  ember orange
//   Legacy Marks: a meta-currency paid by EVERY prestige of every tier, never reset, spent at the Monument.
import { fmtBig } from './config.js';

export const TIERS = [
  { n: 1, id: 'reset', name: 'Depth Reset', cur: 'Core shards', short: 'shards', color: '#6fe3ff', shop: 'Deep Core' },
  { n: 2, id: 'ascend', name: 'Ascension', cur: 'Void Essence', short: 'essence', color: '#c07aff', shop: 'Reforge chart' },
  { n: 3, id: 'breach', name: 'Core Breach', cur: 'Embers', short: 'embers', color: '#ff7a2a', shop: 'Ember Forge' },
];
export const LEGACY_COLOR = '#ffd36a';

// What each tier keeps and wipes, in words the confirm card shows before you commit.
export const KEEPS = {
  1: { keep: ['Core shards and Deep Core perks', 'Reforge chart, Ember Forge, Legacy', 'research, companions, relics, gear', 'milestones, orders, caches, trails', 'the Works: garden, stores, machines'],
    wipe: ['credits, goods and Workshop upgrades', 'talents and Warden boons', 'mods (Mod memory keeps some)', 'depth: back to the top'] },
  2: { keep: ['Void Essence and the Reforge chart', 'Ember Forge and Legacy', 'research, companions, relics, gear', 'milestones, orders, caches, trails', 'the Works: garden, stores, machines'],
    wipe: ['everything a Depth Reset wipes', 'Core shards and Deep Core perks'] },
  3: { keep: ['Embers and the Ember Forge', 'Legacy Marks and the Monument', 'research, companions, relics, gear', 'milestones, orders, caches, trails', 'Works beds, Logistics, stores and seeds'],
    wipe: ['everything an Ascension wipes', 'Void Essence and the Reforge chart (a quarter stays; Rekindle keeps more)', 'Works machines (not Logistics)'] },
};

// ---------------------------------------------------------------- tier 3: Core Breach
export const BREACH_MIN_LAYER = 100;
export const BREACH_MIN_ASC = 2;          // Ascensions needed since the last Breach
export const breachAscLeft = S => Math.max(0, BREACH_MIN_ASC - ((S.asc.n || 0) - (S.breach.ascAt || 0)));
export function embersFor(S, mul = 1) {
  if (S.maxLayer < BREACH_MIN_LAYER || breachAscLeft(S) > 0) return 0;
  const ess = Math.max(0, (S.stats.essenceEarned || 0) - (S.breach.essAt || 0));
  return Math.floor((5 * Math.pow((S.maxLayer - 80) / 20, 1.4) + Math.sqrt(ess) / 3) * Math.pow(1.25, S.breach.n || 0) * mul);
}

const F = (id, name, x, y, req, max, base, growth, desc, eff) => ({ id, name, x, y, req, max, base, growth, desc, eff });
export const FORGE = [
  F('heat', 'Furnace Heart', 3, 0, [], 30, 1, 1.7, l => `x${fmtBig(Math.pow(3, l))} damage, x${fmtBig(Math.pow(2, l))} value`, (m, l) => { m.dmgMul *= Math.pow(3, l); m.valueMul *= Math.pow(2, l); }),
  F('twin', 'Twin Bore', 1, 1, ['heat'], 3, 2, 2.5, l => l ? `A second launcher on your shoulder fires your recipe on its own at ${[0, 35, 50, 70][l]}% of your rate` : 'A second launcher that fires by itself', (m, l) => { m.twinBore = l; }),
  F('magma', 'Magma Core', 5, 1, ['heat'], 3, 2, 2.5, l => l ? `Balls melt through ${l >= 3 ? 'unlimited' : 4 * l} filler blocks per bounce; armor takes +${50 * l}% damage` : 'Balls melt filler and armor', (m, l) => { m.burrow += l >= 3 ? 99 : 4 * l; m.armorMul *= 1 + 0.5 * l; }),
  F('autoasc', 'Eternal Return', 0, 2, ['twin'], 1, 4, 1, () => 'Auto-Ascend: ascends by itself once Void Essence reaches your target and the run stalls', (m, l) => { m.autoAsc = l; }),
  F('rekindle', 'Rekindle', 2, 2, ['twin'], 3, 3, 2.0, l => `Keep ${25 * (l + 1)}% of every Reforge chart level through a Breach (25% without it)`, (m, l) => { m.rekindle = l; }),
  F('seams', 'Ember Seams', 4, 2, ['magma'], 3, 3, 2.2, l => l ? `Ember ore runs through the veins (${['', 'rare', 'common', 'rich'][l]}): each one bursts into fire and pays 5x gold` : 'Ember ore in the veins', (m, l) => { m.emberW = 2.5 * l; }),
  F('stoke', 'Stoked Shards', 6, 2, ['magma'], 10, 2, 1.8, l => `x${1 + l} Core shards and x${(1 + 0.5 * l).toFixed(1)} Void Essence`, (m, l) => { m.shardMul *= 1 + l; m.essMul *= 1 + 0.5 * l; }),
  F('deeptime', 'Deep Time', 1, 3, ['autoasc', 'rekindle'], 5, 3, 2.0, l => `Away earnings x${(1 + 0.5 * l).toFixed(1)}, kept up to ${4 * l} h longer; the lab runs x${(1 + 0.2 * l).toFixed(1)} faster`, (m, l) => { m.offlineMul *= 1 + 0.5 * l; m.offlineCapAdd += 4 * l; m.labSpeed *= 1 + 0.2 * l; }),
  F('pyre', 'Pyre Wardens', 5, 3, ['seams', 'stoke'], 3, 4, 2.4, l => `Wardens take x${1 + l} damage and drop ${l} extra cache${l > 1 ? 's' : ''}`, (m, l) => { m.wardenDmg *= 1 + l; m.wardenCaches += l; }),
  F('sun', 'The Second Sun', 3, 4, ['deeptime', 'pyre'], 1, 40, 1, () => 'Every collapsing layer erupts and scorches the next face for 30% of its health. x10 damage. Capstone', (m, l) => { if (l) { m.secondSun = true; m.dmgMul *= 10; } }),
];
export const forgeCost = (u, l) => Math.round(u.base * Math.pow(u.growth, l));
export const forgeAvailable = (S, u) => u.req.every(r => (S.breach.up[r] || 0) > 0);

// ---------------------------------------------------------------- Legacy Marks: paid by every prestige, kept forever
export function marksFor(tier, gain) {
  if (gain <= 0) return 0;
  if (tier === 1) return 1 + Math.floor(Math.sqrt(gain) / 3);
  if (tier === 2) return 5 + Math.floor(Math.sqrt(gain));
  return 25 + Math.floor(Math.sqrt(gain) * 3);
}
const L = (id, name, max, base, growth, desc, eff) => ({ id, name, max, base, growth, desc, eff });
export const LEGACY = [
  L('edge', 'Ancestral Edge', 40, 1, 1.45, l => `x${fmtBig(Math.pow(1.5, l))} damage`, (m, l) => { m.dmgMul *= Math.pow(1.5, l); }),
  L('heir', 'Heirloom Ledger', 40, 1, 1.45, l => `x${fmtBig(Math.pow(1.5, l))} sale value`, (m, l) => { m.valueMul *= Math.pow(1.5, l); }),
  L('hands', 'Old Hands', 10, 2, 1.9, l => l ? `Every run starts with Ball damage, Fire rate and Magazine at level ${2 * l}` : 'Runs start from scratch', (m, l) => { m.headUps = 2 * l; }),
  L('orders', 'Standing Orders', 1, 6, 1, () => 'The Foreman auto-buyer is yours from the first minute, no research needed', (m, l) => { if (l) m.foreman = true; }),
  L('resonance', 'Resonance', 10, 3, 1.9, l => `+${15 * l}% Core shards, Void Essence and Embers`, (m, l) => { m.shardMul *= 1 + 0.15 * l; m.essMul *= 1 + 0.15 * l; m.emberMul *= 1 + 0.15 * l; }),
  L('watch', 'Long Watch', 5, 2, 2.0, l => `Away earnings x${(1 + 0.4 * l).toFixed(1)}`, (m, l) => { m.offlineMul *= 1 + 0.4 * l; }),
  L('burrow', 'Ancestral Drill', 5, 3, 2.2, l => `+${l} filler burrow for every ball`, (m, l) => { m.burrow += l; }),
];
export const legacyCost = (u, l) => Math.round(u.base * Math.pow(u.growth, l));

// mods from tier 3 + Legacy (called from computeMods)
export function applyPrestige(S, m) {
  for (const u of FORGE) { const l = (S.breach && S.breach.up[u.id]) || 0; if (l) u.eff(m, l); }
  for (const u of LEGACY) { const l = (S.legacy && S.legacy.up[u.id]) || 0; if (l) u.eff(m, l); }
}
