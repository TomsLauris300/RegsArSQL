// Pixel-art FX frames: explosion fireballs, dust puffs, rock chunks, sparks, a crit starburst and
// the impact shock ring. Every generator returns small canvases (cached), drawn with a 4x4 Bayer
// matrix so fades and colour steps dither instead of blending. Neutral-grey sheets are meant to be
// tinted by a material colour; the fireball bakes its own palette (one set per tint).
import { shade, mix, rng } from './px.js';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[(x & 3) + (y & 3) * 4];
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const cache = new Map();
function cached(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }
// cheap deterministic hash noise in 0..1
function hash(x, y, s) { let h = Math.imul(x * 374761393 + y * 668265263 + s * 2147483647, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
// bilinear value noise on a coarse grid
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// ---------------------------------------------------------------- explosion fireball
// 8 frames, 48x48: white flash -> yellow/orange fireball with a dark rim -> breaking up into
// red embers and brown smoke -> dithered smoke wisps. Palette derives from the blast tint.
export const BOOM_FRAMES = 8, BOOM_PX = 48;
function boomPalette(tint) {
  if (tint === 0xff9a2e || tint === 0xff7a1a) return { fire: ['#ffffff', '#fff6c0', '#ffd84a', '#ffa024', '#f0601a', '#b02c12'], smoke: ['#6a5248', '#4a3a34', '#2c2422'] };
  if (tint === 0xffffff || tint === 0xffe0a0) return { fire: ['#ffffff', '#fffbe8', '#fff0b0', '#ffd27a', '#e8a050', '#a06030'], smoke: ['#7a7068', '#58504a', '#383230'] };
  return {
    fire: ['#ffffff', shade(tint, 1.75), shade(tint, 1.4), shade(tint, 1.0), shade(tint, 0.7), shade(tint, 0.45)],
    smoke: [mix(tint, '#4a4a50', 0.65), mix(tint, '#303036', 0.75), mix(tint, '#1e1e22', 0.85)],
  };
}
export function boomFrames(tint = 0xff9a2e) {
  return cached('boom' + tint, () => {
    const P = boomPalette(tint), out = [], N = BOOM_PX, S = N / 32, C = N / 2 - 0.5, r = rng(tint * 7 + 3);
    // the fireball is a cluster of puffs that drift outward and rise as it cools
    const puffs = [];
    for (let i = 0; i < 9; i++) { const a = r() * Math.PI * 2, d = i === 0 ? 0 : 0.35 + r() * 0.5; puffs.push({ ax: Math.cos(a) * d, ay: Math.sin(a) * d, rad: i === 0 ? 0.72 : 0.4 + r() * 0.28, rise: 0.3 + r() * 0.5 }); }
    for (let f = 0; f < BOOM_FRAMES; f++) {
      const t = f / (BOOM_FRAMES - 1), c = mk(N, N), g = c.getContext('2d');
      const R = (8.5 + 7 * Math.pow(t, 0.5)) * S;        // overall radius in px
      const heat0 = 1.0 - 1.7 * t;                      // fire cools to smoke
      const dissolve = Math.max(0, (t - 0.6) / 0.4);    // the last frames break up
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let dens = 0, core = 0, lx = 0, ly = 0;
        for (const p of puffs) {
          const cx = C + p.ax * R * 0.8, cy = C + p.ay * R * 0.8 - p.rise * t * 4 * S;
          const pr = p.rad * R * (0.85 + 0.25 * t);
          const dx = (x - cx) / pr, dy = (y - cy) / pr, d = Math.hypot(dx, dy);
          if (1 - d > dens) { dens = 1 - d; lx = dx; ly = dy; }
          if (p === puffs[0]) core = Math.max(0, 1 - d);
        }
        if (dens <= 0) continue;
        const n = vnoise(x / (3.5 * S) + f * 0.7, y / (3.5 * S) - f * 0.9, 11) * 0.6 + vnoise(x / (1.7 * S), y / (1.7 * S) + f, 23) * 0.4;
        dens += (n - 0.5) * 0.35 - Math.max(0, Math.hypot(x - C, y - C) - (C - 3 * S)) / (2.5 * S);   // never touch the frame edge
        // ragged dithered edge, and holes eaten through the smoke at the end
        const cut = 0.04 + dissolve * 0.5 + (bayer(x, y) - 0.5) * (0.1 + dissolve * 0.45);
        if (dens < cut) continue;
        const heat = heat0 + dens * 0.8 + core * 0.55 + (n - 0.5) * 0.5 - 0.25 + (f === 0 ? 0.6 : 0);
        const hv = heat + (bayer(x, y) - 0.5) * 0.18;
        let col;
        if (hv > 0.15) col = P.fire[Math.max(0, Math.min(5, Math.round((1.45 - hv) * 4)))];
        else if (t > 0.5 && hv > -0.05 && hash(x, y, f + 77) > 0.86) col = P.fire[4];          // embers in the smoke
        else {
          const lit = -(lx * 0.7 + ly * 0.9);            // light from above-left gives the billows volume
          col = P.smoke[Math.max(0, Math.min(2, Math.round(1.1 - lit * 1.6 + (bayer(x, y) - 0.5) * 0.7 + (dens < cut + 0.08 ? 0.8 : 0))))];
        }
        g.fillStyle = col; g.fillRect(x, y, 1, 1);
      }
      out.push(c);
    }
    return out;
  });
}

// ---------------------------------------------------------------- dust puff (tinted)
// 6 frames, 16x16: three billows that swell and dither away. Neutral greys, lit from top-left.
export const DUST_FRAMES = 6;
export function dustFrames() {
  return cached('dust', () => {
    const out = [], N = 16, ramp = ['#ffffff', '#d6d6d6', '#a8a8a8', '#7a7a7a'];
    const blobs = [[7.5, 9, 4.2], [4.5, 8, 3.2], [10.5, 7.5, 3.4], [7.5, 5.5, 3]];
    for (let f = 0; f < DUST_FRAMES; f++) {
      const t = f / (DUST_FRAMES - 1), c = mk(N, N), g = c.getContext('2d');
      const grow = 0.55 + 0.6 * Math.sqrt(t), fade = Math.max(0, (t - 0.4) / 0.6) * 0.85;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let dens = 0, lx = 0, ly = 0;
        for (const [bx, by, br] of blobs) {
          const cx = 7.5 + (bx - 7.5) * (0.8 + t * 0.5), cy = 7.5 + (by - 7.5) * (0.8 + t * 0.5) - t * 1.5;
          const dx = (x - cx) / (br * grow), dy = (y - cy) / (br * grow), d = Math.hypot(dx, dy);
          if (1 - d > dens) { dens = 1 - d; lx = dx; ly = dy; }
        }
        if (dens <= 0) continue;
        if (dens < fade * 0.9 + (bayer(x, y) - 0.5) * (0.15 + fade * 0.6) + hash(x, y, f) * fade * 0.4) continue;
        const lit = -(lx + ly) * 0.7 + 0.2;             // facing top-left = bright
        const i = Math.max(0, Math.min(3, Math.round(1.6 - lit * 2 + (bayer(x, y) - 0.5) * 0.8 + fade)));
        g.fillStyle = ramp[i]; g.fillRect(x, y, 1, 1);
      }
      out.push(c);
    }
    return out;
  });
}

// ---------------------------------------------------------------- rock chunks (tinted)
// 6 variants, 8x8: irregular faceted lumps with a bevelled highlight, a dark underside and a fleck.
export const CHUNK_VARIANTS = 6;
export function chunkCanvases() {
  return cached('chunk', () => {
    const out = [], N = 8, ramp = ['#ffffff', '#dcdcdc', '#a8a8a8', '#7c7c7c', '#4e4e4e', '#242424'];
    for (let v = 0; v < CHUNK_VARIANTS; v++) {
      const r = rng(v * 97 + 5), c = mk(N, N), g = c.getContext('2d');
      // random lumpy polygon: radius per angle; the solid body leaves a 1px rim for the outline
      const k = 5 + (v % 3), rad = []; for (let i = 0; i < k; i++) rad.push(2.0 + r() * 1.3);
      const inside = (x, y) => { const dx = x - 3.5, dy = y - 3.5; let a = Math.atan2(dy, dx) / (Math.PI * 2) * k; a = (a + k) % k; const i = a | 0, f = a - i; return Math.hypot(dx, dy) < rad[i] * (1 - f) + rad[(i + 1) % k] * f; };
      const crease = r() * 2 - 1;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let i;
        if (inside(x, y)) {
          const tl = !inside(x - 1, y) || !inside(x, y - 1), br = !inside(x + 1, y) || !inside(x, y + 1);
          // two facets split by a crease: the upper-left one catches the light
          const side = (x - 3.5) * crease + (y - 3.5) - (x - 3.5) * 0.4;
          i = side < 0 ? 1 : 3;
          if (hash(x, y, v) > 0.78) i++;
          if (tl) i = 0; else if (br) i = 4;
        } else if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1)) i = 5;   // dark outline
        else continue;
        g.fillStyle = ramp[i]; g.fillRect(x, y, 1, 1);
      }
      out.push(c);
    }
    return out;
  });
}

// ---------------------------------------------------------------- sparks (tinted, additive)
// 3 frames, 7x7: long-armed glint -> small cross -> single pixel.
export function sparkFrames() {
  return cached('spark', () => {
    const W = '#ffffff', A = '#c8c8c8', B = '#7a7a7a';
    const F = [
      ['...B...', '...A...', '..AWA..', 'BAWWWAB', '..AWA..', '...A...', '...B...'],
      ['.......', '...B...', '..AWA..', '.BWWWB.', '..AWA..', '...B...', '.......'],
      ['.......', '.......', '...B...', '..BWB..', '...B...', '.......', '.......'],
    ];
    return F.map(rows => { const c = mk(7, 7), g = c.getContext('2d'); rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = ch === 'W' ? W : ch === 'A' ? A : B; g.fillRect(x, y, 1, 1); })); return c; });
  });
}

// ---------------------------------------------------------------- crit starburst (additive)
// 2 frames, 32x32: eight rays (four long), white core, warm tips; second frame thins and dithers.
export function starFrames() {
  return cached('star', () => {
    const out = [], N = 32, cols = ['#ffffff', '#fff3a0', '#ffc83a', '#ff8a1a'];
    for (let f = 0; f < 2; f++) {
      const c = mk(N, N), g = c.getContext('2d');
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = x - 15.5, dy = y - 15.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        // ray profile: distance from the nearest of 8 spokes, long spokes on the axes
        const s = a / (Math.PI / 4), k = Math.round(s), off = Math.abs(s - k) * (Math.PI / 4) * d;
        const len = (k & 1) ? 10 : 15.5, wid = (1.6 - d / len * 1.4) * (f ? 0.6 : 1);
        let v = 0;
        if (d < len && off < wid) v = 1 - d / len;
        if (d < (f ? 2.5 : 4)) v = Math.max(v, 1);
        if (v <= 0) continue;
        if (f && v < 0.8 && bayer(x, y) > v + 0.2) continue;
        if (v < 0.35 && bayer(x, y) > v * 2.4) continue;
        const i = Math.max(0, Math.min(3, Math.round((1 - v) * 3.6 + (bayer(x, y) - 0.5) * 0.7)));
        g.fillStyle = cols[i]; g.fillRect(x, y, 1, 1);
      }
      out.push(c);
    }
    return out;
  });
}

// ---------------------------------------------------------------- shock ring (tinted, additive)
// 4 frames, NxN (32 for blasts, 16 for ball impacts that show up small): a fat bright ring that thins out and breaks into dithered dashes.
export const RING_FRAMES = 4;
export function ringFrames(N = 32) {
  return cached('ring' + N, () => {
    const out = [], cols = ['#ffffff', '#d0d0d0', '#909090'], C = N / 2 - 0.5, S = N / 32;
    for (let f = 0; f < RING_FRAMES; f++) {
      const t = f / (RING_FRAMES - 1), c = mk(N, N), g = c.getContext('2d');
      const R = C - 0.5 * S - 0.25, w = Math.max(1.2, (5.5 - t * 3.8) * Math.sqrt(S));
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - C, y - C), e = R - d;   // e: depth in from the rim
        if (e < 0 || e > w) continue;
        const v = 1 - e / w;                                    // brightest at the outer rim
        if (t > 0.3 && bayer(x, y) < t * 0.55 * (1.2 - v)) continue;
        const i = v > 0.66 ? 0 : v > 0.33 ? 1 : 2;
        g.fillStyle = cols[i]; g.fillRect(x, y, 1, 1);
      }
      out.push(c);
    }
    return out;
  });
}

// ---------------------------------------------------------------- material bits (tinted)
// crystal shard: a long faceted sliver, 6x12, bright edge on the left, dark facet on the right
export function shardFrames() {
  return cached('shard', () => {
    const F = [
      ['..W...', '..WA..', '.WWA..', '.WAAB.', '.WAAB.', 'WWAAB.', 'WAAAB.', '.WAAB.', '.WAB..', '.WAB..', '..AB..', '..B...'],
      ['...W..', '..WA..', '..WAB.', '.WAAB.', 'WWAB..', 'WAAB..', '.WB...', '......', '......', '......', '......', '......'],
    ];
    return F.map(rows => paint(rows, { W: '#ffffff', A: '#c8c8c8', B: '#7a7a7a' }));
  });
}
// liquid blob (magma, spore juice, acid): round drop with a highlight, 6x6; second frame a flat splat
export function blobFrames() {
  return cached('blob', () => [
    paint(['.AAA..', 'AWAAA.', 'AAAAB.', 'AAABB.', '.ABB..', '......'], { W: '#ffffff', A: '#d4d4d4', B: '#8a8a8a' }),
    paint(['......', '......', '..A...', 'AAWAA.', 'ABAABA', '.BBBB.'], { W: '#ffffff', A: '#d4d4d4', B: '#8a8a8a' }),
  ]);
}
// gold glint: a crisp four-point twinkle, 9x9, plus a smaller one
export function glintFrames() {
  return cached('glint', () => [
    paint(['....B....', '....A....', '....W....', '...AWA...', 'BAWWWWWAB', '...AWA...', '....W....', '....A....', '....B....'], { W: '#ffffff', A: '#d8d8d8', B: '#808080' }),
    paint(['.........', '.........', '....B....', '....A....', '..BAWAB..', '....A....', '....B....', '.........', '.........'], { W: '#ffffff', A: '#d8d8d8', B: '#808080' }),
  ]);
}
// tiny square mote (dust specks, frost motes, embers) and a soft impact flash
export function moteCanvas() { return cached('mote', () => paint(['WA', 'AB'], { W: '#ffffff', A: '#e0e0e0', B: '#b0b0b0' })); }
export function flashCanvas() {
  return cached('flash', () => {
    const N = 12, c = mk(N, N), g = c.getContext('2d');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.max(Math.abs(x - 5.5), Math.abs(y - 5.5)) / 6, v = 1 - d;
      if (v < 0.2 && bayer(x, y) > v * 3) continue;
      const k = Math.round(Math.min(1, v * 1.6) * 255); g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(x, y, 1, 1);
    }
    return c;
  });
}
// impact crack decals: 3 stages, 16x16, dark fissures radiating from the struck point (cutout)
export function crackFrames() {
  return cached('crackd', () => {
    const out = [], N = 16;
    for (let st = 0; st < 3; st++) {
      const c = mk(N, N), g = c.getContext('2d'), r = rng(91 + st * 0);
      const rays = 4 + st * 2;
      for (let i = 0; i < rays; i++) {
        let x = 7.5, y = 7.5, a = i / rays * Math.PI * 2 + r() * 0.6; const len = 3 + st * 2 + r() * 2;
        for (let k = 0; k < len; k++) {
          g.fillStyle = k < 2 ? '#101010' : '#2a2622'; g.fillRect(x | 0, y | 0, 1, 1);
          if (k < 2 + st) { g.fillStyle = '#1a1816'; g.fillRect((x + 1) | 0, y | 0, 1, 1); }
          a += (r() - 0.5) * 0.8; x += Math.cos(a); y += Math.sin(a);
        }
      }
      g.fillStyle = '#060606'; g.fillRect(6, 6, 4, 4); if (st) { g.fillRect(5, 7, 6, 2); g.fillRect(7, 5, 2, 6); }
      out.push(c);
    }
    return out;
  });
}
function paint(rows, pal) {
  const c = mk(rows[0].length, rows.length), g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }));
  return c;
}
