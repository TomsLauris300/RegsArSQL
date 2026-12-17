// Hand-tuned pixel-art world textures, a 5x7 pixel font, sign boards and the title logo.
// Everything is drawn into small canvases at 1 px per texel (show with NearestFilter /
// image-rendering: pixelated). Tiles marked "tileable" wrap seamlessly on both axes.
// Shading uses hue-shifted ramps: darker steps drift cool and more saturated, lighter steps
// drift warm, like hand-picked 90s texture palettes.
import { hexToRgb, rng } from './px.js';

const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

// ---------------------------------------------------------------- colour
const toRgb = (h) => (Array.isArray(h) ? h : hexToRgb(h));
const css = ([r, g, b]) => `rgb(${r | 0},${g | 0},${b | 0})`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function mixRgb(a, b, t) { a = toRgb(a); b = toRgb(b); return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
function rgb2hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  if (!s) return [l * 255, l * 255, l * 255].map(Math.round);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}
function towards(h, target, amt) { const d = ((target - h + 540) % 360) - 180; return h + Math.sign(d) * Math.min(Math.abs(d), amt); }
// n colours, index `base` is the given colour; lower = darker/cooler, higher = lighter/warmer.
export function hueRamp(hex, n = 7, base = 3, opt = {}) {
  const [h, s, l] = rgb2hsl(toRgb(hex));
  const up = opt.up ?? 0.085, warm = opt.warm ?? 7, cool = opt.cool ?? 9;
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = i - base;
    if (d === 0) { out.push(toRgb(hex).slice()); continue; }
    if (d < 0) out.push(hsl2rgb(towards(h, 250, cool * -d), s + 0.05 * -d * (s > 0.02 ? 1 : 0.4), l * Math.pow(0.72, -d)));
    else out.push(hsl2rgb(towards(h, 48, warm * d), s * (1 - 0.06 * d) + (s < 0.05 ? 0.04 * d : 0), l + d * Math.max(up, (1 - l) * 0.15)));
  }
  return out;
}

// ---------------------------------------------------------------- pixel buffer
// Indexed buffer with wrap-around addressing so tile features cross edges seamlessly.
class Buf {
  constructor(w, h, pal = [], wrap = true) { this.w = w; this.h = h; this.pal = pal; this.wrap = wrap; this.a = new Int16Array(w * h).fill(-1); }
  idx(x, y) {
    x = Math.round(x); y = Math.round(y);
    if (this.wrap) { x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h; } else if (x < 0 || y < 0 || x >= this.w || y >= this.h) return -1;
    return y * this.w + x;
  }
  get(x, y) { const i = this.idx(x, y); return i < 0 ? -1 : this.a[i]; }
  set(x, y, v) { const i = this.idx(x, y); if (i >= 0) this.a[i] = v; }
  rect(x, y, w, h, v) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, v); }
  color(c) { this.pal.push(toRgb(c)); return this.pal.length - 1; }
  ramp(cs) { const o = this.pal.length; for (const c of cs) this.pal.push(c); return o; }
  canvas() {
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    const g = c.getContext('2d'), im = g.createImageData(this.w, this.h);
    for (let i = 0; i < this.a.length; i++) {
      const v = this.a[i]; if (v < 0) continue; const p = this.pal[v];
      im.data[i * 4] = p[0]; im.data[i * 4 + 1] = p[1]; im.data[i * 4 + 2] = p[2]; im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0); return c;
  }
}

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const seedOf = (hex, seed) => ((typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex) % 100003) * 31 + seed * 7919;

// Tileable value noise: lattice of `cells` per side, smooth-interpolated.
function vnoise(size, cells, R) {
  const L = Array.from({ length: cells * cells }, R), at = (i, j) => L[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)];
  const sm = (t) => t * t * (3 - 2 * t), step = size / cells;
  return (x, y) => {
    const fx = x / step, fy = y / step, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
    return a + (b - a) * ty;
  };
}
const wd = (a, b, n) => { let d = a - b; d -= Math.round(d / n) * n; return d; };

// A pebble: lit top-left, dark rim bottom-right, contact shadow under it.
function pebble(b, x, y, w, h, pr, shadowIdx) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (w >= 3 && h >= 3 && (i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue;
    const top = j === 0 || (j === 1 && h >= 3 && (i === 0 || i === w - 1));
    b.set(x + i, y + j, pr + (top && i < w - 1 ? 3 : j === h - 1 ? 1 : 2));
  }
  b.set(x, y, pr + (w * h > 2 ? 4 : 3));
  for (let i = 1; i <= w - (w >= 3 && h >= 3 ? 1 : 0); i++) b.set(x + i, y + h, shadowIdx);
  b.set(x + w, y + h - 1, shadowIdx);
}

// ---------------------------------------------------------------- rock
// Tileable tunnel rock: flattened Voronoi slabs laid in strata bands, bevel-lit from the
// upper left, broken mortar seams, a sediment vein, pebbles and hairline cracks.
export function rockTile(hex, seed = 1, size = 32) {
  return memo(`rock|${hex}|${seed}|${size}`, () => {
    const R = rng(seedOf(hex, seed)), S = size;
    const b = new Buf(S, S, hueRamp(hex, 7, 3));
    const N = vnoise(S, 4, R), N2 = vnoise(S, 8, R);
    const bands = 4, bh = S / bands, ph = R() * 6.283, amp = S / 18;
    const bandVal = [3, 2, 3, 4].map((v, i) => (R() < 0.25 ? v + (v > 2 ? -1 : 1) : v));
    const bandAt = (x, y) => { const yy = y + amp * Math.sin((x / S) * 6.283 + ph); return ((Math.floor(yy / bh) % bands) + bands) % bands; };
    const pts = [], cols = Math.max(2, Math.round(S / 12)), rows = Math.max(3, Math.round(S / 7));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (R() < 0.12) continue;
      const x = ((c + R() + (r % 2) * 0.5) * S) / cols, y = ((r + 0.15 + R() * 0.7) * S) / rows;
      pts.push({ x, y, v: bandVal[bandAt(x, y)] + (R() < 0.2 ? -1 : 0) });
    }
    const sy = 1.9;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let d1 = 1e9, d2 = 1e9, p = null, dx1 = 0, dy1 = 0;
      for (const q of pts) {
        const dx = wd(x, q.x, S), dy = wd(y, q.y, S) * sy, d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; p = q; dx1 = dx; dy1 = dy; } else if (d < d2) d2 = d;
      }
      const gap = d2 - d1, lit = (-dx1 * 0.55 - dy1 * 0.85) / Math.max(1, d1), n = N(x, y), n2 = N2(x, y);
      let v = p.v;
      if (gap < 1.0) v = n > 0.42 ? 0 : p.v - 1;
      else if (gap < 2.3) v += lit > 0 ? 1 : -1;
      else {
        if (lit > 0.55 && d1 > 2.5) v += 1;
        if (n2 > 0.74) v += 1; else if (n2 < 0.2) v -= 1;
      }
      b.set(x, y, clamp(v, 0, 6));
    }
    // sediment vein: a warm lighter streak with a shadow line under it
    const vein = b.ramp(hueRamp(mixRgb(hex, [200, 160, 100], 0.28), 5, 2));
    const vy = R() * S, vph = R() * 6.283, vth = 1;
    for (let x = 0; x < S; x++) {
      const y = Math.round(vy + (S / 12) * Math.sin((x / S) * 6.283 + vph));
      if (N(x, y + 7) < 0.36) continue;
      for (let t = 0; t < vth; t++) if (b.get(x, y + t) > 0) b.set(x, y + t, vein + (t === 0 ? 3 : 2));
      if (b.get(x, y + vth) > 0) b.set(x, y + vth, 1);
    }
    // embedded pebbles
    const pr = b.ramp(hueRamp(mixRgb(hex, [138, 132, 120], 0.45), 6, 2));
    for (let i = 0; i < Math.round(S / 12); i++) pebble(b, Math.floor(R() * S), Math.floor(R() * S), 2 + Math.floor(R() * 2), 2, pr, 0);
    // hairline cracks: dark line with a lit lip on the right
    for (let i = 0; i < Math.round(S / 14); i++) {
      let x = Math.floor(R() * S), y = Math.floor(R() * S); const len = 4 + Math.floor(R() * 5), dir = R() < 0.5 ? -1 : 1;
      for (let k = 0; k < len; k++) {
        b.set(x, y, 0); if (b.get(x + 1, y) > 1) b.set(x + 1, y, Math.min(6, b.get(x + 1, y) + 1));
        y += 1; if (R() < 0.55) x += dir; if (R() < 0.15) x -= dir;
      }
    }
    // a few glints
    for (let i = 0; i < 3; i++) { const x = Math.floor(R() * S), y = Math.floor(R() * S); if (b.get(x, y) >= 3 && b.get(x, y) <= 6) b.set(x, y, 6); }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- floor
// Tileable packed dirt with gravel, clods and boot-scuffed patches.
export function floorTile(hex, seed = 1, size = 32) {
  return memo(`floor|${hex}|${seed}|${size}`, () => {
    const R = rng(seedOf(hex, seed) + 17), S = size;
    const b = new Buf(S, S, hueRamp(hex, 6, 3, { up: 0.06 }));
    const N = vnoise(S, 4, R), N2 = vnoise(S, 8, R);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = N(x, y), m = N2(x, y);
      b.set(x, y, n < 0.33 ? 2 : m > 0.8 ? 4 : 3);
    }
    // compacted wheel/boot ruts: faint darker horizontal dashes
    for (let i = 0; i < 6; i++) { const x = Math.floor(R() * S), y = Math.floor(R() * S), l = 3 + Math.floor(R() * 5); for (let k = 0; k < l; k++) b.set(x + k, y, 2); for (let k = 1; k < l - 1; k++) b.set(x + k, y + 1, 4); }
    const gr = b.ramp(hueRamp(mixRgb(hex, [150, 144, 132], 0.5), 6, 2, { up: 0.1 }));
    const cl = b.ramp(hueRamp(mixRgb(hex, [70, 50, 34], 0.25), 6, 2));
    const n = Math.round((S * S) / 48);
    for (let i = 0; i < n; i++) {
      const x = Math.floor(R() * S), y = Math.floor(R() * S), r = R();
      if (r < 0.25) { b.set(x, y, gr + 3); b.set(x, y + 1, 1); }
      else if (r < 0.65) pebble(b, x, y, 2 + Math.floor(R() * 2), 2, gr, 1);
      else if (r < 0.8) pebble(b, x, y, 3 + Math.floor(R() * 2), 3, gr, 0);
      else if (r < 0.92) pebble(b, x, y, 2 + Math.floor(R() * 2), 2, cl, 0);
      else { b.set(x, y, 1); b.set(x + 1, y, 1); }
    }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- planks
// Tileable horizontal boards: grain lines, knots, staggered butt joints with nails.
export function plankTile(hex = 0x6a5038, size = 32) {
  return memo(`plank|${hex}|${size}`, () => {
    const R = rng(seedOf(hex, 3)), S = size, bh = Math.max(4, Math.round(S / 4));
    const b = new Buf(S, S, hueRamp(hex, 7, 3));
    const nail = b.ramp([[52, 46, 42], [120, 116, 108], [196, 190, 176]]);
    const nb = Math.round(S / bh);
    for (let k = 0; k < nb; k++) {
      const y0 = k * bh, base = [3, 2, 3, 4][k % 4] - (R() < 0.2 ? 1 : 0);
      for (let y = 0; y < bh; y++) for (let x = 0; x < S; x++) b.set(x, y0 + y, base);
      // grain: wavy lines, periodic in S so the tile wraps
      const lines = Math.max(1, Math.floor((bh - 3) / 2));
      for (let l = 0; l < lines; l++) {
        const ph = R() * 6.283, f = 1 + Math.floor(R() * 2);
        for (let x = 0; x < S; x++) {
          const y = y0 + 2 + l * 2 + Math.round(0.6 * Math.sin((x / S) * 6.283 * f + ph));
          if (y >= y0 + bh - 2) continue;
          if (((x * 7 + l * 13 + k * 5) % 11) < 7) b.set(x, y, base - 1);
        }
      }
      // knot
      if (R() < 0.7) {
        const kx = Math.floor(R() * S), ky = y0 + Math.floor(bh / 2) - 1;
        b.set(kx - 1, ky, base - 1); b.set(kx + 2, ky, base - 1); b.set(kx, ky, base - 2); b.set(kx + 1, ky, base - 2); b.set(kx, ky + 1, base - 1); b.set(kx + 1, ky + 1, base - 1); b.set(kx, ky - 1, base + 1);
      }
      // bevel: lit top edge, dark gap at the bottom
      for (let x = 0; x < S; x++) { b.set(x, y0, base + 1); b.set(x, y0 + bh - 2, base - 1); b.set(x, y0 + bh - 1, 0); }
      // butt joint + nails
      const jx = (k * 13 + 5 + Math.floor(R() * 4)) % S;
      for (let y = 0; y < bh - 1; y++) { b.set(jx, y0 + y, 0); b.set(jx + 1, y0 + y, base + 1); b.set(jx - 1, y0 + y, base - 1); }
      for (const nx of [jx - 3, jx + 3]) {
        for (const ny of [y0 + 1, y0 + bh - 3]) { if (bh < 6 && ny !== y0 + 1) continue; b.set(nx, ny, nail + 2); b.set(nx + 1, ny + 1, nail); }
      }
    }
    // end fade wear: a few lighter scuffs
    for (let i = 0; i < 4; i++) { const x = Math.floor(R() * S), y = Math.floor(R() * S); const v = b.get(x, y); if (v > 1 && v < 6) b.set(x, y, v + 1); }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- metal
// Tileable riveted steel plates: bevelled seams, rivets, scratches, rust bleeding from rivets.
export function metalTile(hex = 0x6a6a62, size = 32) {
  return memo(`metal|${hex}|${size}`, () => {
    const R = rng(seedOf(hex, 5)), S = size, P = S / 2;
    const b = new Buf(S, S, hueRamp(hex, 7, 3, { up: 0.09 }));
    const rust = b.ramp(hueRamp([138, 72, 34], 5, 2));
    const N = vnoise(S, 4, R);
    for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
      const ox = px * P + (py ? P / 2 : 0), oy = py * P, base = (px + py) % 2 ? 3 : 2 + (R() < 0.5 ? 1 : 0);
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
        let v = base;
        const n = N(ox + x, oy + y);
        if (n > 0.78) v = base + 1; else if (n < 0.16) v = base - 1;
        if (x === 0 || y === 0) v = 0;
        else if (y === 1 || x === 1) v = base + 2;
        else if (y === P - 1 || x === P - 1) v = 1;
        b.set(ox + x, oy + y, v);
      }
      // brushed streaks
      for (let i = 0; i < 3; i++) { const sx = 3 + Math.floor(R() * (P - 9)), sy = 3 + Math.floor(R() * (P - 6)), l = 3 + Math.floor(R() * 4); for (let k = 0; k < l; k++) b.set(ox + sx + k, oy + sy, base + 1); }
      // scratch
      if (R() < 0.8) { const sx = 3 + Math.floor(R() * (P - 8)), sy = 3 + Math.floor(R() * (P - 8)); for (let k = 0; k < 4; k++) { b.set(ox + sx + k, oy + sy + k, 5); b.set(ox + sx + k, oy + sy + k + 1, base - 1); } }
      // rivets at the corners + rust streaks
      for (const [rx, ry] of [[3, 3], [P - 4, 3], [3, P - 4], [P - 4, P - 4]]) {
        const X = ox + rx, Y = oy + ry;
        b.set(X, Y, 6); b.set(X + 1, Y, 4); b.set(X, Y + 1, 4); b.set(X + 1, Y + 1, 1); b.set(X + 2, Y + 1, 0); b.set(X + 1, Y + 2, 0);
        if (R() < 0.45) { const l = 2 + Math.floor(R() * 4); for (let k = 0; k < l; k++) b.set(X + (k > 2 ? 1 : 0), Y + 3 + k, rust + (k < 2 ? 2 : 1)); }
      }
      // rust bloom on a lower edge
      if (R() < 0.6) { const rx = 4 + Math.floor(R() * (P - 9)); for (let k = 0; k < 5; k++) for (let j = 0; j < 2 - (k === 0 || k === 4 ? 1 : 0); j++) b.set(ox + rx + k, oy + P - 3 - j, rust + (j ? 3 : 2) - ((k + j) % 2)); }
    }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- corrugated roof
// Tileable corrugated tin: 4 px ribs, overlapped sheet seam with nails, rust drips.
export function roofTile(hex = 0x3a2f26, size = 32) {
  return memo(`roof|${hex}|${size}`, () => {
    const R = rng(seedOf(hex, 7)), S = size;
    const b = new Buf(S, S, hueRamp(hex, 7, 3, { up: 0.1 }));
    const rust = b.ramp(hueRamp([150, 78, 36], 5, 2));
    const rib = [3, 4, 2, 1];
    const sheetW = S / 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const sheet = Math.floor(x / sheetW), tint = sheet ? 0 : -1;
      b.set(x, y, clamp(rib[x % 4] + tint + (y > S - 5 && rib[x % 4] > 2 ? -1 : 0), 0, 6));
    }
    // horizontal overlap: shadow under the upper sheet's lip
    for (let x = 0; x < S; x++) { b.set(x, 0, 0); b.set(x, 1, clamp(rib[x % 4] + 2, 0, 6)); b.set(x, S - 1, 1); }
    // vertical overlap at the sheet split
    for (let y = 0; y < S; y++) b.set(sheetW - 1, y, 0);
    // nails on rib crowns along the seam, each bleeding rust down the rib
    for (let x = 1; x < S; x += 8) {
      b.set(x, 3, 6); b.set(x + 1, 3, 4); b.set(x, 4, 0);
      const l = 3 + Math.floor(R() * (S / 3));
      for (let k = 0; k < l; k++) if (R() < 0.85) b.set(x + (k > l / 2 && R() < 0.3 ? 1 : 0), 5 + k, rust + (k < l / 3 ? 3 : k < (2 * l) / 3 ? 2 : 1));
    }
    // rust patches near the lower overlap and pitting
    for (let i = 0; i < 3; i++) {
      const rx = Math.floor(R() * S), ry = S - 6 + Math.floor(R() * 3), w = 3 + Math.floor(R() * 4);
      for (let k = 0; k < w; k++) for (let j = 0; j < 3; j++) if ((k + j * 3 + i) % 4 !== 0 && !(j === 0 && (k === 0 || k === w - 1))) b.set(rx + k, ry + j, rust + 1 + ((k + j) % 2) + (rib[(rx + k) % 4] >= 3 ? 1 : 0));
    }
    for (let i = 0; i < 6; i++) { const x = Math.floor(R() * S), y = 6 + Math.floor(R() * (S - 12)); b.set(x, y, rust + 1); }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- crate
// A single crate face: heavy frame with corner plates, diagonal brace, boards and a stencil.
export function crateTile(hex = 0x6a5038, size = 32) {
  return memo(`crate|${hex}|${size}`, () => {
    const S = size, F = Math.max(3, Math.round(S / 8)), R = rng(seedOf(hex, 11));
    const b = new Buf(S, S, hueRamp(hex, 7, 3), false);
    const iron = b.ramp(hueRamp([86, 84, 80], 5, 2, { up: 0.13 }));
    const paint = b.ramp([[34, 22, 16], [52, 34, 24], [70, 48, 32]]);
    // inner boards (vertical)
    const bw = Math.max(4, Math.round((S - 2 * F) / 4));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const bx = (x - F) % bw, bi = Math.floor((x - F) / bw);
      let v = 2 + (bi % 2);
      if (bx === 0) v = 0; else if (bx === 1) v += 1; else if (bx === bw - 1) v -= 1;
      if (bx > 1 && bx < bw - 1 && ((y * 3 + bi * 7 + Math.floor(x / 2)) % 9 === 0)) v -= 1;
      b.set(x, y, v);
    }
    // frame boards: dark outline, lit outer bevel on top/left, inner shadow rim
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const e = Math.min(x, y, S - 1 - x, S - 1 - y);
      if (e >= F) continue;
      const lit = (x === e && x < S / 2) || (y === e && y < S / 2);
      let v = e === 0 ? 0 : e === F - 1 ? 1 : e === 1 ? (lit ? 5 : 3) : 4;
      if (e > 1 && e < F - 1 && ((x + y * 5) % 11 === 0)) v = 3;
      b.set(x, y, v);
    }
    // diagonal brace (bottom-left to top-right)
    for (let i = F - 1; i < S - F + 1; i++) {
      const x = i, y = S - 1 - i;
      for (let t = -2; t <= 2; t++) {
        const yy = y + t; if (yy < F || yy > S - F - 1 || x < F || x > S - F - 1) continue;
        b.set(x, yy, t === -2 ? 5 : t === 2 ? 1 : t === 1 ? 3 : 4);
      }
      if (y + 3 <= S - F - 1 && x >= F && x <= S - F - 1) b.set(x, y + 3, 0);
    }
    // horizontal mid batten over the brace, carrying the stencil
    { const y0 = Math.round(S / 2) - 6, y1 = Math.round(S / 2) + 4;
      for (let y = y0; y <= y1; y++) for (let x = F; x < S - F; x++) b.set(x, y, y === y0 ? 0 : y === y0 + 1 ? 5 : y === y1 ? 0 : y === y1 - 1 ? 1 : ((x * 5 + y * 3) % 17 === 0 ? 3 : 4));
      for (const x of [F + 1, S - F - 3]) for (const y of [y0 + 2, y1 - 3]) { b.set(x, y, iron + 4); b.set(x + 1, y + 1, iron); } }
    // sprayed stencil over everything, with paint dropout
    const word = 'ORE', sw = textWidth(word), sx = Math.round((S - sw) / 2), sy = Math.round(S / 2) - 4;
    let cx = sx;
    for (const ch of word) {
      const gl = FONT[ch];
      for (let y = 0; y < 7; y++) for (let x = 0; x < gl[y].length; x++) if (gl[y][x] === '#' && R() > 0.03) b.set(cx + x, sy + y, paint + (y < 2 ? 2 : y > 4 ? 0 : 1));
      cx += gl[0].length + 1;
    }
    // corner plates + nails
    for (const [cx2, cy] of [[0, 0], [S - F - 1, 0], [0, S - F - 1], [S - F - 1, S - F - 1]]) {
      for (let y = 0; y <= F; y++) for (let x = 0; x <= F; x++) b.set(cx2 + x, cy + y, x === 0 || y === 0 ? iron + 3 : x === F || y === F ? iron : iron + 2);
      b.set(cx2 + Math.floor(F / 2), cy + Math.floor(F / 2), iron + 4); b.set(cx2 + Math.floor(F / 2) + 1, cy + Math.floor(F / 2) + 1, iron);
    }
    for (const t of [0.33, 0.66]) for (const [x, y] of [[Math.round(S * t), Math.floor(F / 2)], [Math.round(S * t), S - 1 - Math.ceil(F / 2)], [Math.floor(F / 2), Math.round(S * t)], [S - 1 - Math.ceil(F / 2), Math.round(S * t)]]) { b.set(x, y, iron + 4); b.set(x + 1, y + 1, iron); }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- hazard stripes
// Tileable diagonal stripes with bevelled stripe edges, chipped paint and scuffs.
export function hazardTile(a = '#d9a21e', bc = '#1a1612', size = 16) {
  return memo(`haz|${a}|${bc}|${size}`, () => {
    const S = size, R = rng(seedOf(a, 13)), P = S >= 16 ? 8 : 4, H = P / 2;
    const b = new Buf(S, S, []);
    const ya = b.ramp(hueRamp(a, 5, 2, { up: 0.12 })), kb = b.ramp(hueRamp(bc, 4, 1, { up: 0.06 }));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = (((x + y) % P) + P) % P;
      let v;
      if (d < H) v = ya + (d === 0 ? 3 : d === H - 1 ? 1 : 2);
      else v = kb + (d === H ? 0 : 1);
      b.set(x, y, v);
    }
    // chips: paint knocked off the yellow, revealing dark metal (and the reverse)
    for (let i = 0; i < Math.round(S / 3); i++) {
      const x = Math.floor(R() * S), y = Math.floor(R() * S), d = (((x + y) % P) + P) % P;
      if (d < H) { b.set(x, y, kb + 2); if (R() < 0.6) b.set(x + 1, y, kb + 1); b.set(x, y + 1, ya + 3); }
      else if (R() < 0.4) b.set(x, y, ya + 1);
    }
    // grime at the bottom rows
    for (let x = 0; x < S; x++) if ((x * 5) % 7 < 3) { const v = b.get(x, S - 1); b.set(x, S - 1, v >= kb ? kb : ya + 1); }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- support rib
// Tileable (vertically repeating) timber post: bevelled edges, grain, an iron strap with bolts.
export function ribTile(hex, size = 32) {
  return memo(`rib|${hex}|${size}`, () => {
    const S = size, R = rng(seedOf(hex, 17));
    const b = new Buf(S, S, hueRamp(hex, 7, 3));
    const iron = b.ramp(hueRamp([70, 68, 68], 6, 2, { up: 0.14 }));
    const rust = b.ramp(hueRamp([140, 72, 34], 4, 1));
    const edge = Math.max(2, Math.round(S / 12));
    const lines = [];
    for (let i = 0; i < Math.round(S / 5); i++) lines.push({ x: edge + 1 + R() * (S - 2 * edge - 3), ph: R() * 6.283, f: 1 + Math.floor(R() * 2) });
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = 3;
      for (const l of lines) if (Math.round(l.x + 0.8 * Math.sin((y / S) * 6.283 * l.f + l.ph)) === x && (y * 5 + x * 3) % 13 < 11) v = 2;
      if (x === 0 || x === S - 1) v = 0; else if (x < edge) v = 5; else if (x === edge) v = 4; else if (x >= S - edge) v = 1; else if (x === S - edge - 1) v = 2;
      b.set(x, y, v);
    }
    // knot
    const kx = Math.floor(S / 2 + (R() - 0.5) * S * 0.3), ky = Math.floor(S * 0.78);
    for (const [dx, dy, v] of [[0, 0, 1], [1, 0, 1], [0, 1, 0], [1, 1, 1], [-1, 0, 2], [2, 1, 2], [0, -1, 2], [1, 2, 2]]) b.set(kx + dx, ky + dy, v);
    // iron strap
    const y0 = Math.round(S * 0.3), sh = Math.max(5, Math.round(S / 5));
    for (let y = 0; y < sh; y++) for (let x = 0; x < S; x++) {
      let v = y === 0 ? iron : y === 1 ? iron + 4 : y === sh - 1 ? iron : y === sh - 2 ? iron + 1 : iron + 2 - ((x * 3 + y) % 7 === 0 ? 1 : 0);
      if (x === 0 || x === S - 1) v = iron;
      b.set(x, y0 + y, v);
    }
    for (let x = 1; x < S - 1; x++) b.set(x, y0 + sh, 0);
    for (const bx of [Math.round(S * 0.22), Math.round(S * 0.72)]) {
      const by = y0 + Math.floor(sh / 2) - 1;
      for (const [dx, dy, v] of [[0, -1, 4], [1, -1, 3], [-1, 0, 4], [0, 0, 5], [1, 0, 3], [2, 0, 1], [-1, 1, 3], [0, 1, 3], [1, 1, 2], [2, 1, 0], [0, 2, 1], [1, 2, 0]]) b.set(bx + dx, by + dy, iron + v);
      const l = 2 + Math.floor(R() * 4);
      for (let k = 0; k < l; k++) b.set(bx + 1, y0 + sh + 1 + k, rust + (k < 2 ? 2 : 1));
    }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- pixel font (5x7, variable width)
const G = (s) => s.trim().split(/\s+/);
export const FONT = {
  A: G('.###. #...# #...# ##### #...# #...# #...#'),
  B: G('####. #...# #...# ####. #...# #...# ####.'),
  C: G('.###. #...# #.... #.... #.... #...# .###.'),
  D: G('####. #...# #...# #...# #...# #...# ####.'),
  E: G('##### #.... #.... ####. #.... #.... #####'),
  F: G('##### #.... #.... ####. #.... #.... #....'),
  G: G('.###. #...# #.... #.### #...# #...# .####'),
  H: G('#...# #...# #...# ##### #...# #...# #...#'),
  I: G('### .#. .#. .#. .#. .#. ###'),
  J: G('..### ...#. ...#. ...#. #..#. #..#. .##..'),
  K: G('#...# #..#. #.#.. ##... #.#.. #..#. #...#'),
  L: G('#.... #.... #.... #.... #.... #.... #####'),
  M: G('#...# ##.## #.#.# #.#.# #...# #...# #...#'),
  N: G('#...# ##..# ##..# #.#.# #..## #..## #...#'),
  O: G('.###. #...# #...# #...# #...# #...# .###.'),
  P: G('####. #...# #...# ####. #.... #.... #....'),
  Q: G('.###. #...# #...# #...# #.#.# #..#. .##.#'),
  R: G('####. #...# #...# ####. #.#.. #..#. #...#'),
  S: G('.#### #.... #.... .###. ....# ....# ####.'),
  T: G('##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..'),
  U: G('#...# #...# #...# #...# #...# #...# .###.'),
  V: G('#...# #...# #...# #...# #...# .#.#. ..#..'),
  W: G('#...# #...# #...# #.#.# #.#.# ##.## #...#'),
  X: G('#...# #...# .#.#. ..#.. .#.#. #...# #...#'),
  Y: G('#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..'),
  Z: G('##### ....# ...#. ..#.. .#... #.... #####'),
  0: G('.###. #...# #..## #.#.# ##..# #...# .###.'),
  1: G('.#. ##. .#. .#. .#. .#. ###'),
  2: G('.###. #...# ....# ...#. ..#.. .#... #####'),
  3: G('####. ....# ....# .###. ....# ....# ####.'),
  4: G('...#. ..##. .#.#. #..#. ##### ...#. ...#.'),
  5: G('##### #.... ####. ....# ....# #...# .###.'),
  6: G('.###. #.... #.... ####. #...# #...# .###.'),
  7: G('##### ....# ...#. ..#.. .#... .#... .#...'),
  8: G('.###. #...# #...# .###. #...# #...# .###.'),
  9: G('.###. #...# #...# .#### ....# ....# .###.'),
  ' ': G('... ... ... ... ... ... ...'),
  '.': G('. . . . . . #'),
  ',': G('.. .. .. .. .. .# #.'),
  ':': G('. . # . . # .'),
  ';': G('.. .. .# .. .. .# #.'),
  '!': G('# # # # # . #'),
  '?': G('.###. #...# ....# ...#. ..#.. ..... ..#..'),
  '-': G('... ... ... ### ... ... ...'),
  '+': G('..... ..#.. ..#.. ##### ..#.. ..#.. .....'),
  '=': G('.... .... #### .... #### .... ....'),
  '/': G('....# ...#. ...#. ..#.. .#... .#... #....'),
  "'": G('# # . . . . .'),
  '"': G('#.# #.# ... ... ... ... ...'),
  '(': G('.# #. #. #. #. #. .#'),
  ')': G('#. .# .# .# .# .# #.'),
  '%': G('##..# ##..# ...#. ..#.. .#... #..## #..##'),
  '#': G('.#.#. ##### .#.#. .#.#. .#.#. ##### .#.#.'),
  '$': G('..#.. .#### #.#.. .###. ..#.# ####. ..#..'),
  '*': G('..... #.#.# .###. ##### .###. #.#.# .....'),
  '<': G('...# ..#. .#.. #... .#.. ..#. ...#'),
  '>': G('#... .#.. ..#. ...# ..#. .#.. #...'),
  '_': G('..... ..... ..... ..... ..... ..... #####'),
  '&': G('.##.. #..#. #.#.. .#... #.#.# #..#. .##.#'),
};
const glyph = (ch) => FONT[ch] || FONT[String(ch).toUpperCase()] || FONT['?'];
export const FONT_H = 7;
export function textWidth(text, scale = 1) {
  let w = 0; const s = String(text);
  for (let i = 0; i < s.length; i++) w += glyph(s[i])[0].length + (i < s.length - 1 ? 1 : 0);
  return w * scale;
}
// Draw text with its top-left at (x, y). `shadow` = a colour (or true for black) drawn 1 cell down-right.
export function drawText(g, text, x, y, color, scale = 1, shadow) {
  const s = String(text);
  const pass = (ox, oy, col) => {
    g.fillStyle = col; let cx = x + ox;
    for (const ch of s) {
      const gl = glyph(ch);
      for (let r = 0; r < gl.length; r++) for (let c = 0; c < gl[r].length; c++) if (gl[r][c] === '#') g.fillRect(cx + c * scale, y + oy + r * scale, scale, scale);
      cx += (gl[0].length + 1) * scale;
    }
  };
  if (shadow) pass(scale, scale, shadow === true ? '#000' : shadow);
  pass(0, 0, color);
  return textWidth(s, scale);
}
// Text as a boolean mask (rows of 0/1), used for shaded/painted text.
function textMask(text, scale) {
  const w = textWidth(text, scale), h = 7 * scale, m = new Uint8Array(w * h); let cx = 0;
  for (const ch of String(text)) {
    const gl = glyph(ch);
    for (let r = 0; r < 7; r++) for (let c = 0; c < gl[r].length; c++) if (gl[r][c] === '#') for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) m[(r * scale + j) * w + cx + c * scale + i] = 1;
    cx += (gl[0].length + 1) * scale;
  }
  return { w, h, m };
}

// ---------------------------------------------------------------- signs
// A painted sign: dark planks in the bg hue inside a riveted iron frame, text in fg with a
// lit top, darker base row, a drop shadow and a few paint chips. Text is centred at the
// largest integer scale that fits.
export function signCanvas(text, w, h, bg = '#1a140e', fg = '#ffb347') {
  return memo(`sign|${text}|${w}|${h}|${bg}|${fg}`, () => {
    const b = new Buf(w, h, [], false), R = rng(seedOf(fg, String(text).length * 31 + w));
    const wood = b.ramp(hueRamp(mixRgb(bg, [74, 46, 26], 0.35), 6, 1, { up: 0.06, warm: 3 }));
    const iron = b.ramp(hueRamp([70, 66, 62], 5, 2, { up: 0.13 }));
    const ink = b.ramp(hueRamp(fg, 5, 2, { up: 0.12, warm: 4 }));
    const fr = h >= 20 ? 2 : 1;
    // planks
    const ph = Math.max(4, Math.round((h - 2 * fr) / Math.max(1, Math.round((h - 2 * fr) / 7))));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const py = (y - fr) % ph, pi = Math.floor((y - fr) / ph);
      let v = wood + 1 + (pi % 2);
      if (py === ph - 1) v = wood; else if (py === 0) v = wood + 2 + (pi % 2);
      else if (((x * 3 + pi * 11) % 17 < 6) && py === 2 + (pi % 2) * 2) v = wood + (pi % 2);
      b.set(x, y, v);
    }
    // text
    const maxW = w - 2 * fr - 4, maxH = h - 2 * fr - 3;
    let s = 1; while (textWidth(text, s + 1) <= maxW && 7 * (s + 1) <= maxH) s++;
    const T = textMask(text, s), tx = Math.round((w - T.w) / 2), ty = Math.round((h - T.h) / 2) - (s > 1 ? 0 : 0);
    const on = (x, y) => x >= 0 && y >= 0 && x < T.w && y < T.h && T.m[y * T.w + x];
    for (let y = -1; y <= T.h + 1; y++) for (let x = -1; x <= T.w + 1; x++) if (!on(x, y) && (on(x - 1, y - 1) || (s > 1 && on(x - 1, y)) || on(x, y - 1))) b.set(tx + x, ty + y, wood);
    for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) if (on(x, y)) {
      const ry = Math.floor(y / s);
      let v = ink + (ry <= 1 ? 3 : ry >= 5 ? 1 : 2);
      if (s > 1 && !on(x, y - 1)) v = ink + 4;
      if (R() < 0.04) v = ink;
      b.set(tx + x, ty + y, v);
    }
    // iron frame
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e >= fr) continue;
      let v = iron + 2; if (e === 0) v = iron; else if (fr === 2) v = (x === 1 || y === 1) ? iron + 3 : iron + 1;
      if (fr === 1) v = (x === 0 || y === 0) ? iron + 2 : iron;
      b.set(x, y, v);
    }
    // bolts
    const bolts = [[fr + 1, fr + 1], [w - fr - 3, fr + 1], [fr + 1, h - fr - 3], [w - fr - 3, h - fr - 3]];
    if (w > 70) bolts.push([Math.floor(w / 2) - 1, fr + 1].map(Number), [Math.floor(w / 2) - 1, h - fr - 3]);
    for (const [x, y] of bolts) {
      if (h < 14) { b.set(x - 1, y - 1, iron + 4); continue; }
      if (on(x - tx, y - ty) || on(x + 1 - tx, y - ty)) continue;
      b.set(x, y, iron + 4); b.set(x + 1, y, iron + 2); b.set(x, y + 1, iron + 2); b.set(x + 1, y + 1, iron); b.set(x + 2, y + 1, wood); b.set(x + 1, y + 2, wood);
    }
    return b.canvas();
  });
}

// ---------------------------------------------------------------- logo
const LOGO_GLYPHS = {
  T: G('##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..'),
  H: G('#...# #...# #...# ##### #...# #...# #...#'),
  E: G('##### #.... #.... ####. #.... #.... #####'),
  B: G('##### #...# #...# ####. #...# #...# #####'),
  O: G('##### #...# #...# #...# #...# #...# #####'),
  R: G('##### #...# #...# ##### #.##. #..## #...#'),
};
// Rasterise a word with cell size c; convex corners chamfered so the letters read as cut plate.
function bigWord(word, c, gap, glyphs = LOGO_GLYPHS) {
  const gw = 5, W = word.length * gw * c + (word.length - 1) * gap, H = 7 * c, m = new Uint8Array(W * H), boxes = [];
  let ox = 0;
  for (const ch of word) {
    const gl = glyphs[ch] || FONT[ch];
    const f = (x, y) => x >= 0 && y >= 0 && x < gw && y < 7 && gl[y][x] === '#';
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < gw; gx++) if (f(gx, gy)) {
      for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) {
        const ch2 = Math.ceil(c / 2.4);
        let cut = false;
        if (!f(gx - 1, gy) && !f(gx, gy - 1) && !f(gx - 1, gy - 1) && i + j < ch2) cut = true;
        if (!f(gx + 1, gy) && !f(gx, gy - 1) && !f(gx + 1, gy - 1) && (c - 1 - i) + j < ch2) cut = true;
        if (!f(gx - 1, gy) && !f(gx, gy + 1) && !f(gx - 1, gy + 1) && i + (c - 1 - j) < ch2) cut = true;
        if (!f(gx + 1, gy) && !f(gx, gy + 1) && !f(gx + 1, gy + 1) && (c - 1 - i) + (c - 1 - j) < ch2) cut = true;
        if (!cut) m[(gy * c + j) * W + ox + gx * c + i] = 1;
      }
      // fill concave diagonal joins (e.g. inside the round of O/B) for smoother curves
    }
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < gw; gx++) if (!f(gx, gy)) {
      const ch2 = Math.ceil(c / 2.2) - 1;
      for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) {
        let fill = false;
        if (f(gx - 1, gy) && f(gx, gy - 1) && f(gx - 1, gy - 1) && i + j < ch2) fill = true;
        if (f(gx + 1, gy) && f(gx, gy - 1) && f(gx + 1, gy - 1) && (c - 1 - i) + j < ch2) fill = true;
        if (f(gx - 1, gy) && f(gx, gy + 1) && f(gx - 1, gy + 1) && i + (c - 1 - j) < ch2) fill = true;
        if (f(gx + 1, gy) && f(gx, gy + 1) && f(gx + 1, gy + 1) && (c - 1 - i) + (c - 1 - j) < ch2) fill = true;
        if (fill) m[(gy * c + j) * W + ox + gx * c + i] = 1;
      }
    }
    boxes.push([ox, gw * c]); ox += gw * c + gap;
  }
  return { W, H, m, boxes };
}

export function logoCanvas() {
  return memo('logo', () => {
    const W = 200, H = 92, b = new Buf(W, H, [], false);
    const R = rng(4242);
    const OUT = b.color([14, 9, 6]), SH = b.color([28, 18, 12]);
    // steel face gradient (top→bottom: sky reflection, horizon, ground), warm-lit
    const steel = b.ramp([[255, 240, 206], [232, 206, 160], [196, 168, 128], [150, 124, 96], [96, 76, 60], [62, 46, 40], [118, 86, 58], [170, 120, 70], [214, 156, 82]]);
    const amber = b.ramp(hueRamp('#ffb347', 6, 3, { up: 0.1, warm: 4 }));
    const iron = b.ramp(hueRamp([92, 88, 86], 6, 2, { up: 0.12 }));
    const wood = b.ramp(hueRamp([122, 82, 48], 5, 2));
    const spark = b.ramp([[255, 120, 30], [255, 200, 80], [255, 250, 220]]);
    const rock = b.ramp(hueRamp([90, 74, 60], 5, 2));

    const big = bigWord('BORE', 7, 6), bx = 10, by = 32;
    const small = bigWord('THE', 3, 4), sx = Math.round((W - small.W) / 2), sy = 6;
    const onB = (x, y) => x >= 0 && y >= 0 && x < big.W && y < big.H && big.m[y * big.W + x];
    const onS = (x, y) => x >= 0 && y >= 0 && x < small.W && y < small.H && small.m[y * small.W + x];
    const inBig = (x, y) => onB(x - bx, y - by), inSmall = (x, y) => onS(x - sx, y - sy);

    // rubble ledge the letters sit on
    for (let x = 4; x < W - 4; x++) {
      const top = by + big.H - 2 + Math.round(2 * Math.sin(x * 0.31) + 1.4 * Math.sin(x * 0.83 + 1));
      for (let y = top; y < H - 2; y++) {
        const e = Math.min(x - 4, W - 5 - x);
        if (y > H - 3 - Math.max(0, 10 - e) * 0.6 && e < 10) continue;
        const d = y - top; let v = rock + (d === 0 ? 4 : d === 1 ? 3 : d < 5 ? 2 : 1);
        if (((x * 7 + y * 13) % 23) === 0) v = rock; if (((x * 5 + y * 3) % 19) === 0 && d > 1) v = rock + 3;
        b.set(x, y, v);
      }
    }

    // drill: shaft behind the word, auger flights, conical bit bursting out past the E
    const cy = by + Math.round(big.H / 2), shaftEnd = bx + big.W + 2, tipX = W - 3;
    for (let x = 2; x < shaftEnd; x++) for (let dy = -5; dy <= 5; dy++) {
      const y = cy + dy; const fl = ((x + dy * 1.6 + 200) % 9);
      let v = iron + (dy <= -4 ? 4 : dy <= -2 ? 3 : dy <= 1 ? 2 : dy <= 3 ? 1 : 0);
      if (fl < 1.5) v = iron + (dy < 0 ? 5 : 3); else if (fl < 3) v = iron + 0;
      if (Math.abs(dy) === 5) v = OUT;
      b.set(x, y, v);
    }
    for (let x = shaftEnd; x <= tipX; x++) {
      const t = (x - shaftEnd) / (tipX - shaftEnd), r = Math.round(9 * (1 - t));
      for (let dy = -r - 1; dy <= r + 1; dy++) {
        const y = cy + dy;
        if (Math.abs(dy) === r + 1) { b.set(x, y, OUT); continue; }
        const fl = ((x * 1.0 + dy * 1.8 + 300) % 7);
        let v = steel + (dy < -r / 2 ? 0 : dy < 0 ? 1 : dy < r / 2 ? 3 : 4);
        if (fl < 1.4) v = steel + 5; else if (fl < 2.4) v = steel + (dy < 0 ? 0 : 2);
        b.set(x, y, v);
      }
    }
    // the shaft collar where it meets the bit
    for (let dy = -10; dy <= 10; dy++) for (let i = 0; i < 3; i++) b.set(shaftEnd - 1 + i, cy + dy, Math.abs(dy) === 10 || i === 2 ? OUT : iron + (i === 0 ? 4 : 2) - (dy > 4 ? 1 : 0));
    // sparks and chips flying off the tip
    for (let i = 0; i < 26; i++) {
      const a = (R() - 0.5) * 2.6, d = 2 + R() * 12, x = Math.round(tipX - 6 + Math.cos(a) * d * 0.5), y = Math.round(cy + Math.sin(a) * d);
      if (x >= W || x < 0 || inBig(x, y)) continue;
      b.set(x, y, spark + (d < 6 ? 2 : d < 10 ? 1 : 0));
    }

    // bevelled letters with outline and drop shadow
    const drawWord = (inW, x0, y0, w, h, face, nFace, bevelHi, bevelLo, rivets) => {
      for (let y = y0 - 2; y < y0 + h + 5; y++) for (let x = x0 - 2; x < x0 + w + 5; x++) {
        if (inW(x, y)) continue;
        if (inW(x - 2, y - 3) || inW(x - 1, y - 3) || inW(x - 2, y - 2)) b.set(x, y, SH);
      }
      for (let y = y0 - 1; y < y0 + h + 1; y++) for (let x = x0 - 1; x < x0 + w + 1; x++) {
        if (inW(x, y)) continue;
        if (inW(x - 1, y) || inW(x + 1, y) || inW(x, y - 1) || inW(x, y + 1) || inW(x - 1, y - 1) || inW(x + 1, y + 1) || inW(x + 1, y - 1) || inW(x - 1, y + 1)) b.set(x, y, OUT);
      }
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        if (!inW(x, y)) continue;
        const t = (y - y0) / (h - 1);
        let i = t * (nFace - 1) + (bayer(x, y) - 0.5) * 0.9;
        let v = face + clamp(Math.round(i), 0, nFace - 1);
        if (!inW(x, y - 1) || !inW(x - 1, y)) v = bevelHi;
        else if (!inW(x, y + 1) || !inW(x + 1, y)) v = bevelLo;
        else if ((!inW(x, y - 2) || !inW(x - 2, y)) && h > 30) v = face + Math.max(0, Math.round(i) - 1);
        else if ((!inW(x, y + 2) || !inW(x + 2, y)) && h > 30) v = bevelLo + 1;
        b.set(x, y, v);
      }
      if (rivets) for (const [x, y] of rivets) if (inW(x, y) && inW(x + 1, y + 1) && inW(x + 2, y + 2)) { b.set(x, y, steel); b.set(x + 1, y, steel + 2); b.set(x, y + 1, steel + 2); b.set(x + 1, y + 1, OUT); }
    };
    const rivets = [];
    for (const [ox, w] of big.boxes) for (const [rx, ry] of [[3, 3], [w - 5, 3], [3, big.H - 6], [w - 5, big.H - 6], [3, 24], [w - 5, 24]]) rivets.push([bx + ox + rx, by + ry]);
    drawWord(inBig, bx, by, big.W, big.H, steel, 9, steel, OUT, rivets);
    // battle damage: chips and a crack across the B and R
    for (const [x0, y0, l] of [[bx + 9, by + 34, 8], [bx + 92, by + 8, 7], [bx + 134, by + 40, 5]]) {
      let x = x0, y = y0;
      for (let k = 0; k < l; k++) { if (inBig(x, y) && inBig(x, y + 1)) { b.set(x, y, steel + 5); b.set(x, y + 1, steel + 2); } x += 1; y += (k % 3 === 1) ? 1 : (k % 4 === 3 ? -1 : 0); }
    }
    drawWord(inSmall, sx, sy, small.W, small.H, amber + 2, 4, amber + 5, amber, null);

    // pickaxes flanking THE, heads up and leaning outward
    const pick = (hx, hy, dir) => {
      const layer = new Map(), put = (x, y, v) => layer.set(Math.round(x) + ',' + Math.round(y), [Math.round(x), Math.round(y), v]);
      const ux = dir * 0.62, uy = -0.78, vx = -uy * dir, vy = ux * dir; // u: handle -> head, v: along the head
      for (let k = 0; k < 20; k++) { const x = hx - ux * k, y = hy - uy * k; put(x, y, wood + 3); put(x + 1, y, wood + 2); put(x, y + 1, wood + 1); }
      put(hx - ux * 19, hy - uy * 19, wood); // butt
      for (let t = -9; t <= 9; t += 0.5) {
        const a = Math.abs(t), x = hx + vx * t - ux * a * a * 0.045, y = hy + vy * t - uy * a * a * 0.045;
        put(x, y, iron + 5); if (a < 6.5) { put(x - ux, y - uy, iron + 3); put(x - ux * 2, y - uy * 2, iron + 1); } else if (a < 8.5) put(x - ux, y - uy, iron + 2);
      }
      put(hx, hy, iron + 2); put(hx + vx, hy + vy, iron + 4);
      for (const [x, y] of layer.values()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!layer.has((x + dx) + ',' + (y + dy))) b.set(x + dx, y + dy, OUT);
      for (const [x, y, v] of layer.values()) b.set(x, y, v);
    };
    pick(sx - 16, sy + 6, -1);
    pick(sx + small.W + 15, sy + 6, 1);

    // lamp glints on the steel
    for (const [x, y] of [[bx + 4, by + 2], [bx + 47, by + 2], [bx + 86, by + 2], [bx + 127, by + 2]]) if (inBig(x, y)) { b.set(x, y, spark + 2); b.set(x + 1, y, spark + 2); b.set(x, y + 1, spark + 1); }
    return b.canvas();
  });
}
