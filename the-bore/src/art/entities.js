// Pixel-art skins for the moving 3D entities: collector drones, Crawler turrets, the Vault Gremlin,
// the meteor, and the four companions (Sparky, Mole, Magpie, Hauler). Each part is a tiny box
// (or cylinder / cone / ico) whose faces get their own hand-painted canvas, so the low-poly
// silhouettes read like PS1-era models: panel lines, rivets, hazard stripes, faces with eyes.
// Self-lit pixels (lamps, eyes, magma veins) go into a glow map (ps1.addGlow) so they stay lit
// in the dark. Every canvas/texture is generated once and cached; materials that code animates
// (pod colour, Sparky core colour, glow opacity) are created per instance from cached textures.
import * as THREE from 'three';
import { lambert, basic, canvasTex, addGlow } from '../ps1.js';
import { hueRamp, drawText } from './world.js';
import { rng, blit } from './px.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ helpers
const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const css = (c) => typeof c === 'string' ? c : Array.isArray(c) ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : '#' + c.toString(16).padStart(6, '0');
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const ramp = (hex, opt) => hueRamp(hex, 7, 3, opt).map(css);

// Palettes shared by every entity, kept close to the camp's: dark iron, brass, amber lamps.
const IRON = ramp(0x4e5862, { up: 0.07 });       // gunmetal plates
const DIRON = ramp(0x2e3036, { up: 0.06 });      // dark iron / rubber
const BRASS = ramp(0x8a7040, { up: 0.08 });      // turret armour
const AMB = ['#3a1a04', '#7a3a08', '#c8661a', '#ffb347', '#ffd890', '#fff4d8'];
const HAZ_A = '#d9a21e', HAZ_B = '#1a1612';

// Tiny pixel painter on a canvas.
class P {
  constructor(w, h, seed = 1) {
    this.w = w; this.h = h; this.cv = document.createElement('canvas'); this.cv.width = w; this.cv.height = h;
    this.g = this.cv.getContext('2d'); this.R = rng(seed * 7919 + w * 31 + h);
  }
  r(x, y, w, h, c) { if (c == null) return this; this.g.fillStyle = css(c); this.g.fillRect(x, y, w, h); return this; }
  p(x, y, c) { return this.r(x, y, 1, 1, c); }
  hl(x, y, w, c) { return this.r(x, y, w, 1, c); }
  vl(x, y, h, c) { return this.r(x, y, 1, h, c); }
  // ramp fill with a little per-pixel noise (+-1 step)
  fill(x, y, w, h, rp, base, spread = 0.3) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const n = this.R(); let k = base; if (n < spread / 2) k--; else if (n > 1 - spread / 2) k++;
      this.p(x + i, y + j, rp[Math.max(0, Math.min(rp.length - 1, k))]);
    }
    return this;
  }
  // vertical gradient through ramp indices a..b using Bayer dithering
  grad(x, y, w, h, rp, a, b) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const t = h > 1 ? j / (h - 1) : 0, v = a + (b - a) * t, k = Math.floor(v) + (v - Math.floor(v) > bayer(x + i, y + j) ? 1 : 0);
      this.p(x + i, y + j, rp[Math.max(0, Math.min(rp.length - 1, k))]);
    }
    return this;
  }
  bevel(x, y, w, h, hi, lo) { this.hl(x, y, w, hi).vl(x, y, h, hi); this.hl(x, y + h - 1, w, lo).vl(x + w - 1, y, h, lo); return this; }
  // inset panel: dark seam around a lit-top plate
  panel(x, y, w, h, rp, base = 3) { this.r(x, y, w, h, rp[0]); this.fill(x + 1, y + 1, w - 2, h - 2, rp, base, 0.25); this.hl(x + 1, y + 1, w - 2, rp[base + 2]).vl(x + 1, y + 1, h - 2, rp[base + 1]); this.hl(x + 1, y + h - 2, w - 2, rp[base - 1]); return this; }
  rivet(x, y, rp) { this.p(x, y, rp[6]).p(x + 1, y, rp[4]).p(x, y + 1, rp[4]).p(x + 1, y + 1, rp[2]).p(x + 1, y + 2, rp[0]).p(x + 2, y + 1, rp[0]); return this; }
  dot(x, y, rp) { this.p(x, y, rp[5]).p(x + 1, y + 1, rp[0]); return this; }
  hazard(x, y, w, h, per = 3, a = HAZ_A, b = HAZ_B) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, ((x + i + y + j) % (per * 2)) < per ? a : b); return this; }
  slots(x, y, w, n, step, dark, lit) { for (let k = 0; k < n; k++) { this.hl(x, y + k * step, w, dark); if (lit) this.hl(x, y + k * step + 1, w, lit); } return this; }
  text(t, x, y, c, sh) { drawText(this.g, t, x, y, c, 1, sh); return this; }
  // light the outer edge (top/left lit, bottom/right shadow) of the whole face
  edge(hi, lo) { return this.bevel(0, 0, this.w, this.h, hi, lo); }
  // paint grime: darken random pixels in the lower part
  grime(rp, k, amt = 0.08, fromY = 0) { for (let j = fromY; j < this.h; j++) for (let i = 0; i < this.w; i++) if (this.R() < amt * (j / this.h)) this.p(i, j, rp[k]); return this; }
}
const glowP = (w, h) => { const p = new P(w, h); p.r(0, 0, w, h, '#000'); return p; };

// textures + materials (cached)
const tex = (key, make) => memo('t|' + key, () => canvasTex(make(), false));
// a lambert material whose map is painted by `make()`; optional glow painter returns a canvas
function lam(key, make, glow, k = 1, extra = {}) {
  return memo('m|' + key, () => {
    const m = lambert({ color: 0xffffff, map: tex(key, make), ...extra });
    if (glow) addGlow(m, tex(key + '#g', glow), k);
    return m;
  });
}
function bas(key, make, extra = {}) { return memo('b|' + key, () => basic({ color: 0xffffff, map: tex(key, make), ...extra })); }
// 6-material array in BoxGeometry face order: +x, -x, +y, -y, +z, -z
const six = (px, nx, py, ny, pz, nz) => [px, nx, py, ny, pz, nz];

// Pixel-dithered radial glow for sprites (additive, crisp pixels instead of a translucent sphere).
export function glowCanvas(hex, size = 32, k = 1) {
  return memo(`glowc|${hex}|${size}|${k}`, () => {
    const p = new P(size, size), rp = hueRamp(hex, 7, 3).map(css), c = (size - 1) / 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / (size / 2); if (d >= 1) continue;
      const a = Math.pow(1 - d, 2.4) * k;   // 0..1 coverage
      if (a < bayer(x, y) * 0.75 + 0.02) continue;
      p.p(x, y, rp[Math.min(6, 2 + Math.floor(a * 6))]);
    }
    return p.cv;
  });
}
export function glowSprite(hex, scale, opacity = 0.5) {
  const t = tex('glows|' + hex, () => glowCanvas(hex, 32));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: 0xffffff, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
  s.scale.setScalar(scale); return s;
}

const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; };
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// ================================================================== DRONE
// Collector drone: gunmetal hull with hazard band and headlamps, sensor dome, four arms to motor
// pods with blurred rotor discs, an amber lens underneath and a cargo canister on a tether.
const dHullTop = () => { const p = new P(30, 30, 3);
  p.fill(0, 0, 30, 30, IRON, 3, 0.25);
  p.r(0, 14, 30, 2, IRON[1]).r(14, 0, 2, 30, IRON[1]);                 // cross seams
  for (const [x, y] of [[2, 2], [17, 2], [2, 17], [17, 17]]) p.panel(x, y, 11, 11, IRON, 3);
  p.hazard(1, 24, 28, 4, 2).hl(1, 23, 28, IRON[0]).hl(1, 28, 28, IRON[0]); // front (+z) hazard band
  for (const [x, y] of [[3, 3], [25, 3], [3, 19], [25, 19]]) p.rivet(x, y, IRON);
  p.r(9, 9, 12, 12, IRON[0]);                                          // dome socket
  p.edge(IRON[5], IRON[0]);
  return p.cv; };
const dHullSide = (front) => () => { const p = new P(30, 8, front ? 5 : 6);
  p.fill(0, 0, 30, 8, IRON, 2, 0.25); p.hl(0, 0, 30, IRON[5]).hl(0, 1, 30, IRON[4]).hl(0, 7, 30, IRON[0]);
  if (front) { for (const x of [4, 22]) { p.r(x - 1, 2, 6, 4, DIRON[0]).r(x, 3, 4, 2, AMB[3]).p(x, 3, AMB[5]).p(x + 3, 4, AMB[2]); } p.hazard(11, 3, 8, 3, 2); }
  else { p.slots(5, 3, 20, 2, 2, IRON[0], IRON[1]); p.rivet(1, 3, IRON).rivet(26, 3, IRON); p.r(13, 3, 4, 2, '#5a0c08').p(14, 3, '#ff4a2a'); }
  return p.cv; };
const dHullSideG = (front) => () => { const p = glowP(30, 8); if (front) for (const x of [4, 22]) p.r(x, 3, 4, 2, AMB[3]).p(x, 3, AMB[5]); else p.p(14, 3, '#ff4a2a').p(15, 3, '#a02010'); return p.cv; };
const dHullBot = () => { const p = new P(30, 30, 9);
  p.fill(0, 0, 30, 30, DIRON, 3, 0.3); p.r(0, 14, 30, 2, DIRON[1]).r(14, 0, 2, 30, DIRON[1]);
  for (let a = 0; a < 40; a++) { const t = a / 40 * Math.PI * 2; p.p(Math.round(14.5 + Math.cos(t) * 9), Math.round(14.5 + Math.sin(t) * 9), a % 2 ? DIRON[5] : DIRON[0]); }
  for (const [x, y] of [[2, 2], [25, 2], [2, 25], [25, 25]]) p.rivet(x, y, DIRON);
  p.edge(DIRON[4], DIRON[0]); return p.cv; };
const dDomeTop = () => { const p = new P(14, 14, 4);
  const G = ['#06090c', '#0c1a22', '#163444', '#245a6a', '#4a9aa8', '#bff4ff'];
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) { const d = Math.hypot(x - 5, y - 5) / 9; p.p(x, y, G[Math.max(0, Math.min(3, 3 - Math.floor(d * 3 + bayer(x, y))))]); }
  p.r(3, 3, 3, 1, G[4]).r(3, 4, 1, 2, G[4]).p(4, 4, G[5]).p(9, 10, G[3]);
  p.edge(IRON[5], IRON[0]); return p.cv; };
const dDomeSide = () => { const p = new P(14, 4, 2); p.fill(0, 0, 14, 4, IRON, 3); p.hl(0, 0, 14, IRON[5]).hl(0, 3, 14, IRON[0]); p.p(3, 1, AMB[3]).p(10, 1, '#5fd06a'); return p.cv; };
const ironStrip = () => { const p = new P(16, 4, 8); p.fill(0, 0, 16, 4, IRON, 2); p.hl(0, 0, 16, IRON[4]).hl(0, 3, 16, IRON[0]); p.p(3, 1, IRON[6]).p(12, 1, IRON[6]); return p.cv; };
const darkStrip = () => { const p = new P(16, 6, 9); p.fill(0, 0, 16, 6, DIRON, 3); p.hl(0, 0, 16, DIRON[5]).hl(0, 5, 16, DIRON[0]); p.hazard(0, 2, 16, 2, 2); return p.cv; };
const rotorDisc = () => { const S = 32, p = new P(S, S, 11), c = 15.5;
  // two blade silhouettes plus a dithered motion smear: reads as a spinning prop when it turns
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - c, dy = y - c, d = Math.hypot(dx, dy); if (d > 15.5) continue;
    const ang = Math.atan2(dy, dx), blade = Math.abs(Math.sin(ang)) * d < 1.7, smear = Math.abs(Math.sin(ang - 0.35)) * d < 4 + d * 0.25;
    if (d < 2.5) p.p(x, y, d < 1.4 ? IRON[5] : IRON[2]);
    else if (blade) p.p(x, y, d > 13.5 ? HAZ_A : DIRON[d > 6 ? 3 : 2]);
    else if (d > 14.5 && (x + y) % 2) p.p(x, y, DIRON[4]);
    else if (smear && bayer(x, y) < 0.3 - d / 80) p.p(x, y, DIRON[3]);
  }
  return p.cv; };
const dLensBot = () => { const p = new P(12, 12, 1);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) { const d = Math.hypot(x - 5.5, y - 5.5); p.p(x, y, d > 5.6 ? DIRON[1] : d > 4.4 ? DIRON[3] : d > 3.2 ? AMB[2] : d > 1.6 ? AMB[3] : AMB[4]); }
  p.r(3, 3, 2, 2, AMB[5]).p(8, 8, AMB[1]); return p.cv; };
const dLensSide = () => { const p = new P(12, 4, 2); p.fill(0, 0, 12, 4, DIRON, 2); p.hl(0, 0, 12, DIRON[4]); p.hl(2, 2, 8, AMB[2]).hl(3, 2, 6, AMB[3]); return p.cv; };
const podFace = () => { const p = new P(12, 12, 4);
  // neutral pale canister: takes the colour of whatever it carries (material colour is tinted)
  const W = ['#3a3a3a', '#6a6a6a', '#9a9a9a', '#c8c8c8', '#e8e8e8', '#ffffff', '#ffffff'];
  p.fill(0, 0, 12, 12, W, 3, 0.2); p.edge(W[5], W[0]); p.r(0, 3, 12, 1, W[1]).r(0, 8, 12, 1, W[1]); p.hl(1, 4, 10, W[5]); p.r(4, 5, 4, 2, W[2]).hl(4, 5, 4, W[4]);
  for (const [x, y] of [[1, 1], [9, 1], [1, 9], [9, 9]]) p.p(x, y, W[6]).p(x + 1, y + 1, W[1]);
  return p.cv; };

export function makeDroneModel() {
  const g = new THREE.Group();
  const top = lam('d.top', dHullTop), bot = lam('d.bot', dHullBot);
  const sideF = lam('d.sf', dHullSide(true), dHullSideG(true), 1.2), sideB = lam('d.sb', dHullSide(false), dHullSideG(false), 1.2), side = lam('d.ss', dHullSide(false), dHullSideG(false), 1.2);
  mesh(BOX(0.62, 0.16, 0.62), six(side, side, top, bot, sideF, sideB), 0, 0, 0, g);
  const dome = lam('d.dt', dDomeTop, () => { const q = glowP(14, 14); q.p(4, 4, '#3a8a9a'); return q.cv; }, 1), dside = lam('d.ds', dDomeSide);
  mesh(BOX(0.3, 0.07, 0.3), six(dside, dside, dome, dside, dside, dside), 0, 0.115, 0, g);
  const arm = lam('d.arm', ironStrip), nac = lam('d.nac', darkStrip);
  const rotors = [], disc = memo('g.rotor', () => new THREE.CircleGeometry(0.27, 10).rotateX(-Math.PI / 2));
  const rmat = memo('m.rotor', () => lambert({ color: 0xffffff, map: tex('d.rotor', rotorDisc), alphaTest: 0.5, side: THREE.DoubleSide }));
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
    const a = mesh(BOX(0.42, 0.05, 0.07), arm, x * 0.62, 0.03, z * 0.62, g); a.rotation.y = Math.atan2(-z, x);
    mesh(memo('g.nac', () => new THREE.CylinderGeometry(0.07, 0.085, 0.12, 6)), nac, x, 0.06, z, g);
    const r = mesh(disc, rmat, x, 0.14, z, g); r.rotation.y = Math.random() * 6; rotors.push(r);
    mesh(memo('g.blade', () => BOX(0.5, 0.015, 0.05)), nac, 0, 0.005, 0, r);   // solid blade: side silhouette, spins with the disc
  }
  const lens = bas('d.lens', dLensBot), lside = bas('d.lside', dLensSide);
  const eye = mesh(BOX(0.24, 0.07, 0.24), six(lside, lside, lside, lens, lside, lside), 0, -0.11, 0, g);
  const pod = mesh(BOX(0.25, 0.25, 0.25), basic({ color: 0xff9a2e, map: tex('d.pod', podFace) }), 0, -0.35, 0, g); pod.visible = false;
  mesh(BOX(0.03, 0.12, 0.03), lam('d.teth', darkStrip), 0, 0.18, 0, pod);
  return { g, rotors, pod, eye };
}

// ================================================================== CRAWLER TURRET
// Crawler turret: a squat narrow-gauge rail cart on four spoked wheels, with headlamps, a hazard
// bumper, an ammo hopper full of balls on the back deck and a brass armoured turret head (hatch,
// vents, ribbed barrel, muzzle brake) on a slewing ring. Every face is a tile in ONE pixel atlas,
// so a crawler is 4 draw calls: chassis, head (slews), front axle and rear axle (both spin).
const tRing = () => { const p = new P(32, 5, 5); p.fill(0, 0, 32, 5, BRASS, 1, 0.3); p.hl(0, 0, 32, BRASS[4]).hl(0, 4, 32, BRASS[0]); for (let x = 0; x < 32; x += 4) p.r(x, 2, 2, 1, BRASS[0]).p(x, 1, BRASS[3]); return p.cv; };
const tHeadSide = (scopeSide) => () => { const p = new P(32, 18, scopeSide ? 7 : 8);
  p.fill(0, 0, 32, 18, BRASS, 3, 0.3);
  // angled front armour line (front = canvas side toward -z)
  const front = scopeSide ? 31 : 0, dir = scopeSide ? -1 : 1;    // +x face: canvas left = +z(back); -x face: canvas left = -z(front)
  for (let y = 0; y < 18; y++) { const x = front + dir * (7 - Math.floor(y / 3)); p.p(x, y, BRASS[0]).p(x - dir, y, BRASS[5]); }
  p.hl(0, 0, 32, BRASS[6]).hl(0, 1, 32, BRASS[5]).hl(0, 17, 32, BRASS[0]).hl(0, 16, 32, BRASS[1]);
  const vx = scopeSide ? 6 : 14; p.r(vx - 1, 5, 12, 8, BRASS[0]); p.slots(vx, 6, 10, 3, 2, DIRON[0], BRASS[2]);
  for (const x of [scopeSide ? 1 : 27, scopeSide ? 19 : 9]) { p.rivet(x, 3, BRASS).rivet(x, 12, BRASS); }
  p.grime(BRASS, 1, 0.1, 6);
  return p.cv; };
const tHeadTop = () => { const p = new P(24, 32, 10);
  p.fill(0, 0, 24, 32, BRASS, 3, 0.3);
  p.hazard(1, 27, 22, 4, 2).hl(1, 26, 22, BRASS[0]);  // canvas bottom = +z (back); front (-z) is canvas top
  p.panel(5, 9, 14, 13, BRASS, 3); p.r(10, 14, 4, 2, DIRON[1]).hl(10, 14, 4, BRASS[6]);   // hatch + handle
  p.r(2, 1, 20, 5, BRASS[0]); p.slots(3, 2, 18, 2, 2, DIRON[0], BRASS[1]);                 // front vents
  for (const [x, y] of [[1, 8], [20, 8], [1, 22], [20, 22]]) p.rivet(x, y, BRASS);
  p.edge(BRASS[6], BRASS[0]); return p.cv; };
const tHeadFront = () => { const p = new P(24, 18, 12);
  p.fill(0, 0, 24, 18, BRASS, 2, 0.3); p.edge(BRASS[5], BRASS[0]);
  p.r(7, 5, 10, 9, BRASS[0]).r(8, 6, 8, 7, DIRON[1]).r(9, 7, 6, 5, DIRON[0]);   // barrel mantlet
  for (let y = 0; y < 4; y++) { p.hl(1 + y, 3 + y * 3, 3, HAZ_A).hl(20 - y, 3 + y * 3, 3, HAZ_A); }
  p.rivet(2, 14, BRASS).rivet(19, 14, BRASS); return p.cv; };
const tHeadBack = () => { const p = new P(24, 18, 14);
  p.fill(0, 0, 24, 18, BRASS, 2, 0.3); p.edge(BRASS[5], BRASS[0]);
  p.r(3, 9, 18, 7, DIRON[0]); for (let x = 4; x < 20; x += 2) p.vl(x, 10, 5, DIRON[3]);     // radiator grille
  p.r(5, 1, 14, 6, DIRON[0]); p.r(6, 2, 12, 4, AMB[2]); p.hl(6, 3, 12, AMB[3]).hl(7, 3, 10, AMB[4]).hl(8, 3, 3, AMB[5]);   // amber ready window
  p.rivet(1, 1, BRASS).rivet(20, 1, BRASS); return p.cv; };
const tHeadBackG = () => { const p = glowP(24, 18); p.r(6, 2, 12, 4, AMB[2]); p.hl(6, 3, 12, AMB[3]).hl(7, 3, 10, AMB[4]).hl(8, 3, 3, AMB[5]); return p.cv; };
const tBarrel = () => { const p = new P(8, 32, 15);
  p.fill(0, 0, 8, 32, DIRON, 3, 0.3); p.vl(0, 0, 32, DIRON[5]).vl(1, 0, 32, DIRON[4]).vl(7, 0, 32, DIRON[0]);
  for (let y = 4; y < 30; y += 5) p.hl(0, y, 8, DIRON[0]).hl(0, y + 1, 8, DIRON[5]);  // cooling rings
  return p.cv; };
const tBarrelX = () => { const p = new P(32, 8, 16);
  p.fill(0, 0, 32, 8, DIRON, 3, 0.3); p.hl(0, 0, 32, DIRON[5]).hl(0, 1, 32, DIRON[4]).hl(0, 7, 32, DIRON[0]);
  for (let x = 4; x < 30; x += 5) p.vl(x, 0, 8, DIRON[0]).vl(x + 1, 0, 8, DIRON[5]);
  return p.cv; };
const tMuzzle = () => { const p = new P(10, 6, 2); p.fill(0, 0, 10, 6, DIRON, 2); p.hl(0, 0, 10, DIRON[5]).hl(0, 5, 10, DIRON[0]); p.r(2, 2, 2, 2, '#050505').r(6, 2, 2, 2, '#050505'); return p.cv; };
const tBore = () => { const p = new P(10, 10, 3); p.fill(0, 0, 10, 10, DIRON, 2); p.edge(DIRON[5], DIRON[0]); p.r(3, 3, 4, 4, '#050505').p(3, 3, DIRON[1]); p.hl(3, 2, 4, DIRON[0]); return p.cv; };
// chassis: gunmetal side plates with a hazard skirt, louvres, rivets and a brass serial plate
const cSide = () => { const p = new P(48, 14, 31);
  p.fill(0, 0, 48, 14, IRON, 3, 0.3); p.hl(0, 0, 48, IRON[6]).hl(0, 1, 48, IRON[5]).hl(0, 13, 48, IRON[0]);
  p.hazard(0, 9, 48, 3, 2).hl(0, 8, 48, IRON[0]).hl(0, 12, 48, DIRON[1]);
  for (const x of [2, 15, 31, 44]) p.rivet(x, 3, IRON);
  p.slots(6, 3, 7, 3, 2, IRON[0], IRON[2]);
  p.r(20, 3, 9, 5, BRASS[1]).bevel(20, 3, 9, 5, BRASS[5], BRASS[0]); p.hl(22, 5, 5, BRASS[0]);
  p.r(35, 3, 6, 4, DIRON[0]).p(36, 4, '#5fd06a').p(38, 4, AMB[3]);
  p.grime(DIRON, 2, 0.1, 6); return p.cv; };
const cTop = () => { const p = new P(24, 36, 32);
  p.fill(0, 0, 24, 36, IRON, 3, 0.25);
  p.hazard(0, 0, 24, 3, 2).hl(0, 3, 24, IRON[0]);                   // canvas top = front (-z): hazard lip
  p.panel(2, 5, 20, 11, IRON, 3); p.panel(2, 18, 20, 15, IRON, 2);  // deck hatches
  for (let x = 4; x < 21; x += 3) p.p(x, 25, IRON[0]).p(x + 1, 26, IRON[5]);   // tread-plate diamonds
  for (const [x, y] of [[1, 4], [21, 4], [1, 33], [21, 33]]) p.rivet(x, y, IRON);
  p.edge(IRON[6], IRON[0]); return p.cv; };
const cFront = () => { const p = new P(24, 10, 33);
  p.fill(0, 0, 24, 10, DIRON, 3, 0.25); p.edge(DIRON[5], DIRON[0]);
  for (const x of [2, 17]) { p.r(x - 1, 2, 7, 6, IRON[1]).r(x, 3, 5, 4, AMB[3]).r(x + 1, 3, 2, 2, AMB[5]).p(x + 4, 6, AMB[2]); }   // headlamps
  p.slots(9, 2, 6, 3, 2, '#08080a', DIRON[2]);                       // radiator
  return p.cv; };
const cFrontG = () => { const p = glowP(24, 10); for (const x of [2, 17]) p.r(x, 3, 5, 4, AMB[3]).r(x + 1, 3, 2, 2, AMB[5]); return p.cv; };
const cBack = () => { const p = new P(24, 10, 34);
  p.fill(0, 0, 24, 10, IRON, 2, 0.25); p.edge(IRON[5], IRON[0]);
  p.hazard(1, 6, 22, 3, 2); p.r(1, 2, 4, 3, '#5a0c08').p(2, 3, '#ff4a2a').r(19, 2, 4, 3, '#5a0c08').p(20, 3, '#ff4a2a');   // tail lamps
  p.r(9, 1, 6, 4, DIRON[0]).r(10, 2, 4, 2, DIRON[3]);                // tow hook plate
  return p.cv; };
const cBackG = () => { const p = glowP(24, 10); p.p(2, 3, '#ff4a2a').p(3, 3, '#a02010').p(20, 3, '#ff4a2a').p(21, 3, '#a02010'); return p.cv; };
const cTread = () => { const p = new P(32, 6, 35);
  p.fill(0, 0, 32, 6, DIRON, 2, 0.3); p.hl(0, 0, 32, DIRON[4]).hl(0, 5, 32, DIRON[0]);
  for (let x = 0; x < 32; x += 4) p.r(x, 1, 2, 4, DIRON[0]).vl(x + 2, 1, 4, DIRON[5]);   // flange lugs: show the roll
  return p.cv; };
const cHub = () => { const S = 16, p = new P(S, S, 36), c = 7.5;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - c, y - c); if (d > 8) { p.p(x, y, DIRON[0]); continue; }
    const a = Math.atan2(y - c, x - c), spoke = d > 2 && Math.abs(Math.sin(a * 2)) * d < 1.2;
    p.p(x, y, d > 6.4 ? (d > 7.3 ? DIRON[0] : DIRON[2]) : d < 2.4 ? BRASS[d < 1.2 ? 6 : 3] : spoke ? IRON[5] : DIRON[1]);
  }
  p.r(10, 3, 2, 2, HAZ_A);   // a painted index mark on the rim: you can see it turn
  return p.cv; };
const cHopSide = () => { const p = new P(16, 10, 37);
  p.fill(0, 0, 16, 10, BRASS, 2, 0.3); p.edge(BRASS[5], BRASS[0]); p.hazard(1, 6, 14, 3, 2);
  p.rivet(1, 1, BRASS).rivet(12, 1, BRASS); return p.cv; };
const cHopTop = () => { const p = new P(16, 12, 38);
  p.r(0, 0, 16, 12, BRASS[0]).r(1, 1, 14, 10, '#0a0806');
  for (const [x, y] of [[2, 2], [7, 2], [12, 2], [4, 6], [9, 6], [2, 9], [12, 8]]) p.r(x, y, 3, 3, IRON[3]).p(x, y, IRON[6]).p(x + 2, y + 2, IRON[1]);   // balls
  return p.cv; };
const cDark = () => { const p = new P(8, 8, 39); p.fill(0, 0, 8, 8, DIRON, 2, 0.3); return p.cv; };
const cBump = () => { const p = new P(24, 4, 40); p.hazard(0, 0, 24, 4, 2); p.hl(0, 0, 24, '#f0c860').hl(0, 3, 24, '#3a2a08'); return p.cv; };

// One atlas (colour + glow) for every crawler face; returns the material and pixel rects.
const CRAWL_TILES = {
  hpx: [tHeadSide(true)], hnx: [tHeadSide(false)], htop: [tHeadTop], hfront: [tHeadFront], hback: [tHeadBack, tHeadBackG],
  bar: [tBarrel], barx: [tBarrelX], muz: [tMuzzle], bore: [tBore], ring: [tRing],
  side: [cSide], top: [cTop], front: [cFront, cFrontG], back: [cBack, cBackG], tread: [cTread], hub: [cHub],
  hside: [cHopSide], htopb: [cHopTop], dark: [cDark], bump: [cBump],
};
function crawlerAtlas() {
  return memo('crawler.atlas', () => {
    const W = 128, pad = 1, R = {}, cvs = {};
    let x = 0, y = 0, rowH = 0;
    for (const k in CRAWL_TILES) {
      const c = cvs[k] = CRAWL_TILES[k][0]();
      if (x + c.width > W) { x = 0; y += rowH + pad; rowH = 0; }
      R[k] = [x, y, c.width, c.height]; x += c.width + pad; rowH = Math.max(rowH, c.height);
    }
    let H = 32; while (H < y + rowH) H *= 2;
    const col = document.createElement('canvas'), glow = document.createElement('canvas');
    col.width = glow.width = W; col.height = glow.height = H;
    const cg = col.getContext('2d'), gg = glow.getContext('2d'); gg.fillStyle = '#000'; gg.fillRect(0, 0, W, H);
    for (const k in CRAWL_TILES) {
      const [rx, ry] = R[k]; cg.drawImage(cvs[k], rx, ry);
      if (CRAWL_TILES[k][1]) gg.drawImage(CRAWL_TILES[k][1](), rx, ry);
    }
    const sharp = (t) => { t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };   // no mips: tiles must not bleed
    const mat = lambert({ color: 0xffffff, map: sharp(canvasTex(col, false)) });
    addGlow(mat, sharp(canvasTex(glow, false)), 1.3);
    return { mat, R, W, H };
  });
}
// remap one UV vertex range into an atlas rect (canvas pixels; flipY textures: v=1 is the canvas top)
function uvInto(uv, idx, r, A) {
  const u = uv.getX(idx), v = uv.getY(idx);
  uv.setXY(idx, (r[0] + 0.25 + u * (r[2] - 0.5)) / A.W, 1 - (r[1] + 0.25 + (1 - v) * (r[3] - 0.5)) / A.H);
}
// box with per-face atlas tiles in BoxGeometry order: +x, -x, +y, -y, +z, -z
function aBox(A, w, h, d, x, y, z, f) {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
  for (let i = 0; i < 24; i++) uvInto(uv, i, A.R[f[i >> 2]], A);
  geo.translate(x, y, z); return geo;
}
// cylinder along y: side tile + cap tile (both caps)
function aCyl(A, rt, rb, h, seg, side, cap) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg), uv = geo.attributes.uv, ix = geo.index, done = new Set();
  for (const gr of geo.groups) for (let i = gr.start; i < gr.start + gr.count; i++) {
    const v = ix.getX(i); if (done.has(v)) continue; done.add(v); uvInto(uv, v, A.R[gr.materialIndex ? cap : side], A);
  }
  geo.clearGroups(); return geo;
}
const merge = (geos) => { const g = mergeGeometries(geos, false); for (const x of geos) x.dispose(); return g; };

// Built once, shared by every crawler (geometries + material); each crawler is just 4 meshes.
function crawlerGeos() {
  return memo('crawler.geos', () => {
    const A = crawlerAtlas();
    const S6 = (k) => [k, k, k, k, k, k];
    const chassis = merge([
      aBox(A, 0.62, 0.22, 0.98, 0, 0.42, 0, ['side', 'side', 'top', 'dark', 'back', 'front']),
      aBox(A, 0.74, 0.08, 0.08, 0, 0.34, -0.53, ['dark', 'dark', 'bump', 'dark', 'bump', 'bump']),       // front bumper
      aBox(A, 0.74, 0.08, 0.08, 0, 0.34, 0.53, ['dark', 'dark', 'bump', 'dark', 'bump', 'bump']),        // rear bumper
      aBox(A, 0.86, 0.05, 0.34, 0, 0.5, -0.31, ['dark', 'dark', 'side', 'dark', 'dark', 'dark']),        // front mudguards over the wheels
      aBox(A, 0.86, 0.05, 0.34, 0, 0.5, 0.31, ['dark', 'dark', 'side', 'dark', 'dark', 'dark']),         // rear mudguards
      aBox(A, 0.36, 0.22, 0.22, 0, 0.64, 0.36, ['hside', 'hside', 'htopb', 'dark', 'hside', 'hside']),   // ammo hopper
      aBox(A, 0.12, 0.1, 0.1, -0.24, 0.58, -0.4, ['dark', 'dark', 'dark', 'dark', 'dark', 'front']),     // roof lamp housings
      aBox(A, 0.12, 0.1, 0.1, 0.24, 0.58, -0.4, ['dark', 'dark', 'dark', 'dark', 'dark', 'front']),
      aCyl(A, 0.22, 0.25, 0.08, 8, 'ring', 'dark').translate(0, 0.57, -0.06),                          // slewing ring
    ]);
    const head = merge([
      aBox(A, 0.46, 0.3, 0.56, 0, 0, 0, ['hpx', 'hnx', 'htop', 'dark', 'hback', 'hfront']),
      aBox(A, 0.1, 0.1, 0.52, 0, 0.0, -0.52, ['barx', 'barx', 'bar', 'bar', 'bore', 'bore']),
      aBox(A, 0.16, 0.16, 0.12, 0, 0.0, -0.8, ['muz', 'muz', 'muz', 'muz', 'bore', 'bore']),
      aBox(A, 0.08, 0.06, 0.2, 0.27, 0.06, 0.02, S6('dark')),                                            // side sight
    ]);
    const wheel = (x) => aCyl(A, 0.2, 0.2, 0.1, 10, 'tread', 'hub').rotateZ(Math.PI / 2).translate(x, 0, 0);
    const axle = merge([wheel(-0.4), wheel(0.4), aBox(A, 0.72, 0.05, 0.05, 0, 0, 0, S6('dark'))]);
    return { A, chassis, head, axle };
  });
}

// Crawler turret: { g (root on the rail), body (bobs), head (slews/aims), wheels [front, rear] }.
// Local front is -z; wheels sit on rails 0.8 apart, axle height 0.28 (wheel radius 0.2 + rail 0.08).
export function makeCrawlerModel() {
  const { A, chassis, head: headGeo, axle } = crawlerGeos();
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  mesh(chassis, A.mat, 0, 0, 0, body);
  const head = mesh(headGeo, A.mat, 0, 0.76, -0.06, body);
  const wheels = [mesh(axle, A.mat, 0, 0.28, -0.31, g), mesh(axle, A.mat, 0, 0.28, 0.31, g)];
  return { g, body, head, wheels, radius: 0.2 };
}
export const makeTurretModel = makeCrawlerModel;

// ================================================================== GREMLIN
// The Vault Gremlin: a grinning green goblin in a red thief's bandana, leather strap and belt,
// pointed ears, hauling a stitched gold sack stuffed with coins. Eyes glow in the dark.
const SKIN = ramp(0x5e9a3a, { up: 0.07 });
const LEATH = ramp(0x6a4228, { up: 0.07 });
const BAND = ramp(0xa82a24, { up: 0.07 });
const GOLD = ramp(0xc9a040, { up: 0.08 });
const GPAL = {
  r: BAND[3], R: BAND[1], o: BAND[5], g: SKIN[3], G: SKIN[5], h: SKIN[6], d: SKIN[1], D: SKIN[0], k: '#140c06',
  y: '#ffe040', Y: '#fffbd0', w: '#f4f0d8', W: '#b8b49a', m: '#3a0a08', n: SKIN[2], t: '#d84a5a',
};
const GREM_FACE = [
  'rrrrrrrrrrrrrrrrrrrrrrrr',
  'rroRrrrroRrrrrroRrrrroRr',
  'rrrrrrrrrrrrrrrrrrrrrrrr',
  'RRRRRRRRRRRRRRRRRRRRRRRR',
  'ddgGGGGGGGGGGGGGGGGGGgdd',
  'dgkkkkGGGGGGGGGGGGkkkkgd',
  'dgggkkkkGGGGGGGGkkkkgggd',
  'dgGkYyyykGGhhGGkyyyYkGgd',
  'dgkYYkkyykGhhGkyykkYYkgd',
  'dgkyykkyykgGGgkyykkyykgd',
  'dggkyyyykggggggkyyyykggd',
  'ddggkkkkgggnngggkkkkggdd',
  'dgggggggggnddngggggggggd',
  'dgggggggggddddgggggggggd',
  'ddgkggggggggggggggggkgdd',
  'ddgkkkkkkkkkkkkkkkkkkgdd',
  'dddkwkmmwmmmmmmwmmkwkddd',
  'Ddddkkwmmmttttmmmwkkdddd',
  'DDdddkkkkkkkkkkkkkkddddD',
  'DDDdddddddddddddddddDDDD',
];
const gremFace = () => { const p = new P(24, 20); p.r(0, 0, 24, 20, SKIN[1]); blit(p.g, GREM_FACE, GPAL); return p.cv; };
const gremFaceG = () => { const p = glowP(24, 20); blit(p.g, GREM_FACE, { y: '#a08010', Y: '#fff0a0' }); return p.cv; };
const gremHeadSide = (back) => () => { const p = new P(16, 15, back ? 5 : 6);
  p.fill(0, 4, 16, 11, SKIN, 3, 0.3); p.hl(0, 14, 16, SKIN[0]);
  p.r(0, 0, 16, 4, BAND[3]).hl(0, 3, 16, BAND[1]); for (let x = 2; x < 16; x += 7) p.p(x, 1, BAND[5]);
  if (back) { p.r(6, 3, 4, 3, BAND[2]).p(7, 4, BAND[4]); p.r(5, 6, 2, 4, BAND[3]).r(9, 6, 2, 5, BAND[2]); }   // bandana knot + tails
  else { p.p(4, 8, SKIN[1]).p(10, 10, SKIN[1]).p(11, 7, SKIN[5]); }
  return p.cv; };
const gremHeadTop = () => { const p = new P(18, 16, 3); p.fill(0, 0, 18, 16, BAND, 3, 0.3); for (let y = 2; y < 16; y += 5) for (let x = (y % 2) * 3 + 2; x < 18; x += 6) p.p(x, y, BAND[5]); p.edge(BAND[4], BAND[1]); return p.cv; };
// body: +z front = belly + diagonal sack strap + belt; sides/back skin with strap
const gremBody = (face) => () => { const p = new P(face === 'side' ? 16 : 20, 18, face === 'front' ? 3 : face === 'back' ? 4 : 5);
  const w = p.w; p.fill(0, 0, w, 18, SKIN, 3, 0.3); p.hl(0, 0, w, SKIN[5]).hl(0, 17, w, SKIN[0]);
  if (face === 'front') { p.fill(5, 3, 10, 10, SKIN, 4, 0.3); p.hl(6, 6, 8, SKIN[3]).hl(6, 9, 8, SKIN[3]); }        // belly + ribs
  if (face !== 'side') for (let y = 0; y < 14; y++) { const x = (face === 'front' ? 2 + y : w - 4 - y); p.r(x, y, 3, 1, LEATH[3]).p(x, y, LEATH[5]).p(x + 2, y, LEATH[1]); }
  else p.r(4, 0, 3, 14, LEATH[3]).vl(4, 0, 14, LEATH[5]);
  p.r(0, 13, w, 3, LEATH[2]).hl(0, 13, w, LEATH[4]).hl(0, 15, w, LEATH[0]);                    // belt
  if (face === 'front') { p.r(8, 12, 4, 5, GOLD[1]).r(9, 13, 2, 3, LEATH[1]).p(8, 12, GOLD[6]).hl(9, 12, 2, GOLD[5]); }
  if (face === 'side') { p.r(9, 13, 4, 4, LEATH[3]).bevel(9, 13, 4, 4, LEATH[5], LEATH[0]); }          // pouch
  return p.cv; };
const gremSkin = () => { const p = new P(8, 8, 7); p.fill(0, 0, 8, 8, SKIN, 3, 0.35); return p.cv; };
const gremLimb = (top) => () => { const p = new P(6, 10, top ? 2 : 3); p.fill(0, 0, 6, 10, SKIN, 3, 0.3); p.vl(0, 0, 10, SKIN[5]).vl(5, 0, 10, SKIN[1]); p.r(0, 7, 6, 3, SKIN[1]).hl(0, 7, 6, SKIN[2]); if (!top) p.hl(0, 0, 6, LEATH[2]); return p.cv; };
const gremEar = () => { const p = new P(16, 8, 9); p.fill(0, 0, 16, 8, SKIN, 3, 0.25); for (let x = 0; x < 16; x += 4) p.r(x + 1, 2, 2, 5, '#c86a5a'); return p.cv; };
const sackFace = (front) => () => { const p = new P(22, 20, front ? 11 : 12);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 22; x++) { const n = p.R(); const bur = ((x + (y >> 1)) % 3 === 0) ? -1 : 0; p.p(x, y, GOLD[Math.max(0, Math.min(6, 3 + bur + (n < 0.12 ? -1 : n > 0.9 ? 1 : 0) + (y < 4 ? 1 : y > 16 ? -1 : 0)))]); }
  p.edge(GOLD[5], GOLD[0]);
  for (let y = 1; y < 19; y += 3) p.p(1, y, GOLD[0]).p(20, y + 1, GOLD[0]);        // stitched seams
  if (front) {                                                                      // stamped coin "$"
    for (let y = 0; y < 20; y++) for (let x = 0; x < 22; x++) { const d = Math.hypot(x - 10.5, y - 10.5); if (d < 6.6) p.p(x, y, d > 5.6 ? LEATH[1] : d > 4.6 ? GOLD[5] : (x + y) % 7 === 0 ? GOLD[5] : GOLD[4]); }
    blit(p.g, ['..k..', '.kkkk', 'k.k..', '.kkk.', '..k.k', 'kkkk.', '..k..'], { k: LEATH[0] }, 8, 7);
    p.p(8, 7, GOLD[6]).p(7, 9, GOLD[6]);
    p.r(2, 2, 4, 3, BAND[3]).p(2, 2, BAND[5]).p(5, 4, BAND[1]);                       // patch
  } else { p.r(12, 11, 5, 4, LEATH[3]).bevel(12, 11, 5, 4, LEATH[5], LEATH[1]).p(13, 12, '#d0b888'); }
  return p.cv; };
const sackTop = () => { const p = new P(16, 14, 6);
  p.fill(0, 0, 16, 14, GOLD, 2, 0.3);
  const coin = (x, y) => p.r(x, y, 3, 2, GOLD[5]).p(x, y, '#fff6c0').p(x + 2, y + 1, GOLD[2]);
  for (const [x, y] of [[3, 3], [8, 2], [5, 7], [10, 6], [2, 10], [11, 10], [7, 11]]) coin(x, y);
  p.edge(GOLD[4], GOLD[0]); return p.cv; };
const sackNeck = () => { const p = new P(12, 6, 2); p.fill(0, 0, 12, 6, GOLD, 2, 0.3); for (let x = 0; x < 12; x += 2) p.vl(x, 0, 6, GOLD[1]); p.r(0, 3, 12, 2, LEATH[2]).hl(0, 3, 12, LEATH[4]); return p.cv; };

export function makeGremlinModel() {
  const g = new THREE.Group();
  const bf = lam('g.bf', gremBody('front')), bb = lam('g.bb', gremBody('back')), bs = lam('g.bs', gremBody('side')), sk = lam('g.sk', gremSkin);
  const body = mesh(BOX(0.5, 0.45, 0.4), six(bs, bs, sk, sk, bf, bb), 0, 0, 0, g);
  const face = lam('g.face', gremFace, gremFaceG, 1.4), hs = lam('g.hs', gremHeadSide(false)), hb = lam('g.hb', gremHeadSide(true)), ht = lam('g.ht', gremHeadTop);
  const head = mesh(BOX(0.36, 0.3, 0.32), six(hs, hs, ht, sk, face, hb), 0, 0.38, 0, g);
  mesh(BOX(0.07, 0.06, 0.08), sk, 0, 0.35, 0.19, g);                                     // nose
  const ear = lam('g.ear', gremEar), eg = memo('g.eargeo', () => new THREE.ConeGeometry(0.065, 0.26, 4).rotateY(Math.PI / 4));
  for (const s of [-1, 1]) { const e = mesh(eg, ear, s * 0.27, 0.43, -0.01, g); e.rotation.z = -s * (Math.PI / 2 - 0.35); }
  const arm = lam('g.arm', gremLimb(true)), leg = lam('g.leg', gremLimb(false));
  for (const s of [-1, 1]) {
    const a = mesh(BOX(0.1, 0.3, 0.1), arm, s * 0.3, 0.05, -0.04, g); a.rotation.x = s > 0 ? -0.9 : 0.25; a.rotation.z = s * 0.2;   // right arm up gripping the sack
    mesh(BOX(0.13, 0.17, 0.15), leg, s * 0.13, -0.3, 0.02, g);
    mesh(BOX(0.14, 0.05, 0.2), lam('g.foot', gremSkin), s * 0.13, -0.375, 0.05, g);
  }
  const sf = lam('g.sf', sackFace(true)), sb = lam('g.sb', sackFace(false)), st = lam('g.st', sackTop), sn = lam('g.sn', sackNeck);
  for (const m of [sf, sb, st, sn]) m.emissive.setHex(0x3a2a00);   // faint warm glow so it reads in a blackout
  // slung over the right shoulder so it peeks out beside the head
  const sack = new THREE.Group(); sack.position.set(0.12, 0.36, -0.3); sack.rotation.z = -0.25; g.add(sack);
  mesh(BOX(0.44, 0.4, 0.32), six(sf, sf, st, sb, sb, sb), 0, 0, 0, sack);
  mesh(BOX(0.24, 0.1, 0.2), sn, 0, 0.24, 0, sack);
  mesh(BOX(0.1, 0.08, 0.1), lam('g.knot', () => { const p = new P(4, 4); p.fill(0, 0, 4, 4, LEATH, 3); return p.cv; }), 0, 0.31, 0, sack);
  const glow = glowSprite(0xffd700, 1.7, 0.5); glow.position.y = 0.1; g.add(glow);
  return { g, glow, body, head, sack };
}

// ================================================================== METEOR
// Faceted lumpy basalt with cracked, glowing magma veins (glow-mapped so they burn in the dark).
const ROCK = ramp(0x34302e, { up: 0.06 });
const MAG = ['#4a0c02', '#8a1e04', '#d04808', '#ff7a1a', '#ffb347', '#fff0b0'];
let metVeins = null;
function meteorVeins() {
  if (metVeins) return metVeins;
  const W = 64, H = 32, R = rng(4242), v = new Uint8Array(W * H);
  const put = (x, y, w) => { const X = ((Math.round(x) % W) + W) % W, Y = Math.round(y); if (Y < 1 || Y >= H - 1) return false; v[Y * W + X] = Math.max(v[Y * W + X], w); return true; };
  // jagged cracks: mostly horizontal-ish runs with sharp turns, thinning as they branch
  const crack = (x, y, ang, n, w) => { for (let i = 0; i < n; i++) {
    if (!put(x, y, w)) return; if (w >= 3) put(x, y + 1, 2);
    ang += (R() - 0.5) * 1.1; x += Math.cos(ang); y += Math.sin(ang) * 0.8;
    if (R() < 0.09 && n - i > 5) crack(x, y, ang + (R() < 0.5 ? 1 : -1) * (0.8 + R()), (n - i) * 0.5, Math.max(1, w - 1));
  } };
  for (let k = 0; k < 7; k++) crack(R() * W, 5 + R() * 22, (R() - 0.5) * 1.5 + (R() < 0.5 ? 0 : Math.PI), 22 + R() * 20, 3);
  metVeins = v; return v;
}
const meteorTex = () => { const W = 64, H = 32, p = new P(W, H, 77), v = meteorVeins();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = p.R(), blot = ((x >> 3) * 7 + (y >> 2) * 13) % 5; p.p(x, y, ROCK[1 + (blot === 0 ? 1 : 0) + (n < 0.15 ? -1 : n > 0.88 ? 1 : 0)]); }
  // craters: lit lower rim, dark bowl
  for (let k = 0; k < 6; k++) { const cx = p.R() * W | 0, cy = 5 + p.R() * 22 | 0, r = 1.8 + p.R() * 2.2;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.hypot(x, y); if (d > r) continue; p.p((cx + x + W) % W, cy + y, d > r - 1 ? (y > 0 ? ROCK[4] : ROCK[0]) : ROCK[0]); } }
  const at = (x, y) => v[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = at(x, y);
    if (k) p.p(x, y, MAG[k + 2]);
    else if (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) p.p(x, y, MAG[1]);
    else if (at(x + 1, y + 1) || at(x - 1, y - 1)) p.p(x, y, MAG[0]); }
  return p.cv; };
const meteorGlow = () => { const W = 64, H = 32, p = glowP(W, H), v = meteorVeins(); for (let i = 0; i < W * H; i++) if (v[i]) p.p(i % W, (i / W) | 0, MAG[v[i] + 1]); return p.cv; };

export function makeMeteorModel() {
  const g = new THREE.Group();
  const geo = memo('g.met', () => {
    const ge = new THREE.IcosahedronGeometry(0.45, 1), pos = ge.attributes.position, R = rng(99), seen = new Map();
    for (let i = 0; i < pos.count; i++) {   // lump the shared vertices consistently (non-indexed geometry)
      const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, 0.82 + R() * 0.36);
      const s = seen.get(k); pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.92, pos.getZ(i) * s);
    }
    ge.computeVertexNormals(); return ge;
  });
  const mat = memo('m.met', () => addGlow(lambert({ color: 0xffffff, map: tex('met', meteorTex), emissive: 0x2a0800, flatShading: true }), tex('met#g', meteorGlow), 1.4));
  const rock = mesh(geo, mat, 0, 0, 0, g);
  const glow = glowSprite(0xff7a1a, 2.0, 0.55); g.add(glow);
  return { g, rock, glow };
}

// ================================================================== COMPANIONS
// --- Sparky: a boxy tesla drone. Lens core (tinted by code), copper coil halo, antenna.
const SPK = ['#06141a', '#0e3440', '#1e6a80', '#3ab0d0', '#9fe8ff', '#e8fbff'];
const sparkyFace = (front) => () => { const p = new P(18, 18, front ? 3 : 4);
  p.fill(0, 0, 18, 18, IRON, 3, 0.25); p.edge(IRON[6], IRON[0]);
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) p.rivet(x, y, IRON);
  if (front) { p.r(3, 3, 12, 12, DIRON[0]).bevel(3, 3, 12, 12, DIRON[1], IRON[5]); }
  else {  // lightning bolt emblem on a dark plate + coil stripes
    p.r(4, 3, 10, 12, DIRON[1]).bevel(4, 3, 10, 12, DIRON[0], IRON[5]);
    blit(p.g, ['...cc', '..cc.', '.cccc', '..cc.', '.cc..', 'cc...'], { c: SPK[4] }, 6, 5); p.p(10, 5, SPK[5]);
    p.hl(4, 16, 10, SPK[2]);
  }
  return p.cv; };
const sparkyFaceG = (front) => () => { const p = glowP(18, 18); if (!front) { blit(p.g, ['...cc', '..cc.', '.cccc', '..cc.', '.cc..', 'cc...'], { c: SPK[3] }, 6, 5); p.hl(4, 16, 10, SPK[1]); } return p.cv; };
const sparkyTop = () => { const p = new P(18, 18, 6); p.fill(0, 0, 18, 18, IRON, 3, 0.25); p.edge(IRON[6], IRON[0]); p.r(6, 6, 6, 6, DIRON[0]).r(7, 7, 4, 4, DIRON[2]).p(7, 7, IRON[6]); p.slots(3, 2, 12, 2, 2, IRON[0], IRON[2]); return p.cv; };
const coreLens = () => { const p = new P(10, 10);   // pale greyscale: the material colour tints it (white on zap)
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) { const d = Math.hypot(x - 4.5, y - 4.5); p.p(x, y, d > 4.6 ? '#4a4a4a' : d > 3.6 ? '#9a9a9a' : d > 2.2 ? '#d0d0d0' : '#ffffff'); }
  p.r(2, 2, 2, 2, '#ffffff').p(6, 6, '#b0b0b0'); return p.cv; };
const coil = () => { const p = new P(32, 4, 2); for (let x = 0; x < 32; x++) { const k = x % 4; p.vl(x, 0, 4, ['#4a2210', '#a8602a', '#e8a060', '#7a3a18'][k]); } p.r(0, 0, 3, 4, SPK[4]).r(16, 0, 3, 4, SPK[4]); return p.cv; };
const coilG = () => { const p = glowP(32, 4); p.r(0, 0, 3, 4, SPK[3]).r(16, 0, 3, 4, SPK[3]); return p.cv; };

// --- Mole: brown fur, beady-eyed face, pink nose, yellow miner's helmet with a lamp, big claws.
const FUR = ramp(0xb07a4a, { up: 0.07 }), FURD = ramp(0x6a4428, { up: 0.07 });
const PINK = ramp(0xd8a07a, { up: 0.08 });
const HAT = ramp(0xe0a820, { up: 0.07 });
// fur: flat base with short darker hair strokes and a few lit tufts (not per-pixel noise)
function furStrokes(p, x0, y0, w, h, rp = FUR, base = 3) {
  p.r(x0, y0, w, h, rp[base]);
  const n = (w * h / 6) | 0;
  for (let k = 0; k < n; k++) { const x = x0 + (p.R() * w | 0), y = y0 + (p.R() * h | 0), l = 2 + (p.R() * 2 | 0), dk = p.R() < 0.7;
    for (let j = 0; j < l; j++) if (y + j < y0 + h) p.p(x + (j > 1 ? 1 : 0), y + j, rp[dk ? base - 1 : base + 1]); }
}
const furTex = (w, h, stripe, seed) => () => { const p = new P(w, h, seed);
  furStrokes(p, 0, 0, w, h);
  if (stripe) { const c = w >> 1; p.r(c - 3, 0, 6, h, FURD[3]); for (let y = 0; y < h; y += 2) p.p(c - 3 + (y % 3), y, FURD[2]).p(c + 2 - (y % 3), y + 1, FURD[4]); }
  return p.cv; };
const moleBodySide = () => { const p = new P(36, 18, 5);
  furStrokes(p, 0, 0, 36, 18); p.hl(0, 0, 36, FUR[4]); furStrokes(p, 0, 15, 36, 3, FUR, 2);
  p.r(8, 0, 4, 18, LEATH[2]).vl(8, 0, 18, LEATH[4]); p.r(7, 8, 6, 5, LEATH[3]).bevel(7, 8, 6, 5, LEATH[5], LEATH[0]).p(9, 10, GOLD[5]);   // harness + pouch
  return p.cv; };
const moleBodyFront = () => { const p = new P(28, 18, 8);   // -z: the face sits on the upper body; snout box covers the middle
  furStrokes(p, 0, 0, 28, 18); p.hl(0, 0, 28, FUR[4]);
  // eyes: dark beads with a white glint, rosy cheeks
  for (const x of [5, 20]) { p.r(x, 3, 3, 3, '#0a0604').p(x, 3, '#ffffff').hl(x - 1, 2, 5, FUR[1]); p.r(x + (x > 10 ? 1 : -1), 7, 3, 2, '#c86a5a'); }
  for (const s of [0, 1]) for (let i = 0; i < 4; i++) p.p(s ? 22 + i : 5 - i, 12 + (i >> 1), '#e8d8c0');   // whiskers
  return p.cv; };
const moleSnout = () => { const p = new P(16, 12, 3); p.fill(0, 0, 16, 12, PINK, 3, 0.25); p.edge(PINK[5], PINK[1]);
  p.r(4, 2, 8, 5, PINK[1]).r(5, 3, 6, 3, PINK[2]).p(5, 3, PINK[6]);   // nose pad
  p.r(5, 4, 2, 2, '#3a1010').r(9, 4, 2, 2, '#3a1010');                 // nostrils
  p.hl(5, 9, 6, PINK[0]).p(4, 8, PINK[0]).p(11, 8, PINK[0]); p.r(7, 10, 2, 2, '#f4f0e0');   // mouth + buck tooth
  return p.cv; };
const pinkTex = () => { const p = new P(8, 8, 2); p.fill(0, 0, 8, 8, PINK, 3, 0.3); return p.cv; };
const pawTop = () => { const p = new P(10, 10, 4); p.fill(0, 0, 10, 10, PINK, 3, 0.25);
  for (let k = 0; k < 3; k++) { const x = 1 + k * 3; p.r(x, 0, 2, 4, '#efe8d0').p(x, 0, '#8a8070').vl(x + 1, 0, 4, '#c8bca0'); }   // claws at the front (canvas top = -z)
  p.hl(0, 9, 10, PINK[1]); return p.cv; };
const pawFront = () => { const p = new P(10, 4); p.r(0, 0, 10, 4, PINK[2]); for (let k = 0; k < 3; k++) p.r(1 + k * 3, 0, 2, 4, '#efe8d0').p(1 + k * 3, 3, '#8a8070'); return p.cv; };
const hatTop = () => { const p = new P(20, 18, 2); p.fill(0, 0, 20, 18, HAT, 3, 0.2); p.r(9, 0, 2, 18, HAT[5]).vl(11, 0, 18, HAT[1]); p.edge(HAT[5], HAT[1]); p.p(4, 4, HAT[6]); return p.cv; };
const hatSide = () => { const p = new P(20, 5, 3); p.fill(0, 0, 20, 5, HAT, 3, 0.2); p.hl(0, 0, 20, HAT[5]).hl(0, 4, 20, HAT[1]); p.p(6, 2, HAT[0]).p(14, 2, HAT[0]); return p.cv; };
const lampFront = () => { const p = new P(8, 6); p.r(0, 0, 8, 6, DIRON[2]).r(1, 1, 6, 4, AMB[3]).r(2, 1, 3, 2, AMB[5]).p(6, 4, AMB[2]); return p.cv; };
const lampSide = () => { const p = new P(8, 6, 3); p.fill(0, 0, 8, 6, DIRON, 3); p.hl(0, 0, 8, DIRON[5]).hl(0, 5, 8, DIRON[0]); return p.cv; };

// --- Magpie: glossy black with a blue-green sheen, white belly, iridescent blue wings with white
// primaries, a long tail, a dark beak and bright eyes.
const INK = ['#06060a', '#0e0e16', '#1a1a26', '#262a3a', '#2e4a6a', '#3a7a8a', '#6ab0c0'];
const WHITE = ['#5a5a66', '#8a8a96', '#b8b8c0', '#dcdce0', '#f0f0f0', '#ffffff', '#ffffff'];
const inkTex = (w, h, seed, sheen = true) => () => { const p = new P(w, h, seed);
  p.r(0, 0, w, h, INK[2]); for (let y = 2; y < h; y += 3) for (let x = (y % 2) * 2; x < w; x += 4) p.hl(x, y, 2, INK[1]).p(x + 2, y - 1, INK[3]);
  if (sheen) for (let x = 1; x < w - 1; x += 3) { p.p(x, 1, INK[5]).p(x + 1, 1, INK[4]); if (h > 6) p.p(x + 1, 2, INK[4]); }
  return p.cv; };
const bellyTex = () => { const p = new P(14, 10, 3); p.fill(0, 0, 14, 10, WHITE, 4, 0.3); for (let y = 2; y < 10; y += 3) for (let x = (y % 2) * 2; x < 14; x += 4) p.p(x, y, WHITE[2]).p(x + 1, y, WHITE[3]); p.hl(0, 9, 14, WHITE[1]); return p.cv; };
const birdHeadFront = () => { const p = new P(12, 10, 5); p.fill(0, 0, 12, 10, INK, 2, 0.2); p.hl(0, 0, 12, INK[4]);
  for (const x of [1, 8]) { p.r(x, 3, 3, 3, '#ffffff').r(x + 1, 4, 2, 2, '#0a0604').p(x + 1, 4, '#ffffff'); }
  return p.cv; };
const birdHeadSide = () => { const p = new P(10, 10, 6); p.fill(0, 0, 10, 10, INK, 2, 0.2); p.hl(0, 0, 10, INK[5]).hl(0, 1, 10, INK[4]);
  p.r(2, 3, 3, 3, '#f4e0a0').r(3, 4, 2, 2, '#0a0604').p(3, 4, '#ffffff'); return p.cv; };
const beakTex = () => { const p = new P(8, 4); p.r(0, 0, 8, 4, '#2a2a30').hl(0, 0, 8, '#6a6a74').hl(0, 3, 8, '#101014').p(7, 1, '#ffb347'); return p.cv; };
const wingTop = (right) => () => { const W = 28, H = 12, p = new P(W, H, right ? 8 : 9), C = ramp(0x4a6ad8, { up: 0.08 });
  // canvas x runs along the wing; u = distance from the body. Blue-teal coverts with scalloped
  // feather rows, a white scapular band, then long black primaries with blue sheen and notched tips.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = right ? x : W - 1 - x; let c;
    if (u < 9) { c = (y % 4 === 3 && (u + (y >> 2)) % 4 !== 0) ? C[2] : u < 3 ? C[3] : C[4]; if (y < 2) c = C[5]; }
    else if (u < 13) c = u === 9 ? WHITE[2] : (y % 3 === 2 ? WHITE[3] : WHITE[5]);
    else { const f = (u - 13) % 3; c = f === 0 ? INK[0] : f === 1 ? INK[4] : INK[3]; if (y === 0) c = C[5]; if (y > H - 3 && f === 0) c = null; }
    if (u > 21 && y > H - 1 - (u - 21) * 2) c = null;    // swept tip
    if (c) p.p(x, y, c);
  }
  return p.cv; };
const wingBot = () => { const p = new P(28, 12, 4); p.fill(0, 0, 28, 12, INK, 2, 0.3); return p.cv; };
const tailTop = () => { const p = new P(6, 20, 3); for (let y = 0; y < 20; y++) for (let x = 0; x < 6; x++) p.p(x, y, x === 0 || x === 5 ? INK[1] : (x === 2 || x === 3) ? INK[y % 4 === 0 ? 5 : 4] : INK[3]); p.hl(0, 19, 6, INK[6]); return p.cv; };

// --- Hauler: four-legged cargo walker. Plated body with hazard skirt, amber lid, LED-eye visor,
// headlamps, tail lights, hydraulic legs with feet, a heaped ore load.
const haulSide = () => { const p = new P(48, 24, 31);
  p.fill(0, 0, 48, 24, IRON, 2, 0.25);
  for (const x of [0, 16, 32]) p.panel(x + 1, 1, 15, 16, IRON, 2);
  p.text('07', 6, 5, HAZ_A, IRON[0]); p.text('HL', 36, 5, IRON[5], IRON[0]);
  p.slots(19, 5, 10, 4, 2, IRON[0], IRON[1]);
  p.hazard(0, 18, 48, 4, 3).hl(0, 17, 48, IRON[0]).hl(0, 22, 48, DIRON[1]).hl(0, 23, 48, DIRON[0]);
  p.grime(DIRON, 2, 0.1, 10);
  return p.cv; };
const haulFront = () => { const p = new P(40, 24, 32);   // -z face; the visor mesh sits at its upper centre
  p.fill(0, 0, 40, 24, IRON, 2, 0.25); p.edge(IRON[5], IRON[0]);
  for (const x of [3, 31]) { p.r(x - 1, 3, 8, 6, DIRON[0]).r(x, 4, 6, 4, AMB[3]).r(x, 4, 3, 2, AMB[5]).p(x + 5, 7, AMB[2]); }   // headlamps
  p.r(13, 12, 14, 7, DIRON[0]); for (let x = 14; x < 27; x += 2) p.vl(x, 13, 5, IRON[3]);   // grille
  p.hazard(1, 20, 38, 3, 3);
  return p.cv; };
const haulFrontG = () => { const p = glowP(40, 24); for (const x of [3, 31]) p.r(x, 4, 6, 4, AMB[3]).r(x, 4, 3, 2, AMB[5]); return p.cv; };
const haulBack = () => { const p = new P(40, 24, 33); p.fill(0, 0, 40, 24, IRON, 2, 0.25); p.edge(IRON[5], IRON[0]);
  for (let i = 0; i < 5; i++) for (let y = 0; y < 8; y++) { const x = 4 + i * 7 + (y < 4 ? y : 7 - y); p.r(x, 10 + y, 3, 1, HAZ_A); }   // chevrons
  for (const x of [3, 32]) p.r(x, 3, 5, 3, '#5a0c08').r(x + 1, 3, 3, 2, '#ff3a2a');
  p.rivet(18, 3, IRON).rivet(22, 3, IRON); return p.cv; };
const haulBackG = () => { const p = glowP(40, 24); for (const x of [3, 32]) p.r(x + 1, 3, 3, 2, '#ff3a2a'); return p.cv; };
const haulBot = () => { const p = new P(16, 16, 2); p.fill(0, 0, 16, 16, DIRON, 2); return p.cv; };
const LID = ramp(0xffb347, { up: 0.06 });
const lidTop = () => { const p = new P(44, 52, 41);
  p.fill(0, 0, 44, 52, LID, 2, 0.25);
  for (let k = 0; k < 40; k++) { const x = p.R() * 44 | 0, y = p.R() * 52 | 0; p.hl(x, y, 2 + (p.R() * 3 | 0), LID[1]); }   // scuffs
  p.panel(8, 10, 28, 32, LID, 3); p.r(19, 24, 6, 3, DIRON[1]).hl(19, 24, 6, LID[5]);
  p.hazard(0, 0, 44, 3, 3).hazard(0, 49, 44, 3, 3);
  for (const [x, y] of [[3, 5], [39, 5], [3, 45], [39, 45]]) p.rivet(x, y, LID);
  return p.cv; };
const lidSide = () => { const p = new P(44, 4, 2); p.fill(0, 0, 44, 4, LID, 2); p.hl(0, 0, 44, LID[5]).hl(0, 3, 44, LID[0]); return p.cv; };
const legTex = () => { const p = new P(6, 20, 3);
  p.fill(0, 0, 6, 9, DIRON, 3, 0.25); p.vl(0, 0, 9, DIRON[5]); p.hl(0, 8, 6, DIRON[0]);
  for (let y = 9; y < 20; y++) { p.hl(0, y, 6, '#8a9098').p(1, y, '#e0e6ec').p(2, y, '#c0c6cc').p(5, y, '#4a5058'); }   // chrome piston
  p.hl(0, 3, 6, HAZ_A); return p.cv; };
const footTex = () => { const p = new P(8, 4, 2); p.fill(0, 0, 8, 4, DIRON, 2); p.hl(0, 0, 8, DIRON[5]); return p.cv; };
const visorTex = () => { const p = new P(16, 8);
  p.r(0, 0, 16, 8, '#06141a').bevel(0, 0, 16, 8, DIRON[4], DIRON[0]);
  for (let y = 1; y < 7; y += 2) p.hl(1, y, 14, '#0a2028');
  for (const x of [3, 10]) blit(p.g, ['.cc.', 'c..c'], { c: '#9fe8ff' }, x, 2);    // happy ^ ^ eyes
  p.hl(6, 5, 4, '#3ab0d0'); return p.cv; };
const loadTop = () => { const p = new P(32, 36, 51);
  const ORE = [['#3a2418', '#6a4028', '#a8662a', '#e08a3a'], ['#4a3a10', '#9a7a20', '#e0b030', '#fff0a0'], ['#102a40', '#2a6a8a', '#6ac0e0', '#d0f4ff'], ['#2a2420', '#4a4038', '#6a5e50', '#9a8a78']];
  p.r(0, 0, 32, 36, '#1a120c');
  for (let k = 0; k < 70; k++) { const o = ORE[k % 9 === 0 ? 1 : k % 7 === 0 ? 2 : k % 3 === 0 ? 3 : 0], x = p.R() * 30 | 0, y = p.R() * 34 | 0, w = 2 + (p.R() * 3 | 0), h = 2 + (p.R() * 2 | 0);
    p.r(x, y, w, h, o[1]).hl(x, y, w - 1, o[2]).p(x, y, o[3]).hl(x + 1, y + h, w - 1, '#120a06'); }
  return p.cv; };
const loadSide = () => { const p = new P(32, 14, 52); const c = loadTop(); p.g.drawImage(c, 0, 0, 32, 14, 0, 0, 32, 14); p.hl(0, 0, 32, '#ffd890'); p.hl(0, 13, 32, '#3a1a04'); return p.cv; };

export function makeCompanionModel(id, col) {
  const g = new THREE.Group(), parts = {};
  if (id === 'sparky') {
    const f = lam('s.f', sparkyFace(true)), s = lam('s.s', sparkyFace(false), sparkyFaceG(false), 1.2), t = lam('s.t', sparkyTop);
    mesh(BOX(0.45, 0.45, 0.45), six(s, s, t, t, s, f), 0, 0, 0, g);
    // one material per instance (code recolours it on every zap); the pale lens takes the tint
    parts.core = mesh(BOX(0.25, 0.25, 0.25), basic({ color: col, map: tex('s.lens', coreLens) }), 0, 0, -0.18, g);
    const ring = new THREE.Mesh(memo('g.coil', () => new THREE.TorusGeometry(0.38, 0.035, 4, 16).rotateX(Math.PI / 2)), lam('s.coil', coil, coilG, 1.3));
    ring.position.y = 0.3; g.add(ring); parts.ring = ring;
    for (const s2 of [-1, 1]) mesh(BOX(0.06, 0.12, 0.06), lam('s.el', () => { const p = new P(4, 6); p.r(0, 0, 4, 6, '#a8602a').hl(0, 0, 4, SPK[4]).hl(0, 1, 4, SPK[3]); return p.cv; }, () => { const p = glowP(4, 6); p.hl(0, 0, 4, SPK[4]).hl(0, 1, 4, SPK[2]); return p.cv; }, 1.5), s2 * 0.38, 0, 0, ring);
    mesh(BOX(0.03, 0.2, 0.03), lam('d.teth', darkStrip), 0, 0.3, 0, g);
    mesh(BOX(0.07, 0.07, 0.07), bas('s.tip', () => { const p = new P(4, 4); p.r(0, 0, 4, 4, SPK[3]).p(1, 1, SPK[5]); return p.cv; }), 0, 0.42, 0, g);
  } else if (id === 'mole') {
    const side = lam('m.side', moleBodySide), top = lam('m.top', furTex(28, 36, true, 3)), back = lam('m.back', furTex(28, 18, false, 4)), front = lam('m.front', moleBodyFront);
    const bot = lam('m.bot', furTex(8, 8, false, 5));
    mesh(BOX(0.7, 0.45, 0.9), six(side, side, top, bot, back, front), 0, 0.3, 0, g);
    const sn = lam('m.sn', moleSnout), pk = lam('m.pk', pinkTex);
    mesh(BOX(0.36, 0.24, 0.22), six(pk, pk, pk, pk, pk, sn), 0, 0.22, -0.55, g);
    const claw = new THREE.Group(); claw.position.set(0, 0.18, -0.75); g.add(claw); parts.claw = claw;
    const pt = lam('m.pt', pawTop), pf = lam('m.pf', pawFront);
    for (const s of [-1, 1]) { const paw = mesh(BOX(0.22, 0.09, 0.22), six(pk, pk, pt, pk, pk, pf), s * 0.2, 0, 0, claw); paw.rotation.y = -s * 0.25; }
    const ht = lam('m.ht', hatTop), hs = lam('m.hs', hatSide);
    mesh(BOX(0.46, 0.12, 0.42), six(hs, hs, ht, hs, hs, hs), 0, 0.58, -0.22, g);
    mesh(BOX(0.54, 0.03, 0.5), six(hs, hs, ht, hs, hs, hs), 0, 0.53, -0.24, g);
    parts.lamp = mesh(BOX(0.18, 0.12, 0.08), six(bas('m.ls', lampSide), bas('m.ls', lampSide), bas('m.ls', lampSide), bas('m.ls', lampSide), bas('m.ls', lampSide), bas('m.lf', lampFront)), 0, 0.6, -0.46, g);
    for (const [x, z] of [[-0.25, 0.3], [0.25, 0.3], [-0.25, -0.2], [0.25, -0.2]]) mesh(BOX(0.16, 0.08, 0.2), pk, x, 0.04, z, g);
    const tail = mesh(BOX(0.06, 0.06, 0.22), pk, 0, 0.22, 0.52, g); tail.rotation.x = 0.5;
  } else if (id === 'magpie') {
    const ink = lam('p.ink', inkTex(14, 24, 2)), inkS = lam('p.inks', inkTex(24, 12, 3)), inkF = lam('p.inkf', inkTex(12, 12, 4, false));
    mesh(BOX(0.3, 0.3, 0.6), six(inkS, inkS, ink, inkF, inkF, inkF), 0, 0, 0, g);
    const bel = lam('p.bel', bellyTex);
    mesh(BOX(0.32, 0.2, 0.34), bel, 0, -0.07, 0.04, g);
    const hf = lam('p.hf', birdHeadFront, () => { const p = glowP(12, 10); for (const x of [1, 8]) p.r(x, 3, 3, 3, '#303030'); return p.cv; }, 0.6), hsd = lam('p.hsd', birdHeadSide);
    mesh(BOX(0.24, 0.22, 0.2), six(hsd, hsd, inkF, inkF, inkF, hf), 0, 0.1, -0.36, g);
    mesh(BOX(0.08, 0.06, 0.16), lam('p.beak', beakTex), 0, 0.07, -0.53, g);
    const tail = mesh(BOX(0.14, 0.04, 0.5), six(inkF, inkF, lam('p.tail', tailTop), inkF, inkF, inkF), 0, 0.06, 0.5, g); tail.rotation.x = -0.25;
    const wb = lam('p.wb', wingBot);
    // wings hinge at the shoulder: the geometry is shifted so rotation.z flaps from the body side
    const wgeo = (s) => memo('g.wing' + s, () => new THREE.BoxGeometry(0.7, 0.04, 0.3).translate(s * 0.35, 0, 0));
    parts.wl = mesh(wgeo(-1), six(wb, wb, lam('p.wl', wingTop(false)), wb, wb, wb), -0.12, 0.08, 0, g);
    parts.wr = mesh(wgeo(1), six(wb, wb, lam('p.wr', wingTop(true)), wb, wb, wb), 0.12, 0.08, 0, g);
  } else if (id === 'hauler') {
    const s = lam('h.s', haulSide), f = lam('h.f', haulFront, haulFrontG, 1.2), b = lam('h.b', haulBack, haulBackG, 1.2), bo = lam('h.bo', haulBot);
    mesh(BOX(1.0, 0.6, 1.2), six(s, s, bo, bo, b, f), 0, 0.75, 0, g);
    const lt = lam('h.lt', lidTop), ls = lam('h.ls', lidSide);
    mesh(BOX(1.1, 0.1, 1.3), six(ls, ls, lt, bo, ls, ls), 0, 1.08, 0, g);
    const lT = bas('h.ldt', loadTop), lS = bas('h.lds', loadSide);
    parts.load = mesh(BOX(0.8, 0.4, 0.9), six(lS, lS, lT, lS, lS, lS), 0, 1.3, 0, g); parts.load.visible = false;
    parts.legs = [];
    const leg = lam('h.leg', legTex), foot = lam('h.foot', footTex);
    for (const [x, z] of [[-0.4, -0.45], [0.4, -0.45], [-0.4, 0.45], [0.4, 0.45]]) {
      const l = mesh(BOX(0.15, 0.5, 0.15), leg, x, 0.25, z, g); parts.legs.push(l);
      mesh(BOX(0.24, 0.07, 0.28), foot, 0, -0.24, 0, l);
      mesh(BOX(0.22, 0.12, 0.22), lam('h.hip', () => { const p = new P(8, 4, 5); p.fill(0, 0, 8, 4, DIRON, 3); p.hl(0, 0, 8, DIRON[5]); p.p(3, 2, HAZ_A); return p.cv; }), x, 0.5, z, g);
    }
    mesh(BOX(0.36, 0.17, 0.05), six(bo, bo, bo, bo, bo, bas('h.vis', visorTex)), 0, 0.9, -0.62, g);
    // antenna with a red beacon
    mesh(BOX(0.03, 0.3, 0.03), lam('d.teth', darkStrip), 0.38, 1.25, 0.45, g);
    mesh(BOX(0.07, 0.07, 0.07), bas('h.bcn', () => { const p = new P(4, 4); p.r(0, 0, 4, 4, '#c81a10').p(1, 1, '#ffb0a0'); return p.cv; }), 0.38, 1.42, 0.45, g);
  }
  return { g, parts };
}
