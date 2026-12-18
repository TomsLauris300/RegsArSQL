// Progressive unlocks: the workshop, the camp stations and the bigger systems open one by one as the
// Foreman's orders introduce them, so a new player meets one idea at a time. Veterans (any Depth
// Reset or Ascension) keep everything open. Each unlock fires once with a reveal card, and its
// shop tab wears a NEW badge until it is visited.
//
// q = index of the current Foreman order (see quests.js); depth = deepest layer ever reached.

import { QUESTS } from './quests.js';

const lvl = S => S.level || 0;
const q = S => S.quest ? S.quest.i : 0;
const vet = S => (S.resets || 0) > 0 || (S.asc && S.asc.n > 0);
// gates follow the order that introduces each system, looked up by kind so reordering QUESTS can't strand one
const at = (v, need) => { const i = QUESTS.findIndex(x => x.v === v && x.need === need); return i < 0 ? 1e9 : i; };

export const UNLOCKS = [
  { id: 'Talents',    kind: 'tab', icon: 'talent',    name: 'Talents',      desc: 'Spend a point every level in three talent trees.', when: S => lvl(S) >= 2 || q(S) >= at('talents', 1) },
  { id: 'Ball Lab',   kind: 'tab', icon: 'bounce',    name: 'Ball Lab',     desc: 'Unlock ball mods, load two into your recipe and fuse them.', when: S => q(S) >= at('mods', 2) },
  { id: 'Ballistics', kind: 'tab', icon: 'pierce',    name: 'Ballistics',   desc: 'Bounces, ricochets, ball size and crits.', when: S => q(S) >= at('drill', 1) || S.deepest >= 3 },
  { id: 'lab',        kind: 'station', icon: 'research', name: 'Research Lab', desc: 'Long projects that run while you dig, even while you are away.', when: S => q(S) >= at('research', 1) || S.deepest >= 5 },
  { id: 'Contracts',  kind: 'tab', icon: 'check',     name: 'Contracts',    desc: 'Exchange contracts: deliver goods for lenses and big payouts.', when: S => q(S) >= at('contracts', 1) || S.deepest >= 6 },
  { id: 'Suit',       kind: 'tab', icon: 'charge',    name: 'Suit',         desc: 'Sack size, magnet, move speed and abilities.', when: S => S.deepest >= 5 || q(S) >= at('layer', 5) },
  { id: 'Automation', kind: 'tab', icon: 'companion', name: 'Automation',   desc: 'Collector drones, Crawler turrets and the Foreman.', when: S => S.deepest >= 8 || q(S) >= at('drones', 1) || (S.up.drone || 0) > 0 },
  { id: 'Works',      kind: 'tab', icon: 'garden',     name: 'The Works',    desc: 'Rare finds, the Grotto Garden and the Fabricator: grow, craft, sell and automate.', when: S => (S.works && S.works.found > 0) || S.deepest >= 6 },
  { id: 'Companions', kind: 'tab', icon: 'companion', name: 'Companions',   desc: 'Pets that dig, haul and spark beside you.', when: S => q(S) >= at('comp1', 1) || Object.values(S.comp?.lv || {}).some(v => v > 0) },
];
export const UNLOCK_BY_ID = Object.fromEntries(UNLOCKS.map(u => [u.id, u]));

export function isUnlocked(S, id) {
  const u = UNLOCK_BY_ID[id]; if (!u) return true;   // anything not gated is always open
  return vet(S) || !!(S.unl && S.unl[id]);
}

// Check every gate; returns the unlocks that just opened (the caller shows the reveal).
export function checkUnlocks(S) {
  S.unl = S.unl || {}; S.unlNew = S.unlNew || {};
  const out = [];
  for (const u of UNLOCKS) {
    if (S.unl[u.id]) continue;
    if (vet(S) || u.when(S)) { S.unl[u.id] = true; if (!vet(S)) { S.unlNew[u.id] = true; out.push(u); } }
  }
  return out;
}
export function seen(S, id) { if (S.unlNew && S.unlNew[id]) { delete S.unlNew[id]; return true; } return false; }
export function isNew(S, id) { return !!(S.unlNew && S.unlNew[id]); }

// Upgrades inside a tab also arrive a few at a time, so the first Workshop visit shows three cards, not ten.
const UP_GATE = {
  speed: S => q(S) >= 3 || S.deepest >= 2, acc: S => q(S) >= 3 || S.deepest >= 2,
  crit: S => S.deepest >= 3, critd: S => S.deepest >= 4 || (S.up.crit || 0) >= 3,
  stab: S => S.deepest >= 4, multi: S => S.deepest >= 5, slug: S => S.deepest >= 7,
  rubber: S => S.deepest >= 3, drill: S => S.deepest >= 2,
  mom: S => S.deepest >= 5, rico: S => S.deepest >= 4, overpen: S => S.deepest >= 7, impact: S => S.deepest >= 9,
  luck: S => S.deepest >= 7, power: S => S.deepest >= 9,
  dspeed: S => (S.up.drone || 0) > 0, trate: S => (S.up.turret || 0) > 0, tdmg: S => (S.up.turret || 0) > 0,
  tspeed: S => (S.up.turret || 0) > 0, tburst: S => (S.up.turret || 0) >= 2 || (S.up.trate || 0) >= 6,
  turret: S => S.deepest >= 11 || q(S) >= at('turrets', 1), autosell: S => S.deepest >= 12, yield: S => S.deepest >= 9,
};
export function upgradeOpen(S, id) { const g = UP_GATE[id]; return !g || vet(S) || (S.up[id] || 0) > 0 || g(S); }
