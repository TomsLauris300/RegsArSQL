// The Daily Dig: every calendar day brings one world modifier and one daily goal.
// Finishing the goal on consecutive days builds a streak that pays more (and a relic every 7th day).
export const DAILY_MODS = [
  { id: 'golden',  name: 'Golden Hour',      desc: '+50% sale value',                     eff: m => { m.valueMul *= 1.5; } },
  { id: 'glass',   name: 'Glass Cannon',     desc: '+60% damage, -25% fire rate',         eff: m => { m.dmgMul *= 1.6; m.rateMul *= 0.75; } },
  { id: 'gremlin', name: 'Gremlin Season',   desc: 'Tunnel events twice as often',        eff: m => { m.eventRate *= 2; } },
  { id: 'pockets', name: 'Deep Pockets',     desc: '+50% sack capacity, +30% magnet',     eff: m => { m.carryMul = 1.5; m.magnetMul *= 1.3; } },
  { id: 'crits',   name: 'Sharpshooter Day', desc: '+15% crit chance, +1x crit damage',   eff: m => { m.critAdd += 15; m.critMulAdd += 1; } },
  { id: 'bouncy',  name: 'Rubber Day',       desc: '+4 bounces, +20% ricochet',           eff: m => { m.bounceAdd += 4; m.ricoAdd += 0.2; } },
  { id: 'scholar', name: 'Scholar Day',      desc: '+50% XP, research 25% faster',        eff: m => { m.xpMul *= 1.5; m.labSpeed *= 1.25; } },
];
const GOALS = [
  { v: 'blocks', base: 600, text: n => `Break ${n} blocks today` },
  { v: 'earned', base: 20000, text: n => `Earn ${n.toLocaleString('en')} credits today`, scale: true },
  { v: 'events', base: 2, text: n => `Survive ${n} tunnel events today` },
  { v: 'combo', base: 60, text: n => `Reach a x${n} combo today`, abs: true },
];
const VAL = { blocks: S => S.stats.blocks, earned: S => S.stats.earned, events: S => S.stats.events || 0, combo: S => S.stats.bestComboToday || 0 };

export function dayKey(d = new Date()) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function dailyMod(key) { return DAILY_MODS[hash(key + 'm') % DAILY_MODS.length]; }

// Roll the day over if the date changed. Returns true when a new day started.
export function rollDaily(S, now = new Date()) {
  const key = dayKey(now); const D = S.daily;
  if (D.day === key) return false;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (!(D.day === dayKey(y) && D.done)) D.streak = 0;   // a missed day breaks the streak
  D.day = key; D.done = false;
  const g = GOALS[hash(key + 'g') % GOALS.length];
  const mult = g.scale ? Math.pow(1.6, Math.max(0, S.deepest - 5) / 5) : 1 + Math.min(4, S.deepest / 25);
  D.goal = { v: g.v, need: Math.round(g.base * mult), text: '' }; D.goal.text = g.text(D.goal.need);
  S.stats.bestComboToday = 0;
  D.base = g.abs ? 0 : VAL[g.v](S);
  return true;
}
export function dailyProgress(S) { const D = S.daily; if (!D.goal) return 0; return Math.max(0, Math.min(D.goal.need, VAL[D.goal.v](S) - D.base)); }
// Reward for finishing today's goal at streak s (s counts this completion).
export function dailyReward(s) { return { lens: 10 * Math.min(s, 7), shards: s >= 3 ? Math.min(5, s - 2) : 0, relic: s % 7 === 0 ? 'epic' : null }; }
