// GEAR, world loot and the glue for the loot systems (collection finds and boosts).
// Gear: six equipment slots, six rarities, an item level from the depth it dropped at, 1-4 random
// affixes from a big pool, and unique powers on Legendary and Mythic pieces. Salvage into dust;
// spend dust to upgrade (+1..+10) and reroll affixes. Items, finds and boosts pop out of blocks as
// glowing pixel sprites (Rare and better throw a light beam), hover, then zip into the player.
import * as THREE from 'three';
import { fmtBig, valueScale, stratumOf, BLOCKS } from './config.js';
import { gearCanvas, gearURL, findCanvas, findURL, boostCanvas, boostURL, img, GEM_COLS, RAR_COL, GEAR_VARIANTS, Spr, ramp } from './art/item-icons.js';
import { ICONS } from './art/icons.js';
import { FINDS, FIND_BY_ID, SET_BY_ID, SETS, rollFind, dupeDust, hasFind, setDone, foundCount, applyCollection, collectionTab, collectAct, STAR_COL } from './collect.js';
import { BOOSTS, BOOST_BY_ID, rollBoost, applyBoosts, hudRow, boostsTab, boostsAct, MAX_STACK, fmtT } from './boosts.js';
import { dayKey } from './daily.js';
import { sfx } from './audio.js';
import { ico } from './art/ui-icons.js';

const fmt = n => fmtBig(n);
export const SLOTS = [
  { id: 'helm', name: 'Helmet', bases: ["Miner's Helmet", 'Visored Helm', 'Goggle Cap'] },
  { id: 'gloves', name: 'Gloves', bases: ['Gauntlets', 'Knuckle Gloves', 'Claw Gloves'] },
  { id: 'rig', name: 'Rig', bases: ['Work Vest', 'Tank Harness', 'Cuirass'] },
  { id: 'boots', name: 'Boots', bases: ['Work Boots', 'Greaves', 'Spring Boots'] },
  { id: 'charm', name: 'Charm', bases: ['Amulet', 'Runestone', 'Totem'] },
  { id: 'core', name: 'Core', bases: ['Power Core', 'Reactor Cell', 'Crystal Core'] },
];
export const SLOT_BY_ID = Object.fromEntries(SLOTS.map(s => [s.id, s]));
// n: affix count range; mul: affix strength; w: base drop weight
export const RARITY = [
  { id: 'common', name: 'Common', n: [1, 1], mul: 1, w: 600, dust: 2 },
  { id: 'uncommon', name: 'Uncommon', n: [1, 2], mul: 1.25, w: 270, dust: 5 },
  { id: 'rare', name: 'Rare', n: [2, 3], mul: 1.6, w: 100, dust: 12 },
  { id: 'epic', name: 'Epic', n: [3, 3], mul: 2, w: 26, dust: 30 },
  { id: 'legendary', name: 'Legendary', n: [3, 4], mul: 2.5, w: 5, dust: 75 },
  { id: 'mythic', name: 'Mythic', n: [4, 4], mul: 3.2, w: 0.8, dust: 180 },
].map((r, i) => ({ ...r, col: RAR_COL[i] }));

// Affixes. base: strength of a Common at item level 1 (best roll). flat: grows slower with level. int: whole numbers.
const A = (id, name, base, slots, eff, o = {}) => ({ id, name, base, slots, eff, ...o });
const pc = k => (m, v) => { m[k] *= 1 + v / 100; };
export const AFFIXES = [
  A('dmg', 'Ball damage', 7, ['gloves', 'core'], pc('dmgMul'), { pre: 'Brutal' }),
  A('rate', 'Fire rate', 5, ['gloves', 'core'], pc('rateMul'), { pre: 'Swift' }),
  A('crit', 'Crit chance', 2.5, ['helm', 'gloves'], (m, v) => { m.critAdd += v; }, { flat: true, pre: 'Keen' }),
  A('critd', 'Crit damage', 0.15, ['helm', 'gloves'], (m, v) => { m.critMulAdd += v; }, { flat: true, x: true, pre: 'Savage' }),
  A('value', 'Ore value', 6, ['rig', 'charm'], pc('valueMul'), { pre: 'Gilded' }),
  A('luck', 'Gear & find chance', 8, ['helm', 'charm'], pc('lootLuck'), { pre: 'Lucky' }),
  A('magnet', 'Magnet radius', 10, ['boots', 'rig'], pc('magnetMul'), { pre: 'Magnetic' }),
  A('sack', 'Sack size', 8, ['rig', 'boots'], pc('carryMul'), { pre: 'Roomy' }),
  A('boostT', 'Boost duration', 8, ['charm', 'helm'], pc('boostTime'), { pre: 'Lasting' }),
  A('cache', 'Cache luck', 8, ['charm'], pc('cacheLuck'), { pre: 'Fortunate' }),
  A('combo', 'Combo window', 8, ['helm', 'boots'], pc('comboTime'), { flat: true, pre: 'Rhythmic' }),
  A('refine', 'Refinery speed', 10, ['rig', 'core'], pc('refineMul'), { pre: 'Smelting' }),
  A('warden', 'Armor & Warden dmg', 10, ['core', 'gloves'], pc('armorMul'), { pre: 'Wardbreaker' }),
  A('blast', 'Blast radius', 6, ['core', 'gloves'], pc('blastRadMul'), { flat: true, pre: 'Volatile' }),
  A('xp', 'XP gain', 8, ['helm', 'charm'], pc('xpMul'), { pre: 'Wise' }),
  A('power', 'Power-up time', 10, ['boots', 'charm'], pc('powerMul'), { flat: true, pre: 'Charged' }),
  A('rico', 'Ricochet damage', 6, ['gloves', 'boots'], (m, v) => { m.ricoAdd += v / 100; }, { flat: true, pre: 'Ricochet' }),
  A('bounce', 'Bounces', 1, ['boots', 'core'], (m, v) => { m.bounceAdd += v; }, { int: true, pre: 'Bouncing' }),
  A('tnt', 'TNT damage', 15, ['gloves', 'core'], pc('tntMul'), { pre: 'Explosive' }),
  A('chain', 'Chain & blast dmg', 8, ['core', 'helm'], pc('chainDmgMul'), { pre: 'Arcing' }),
  A('turret', 'Turret damage', 10, ['core', 'rig'], pc('turretDmgMul'), { pre: "Engineer's" }),
  A('drone', 'Drone speed', 10, ['rig', 'boots'], pc('droneSpeedMul'), { flat: true, pre: 'Hasty' }),
  A('dust', 'Dust gain', 10, ['charm', 'rig'], pc('dustMul'), { pre: 'Dusty' }),
  A('capsule', 'Capsule chance', 10, ['boots', 'charm'], pc('capsuleMul'), { flat: true, pre: 'Sparking' }),
  A('gold', 'Gold vein chance', 0.5, ['charm', 'gloves'], (m, v) => { m.goldChance += v / 100; }, { flat: true, pre: 'Golden' }),
  A('splash', 'Impact splash', 3, ['gloves', 'core'], (m, v) => { m.splashAdd += v / 100; }, { flat: true, pre: 'Shattering' }),
  A('balls', 'Balls in flight', 1, ['core', 'gloves'], (m, v) => { m.ballsAdd += v; }, { int: true, minR: 2, pre: 'Hydra' }),
  A('rarity', 'Gear rarity', 6, ['charm', 'helm'], pc('rarLuck'), { flat: true, pre: 'Prized' }),
];
export const AFX = Object.fromEntries(AFFIXES.map(a => [a.id, a]));
// Unique powers (Legendary and Mythic). k = 1 for Legendary, 1.5 for Mythic.
const U = (id, slot, name, desc, eff) => ({ id, slot, name, desc, eff });
export const UNIQUES = [
  U('deadeye', 'helm', 'Deadeye Visor', k => `Bank shots always crit, +${Math.round(25 * k)}% crit damage`, (m, k) => { m.deadeye = true; m.critMulAdd += 0.25 * k; }),
  U('lamp', 'helm', "Prospector's Lamp", k => `x${(1 + k).toFixed(1)} gear and find chance`, (m, k) => { m.lootLuck *= 1 + k; }),
  U('hydra', 'gloves', 'Hydra Grips', k => `+${k > 1 ? 2 : 1} extra ball every shot`, (m, k) => { m.extraShots += k > 1 ? 2 : 1; }),
  U('sapper', 'gloves', "Sapper's Mitts", k => `TNT x${(2.5 * k).toFixed(1)} damage, +${Math.round(40 * k)}% TNT radius`, (m, k) => { m.tntMul *= 2.5 * k; m.tntRad *= 1 + 0.4 * k; }),
  U('mule', 'rig', 'Mule Harness', k => `x${(1 + 0.6 * k).toFixed(1)} sack size, +${Math.round(60 * k)}% magnet`, (m, k) => { m.carryMul *= 1 + 0.6 * k; m.magnetMul *= 1 + 0.6 * k; }),
  U('vest', 'rig', "Foreman's Vest", k => `+${k > 1 ? 2 : 1} free drone, drones +${Math.round(50 * k)}% speed, turrets +${Math.round(30 * k)}% rate`, (m, k) => { m.droneAdd += k > 1 ? 2 : 1; m.droneSpeedMul *= 1 + 0.5 * k; m.turretRateMul *= 1 + 0.3 * k; }),
  U('quake', 'boots', 'Quakewalkers', k => `Walls cave in at ${Math.round(20 + 8 * k)}% instead of 20%`, (m, k) => { m.collapseAt += 0.08 * k; }),
  U('treads', 'boots', 'Gravity Treads', k => `Power-ups last x${(1 + k).toFixed(1)}, +${Math.round(60 * k)}% capsules`, (m, k) => { m.powerMul *= 1 + k; m.capsuleMul *= 1 + 0.6 * k; }),
  U('midas', 'charm', 'Midas Charm', k => `${Math.round(4 * k)}% of blocks drop gold, +${Math.round(25 * k)}% ore value`, (m, k) => { m.goldChance += 0.04 * k; m.valueMul *= 1 + 0.25 * k; }),
  U('hourglass', 'charm', 'Hourglass', k => `Boosts last +${Math.round(50 * k)}%, every block broken adds ${(0.04 * k).toFixed(2)} s to running boosts`, (m, k) => { m.boostTime *= 1 + 0.5 * k; m.hourglass += 0.04 * k; }),
  U('reactor', 'core', 'Chain Reactor', k => `${Math.round(6 * k)}% of broken blocks explode`, (m, k) => { m.explodeChance += 0.06 * k; }),
  U('singular', 'core', 'Singularity Core', k => `+${Math.round(3 * k)} balls in flight, +${Math.round(30 * k)}% damage`, (m, k) => { m.ballsAdd += Math.round(3 * k); m.dmgMul *= 1 + 0.3 * k; }),
];
export const UNQ = Object.fromEntries(UNIQUES.map(u => [u.id, u]));

// ---------------------------------------------------------------- numbers
const lvlMul = (il, flat) => flat ? 1 + 0.01 * Math.min(il, 200) : 1 + 0.03 * Math.min(il, 400);
export function afxVal(it, [id, roll]) {
  const a = AFX[id], up = it.up || 0;
  if (a.int) return Math.max(1, Math.round(a.base * (1 + it.r * 0.22) * (0.6 + 0.4 * roll))) + (up >= 10 ? 1 : 0);
  return a.base * RARITY[it.r].mul * lvlMul(it.il, a.flat) * (0.55 + 0.45 * roll) * (1 + 0.1 * up);
}
export function afxText(id, v) {
  const a = AFX[id];
  if (a.int) return `+${v} ${a.name.toLowerCase()}`;
  if (a.x) return `+${v.toFixed(2)}x ${a.name.toLowerCase()}`;
  return `+${v < 10 ? v.toFixed(1) : fmt(Math.round(v))}% ${a.name.toLowerCase()}`;
}
const uk = it => it.r >= 5 ? 1.5 : 1;
export function itemStats(it) { const o = {}; for (const af of it.a) o[af[0]] = (o[af[0]] || 0) + afxVal(it, af); return o; }
export function power(it) {
  let p = 0; for (const af of it.a) { const a = AFX[af[0]]; p += a.int ? afxVal(it, af) * 1.6 : afxVal(it, af) / a.base / lvlMul(1, a.flat); }
  return Math.round(10 * p + (it.u ? 30 * uk(it) * lvlMul(it.il) : 0));
}
export const upCostDust = it => Math.round([4, 8, 16, 32, 64, 128][it.r] * Math.pow(1.4, it.up) * (1 + it.il / 50));
export const upCostCr = it => Math.round(25 * valueScale(it.il) * Math.pow(1.5, it.up));
export const rerollCost = it => Math.round([6, 12, 25, 50, 100, 200][it.r] * (1 + it.il / 50) * Math.pow(1.5, it.rr || 0));
export const salvageDust = (it, m) => Math.max(1, Math.round(RARITY[it.r].dust * (1 + it.il / 50) * (1 + 0.4 * (it.up || 0)) * (m ? m.dustMul : 1)));
export const bagCost = n => Math.round(60 * Math.pow(1.7, n));
export const BAG_BASE = 30, BAG_MAX_N = 6;
export function itemName(it) {
  if (it.u) return (it.r >= 5 ? 'Mythic ' : '') + UNQ[it.u].name;
  const b = SLOT_BY_ID[it.s].bases[it.v % GEAR_VARIANTS];
  return it.a.length ? `${AFX[it.a[0][0]].pre} ${b}` : b;
}
export const itemURL = it => gearURL(it.s, it.r, it.v, GEM_COLS[it.g % GEM_COLS.length]);

// ---------------------------------------------------------------- generation
export function rollRarity(minR = 0, luck = 1, depth = 1, rng = Math.random) {
  const w = RARITY.map((r, i) => i < minR ? 0 : r.w * (i >= 2 ? Math.pow(luck * (1 + depth / 80), i - 1) : 1));
  let t = w.reduce((a, b) => a + b, 0), x = rng() * t;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return i; }
  return minR;
}
export function makeItem(S, il, r, slot, rng = Math.random) {
  const s = slot || SLOTS[Math.floor(rng() * SLOTS.length)].id;
  const R = RARITY[r], n = R.n[0] + Math.floor(rng() * (R.n[1] - R.n[0] + 1));
  const pool = AFFIXES.filter(a => a.slots.includes(s) && r >= (a.minR || 0)), a = [];
  // slot affixes first, then any affix (lower odds) for variety
  const any = AFFIXES.filter(x => !x.slots.includes(s) && r >= (x.minR || 0) && !x.int);
  while (a.length < n) {
    const src = rng() < 0.75 && pool.some(x => !a.some(y => y[0] === x.id)) ? pool : any;
    const c = src.filter(x => !a.some(y => y[0] === x.id)); if (!c.length) break;
    a.push([c[Math.floor(rng() * c.length)].id, Math.round(rng() * 100) / 100]);
  }
  const uq = r >= 4 ? UNIQUES.filter(u => u.slot === s) : null;
  const L = S.loot;
  return { id: L.nid++, s, r, il: Math.max(1, Math.round(il)), up: 0, v: Math.floor(rng() * GEAR_VARIANTS), g: Math.floor(rng() * GEM_COLS.length), a, u: uq ? uq[Math.floor(rng() * uq.length)].id : null, lock: r >= 4, rr: 0, n: true };
}

export function applyGear(S, m) {
  const L = S.loot;
  for (const sl in L.eq) {
    const it = L.items.find(x => x.id === L.eq[sl]); if (!it) continue;
    for (const af of it.a) { const a = AFX[af[0]]; if (a) a.eff(m, afxVal(it, af)); }
    if (it.u && UNQ[it.u]) UNQ[it.u].eff(m, uk(it));
  }
}
// One hook for computeMods: gear, collection and active boosts.
export function applyLoot(S, m) {
  Object.assign(m, { lootLuck: m.lootLuck ?? 1, boostTime: m.boostTime ?? 1, dustMul: m.dustMul ?? 1, cacheLuck: m.cacheLuck ?? 1, rarLuck: m.rarLuck ?? 1, hourglass: m.hourglass ?? 0 });
  if (!S.loot) return;
  applyGear(S, m); applyCollection(S, m); applyBoosts(S, m);
}

// ---------------------------------------------------------------- shared CSS (tabs, HUD row, cards)
const CSS = `
.pxi{image-rendering:pixelated;image-rendering:crisp-edges;display:block}
.lt-head{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline;margin:0 0 8px}.lt-head b{color:var(--acc);font-weight:400;font-size:24px}
.lt-h{font-weight:400;font-size:20px;color:var(--acc);margin:10px 0 6px;letter-spacing:1px}
.lt-gear{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(250px,310px);gap:12px;align-items:start}
.lt-eq{display:grid;grid-template-columns:repeat(2,70px);gap:6px}
.lt-slot,.lt-it{position:relative;width:70px;height:70px;min-height:0;padding:0;display:grid;place-items:center;border:2px solid var(--rc,#3a2f22);background:radial-gradient(circle at 50% 45%,color-mix(in srgb,var(--rc,#3a2f22) 30%,transparent),#110e0b 70%)}
.lt-it{width:100%;height:auto;aspect-ratio:1}
.lt-slot .lbl{font-size:13px;color:#6a5a48;text-align:center;line-height:1}.lt-slot .pxi,.lt-it .pxi{width:56px;height:56px}
.lt-slot.sel,.lt-it.sel{outline:3px solid #fff;outline-offset:-1px}
.lt-it .up,.lt-slot .up{position:absolute;left:3px;top:1px;font-size:14px;color:#fff;text-shadow:1px 1px 0 #000}
.lt-it .lk,.lt-slot .lk{position:absolute;right:3px;top:1px;font-size:13px;color:#ffd25a;text-shadow:1px 1px 0 #000}
.lt-it .nw{position:absolute;right:3px;bottom:2px;font-size:11px;background:#ff5a3a;color:#fff;padding:0 3px;border:1px solid #000}
.lt-it .eq{position:absolute;left:3px;bottom:1px;font-size:12px;color:#9fffa0;text-shadow:1px 1px 0 #000}
.lt-it .uparr{position:absolute;left:3px;bottom:0;font-size:16px;color:#7aff7a;text-shadow:1px 1px 0 #000}
.lt-inv{display:grid;grid-template-columns:repeat(auto-fill,minmax(62px,1fr));gap:5px}
.lt-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}.lt-tools button{padding:2px 10px;font-size:16px}
.lt-det{border:2px solid var(--rc);background:#14110d;padding:10px;display:grid;gap:6px;position:sticky;top:0}
.lt-dt{display:flex;gap:10px;align-items:center}.lt-dt .pxi{width:72px;height:72px;flex:none;background:radial-gradient(circle,color-mix(in srgb,var(--rc) 35%,transparent),transparent 70%)}
.lt-nm{font-size:24px;line-height:1;color:var(--rc)}
.lt-afx{display:grid;gap:2px;font-size:18px}.lt-afx div{display:flex;justify-content:space-between;align-items:center;gap:6px}.lt-afx button{min-height:32px;padding:0 8px;font-size:14px}
.lt-uq{color:#ffd25a;font-size:17px;border-top:1px dashed #6a5020;padding-top:4px}
.lt-cmp{font-size:16px;display:grid;gap:1px}.lt-cmp .cp{color:#7aff7a}.lt-cmp .cn{color:#ff7a5a}
.lt-btns{display:flex;flex-wrap:wrap;gap:6px}.lt-btns button{flex:1 1 auto;font-size:17px;padding:4px 8px}
.lt-stats{font-size:15px;color:var(--mute);margin-top:8px;max-width:146px;line-height:1.15}
.lt-sets{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.lt-set{border:2px solid #3a2f22;background:#14110d;padding:8px 10px;display:grid;gap:5px}.lt-set.full{border-color:var(--sc);box-shadow:inset 0 0 18px color-mix(in srgb,var(--sc) 25%,transparent)}
.lt-st{display:flex;justify-content:space-between;align-items:baseline}.lt-st b{font-weight:400;font-size:20px;color:var(--sc)}
.lt-bar{height:5px;background:#2a231a}.lt-bar i{display:block;height:100%;background:var(--sc)}
.lt-row{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
.lt-f{position:relative;min-height:0;padding:2px;aspect-ratio:1;display:grid;place-items:center;border:2px solid #2a231a;background:#0e0c09}.lt-f .pxi{width:100%;height:auto;max-width:48px}
.lt-f.h.s1{border-color:#5a5048}.lt-f.h.s2{border-color:#3a6ab0}.lt-f.h.s3{border-color:#c08020;box-shadow:inset 0 0 10px #ffa42444}.lt-f.sel{outline:2px solid #fff}
.lt-f em{position:absolute;right:2px;bottom:0;font-style:normal;font-size:12px;color:#fff;text-shadow:1px 1px 0 #000}
.lt-bon{color:#c8b898}.lt-set.full .lt-bon b{color:var(--sc);font-weight:400}.lt-where{font-size:14px;color:#7a6a58}
.lt-detail{display:flex;gap:12px;align-items:center;border:2px solid var(--acc);background:#1a150e;padding:8px 10px;margin-bottom:10px}.lt-detail>div:nth-child(2){flex:1}.lt-detail .lt-big .pxi{width:80px;height:80px}
.lt-desc{color:#e8d8b8;font-size:18px;margin:2px 0}
.lt-bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}
.lt-b{display:flex;gap:8px;align-items:center;border:2px solid color-mix(in srgb,var(--c,#3a2f22) 50%,#3a2f22);background:#14110d;padding:6px 8px}.lt-b.lockd{opacity:.5}
.lt-bi{position:relative;flex:none}.lt-bi .pxi{width:56px;height:56px}.lt-bi em{position:absolute;right:-4px;bottom:-4px;font-style:normal;font-size:18px;color:#fff;text-shadow:1px 1px 0 #000,-1px -1px 0 #000}
.lt-bt{flex:1;display:grid;line-height:1.1}.lt-bt b{font-weight:400;font-size:20px;color:var(--c,var(--ink))}.lt-b button{flex:none;min-width:84px}
.pxi.sil{filter:brightness(0) opacity(.45)}
.lt-act{display:flex;flex-wrap:wrap;gap:8px}.lt-ab{display:flex;gap:8px;align-items:center;border:2px solid var(--c);padding:4px 10px;background:#14110d}.lt-ab div{display:grid;line-height:1.1}.lt-ab b{font-weight:400;color:var(--c)}.lt-ab em{font-style:normal;font-size:24px;color:#fff}.lt-ab .pxi{width:40px;height:40px}
#boostRow{position:absolute;left:50%;top:8px;transform:translateX(-50%);display:flex;gap:8px;z-index:3;pointer-events:auto}
#boostRow:empty{display:none}
#boostRow .bz{position:relative;width:46px;height:46px;border-radius:50%;padding:0;min-height:0;border:0;background:conic-gradient(var(--c) calc(var(--p)*1%),#1a1612 0);display:grid;place-items:center;box-shadow:0 0 0 2px #000}
#boostRow .bz img{width:40px;height:40px;border-radius:50%;background:#0e0c09;image-rendering:pixelated;padding:3px}
#boostRow .bz span{position:absolute;bottom:-12px;left:50%;transform:translateX(-50%);font-size:15px;line-height:1;color:#fff;text-shadow:1px 1px 0 #000,-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000;white-space:nowrap}
#boostRow .bz.low img{animation:bzlow .4s infinite alternate}
#boostRow .bh{height:36px;min-height:0;padding:0 10px;font-size:17px;display:flex;align-items:center;gap:4px;background:rgba(12,10,8,.86);border:2px solid #4ae05a;color:#c8ffb0;animation:bzhint 1.2s infinite alternate}
#boostRow .bh .pxi{width:24px;height:24px}
@keyframes bzlow{to{opacity:.4}}@keyframes bzhint{to{border-color:#1a5a2a}}
body.touch #boostRow .bz{width:54px;height:54px}body.touch #boostRow .bz img{width:48px;height:48px}body.touch #boostRow .bh{height:48px}
#lootFeed{position:absolute;right:14px;top:46%;display:grid;gap:6px;justify-items:end;pointer-events:none;z-index:3}
.lf{display:flex;align-items:center;gap:8px;padding:4px 12px 4px 6px;background:rgba(12,10,8,.9);border:2px solid var(--rc);box-shadow:0 0 12px color-mix(in srgb,var(--rc) 40%,transparent);animation:lfin .3s ease-out,lfout .4s 2.8s forwards;max-width:300px}
.lf .pxi{width:44px;height:44px;flex:none}.lf b{display:block;font-weight:400;font-size:18px;color:var(--rc);line-height:1}.lf span{font-size:14px;color:#c8b898;line-height:1.1;display:block}
@keyframes lfin{from{transform:translateX(60px);opacity:0}}@keyframes lfout{to{transform:translateX(40px);opacity:0}}
#findCard{position:absolute;left:50%;top:22%;transform:translateX(-50%);display:none;flex-direction:column;align-items:center;text-align:center;padding:12px 26px 14px;background:rgba(14,11,8,.95);border:3px solid var(--rc);box-shadow:0 0 0 3px #000,0 0 40px color-mix(in srgb,var(--rc) 55%,transparent);z-index:5;pointer-events:none;min-width:280px}
#findCard.on{display:flex;animation:fcin 3.6s ease-out forwards}
#findCard .fr{position:relative;width:112px;height:112px;display:grid;place-items:center}
#findCard .fr::before{content:'';position:absolute;inset:-26px;background:repeating-conic-gradient(color-mix(in srgb,var(--rc) 45%,transparent) 0 10deg,transparent 10deg 30deg);border-radius:50%;animation:fcspin 6s linear infinite;mask:radial-gradient(circle,#000 30%,transparent 70%);-webkit-mask:radial-gradient(circle,#000 30%,transparent 70%)}
#findCard .pxi{width:96px;height:96px;position:relative;animation:fcbob 1.2s ease-in-out infinite alternate}
#findCard .k{font-size:15px;letter-spacing:4px;color:var(--rc)}#findCard b{font-weight:400;font-size:34px;color:#fff2d8;line-height:1}#findCard p{margin:4px 0 0;font-size:17px;color:#d8c8a8}
@keyframes fcin{0%{opacity:0;transform:translateX(-50%) scale(.6)}7%{opacity:1;transform:translateX(-50%) scale(1.08)}12%{transform:translateX(-50%) scale(1)}86%{opacity:1}100%{opacity:0}}
@keyframes fcspin{to{transform:rotate(360deg)}}@keyframes fcbob{to{transform:translateY(-5px)}}
body.touch #lootFeed{top:46%;right:auto;left:calc(10px + env(safe-area-inset-left));justify-items:start}body.touch .lf{max-width:210px;padding:3px 8px 3px 4px}body.touch .lf .pxi{width:28px;height:28px}body.touch .lf span{display:none}
body.touch #boostRow{left:auto;right:10px;top:150px;transform:none;flex-direction:row-reverse}
body.touch #findCard{top:16%;zoom:.72}
body.touch .ov .card .lt-afx button{min-height:44px;min-width:64px}body.touch .ov .card .lt-tools button{min-height:48px}body.touch .ov .card .lt-btns button{min-height:56px}
body.touch .ov .card .lt-it,body.touch .ov .card .lt-slot,body.touch .ov .card .lt-f{min-height:0;min-width:0}body.touch .ov .card .lt-b button{min-height:56px}
@media(max-width:900px){.lt-gear{grid-template-columns:auto minmax(0,1fr)}.lt-det{grid-column:1/-1;order:-1;position:static}}
`;

// make a few of the procedural icons available to ico() / reveal cards via the shared ICONS table
function registerIcon(name, cv) {
  if (ICONS[name]) return;
  const n = cv.width, d = cv.getContext('2d').getImageData(0, 0, n, n).data, pal = {}, map = new Map();
  const CH = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNPQRSTUVWXYZ!#$%&*+-=?@^_~:;<>';
  const rows = [];
  for (let y = 0; y < n; y++) {
    let r = '';
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4; if (!d[i + 3]) { r += '.'; continue; }
      const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      if (!map.has(k)) { if (map.size >= CH.length) return; const c = CH[map.size]; map.set(k, c); pal[c] = '#' + k.toString(16).padStart(6, '0'); }
      r += map.get(k);
    }
    rows.push(r);
  }
  ICONS[name] = { rows, pal };
}
function dustCanvas() {
  const s = new Spr(), m = (h, sh, o = {}) => ({ r: ramp(h), sh, ...o });
  s.ellipse(10, 14, 8, 4.5, m('#b89ae8', 'sphere')).ellipse(10, 11.5, 5.5, 3.5, m('#d8c0ff', 'sphere')).ellipse(10, 9.5, 2.8, 2, m('#f4e8ff', 'sphere'));
  for (const [x, y] of [[4, 4], [15, 3], [16, 8], [3, 9]]) { s.dot(x, y, '#ffffff'); s.dot(x + 1, y, '#c8a8ff'); s.dot(x - 1, y, '#c8a8ff'); s.dot(x, y + 1, '#c8a8ff'); s.dot(x, y - 1, '#c8a8ff'); }
  return s.canvas();
}
let dustSrc = ''; function dustImg() { if (!dustSrc) dustSrc = dustCanvas().toDataURL(); return dustSrc; }

// ---------------------------------------------------------------- the controller
const BEAM_N = 32;
function beamTex() {
  const c = document.createElement('canvas'); c.width = 8; c.height = BEAM_N; const g = c.getContext('2d');
  for (let y = 0; y < BEAM_N; y++) { const a = Math.pow(y / BEAM_N, 1.4); for (let x = 0; x < 8; x++) { const e = 1 - Math.abs(x - 3.5) / 4; g.fillStyle = `rgba(255,255,255,${(a * e * e).toFixed(3)})`; g.fillRect(x, y, 1, 1); } }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
}
const FIRST_ITEM = 380, FIRST_FIND = 1000, FIND_MIN = 550;   // blocks: pity floors so a new player meets each system early; no random finds before FIND_MIN
const ITEM_P = 1 / 1000, FIND_P = 1 / 2600;
const TYPE_MUL = { gold: 3, relic: 6, vault: 8, keystone: 3, capsule: 2, crystal: 1.4, prism: 1.5, well: 1.5, void: 1.5, lucky: 6 };

export class Loot {
  constructor(G) {
    this.G = G; this.world = []; this.texCache = new Map(); this.cardQ = []; this.cardT = 0; this.hudT = 0; this.loginChecked = false;
    if (!document.getElementById('lootCss')) { const st = document.createElement('style'); st.id = 'lootCss'; st.textContent = CSS; document.head.appendChild(st); }
    this.beam = beamTex();
    try {
      registerIcon('loot_item', gearCanvas('helm', 4, 1, GEM_COLS[1])); registerIcon('loot_find', findCanvas('q_ammo'));
      registerIcon('loot_boost', boostCanvas('lucky')); registerIcon('dust', dustCanvas()); registerIcon('loot_gem', findCanvas('g_star'));
      registerIcon('item', gearCanvas('gloves', 3, 0, GEM_COLS[3])); registerIcon('boost', boostCanvas('golden')); registerIcon('find', findCanvas('g_star'));
    } catch (e) { /* icons are optional */ }
    G.grantBoost = (id, src) => this.grantBoost(id, src);
    G.grantItem = (minR, src) => this.grantItem(minR, src);
  }
  get S() { return this.G.S; }
  // ------------------------------------------------ unlocks
  unlock(key, tab, icon, desc) {
    const S = this.S; if (S.flags[key]) return;
    S.flags[key] = true; S.unlNew = S.unlNew || {}; S.unlNew[tab] = true;
    if (!this.G.manual) this.G.ui.reveal?.({ id: tab, kind: 'tab', icon, name: tab, desc });
  }
  openTab(tab) {
    const G = this.G; if (!G.started || G.paused) return;
    if (!G.shopOpen) G.api.openShop('workshop');
    G.ui.tab = tab; G.ui.renderShop();
  }
  // ------------------------------------------------ hooks from the game
  onBreak(b, L, p, o = {}) {
    const G = this.G, S = this.S, m = G.m, Lt = S.loot;
    if (m.hourglass) for (const id in Lt.act) if (Lt.act[id] > 0) Lt.act[id] = Math.min(MAX_STACK, Lt.act[id] + m.hourglass);
    if (b.boss) return;
    Lt.since++; Lt.fsince++;
    const tm = TYPE_MUL[b.type] || 1, elite = L.ax ? 2 : L.rich ? 1.3 : 1, luck = m.lootLuck;
    const pi = ITEM_P * tm * elite * luck * (1 + Lt.since / 700);
    if ((!S.stats.items && S.stats.blocks >= FIRST_ITEM && !this.world.some(w => w.kind === 'item')) || Math.random() < pi) {
      const r = rollRarity(tm >= 3 ? 1 : 0, m.rarLuck, L.n);
      this.spawn('item', makeItem(S, L.n, r), p); Lt.since = 0;
    }
    if (L.n >= 2 && S.stats.blocks >= FIND_MIN) {
      const pf = FIND_P * tm * elite * luck * (1 + Lt.fsince / 1600);
      if ((!S.stats.finds && S.stats.blocks >= FIRST_FIND && !this.world.some(w => w.kind === 'find')) || Math.random() < pf) { this.spawn('find', rollFind(L.n), p); Lt.fsince = 0; }
    }
  }
  onWarden(n, p) {
    const S = this.S, seen = S.loot.wardenSeen = S.loot.wardenSeen || [], first = !seen.includes(n);
    this.spawn('item', makeItem(S, n, rollRarity(2, this.G.m.rarLuck, n)), p);
    if (Math.random() < 0.3) this.spawn('item', makeItem(S, n, rollRarity(1, this.G.m.rarLuck, n)), p);
    if (first || Math.random() < 0.3 * this.G.m.lootLuck) this.spawn('find', rollFind(n, 'warden'), p);
    if (Math.random() < 0.35) this.spawn('boost', rollBoost(), p);
    if (first) seen.push(n);
  }
  onElite(L, p) {
    const m = this.G.m;
    if (Math.random() < 0.5) this.spawn('item', makeItem(this.S, L.n, rollRarity(1, m.rarLuck, L.n)), p);
    if (this.S.stats.blocks >= FIND_MIN && Math.random() < 0.12 * m.lootLuck) this.spawn('find', rollFind(L.n, 'kit'), p);
    if (Math.random() < 0.25) this.spawn('boost', rollBoost(), p);
  }
  onQuest() { const S = this.S; if ((!S.stats.boostsGot && S.quest.i >= 9) || (S.quest.i >= 9 && Math.random() < 0.2)) this.grantBoost(null, "Foreman's order"); }
  onDaily(streak) { for (let i = 0; i < Math.min(3, 1 + Math.floor(streak / 3)); i++) this.grantBoost(null, 'daily'); }
  // reel rewards from caches.js: item / boost / find
  cacheReward(rw) {
    const S = this.S;
    if (rw.k === 'item') { const it = makeItem(S, Math.max(S.maxLayer, 1), rollRarity(rw.x || 0, this.G.m.rarLuck, S.maxLayer)); this.addItem(it, true); }
    else if (rw.k === 'boost') this.grantBoost(rw.x || null, 'cache');
    else if (rw.k === 'find') this.addFind(rollFind(S.maxLayer, 'kit'), true);
    else return false;
    return true;
  }
  grantBoost(id, src) {
    const S = this.S; id = id && BOOST_BY_ID[id] ? id : rollBoost();
    S.loot.boosts[id] = (S.loot.boosts[id] || 0) + 1; S.stats.boostsGot = (S.stats.boostsGot || 0) + 1;
    if (!S.loot.bseen.includes(id)) S.loot.bseen.push(id);
    const b = BOOST_BY_ID[id];
    this.unlock('boosts', 'Boosts', 'loot_boost', 'Timed brews you drink when it counts. Tap the boost row at the top of the screen, or Workshop > Boosts.');
    if (!this.G.manual) { this.feed(boostURL(id), `+1 ${b.name}`, `${b.desc}${src ? ' · ' + src : ''}`, b.col); sfx.boostGet?.(); }
    if (this.G.shopOpen) this.G.ui.dirty = true;
    return id;
  }
  grantItem(minR = 0, src) { const S = this.S; return this.addItem(makeItem(S, Math.max(1, S.maxLayer), rollRarity(minR, this.G.m.rarLuck, S.maxLayer)), true, src); }
  useBoost(id) {
    const G = this.G, S = this.S, L = S.loot; if (!(L.boosts[id] > 0)) return G.sfx.deny();
    const b = BOOST_BY_ID[id]; L.boosts[id]--; if (!L.boosts[id]) delete L.boosts[id];
    const add = b.secs * G.m.boostTime, was = L.act[id] || 0;
    L.act[id] = Math.min(MAX_STACK, was + add); L.actMax = L.actMax || {}; L.actMax[id] = Math.max(L.act[id], was > 0 ? (L.actMax[id] || 0) : 0);
    S.stats.boostsUsed = (S.stats.boostsUsed || 0) + 1;
    if (!was) G.refresh();
    if (!G.manual) { G.ui.toast(`${b.name.toUpperCase()}: ${b.desc} for ${fmtT(L.act[id])}`); sfx.boostUse?.(); G.fx.screenFlash = 0.2; }
    if (G.shopOpen) G.ui.dirty = true;
  }
  // ------------------------------------------------ inventory
  invCount() { const L = this.S.loot, eq = new Set(Object.values(L.eq)); return L.items.filter(i => !eq.has(i.id)).length; }
  addItem(it, direct, src) {
    const G = this.G, S = this.S, L = S.loot;
    S.stats.items = (S.stats.items || 0) + 1; S.stats.bestRarity = Math.max(S.stats.bestRarity || 0, it.r);
    const R = RARITY[it.r];
    this.unlock('gear', 'Gear', 'loot_item', 'Equipment drops from blocks: helmets, gloves, rigs, boots, charms and cores. Equip it in Workshop > Gear.');
    // auto-salvage low rarities, or anything when the bag is full (a full bag makes room for Epic+ by melting its worst piece)
    let melt = it.r <= L.auto;
    if (!melt && this.invCount() >= L.cap) {
      const eq = new Set(Object.values(L.eq));
      const worst = L.items.filter(i => !eq.has(i.id) && !i.lock).sort((a, b) => a.r - b.r || power(a) - power(b))[0];
      if (worst && (worst.r < it.r || (worst.r === it.r && power(worst) < power(it)))) this.salvage(worst, true); else melt = true;
    }
    if (melt) { const d = salvageDust(it, G.m); L.dust += d; S.stats.dust = (S.stats.dust || 0) + d; if (!G.manual) this.feed(itemURL(it), `${R.name} ${SLOT_BY_ID[it.s].name}`, `auto-salvaged: +${d} dust`, R.col); return null; }
    L.items.push(it);
    // empty slot: wear it right away
    if (!L.eq[it.s]) { L.eq[it.s] = it.id; G.refresh(); }
    if (!G.manual) {
      const st = it.a.map(af => afxText(af[0], afxVal(it, af))).join(', ');
      if (it.r >= 4) this.card(itemURL(it), R.name.toUpperCase() + '!', itemName(it), (it.u ? UNQ[it.u].desc(uk(it)) : st), R.col);
      else this.feed(itemURL(it), itemName(it), `${R.name} · Lv ${it.il} · ${st}`, R.col);
      sfx.lootGet?.(it.r);
    }
    if (G.shopOpen) G.ui.dirty = true;
    return it;
  }
  salvage(it, quiet) {
    const G = this.G, L = this.S.loot; if (!it || it.lock) return 0;
    for (const s in L.eq) if (L.eq[s] === it.id) { L.eq[s] = null; G.refresh(); }
    L.items = L.items.filter(x => x.id !== it.id);
    const d = salvageDust(it, G.m); L.dust += d; this.S.stats.dust = (this.S.stats.dust || 0) + d;
    if (!quiet && !G.manual) G.ui.toast(`Salvaged ${itemName(it)}: +${d} dust`);
    return d;
  }
  addFind(id, direct) {
    const G = this.G, S = this.S, L = S.loot, x = FIND_BY_ID[id], z = SET_BY_ID[x.set];
    const first = !hasFind(S, id), setWas = setDone(S, z);
    L.col[id] = (L.col[id] || 0) + 1; S.stats.finds = (S.stats.finds || 0) + 1;
    this.unlock('collect', 'Collection', 'loot_find', '66 rare finds in 11 sets: fossils, gems, coins and stranger things. Each one is a permanent bonus.');
    if (first) {
      G.refresh();
      const k = z.finds.filter(y => hasFind(S, y.id)).length;
      if (!G.manual) { this.card(findURL(id), 'NEW FIND', x.name, `${z.name} ${k}/${z.finds.length} · ${z.each[0]}`, STAR_COL[x.stars]); sfx.findGet?.(); }
      if (!setWas && setDone(S, z)) {
        for (let i = 0; i < 3; i++) this.grantBoost(null, 'set bonus');
        if (!G.manual) setTimeout(() => { this.card(findURL(z.finds[z.finds.length - 1].id), 'SET COMPLETE', z.name, z.bonus[0], z.col); sfx.levelup?.(); }, 3700);
      }
    } else {
      const d = Math.round(dupeDust(id) * G.m.dustMul), cr = Math.floor(Math.max(S.rate || 0, S.rateAll || 0) * 10 * x.stars + 20 * valueScale(S.maxLayer));
      L.dust += d; S.stats.dust = (S.stats.dust || 0) + d; S.credits += cr; S.stats.earned += cr;
      if (!G.manual) this.feed(findURL(id), `${x.name} (duplicate)`, `+${d} dust, +${fmt(cr)} cr`, STAR_COL[x.stars]);
    }
    if (G.shopOpen) G.ui.dirty = true;
  }
  // ------------------------------------------------ world sprites
  tex(key, make) { if (!this.texCache.has(key)) { const t = new THREE.CanvasTexture(make()); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; this.texCache.set(key, new THREE.SpriteMaterial({ map: t, alphaTest: 0.5, fog: true })); } return this.texCache.get(key); }
  spawn(kind, payload, p) {
    const G = this.G;
    if (G.manual && G.noRender) { this.collect({ kind, payload }); return; }   // fast bots: no sprites
    let mat, col, glow;
    if (kind === 'item') { const it = payload; mat = this.tex('i' + it.s + it.r + it.v + it.g, () => gearCanvas(it.s, it.r, it.v, GEM_COLS[it.g % GEM_COLS.length])); col = RARITY[it.r].col; glow = it.r >= 2; }
    else if (kind === 'find') { mat = this.tex('f' + payload, () => findCanvas(payload)); col = STAR_COL[FIND_BY_ID[payload].stars]; glow = true; }
    else { mat = this.tex('b' + payload, () => boostCanvas(payload)); col = BOOST_BY_ID[payload].col; glow = false; }
    const s = new THREE.Sprite(mat); s.scale.setScalar(kind === 'boost' ? 0.55 : 0.62); s.position.copy(p); s.position.z += 0.6;
    G.scene.add(s);
    let beam = null;
    if (glow) {
      beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.beam, color: new THREE.Color(col), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, opacity: 0.9 }));
      beam.scale.set(kind === 'find' || payload.r >= 4 ? 0.5 : 0.36, 4, 1); G.scene.add(beam);
    }
    this.world.push({ kind, payload, s, beam, col, v: new THREE.Vector3((Math.random() - 0.5) * 2.4, 4.5 + Math.random() * 1.5, 2.2 + Math.random()), age: 0, fly: false, land: 0 });
    G.fx?.sparks?.(p, parseInt(col.slice(1), 16), glow ? 18 : 8, 5);
    if (glow && !G.manual) sfx.lootDrop?.(kind === 'item' ? payload.r : 3);
  }
  clearWorld() { for (const w of this.world) this.collect(w); this.world.length = 0; }
  collect(w) {
    if (w.s) { this.G.scene.remove(w.s); } if (w.beam) { this.G.scene.remove(w.beam); w.beam.material.dispose(); }
    if (w.kind === 'item') this.addItem(w.payload); else if (w.kind === 'find') this.addFind(w.payload); else this.grantBoost(w.payload, null);
  }
  update(dt) {
    const G = this.G, S = this.S, L = S.loot;
    // login streak: once per calendar day while playing
    if (!this.loginChecked && G.started) {
      this.loginChecked = true; const k = dayKey(), lg = L.login;
      if (lg.day !== k) {
        const y = new Date(); y.setDate(y.getDate() - 1);
        lg.streak = lg.day === dayKey(y) ? lg.streak + 1 : 1; lg.day = k;
        if (S.stats.blocks > 0) setTimeout(() => { const n = lg.streak % 7 === 0 ? 3 : 1; for (let i = 0; i < n; i++) this.grantBoost(null, `login day ${lg.streak}`); }, 2500);
      }
    }
    // boost timers (game time)
    let ended = false;
    for (const id in L.act) { if (L.act[id] > 0) { L.act[id] -= dt; if (L.act[id] <= 0) { delete L.act[id]; ended = true; if (!G.manual) G.ui.toast(`${BOOST_BY_ID[id]?.name || id} wore off`); } } else delete L.act[id]; }
    if (ended) G.refresh();
    // world loot: pop, hover, then zip into the player
    if (this.world.length) {
      const pp = G.player.chest(), far = G.player.pos.z > 0.5;
      for (let i = this.world.length - 1; i >= 0; i--) {
        const w = this.world[i], p = w.s.position; w.age += dt;
        if (!w.fly && (w.age > 1.6 || far || (w.age > 0.5 && p.distanceTo(pp) < G.m.magnet))) w.fly = true;
        if (w.fly) {
          const d = p.distanceTo(pp), sp = Math.min(40, 8 + w.age * 10);
          if (d < 0.5 || far && w.age > 0.3) { this.world.splice(i, 1); G.fx?.sparks?.(pp, parseInt(w.col.slice(1), 16), 10, 3); this.collect(w); if (w.kind !== 'boost' && !G.manual) sfx.lootPick?.(); continue; }
          p.addScaledVector(w.v.copy(pp).sub(p).normalize(), Math.min(d, sp * dt));
        } else {
          w.v.y -= 14 * dt; p.addScaledVector(w.v, dt);
          if (p.y < 0.45) { p.y = 0.45; w.v.y = Math.abs(w.v.y) * 0.35; w.v.x *= 0.6; w.v.z *= 0.6; }
        }
        const k = 1 + 0.12 * Math.sin(w.age * 9); w.s.scale.setScalar((w.kind === 'boost' ? 0.55 : 0.62) * k);
        if (w.beam) { w.beam.position.set(p.x, p.y + 1.9, p.z); w.beam.material.opacity = (w.fly ? 0.4 : 0.85) * (0.75 + 0.25 * Math.sin(w.age * 6)); }
      }
    }
    // HUD
    this.hudT -= dt; if (this.hudT <= 0 && !G.noRender) { this.hudT = 0.2; hudRow(G); }
  }
  // ------------------------------------------------ cards
  feed(src, title, sub, col) {
    if (this.G.manual) return;
    let box = document.getElementById('lootFeed');
    if (!box) { box = document.createElement('div'); box.id = 'lootFeed'; document.getElementById('hud')?.appendChild(box); }
    const d = document.createElement('div'); d.className = 'lf'; d.style.setProperty('--rc', col);
    d.innerHTML = `${img(src, 44)}<div><b></b><span></span></div>`; d.querySelector('b').textContent = title; d.querySelector('span').textContent = sub;
    box.appendChild(d); while (box.children.length > (this.G.touch ? 1 : 3)) box.firstChild.remove();
    setTimeout(() => d.remove(), 3300);
  }
  card(src, kicker, title, sub, col) {
    if (this.G.manual) return;
    this.cardQ.push({ src, kicker, title, sub, col }); if (this.cardQ.length === 1) this.nextCard();
  }
  nextCard() {
    const c = this.cardQ[0]; if (!c) return;
    if (document.getElementById('reveal')?.classList.contains('on')) { setTimeout(() => this.nextCard(), 500); return; }
    let el = document.getElementById('findCard');
    if (!el) { el = document.createElement('div'); el.id = 'findCard'; el.innerHTML = '<div class="fr"><img class="pxi" alt=""></div><div class="k"></div><b></b><p></p>'; document.getElementById('hud')?.appendChild(el); }
    el.style.setProperty('--rc', c.col); el.querySelector('img').src = c.src; el.querySelector('.k').textContent = c.kicker; el.querySelector('b').textContent = c.title; el.querySelector('p').textContent = c.sub;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); this.G.fx.screenFlash = Math.max(this.G.fx.screenFlash || 0, 0.25);
    setTimeout(() => { this.cardQ.shift(); el.classList.remove('on'); this.nextCard(); }, 3700);
  }
}

// ---------------------------------------------------------------- the Gear tab
let sel = null, sortBy = 'rar';
const AUTO_TXT = ['Off', 'Commons', 'Uncommon and below', 'Rare and below'];
function tile(it, L, cls = 'lt-it', extra = '') {
  const eq = Object.values(L.eq).includes(it.id);
  const cur = L.items.find(x => x.id === L.eq[it.s]);
  const better = !eq && cur ? power(it) > power(cur) : !eq && !cur;
  return `<button class="${cls} ${sel === it.id ? 'sel' : ''}" style="--rc:${RARITY[it.r].col}" data-act="gsel" data-id="${it.id}" title="${itemName(it)}">${img(itemURL(it), 56)}${it.up ? `<span class="up">+${it.up}</span>` : ''}${it.lock ? `<span class="lk">${ico('lock', 14)}</span>` : ''}${it.n && !eq ? '<span class="nw">NEW</span>' : ''}${eq && cls === 'lt-it' ? '<span class="eq">E</span>' : ''}${better && cls === 'lt-it' ? '<span class="uparr">▲</span>' : ''}${extra}</button>`;
}
export function gearTab(G) {
  const S = G.S, L = S.loot, eqIds = new Set(Object.values(L.eq));
  const it = L.items.find(x => x.id === sel) || null;
  if (it && it.n) it.n = false;
  const inv = L.items.filter(x => !eqIds.has(x.id)).sort(sortBy === 'rar' ? (a, b) => b.r - a.r || power(b) - power(a) : sortBy === 'slot' ? (a, b) => SLOTS.findIndex(s => s.id === a.s) - SLOTS.findIndex(s => s.id === b.s) || b.r - a.r : (a, b) => b.il - a.il || b.r - a.r);
  let html = `<div class="lt-head"><span>${img(dustImg(), 24, '')}</span><span><b>${fmt(L.dust)}</b> dust</span><span class="small">Bag ${inv.length}/${L.cap}${G.touch ? '' : ' · gear drops from blocks, Wardens, elite walls and caches'} · ▲ = upgrade</span></div>`;
  html += `<div class="lt-gear"><div><div class="lt-eq">` + SLOTS.map(s => {
    const e = L.items.find(x => x.id === L.eq[s.id]);
    return e ? tile(e, L, 'lt-slot') : `<button class="lt-slot" disabled><span class="lbl">${s.name}<br>empty</span></button>`;
  }).join('') + `</div><div class="lt-stats">${gearSummary(L)}</div></div>`;
  html += `<div><div class="lt-tools"><button data-act="gsort" data-id="rar" ${sortBy === 'rar' ? 'class="in"' : ''}>Rarity</button><button data-act="gsort" data-id="slot" ${sortBy === 'slot' ? 'class="in"' : ''}>Slot</button><button data-act="gsort" data-id="il" ${sortBy === 'il' ? 'class="in"' : ''}>Level</button>`
    + `<button data-act="gauto">Auto-salvage: ${AUTO_TXT[L.auto + 1]}</button><button data-act="gmelt" ${inv.some(x => !x.lock && x.r <= Math.max(0, L.auto)) ? '' : 'disabled'}>Salvage ${AUTO_TXT[Math.max(0, L.auto) + 1].toLowerCase()}</button>`
    + (L.capN < BAG_MAX_N ? `<button data-act="gbag" ${L.dust >= bagCost(L.capN) ? '' : 'disabled'}>+5 bag slots (${fmt(bagCost(L.capN))} dust)</button>` : '') + `</div>`;
  html += inv.length ? `<div class="lt-inv">${inv.map(x => tile(x, L)).join('')}</div>` : `<p class="small">Your bag is empty. Keep digging: gear drops from blocks, more often from gold, fossils, vaults and keystones.</p>`;
  html += `</div>`;
  html += it ? detail(G, it) : `<div class="lt-det" style="--rc:#3a2f22"><span class="small">Tap an item to see its stats, compare it with what you wear, equip, upgrade, reroll or salvage it.</span></div>`;
  return html + '</div>';
}
function gearSummary(L) {
  const tot = {}; let u = [];
  for (const s in L.eq) { const it = L.items.find(x => x.id === L.eq[s]); if (!it) continue; const st = itemStats(it); for (const k in st) tot[k] = (tot[k] || 0) + st[k]; if (it.u) u.push(UNQ[it.u].name); }
  const lines = Object.entries(tot).map(([k, v]) => afxText(k, v));
  return lines.length ? 'WORN: ' + lines.join(' · ') + (u.length ? ' · ' + u.join(', ') : '') : 'Nothing worn yet';
}
function detail(G, it) {
  const S = G.S, L = S.loot, R = RARITY[it.r], eq = L.eq[it.s] === it.id, cur = !eq ? L.items.find(x => x.id === L.eq[it.s]) : null;
  let h = `<div class="lt-det" style="--rc:${R.col}"><div class="lt-dt">${img(itemURL(it), 72)}<div><div class="lt-nm">${itemName(it)}${it.up ? ` +${it.up}` : ''}</div><div class="small">${R.name} ${SLOT_BY_ID[it.s].name} · item Lv ${it.il} · power ${power(it)}</div></div></div>`;
  h += `<div class="lt-afx">` + it.a.map((af, i) => `<div><span>${afxText(af[0], afxVal(it, af))}</span><button data-act="grr" data-id="${it.id}:${i}" ${L.dust >= rerollCost(it) ? '' : 'disabled'} title="Reroll this affix">↻ ${fmt(rerollCost(it))}</button></div>`).join('') + `</div>`;
  if (it.u) h += `<div class="lt-uq">★ ${UNQ[it.u].desc(uk(it))}</div>`;
  if (cur) {
    const a = itemStats(it), b = itemStats(cur), keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    h += `<div class="lt-cmp"><span class="small">vs worn ${itemName(cur)} (power ${power(cur)} → ${power(it)})</span>` + keys.map(k => { const d = (a[k] || 0) - (b[k] || 0); if (Math.abs(d) < 1e-6) return ''; return `<span class="${d > 0 ? 'cp' : 'cn'}">${d > 0 ? '▲' : '▼'} ${afxText(k, Math.abs(d)).replace('+', d > 0 ? '+' : '-')}</span>`; }).join('')
      + (cur.u && cur.u !== it.u ? `<span class="cn">▼ loses ${UNQ[cur.u].name}</span>` : '') + (it.u && cur.u !== it.u ? `<span class="cp">▲ gains ${UNQ[it.u].name}</span>` : '') + `</div>`;
  }
  const max = it.up >= 10, dc = upCostDust(it), cc = upCostCr(it);
  h += `<div class="lt-btns">${eq ? `<button data-act="gunq" data-id="${it.id}">Unequip</button>` : `<button class="go" data-act="geq" data-id="${it.id}">Equip</button>`}`
    + `<button data-act="gup" data-id="${it.id}" ${!max && L.dust >= dc && S.credits >= cc ? '' : 'disabled'}>${max ? 'MAX +10' : `Upgrade +${it.up + 1}<br><span class="small">${fmt(dc)} dust · ${fmt(cc)} cr</span>`}</button>`
    + `<button data-act="glock" data-id="${it.id}">${it.lock ? 'Unlock' : 'Lock'}</button>`
    + `<button data-act="gsalv" data-id="${it.id}" ${it.lock || eq ? 'disabled' : ''}>Salvage +${salvageDust(it, G.m)}</button></div>`;
  h += `<span class="small">Upgrades add +10% to every affix. Locked items are never salvaged.</span></div>`;
  return h;
}
export function gearAct(G, a, id) {
  const S = G.S, L = S.loot, it = L.items.find(x => x.id === +String(id).split(':')[0]);
  if (a === 'gsel') { sel = sel === +id ? null : +id; G.sfx.ui(); return true; }
  if (a === 'gsort') { sortBy = id; G.sfx.ui(); return true; }
  if (a === 'gauto') { L.auto = L.auto >= 2 ? -1 : L.auto + 1; G.sfx.ui(); return true; }
  if (a === 'gmelt') { const eq = new Set(Object.values(L.eq)); let d = 0, n = 0; for (const x of L.items.slice()) if (!eq.has(x.id) && !x.lock && x.r <= Math.max(0, L.auto)) { d += G.loot.salvage(x, true); n++; } if (n) { G.ui.toast(`Salvaged ${n} item${n > 1 ? 's' : ''}: +${d} dust`); sfx.salvage?.(); } return true; }
  if (a === 'gbag') { const c = bagCost(L.capN); if (L.dust < c || L.capN >= BAG_MAX_N) { G.sfx.deny(); return true; } L.dust -= c; L.capN++; L.cap = BAG_BASE + 5 * L.capN; G.sfx.buy(); return true; }
  if (!it) return a.startsWith('g') && ['geq', 'gunq', 'gup', 'glock', 'gsalv', 'grr'].includes(a);
  if (a === 'geq') { L.eq[it.s] = it.id; it.n = false; G.sfx.buy(); G.refresh(); return true; }
  if (a === 'gunq') { if (G.loot.invCount() >= L.cap) { G.ui.toast('Bag full: salvage something first'); G.sfx.deny(); return true; } L.eq[it.s] = null; G.sfx.ui(); G.refresh(); return true; }
  if (a === 'glock') { it.lock = !it.lock; G.sfx.ui(); return true; }
  if (a === 'gsalv') { if (it.lock) { G.sfx.deny(); return true; } G.loot.salvage(it); sel = null; sfx.salvage?.(); return true; }
  if (a === 'gup') {
    const dc = upCostDust(it), cc = upCostCr(it);
    if (it.up >= 10 || L.dust < dc || S.credits < cc) { G.sfx.deny(); return true; }
    L.dust -= dc; S.credits -= cc; it.up++; S.stats.gearUps = (S.stats.gearUps || 0) + 1; G.sfx.buy(); G.refresh(); return true;
  }
  if (a === 'grr') {
    const i = +String(id).split(':')[1], c = rerollCost(it); if (L.dust < c || !it.a[i]) { G.sfx.deny(); return true; }
    L.dust -= c; it.rr = (it.rr || 0) + 1;
    const cand = AFFIXES.filter(x => x.slots.includes(it.s) && it.r >= (x.minR || 0) && !it.a.some((y, j) => j !== i && y[0] === x.id));
    const pick = cand[Math.floor(Math.random() * cand.length)];
    it.a[i] = [pick.id, Math.round(Math.random() * 100) / 100]; G.sfx.power(); G.refresh(); return true;
  }
  return false;
}

// ---------------------------------------------------------------- one entry point for ui.js
export function lootTabs(S) { const t = []; if (S.flags?.gear) t.push('Gear'); if (S.flags?.collect) t.push('Collection'); if (S.flags?.boosts) t.push('Boosts'); return t; }
export function lootTab(G, tab) { return tab === 'Gear' ? gearTab(G) : tab === 'Collection' ? collectionTab(G) : tab === 'Boosts' ? boostsTab(G) : null; }
export function lootAct(G, a, id) { return gearAct(G, a, id) || collectAct(G, a, id) || boostsAct(G, a, id); }
export function lootWallet(S) { const L = S.loot; return L ? [L.dust, L.items.length, Object.values(L.boosts).join(','), Object.keys(L.act).join(','), Object.keys(L.col).length].join('|') : ''; }

// ---------------------------------------------------------------- debug / test helpers
export function lootDebug(G) {
  return {
    items(n = 12, minR = 0) { for (let i = 0; i < n; i++) G.loot.addItem(makeItem(G.S, G.S.maxLayer + i, Math.min(5, minR + (i % (6 - minR))), SLOTS[i % 6].id)); },
    finds(n = 10) { for (let i = 0; i < n; i++) G.loot.addFind(FINDS[Math.floor(Math.random() * FINDS.length)].id); },
    find(id) { G.loot.addFind(id); },
    boosts(n = 6) { for (let i = 0; i < n; i++) G.loot.grantBoost(null, 'debug'); },
    all() { for (const b of BOOSTS) G.loot.grantBoost(b.id, 'debug'); },
    drop(kind = 'item', r = 4) { const p = G.player.chest().clone(); p.z -= 4; p.y = 2; G.loot.spawn(kind, kind === 'item' ? makeItem(G.S, G.S.maxLayer, r) : kind === 'find' ? FINDS[Math.floor(Math.random() * FINDS.length)].id : 'lucky', p); },
    SLOTS, RARITY, AFFIXES, UNIQUES, FINDS, SETS, BOOSTS, makeItem, rollRarity, power, foundCount,
  };
}
