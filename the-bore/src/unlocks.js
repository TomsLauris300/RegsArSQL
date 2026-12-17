// Progressive unlocks: the workshop, the camp stations and the bigger systems open one by one as the
// Foreman's orders introduce them, so a new player meets one idea at a time. Veterans (any Depth
// Reset or Ascension) keep everything open. Each unlock fires once with a reveal card, and its
// shop tab wears a NEW badge until it is visited.
//
// q = index of the current Foreman order (see quests.js); depth = deepest layer ever reached.

const lvl = S => S.level || 0;
const q = S => S.quest ? S.quest.i : 0;
const vet = S => (S.resets || 0) > 0 || (S.asc && S.asc.n > 0);

export const UNLOCKS = [
  { id: 'Talents',    kind: 'tab', icon: 'talent',    name: 'Talents',      desc: 'Spend a point every level in three talent trees.', when: S => lvl(S) >= 2 || q(S) >= 4 },
  { id: 'Ball Lab',   kind: 'tab', icon: 'bounce',    name: 'Ball Lab',     desc: 'Unlock ball mods, load two into your recipe and fuse them.', when: S => q(S) >= 5 },
  { id: 'Ballistics', kind: 'tab', icon: 'pierce',    name: 'Ballistics',   desc: 'Bounces, ricochets, ball size and crits.', when: S => q(S) >= 7 || S.deepest >= 3 },
  { id: 'lab',        kind: 'station', icon: 'research', name: 'Research Lab', desc: 'Long projects that run while you dig, even while you are away.', when: S => q(S) >= 9 || S.deepest >= 5 },
  { id: 'Contracts',  kind: 'tab', icon: 'check',     name: 'Contracts',    desc: 'Exchange contracts: deliver goods for lenses and big payouts.', when: S => q(S) >= 11 || S.deepest >= 6 },
  { id: 'Suit',       kind: 'tab', icon: 'charge',    name: 'Suit',         desc: 'Sack size, magnet, move speed and abilities.', when: S => S.deepest >= 5 || q(S) >= 10 },
  { id: 'Automation', kind: 'tab', icon: 'companion', name: 'Automation',   desc: 'Collector drones, Bore turrets and the Foreman.', when: S => S.deepest >= 8 || q(S) >= 18 || (S.up.drone || 0) > 0 },
  { id: 'Companions', kind: 'tab', icon: 'companion', name: 'Companions',   desc: 'Pets that dig, haul and spark beside you.', when: S => q(S) >= 21 || Object.values(S.comp?.lv || {}).some(v => v > 0) },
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
