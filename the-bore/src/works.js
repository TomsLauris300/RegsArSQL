// THE WORKS: everything the Bore digs up besides ore. Rare finds and seeds turn up in the rock,
// the Grotto Garden grows crops from the seeds, the Fabricator turns refined goods, crops and finds
// into parts, and the parts buy Works upgrades, feed companions, fuel the refinery and awaken
// companions past their level cap. Logistics automates every step.
//
// Counting: works resources are whole items. Recipes that eat refined goods (bars, lenses, ingots,
// scrap) take "a bar's worth at this depth" (n x valueScale(deepest layer this run)), and works
// items sell for base x the same scale, so the Works keep pace with the dig.
import { valueScale } from './config.js';
import { isUnlocked } from './unlocks.js';

const V = S => valueScale(Math.max(1, S.maxLayer || 1));

// ---------------------------------------------------------------- resources
// kind: by (by-product), rare (rare find), seed, crop, part (crafted), use (consumable part)
export const RES = {
  soil:      { name: 'Soil',        kind: 'by',   price: 0.5,  desc: 'Tailings from dirt, gravel and loose rock. Composts into fertiliser' },
  compost:   { name: 'Compost',     kind: 'by',   price: 4,    desc: 'Fertiliser: a fed bed grows twice as fast' },
  fossil:    { name: 'Fossil',      kind: 'rare', price: 70,   desc: 'Old bones in loose rock and stone. Rations, and companion Awakening' },
  geode:     { name: 'Geode',       kind: 'rare', price: 60,   desc: 'From crystal veins. Crack one in the Fabricator for lenses and maybe a void pearl' },
  stariron:  { name: 'Star iron',   kind: 'rare', price: 200,  desc: 'Meteoric iron in gold and ember seams. Forges drill bits' },
  amber:     { name: 'Amber',       kind: 'rare', price: 150,  desc: 'Fossil resin from magma pockets. Catalyst ingredient' },
  voidpearl: { name: 'Void pearl',  kind: 'rare', price: 600,  desc: 'Deep-rock pearl from void, well and rift blocks. Top-tier upgrades and Awakening' },
  rootseed:  { name: 'Root seed',   kind: 'seed', price: 5,    desc: 'Grows Rootmoss. Found in dirt', crop: 'rootmoss' },
  sporeseed: { name: 'Spore seed',  kind: 'seed', price: 8,    desc: 'Grows Glowcaps. Found in spore pods (and, rarely, gravel)', crop: 'glowcap' },
  emberseed: { name: 'Ember seed',  kind: 'seed', price: 12,   desc: 'Grows Firepetals. Found in magma and ember ore', crop: 'firepetal' },
  glowseed:  { name: 'Glow seed',   kind: 'seed', price: 20,   desc: 'Grows Fernglass. Found in crystal, mirror and prism blocks', crop: 'fernglass' },
  rootmoss:  { name: 'Rootmoss',    kind: 'crop', price: 6,    desc: 'Hardy cave moss. Rations for companions' },
  glowcap:   { name: 'Glowcap',     kind: 'crop', price: 10,   desc: 'Luminous mushroom. Fuel cells and rations' },
  firepetal: { name: 'Firepetal',   kind: 'crop', price: 30,   desc: 'Burning flower. Smelting flux' },
  fernglass: { name: 'Fernglass',   kind: 'crop', price: 45,   desc: 'Glassy fern. Catalysts and grow lamps' },
  plate:     { name: 'Alloy plate', kind: 'part', price: 50,   desc: 'Riveted alloy. The backbone of every Works upgrade' },
  coil:      { name: 'Focus coil',  kind: 'part', price: 150,  desc: 'Lens-wound coil. Machines and logistics' },
  drillbit:  { name: 'Drill bit',   kind: 'part', price: 500,  desc: 'Star-iron bit. The Star Drill and heavy machines' },
  catalyst:  { name: 'Catalyst',    kind: 'part', price: 700,  desc: 'Awakens a companion past its level cap' },
  ration:    { name: 'Ration',      kind: 'use',  price: 60,   desc: 'Feed the crew: companions work 2 levels higher for 5 min' },
  fuelcell:  { name: 'Fuel cell',   kind: 'use',  price: 120,  desc: 'Overdrive: refinery x3 and drones x1.5 speed for 2 min' },
  flux:      { name: 'Flux',        kind: 'use',  price: 80,   desc: 'Smelting flux: +50% refined output for 90 s' },
};
export const RES_IDS = Object.keys(RES);
export const KIND_NAME = { by: 'By-products', rare: 'Rare finds', seed: 'Seeds', crop: 'Crops', part: 'Parts', use: 'Consumables' };
export const GOODS_W = { bar: 'Iron bars', lens: 'Lenses', ingot: 'Gold ingots', scrap: 'Scrap' };   // refined goods a recipe can eat

// ---------------------------------------------------------------- finds: what each block can leave behind
// [resource, chance]; scaled by the Seam Scanner and the rare-find luck
export const FINDS = {
  dirt:    [['soil', 0.45], ['rootseed', 0.008], ['fossil', 0.0015]],
  gravel:  [['soil', 0.3], ['sporeseed', 0.002], ['fossil', 0.002]],
  rubble:  [['soil', 0.2], ['fossil', 0.005]],
  stone:   [['fossil', 0.003]],
  ore:     [['fossil', 0.002]],
  crystal: [['geode', 0.035], ['glowseed', 0.012]],
  mirror:  [['glowseed', 0.04], ['geode', 0.03]],
  prism:   [['glowseed', 0.05], ['geode', 0.05]],
  gold:    [['stariron', 0.04]],
  vault:   [['stariron', 0.3], ['amber', 0.15]],
  ember:   [['stariron', 0.1], ['emberseed', 0.1]],
  magma:   [['amber', 0.06], ['emberseed', 0.04]],
  spore:   [['sporeseed', 0.2]],
  void:    [['voidpearl', 0.05]],
  well:    [['voidpearl', 0.06]],
  rift:    [['voidpearl', 0.08], ['geode', 0.1]],
  keystone:[['fossil', 0.08], ['geode', 0.08]],
  relic:   [['fossil', 0.2]],
  armor:   [['stariron', 0.006]],
};

// ---------------------------------------------------------------- garden crops
export const CROPS = {
  rootmoss:  { seed: 'rootseed',  grow: 180, yield: 3, extra: 0.3,  color: 0x6aa84a, cap: 0x3e6a2a, shape: 'tuft' },
  glowcap:   { seed: 'sporeseed', grow: 300, yield: 3, extra: 0.25, color: 0x9a8a6a, cap: 0x5ff0d0, shape: 'cap', glow: true },
  firepetal: { seed: 'emberseed', grow: 480, yield: 2, extra: 0.2,  color: 0x6a4a2a, cap: 0xff6a1a, shape: 'flower', glow: true },
  fernglass: { seed: 'glowseed',  grow: 600, yield: 2, extra: 0.15, color: 0x7ab8d8, cap: 0xc8f0ff, shape: 'fern', glow: true, bonus: ['geode', 0.2] },
};
export const CROP_IDS = Object.keys(CROPS);
export const PLOTS_BASE = 2, PLOTS_MAX = 8;

// ---------------------------------------------------------------- fabricator recipes
// in: works items; w: refined goods (bar's worth at this depth); t: seconds at speed 1
export const RECIPES = {
  compost:  { name: 'Compost',        out: ['compost', 1],  in: { soil: 6 },                     t: 8 },
  plate:    { name: 'Alloy plate',    out: ['plate', 1],    w: { bar: 4, scrap: 6 },             t: 12 },
  coil:     { name: 'Focus coil',     out: ['coil', 1],     w: { lens: 3, ingot: 1 },            t: 30 },
  crack:    { name: 'Crack a geode',  out: ['lens', 0],     in: { geode: 1 },                    t: 8, crack: true },
  ration:   { name: 'Ration',         out: ['ration', 1],   in: { rootmoss: 4, glowcap: 1 },     t: 20 },
  fuelcell: { name: 'Fuel cell',      out: ['fuelcell', 1], in: { glowcap: 3, plate: 1 },        t: 30 },
  flux:     { name: 'Flux',           out: ['flux', 1],     in: { firepetal: 2, soil: 4 },       t: 25 },
  drillbit: { name: 'Drill bit',      out: ['drillbit', 1], in: { plate: 1, stariron: 2 },       t: 60 },
  catalyst: { name: 'Catalyst',       out: ['catalyst', 1], in: { fernglass: 2, amber: 1, coil: 1 }, t: 90 },
};
export const RECIPE_IDS = Object.keys(RECIPES);

// ---------------------------------------------------------------- Works upgrades
// cost(l) -> { cr: credits, items: { res: n } }; cr is in layer-1 credits and scales with depth
const C = (cr, items) => ({ cr, items });
export const WUP = [
  // the garden
  { id: 'beds',     cat: 'Garden',     name: 'Garden beds',      max: 6,  desc: l => `${PLOTS_BASE + l} beds`, cost: l => C(250 * Math.pow(2.2, l), { plate: 2 + 2 * l, compost: 2 + 2 * l }) },
  { id: 'lamps',    cat: 'Garden',     name: 'Grow lamps',       max: 8,  desc: l => `Crops grow ${Math.round(25 * l)}% faster`, cost: l => C(800 * Math.pow(2, l), { coil: 1 + l, fernglass: l > 0 ? l : 0 }) },
  { id: 'irrig',    cat: 'Garden',     name: 'Drip irrigation',  max: 5,  desc: l => `+${l} crop${l === 1 ? '' : 's'} per harvest`, cost: l => C(600 * Math.pow(2.3, l), { plate: 3 + 2 * l, rootmoss: 6 + 6 * l }) },
  // the machines
  { id: 'gears',    cat: 'Fabricator', name: 'Fabricator gears', max: 8,  desc: l => `Fabricator works ${Math.round(30 * l)}% faster`, cost: l => C(300 * Math.pow(2.1, l), { plate: 2 + 2 * l, coil: l }) },
  { id: 'lines',    cat: 'Fabricator', name: 'Assembly lines',   max: 2,  desc: l => `${1 + l} job${l ? 's' : ''} at once, queue of ${8 + 6 * l}`, cost: l => C(5000 * Math.pow(6, l), { plate: 10 + 10 * l, coil: 4 + 4 * l, drillbit: l }) },
  { id: 'scanner',  cat: 'Fabricator', name: 'Seam scanner',     max: 6,  desc: l => `Rare finds and seeds ${Math.round(50 * l)}% more often`, cost: l => C(1200 * Math.pow(2.4, l), { coil: 1 + l, geode: 1 + l, voidpearl: l >= 5 ? 1 : 0 }) },
  { id: 'refcoil',  cat: 'Fabricator', name: 'Refinery coils II', max: 6, desc: l => `Refinery x${(1 + 0.3 * l).toFixed(1)} speed`, cost: l => C(900 * Math.pow(2.3, l), { coil: 1 + l, plate: 2 + l }) },
  { id: 'stardrill', cat: 'Fabricator', name: 'Star drill',      max: 10, desc: l => `x${Math.pow(1.15, l).toFixed(2)} damage${l >= 3 ? ', +1 filler burrow' : ''}`, cost: l => C(2000 * Math.pow(2.5, l), { drillbit: 1 + Math.floor(l / 2), voidpearl: l >= 6 ? 1 : 0 }) },
  { id: 'hopper',   cat: 'Fabricator', name: 'Plated sack',      max: 5,  desc: l => `+${10 * l}% sack space`, cost: l => C(700 * Math.pow(2.2, l), { plate: 3 + 3 * l }) },
  // logistics: the camp runs itself
  { id: 'harvester', cat: 'Logistics', name: 'Harvest drone',    max: 1,  desc: l => l ? 'Picks ripe crops and replants the bed with the same seed' : 'A drone that harvests and replants for you', cost: () => C(3000, { plate: 6, coil: 3, drillbit: 1 }) },
  { id: 'composter', cat: 'Logistics', name: 'Auto-composter',   max: 1,  desc: l => l ? 'Turns spare soil into compost (up to 20), so every planting is fed' : 'Composts spare soil by itself', cost: () => C(1500, { plate: 4, compost: 6 }) },
  { id: 'loader',   cat: 'Logistics', name: 'Fabricator autoloader', max: 1, desc: l => l ? 'Keeps every recipe stocked to the target you set' : 'Crafts by itself to stock targets', cost: () => C(4000, { plate: 6, coil: 4 }) },
  { id: 'brokers',  cat: 'Logistics', name: 'Works brokers',    max: 1,  desc: l => l ? 'Sells any works item above its keep amount, every 10 s' : 'Sell rules for every works item', cost: () => C(5000, { coil: 3, plate: 4 }) },
  { id: 'feeder',   cat: 'Logistics', name: 'Crew feeder',      max: 1,  desc: l => l ? 'Feeds a ration whenever the crew gets hungry' : 'Keeps the crew fed from your rations', cost: () => C(3500, { plate: 4, ration: 4 }) },
  { id: 'dispatch', cat: 'Logistics', name: 'Dispatch board',   max: 1,  desc: l => l ? 'Companions left at home go on the longest expedition by themselves' : 'Idle companions go on expeditions by themselves', cost: () => C(4500, { plate: 5, coil: 2, ration: 2 }) },
  { id: 'clerk',    cat: 'Logistics', name: 'Contract clerk',   max: 1,  desc: l => l ? 'Claims finished contracts and fills deliveries from surplus goods' : 'Claims contracts for you', cost: () => C(4000, { coil: 3, plate: 3 }) },
  { id: 'cracker',  cat: 'Logistics', name: 'Cache cracker',    max: 1,  desc: l => l ? 'Opens Warden and expedition caches every 30 s while you dig' : 'Opens caches by itself', cost: () => C(7000, { plate: 6, drillbit: 1 }) },
  { id: 'scheduler', cat: 'Logistics', name: 'Lab scheduler',   max: 1,  desc: l => l ? 'Starts the cheapest open research whenever the lab is idle' : 'Keeps the Research Lab busy', cost: () => C(6000, { coil: 4, fossil: 2 }) },
  { id: 'stoker',   cat: 'Logistics', name: 'Furnace stoker',   max: 1,  desc: l => l ? 'Burns fuel cells and flux while the refinery has a queue' : 'Burns fuel and flux when the refinery is busy', cost: () => C(6000, { plate: 6, coil: 2, fuelcell: 2 }) },
];
export const WUP_BY = Object.fromEntries(WUP.map(u => [u.id, u]));
export const WUP_CATS = ['Garden', 'Fabricator', 'Logistics'];

export function freshWorks() {
  return {
    st: {},                      // stock: resource id -> count
    up: {},                      // Works upgrades
    plots: [],                   // { crop, t, need, fert }
    fab: { lines: [], target: {}, auto: {} },   // lines: { r, t, need }; target: recipe -> keep amount
    keep: {}, sell: {},          // broker rules: keep amount, sell on/off
    seen: {},                    // codex: resources ever found
    vb: {},                      // value basis per stock item (depth value it was made at)
    fed: 0, over: 0, fluxT: 0,   // seconds left: crew fed, Overdrive, flux
    awake: {},                   // companion -> awakenings (each lifts the level cap by 1)
    found: 0, dirtN: 0,          // counts: rare finds, dirt broken (first seed is guaranteed)
  };
}

// Works effects on the mod sheet (called from computeMods)
export function applyWorks(S, m) {
  const u = (S.works && S.works.up) || {};
  if (u.stardrill) { m.dmgMul *= Math.pow(1.15, u.stardrill); if (u.stardrill >= 3) m.burrow = (m.burrow || 0) + 1; }
  if (u.hopper) m.carryMul *= 1 + 0.1 * u.hopper;
  if (u.refcoil) m.refineMul *= 1 + 0.3 * u.refcoil;
  m.findMul = 1 + 0.5 * (u.scanner || 0);
}

// what a Core Breach leaves standing: the beds and every Logistics machine
export function breachKeep(up) { const o = {}; for (const u of WUP) if ((u.id === 'beds' || u.cat === 'Logistics') && up[u.id]) o[u.id] = up[u.id]; return o; }
export const wupCost = (S, u, l) => { const c = u.cost(l); return { cr: Math.round(c.cr * Math.pow(V(S), 0.6)), items: c.items }; };

// ---------------------------------------------------------------- the running Works
export class Works {
  constructor(G) { this.G = G; this.sellT = 0; this.autoT = 0; this.busy = false; this.events = []; this.fx = null; }
  get W() { return this.G.S.works; }
  n(id) { return this.W.st[id] || 0; }
  add(id, k) {
    const W = this.W, have = W.st[id] || 0;
    // value basis: stock remembers the depth it was made at, so parts crafted shallow after a reset don't sell at deep prices
    if (k > 0) { const vb = W.vb || (W.vb = {}), v = V(this.G.S); vb[id] = have > 0 && vb[id] > 0 ? (have * vb[id] + k * v) / (have + k) : v; }
    W.st[id] = Math.max(0, have + k); if (k > 0 && !W.seen[id]) { W.seen[id] = 1; this.first(id); } }
  plots() { return PLOTS_BASE + (this.W.up.beds || 0); }
  unlocked() { return isUnlocked(this.G.S, 'Works'); }

  first(id) {
    const G = this.G, r = RES[id];
    if (r.kind === 'rare' || r.kind === 'seed') G.ui?.toast?.(`FIRST ${r.name.toUpperCase()}: ${r.kind === 'seed' ? 'plant it in the Grotto Garden' : 'see Workshop > Works'}`);
  }

  // a block broke: roll its finds (rare finds and seeds skip the sack: the tailings belt carries them home)
  onBreak(b, p, o = {}) {
    const G = this.G, S = G.S, W = this.W, list = FINDS[b.type]; if (!list) return;
    if (b.type === 'dirt') W.dirtN = (W.dirtN || 0) + 1;
    const luck = (G.m.findMul || 1) * (o.collapse ? 0.6 : 1);   // rare-block luck already adds more of the blocks that hold finds
    for (const [id, ch] of list) {
      const kind = RES[id].kind;
      let c = kind === 'by' ? ch : ch * luck;
      // the first root seed is guaranteed within the first 30 dirt blocks
      if (id === 'rootseed' && !W.seen.rootseed && W.dirtN >= 30) c = 1;
      if (Math.random() >= c) continue;
      this.add(id, 1);
      if (kind !== 'by') {
        W.found = (W.found || 0) + 1; S.stats.finds2 = (S.stats.finds2 || 0) + 1;
        if (!G.noRender && p) { G.fx.number?.(p, 0, true, false, null, RES[id].name.toUpperCase()); G.fx.sparks?.(p, kind === 'seed' ? 0x8aff6a : 0xffe08a, 12, 5); }
      }
    }
  }

  // ------------------------------------------------------------ garden
  ensurePlots() { const W = this.W; while (W.plots.length < this.plots()) W.plots.push({ crop: null, t: 0, need: 0, fert: 0 }); }
  growMul() { return 1 + 0.25 * (this.W.up.lamps || 0); }
  plant(i, crop) {
    const W = this.W, P = W.plots[i], c = CROPS[crop]; if (!P || P.crop || !c || this.n(c.seed) < 1) return false;
    this.add(c.seed, -1);
    P.crop = crop; P.t = 0; P.need = c.grow; P.fert = 0;
    if (this.n('compost') >= 1) { this.add('compost', -1); P.fert = 1; }   // every planting takes compost when there is some
    return true;
  }
  ripe(P) { return P.crop && P.t >= P.need; }
  harvest(i, auto = false) {
    const W = this.W, P = W.plots[i]; if (!P || !this.ripe(P)) return false;
    const c = CROPS[P.crop], crop = P.crop;
    const n = c.yield + (W.up.irrig || 0) + (Math.random() < 0.15 ? 1 : 0);
    this.add(crop, n);
    this.add(c.seed, 1 + (Math.random() < c.extra ? 1 : 0));   // perennial: the seed always comes back, sometimes two
    if (c.bonus && Math.random() < c.bonus[1]) this.add(c.bonus[0], 1);
    this.G.S.stats.harvests = (this.G.S.stats.harvests || 0) + 1;
    P.crop = null; P.t = 0; P.need = 0; P.fert = 0;
    if (this.events.length < 64) this.events.push({ k: 'harvest', i, crop, n });
    if (auto || W.up.harvester) this.plant(i, crop);   // replant the same crop
    return n;
  }
  // auto-planting grows the crop you hold least of, so every recipe gets its crop
  leastCrop() { return CROP_IDS.filter(k => this.n(CROPS[k].seed) >= 1).sort((a, b) => this.n(a) - this.n(b))[0]; }
  harvestAll() { let n = 0; for (let i = 0; i < this.W.plots.length; i++) n += this.harvest(i) || 0; return n; }
  // plant every empty bed with the best seed in stock (or the given crop)
  plantAll(crop) {
    let n = 0;
    for (let i = 0; i < this.W.plots.length; i++) {
      if (this.W.plots[i].crop) continue;
      const pick = crop || this.leastCrop();
      if (pick && this.plant(i, pick)) n++;
    }
    return n;
  }

  // ------------------------------------------------------------ fabricator
  speed() { return 1 + 0.3 * (this.W.up.gears || 0); }
  linesMax() { return 1 + (this.W.up.lines || 0); }
  queueMax() { return 8 + 6 * (this.W.up.lines || 0); }   // jobs waiting; the first linesMax() run at once
  canCraft(rid) {
    const S = this.G.S, r = RECIPES[rid], v = V(S);
    for (const k in r.in || {}) if (this.n(k) < r.in[k]) return false;
    for (const k in r.w || {}) if ((S.ware[k] || 0) < r.w[k] * v) return false;
    return true;
  }
  missing(rid) {
    const S = this.G.S, r = RECIPES[rid], v = V(S), out = [];
    for (const k in r.in || {}) if (this.n(k) < r.in[k]) out.push(RES[k].name);
    for (const k in r.w || {}) if ((S.ware[k] || 0) < r.w[k] * v) out.push(GOODS_W[k]);
    return out;
  }
  craft(rid) {
    const S = this.G.S, W = this.W, r = RECIPES[rid];
    if (!r || W.fab.lines.length >= this.queueMax() || !this.canCraft(rid)) return false;
    const v = V(S);
    for (const k in r.in || {}) this.add(k, -r.in[k]);
    for (const k in r.w || {}) S.ware[k] -= r.w[k] * v;
    W.fab.lines.push({ r: rid, t: 0, need: r.t });
    return true;
  }
  finish(rid) {
    const S = this.G.S, r = RECIPES[rid];
    if (r.crack) {   // a geode: lenses, sometimes a void pearl
      S.ware.lens += 4 * V(S); if (Math.random() < 0.12) this.add('voidpearl', 1);
      if (Math.random() < 0.25) this.add('glowseed', 1);
    } else this.add(r.out[0], r.out[1]);
    S.stats.crafted = (S.stats.crafted || 0) + 1;
    if (this.events.length < 64) this.events.push({ k: 'craft', r: rid });
  }

  // refined goods the bulk sellers leave alone: enough for 3 plates and 2 coils at this depth
  reserve() {
    if (!this.unlocked()) return null;
    const v = V(this.G.S); return { bar: 12 * v, scrap: 18 * v, lens: 6 * v, ingot: 2 * v };
  }

  // ------------------------------------------------------------ consumables
  use(id) {
    const G = this.G, W = this.W; if (this.n(id) < 1) return false;
    if (id === 'ration') { this.add(id, -1); W.fed = Math.min(1800, (W.fed || 0) + 300); return true; }
    if (id === 'fuelcell') { this.add(id, -1); W.over = Math.min(1200, (W.over || 0) + 120); return true; }
    if (id === 'flux') { this.add(id, -1); W.fluxT = Math.min(900, (W.fluxT || 0) + 90); return true; }
    return false;
  }
  refineMul() { return (this.W.over > 0 ? 3 : 1); }
  yieldAdd() { return this.W.fluxT > 0 ? 0.5 : 0; }
  droneMul() { return this.W.over > 0 ? 1.5 : 1; }
  compBonus() { return this.W.fed > 0 ? 2 : 0; }

  // ------------------------------------------------------------ companions: Awakening
  awakenCost(id) { const a = (this.W.awake[id] || 0); return { catalyst: 1 + a, fossil: 2 + 2 * a, voidpearl: a >= 2 ? a - 1 : 0 }; }
  canAwaken(id) { const c = this.awakenCost(id); for (const k in c) if (this.n(k) < c[k]) return false; return (this.W.awake[id] || 0) < 5; }
  awaken(id) {
    if (!this.canAwaken(id)) return false;
    const c = this.awakenCost(id); for (const k in c) this.add(k, -c[k]);
    this.W.awake[id] = (this.W.awake[id] || 0) + 1; return true;
  }
  compCap(id, base) { return base + ((this.W && this.W.awake[id]) || 0); }

  // ------------------------------------------------------------ market
  price(id) { const S = this.G.S, vb = S.works.vb && S.works.vb[id], v = V(S); return RES[id].price * (vb > 0 ? Math.min(v, vb) : v) * (this.G.m.valueMul || 1) * ((S.works.mk && S.works.mk[id]) || 1); }
  sell(id, n, auto = false) {
    const G = this.G, S = G.S; n = Math.min(Math.floor(this.n(id)), n == null ? Infinity : n); if (n <= 0) return 0;
    // dumping a lot dents the price as you sell (the batch pays the average of the slide); it recovers over a few minutes
    const mk = S.works.mk || (S.works.mk = {}), m0 = mk[id] || 1, m1 = Math.max(0.35, m0 - n * RES[id].price / (400 + 40 * RES[id].price));
    const got = Math.floor(n * this.price(id) * ((m0 + m1) / 2) / m0); this.add(id, -n); mk[id] = m1;
    if (got > 0) { S.credits += got; S.stats.earned += got; if (!this.away) G.earned?.(got, auto); }   // away sales never feed the night-shift rate
    return got;
  }
  upgrade(id) {
    const G = this.G, S = G.S, W = this.W, u = WUP_BY[id]; if (!u) return false;
    const l = W.up[id] || 0; if (l >= u.max) return false;
    const c = wupCost(S, u, l);
    if (S.credits < c.cr) return false;
    for (const k in c.items) if (c.items[k] && this.n(k) < c.items[k]) return false;
    S.credits -= c.cr; for (const k in c.items) if (c.items[k]) this.add(k, -c.items[k]);
    W.up[id] = l + 1;
    if (id === 'beds') this.ensurePlots();
    G.refresh?.();
    return true;
  }
  wupAfford(id) {
    const S = this.G.S, u = WUP_BY[id], l = this.W.up[id] || 0; if (l >= u.max) return false;
    const c = wupCost(S, u, l); if (S.credits < c.cr) return false;
    for (const k in c.items) if (c.items[k] && this.n(k) < c.items[k]) return false; return true;
  }

  // ------------------------------------------------------------ the clock (live and offline)
  // saves from other builds: drop jobs and crops this build doesn't know
  sanitize() {
    const W = this.W;
    if (!Array.isArray(W.plots)) W.plots = [];
    if (!W.fab || typeof W.fab !== 'object') W.fab = { lines: [], target: {}, auto: {} };
    if (!Array.isArray(W.fab.lines)) W.fab.lines = [];
    W.fab.target = W.fab.target || {};
    W.fab.lines = W.fab.lines.filter(l => l && RECIPES[l.r] && isFinite(l.t) && isFinite(l.need));
    W.plots = W.plots.filter(P => P && typeof P === 'object').map(P => (P.crop && !CROPS[P.crop]) || !isFinite(P.t) ? { crop: null, t: 0, need: 0, fert: 0 } : P);
    for (const k of ['st', 'up', 'keep', 'sell', 'seen', 'awake', 'vb']) if (!W[k] || typeof W[k] !== 'object') W[k] = {};
    for (const k in W.st) if (!RES[k] || !isFinite(W.st[k])) delete W.st[k];
    this.clean = true;
  }
  tick(dt) {
    const S = this.G.S, W = this.W; if (!W) return;
    if (!this.clean) this.sanitize();
    this.ensurePlots();
    const g = this.growMul();
    for (let i = 0; i < W.plots.length; i++) {
      const P = W.plots[i]; if (!P.crop) continue;
      if (P.t < P.need) P.t = Math.min(P.need, P.t + dt * g * (P.fert ? 2 : 1));
      else if (W.up.harvester) this.harvest(i, true);
    }
    // fabricator lines
    const sp = this.speed();
    const run = Math.min(W.fab.lines.length, this.linesMax());
    for (let i = run - 1; i >= 0; i--) { const L = W.fab.lines[i]; L.t += dt * sp; if (L.t >= L.need) { W.fab.lines.splice(i, 1); this.finish(L.r); } }
    this.busy = W.fab.lines.length > 0;
    // timers
    if (!this.away) {   // boosts only tick while their machines run
      if (W.fed > 0) W.fed = Math.max(0, W.fed - dt);
      if (W.over > 0) W.over = Math.max(0, W.over - dt);
      if (W.fluxT > 0) W.fluxT = Math.max(0, W.fluxT - dt);
    }
    if (W.mk) for (const k in W.mk) { W.mk[k] += (1 - W.mk[k]) * Math.min(1, 0.004 * dt); if (Math.abs(W.mk[k] - 1) < 0.001) delete W.mk[k]; }
    // logistics, a few times a second
    this.autoT -= dt; if (this.autoT <= 0) { this.autoT = 0.5; this.logistics(); }
    this.sellT -= dt; if (W.up.brokers && this.sellT <= 0) { this.sellT = 10; this.brokers(); }
    this.campT = (this.campT || 0) - dt; if (this.campT <= 0) { this.campT = 5; this.camp(); }
    this.crackT = (this.crackT || 0) - dt;
    if (W.up.cracker && this.crackT <= 0) { this.crackT = 30; this.G.autoCrack?.(); }
  }
  logistics() {
    const S = this.G.S, W = this.W;
    // remember what each bed grew, so the harvest drone replants it
    W.lastCrop = W.lastCrop || []; for (let i = 0; i < W.plots.length; i++) if (W.plots[i].crop) W.lastCrop[i] = W.plots[i].crop;
    if (W.up.composter && this.n('soil') >= 6 + (W.keep.soil || 0) && this.n('compost') < 20 && W.fab.lines.length < this.queueMax() && !W.fab.lines.some(l => l.r === 'compost')) this.craft('compost');
    if (W.up.harvester) for (let i = 0; i < W.plots.length; i++) if (!W.plots[i].crop) { const pick = W.lastCrop[i] || this.leastCrop(); if (pick && this.n(CROPS[pick].seed) >= 1) this.plant(i, pick); }
    if (W.up.loader) {
      for (const rid of RECIPE_IDS) {
        if (W.fab.lines.length >= this.queueMax()) break;
        const want = W.fab.target[rid] || 0; if (want <= 0) continue;
        const queued = W.fab.lines.filter(l => l.r === rid).length;
        if (RECIPES[rid].crack) { if (this.n('geode') > want && this.canCraft(rid)) this.craft(rid); continue; }   // crack: keep this many geodes, crack the rest
        if (this.n(RECIPES[rid].out[0]) + queued < want && this.canCraft(rid)) this.craft(rid);
      }
    }
    if (this.away) return;   // the crew and the furnace sleep while you're away: don't burn rations or fuel for nothing
    if (W.up.feeder && W.fed <= 5 && this.G.comps && this.G.comps.list.length && this.n('ration') >= 1) this.use('ration');
    if (W.up.stoker && (S.queue.ore + S.queue.crystal + S.queue.gold) > 20 * valueScale(Math.max(1, S.maxLayer))) {
      if (W.over <= 2 && this.n('fuelcell') >= 1 && (W.keep.fuelcell || 0) < this.n('fuelcell')) this.use('fuelcell');
      if (W.fluxT <= 2 && this.n('flux') >= 1 && (W.keep.flux || 0) < this.n('flux')) this.use('flux');
    }
  }
  // camp-wide logistics that reach into the other systems
  camp() {
    const G = this.G, S = G.S, W = this.W;
    if (W.up.dispatch && G.sendExpedition && S.comp && G.EXPEDITIONS) {
      const longest = G.EXPEDITIONS[G.EXPEDITIONS.length - 1];
      for (const id in S.comp.lv) if (S.comp.lv[id] > 0 && !S.comp.active.includes(id) && !(S.comp.exp || {})[id]) { G.sendExpedition(id, longest.id); break; }
    }
    if (W.up.clerk && G.claimContract) for (const c of S.contracts.slice()) { if (c.claimed) continue; if (c.done || (c.k === 'deliver' && S.ware[c.t] >= c.need * 2)) { const i = S.contracts.indexOf(c); if (i >= 0) G.claimContract(i); } }
    if (W.up.scheduler && !this.away && !S.research.cur && G.startResearch) G.startResearch();
  }
  brokers() {
    const W = this.W;
    for (const id of RES_IDS) if (W.sell[id]) { const extra = Math.floor(this.n(id) - (W.keep[id] || 0)); if (extra > 0) this.sell(id, extra, false); }   // not 'auto': offline pay already runs the brokers itself
  }
  // away from the game: grow, craft and sell in coarse steps
  offline(sec) {
    if (!this.W || sec <= 0) return;
    const step = Math.max(5, sec / 1500);
    this.away = true;
    try { for (let t = 0; t < sec; t += step) this.tick(Math.min(step, sec - t)); } finally { this.away = false; }
  }
  readyCount() { let n = 0; for (const P of this.W.plots) if (this.ripe(P)) n++; return n; }
  emptyCount() { let n = 0; for (const P of this.W.plots) if (!P.crop) n++; return n; }
}
