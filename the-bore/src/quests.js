// Foreman's Orders: one always-visible objective at a time. The hand-written chain teaches every
// system in the order you meet it; after the last one, orders are generated forever.
// kind 'abs'  : done when value(S) >= need
// kind 'delta': done when value(S) - base >= need (base is taken when the order is handed out)
import { RELICS } from './meta.js';
import { MODS } from './config.js';

const sum = o => Object.values(o).reduce((a, b) => a + (b || 0), 0);
const modsOwned = S => Object.keys(MODS).filter(id => S.mods[id] > 0).length;
const compsTrained = (S, l) => Object.values(S.comp.lv).filter(v => v >= l).length;
const hasRarity = (S, r) => RELICS.some(x => x.rarity === r && (S.relicN[x.id] || 0) > 0);

const V = {
  blocks: S => S.stats.blocks,
  dig: S => S.stats.blocks + (S.stats.filler || 0),   // first order: dirt and gravel count, so every visible break moves the counter
  layer: S => S.deepest,
  runLayer: S => S.maxLayer,
  unloads: S => S.stats.unloads || 0,
  sold: S => S.stats.sold || 0,
  ups: S => sum(S.up),
  reload: S => S.up.rate || 0,
  magazine: S => S.up.balls || 0,
  rubber: S => S.up.rubber || 0,
  drill: S => S.up.drill || 0,
  bank: S => S.stats.bestBank || 0,
  mods: modsOwned,
  combo: S => S.stats.bestCombo,
  comboQ: S => S.stats.bestComboQ || 0,
  research: S => S.research.done.length + (S.research.cur ? 1 : 0),
  researchDone: S => S.research.done.length,
  contracts: S => S.stats.contracts || 0,
  talents: S => sum(S.talents),
  wardens: S => S.wardensEver.length,
  fusions: S => S.fusionsSeen.length,
  drones: S => S.up.drone || 0,
  turrets: S => S.up.turret || 0,
  comp1: S => compsTrained(S, 1),
  comp3: S => compsTrained(S, 3),
  earned: S => S.stats.earned,
  relics: S => S.relics,
  resets: S => S.resets,
  epic: S => hasRarity(S, 'epic') ? 1 : 0,
  legend: S => hasRarity(S, 'legendary') ? 1 : 0,
  events: S => S.stats.events || 0,
  gremlins: S => S.stats.gremlins || 0,
  ascend: S => S.asc ? S.asc.n : 0,
};

// reward: cr (or `secs` of current income, whichever is more), lens, bar, shards, relic (min rarity), xp levels
const Q = (v, need, text, reward, kind = 'abs') => ({ v, need, text, reward, kind });
export const QUESTS = [
  Q('dig', 20, 'Break 20 blocks', { cr: 20 }),
  Q('reload', 1, 'Upgrade Reload speed (Workshop > Launcher)', { cr: 25 }),   // the first upgrade lands inside the first minute, bought right at the wall
  Q('unloads', 1, 'Unload your sack at the Refinery', { cr: 20 }),
  Q('sold', 1, 'Sell goods at the Exchange', { cr: 30 }),
  Q('magazine', 1, 'Upgrade the Magazine: two balls per burst', { cr: 30 }),
  Q('layer', 2, 'Break through to layer 2', { cr: 40 }),
  Q('drill', 1, 'Fit a Drill tip: balls chew through soft dirt', { cr: 40 }),
  Q('talents', 1, 'Spend a talent point [T]', { cr: 40 }),
  Q('layer', 3, 'Break through to layer 3', { cr: 60 }),
  Q('rubber', 1, 'Fit a Rubber core: your balls learn to bounce', { cr: 60 }),
  Q('bank', 1, 'Land a bank shot: hit a block after a wall bounce', { cr: 60 }),
  Q('ups', 12, 'Own 12 Workshop upgrade levels', { cr: 80 }),
  Q('mods', 2, 'Unlock two ball mods in the Ball Lab (Springback and Chain)', { cr: 80, bar: 4 }),
  Q('research', 1, 'Start a project at the Research Lab', { cr: 120 }),
  Q('layer', 5, 'Break through to layer 5', { cr: 160 }),
  Q('combo', 20, 'Reach a x20 combo', { cr: 160 }),
  Q('contracts', 1, 'Complete and claim an Exchange contract', { lens: 4 }),
  Q('talents', 5, 'Spend 5 talent points [T]', { cr: 200 }),
  Q('blocks', 250, 'Break 250 more blocks', { cr: 320, secs: 30 }, 'delta'),
  Q('mods', 3, 'Unlock Blast: it hits a Warden\'s core in full', { cr: 300, bar: 8 }),
  Q('layer', 10, 'Reach the first Warden at layer 10', { cr: 400 }),
  Q('wardens', 1, 'Destroy a Warden', { relic: 'rare' }),
  Q('fusions', 1, 'Discover a fusion: two mods at Lv 3 in your recipe', { cr: 600, secs: 45 }),
  Q('drones', 1, 'Build a collector drone (Automation)', { cr: 800 }),
  Q('combo', 50, 'Reach a x50 combo to trigger FRENZY', { cr: 1000, secs: 45 }),
  Q('earned', 25000, 'Earn 25k credits', { lens: 10, bar: 10 }, 'delta'),
  Q('comp1', 1, 'Train a companion at the Research Lab', { cr: 1200, secs: 60 }),
  Q('layer', 15, 'Break through to layer 15', { cr: 1600, secs: 60 }),
  Q('relics', 3, 'Own 3 relics', { relic: 'rare' }),
  Q('turrets', 1, 'Mount a Crawler turret (Automation)', { cr: 2400, secs: 60 }),
  Q('researchDone', 5, 'Finish 5 research projects', { cr: 3200, secs: 75 }),
  Q('layer', 20, 'Destroy the second Warden at layer 20', { relic: 'epic' }),
  Q('resets', 1, 'Perform a Depth Reset (Deep Core)', { shards: 3 }),
  Q('blocks', 3000, 'Break 3,000 more blocks', { secs: 90, lens: 15 }, 'delta'),
  Q('bank', 4, 'Hit a block after 4 wall bounces', { secs: 90 }),
  Q('combo', 150, 'Reach a x150 combo', { secs: 90, bar: 30 }),
  Q('layer', 25, 'Break through to layer 25', { secs: 120 }),
  Q('fusions', 4, 'Discover 4 different fusions', { relic: 'rare', secs: 60 }),
  Q('comp3', 2, 'Train two companions to Lv 3', { secs: 120 }),
  Q('events', 3, 'Survive 3 tunnel events', { secs: 120, lens: 20 }),
  Q('earned', 1e6, 'Earn 1M credits', { shards: 5 }, 'delta'),
  Q('layer', 30, 'Destroy the third Warden at layer 30', { relic: 'epic' }),
  Q('researchDone', 12, 'Finish 12 research projects', { secs: 150 }),
  Q('resets', 3, 'Perform 3 Depth Resets', { shards: 8 }),
  Q('gremlins', 3, 'Catch 3 vault gremlins', { relic: 'epic' }),
  Q('layer', 40, 'Break through to layer 40', { secs: 200 }),
  Q('epic', 1, 'Own an epic relic', { shards: 10 }),
  Q('fusions', 8, 'Discover 8 different fusions', { relic: 'epic' }),
  Q('layer', 50, 'Reach the core of the Deep at layer 50', { shards: 15 }),
  Q('ascend', 1, 'ASCEND: break layer 60 and reforge the Bore', { relic: 'legendary' }),
];

// Endless orders after the chain: cycle a few templates scaled by how many were done.
export function questAt(i, S) {
  if (i < QUESTS.length) return QUESTS[i];
  const k = i - QUESTS.length, c = k % 4, step = Math.floor(k / 4) + 1;
  if (c === 0) { const n = Math.ceil((S.deepest + 3) / 5) * 5; return Q('layer', n, `Break through to layer ${n}`, { shards: 3 + step * 2, secs: 300 }); }
  if (c === 1) { const n = 2000 * step; return Q('blocks', n, `Break ${n.toLocaleString()} more blocks`, { secs: 300, lens: 30 * step }, 'delta'); }
  if (c === 2) { const n = Math.min(500, 100 + 40 * step); return Q('comboQ', n, `Reach a x${n} combo`, { relic: step > 4 ? 'epic' : 'rare' }); }
  return Q('events', (S.stats.events || 0) + 2, 'Survive 2 more tunnel events', { secs: 400, shards: step });
}

export function questValue(q, S) { return V[q.v](S); }
export function questProgress(q, S) {
  const v = questValue(q, S) - (q.kind === 'delta' ? (S.quest.base || 0) : 0);
  return Math.max(0, Math.min(q.need, v));
}

export function rewardText(r, credits, f = String) {
  const p = [];
  if (credits > 0) p.push(`${f(credits)} cr`);
  if (r.lens) p.push(`${r.lens} lens`);
  if (r.bar) p.push(`${r.bar} bar`);
  if (r.shards) p.push(`${r.shards} Core shard${r.shards > 1 ? 's' : ''}`);
  if (r.relic) p.push(`${r.relic} relic`);
  return p.join(' + ');
}
