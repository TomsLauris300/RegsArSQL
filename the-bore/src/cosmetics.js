// Ball trails: purely cosmetic, unlocked by long-term milestones, chosen in the Ball Lab.
// Each trail has a length (segments) and a colour function col(f, i, b, t, out) where f is 1 at the
// head and fades toward 0, i the segment index, b the ball (b.col is its recipe colour) and t time.
const hsl = (out, h, s, l, f) => { out.setHSL(((h % 1) + 1) % 1, s, l); out.r *= f; out.g *= f; out.b *= f; };
const mix = (out, a, b, k, f) => { out.r = (a[0] + (b[0] - a[0]) * k) * f; out.g = (a[1] + (b[1] - a[1]) * k) * f; out.b = (a[2] + (b[2] - a[2]) * k) * f; };

export const TRAILS = [
  { id: 'classic', name: 'Classic', len: 10, desc: 'Tinted by your recipe', check: () => true,
    col: (o, f, i, b) => { o.r = b.col.r * f; o.g = b.col.g * f; o.b = b.col.b * f; } },
  { id: 'ember', name: 'Ember', len: 14, desc: 'Reach layer 20', check: S => S.deepest >= 20,
    col: (o, f, i, b, t) => mix(o, [1, 0.95, 0.5], [0.9, 0.12, 0.02], i / 14, f * (0.85 + 0.15 * Math.sin(t * 30 + i))) },
  { id: 'comet', name: 'Comet', len: 22, desc: 'Reach a x100 combo', check: S => S.stats.bestCombo >= 100,
    col: (o, f, i, b) => mix(o, [1, 1, 1], [b.col.r, b.col.g, b.col.b], Math.min(1, i / 5), f) },
  { id: 'frost', name: 'Hoarfrost', len: 16, desc: 'Kill the Glacier Warden', check: S => S.wardensEver.some(n => Math.floor((n - 1) / 10) % 7 === 4),
    col: (o, f, i, b, t) => mix(o, [0.85, 1, 1], [0.2, 0.55, 1], i / 16, f * (i % 3 === 0 ? 1 : 0.7)) },
  { id: 'glitch', name: 'Glitch', len: 14, desc: 'Break 10,000 blocks', check: S => S.stats.blocks >= 10000,
    col: (o, f, i, b, t) => { const k = (Math.floor(t * 20) * 7 + i * 13) % 5; const P = [[1, 0, 0.4], [0, 1, 0.6], [0.2, 0.4, 1], [1, 1, 1], [b.col.r, b.col.g, b.col.b]][k]; mix(o, P, P, 0, f); } },
  { id: 'rainbow', name: 'Spectrum', len: 18, desc: 'Discover 8 fusions', check: S => S.fusionsSeen.length >= 8,
    col: (o, f, i, b, t) => hsl(o, t * 0.6 + i * 0.06, 1, 0.55, f) },
  { id: 'gold', name: 'Bullion', len: 16, desc: 'Earn 1B credits in total', check: S => S.stats.earned >= 1e9,
    col: (o, f, i, b, t) => mix(o, [1, 0.95, 0.6], [1, 0.62, 0.05], i / 16, f * (((i + Math.floor(t * 24)) % 6 === 0) ? 1.4 : 0.85)) },
  { id: 'royal', name: 'Regalia', len: 16, desc: 'Finish a 7-day Daily Dig streak', check: S => Math.max(S.daily.best || 0, S.daily.streak || 0) >= 7,
    col: (o, f, i) => mix(o, [1, 0.85, 0.3], [0.5, 0.1, 0.9], i / 16, f) },
  { id: 'void', name: 'Event Horizon', len: 20, desc: 'Ascend once', check: S => S.asc.n >= 1,
    col: (o, f, i, b, t) => hsl(o, 0.78 + 0.05 * Math.sin(t * 4 + i * 0.5), 1, i < 2 ? 0.9 : 0.35, f) },
  { id: 'sovereign', name: 'Sovereign', len: 24, desc: 'Unlock every other trail', check: S => TRAILS.every(x => x.id === 'sovereign' || x.check(S)),
    col: (o, f, i, b, t) => hsl(o, 0.12 + 0.08 * Math.sin(t * 3 - i * 0.4), 1, 0.5 + 0.35 * Math.max(0, Math.sin(t * 12 - i * 0.8)), f) },
];
export const TRAIL_MAX = 24;
export const trailById = id => TRAILS.find(x => x.id === id) || TRAILS[0];
export const trailsOwned = S => TRAILS.filter(x => x.check(S)).map(x => x.id);
