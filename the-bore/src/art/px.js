// Pixel-art helpers. A sprite is an array of equal-length strings plus a palette that maps each
// character to a CSS colour ('.' and ' ' are always transparent). Everything renders to canvases
// at 1 px per cell; scale up with nearest-neighbour (CSS image-rendering: pixelated, or three.js
// NearestFilter) so every pixel stays crisp.

const cache = new Map();

// Draw a sprite into a 2D context at (ox, oy). Palette values may be strings or null.
export function blit(g, rows, pal, ox = 0, oy = 0) {
  for (let y = 0; y < rows.length; y++) {
    const r = rows[y];
    for (let x = 0; x < r.length; x++) {
      const ch = r[x]; if (ch === '.' || ch === ' ') continue;
      const c = pal[ch]; if (!c) continue;
      g.fillStyle = c; g.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

// Sprite -> canvas (cached by key when one is given).
export function spriteCanvas(rows, pal, key) {
  if (key && cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  blit(c.getContext('2d'), rows, pal);
  if (key) cache.set(key, c);
  return c;
}

// Colour maths for palettes derived from a base hex (number or '#rrggbb').
export function hexToRgb(h) { if (typeof h === 'string') h = parseInt(h.replace('#', ''), 16); return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; }
export function css([r, g, b]) { return `rgb(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`; }
// k < 1 darkens, k > 1 lightens toward white (keeps hue instead of clipping).
export function shade(h, k) {
  const c = hexToRgb(h);
  return css(k <= 1 ? c.map(v => v * k) : c.map(v => v + (255 - v) * Math.min(1, k - 1)));
}
// Blend two colours, t in 0..1.
export function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return css(A.map((v, i) => v + (B[i] - v) * t)); }
// Deterministic small RNG for dithering/noise in procedural parts.
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
