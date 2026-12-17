// Dig Pass: a weekly 30-tier reward track. Pass XP comes from active digging and from finishing things
// (orders, Wardens, elite walls, events, the Daily Dig). It resets every Monday; rewards are mostly
// Core Caches, so every tier ends in a satisfying open.
export const PASS_TIERS = 30, PASS_XP = 150;
export const PASS_GAIN = { minute: 6, order: 10, warden: 30, elite: 10, event: 12, daily: 150, gremlin: 10, meteor: 10 };
export const PASS_SRC_TEXT = [['Each minute of digging', 'minute'], ['Foreman order', 'order'], ['Warden kill', 'warden'], ['Elite wall', 'elite'], ['Tunnel event', 'event'], ['Daily Dig goal', 'daily']];

// ISO-ish week key: the Monday that starts the week
export function weekKey(d = new Date()) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return `${m.getFullYear()}-${m.getMonth() + 1}-${m.getDate()}`;
}
export function weekEndsIn(d = new Date()) {   // seconds to next Monday 00:00
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() + (7 - ((m.getDay() + 6) % 7)));
  return Math.max(0, (m - d) / 1000);
}
// Tier t (1-based) reward
export function passReward(t) {
  if (t === PASS_TIERS) return { core: 3, shards: 5, text: '3 Core Caches + 5 shards' };
  if (t % 10 === 0) return { core: 2, text: '2 Core Caches' };
  if (t % 5 === 0) return { core: 1, text: 'Core Cache' };
  if (t % 3 === 0) return { silver: 2, text: '2 Silver Caches' };
  if (t % 2 === 0) return { silver: 1, text: 'Silver Cache' };
  return { iron: 2, text: '2 Iron Caches' };
}
export function rollPass(S, now = new Date()) {
  const k = weekKey(now);
  if (!S.pass || S.pass.week !== k) { S.pass = { week: k, xp: 0, tier: 0 }; return true; }
  return false;
}
