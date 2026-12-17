// Ascension: the second prestige layer. Break layer 60 in one run, then reforge the Bore.
// Ascending wipes Core shards, perks and everything a Depth Reset wipes. It keeps research,
// companions, relics, milestones and orders, and pays Void Essence for the Reforge grid.
export const ASC_MIN_LAYER = 60;
export const ASC_MIN_RESETS = 2;   // Depth Resets needed since the last ascension
export const ascResetsNeed = S => (S.asc.n > 0 || (S.breach && S.breach.n > 0)) ? 1 : ASC_MIN_RESETS;   // the first Ascension takes two Depth Resets, later ones one
export const ascResetsLeft = S => Math.max(0, ascResetsNeed(S) - ((S.resets || 0) - (S.asc.resetsAt || 0)));

export function essenceFor(S, mul = 1) {
  if (S.maxLayer < ASC_MIN_LAYER || ascResetsLeft(S) > 0) return 0;
  const shards = Math.max(0, (S.stats.shardsEarned || 0) - (S.asc.shardsAt || 0));  // only shards earned since the last ascension
  return Math.floor((5 * Math.pow((S.maxLayer - 50) / 10, 1.5) + Math.sqrt(shards) / 2) * Math.pow(1.3, S.asc.n || 0) * mul);   // each Ascension pays 30% more than the last
}

// x/y place each node on the reforge star chart; req is the node(s) it hangs off.
const A = (id, name, x, y, req, max, base, growth, desc, eff) => ({ id, name, x, y, req, max, base, growth, desc, eff });
export const ASC_UPS = [
  A('core', 'Void Core', 3, 0, [], 25, 1, 1.6, l => `x${Math.pow(2, l)} all damage`, (m, l) => { m.dmgMul *= Math.pow(2, l); }),
  A('gild', 'Gilded Strata', 1, 1, ['core'], 25, 1, 1.6, l => `x${Math.pow(2, l)} sale value`, (m, l) => { m.valueMul *= Math.pow(2, l); }),
  A('echo', 'Shard Echo', 5, 1, ['core'], 10, 2, 1.8, l => `+${50 * l}% Core shards`, (m, l) => { m.shardMul *= 1 + 0.5 * l; }),
  A('head', 'Head Start', 0, 2, ['gild'], 5, 3, 2.0, l => `Depth Resets start at layer ${1 + 5 * l} (stacks with Express)`, (m, l) => { m.startAdd = 5 * l; }),
  A('keepauto', 'Standing Crew', 2, 2, ['gild'], 3, 4, 2.5, l => l ? `Keep ${['', 'drones', 'drones and turrets', 'all automation upgrades'][l]} through Depth Resets` : 'Automation resets', (m, l) => { m.keepAuto = l; }),
  A('mastery', 'Mod Mastery', 4, 2, ['echo'], 5, 3, 2.0, l => `Mods level to ${8 + 2 * l} (from 8)`, (m, l) => { m.modMaxAdd = 2 * l; }),
  A('warp', 'Time Warp', 6, 2, ['echo'], 5, 2, 1.9, l => `Research x${(1 + 0.5 * l).toFixed(1)} faster`, (m, l) => { m.labSpeed *= 1 + 0.5 * l; }),
  A('tide', 'Eternal Tide', 0, 3, ['head', 'keepauto'], 5, 4, 2.0, l => `Combo never drops below x${10 * l}`, (m, l) => { m.comboFloor = 10 * l; }),
  A('lure', 'Gremlin Lure', 2, 3, ['keepauto', 'mastery'], 5, 3, 1.8, l => `Tunnel events ${Math.round(25 * l)}% more often, gremlins drop relics ${30 * l}% more`, (m, l) => { m.eventRate *= 1 + 0.25 * l; m.gremlinLuck *= 1 + 0.3 * l; }),
  A('pack', 'Pack Leader', 4, 3, ['mastery', 'warp'], 2, 8, 3.0, l => `+${l} companion slot${l > 1 ? 's' : ''}`, (m, l) => { m.compSlots += l; }),
  A('oracle', 'Oracle Core', 6, 3, ['warp'], 2, 6, 2.5, l => `Warden Boon drafts show ${3 + l} choices and +${l} reroll`, (m, l) => { m.boonChoices += l; m.boonRerolls += l; }),
  A('singular', 'The Singular Bore', 3, 4, ['tide', 'lure', 'pack'], 1, 40, 1, () => 'Every ball fires as a pair. Capstone', (m, l) => { if (l) m.extraShots += 1; }),
  // mechanics: automation, a new ball, a new block, an idle station
  A('autoreset', 'Echo Protocol', 0, 5, ['tide'], 1, 5, 1, () => 'Auto Depth Reset: resets by itself once shards reach your target and the run stalls (toggle in Deep Core)', (m, l) => { m.autoReset = l; }),
  A('voidorb', 'Void Orb', 2, 5, ['lure'], 3, 4, 2.2, l => l ? `Every ${10 - 2 * l}th shot is a Void Orb: a heavy ball that eats any filler, pierces 2 blocks and pulls drops in` : 'A heavy orb that eats filler', (m, l) => { m.voidOrb = l; }),
  A('riftveins', 'Rift Veins', 4, 5, ['pack'], 3, 4, 2.2, l => l ? `Rift geodes grow in the veins (${['', 'rare', 'common', 'rich'][l]}): each adds Core shards to your next Depth Reset` : 'Rift geodes in the veins', (m, l) => { m.riftW = 2 * l; }),
  A('shardforge', 'Shard Forge', 6, 5, ['oracle'], 5, 5, 2.0, l => l ? `A forge in camp presses ${l} Core shard${l > 1 ? 's' : ''} per 10 min (more as your resets grow), plus while you are away` : 'Presses Core shards over time', (m, l) => { m.shardForge = l; }),
];
export function ascCost(u, l) { return Math.round(u.base * Math.pow(u.growth, l)); }
export function ascAvailable(S, u) { return u.req.every(r => (S.asc.up[r] || 0) > 0); }
