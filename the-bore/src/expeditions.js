// Expeditions: send a companion away on a real-time trip (it keeps going while the game is closed).
// It comes back with Core Caches; higher companion levels bring back more.
export const EXPEDITIONS = [
  { id: 'short', name: 'Scout',  mins: 15,  loot: { iron: 2 },            bonus: 'silver' },
  { id: 'long',  name: 'Survey', mins: 60,  loot: { iron: 2, silver: 1 }, bonus: 'silver' },
  { id: 'deep',  name: 'Delve',  mins: 240, loot: { silver: 2, core: 1 }, bonus: 'core' },
];
export const expById = id => EXPEDITIONS.find(e => e.id === id);
// Each companion level adds 6% chance of a bonus cache (two rolls at Lv 10).
export function expLoot(e, lv, rng = Math.random) {
  const out = { ...e.loot };
  for (let k = 0; k < (lv >= 10 ? 2 : 1); k++) if (rng() < 0.06 * lv) out[e.bonus] = (out[e.bonus] || 0) + 1;
  return out;
}
export const lootText = o => ['core', 'silver', 'iron'].filter(t => o[t]).map(t => `${o[t]} ${t[0].toUpperCase() + t.slice(1)}`).join(' + ');
