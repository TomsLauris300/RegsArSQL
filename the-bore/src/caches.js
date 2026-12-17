// Core Caches: loot crates earned from Wardens, elite walls, meteors, gremlins and the Daily Dig.
// Opening one spins three reels; each reel lands on a reward scaled to the player's income.
export const CACHE_TIERS = {
  iron:   { name: 'Iron Cache',   color: '#b8b0a0', secs: 8,   goods: 1, relic: 0.03, shards: 0,    jackpot: 0.04 },
  silver: { name: 'Silver Cache', color: '#bfe8ff', secs: 20,  goods: 2.5, relic: 0.1,  shards: 0.15, jackpot: 0.08 },
  core:   { name: 'Core Cache',   color: '#ffb020', secs: 45,  goods: 7, relic: 0.35, shards: 0.6,  jackpot: 0.15 },
};
export const CACHE_ORDER = ['core', 'silver', 'iron'];
// Reward kinds and their reel icons
export const REWARD_ICON = { cr: '$', bar: '▮', lens: '◆', ingot: '●', xp: '✦', relic: '♜', shards: '◈', jackpot: '★' };

// One reel's reward. income is credits per second (at least a floor so early caches still feel good).
export function rollReward(tier, S, income, rng = Math.random) {
  // credit reels never pay more than a slice of what you hold plus about two minutes of income, so one
  // lucky jackpot cannot dwarf a whole run's earnings
  const cap = Math.max(200, 0.25 * ((S.credits || 0) + income * 120)) * (tier === 'core' ? 2 : tier === 'silver' ? 1.4 : 1);
  const T = CACHE_TIERS[tier], depth = Math.max(1, S.deepest || 1);
  const base = Math.max(income, 2 + depth * 1.5) * T.secs, gs = T.goods;
  const r = rng();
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
