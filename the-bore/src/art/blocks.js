// Hand-built pixel art for block faces and the Warden boss.
// Every face is authored on a 32x32 grid (the Warden on 64x96): a lit rock body whose facet layout is
// hand-placed (seed points per type), a 2 px bevel, and a type emblem made from hand-drawn sprite
// grids plus a few clean geometric primitives (circles, spikes). All colours come from small ramps
// derived from the block's `base` and `accent`, with hue-shifted shadows (cool) and highlights (warm),
// so strata tints carry through. Glowing pixels are also recorded so an emissive map can be built.
import { hexToRgb } from './px.js';

// ---------------------------------------------------------------- colour ramps (rgb arrays)
const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lift = (a, k) => lerp(a, [255, 255, 255], k);
const rgbStr = c => `rgb(${clamp(c[0])},${clamp(c[1])},${clamp(c[2])})`;
const COOL = [40, 24, 78], WARM = [255, 226, 170];
const lum = c => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;

// Six-step ramp: 0 crack, 1 shadow, 2 dark, 3 mid (= base), 4 lit, 5 highlight.
function ramp(hex) {
  const c = hexToRgb(hex);
  return [
    mul(lerp(c, COOL, 0.35), 0.36),
    mul(lerp(c, COOL, 0.22), 0.6),
    mul(lerp(c, COOL, 0.1), 0.8),
    c,
    lift(lerp(c, WARM, 0.16), 0.16),
    lift(lerp(c, WARM, 0.3), 0.36),
  ];
}
// Accent ramp: a deep, b dim, c accent, d bright, w near-white.
function aramp(hex) {
  const c = hexToRgb(hex);
  return { a: mul(lerp(c, [90, 0, 40], 0.3), 0.42), b: mul(lerp(c, [120, 20, 30], 0.15), 0.72), c, d: lift(c, 0.5), w: lift(c, 0.85) };
}
const rnd = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- pixel buffer
class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Array(w * h).fill(null); this.e = new Uint8Array(w * h); }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.in(x, y) ? this.d[y * this.w + x] : null; }
  set(x, y, c, em = 0) { x |= 0; y |= 0; if (!c || !this.in(x, y)) return; this.d[y * this.w + x] = c; this.e[y * this.w + x] = em; }
  em(x, y) { return this.in(x, y) ? this.e[y * this.w + x] : 0; }
  rect(x, y, w, h, c, em = 0) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, em); }
  // Sprite grid: rows of chars, pal maps char -> rgb; uppercase-in-`glowKeys` chars are marked emissive.
  blit(rows, pal, ox = 0, oy = 0, glowKeys = '') {
    for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x]; if (ch === '.' || ch === ' ') continue;
      const c = pal[ch]; if (c) this.set(ox + x, oy + y, c, glowKeys.includes(ch) ? 1 : 0);
    }
  }
  line(x0, y0, x1, y1, c, em = 0) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx + dy;
    for (;;) { this.set(x0, y0, c, em); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
  }
  poly(pts, c, em = 0) { for (let i = 0; i + 1 < pts.length; i++) this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], c, em); }
  // Blend non-emissive neighbours of emissive pixels toward `col` (a soft halo, 1 or 2 px).
  glow(col, t = 0.5, r = 1, test = (x, y) => this.em(x, y)) {
    const hits = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (test(x, y)) continue; let best = 0;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if ((i || j) && test(x + i, y + j)) best = Math.max(best, (Math.abs(i) + Math.abs(j) <= 1 ? 1 : 0.55) * (r > 1 && Math.max(Math.abs(i), Math.abs(j)) > 1 ? 0.5 : 1));
      if (best) hits.push([x, y, best]);
    }
    for (const [x, y, b] of hits) { const i = y * this.w + x; if (this.d[i]) this.d[i] = lerp(this.d[i], col, t * b); }
  }
  // Outline: any empty-of-mask pixel 4-adjacent to the mask gets colour c.
  outline(mask, c) {
    const out = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!mask(x, y) && (mask(x - 1, y) || mask(x + 1, y) || mask(x, y - 1) || mask(x, y + 1))) out.push([x, y]);
    for (const [x, y] of out) this.set(x, y, c);
  }
  bevel(k = 1) {
    const { w, h } = this;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const m = Math.min(x, y, w - 1 - x, h - 1 - y); if (m > 1) continue;
      const i = y * w + x; const c = this.d[i]; if (!c) continue;
      const light = x + y < Math.min(w, h) - 1 ? (x <= 1 || y <= 1) && !(w - 1 - x <= 1 && x > y) && !(h - 1 - y <= 1 && y > x) : false;
      if (light) this.d[i] = m === 0 ? lift(lerp(c, WARM, 0.2), 0.32 * k) : lift(c, 0.14 * k);
      else this.d[i] = m === 0 ? mul(lerp(c, COOL, 0.3), 0.42) : mul(lerp(c, COOL, 0.15), 0.7);
    }
  }
  flush(g, ox = 0, oy = 0) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = this.d[y * this.w + x]; if (!c) continue; g.fillStyle = rgbStr(c); g.fillRect(ox + x, oy + y, 1, 1); }
  }
  flushEmissive(g) {
    g.fillStyle = '#000'; g.fillRect(0, 0, this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.e[y * this.w + x]) { g.fillStyle = rgbStr(this.d[y * this.w + x]); g.fillRect(x, y, 1, 1); }
  }
}

// ---------------------------------------------------------------- rock body
// Facets from hand-placed seed points [x, y, tone]. Distances are squashed vertically so slabs read as
// bedded strata. Each facet is lit from the top-left: lit rim on its upper/left boundary, shadow rim on
// its lower/right boundary, dark cracks between. A sparse sprinkle of single-pixel grit, no noise soup.
const SEEDS = {
  stone: [[5, 4, 3], [19, 3, 2], [29, 7, 3], [9, 13, 2], [23, 14, 3], [3, 22, 3], [15, 22, 2], [27, 24, 2], [8, 30, 2], [21, 30, 3]],
  ore: [[6, 5, 3], [22, 4, 2], [12, 15, 2], [27, 17, 3], [4, 25, 2], [18, 27, 3]],
  coarse: [[8, 7, 3], [25, 6, 2], [16, 17, 2], [5, 27, 3], [26, 26, 3]],
  crust: [[6, 6, 2], [18, 4, 3], [28, 11, 2], [10, 17, 3], [22, 20, 2], [4, 27, 2], [15, 28, 3], [28, 28, 3]],
  rubble: [[6, 5, 3], [20, 4, 2], [29, 12, 3], [11, 15, 2], [22, 19, 3], [4, 25, 2], [15, 28, 3], [28, 28, 2]],
  smooth: [[8, 8, 3], [24, 9, 3], [10, 24, 3], [24, 25, 3]],
  warden: [[8, 6, 3], [30, 4, 2], [54, 8, 3], [12, 26, 2], [50, 28, 3], [6, 50, 3], [32, 48, 2], [58, 52, 2], [14, 72, 2], [50, 74, 3], [8, 90, 3], [32, 88, 2], [58, 92, 3]],
};
function rock(p, R, seeds, { squash = 1.55, crack = 0.9, grit = 0.07, seed = 7, ox = 0, oy = 0, w = p.w, h = p.h, cracks = true } = {}) {
  const v = p.variant | 0;
  if (v) seeds = seeds.map(([x, y, t]) => [v & 1 ? w - 1 - x : x, v & 2 ? (y + h * 0.37) % h : y, v & 4 ? 5 - t : t]);
  const r = rnd(seed + v * 977), id = new Int16Array(w * h), cr = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d1 = 1e9, d2 = 1e9, b = 0;
    for (let i = 0; i < seeds.length; i++) {
      const dx = x - seeds[i][0], dy = (y - seeds[i][1]) * squash, d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; b = i; } else if (d < d2) d2 = d;
    }
    id[y * w + x] = b; cr[y * w + x] = cracks && d2 - d1 < crack ? 1 : 0;
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? -1 : (cr[y * w + x] ? -2 : id[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (cr[y * w + x]) { p.set(ox + x, oy + y, R[0]); continue; }
    const me = id[y * w + x]; let t = seeds[me][2];
    const ul = at(x - 1, y) !== me || at(x, y - 1) !== me, dr = at(x + 1, y) !== me || at(x, y + 1) !== me;
    const ulOut = (at(x - 1, y) === -1 || at(x, y - 1) === -1), drOut = (at(x + 1, y) === -1 || at(x, y + 1) === -1);
    if (ul && !ulOut) t += 1; else if (dr && !drOut) t -= 1;
    else { const q = r(); if (q < grit) t -= 1; else if (q < grit * 1.6) t += 1; }
    p.set(ox + x, oy + y, R[Math.max(1, Math.min(5, t))]);
  }
  return { id, cr };
}

// ---------------------------------------------------------------- shape helpers
// Shaded sphere/ellipse lit from the top-left, quantised into the given colour list (dark -> light).
function orb(p, cx, cy, rx, ry, cols, { outline = null, em = 0, spec = true } = {}) {
  const inside = (x, y) => { const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry; return nx * nx + ny * ny <= 1; };
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
    if (!inside(x, y)) continue;
    const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const l = Math.max(0, -0.55 * nx - 0.6 * ny + 0.58 * nz);
    p.set(x, y, cols[Math.min(cols.length - 1, Math.floor(l * cols.length * 0.98))], em);
  }
  if (outline) p.outline(inside, outline);
  if (spec) { const sx = Math.round(cx - rx * 0.42 - 0.5), sy = Math.round(cy - ry * 0.45 - 0.5); p.set(sx, sy, lift(cols[cols.length - 1], 0.6), em); }
  return inside;
}
// Faceted crystal spike pointing up (tip at top): light left face, dark right face, bright ridge.
function spike(p, cx, baseY, hw, h, lean, A, glow = 1) {
  const tipY = baseY - h;
  for (let y = tipY; y <= baseY; y++) {
    const f = (y - tipY) / h, c = cx + lean * (1 - f), half = Math.min(hw, (y - tipY) * 0.9 + 0.3);
    const x0 = Math.round(c - half), x1 = Math.round(c + half), mid = Math.round(c);
    for (let x = x0; x <= x1; x++) {
      let col = x < mid ? A.c : x === mid ? A.w : A.b;
      if (x === x0 || x === x1) col = A.a;
      if (y === tipY) col = A.w;
      if (x === mid - 1 && f < 0.5) col = A.d;
      p.set(x, y, col, glow && x > x0 && x < x1 ? 1 : 0);
    }
  }
}
const ink = (R, k = 0.55) => mul(R[0], k);

// ---------------------------------------------------------------- sprite grids
const NUG = ['.kkkk.', 'kcdwck', 'kbccbk', 'kabbak', '.kkkk.'];
const NUG_S = ['.kk.', 'kdwk', 'kbck', '.kk.'];
const GOLD_BIG = ['..kkkk...', '.kdwddk..', 'kcdddcck.', 'kbccccbbk', 'kabbbbbak', '.kaaakkk.'];
const GOLD_MID = ['.kkkk.', 'kdwdck', 'kcccbk', 'kabbak', '.kkk..'];
const FONT = {
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
};
const RUNE_KEY = ['....d....', '...d.d...', '..d.w.d..', '.d..w..d.', '....w....', '..ddwdd..', '....w....', '....w....', '...d.d...', '..d...d..', '.d.....d.'];
const WARD_CORE = ['....c....', '...c.c...', '..c...c..', '.c..d..c.', 'c..dwd..c', '.c..d..c.', '..c...c..', '...c.c...', '....c....'];
const SKULL = ['..cccc..', '.cddddc.', 'cdkkddcc', 'cdkkdddc', 'cddddddc', '.cdcddc.', 'cd.cdc..', '.cc.c...'];
const TAIL = ['....cc', '...cdc', '..cdc.', '.cdc..', 'cdc...', 'cc....', 'cdc...', '.cdc..', '..cdc.', '...cdc', '....cc'];
const STAR = ['..w..', '.wdw.', 'wd.dw', '.wdw.', '..w..'];
const SPARK = ['d.c.d', '.cwc.', 'cwwwc', '.cwc.', 'd.c.d'];
const GLYPHS = [
  ['###', '#.#', '###', '..#', '..#'], ['#.#', '###', '.#.', '###', '#.#'], ['.#.', '###', '.#.', '#.#', '#.#'],
  ['##.', '#.#', '##.', '#.#', '##.'], ['#..', '###', '#.#', '###', '..#'], ['###', '.#.', '###', '#..', '###'],
];

// ---------------------------------------------------------------- faces (32x32)
const FACES = {
  stone(p, R) {
    rock(p, R, SEEDS.stone, { seed: 11 });
    // hand-placed pebbles and chips so the plain block still has character (spots shift per variant)
    const v = p.variant | 0, fx = x => (v & 1 ? 29 - x : x), fy = y => (v & 2 ? (y + 12) % 26 + 2 : y);
    p.blit(['.43', '432', '321'], { 4: R[5], 3: R[4], 2: R[3], 1: R[1] }, fx(12), fy(6));
    p.blit(['.4.', '421', '.1.'], { 4: R[4], 2: R[3], 1: R[1] }, fx(24), fy(19));
    p.blit(['32', '21'], { 3: R[4], 2: R[2], 1: R[1] }, fx(6), fy(25));
    if (v & 4) p.blit(['.0', '0.'], { 0: R[0] }, fx(18), fy(11));
  },

  // ---- filler: cheap rock chewed through in bulk. Calm, low contrast, no emblem, no glow.
  dirt(p, R) {
    // packed earth: warm, a touch darker than stone, fine two-tone grain in soft compaction bands
    const D = R.map(c => mul(lerp(c, [150, 92, 44], 0.14), 0.86));
    const v = p.variant | 0, r = rnd(301 + v * 131);
    const band = y => Math.sin((y + v * 3.7) * 0.55 + Math.sin(y * 0.21 + v) * 1.4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const q = r(), b = band(y + (x >> 3) * 0.35);
      let t = b > 0.55 ? 3 : 2;
      if (q < 0.1) t -= 1; else if (q > 0.94) t += 1;
      p.set(x, y, D[Math.max(1, Math.min(4, t))]);
    }
    // a few clods: soft lit top-left, shadow under
    for (let k = 0; k < 4; k++) {
      const cx = 3 + Math.floor(r() * 26), cy = 3 + Math.floor(r() * 26);
      p.blit(['.33.', '3442', '.21.'], { 4: D[4], 3: D[3], 2: D[2], 1: D[1] }, cx, cy);
    }
    // pebble specks
    for (let k = 0; k < 5; k++) {
      const x = 2 + Math.floor(r() * 28), y = 2 + Math.floor(r() * 28);
      if (k < 2) p.blit(['43', '21'], { 4: R[4], 3: R[3], 2: R[2], 1: D[0] }, x, y);
      else { p.set(x, y, R[4]); p.set(x + 1, y + 1, D[1]); }
    }
    // thin root threads wandering down/sideways
    const root = lerp(D[1], [70, 44, 24], 0.3);
    for (let k = 0; k < 2; k++) {
      let x = 4 + Math.floor(r() * 24), y = Math.floor(r() * 12); const len = 7 + Math.floor(r() * 8), dir = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < len; i++) { p.set(x, y, root); p.set(x + 1, y, D[2]); y += 1; if (r() < 0.45) x += dir; if (r() < 0.15) p.set(x - dir, y, root); }
    }
    for (let k = 0; k < 6; k++) p.set(Math.floor(r() * 32), Math.floor(r() * 32), D[0]);
  },

  gravel(p, R) {
    // loose rounded pebbles packed in a dark matrix, each with a little top-left highlight
    const v = p.variant | 0, r = rnd(401 + v * 173);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) p.set(x, y, r() < 0.25 ? lerp(R[1], R[2], 0.5) : R[1]);
    const peb = [];
    for (let tries = 0; tries < 900 && peb.length < 34; tries++) {
      const rx = 1.6 + r() * 2.2, ry = rx * (0.65 + r() * 0.3), cx = r() * 32, cy = r() * 32;
      if (peb.some(q => Math.hypot((q[0] - cx) / (q[2] + rx), (q[1] - cy) / (q[3] + ry)) < 0.92)) continue;
      peb.push([cx, cy, rx, ry]);
    }
    for (const [cx, cy, rx, ry] of peb) {
      const t = r(), tone = t < 0.25 ? -1 : t > 0.8 ? 1 : 0;
      const cols = [R[Math.max(1, 1 + tone)], R[2 + tone], R[3 + tone], R[Math.min(5, 4 + tone)]];
      if (t > 0.45 && t < 0.6) cols.forEach((c, i) => cols[i] = lerp(c, [150, 110, 80], 0.12));
      orb(p, cx, cy, rx, ry, cols, { outline: R[0], spec: false });
      if (rx > 2) p.set(Math.round(cx - rx * 0.4 - 0.5), Math.round(cy - ry * 0.45 - 0.5), R[5]);
    }
  },

  rubble(p, R) {
    // broken rock: big angular chunks, wide dark gaps, each chunk split into a lit and a shaded plane
    const v = p.variant | 0;
    const { id, cr } = rock(p, R, SEEDS.rubble, { seed: 501, squash: 1.0, crack: 2.0, grit: 0.05 });
    const S = SEEDS.rubble.map(([x, y]) => [v & 1 ? 31 - x : x, v & 2 ? (y + 32 * 0.37) % 32 : y]);
    const deep = mul(R[0], 0.55);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const i = y * 32 + x;
      if (cr[i]) {
        // gap core is darker than its edges so chunks look loose, not cemented
        const n = (x > 0 && cr[i - 1]) + (x < 31 && cr[i + 1]) + (y > 0 && cr[i - 32]) + (y < 31 && cr[i + 32]);
        if (n >= 3) p.set(x, y, deep);
        continue;
      }
      const s = S[id[i]], k = (id[i] * 7) % 5;
      // facet split line through the chunk centre at a per-chunk angle; the far side drops a tone
      const a = 0.6 + k * 0.5, side = (x - s[0]) * Math.cos(a) + (y - s[1]) * Math.sin(a);
      if (side > 0.5) { const c = p.get(x, y); p.set(x, y, mul(lerp(c, COOL, 0.12), 0.8)); }
      else if (side > -0.5 && side <= 0.5 && k % 2) { const c = p.get(x, y); p.set(x, y, lift(c, 0.12)); }
    }
  },

  ore(p, R, A) {
    rock(p, R, SEEDS.ore, { seed: 21, grit: 0.05 });
    // rusty vein: a dark band with an iron-stained halo, then nuggets riding along it
    const vein = [[1, 9], [6, 11], [11, 10], [15, 14], [20, 15], [25, 13], [30, 15]];
    const vein2 = [[13, 30], [15, 24], [19, 21], [20, 15]];
    const stain = lerp(R[2], A.a, 0.55);
    for (const v of [vein, vein2]) { for (let o = -1; o <= 1; o++) p.poly(v.map(([x, y]) => [x, y + o]), stain); p.poly(v, R[0]); p.poly(v.map(([x, y]) => [x, y + 1]), mul(A.a, 0.8)); }
    const pal = { k: ink(R, 0.7), a: A.a, b: A.b, c: A.c, d: A.d, w: A.w };
    p.blit(NUG, pal, 3, 7, 'cdw'); p.blit(NUG, pal, 17, 12, 'cdw'); p.blit(NUG_S, pal, 11, 8, 'dw');
    p.blit(NUG, pal, 14, 21, 'cdw'); p.blit(NUG_S, pal, 25, 11, 'dw'); p.blit(NUG_S, pal, 6, 22, 'dw'); p.blit(NUG_S, pal, 24, 24, 'dw');
  },

  crystal(p, R, A) {
    rock(p, R.map(c => mul(c, 0.78)), SEEDS.coarse, { seed: 31, grit: 0.05 });
    // geode: a jagged hollow broken open in the rock, thin agate rind, crystals crowding out of it
    const cx = 16, cy = 17, RAD = [11, 12, 10, 12.5, 11, 13, 11.5, 12, 10.5, 12, 11, 12.5, 10, 11.5, 12, 10.5];
    const rad = (x, y) => { const a = (Math.atan2(y + 0.5 - cy, x + 0.5 - cx) / (Math.PI * 2) + 1) * 16; const i = Math.floor(a) % 16, f = a - Math.floor(a); return RAD[i] * (1 - f) + RAD[(i + 1) % 16] * f; };
    const dist = (x, y) => Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.1) / rad(x, y);
    const rindL = lift(lerp(R[3], A.c, 0.25), 0.35), rindD = lerp(R[1], A.a, 0.4), hole = mul(lerp(R[0], A.a, 0.5), 0.5);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = dist(x, y); if (d > 1) continue;
      p.set(x, y, d > 0.88 ? ((x + y < 33) ? rindD : rindL) : d > 0.8 ? rindL : hole);
    }
    p.outline((x, y) => dist(x, y) <= 1, R[0]);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const dx = (x + 0.5 - 16) / 9, dy = (y + 0.5 - 23) / 5; if (dx * dx + dy * dy < 1 && dist(x, y) < 0.8) p.set(x, y, lerp(hole, A.b, 0.45)); }
    // druse teeth hanging from the roof, then the cluster from back to front
    for (const [x, y, h] of [[10, 8, 3], [13, 7, 2], [17, 6, 3], [21, 7, 2], [24, 9, 2]]) for (let k = 0; k < h; k++) p.set(x, y + k, k === h - 1 ? A.d : A.b, 1);
    spike(p, 7, 23, 2, 7, 3, A); spike(p, 25, 23, 2, 8, -3, A);
    spike(p, 11, 26, 3, 12, 2, A); spike(p, 21, 26, 3, 12, -2, A);
    spike(p, 16, 28, 3.5, 17, 0, A);
    spike(p, 13, 28, 1.5, 5, -1, A); spike(p, 19, 28, 1.5, 6, 1, A);
    p.glow(A.c, 0.3, 1, (x, y) => p.em(x, y) && dist(x, y) < 0.8);
    p.blit(['.w.', 'w.w', '.w.'], { w: A.w }, 22, 13, 'w');
  },

  gold(p, R, A) {
    rock(p, R, SEEDS.coarse, { seed: 41 });
    // quartz seam carrying the gold, running corner to corner
    const q = lift(lerp(R[4], [240, 236, 220], 0.5), 0.25), qs = lerp(R[2], [210, 200, 180], 0.4);
    for (let i = -2; i <= 2; i++) p.poly([[0, 26 + i], [8, 21 + i], [15, 17 + i], [22, 11 + i], [31, 6 + i]], Math.abs(i) === 2 ? qs : q);
    p.poly([[0, 29], [8, 24], [15, 20], [22, 14], [31, 9]], R[1]);
    const pal = { k: mul(lerp(R[0], [60, 30, 0], 0.4), 0.8), a: A.a, b: A.b, c: A.c, d: A.d, w: A.w };
    p.blit(GOLD_BIG, pal, 10, 13, 'bcdw'); p.blit(GOLD_MID, pal, 21, 7, 'cdw'); p.blit(GOLD_MID, pal, 2, 20, 'cdw');
    p.blit(NUG_S, pal, 20, 16, 'dw'); p.blit(NUG_S, pal, 27, 4, 'dw'); p.blit(NUG_S, pal, 6, 25, 'dw');
    p.glow(A.c, 0.18);
    p.blit(['.w.', 'www', '.w.'], { w: A.w }, 11, 12, 'w');
  },

  armor(p, R, A) {
    // riveted steel: two plates over a dark frame, brushed with horizontal streaks
    p.rect(0, 0, 32, 32, R[1]);
    const plate = (x, y, w, h) => {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const edgeUL = i === 0 || j === 0, edgeDR = i === w - 1 || j === h - 1;
        let c = (j + (i >> 3)) % 5 === 0 ? R[2] : R[3];
        if (edgeUL) c = R[5]; else if (edgeDR) c = R[0]; else if (i === 1 || j === 1) c = R[4];
        p.set(x + i, y + j, c);
      }
    };
    plate(2, 2, 28, 13); plate(2, 17, 28, 13);
    // diagonal scuffs
    p.line(6, 21, 11, 26, R[4]); p.line(7, 21, 12, 26, R[2]); p.line(20, 5, 24, 9, R[4]); p.line(21, 5, 25, 9, R[2]);
    // centre reinforcing strap across the seam
    for (let y = 12; y < 20; y++) for (let x = 13; x < 19; x++) p.set(x, y, x === 13 || y === 12 ? R[5] : x === 18 || y === 19 ? R[0] : R[3]);
    const rivet = ['.45.', '4531', '5321', '.11.'];
    const pal = { 5: lift(A.c, 0.4), 4: A.c, 3: R[3], 2: R[2], 1: R[0] };
    for (const [x, y] of [[4, 4], [24, 4], [4, 24], [24, 24], [14, 14], [4, 11], [24, 11], [4, 18], [24, 18]]) p.blit(rivet, pal, x, y);
  },

  tnt(p, R, A) {
    // a bundle of three sticks strapped on a dark plank backing
    const wood = [mul(lerp(R[0], [40, 24, 10], 0.6), 0.8), mul(lerp(R[1], [70, 44, 20], 0.6), 0.9)];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) p.set(x, y, (y % 8 === 7) ? wood[0] : (x * 7 + (y >> 3) * 13) % 29 === 0 ? wood[0] : wood[1]);
    const red = [mul(R[0], 0.9), R[1], R[2], R[3], R[4], R[5]];
    const stick = [0, 4, 5, 4, 3, 3, 2, 1, 0];
    for (const sx of [2, 11, 20]) {
      for (let y = 8; y < 31; y++) for (let i = 0; i < 9; i++) p.set(sx + i, y, i === 0 || i === 8 ? red[0] : red[stick[i]]);
      // paper end cap
      const cap = [lerp(A.c, R[1], 0.4), A.c, lift(A.c, 0.3)];
      for (let i = 1; i < 8; i++) { p.set(sx + i, 7, i < 3 ? cap[2] : i < 6 ? cap[1] : cap[0]); p.set(sx + i, 8, cap[0]); }
      p.set(sx + 4, 7, mul(R[0], 0.7));
    }
    // label band with stencilled TNT
    const tan = [mul(A.c, 0.55), mul(A.c, 0.8), A.c, lift(A.c, 0.35)];
    for (let y = 14; y < 22; y++) for (let x = 1; x < 31; x++) p.set(x, y, y === 14 ? tan[3] : y === 21 ? tan[0] : x === 1 ? tan[3] : x === 30 ? tan[0] : y === 20 ? tan[1] : tan[2]);
    const tx = (s, ox) => { let x = ox; for (const ch of s) { p.blit(FONT[ch], { '#': mul(R[0], 0.9) }, x, 15); x += FONT[ch][0].length + 1; } };
    tx('TNT', 10);
    // wire binding
    for (const y of [11, 25]) for (let x = 1; x < 31; x++) p.set(x, y, x % 2 ? [70, 66, 60] : [150, 146, 140]);
    // fuse from the middle stick, curling up to a spark
    const fuse = [180, 170, 150];
    p.poly([[15, 6], [15, 4], [17, 2], [20, 2], [22, 4]], mul(fuse, 0.55)); p.poly([[16, 6], [16, 4], [18, 3]], fuse);
    p.blit(SPARK, { c: [255, 170, 40], d: [255, 90, 20], w: [255, 250, 210] }, 21, 0, 'cdw');
  },

  lucky(p, R, A) {
    // dark rock with a gilded frame and a glowing four-leaf clover rune, sparkles at the corners
    rock(p, R, SEEDS.smooth, { seed: 77, grit: 0.05, crack: 0.8 });
    const gold = [[90, 52, 8], [170, 110, 20], [235, 175, 40], [255, 222, 110], [255, 250, 210]];
    for (let i = 2; i < 30; i++) { p.set(i, 2, gold[3], 1); p.set(i, 29, gold[1], 1); p.set(2, i, gold[2], 1); p.set(29, i, gold[1], 1); }
    for (let i = 3; i < 29; i++) { p.set(i, 3, gold[0]); p.set(3, i, gold[0]); }
    // four heart-shaped leaves: two lobes each, pointing at the middle, split by dark seams
    const lobe = (cx, cy) => (x, y) => { const dx = x + 0.5 - cx, dy = y + 0.5 - cy; return dx * dx + dy * dy <= 7.3; };
    const L = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.push(lobe(16 + sx * 3, 16 + sy * 7.5), lobe(16 + sx * 7.5, 16 + sy * 3), lobe(16 + sx * 5, 16 + sy * 5));
    const inC = (x, y) => { const dx = Math.abs(x + 0.5 - 16), dy = Math.abs(y + 0.5 - 16); if (dx < 1 && dy < 1) return true; if (dx < 0.9 || dy < 0.9) return false; return L.some(f => f(x, y)); };
    for (let y = 6; y < 27; y++) for (let x = 6; x < 27; x++) if (inC(x, y)) p.set(x, y, (x + y) < 30 ? A.w : (x + y) < 34 ? A.d : A.c, 1);
    p.glow(A.c, 0.7, 2, inC); p.outline(inC, mul(A.a, 0.5));
    for (let y = 17; y < 28; y++) p.set(17 + Math.floor((y - 17) / 3), y, A.b, 1);   // stem
    for (const [x, y] of [[5, 5], [26, 5], [5, 26], [26, 26]]) p.blit(STAR, { w: gold[4], d: gold[3] }, x - 2, y - 2, 'wd');
  },

  capsule(p, R, A) {
    // brass housing with a recessed socket holding a glowing power-up pill stamped with a bolt
    rock(p, R, SEEDS.smooth, { seed: 51, grit: 0.03, crack: 0.7 });
    for (let y = 6; y < 26; y++) for (let x = 1; x < 31; x++) p.set(x, y, y === 6 || x === 1 ? R[0] : y === 25 || x === 30 ? R[5] : mul(R[0], 0.8));
    const inPill = (x, y) => { const dx = Math.max(0, Math.abs(x + 0.5 - 16) - 8), dy = y + 0.5 - 16; return dx * dx + dy * dy <= 40; };
    const rows = [A.w, A.w, A.d, A.d, A.c, A.c, A.c, A.c, A.c, A.b, A.b, A.a, A.a];
    for (let y = 9; y < 23; y++) for (let x = 2; x < 30; x++) if (inPill(x, y)) p.set(x, y, rows[Math.min(12, y - 9)], 1);
    p.glow(A.c, 0.6, 2, inPill);
    p.outline(inPill, mul(A.a, 0.55));
    p.line(6, 11, 12, 11, [255, 255, 255], 1); p.line(5, 12, 6, 12, [255, 255, 255], 1);
    const bolt = ['....kkk', '...kkk.', '..kkk..', '.kkkkkk', 'kkkkkk.', '...kkk.', '..kkk..', '.kkk...', '.kk....'];
    const amber = lerp(R[1], [120, 40, 0], 0.35);
    p.blit(bolt, { k: amber }, 13, 12);
    for (const [x, y] of [[3, 2], [27, 2], [3, 27], [27, 27]]) p.blit(['42', '21'], { 4: R[5], 2: R[2], 1: R[0] }, x, y);
  },

  keystone(p, R, A) {
    // masonry arch stones with a carved keystone wedge carrying a glowing rune
    const D = R.map(c => mul(c, 0.72));
    p.rect(0, 0, 32, 32, D[0]);
    const brick = (x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p.set(x + i, y + j, i === 0 || j === 0 ? D[4] : i === w - 1 || j === h - 1 ? D[1] : (i * 3 + j * 5) % 11 === 0 ? D[2] : D[3]); };
    for (let row = 0; row < 4; row++) { const y = row * 8, off = row % 2 ? -6 : 0; for (let x = off; x < 32; x += 12) brick(x, y, 11, 7); }
    const half = y => 11 - (y - 2) * 0.17;
    const inK = (x, y) => y >= 2 && y <= 29 && Math.abs(x + 0.5 - 16) <= half(y);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (!inK(x, y)) continue;
      const l = !inK(x - 1, y) || !inK(x, y - 1), d = !inK(x + 1, y) || !inK(x, y + 1);
      p.set(x, y, l ? R[5] : d ? R[1] : (x + y * 2) % 13 === 0 ? R[3] : R[4]);
    }
    p.outline(inK, R[0]);
    // carved groove frame + rune
    for (let y = 6; y < 26; y++) for (let x = 0; x < 32; x++) if (inK(x, y) && !inK(x - 3, y) && inK(x - 2, y)) p.set(x, y, R[2]);
    for (let y = 6; y < 26; y++) for (let x = 0; x < 32; x++) if (inK(x, y) && !inK(x + 3, y) && inK(x + 2, y)) p.set(x, y, R[5]);
    for (let y = 9; y < 22; y++) for (let x = 11; x < 21; x++) p.set(x, y, R[2]);
    p.blit(RUNE_KEY, { d: A.c, w: A.w }, 12, 10, 'dw');
    p.glow(A.b, 0.6);
  },

  mirror(p, R, A) {
    // steel frame with corner bolts around a polished pane with diagonal glints
    p.rect(0, 0, 32, 32, R[2]);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const m = Math.min(x, y, 31 - x, 31 - y); if (m < 4) p.set(x, y, m === 3 ? (x + y < 31 ? R[0] : R[5]) : (x + y) % 9 === 0 ? R[3] : R[4]); }
    const sky = [mul(lerp(A.c, COOL, 0.5), 0.45), mul(lerp(A.c, COOL, 0.3), 0.62), lerp(A.c, R[3], 0.5), lerp(A.c, R[4], 0.2), A.c];
    for (let y = 4; y < 28; y++) for (let x = 4; x < 28; x++) {
      const t = (x - 4 + (27 - y)) / 46; let i = Math.floor((1 - t) * 4.99); // brighter toward the top-right
      if (((x + y) & 1) && Math.abs((1 - t) * 4.99 - Math.round((1 - t) * 4.99)) < 0.18) i = Math.max(0, i - 1);
      p.set(x, y, sky[Math.min(4, 4 - i)], 1);
    }
    const streak = (o, w, c) => { for (let k = 0; k < 24; k++) for (let j = 0; j < w; j++) { const x = 4 + k + j, y = 27 - k + o; if (x >= 4 && x < 28 && y >= 4 && y < 28) p.set(x, y, c, 1); } };
    streak(-6, 3, lift(A.c, 0.7)); streak(-5, 1, [255, 255, 255]); streak(2, 1, lift(A.c, 0.5)); streak(-14, 1, lift(A.c, 0.35));
    for (const [x, y] of [[1, 1], [28, 1], [1, 28], [28, 28]]) p.blit(['54', '41'], { 5: R[5], 4: R[3], 1: R[0] }, x, y);
  },

  magma(p, R, A) {
    // cooling basalt crust; the cracks between plates glow white-hot at the core, orange at the rim
    const { cr } = rock(p, R, SEEDS.crust, { seed: 61, crack: 1.25, grit: 0.05 });
    const hot = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && cr[y * 32 + x];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (hot(x, y)) {
      const n = hot(x - 1, y) + hot(x + 1, y) + hot(x, y - 1) + hot(x, y + 1);
      p.set(x, y, n >= 3 ? A.w : n === 2 && (x * 3 + y) % 4 ? A.d : A.c, 1);
    }
    p.glow(A.b, 0.75, 1, hot);
    p.glow(A.a, 0.35, 2, hot);
    // embers pooled in two pits
    for (const [x, y] of [[12, 8], [21, 24]]) p.blit(['.bb.', 'bccb', 'bcdb', '.bb.'], { b: A.b, c: A.c, d: A.w }, x, y, 'bcd');
  },

  ward(p, R, A) {
    // weathered slab with a carved ring sigil: groove, glowing inlay, rune core, four notches
    rock(p, R, SEEDS.smooth, { seed: 71, grit: 0.05, crack: 0.7 });
    const cx = 16, cy = 16;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d >= 8.6 && d < 12.6) {
        if (d < 9.6) p.set(x, y, R[5]); else if (d >= 11.6) p.set(x, y, R[0]);
        else p.set(x, y, d < 10.6 ? A.d : A.c, 1);
      } else if (d < 8.6) p.set(x, y, d < 7.6 ? R[2] : R[1]);
    }
    for (const [x, y] of [[15, 1], [15, 28], [1, 15], [28, 15]]) { p.rect(x, y, 3, 3, A.c, 1); p.set(x + 1, y + 1, A.w, 1); }
    p.blit(WARD_CORE, { c: A.c, d: A.d, w: A.w }, 12, 12, 'cdw');
    p.glow(A.b, 0.5);
  },

  relic(p, R, A) {
    // fossil fish pressed into shale: bone in relief with a carved shadow
    rock(p, R, SEEDS.stone, { seed: 81, grit: 0.05, squash: 2.1 });
    const B = { c: lerp(A.c, R[3], 0.25), d: A.w, k: R[0] };
    const bone = new Pix(32, 32);
    const sy = 16;
    bone.blit(SKULL, B, 2, sy - 4);
    for (let x = 9; x < 24; x++) { bone.set(x, sy, B.c); if (x % 2 === 0) bone.set(x, sy - 1, B.d); }
    const ribs = [6, 6, 6, 5, 5, 4, 4, 3];
    ribs.forEach((len, i) => { const x = 10 + i * 2; for (let j = 1; j <= len; j++) { const lean = j > len - 2 ? 1 : 0; bone.set(x + lean, sy - j - 1, j === 1 ? B.d : B.c); bone.set(x + lean, sy + j, B.c); } });
    bone.blit(TAIL, B, 24, sy - 5);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (bone.get(x, y) && !bone.get(x + 1, y + 1)) p.set(x + 1, y + 1, R[0]);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const c = bone.get(x, y); if (c) p.set(x, y, c); }
  },

  bumper(p, R, A) {
    // pinball pop bumper seen from the front: chrome rim, coloured skirt, dark gap, white star cap
    p.rect(0, 0, 32, 32, mul(R[0], 0.9));
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if ((x + y) % 4 === 0 || (x - y + 32) % 4 === 0) p.set(x, y, R[1]);
    const chrome = [[60, 60, 72], [120, 122, 136], [190, 194, 206], [245, 246, 255]];
    const skirt = [R[1], R[2], R[3], R[4], R[5]];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16, dy = y + 0.5 - 16, d = Math.hypot(dx, dy), l = (-dx - dy) / (d || 1); // -1..1, lit from top-left
      if (d < 14.6 && d >= 12.4) p.set(x, y, chrome[Math.max(0, Math.min(3, Math.round(1.5 + l * 1.6)))]);
      else if (d < 12.4 && d >= 9) { const k = Math.max(0, Math.min(4, Math.round(2 + l * 1.4 + (d < 10 ? -1 : 0)))); p.set(x, y, skirt[k], k >= 3 ? 1 : 0); }
      else if (d < 9 && d >= 7.6) p.set(x, y, mul(R[0], 0.6));
    }
    orb(p, 16, 16, 7.4, 7.4, [lerp(A.c, R[2], 0.5), lerp(A.c, R[3], 0.25), A.c, lift(A.c, 0.5), [255, 255, 255]], { em: 1 });
    p.blit(['..s..', '..s..', 'sssss', '.s.s.', 's...s'], { s: R[2] }, 14, 14);
  },

  prism(p, R, A) {
    // a glass prism on a dark field: white beam enters left, splits into a rainbow fan on the right
    const D = R.map(c => mul(c, 0.45));
    p.rect(0, 0, 32, 32, D[1]);
    for (let y = 0; y < 32; y += 4) for (let x = (y / 4) % 2 * 2; x < 32; x += 4) p.set(x, y, D[2]);
    const RB = [[255, 70, 70], [255, 160, 50], [255, 240, 80], [80, 240, 110], [70, 150, 255], [170, 90, 255]];
    for (let x = 17; x < 31; x++) { const t = (x - 17) / 13; for (let b = 0; b < 6; b++) { const y0 = 15 + (b - 2.5) * (0.6 + t * 1.6); for (let j = 0; j < 2; j++) p.set(x, Math.round(y0 + j * 0.8), RB[b], 1); } }
    for (let x = 1; x < 9; x++) { const y = Math.round(19 - (x - 1) * 0.45); p.set(x, y, [255, 255, 255], 1); p.set(x, y + 1, lift(A.c, 0.4), 1); }
    const inT = (x, y) => { const yy = y + 0.5; if (yy < 4 || yy > 26) return false; const hw = (yy - 4) * 0.5; return Math.abs(x + 0.5 - 13) <= hw; };
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (!inT(x, y)) continue;
      const edgeL = !inT(x - 1, y), edgeR = !inT(x + 1, y), bot = !inT(x, y + 1);
      const glass = x < 13 ? lift(lerp(R[4], A.c, 0.5), 0.35) : lerp(R[3], A.c, 0.3);
      p.set(x, y, edgeL ? [255, 255, 255] : edgeR ? lift(R[4], 0.4) : bot ? R[2] : (x === 11 && y > 10) ? lift(glass, 0.5) : glass, 1);
    }
    p.outline(inT, D[0]);
    p.line(13, 5, 13, 25, lerp(R[3], A.c, 0.1), 1);
  },

  vault(p, R, A) {
    // steel strongbox door: riveted frame, hinge bars, gold locking wheel
    const S = R;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const m = Math.min(x, y, 31 - x, 31 - y); p.set(x, y, m < 3 ? (m === 2 ? (x + y < 31 ? S[0] : S[5]) : S[2]) : (y % 6 === 0 ? S[2] : S[3])); }
    for (let y = 3; y < 29; y++) for (let x = 3; x < 29; x++) if (x === 3 || y === 3) p.set(x, y, S[5]); else if (x === 28 || y === 28) p.set(x, y, S[1]);
    for (const [x, y] of [[1, 1], [15, 1], [29, 1], [1, 29], [15, 29], [29, 29], [29, 15]]) { p.set(x, y, S[5]); p.set(x + 1, y + 1, S[0]); }
    for (const y of [6, 22]) { p.rect(0, y, 6, 4, S[1]); p.rect(0, y, 6, 1, S[4]); p.rect(4, y, 2, 4, S[0]); }
    const G = { a: A.a, b: A.b, c: A.c, d: A.d, w: A.w };
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 17, dy = y + 0.5 - 16, d = Math.hypot(dx, dy), l = (-dx - dy) / (d || 1);
      if (d < 9.5 && d >= 7.6) p.set(x, y, l > 0.5 ? G.d : l > -0.3 ? G.c : G.b, 0);
      else if (d < 7.6 && d >= 6.6) p.set(x, y, S[0]);
      else if (d < 6.6) p.set(x, y, S[2]);
    }
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let k = 2; k < 8; k++) { p.set(16 + dx * k + (dy ? 0 : 0), 15 + dy * k, G.c); p.set(17 + dx * k, 16 + dy * k, dx > 0 || dy > 0 ? G.b : G.c); p.set(16 + dx * k + (dx ? 0 : 1), 15 + dy * k + (dy ? 0 : 1), G.c); }
    orb(p, 17, 16, 2.6, 2.6, [G.a, G.b, G.c, G.d], { outline: S[0] });
    for (const [x, y] of [[16, 5], [16, 26], [6, 15], [27, 15]]) { p.rect(x, y, 2, 2, G.c); p.set(x, y, G.w); p.set(x + 1, y + 1, G.a); }
  },

  spore(p, R, A) {
    // mossy rock grown over by three fungal pods with glowing spots
    const M = R.map(c => mul(c, 0.7));
    rock(p, M, SEEDS.ore, { seed: 91, grit: 0.06 });
    const pod = R.map(c => lerp(c, A.c, 0.12));
    const cols = [pod[1], pod[2], pod[3], pod[4], pod[5]];
    const dark = mul(R[0], 0.6);
    orb(p, 23, 25, 5, 4.6, cols, { outline: dark });
    orb(p, 21, 11, 7, 7.5, cols, { outline: dark });
    orb(p, 10, 20, 8, 9, cols, { outline: dark });
    const spot = (x, y, big) => big ? p.blit(['.c.', 'cwc', '.c.'], { c: A.c, w: A.w }, x, y, 'cw') : (p.set(x, y, A.d, 1));
    for (const [x, y, b] of [[6, 14, 1], [11, 20, 1], [7, 24, 0], [14, 26, 0], [13, 15, 0], [18, 7, 1], [24, 12, 1], [21, 16, 0], [24, 6, 0], [21, 24, 0], [25, 26, 0]]) spot(x, y, b);
    p.glow(A.b, 0.4);
    for (const [x, y] of [[29, 3], [4, 4], [8, 8], [27, 19], [31, 30]]) p.set(x, y, A.c, 1);
  },

  void(p, R, A) {
    // a rift in obsidian: starry dark inside, violet-hot edges, hairline cracks out to the rim
    const O = R.map(c => lerp(c, A.a, 0.18));
    rock(p, O, SEEDS.crust, { seed: 101, grit: 0.05 });
    const span = { 3: [15, 16], 4: [14, 16], 5: [14, 17], 6: [13, 17], 7: [12, 16], 8: [12, 17], 9: [11, 18], 10: [11, 19], 11: [10, 19], 12: [10, 20], 13: [9, 20], 14: [10, 21], 15: [10, 22], 16: [11, 21], 17: [11, 20], 18: [12, 20], 19: [12, 21], 20: [13, 20], 21: [13, 19], 22: [14, 19], 23: [14, 18], 24: [15, 18], 25: [15, 17], 26: [16, 17], 27: [16, 16], 28: [16, 16] };
    const inR = (x, y) => span[y] && x >= span[y][0] && x <= span[y][1];
    for (const [a, b] of [[[15, 3], [18, 0]], [[9, 13], [3, 10], [0, 11]], [[22, 15], [27, 18], [31, 17]], [[16, 28], [14, 31]], [[20, 19], [25, 24], [27, 23]]]) { p.poly([a, b], A.c, 1); }
    p.poly([[3, 10], [2, 6]], A.b); p.poly([[27, 18], [28, 22]], A.b);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (inR(x, y)) p.set(x, y, (y > 11 && y < 20 && x > 12 && x < 19) ? [4, 2, 10] : [16, 8, 30], 1);
    p.outline(inR, A.c);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (!inR(x, y) && p.get(x, y) === A.c) p.e[y * 32 + x] = 1;
    p.glow(A.b, 0.5, 1, (x, y) => p.em(x, y) && !inR(x, y));
    for (const [x, y, c] of [[15, 6, 'w'], [13, 11, 'c'], [17, 13, 'w'], [12, 16, 'd'], [19, 15, 'c'], [15, 18, 'w'], [17, 22, 'd'], [14, 24, 'c'], [16, 9, 'd'], [18, 19, 'c']]) p.set(x, y, c === 'w' ? [255, 255, 255] : c === 'd' ? A.d : A.c, 1);
    p.blit(['.w.', 'w.w', '.w.'], { w: A.w }, 14, 14, 'w'); p.set(15, 15, [255, 255, 255], 1);
  },

  rift(p, R, A) {
    // geode split by a living rift: violet-black rock torn open along a jagged seam, white-hot at
    // the core, with crystal splinters lifted out of the crack and hanging in the glow beside it
    const v = p.variant | 0, fx = x => (v & 1 ? 31 - x : x);
    const O = R.map((c, i) => mul(lerp(c, A.a, 0.22), i < 3 ? 0.8 : 0.92));
    rock(p, O, SEEDS.crust, { seed: 131, grit: 0.05, crack: 0.8 });
    // seam centreline: one x per row, a zig-zag of hand-placed kinks (two layouts, mirrored by v&1)
    const K = v & 4
      ? [[0, 9], [4, 12], [8, 10], [12, 15], [15, 13], [19, 18], [23, 16], [27, 21], [31, 20]]
      : [[0, 20], [3, 17], [7, 19], [11, 14], [15, 16], [18, 11], [22, 13], [26, 8], [31, 10]];
    const cxAt = y => { for (let i = 0; i + 1 < K.length; i++) { const [y0, x0] = K[i], [y1, x1] = K[i + 1]; if (y <= y1) return x0 + (x1 - x0) * (y - y0) / (y1 - y0); } return K[K.length - 1][1]; };
    // the rift is widest in the middle and pinches shut at both ends
    const halfW = y => Math.max(0, 2.6 * Math.sin(Math.PI * (y + 0.5) / 32) - 0.35 + ((y * 7) % 3 === 0 ? 0.5 : 0));
    const dR = (x, y) => Math.abs(fx(x) + 0.5 - cxAt(y)) - halfW(y);
    const inR = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && dR(x, y) <= 0;
    // chipped lip: rock along the tear is lit on the side facing the light, shadowed on the other
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = dR(x, y); if (d <= 0 || d > 2) continue;
      const leftSide = fx(x) + 0.5 < cxAt(y);
      p.set(x, y, d <= 1 ? (leftSide !== !!(v & 1) ? O[0] : lerp(O[4], A.b, 0.35)) : lerp(p.get(x, y), A.a, 0.4));
    }
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = dR(x, y); if (d > 0) continue;
      p.set(x, y, d < -1.6 ? [255, 246, 255] : d < -0.8 ? A.w : d < -0.2 ? A.d : A.c, 1);
    }
    // hairline fractures running off the rift, half of them still lit
    const H = [[[fx(cxAt(9) | 0), 9], [fx(5), 6], [fx(2), 7]], [[fx(cxAt(22) | 0), 22], [fx(28), 25], [fx(31), 24]], [[fx(cxAt(15) | 0), 15], [fx(24), 13]]];
    H.forEach((pts, i) => p.poly(pts, i === 2 ? A.b : A.c, i === 2 ? 0 : 1));
    p.glow(A.c, 0.5, 1, inR);
    p.glow(A.b, 0.25, 2, inR);
    // amethyst teeth lining the lips of the tear, pointing into the light (this is a geode, not a bolt)
    for (let y = 3; y < 30; y += 3) for (const side of [-1, 1]) {
      const yy = y + (side > 0 ? 1 : 0), e = cxAt(yy) + side * (halfW(yy) + 1.2), x = fx(Math.round(e - 0.5));
      if (halfW(yy) < 0.8 || inR(x, yy)) continue;
      p.set(x, yy, A.b); p.set(x, yy - 1, lerp(A.b, O[1], 0.4)); p.set(x - side * (v & 1 ? -1 : 1), yy, A.d, 1);
    }
    // floating splinters: small faceted shards beside the seam, tilted, each with a dark gap below
    const SH = [['..w', '.dc', 'dcb', 'cb.', 'a..'], ['.w.', 'wdc', 'dcb', '.cb', '.a.'], ['w..', 'cd.', 'bcd', '.bc', '..a']];
    const spots = (v & 2) ? [[4, 3, 0], [24, 4, 2], [5, 24, 1], [25, 22, 0], [14, 27, 2]] : [[6, 2, 1], [22, 6, 0], [3, 15, 2], [26, 17, 1], [10, 26, 0]];
    const pal = { a: A.a, b: A.b, c: A.c, d: A.d, w: [255, 250, 255] };
    for (const [sx, sy, k] of spots) {
      const x = fx(sx) - (v & 1 ? 2 : 0), rows = v & 1 ? flipRows(SH[k]) : SH[k];
      if (inR(x + 1, sy + 2)) continue;
      p.blit(rows.map(r => r.replace(/[^.]/g, 'k')), { k: mul(O[0], 0.6) }, x + 1, sy + 1);
      p.blit(rows, pal, x, sy, 'bcdw');
    }
    // motes drifting out of the crack
    for (const [x, y] of [[cxAt(5) + 3, 5], [cxAt(12) - 4, 12], [cxAt(19) + 4, 19], [cxAt(27) - 3, 27]]) p.set(fx(Math.round(x)), y, A.d, 1);
  },

  ember(p, R, A) {
    // charred rock studded with live coals: each nugget glows from a white-yellow heart out through
    // orange to a dull red rind, flecked with black char; faint seams of heat link them under the crust
    const v = p.variant | 0, fx = x => (v & 1 ? 31 - x : x), fy = y => (v & 2 ? 31 - y : y);
    const C = R.map((c, i) => mul(lerp(c, [26, 20, 18], 0.35), 0.75 + i * 0.03));
    rock(p, C, SEEDS.rubble, { seed: 141, grit: 0.09, crack: 1.1 });
    const r = rnd(1411 + v * 59);
    // ash flecks on the char
    for (let k = 0; k < 9; k++) p.set(Math.floor(r() * 32), Math.floor(r() * 32), lerp(C[4], [150, 140, 130], 0.4));
    const COALS = v & 4
      ? [[9, 9, 4.6, 3.8], [22, 7, 3, 2.6], [20, 20, 5.2, 4.2], [6, 24, 3.2, 2.8], [28, 27, 2, 1.8], [13, 16, 1.6, 1.4]]
      : [[10, 11, 5.2, 4.2], [23, 9, 3.4, 3], [22, 23, 4.4, 3.6], [7, 25, 2.8, 2.4], [27, 17, 1.8, 1.6], [15, 28, 1.8, 1.5]];
    const coals = COALS.map(([x, y, rx, ry]) => [fx(x), fy(y), rx, ry]);
    // heat veins first so the coals sit on top of them
    const hot = lerp(A.a, A.b, 0.5);
    for (let i = 0; i + 1 < 4; i++) {
      const [x0, y0] = coals[i], [x1, y1] = coals[i + 1];
      if (Math.abs(y1 - y0) > 18) continue;
      const mx = Math.round((x0 + x1) / 2 + (i % 2 ? 3 : -3)), my = Math.round((y0 + y1) / 2);
      p.poly([[x0 | 0, y0 | 0], [mx, my], [x1 | 0, y1 | 0]], mul(C[0], 0.7));
      p.poly([[x0 | 0, (y0 | 0) + 1], [mx, my + 1], [x1 | 0, (y1 | 0) + 1]], hot, 1);
    }
    // nuggets: lumpy (two overlapping blobs), heat ramp from the centre, char spots on the rind
    const ramp6 = [A.a, A.b, A.c, lerp(A.c, A.d, 0.6), lift(lerp(A.d, [255, 236, 140], 0.6), 0.3), [255, 252, 220]];
    const mask = new Uint8Array(32 * 32);
    coals.forEach(([cx, cy, rx, ry], i) => {
      const lumps = [[cx, cy, rx, ry], [cx + rx * 0.45 * (i % 2 ? 1 : -1), cy + ry * 0.35, rx * 0.65, ry * 0.7]];
      for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
        if (x < 0 || y < 0 || x > 31 || y > 31) continue;
        let best = 9;
        for (const [lx, ly, lrx, lry] of lumps) { const nx = (x + 0.5 - lx) / lrx, ny = (y + 0.5 - ly) / lry; best = Math.min(best, Math.sqrt(nx * nx + ny * ny)); }
        if (best > 1) continue;
        // heart sits a touch up-left of centre, so the coal reads round and lit
        const hx = (x + 0.5 - cx + rx * 0.15) / rx, hy = (y + 0.5 - cy + ry * 0.15) / ry, h = Math.sqrt(hx * hx + hy * hy);
        let k = h < 0.28 ? 5 : h < 0.5 ? 4 : h < 0.7 ? 3 : h < 0.88 ? 2 : 1;
        if (best > 0.84) k = Math.min(k, 1);
        if (rx < 2.2) k = Math.min(5, k + 1);
        // char flecks crusting the rind
        if (k <= 2 && ((x * 5 + y * 3 + i) % 7 === 0)) { p.set(x, y, mul(C[0], 0.8)); mask[y * 32 + x] = 1; continue; }
        p.set(x, y, ramp6[k], 1); mask[y * 32 + x] = 1;
      }
    });
    const inC = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && mask[y * 32 + x];
    p.outline(inC, mul(C[0], 0.55));
    p.glow(A.c, 0.45, 1, (x, y) => inC(x, y) && p.em(x, y));
    p.glow(A.a, 0.3, 2, inC);
    // a couple of loose sparks
    for (const [x, y] of [[17, 4], [4, 17], [29, 13]]) p.set(fx(x), fy(y), A.d, 1);
  },

  well(p, R, A) {
    // a gravity well: stone collar around a two-armed spiral falling into a white-hot core
    const L = R.map(c => lerp(c, A.c, 0.15));
    rock(p, L, SEEDS.smooth, { seed: 111, grit: 0.04, crack: 0.7 });
    const cols = [mul(A.a, 0.5), A.a, A.b, A.c, A.d, A.w];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16, dy = y + 0.5 - 16, r = Math.hypot(dx, dy);
      if (r >= 13.5) continue;
      if (r >= 12.5) { p.set(x, y, (-dx - dy) > 0 ? L[0] : L[5]); continue; }
      const th = Math.atan2(dy, dx), arm = Math.cos(2 * th - r * 0.62);
      const heat = (1 - r / 12.5);
      let k = arm > 0.55 ? 2 + heat * 3.4 : arm > 0.05 ? 1 + heat * 2.4 : heat * 1.6;
      k = Math.max(0, Math.min(5, Math.floor(k)));
      p.set(x, y, k === 0 ? [8, 4, 18] : cols[k], k >= 2 ? 1 : 0);
    }
    p.blit(['.ww.', 'wwww', 'wwww', '.ww.'], { w: [255, 255, 255] }, 14, 14, 'w');
  },
};

// ---------------------------------------------------------------- Warden boss (64x96)
// Dark boss bases would flatten the carving, so lift the base until its mid tone has some value.
function liftBase(hex, minLum) { let c = hexToRgb(hex); const l = lum(c); if (l < minLum) c = mul(c, minLum / Math.max(0.03, l)).map((v, k) => v + [6, 3, 0][k]); return (clamp(c[0]) << 16) | (clamp(c[1]) << 8) | clamp(c[2]); }
const flipRows = rows => rows.map(r => [...r].reverse().join(''));
const EYE_L = ['aa..........', 'bbaaa.......', 'cddcbbaa....', 'bdwwwddcba..', 'abdwwwwdcbba', '.aabcddcbaa.', '....aaaa....'];

function warden(p, R, A) {
  const W = p.w, H = p.h, cx = W / 2;
  rock(p, R, SEEDS.warden, { seed: 901, grit: 0.05, squash: 1.3 });
  const ac = { a: A.a, b: A.b, c: A.c, d: A.d, w: A.w };
  // side pillars framing the face
  for (const x0 of [0, W - 5]) for (let y = 0; y < H; y++) for (let i = 0; i < 5; i++) p.set(x0 + i, y, i === 0 ? R[4] : i === 4 ? R[0] : y % 16 === 0 ? R[1] : i === 1 ? R[3] : R[2]);
  // crown: carved band with a glyph circlet across the forehead
  for (let y = 7; y <= 18; y++) for (let x = 5; x < W - 5; x++) p.set(x, y, y === 7 ? R[0] : y === 18 ? R[5] : y === 8 ? R[1] : mul(R[1], 0.8));
  [0, 1, 2, 3, 4, 5, 1].forEach((g, i) => p.blit(GLYPHS[g], { '#': A.c }, 8 + i * 7, 10, '#'));
  p.set(cx - 1, 4, A.c, 1); p.set(cx, 4, A.c, 1); p.set(cx - 1, 5, A.b, 1); p.set(cx, 5, A.b, 1);
  // heavy brow ridge with an angry V, lit along its top edge
  const browTop = x => 22 + Math.max(0, Math.round(7 - Math.abs(x + 0.5 - cx) * 0.9));
  for (let x = 5; x < W - 5; x++) { const t = browTop(x); for (let y = t; y < t + 9; y++) p.set(x, y, y === t ? R[5] : y <= t + 2 ? R[4] : y >= t + 7 ? R[1] : R[3]); p.set(x, t + 9, R[0]); p.set(x, t + 10, R[0]); }
  // deep sockets: dark hollow, lit lower inner rim, burning slanted eyes
  const sock = (ex, flip) => {
    for (let y = 30; y < 48; y++) for (let x = ex - 12; x <= ex + 12; x++) {
      const dx = (x + 0.5 - ex) / 11.5, dy = (y + 0.5 - 39) / 7.5, d = dx * dx + dy * dy; if (d > 1) continue;
      p.set(x, y, d > 0.72 ? (dy > 0.3 ? R[3] : R[1]) : R[0]);
    }
    p.blit(flip ? flipRows(EYE_L) : EYE_L, ac, ex - 6, 35, 'bcdw');
  };
  sock(16, false); sock(W - 16, true);
  p.glow(A.b, 0.5, 2, (x, y) => p.em(x, y) && y > 30 && y < 48);
  // cheekbone ridges
  for (let k = 0; k < 10; k++) { p.set(6 + k, 50 + (k >> 2), R[5]); p.set(6 + k, 51 + (k >> 2), R[1]); p.set(W - 7 - k, 50 + (k >> 2), R[4]); p.set(W - 7 - k, 51 + (k >> 2), R[0]); }
  // broad nose: trapezoid, lit left plane, shadowed right plane, nostrils
  for (let y = 33; y < 57; y++) { const hw = 3 + Math.floor((y - 33) / 5); for (let x = cx - hw; x < cx + hw; x++) p.set(x, y, x === cx - hw ? R[5] : x < cx - 1 ? R[4] : x < cx + 1 ? R[3] : x === cx + hw - 1 ? R[0] : R[1]); }
  for (let x = cx - 8; x < cx + 8; x++) { p.set(x, 57, R[0]); p.set(x, 58, R[1]); }
  p.rect(cx - 5, 55, 3, 2, R[0]); p.rect(cx + 2, 55, 3, 2, R[0]);
  // cheek glyphs
  p.blit(GLYPHS[2], { '#': A.b }, 8, 56, '#'); p.blit(GLYPHS[4], { '#': A.b }, W - 11, 56, '#');
  // mouth grate: thick frame, vertical bars with furnace glow behind
  const mx0 = 12, mx1 = W - 13, my0 = 64, my1 = 81;
  for (let y = my0 - 3; y <= my1 + 3; y++) for (let x = mx0 - 3; x <= mx1 + 3; x++) {
    const frame = y < my0 || y > my1 || x < mx0 || x > mx1;
    if (frame) p.set(x, y, (y === my0 - 3 || x === mx0 - 3) ? R[5] : (y === my1 + 3 || x === mx1 + 3) ? R[0] : (y < my0 || x < mx0) ? R[4] : R[1]);
    else {
      const bar = (x - mx0) % 5;
      if (bar < 2) p.set(x, y, bar === 0 ? R[4] : R[2]);
      else { const t = (y - my0) / (my1 - my0); p.set(x, y, t > 0.72 ? ac.d : t > 0.45 ? ac.c : t > 0.2 ? ac.b : ac.a, 1); }
    }
  }
  for (let x = mx0; x <= mx1; x++) { p.set(x, my0, R[0]); if ((x - mx0) % 5 < 2) { p.set(x, my0 + 8, R[1]); p.set(x, my0 + 9, R[4]); } }
  for (const [x, y] of [[mx0 - 2, my0 - 2], [mx1, my0 - 2], [mx0 - 2, my1], [mx1, my1], [cx - 1, my0 - 2], [cx - 1, my1]]) p.blit(['54', '41'], { 5: lift(A.c, 0.3), 4: R[4], 1: R[0] }, x, y);
  // jaw: carved chin plate with a row of studs
  for (let y = 87; y < 93; y++) for (let x = 14; x < W - 14; x++) p.set(x, y, y === 87 ? R[0] : y === 88 ? R[1] : y === 92 ? R[5] : R[2]);
  for (let x = 17; x < W - 16; x += 6) p.blit(['43', '31'], { 4: R[5], 3: R[3], 1: R[0] }, x, 89);
  // battle damage: deep cracks, one leaking light
  p.poly([[44, 0], [41, 4], [43, 7]], R[0]); p.poly([[8, 60], [11, 64], [9, 68]], R[0]);
  p.poly([[57, 60], [54, 66], [56, 71]], R[0]); p.poly([[58, 60], [55, 66], [57, 71]], R[4]);
  p.bevel(1.2);
}

// ---------------------------------------------------------------- public API
const TYPES = Object.keys(FACES);
function build(type, base, accent, variant = 0) {
  const p = new Pix(32, 32); p.variant = variant & 7;
  const f = FACES[type] || FACES.stone;
  f(p, ramp(base), aramp(accent));
  p.bevel();
  return p;
}
function scaleInto(g, p, w, h, emissive) {
  if (w === p.w && h === p.h) { emissive ? p.flushEmissive(g) : p.flush(g); return; }
  const c = document.createElement('canvas'); c.width = p.w; c.height = p.h; const cg = c.getContext('2d');
  emissive ? p.flushEmissive(cg) : p.flush(cg);
  g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, w, h);
}

export const BLOCK_ART_TYPES = TYPES;

// `variant` (0-7, optional) re-lays the rock facets (mirror / shift / tone swap) so walls of the same
// type don't tile visibly. The emblem stays put.
export function drawBlockFace(g, type, base, accent, size = 32, variant = 0) { scaleInto(g, build(type, base, accent, variant), size, size, false); }

export function drawWardenFace(g, base, accent, w = 64, h = 96) {
  const p = new Pix(64, 96); warden(p, ramp(liftBase(base, 0.16)), aramp(accent)); scaleInto(g, p, w, h, false);
}

const cache = new Map();
function canvas(key, w, h, draw) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); cache.set(key, c); return c;
}
export function blockFaceCanvas(type, base, accent, size = 32, variant = 0) {
  return canvas(`b|${type}|${base}|${accent}|${size}|${variant & 7}`, size, size, g => drawBlockFace(g, type, base, accent, size, variant));
}
export function wardenCanvas(base, accent, w = 64, h = 96) {
  return canvas(`w|${base}|${accent}|${w}|${h}`, w, h, g => drawWardenFace(g, base, accent, w, h));
}
// Emissive maps: black everywhere except the glowing pixels (eyes, cracks, capsules, inlays...).
// Use as MeshLambertMaterial.emissiveMap with emissive 0xffffff and emissiveIntensity ~0.6-1.
export function blockEmissiveCanvas(type, base, accent, size = 32, variant = 0) {
  return canvas(`be|${type}|${base}|${accent}|${size}|${variant & 7}`, size, size, g => scaleInto(g, build(type, base, accent, variant), size, size, true));
}
export function wardenEmissiveCanvas(base, accent, w = 64, h = 96) {
  return canvas(`we|${base}|${accent}|${w}|${h}`, w, h, g => { const p = new Pix(64, 96); warden(p, ramp(liftBase(base, 0.16)), aramp(accent)); scaleInto(g, p, w, h, true); });
}
