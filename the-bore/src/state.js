// Persistent game state: plain JSON, saved to localStorage and the artifact hot-reload snapshot.
import { UPGRADES, MODS, PERKS } from './config.js';
import { freshWorks } from './works.js';

const KEY = 'the-bore-save-v2';

export function freshState() {
  const up = {}; for (const u of UPGRADES) up[u.id] = 0;
  const mods = {}; for (const id in MODS) mods[id] = 0;
  const perks = {}; for (const p of PERKS) perks[p.id] = 0;
  return {
    v: 2,
    credits: 0,
    carry: { scrap: 0, ore: 0, crystal: 0, gold: 0 },
    carryN: 0,                                      // items carried (capacity counts items)
    queue: { ore: 0, crystal: 0, gold: 0 },         // waiting in the refinery
    ware: { scrap: 0, bar: 0, lens: 0, ingot: 0 },  // warehouse, ready to sell
    market: { scrap: 1, bar: 1, lens: 1, ingot: 1 },// price multipliers
    trend: { scrap: 0, bar: 0, lens: 0, ingot: 0 },
    up, mods, perks,
    recipe: [null, null, null],   // the first ball is plain: no bounce until Rubber
    chips: {}, chipOff: {}, unl: {}, unlNew: {}, supply: { next: 150, ready: false, spot: 0, got: 0 },   // control chips (autopilot.js), progressive unlocks (unlocks.js)
    slotC: false,
    layer: 1,          // current front layer
    maxLayer: 1,       // deepest this run
    deepest: 1,        // deepest ever
    wardens: 0,        // wardens killed this run
    wardensEver: [],   // boss layers ever cleared (first-kill bonus)
    shards: 0,         // unspent core shards
    resets: 0,
    relics: 0,
    fusionsSeen: [],
    contracts: [],
    contractSeed: 1,
    stats: { blocks: 0, earned: 0, shots: 0, time: 0, bestCombo: 0, kinds: {}, bestLevel: 0, bestBank: 0, unloads: 0, sold: 0, contracts: 0, events: 0, gremlins: 0, shardsEarned: 0, bestComboToday: 0, bestComboQ: 0, elites: 0 },
    asc: { n: 0, essence: 0, up: {}, shardsAt: 0 },    // permanent: Ascension (reset by a Core Breach)
    breach: { n: 0, embers: 0, up: {}, essAt: 0, ascAt: 0 },   // permanent: Core Breach and the Ember Forge
    legacy: { marks: 0, total: 0, up: {} },            // permanent forever: Legacy Marks and the Monument
    auto: { reset: false, resetAt: 10, asc: false, ascAt: 5 },   // permanent: auto-prestige toggles and targets
    forge: 0,                                          // permanent: Shard Forge progress toward the next shard
    riftShards: 0,                                     // per run: shards banked from rift geodes
    works: freshWorks(),                               // permanent: the Works (garden, fabricator, stores, logistics; a Breach melts the machines)
    runStart: { time: 0, blocks: 0, earned: 0, events: 0, gremlins: 0, shots: 0 },  // stats at the start of this run
    records: {},
    trial: null,       // per run: { id, start, goal } while a Trial is active
    trialsDone: [],    // permanent
    daily: { day: '', streak: 0, done: false, goal: null, base: 0 },  // permanent: Daily Dig       // permanent: fastest run time to each 10th layer
    startLayer: 1,     // layer this run started at (shards only pay for progress past it)
    quest: { i: 0, base: 0, gen: null },  // permanent: Foreman's Orders
    xp: 0, level: 0,                 // per run
    talents: {},                     // per run: talent id -> rank
    pressure: {}, pressureNext: {},   // per run: active Pressure ranks; permanent: the selection for the next run
    journal: [],                      // permanent: Foreman's Journal pages found
    boons: {}, boonPick: null, boonRerolls: 0, boonFrom: "",   // per run: Warden Boons taken, pending draft, rerolls left
    research: { done: [], cur: null, prog: 0 },   // permanent
    comp: { lv: {}, active: [], exp: {} },   // exp: id -> { id: expedition, end: ms }    // permanent companions
    relicN: {},                      // permanent relic copies
    ach: [],                         // permanent achievements
    foreman: { on: false, tab: 'Launcher' },
    lodeN: 0,
    rate: 0, rateAll: 0,          // smoothed credits per second, for offline earnings
    savedAt: 0,
    pos: null,         // last player position {x,y,z,yaw}
    wall: null,        // per run: dug cells of the loaded walls (layers.js snapshot/restore); never kept through a prestige
    muted: false, musicOff: false,
    presets: [null, null, null],                 // permanent: saved Ball Lab recipes
    caches: { iron: 0, silver: 0, core: 0 },
    pass: { week: '', xp: 0, tier: 0 },          // permanent: this week's Dig Pass     // permanent: unopened Core Caches
    trail: 'classic', trailsSeen: ['classic'],   // permanent: cosmetic ball trails
    settings: { sens: 1, fov: 72, vol: 1, mus: 1, res: 240, shake: 1, invY: false, fps: 60, autofire: true, haptics: true, tsens: 1, assist: true, gyro: false, gyroSens: 1, tbSize: 1, lefty: false },
    keepReserve: true,
    carryC: { scrap: 0, ore: 0, crystal: 0, gold: 0 },   // items in the sack, by kind (carry holds their value)
    tutorial: 0,
    // permanent: gear, dust, the collection and boosts (items.js, collect.js, boosts.js)
    loot: { items: [], eq: { helm: null, gloves: null, rig: null, boots: null, charm: null, core: null }, dust: 0, cap: 30, capN: 0, nid: 1, auto: -1, since: 0, fsince: 0,
      col: {}, boosts: {}, act: {}, actMax: {}, bseen: [], login: { day: '', streak: 0 }, wardenSeen: [] },
    flags: { gear: false, collect: false, boosts: false },   // permanent: which loot systems have been met
  };
}

// Saved values win; unknown top-level keys are dropped, but nested dictionaries (talents, kinds,
// relic counts...) keep every saved key.
function merge(base, saved, top = true) {
  for (const k in saved) {
    if (typeof base[k] === 'number' && (saved[k] == null || (typeof saved[k] === 'number' && !Number.isFinite(saved[k])))) continue;   // NaN/Infinity save as null: keep the default, not a null that bricks the HUD
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k])) merge(base[k], saved[k], false);
    else if (top && base[k] && typeof base[k] === 'object' && (saved[k] === null || typeof saved[k] !== 'object' || Array.isArray(saved[k]) !== Array.isArray(base[k]))) continue;   // a broken save can't null out a whole system
    else if (!top || k in base) base[k] = saved[k];
  }
  return base;
}

export function loadState(hotData) {
  let saved = null;
  if (hotData && hotData.v === 2) saved = hotData;
  if (!saved) { try { const raw = localStorage.getItem(KEY); if (raw) saved = JSON.parse(raw); } catch (e) { /* storage blocked */ } }
  const S = saved ? merge(freshState(), saved) : freshState();
  while (S.recipe.length < 3) S.recipe.push(null);
  // saves from before the Drill tip predate the magazine/reload/drill/rubber orders: move them to the same order, not 5 back (re-paid rewards)
  if (saved && saved.quest && saved.up && !('drill' in saved.up) && S.quest.i > 3) { const j = S.quest.i; S.quest.i = j >= 11 ? j + 5 : [0, 1, 2, 3, 4, 8, 10, 8, 13, 13, 14][j]; }
  // orders 1-3 were reordered (reload moved first): a save sitting on order 2 or 3 without the Reload upgrade
  // came from the old order, so send it back to the reload order instead of skipping it
  if (saved && saved.quest && (S.quest.i === 2 || S.quest.i === 3) && !(S.up.rate > 0)) { S.quest.i = 1; S.quest.gen = null; }
  return S;
}

// Save backup codes: base64 of the save JSON, so a player can move or protect their dig.
export function exportSave(S) { S.savedAt = Date.now(); return 'BORE1:' + btoa(unescape(encodeURIComponent(JSON.stringify(S)))); }
export function importSave(code) {
  const m = /^BORE1:([A-Za-z0-9+/=]+)$/.exec((code || '').trim()); if (!m) return false;
  let obj; try { obj = JSON.parse(decodeURIComponent(escape(atob(m[1])))); } catch (e) { return false; }
  if (!obj || typeof obj !== 'object' || !obj.stats || !obj.up) return false;
  try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) { return false; }
  return true;
}
export function saveState(S) {
  S.savedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
}

export function wipeSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
}
