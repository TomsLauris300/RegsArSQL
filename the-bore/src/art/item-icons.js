// Procedural pixel art for gear, collection finds and boosts. Shapes are drawn as small vector
// primitives into a 20x20 cell grid, then every region is lit from the top-left (sphere, bevel,
// cylinder or gem-facet shading with ordered dithering), gets a selective dark outline, and a
// specular pixel. Everything renders 1 px per cell; show it with image-rendering: pixelated.
import { rng } from './px.js';

export const ICON_N = 20;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => v / 16 - 0.47);
const LX = -0.52, LY = -0.62, LZ = 0.59;   // light from the top-left, toward the viewer

// ---------------------------------------------------------------- colour helpers
const rgb = h => typeof h === 'string' ? [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] : [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clampC = c => c.map(v => Math.max(0, Math.min(255, Math.round(v))));
// A five-step hue-shifted ramp: shadows lean violet-blue, lights lean warm.
export function ramp(hex, o = {}) {
  const b = rgb(hex), dk = rgb(o.dark || '#120a26'), lt = rgb(o.light || '#fff6d8');
  const k = o.contrast ?? 1;
  return [lerp(b, dk, 0.72 * k), lerp(b, dk, 0.42 * k), b, lerp(b, lt, 0.3 * k), lerp(b, lt, 0.62 * k)].map(clampC);
}
export const hexOf = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- the sprite builder
export class Spr {
  constructor(n = ICON_N) { this.n = n; this.rid = new Int16Array(n * n).fill(-1); this.regs = []; this.over = new Map(); }
  // mat: { r: ramp, sh: 'sphere'|'bevel'|'cyl'|'hcyl'|'facet'|'flat'|'glow', l, dith, ol, oc, lift, min, max }
  _region(mat, test, bb) {
    const id = this.regs.length, R = { mat, x0: 99, y0: 99, x1: -1, y1: -1, ...bb };
    this.regs.push(R);
    const n = this.n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!test(x + 0.5, y + 0.5)) continue;
      if (mat === null) { this.rid[y * n + x] = -1; continue; }
      this.rid[y * n + x] = id;
      if (x < R.x0) R.x0 = x; if (y < R.y0) R.y0 = y; if (x > R.x1) R.x1 = x; if (y > R.y1) R.y1 = y;
    }
    return this;
  }
  ellipse(cx, cy, rx, ry, mat) { return this._region(mat, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, { cx, cy, rx, ry }); }
  circle(cx, cy, r, mat) { return this.ellipse(cx, cy, r, r, mat); }
  rect(x, y, w, h, mat) { return this._region(mat, (px, py) => px >= x && px <= x + w && py >= y && py <= y + h, { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 }); }
  ring(cx, cy, r0, r1, mat) { return this._region(mat, (x, y) => { const d = Math.hypot(x - cx, y - cy); return d >= r0 && d <= r1; }, { cx, cy, rx: r1, ry: r1 }); }
  poly(pts, mat, bb) {
    return this._region(mat, (x, y) => {
      let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
      }
      return c;
    }, bb || polyBB(pts));
  }
  // thick segment (capsule); w = width in cells
  line(x0, y0, x1, y1, w, mat) {
    const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, r = w / 2;
    return this._region(mat, (x, y) => { const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)); return Math.hypot(x - (x0 + dx * t), y - (y0 + dy * t)) <= r; },
      { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: Math.abs(dx) / 2 + r, ry: Math.abs(dy) / 2 + r });
  }
  // polyline through points, each segment thick
  path(pts, w, mat) {
    const segs = []; for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]);
    const r = w / 2;
    return this._region(mat, (x, y) => segs.some(([[x0, y0], [x1, y1]]) => { const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)); return Math.hypot(x - (x0 + dx * t), y - (y0 + dy * t)) <= r; }), polyBB(pts));
  }
  fn(test, mat, bb) { return this._region(mat, test, bb || { cx: this.n / 2, cy: this.n / 2, rx: this.n / 2, ry: this.n / 2 }); }
  erase(test) { return this._region(null, test, {}); }
  // single pixels painted after shading (details, glints, glyphs). c: [r,g,b] or '#hex'
  dot(x, y, c) { if (x >= 0 && y >= 0 && x < this.n && y < this.n) this.over.set(y * this.n + x, typeof c === 'string' ? rgb(c) : c); return this; }
  dots(list, c) { for (const [x, y] of list) this.dot(x, y, c); return this; }
  // stamp a tiny bitmap glyph (array of strings, '#' = on) at x,y with colour c, plus an optional shadow
  glyph(rows, x, y, c, sh) {
    if (sh) rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') this.dot(x + i + 1, y + j + 1, sh); }));
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '#') this.dot(x + i, y + j, c); }));
    return this;
  }
  at(x, y) { return x < 0 || y < 0 || x >= this.n || y >= this.n ? -1 : this.rid[y * this.n + x]; }

  // shade every cell; returns an array of [r,g,b] or null
  shade() {
    const n = this.n, out = new Array(n * n).fill(null);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const id = this.rid[y * n + x]; if (id < 0) continue;
      const R = this.regs[id], M = R.mat, r = M.r, k = r.length - 1;
      let l = 0.5;
      const px = x + 0.5, py = y + 0.5;
      const sh = M.sh || 'bevel';
      if (sh === 'sphere' || sh === 'cyl' || sh === 'hcyl') {
        let nx = (px - R.cx) / (R.rx || 1), ny = (py - R.cy) / (R.ry || 1);
        if (sh === 'cyl') ny = -0.25; if (sh === 'hcyl') nx = -0.25;
        const d2 = Math.min(1, nx * nx + ny * ny), nz = Math.sqrt(1 - d2);
        l = Math.max(0, nx * LX + ny * LY + nz * LZ) * 0.95 + 0.08 + (M.lift || 0);
      } else if (sh === 'facet') {
        const a = Math.atan2(py - R.cy, px - R.cx), d = Math.hypot((px - R.cx) / (R.rx || 1), (py - R.cy) / (R.ry || 1));
        const K = M.k || 8, s = Math.floor((a + Math.PI) / (2 * Math.PI) * K + 0.5) % K, sa = s / K * 2 * Math.PI - Math.PI;
        l = d < (M.table ?? 0.42) ? 0.78 : 0.5 + 0.42 * Math.cos(sa - Math.atan2(LY, LX));
      } else if (sh === 'glow') {
        const d = Math.hypot((px - R.cx) / (R.rx || 1), (py - R.cy) / (R.ry || 1));
        l = 1 - Math.min(1, d) * 0.75;
      } else if (sh === 'flat') l = M.l ?? 0.5;
      else {   // bevel: soft diagonal gradient plus lit top-left and shaded bottom-right edges
        const w = Math.max(1, R.x1 - R.x0), h = Math.max(1, R.y1 - R.y0);
        const g = 1 - ((x - R.x0) / w + (y - R.y0) / h) / 2;
        l = 0.32 + 0.3 * g + (M.lift || 0);
        const o = (dx, dy) => this.at(x + dx, y + dy) !== id;
        if (o(0, -1) || o(-1, 0)) l += 0.32;
        else if (o(0, 1) || o(1, 0)) l -= 0.26;
      }
      l += BAYER[(y & 3) * 4 + (x & 3)] * (M.dith ?? 0.22);
      const i = Math.max(M.min ?? 0, Math.min(M.max ?? k, Math.round(l * k)));
      out[y * n + x] = r[i];
    }
    return out;
  }
  // full render: shading, selective outline, overlay dots -> canvas
  canvas(o = {}) {
    const n = this.n, px = this.shade();
    const ol = new Array(n * n).fill(null);
    if (o.outline !== false) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (px[y * n + x]) continue;
      let best = null;
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
        const id = this.at(x + dx, y + dy); if (id < 0) continue;
        const M = this.regs[id].mat; if (M.ol === false) continue;
        const c = M.oc || lerp(M.r[0], [8, 4, 16], 0.55);
        if (!best || c[0] + c[1] + c[2] < best[0] + best[1] + best[2]) best = c;
      }
      if (best) ol[y * n + x] = best;
    }
    const cv = document.createElement('canvas'); cv.width = n; cv.height = n;
    const g = cv.getContext('2d'), im = g.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      const c = this.over.get(i) || px[i] || ol[i]; if (!c) continue;
      im.data.set([c[0] | 0, c[1] | 0, c[2] | 0, 255], i * 4);
    }
    g.putImageData(im, 0, 0);
    return cv;
  }
}
function polyBB(pts) { let x0 = 99, y0 = 99, x1 = -99, y1 = -99; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 }; }

// material shorthand
const mat = (hex, sh = 'bevel', o = {}) => ({ r: ramp(hex, o), sh, ...o });
const WHITE = [255, 252, 236];

// ---------------------------------------------------------------- glyphs (stamped on coins, labels)
export const GLYPH = {
  skull: ['.###.', '#.#.#', '#####', '.#.#.'], star: ['..#..', '#####', '.###.', '#...#'], crown: ['#.#.#', '#####', '#####'],
  eye: ['.###.', '#.#.#', '.###.'], sun: ['#.#.#', '.###.', '##.##', '.###.', '#.#.#'], moon: ['.##', '#..', '#..', '.##'],
  key: ['##...', '#####', '##.#.'], rune: ['#.#', '###', '.#.', '.#.'], bolt: ['..##', '.##.', '####', '.##.', '##..'],
  drop: ['.#.', '###', '###', '.#.'], clover: ['#.#', '###', '.#.'], flame: ['.#..', '.##.', '####', '####', '.##.'],
  coin: ['.##.', '#..#', '#..#', '.##.'], x: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'], up: ['..#..', '.###.', '#####', '..#..'],
  magnet: ['#..#', '#..#', '#..#', '.##.'], swirl: ['####', '...#', '.#.#', '.###'], bomb: ['..#', '.##.', '####', '####', '.##.'],
  hour: ['###', '.#.', '###'], heart: ['#.#', '###', '.#.'], tri: ['..#..', '.#.#.', '#####'],
  shield: ['###', '###', '.#.'], hammer: ['###', '.#.', '.#.'], pick: ['.###.', '#.#.#', '..#..', '..#..'],
};

// ---------------------------------------------------------------- GEAR
// Rarity drives the metal; the item's own gem colour adds identity.
export const RAR_COL = ['#c8c0b0', '#5ad06a', '#4aa0ff', '#c070ff', '#ffa424', '#ff3a5a'];
const METAL = [
  { m: '#8c867a', t: '#7a5230', g: '#c8c0b0' },   // common: iron and leather
  { m: '#5f9a62', t: '#8a5a2a', g: '#cfe8a0' },   // uncommon: green-patina steel
  { m: '#4f7ed8', t: '#b8c4d4', g: '#e0f0ff' },   // rare: cobalt with silver trim
  { m: '#8f52d8', t: '#e0b040', g: '#f4d8ff' },   // epic: violet alloy, gold trim
  { m: '#e0a028', t: '#fff0b0', g: '#fff8e0' },   // legendary: gold, white-gold trim
  { m: '#c42a48', t: '#ffc040', g: '#ffe0e8' },   // mythic: crimson, gold trim
];
export const GEM_COLS = ['#ff4a4a', '#4ad8ff', '#7aff5a', '#ffd23a', '#c070ff', '#ff7ad8', '#ff9a2a', '#e8f4ff'];

function gearMats(rar, gem) {
  const M = METAL[rar];
  return {
    m: mat(M.m, 'bevel'), ms: mat(M.m, 'sphere'), mc: mat(M.m, 'cyl'), t: mat(M.t, 'bevel'), tc: mat(M.t, 'cyl'),
    dk: mat('#2a2430', 'bevel', { max: 2 }), gem: mat(gem, 'facet', { k: 6, dith: 0 }), glow: mat(gem, 'glow', { ol: false, dith: 0.3 }),
    gemS: mat(gem, 'sphere', { dith: 0.1 }), leather: mat(rar >= 3 ? '#4a3a5a' : '#6a4426', 'bevel'), stone: mat('#7a7468', 'sphere'), g: rgb(M.g),
  };
}
const spec = (s, x, y) => s.dot(x, y, WHITE);

const GEAR_ART = {
  helm: [
    (s, M) => {   // miner's helmet with lamp
      s.ellipse(10, 11, 7.5, 7, M.ms).erase((x, y) => y > 12.2).rect(1.5, 11.5, 17, 2.5, M.t)
        .rect(8, 5, 4, 4, M.dk).circle(10, 7, 1.6, M.glow).rect(3, 14.5, 14, 2, M.leather);
      spec(s, 6, 6);
    },
    (s, M) => {   // visored helm with crest
      s.ellipse(10, 10.5, 7, 7.5, M.ms).rect(3, 10, 14, 7, M.m).rect(4.5, 11, 11, 1.6, M.dk)
        .poly([[8.5, 1.5], [11.5, 1.5], [11, 9], [9, 9]], M.t).rect(9.3, 13, 1.4, 3.5, M.t).circle(10, 4, 1, M.gem);
      spec(s, 6, 6);
    },
    (s, M) => {   // goggled cap
      s.ellipse(10, 9, 7.5, 6, M.ms).erase((x, y) => y > 10).rect(2, 9.5, 16, 3, M.t)
        .circle(6.5, 11, 2.6, M.dk).circle(13.5, 11, 2.6, M.dk).circle(6.5, 11, 1.8, M.gemS).circle(13.5, 11, 1.8, M.gemS)
        .rect(4, 14, 12, 2.5, M.leather);
      spec(s, 6, 10); spec(s, 13, 10); spec(s, 7, 5);
    },
  ],
  gloves: [
    (s, M) => {   // gauntlet
      s.rect(5, 13, 9, 5, M.t).rect(4.5, 7, 10, 7, M.m)
        .rect(4.5, 2.5, 2.2, 6, M.m).rect(7.1, 1.5, 2.2, 7, M.m).rect(9.7, 1.8, 2.2, 6.6, M.m).rect(12.3, 3, 2.2, 5.5, M.m)
        .line(4, 10, 1.5, 7, 2.4, M.m).circle(9.5, 10.5, 1.6, M.gem).rect(5, 15, 9, 1, M.dk);
      spec(s, 7, 8);
    },
    (s, M) => {   // studded fist
      s.rect(5, 14, 10, 4.5, M.leather).ellipse(10, 10, 6.5, 5.5, M.ms)
        .circle(6.5, 6.8, 1.2, M.t).circle(9.2, 6.2, 1.2, M.t).circle(11.9, 6.4, 1.2, M.t).circle(14.4, 7.4, 1.2, M.t)
        .line(4.5, 11, 8, 9.5, 2, M.m).rect(5, 14, 10, 1, M.gem);
      spec(s, 7, 9);
    },
    (s, M) => {   // claw glove
      s.rect(6, 13, 8, 5.5, M.t).ellipse(10, 10, 5, 4, M.m)
        .poly([[5, 9], [7, 9], [6, 2]], M.m).poly([[8, 8], [10, 8], [9.2, 1]], M.m).poly([[11, 8], [13, 8], [12.6, 1.5]], M.m).poly([[13.5, 9], [15.5, 9], [16, 3]], M.m)
        .circle(10, 11, 1.3, M.gem);
      spec(s, 8, 9);
    },
  ],
  rig: [
    (s, M) => {   // work vest with pouches
      s.poly([[4, 3], [8, 3], [10, 6], [12, 3], [16, 3], [17, 17], [3, 17]], M.m)
        .rect(3.5, 12, 13, 2, M.leather).rect(4.5, 14, 4, 3, M.t).rect(11.5, 14, 4, 3, M.t)
        .line(6, 3.5, 8.5, 12, 1.4, M.leather).line(14, 3.5, 11.5, 12, 1.4, M.leather).circle(10, 9, 1.4, M.gem);
      spec(s, 5, 5);
    },
    (s, M) => {   // harness with air tank
      s.ellipse(6.5, 10.5, 3.6, 8, M.mc).ellipse(13.5, 10.5, 3.6, 8, M.mc).rect(5.5, 1.5, 2, 2, M.t).rect(12.5, 1.5, 2, 2, M.t)
        .rect(2.5, 7, 15, 1.8, M.leather).rect(2.5, 13, 15, 1.8, M.leather).rect(8.2, 8.5, 3.6, 4.5, M.dk).rect(8.8, 9.2, 2.4, 3.2, M.glow);
      spec(s, 5, 5); spec(s, 12, 5);
    },
    (s, M) => {   // plated cuirass
      s.poly([[3, 4], [7, 2], [13, 2], [17, 4], [16, 12], [10, 18], [4, 12]], M.m)
        .poly([[6, 5], [14, 5], [13.5, 11], [10, 14.5], [6.5, 11]], M.t).circle(10, 9, 2, M.gem)
        .rect(2, 3.5, 3, 4, M.m).rect(15, 3.5, 3, 4, M.m);
      spec(s, 5, 5);
    },
  ],
  boots: [
    (s, M) => {   // work boot
      s.rect(5, 2, 6.5, 11, M.m).poly([[5, 11], [11.5, 11], [16.5, 13], [17, 16], [5, 16]], M.m).rect(4.5, 16, 13, 2, M.dk)
        .rect(5, 3, 6.5, 1.8, M.t).circle(14, 13.6, 1.1, M.gem).dots([[8, 6], [9, 8], [8, 10]], [40, 30, 30]);
      spec(s, 6, 6);
    },
    (s, M) => {   // armoured greave
      s.rect(5.5, 2, 7, 12, M.mc).ellipse(9, 6, 3, 2.6, M.ms).poly([[5, 12], [12.5, 12], [17, 14], [17, 17], [5, 17]], M.m)
        .rect(4.5, 16.5, 13, 1.6, M.dk).circle(9, 6, 1.2, M.gem);
      spec(s, 8, 4);
    },
    (s, M) => {   // spring boots
      s.rect(5.5, 1.5, 6.5, 8, M.leather).poly([[5, 8], [12, 8], [16.5, 10], [16.5, 12.5], [5, 12.5]], M.m)
        .path([[6, 13.5], [15, 14.5], [6, 15.5], [15, 16.5], [6, 17.5]], 1.2, M.t).rect(4.5, 17.5, 12, 1.5, M.dk).circle(13.5, 10.4, 1, M.gem);
      spec(s, 7, 3);
    },
  ],
  charm: [
    (s, M) => {   // amulet on a chain
      s.path([[3, 1], [10, 8.5], [17, 1]], 1, M.t).circle(10, 12, 5.2, M.ms).circle(10, 12, 3.4, M.gem);
      spec(s, 7, 9);
    },
    (s, M) => {   // rune stone
      s.ring(10, 11, 6.6, 7.6, M.t).ellipse(10, 11, 6.5, 6.8, M.stone).rect(9, 2, 2, 3, M.t);
      s.path([[7.5, 8], [10, 10], [12.5, 8]], 1.1, M.glow).line(10, 8, 10, 15, 1.1, M.glow).line(8, 13, 12, 13, 1, M.glow);
      spec(s, 7, 7);
    },
    (s, M) => {   // lucky totem: claw on cord
      s.path([[4, 2], [10, 6], [16, 2]], 1, M.leather).ring(10, 7, 1, 2, M.t)
        .poly([[6.5, 8], [13.5, 8], [14.5, 12], [11, 19], [9.5, 13.5], [6, 11]], M.m).circle(10, 10.8, 1.8, M.gem);
      spec(s, 9, 9);
    },
  ],
  core: [
    (s, M) => {   // power core in a cage
      s.circle(10, 10, 5.5, M.glow).rect(3, 2, 14, 2, M.m).rect(3, 16, 14, 2, M.m)
        .rect(3.5, 4, 1.6, 12, M.m).rect(14.9, 4, 1.6, 12, M.m).rect(9.2, 4, 1.6, 12, M.t);
      spec(s, 7, 7);
    },
    (s, M) => {   // reactor cell
      s.ellipse(10, 10, 5.5, 8, M.mc).rect(7, 1, 6, 2.5, M.t).rect(7, 16.5, 6, 2.5, M.t)
        .rect(7.5, 5.5, 5, 9, M.dk).rect(8.2, 6.2, 3.6, 7.6, M.glow);
      spec(s, 6, 6);
    },
    (s, M) => {   // crystal core in a ring
      s.ring(10, 11, 6.5, 8, M.m).poly([[10, 2], [14, 9], [10, 18], [6, 9]], { ...M.gem, k: 4 });
      spec(s, 9, 6);
    },
  ],
};
export const GEAR_VARIANTS = 3;
const iconCache = new Map();
export function gearCanvas(slot, rar, variant = 0, gem = GEM_COLS[0]) {
  const key = `g:${slot}:${rar}:${variant}:${gem}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const s = new Spr(), M = gearMats(rar, gem);
  GEAR_ART[slot][variant % GEAR_VARIANTS](s, M);
  const c = s.canvas(); iconCache.set(key, c); return c;
}

// ---------------------------------------------------------------- COLLECTION FINDS
// Every find is drawn by a family painter with its own colours and features.
const P = {
  bone: '#e8dcc0', stone: '#8a7e6e', amber: '#ffa020', gold: '#ffc83a', red: '#e83a3a', blue: '#3a7aff', green: '#4ae05a',
  white: '#f0f4ff', black: '#2a2430', sky: '#6ad8ff', moss: '#6a9a3a', ice: '#a8e8ff',
};
const F = {
  coin(s, o) {
    s.circle(10, 10, 8, mat(o.metal, 'sphere', { contrast: 0.85, lift: 0.08 })).circle(10, 10, 5.7, mat(o.metal, 'flat', { l: 0.5, dith: 0, ol: false }));
    if (o.hole) s.erase((x, y) => Math.hypot(x - 10, y - 10) < 1.6);
    const g = GLYPH[o.glyph]; const w = g[0].length, h = g.length;
    const base = ramp(o.metal); s.glyph(g, Math.round(10 - w / 2), Math.round(10 - h / 2), base[0], base[4]);
    if (o.chip) s.erase((x, y) => Math.hypot(x - 16.5, y - 4) < 2.6);
    s.dot(6, 5, WHITE);
  },
  gem(s, o) {
    const m = mat(o.c, 'facet', { k: o.k || 8, dith: 0, table: o.table });
    const cut = o.cut || 'round';
    if (cut === 'round') s.circle(10, 10, 7, m);
    if (cut === 'oval') s.ellipse(10, 10, 5.5, 7.8, m);
    if (cut === 'pear') s.fn((x, y) => Math.hypot(x - 10, y - 12) < 5.8 || (y < 12 && y > 2 && Math.abs(x - 10) < 5.8 * (y - 2) / 10), m, { cx: 10, cy: 11, rx: 6, ry: 8 });
    if (cut === 'heart') s.fn((x, y) => Math.hypot(x - 7, y - 8) < 3.8 || Math.hypot(x - 13, y - 8) < 3.8 || (y >= 8 && y < 18 && Math.abs(x - 10) < (18 - y) * 0.75), m, { cx: 10, cy: 10, rx: 7, ry: 8 });
    if (cut === 'square') s.poly([[5, 3], [15, 3], [17, 5], [17, 15], [15, 17], [5, 17], [3, 15], [3, 5]], { ...m, k: 4 });
    if (cut === 'marquise') s.fn((x, y) => ((x - 10) / 8.6) ** 2 + ((y - 10) / 5.2) ** 2 <= 0.85 || Math.abs(x - 10) / 8.8 + Math.abs(y - 10) / 5.4 <= 1, m, { cx: 10, cy: 10, rx: 8.6, ry: 5.4 });
    if (cut === 'trillion') s.poly([[10, 2.5], [18, 16.5], [2, 16.5]], { ...m, k: 3 }, { cx: 10, cy: 12, rx: 8, ry: 7 });
    if (cut === 'hex') s.poly([[10, 2], [17, 6], [17, 14], [10, 18], [3, 14], [3, 6]], { ...m, k: 6 });
    if (cut === 'star') s.poly([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3.6 : 8.5; return [10 + Math.cos(a) * r, 10.5 + Math.sin(a) * r]; }), { ...m, k: 5 }, { cx: 10, cy: 10.5, rx: 8, ry: 8 });
    if (o.inner) s.circle(10, 10, 1.3, mat(o.inner, 'glow', { ol: false }));
    s.dot(7, 6, WHITE); if (o.spark) { s.dot(16, 3, WHITE); s.dot(17, 3, ramp(o.c)[4]); s.dot(15, 3, ramp(o.c)[4]); s.dot(16, 2, ramp(o.c)[4]); s.dot(16, 4, ramp(o.c)[4]); }
  },
  cluster(s, o) {
    const m = mat(o.c, 'cyl', { dith: 0.15 });
    s.ellipse(10, 17, 8, 2.4, mat(o.rock || P.stone, 'bevel'));
    const sp = o.spikes || [[10, 2, 3], [5.5, 7, 2.4], [14.5, 6, 2.4], [7.5, 9, 2], [13, 10, 2]];
    for (const [x, top, w] of sp) s.poly([[x - w, 17], [x - w, top + w], [x, top], [x + w, top + w], [x + w, 17]], m, { cx: x, cy: 10, rx: w, ry: 8 });
    s.dot(9, 5, WHITE);
  },
  ammonite(s, o) {
    s.circle(10, 10, 8, mat(o.c, 'sphere', { dith: 0.12 }));
    for (let t = 0; t < 4.4 * Math.PI; t += 0.08) { const r = 1 + t * 0.55; const x = Math.round(10 + Math.cos(t) * r - 0.5), y = Math.round(10 + Math.sin(t) * r - 0.5); if (r < 7.6) s.dot(x, y, ramp(o.c)[0]); }
    s.dot(6, 4, WHITE);
  },
  trilobite(s, o) {
    s.ellipse(10, 11, 6.5, 8, mat(o.c, 'sphere')).ellipse(10, 5, 6, 3.2, mat(o.c, 'sphere', { lift: 0.1 })).rect(8.8, 4, 2.4, 14, mat(o.c, 'cyl'));
    for (let y = 9; y < 18; y += 2) for (let x = 5; x < 15; x++) if (x < 9 || x > 10) s.dot(x, y, ramp(o.c)[1]);
    s.dot(7, 5, ramp(o.c)[0]); s.dot(12, 5, ramp(o.c)[0]); s.dot(7, 4, WHITE);
  },
  tooth(s, o) {
    s.fn((x, y) => y > 3 && y < 18 && Math.abs(x - 10 - (y - 10) * 0.25) < 5.5 * Math.min(1, (18 - y) / 9), mat(o.c || P.bone, 'cyl'), { cx: 10, cy: 10, rx: 5.5, ry: 8 });
    s.rect(5, 2.5, 10, 2.5, mat(o.root || '#a08060', 'bevel'));
    s.dot(7, 7, WHITE);
  },
  claw(s, o) {   // hooked talon: thick root bottom-left, curling over to a sharp tip
    s.fn(arcIn(11, 12, 7, Math.PI * 0.85, Math.PI * 1.95, 3.6, 0.6), mat(o.c, 'sphere'), { cx: 9, cy: 8, rx: 8, ry: 7 });
    s.ellipse(5, 16, 4, 2.6, mat(o.base || P.bone, 'sphere'));
    s.dots([[6, 9], [7, 7]], WHITE);
  },
  leaf(s, o) {
    if (o.frame) s.rect(2, 2, 16, 16, mat(o.frame, 'bevel'));
    s.ellipse(10, 9.5, 5.6, 7.6, mat(o.c, 'bevel')).line(10, 15, 10, 18.5, 1.4, mat(o.c, 'bevel'));
    for (let y = 3; y < 17; y++) s.dot(10, y, ramp(o.c)[0]);
    for (let k = 0; k < 4; k++) { const y = 5 + k * 2.6; s.dot(9, Math.round(y + 1), ramp(o.c)[1]); s.dot(8, Math.round(y), ramp(o.c)[1]); s.dot(11, Math.round(y + 1), ramp(o.c)[1]); s.dot(12, Math.round(y), ramp(o.c)[1]); }
  },
  fishbone(s, o) {
    const m = mat(o.c || P.bone, 'bevel');
    s.line(4, 10, 15, 10, 1.4, m).poly([[14, 10], [18.5, 6], [18.5, 14]], m).poly([[1.5, 6.5], [5, 10], [1.5, 13.5]], m);
    for (let x = 6; x <= 13; x += 2) { s.line(x, 10, x - 1.5, 5, 1, m); s.line(x, 10, x - 1.5, 15, 1, m); }
    s.dot(16, 9, [20, 10, 10]);
  },
  key(s, o) {
    const m = mat(o.c, 'bevel');
    s.ring(6, 6, 2, 4.5, m).line(9, 9, 16.5, 16.5, 2.2, m).line(13, 13, 15.5, 10.5, 1.6, m).line(15.5, 15.5, 18, 13, 1.6, m);
    if (o.gem) s.circle(6, 6, 1.4, mat(o.gem, 'glow', { ol: false }));
    s.dot(4, 3, WHITE);
  },
  idol(s, o) {
    s.rect(5, 15, 10, 3, mat(o.c, 'bevel')).ellipse(10, 11, 4.8, 4.8, mat(o.c, 'sphere')).ellipse(10, 5.5, 3.8, 3.6, mat(o.c, 'sphere'));
    if (o.crown) s.poly([[6.5, 3], [7.5, 0.5], [9, 2.5], [10, 0.2], [11, 2.5], [12.5, 0.5], [13.5, 3]], mat(P.gold, 'bevel'));
    const e = o.eye ? ramp(o.eye)[4] : [20, 10, 20];
    s.dot(8, 5, e); s.dot(11, 5, e); s.dot(9, 7, ramp(o.c)[0]); s.dot(10, 7, ramp(o.c)[0]);
  },
  ring(s, o) {
    s.ring(10, 12, 3.6, 6, mat(o.c, 'sphere')).poly([[10, 1.5], [13.5, 5], [10, 8.5], [6.5, 5]], mat(o.gem, 'facet', { k: 4, dith: 0 }));
    s.dot(9, 3, WHITE); s.dot(6, 10, WHITE);
  },
  vase(s, o) {
    const m = mat(o.c, 'cyl');
    s.ellipse(10, 12, 6, 6, m).rect(7.5, 3, 5, 5, m).rect(6.5, 2, 7, 1.6, m).path([[7.5, 4], [4.5, 5], [5, 9]], 1.2, m).path([[12.5, 4], [15.5, 5], [15, 9]], 1.2, m);
    if (o.band) for (let x = 5; x <= 15; x++) s.dot(x, 11 + (x % 2), ramp(o.band)[3]);
    if (o.crack) s.dots([[12, 13], [13, 14], [12, 15], [13, 16]], ramp(o.c)[0]);
    s.dot(7, 9, WHITE);
  },
  blade(s, o) {
    s.poly([[18.5, 1.5], [15, 3], [6.5, 10.5], [9.5, 13.5], [17, 5]], mat(o.c, 'facet', { k: 2, dith: 0.05 }), { cx: 12.5, cy: 7.5, rx: 6, ry: 6 })
      .line(5.5, 9, 11, 14.5, 2.4, mat(o.guard || P.gold, 'bevel')).line(3.5, 16.5, 8, 12, 2.6, mat(o.grip || '#6a4426', 'bevel')).circle(3, 17, 1.6, mat(o.guard || P.gold, 'sphere'));
    s.dots([[16, 3], [14, 5], [12, 7]], ramp(o.c)[4]); s.dot(17, 2, WHITE);
  },
  scroll(s, o) {
    s.rect(4, 4, 12, 12, mat(o.c || '#e8d8a8', 'bevel', { lift: 0.1 })).ellipse(4, 10, 1.6, 7, mat(o.c || '#e8d8a8', 'cyl')).ellipse(16, 10, 1.6, 7, mat(o.c || '#e8d8a8', 'cyl'));
    const ink = ramp(o.ink || '#7a3a1a')[1];
    if (o.map) { s.dots([[7, 7], [8, 8], [9, 8], [10, 9], [11, 10], [7, 13], [8, 13], [9, 12]], ink); s.glyph(GLYPH.x, 10, 9, ramp(P.red)[2]); }
    else if (o.stars) s.dots([[7, 6], [10, 8], [13, 6], [8, 11], [12, 12], [6, 13], [14, 9]], ramp(o.ink)[4]);
    else for (let y = 6; y <= 13; y += 2) for (let x = 6; x <= 14; x++) if ((x * 7 + y * 3) % 5 !== 0) s.dot(x, y, ink);
    if (o.seal) s.circle(10, 15.5, 1.7, mat(P.red, 'sphere'));
  },
  compass(s, o) {
    s.circle(10, 10.5, 7.6, mat(o.c, 'sphere')).circle(10, 10.5, 5.6, mat(o.face || '#e8e0c8', 'flat', { l: 0.65, ol: false }))
      .poly([[10, 5.5], [11.4, 10.5], [10, 15.5], [8.6, 10.5]], mat(o.needle || P.red, 'facet', { k: 2, dith: 0, ol: false })).rect(8.5, 1, 3, 2.2, mat(o.c, 'bevel'));
    if (o.frost) s.dots([[4, 6], [5, 5], [15, 15], [16, 14], [14, 4], [3, 10]], ramp(P.ice)[4]);
    s.dot(6, 7, WHITE);
  },
  lantern(s, o) {
    const m = mat(o.c, 'bevel');
    s.rect(5.5, 5, 9, 11, mat(o.glow, 'glow', { ol: false })).rect(5, 4, 10, 1.6, m).rect(5, 15.5, 10, 2, m).rect(5, 5, 1.4, 11, m).rect(13.6, 5, 1.4, 11, m).rect(9.3, 5, 1.4, 11, m).ring(10, 2.6, 1, 2.2, m);
  },
  orb(s, o) {
    s.circle(10, 10, 7.5, mat(o.c, 'sphere', { dith: 0.1 }));
    if (o.iris) { s.circle(10.5, 10.5, 3.5, mat(o.iris, 'sphere', { ol: false })); s.circle(10.8, 10.8, 1.6, mat(P.black, 'flat', { l: 0, ol: false })); }
    if (o.swirl) for (let t = 0; t < 3 * Math.PI; t += 0.2) { const r = t * 0.75; s.dot(Math.round(9.5 + Math.cos(t) * r), Math.round(9.5 + Math.sin(t) * r), ramp(o.swirl)[3]); }
    if (o.inner) s.circle(10, 10, 2.5, mat(o.inner, 'glow', { ol: false }));
    s.dot(6, 6, WHITE); s.dot(7, 5, WHITE);
  },
  shard(s, o) {
    s.poly(o.pts || [[11, 1.5], [16, 8], [12, 18.5], [5, 14], [6, 6]], mat(o.c, 'facet', { k: 5, dith: 0.05 }));
    if (o.inner) s.circle(10.5, 10, 1.6, mat(o.inner, 'glow', { ol: false }));
    s.dot(9, 5, WHITE);
  },
  mushroom(s, o) {
    s.rect(8, 9, 4, 9, mat(o.stem || '#e8dcc0', 'cyl')).ellipse(10, 9, 8.5, 6, mat(o.c, 'sphere')).erase((x, y) => y > 10 && y < 18.5 && Math.abs(x - 10) > 2.2);
    for (const [x, y] of o.spots || [[6, 6], [12, 5], [14, 8], [9, 8]]) s.dot(x, y, ramp(o.spot || P.white)[4]);
  },
  pod(s, o) {
    s.ellipse(10, 11, 6.5, 7.5, mat(o.c, 'sphere')).line(10, 4, 12, 1, 1.4, mat(P.moss, 'bevel'));
    for (const [x, y] of [[7, 9], [12, 8], [9, 13], [13, 13], [8, 16]]) s.dot(x, y, ramp(o.spot || P.green)[4]);
  },
  wing(s, o) {
    s.ellipse(7, 7, 6, 5, mat(o.c, 'bevel')).ellipse(13.5, 13, 5, 4.5, mat(o.c, 'bevel')).line(4, 15, 16, 4, 1.2, mat(P.black, 'bevel'));
    s.circle(7, 7, 2, mat(o.eye || P.amber, 'sphere', { ol: false })).circle(7, 7, 0.9, mat(P.black, 'flat', { l: 0, ol: false }));
    s.circle(13.5, 13, 1.4, mat(o.eye || P.amber, 'sphere', { ol: false }));
  },
  amber(s, o) {
    s.ellipse(10, 10.5, 7.5, 7, mat(P.amber, 'sphere', { dith: 0.08 }));
    s.dots([[9, 10], [10, 10], [11, 10], [10, 9], [10, 11], [10, 12], [8, 9], [12, 9], [8, 12], [12, 12], [9, 8], [11, 8]], ramp(o.bug || '#3a2010')[1]);
    s.dot(6, 6, WHITE);
  },
  iceblock(s, o) {
    s.rect(3, 3, 14, 14, mat(P.ice, 'facet', { k: 4, dith: 0, table: 0.6 }));
    s.ellipse(10, 10.5, 3, 4, mat(o.inside || '#3a6a2a', 'sphere', { ol: false }));
    s.dots([[8, 6], [12, 6], [7, 9], [13, 9], [7, 12], [13, 12]], ramp(o.inside || '#3a6a2a')[0]);
    s.dot(5, 5, WHITE); s.dot(6, 5, WHITE);
  },
  horn(s, o) {   // curved tusk: banded root bottom-right sweeping up-left to a point
    s.fn(arcIn(14, 7, 9, Math.PI * 0.45, Math.PI * 1.25, 3.4, 0.7), mat(o.c, 'cyl'), { cx: 9, cy: 11, rx: 7, ry: 7 });
    s.rect(12, 15, 4.5, 3.5, mat(o.base || '#8a6a4a', 'bevel'));
    s.dots([[9, 12], [7, 10]], WHITE);
  },
  heart(s, o) {
    s.fn((x, y) => Math.hypot(x - 6.8, y - 7.5) < 4.2 || Math.hypot(x - 13.2, y - 7.5) < 4.2 || (y >= 7.5 && y < 18 && Math.abs(x - 10) < (18 - y) * 0.82), mat(o.c, 'sphere'), { cx: 10, cy: 10, rx: 8, ry: 8 });
    if (o.vein) s.path([[10, 7], [9, 10], [11, 12], [10, 16]], 1, mat(o.vein, 'glow', { ol: false }));
    s.dot(6, 6, WHITE);
  },
  crown(s, o) {
    s.poly([[2.5, 16], [2.5, 6], [6, 10], [10, 3], [14, 10], [17.5, 6], [17.5, 16]], mat(o.c, 'bevel')).rect(2.5, 13, 15, 3, mat(o.c, 'cyl'));
    for (const [x, g] of [[6, o.g1 || P.red], [10, o.g2 || P.blue], [14, o.g1 || P.red]]) s.circle(x, 14.5, 1.2, mat(g, 'sphere', { ol: false }));
    s.dot(10, 3, ramp(o.g2 || P.blue)[4]);
  },
  snowflake(s, o) {
    const m = mat(o.c, 'flat', { l: 0.75 });
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; s.line(10, 10, 10 + Math.cos(a) * 8.5, 10 + Math.sin(a) * 8.5, 1.3, m); s.line(10 + Math.cos(a) * 5, 10 + Math.sin(a) * 5, 10 + Math.cos(a + 0.6) * 7, 10 + Math.sin(a + 0.6) * 7, 1, m); }
    s.circle(10, 10, 1.6, mat(P.white, 'glow', { ol: false }));
  },
  star(s, o) {
    s.poly([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3.4 : 8.6; return [10 + Math.cos(a) * r, 10.8 + Math.sin(a) * r]; }), mat(o.c, 'facet', { k: 5, dith: 0 }), { cx: 10, cy: 10.8, rx: 8.6, ry: 8.6 });
    if (o.core) s.circle(10, 10.5, 1.6, mat(o.core, 'glow', { ol: false }));
  },
  cube(s, o) {
    s.poly([[10, 2], [17, 6], [10, 10], [3, 6]], mat(o.c, 'flat', { l: 0.95 })).poly([[3, 6], [10, 10], [10, 18], [3, 14]], mat(o.c, 'flat', { l: 0.5 })).poly([[17, 6], [10, 10], [10, 18], [17, 14]], mat(o.c, 'flat', { l: 0.2 }));
    if (o.inner) s.poly([[10, 4.5], [13, 6.2], [10, 8], [7, 6.2]], mat(o.inner, 'glow', { ol: false }));
  },
  scale(s, o) {
    const sc = (cx, cy, k) => s.fn((x, y) => ((x - cx) / (5 * k)) ** 2 + ((y - cy) / (6 * k)) ** 2 <= 1 && y > cy - 6 * k + 1, mat(o.c, 'bevel', { lift: 0.05 }), { cx, cy, rx: 5 * k, ry: 6 * k });
    sc(6.5, 7, 0.85); sc(13.5, 7, 0.85); sc(10, 12, 1.15);
    for (let y = 9; y < 17; y++) s.dot(10, y, ramp(o.c)[4]); s.dots([[6, 4], [7, 5], [13, 4], [14, 5]], ramp(o.c)[4]);
  },
  pearl(s, o) {
    s.ellipse(10, 15, 7, 3, mat(o.shell || P.stone, 'bevel')).circle(10, 10, 5.5, mat(o.c, 'sphere', { dith: 0.08 }));
    if (o.inner) s.circle(10, 10, 2, mat(o.inner, 'glow', { ol: false }));
    s.dot(8, 7, WHITE); s.dot(7, 8, WHITE);
  },
  pick(s, o) {
    s.line(4.5, 17, 13, 6, 2, mat('#7a5230', 'bevel')).path([[3, 6], [10, 3], [17.5, 8]], 2.4, mat(o.c, 'bevel'));
    s.dot(9, 3, WHITE);
  },
  lens(s, o) {
    s.ring(8, 8, 4.5, 6.2, mat(o.c, 'bevel')).circle(8, 8, 4.5, mat(o.glass || P.sky, 'sphere', { ol: false, dith: 0.1 })).line(12.5, 12.5, 17.5, 17.5, 2.6, mat('#6a4426', 'bevel'));
    s.dot(6, 6, WHITE);
  },
  skull(s, o) {
    s.circle(10, 8.5, 6.5, mat(o.c || P.bone, 'sphere')).rect(6.5, 12, 7, 5, mat(o.c || P.bone, 'bevel')).erase((x, y) => Math.hypot(x - 7.6, y - 9) < 1.8 || Math.hypot(x - 12.4, y - 9) < 1.8);
    s.dots([[8, 15], [10, 15], [12, 15], [10, 12]], ramp(o.c || P.bone)[0]);
    if (o.eyes) { s.dot(7, 9, ramp(o.eyes)[4]); s.dot(12, 9, ramp(o.eyes)[4]); }
    s.dot(7, 4, WHITE);
  },
  disc(s, o) {
    s.circle(10, 10, 8, mat(o.c, 'bevel'));
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; s.dot(Math.round(9.5 + Math.cos(a) * 6.3), Math.round(9.5 + Math.sin(a) * 6.3), ramp(o.c)[0]); }
    s.circle(10, 10, 3.2, mat(o.center || P.red, 'sphere', { ol: false }));
  },
};

// The 60 finds' looks: [painter, options]. Ids are defined in collect.js and must match.
// Tapered arc stroke: circle centre (cx,cy) radius R from angle a0 to a1, width w0 -> w1 (claws, tusks).
const arcIn = (cx, cy, R, a0, a1, w0, w1) => { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24, a = a0 + (a1 - a0) * t; pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R, w0 + (w1 - w0) * t]); } return (x, y) => pts.some(([px, py, w]) => Math.hypot(x - px, y - py) < w); };
export const FIND_ART = {
  // The Quarry: fossils
  q_ammo: ['ammonite', { c: '#c8a070' }], q_trilo: ['trilobite', { c: '#8a7a68' }], q_fern: ['leaf', { c: '#7a9a4a', frame: '#6a5e52' }],
  q_fish: ['fishbone', { c: '#e0d4b8' }], q_tooth: ['tooth', { c: '#f0e8d0' }], q_claw: ['claw', { c: '#e8dcc0', base: '#b8a888' }],
  // Magma Veins
  m_blade: ['blade', { c: '#4a3a60', guard: '#ff7a2a', grip: '#2a1a1a' }], m_opal: ['gem', { c: '#ff6a2a', cut: 'oval', inner: '#fff07a' }],
  m_pearl: ['pearl', { c: '#ff8a3a', shell: '#4a2a22', inner: '#fff0a0' }], m_scale: ['scale', { c: '#e04a1a' }],
  m_coin: ['coin', { metal: '#e07a2a', glyph: 'flame' }], m_rose: ['star', { c: '#ff4a2a', core: '#fff0a0' }],
  // Crystal Caves
  c_amethyst: ['cluster', { c: '#a060ff' }], c_prism: ['shard', { c: '#c8f4ff', inner: '#ff7ad8' }], c_geode: ['gem', { c: '#5ae0ff', cut: 'hex', k: 6, spark: true }],
  c_sapph: ['gem', { c: '#3a6aff', cut: 'round', inner: '#e8f4ff', spark: true }], c_sing: ['cluster', { c: '#7affd8', rock: '#4a4a7a', spikes: [[10, 1.5, 2.4], [6, 6, 2], [14, 5, 2], [8, 10, 1.6], [12.5, 9, 1.6], [16, 11, 1.4], [4, 11, 1.4]] }],
  c_skull: ['skull', { c: '#c8e8ff', eyes: '#ff7ad8' }],
  // Sunken Ruins
  r_coin: ['coin', { metal: '#e8b830', glyph: 'skull' }], r_idol: ['idol', { c: '#3aa878', crown: true, eye: '#ffd23a' }], r_key: ['key', { c: '#b07a3a', gem: '#7aff5a' }],
  r_map: ['scroll', { map: true }], r_disc: ['disc', { c: '#d8a038', center: '#ff5a2a' }], r_vase: ['vase', { c: '#c0703a', band: '#2a2018', crack: true }],
  // Frozen Abyss
  f_beetle: ['iceblock', { inside: '#3a8a4a' }], f_tusk: ['horn', { c: '#ece4d0' }], f_rose: ['gem', { c: '#bfe8ff', cut: 'heart', inner: '#ffffff' }],
  f_flake: ['snowflake', { c: '#dff6ff' }], f_compass: ['compass', { c: '#8aa8c0', frost: true }], f_yeti: ['claw', { c: '#e0f0ff', base: '#a0b8c8' }],
  // Fungal Hollows
  h_shroom: ['mushroom', { c: '#c050ff', spot: '#f0e0ff' }], h_pod: ['pod', { c: '#6a8a2a', spot: '#d0ff6a' }], h_ring: ['ring', { c: '#8a6a4a', gem: '#b8ff5a' }],
  h_moth: ['wing', { c: '#b89ad8', eye: '#ffb020' }], h_heart: ['heart', { c: '#8a3aa0', vein: '#d0ff6a' }], h_amber: ['amber', { bug: '#3a2010' }],
  // The Void Seam
  v_eye: ['orb', { c: '#3a1a6a', iris: '#c07aff' }], v_star: ['star', { c: '#3a2a5a', core: '#c07aff' }], v_coin: ['coin', { metal: '#6a5aa0', glyph: 'eye' }],
  v_key: ['key', { c: '#6a4ab0', gem: '#ff7ad8' }], v_chart: ['scroll', { c: '#2a2440', stars: true, ink: '#c0a0ff' }], v_cube: ['cube', { c: '#8a6aff', inner: '#f0e0ff' }],
  // Warden Trophies (from Wardens, any stratum)
  w_heart: ['heart', { c: '#7a7268', vein: '#ff3a2a' }], w_core: ['orb', { c: '#a02a0a', inner: '#ffd040', swirl: '#ff7a1a' }], w_eye: ['orb', { c: '#c8e8ff', iris: '#3a7aff' }],
  w_crown: ['crown', { c: '#e0b040', g1: '#ff3a3a', g2: '#3ad8ff' }], w_horn: ['horn', { c: '#8ad8ff' }], w_spore: ['mushroom', { c: '#8aff3a', stem: '#c8e8a0', spot: '#204010' }],
  // Cartographer's Kit (elite walls and caches)
  k_compass: ['compass', { c: '#c08a3a' }], k_lantern: ['lantern', { c: '#5a4a3a', glow: '#ffd060' }], k_lens: ['lens', { c: '#c0a060' }],
  k_pick: ['pick', { c: '#b8c4d4' }], k_journal: ['scroll', { c: '#c8b088', seal: true }], k_chart: ['scroll', { c: '#d8c8a0', map: true, ink: '#3a5a8a' }],
  // Abyssal Coins (deep cycles, layer 71+)
  d_eld: ['coin', { metal: '#c8d0dc', glyph: 'crown' }], d_sun: ['coin', { metal: '#ffcc40', glyph: 'sun' }], d_moon: ['coin', { metal: '#a8b8e8', glyph: 'moon', chip: true }],
  d_rune: ['coin', { metal: '#4ac08a', glyph: 'rune' }], d_null: ['coin', { metal: '#4a4060', glyph: 'x', hole: true }], d_star: ['coin', { metal: '#ff6a9a', glyph: 'star' }],
  // Relic Gems (rare drops anywhere past layer 20)
  g_ruby: ['gem', { c: '#ff2a3a', cut: 'pear', spark: true }], g_emerald: ['gem', { c: '#2ae07a', cut: 'square' }], g_topaz: ['gem', { c: '#ffb020', cut: 'marquise' }],
  g_dia: ['gem', { c: '#e8f4ff', cut: 'trillion', spark: true }], g_onyx: ['gem', { c: '#4a3a5a', cut: 'round', inner: '#ff3a8a' }], g_star: ['gem', { c: '#ff7ad8', cut: 'star', spark: true }],
};
export function findCanvas(id) {
  const key = 'f:' + id; if (iconCache.has(key)) return iconCache.get(key);
  const a = FIND_ART[id]; const s = new Spr();
  if (a) F[a[0]](s, a[1]); else s.circle(10, 10, 6, mat('#888888', 'sphere'));
  const c = s.canvas(); iconCache.set(key, c); return c;
}
// Missing finds show as a dark silhouette
export function silhouetteCanvas(id) {
  const key = 's:' + id; if (iconCache.has(key)) return iconCache.get(key);
  const src = findCanvas(id), n = src.width, c = document.createElement('canvas'); c.width = c.height = n;
  const d = src.getContext('2d').getImageData(0, 0, n, n), o = c.getContext('2d').createImageData(n, n);
  for (let i = 0; i < n * n; i++) if (d.data[i * 4 + 3]) { const lum = (d.data[i * 4] + d.data[i * 4 + 1] + d.data[i * 4 + 2]) / 3; const v = lum < 45 ? 26 : 52; o.data.set([v, v - 4, v + 10, 255], i * 4); }
  c.getContext('2d').putImageData(o, 0, 0); iconCache.set(key, c); return c;
}

// ---------------------------------------------------------------- BOOSTS: brews, charges and tonics
const BOTTLE = {
  flask(s, liq, glass) {   // round flask
    s.ellipse(10, 13, 6.5, 6, mat(glass, 'sphere', { dith: 0.1 })).rect(8, 2.5, 4, 6, mat(glass, 'cyl')).rect(7.2, 1, 5.6, 2.2, mat('#8a5a2a', 'bevel'))
      .ellipse(10, 14, 5.4, 4.6, mat(liq, 'sphere', { ol: false, dith: 0.12, lift: 0.1 }));
  },
  vial(s, liq, glass) {    // tall vial
    s.rect(6, 4, 8, 14.5, mat(glass, 'cyl')).rect(5.5, 1.5, 9, 2.6, mat('#b8c4d4', 'bevel')).rect(6.8, 7.5, 6.4, 10.3, mat(liq, 'cyl', { ol: false, lift: 0.08 }));
  },
  square(s, liq, glass) {  // square tonic bottle
    s.rect(4, 7, 12, 11.5, mat(glass, 'bevel')).rect(8, 3, 4, 4.5, mat(glass, 'cyl')).rect(7.5, 1, 5, 2.4, mat('#3a2a2a', 'bevel')).rect(5, 10, 10, 7.8, mat(liq, 'bevel', { ol: false, lift: 0.08 }));
  },
  cell(s, liq) {           // energy cell / charge
    s.rect(4.5, 3.5, 11, 15, mat('#5a6070', 'bevel')).rect(7.5, 1.5, 5, 2.4, mat('#b8c4d4', 'bevel')).rect(6, 5.5, 8, 11, mat(liq, 'glow', { ol: false, dith: 0.15 }));
  },
};
export const BOOST_ART = {
  orerush: ['flask', '#ff9a2a', 'pick'], overclock: ['cell', '#ffe04a', 'bolt'], lucky: ['flask', '#4ae05a', 'clover'], magnet: ['cell', '#ff4a6a', 'magnet'],
  golden: ['square', '#ffcc30', 'coin'], frenzy: ['flask', '#ff3a3a', 'flame'], bane: ['vial', '#b050ff', 'skull'], dust: ['square', '#d8c8a8', 'swirl'],
  xp: ['vial', '#4ac8ff', 'up'], eagle: ['vial', '#ff8ad8', 'eye'], keg: ['square', '#ff7a1a', 'bomb'], mule: ['cell', '#8ad8ff', 'hammer'],
};
export function boostCanvas(id) {
  const key = 'b:' + id; if (iconCache.has(key)) return iconCache.get(key);
  const [shape, liq, gl] = BOOST_ART[id] || ['flask', '#aaaaaa', 'x']; const s = new Spr();
  BOTTLE[shape](s, liq, '#cfeaff');
  const g = GLYPH[gl], w = g[0].length, h = g.length, lr = ramp(liq);
  const cy = shape === 'flask' ? 14 : shape === 'vial' ? 12.5 : shape === 'square' ? 13.5 : 11;
  s.glyph(g, Math.round(10 - w / 2), Math.round(cy - h / 2), shape === 'cell' ? [40, 30, 50] : [255, 252, 236], shape === 'cell' ? null : lr[0]);
  s.dot(shape === 'vial' ? 7 : 6, shape === 'flask' ? 9 : 5, WHITE);
  const c = s.canvas(); iconCache.set(key, c); return c;
}

// ---------------------------------------------------------------- data URLs + <img> helpers
const urls = new Map();
export function urlOf(key, make) { if (urls.has(key)) return urls.get(key); const c = make(); const u = c ? c.toDataURL() : ''; urls.set(key, u); return u; }
export const gearURL = (slot, rar, v, gem) => urlOf(`g:${slot}:${rar}:${v}:${gem}`, () => gearCanvas(slot, rar, v, gem));
export const findURL = id => urlOf('f:' + id, () => findCanvas(id));
export const silURL = id => urlOf('s:' + id, () => silhouetteCanvas(id));
export const boostURL = id => urlOf('b:' + id, () => boostCanvas(id));
export const img = (src, size, cls = '') => `<img class="pxi ${cls}" src="${src}" width="${size}" height="${size}" alt="" draggable="false">`;
