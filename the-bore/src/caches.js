// Core Caches: loot crates earned from Wardens, elite walls, meteors, gremlins and the Daily Dig.
// Opening one spins three reels; each reel lands on a reward scaled to the player's income.
export const CACHE_TIERS = {
  iron:   { name: 'Iron Cache',   color: '#b8b0a0', secs: 6,   goods: 1, relic: 0.03, shards: 0,    jackpot: 0.04 },
  silver: { name: 'Silver Cache', color: '#bfe8ff', secs: 15,  goods: 2.5, relic: 0.1,  shards: 0.15, jackpot: 0.08 },
  core:   { name: 'Core Cache',   color: '#ffb020', secs: 35,  goods: 7, relic: 0.35, shards: 0.6,  jackpot: 0.15 },
};
export const CACHE_ORDER = ['core', 'silver', 'iron'];
// Reward kinds and their reel icons
export const REWARD_ICON = { cr: '$', bar: '▮', lens: '◆', ingot: '●', xp: '✦', relic: '♜', shards: '◈', jackpot: '★', item: '⚔', boost: '⚗', find: '✪' };
// Cache luck (gear affixes, Sunken Treasure set) raises jackpot, relic, gear, boost and find odds; set by computeMods.
export const CACHE_LUCK = { v: 1 };
// Loot reels: gear (with a minimum rarity per tier), a boost, or a Cartographer's find.
const LOOT = { iron: { item: 0.07, boost: 0.05, find: 0, minR: 0 }, silver: { item: 0.1, boost: 0.07, find: 0.025, minR: 1 }, core: { item: 0.14, boost: 0.08, find: 0.05, minR: 2 } };
const RNAME = ['', 'Uncommon+', 'Rare+'];

// One reel's reward. income is credits per second (at least a floor so early caches still feel good).
export function rollReward(tier, S, income, rng = Math.random) {
  // credit reels never pay more than a slice of what you hold plus about two minutes of income, so one
  // lucky jackpot cannot dwarf a whole run's earnings
  const cap = Math.max(200, 0.25 * ((S.credits || 0) + income * 120)) * (tier === 'core' ? 2 : tier === 'silver' ? 1.4 : 1);
  const T = CACHE_TIERS[tier], depth = Math.max(1, S.deepest || 1);
  const base = Math.max(income, 2 + depth * 1.5) * T.secs, gs = T.goods;
  const lk = CACHE_LUCK.v || 1, LT = LOOT[tier] || LOOT.iron;
  const r = rng() / lk;
  const l = rng() / lk;
  if (S.flags && S.stats && S.stats.blocks > 0) {   // loot reels (never during the first seconds of a brand-new save)
    if (l < LT.item) return { k: 'item', v: 1, x: LT.minR + (rng() < 0.1 * lk ? 1 : 0), text: `${RNAME[LT.minR] || ''} GEAR`.trim() };
    if (l < LT.item + LT.boost) return { k: 'boost', v: 1, x: null, text: 'BOOST' };
    if (S.stats.blocks >= 550 && l < LT.item + LT.boost + LT.find) return { k: 'find', v: 1, x: null, text: 'RARE FIND' };
  }
  if (r < T.jackpot) return { k: 'jackpot', v: Math.floor(Math.min(base * 2, cap * 2)), text: 'JACKPOT' };
  if (r < T.jackpot + T.relic * 0.35) return { k: 'relic', v: tier === 'core' ? 'epic' : tier === 'silver' ? 'rare' : 'common', text: 'RELIC' };
  if (T.shards && r < T.jackpot + T.relic * 0.35 + T.shards * 0.3) { const v = tier === 'core' ? 2 + Math.floor(rng() * 3) : 1; return { k: 'shards', v, text: `${v} shard${v > 1 ? 's' : ''}` }; }
  const q = rng();
  if (q < 0.4) { const v = Math.floor(Math.min(base, cap) * (0.7 + rng() * 0.6)); return { k: 'cr', v, text: null }; }
  if (q < 0.58) { const v = Math.ceil((3 + depth * 0.6) * gs * (0.7 + rng() * 0.6)); return { k: 'bar', v, text: `${v} bars` }; }
  if (q < 0.74) { const v = Math.ceil((2 + depth * 0.3) * gs * (0.7 + rng() * 0.6)); return { k: 'lens', v, text: `${v} lenses` }; }
  if (q < 0.86) { const v = Math.ceil((1 + depth * 0.12) * gs * (0.7 + rng() * 0.6)); return { k: 'ingot', v, text: `${v} ingots` }; }
  return { k: 'xp', v: 0.25 * gs, text: 'XP surge' };   // v = fraction of a level
}
export function cacheCount(S) { return CACHE_ORDER.reduce((a, t) => a + (S.caches?.[t] || 0), 0); }
export function nextCache(S) { return CACHE_ORDER.find(t => (S.caches?.[t] || 0) > 0) || null; }
