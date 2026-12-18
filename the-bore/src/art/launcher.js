// First-person launcher viewmodel art. The gun starts as a crude one-ball tube and grows with the
// Launcher upgrades into a drum-fed, finned, spring-wrapped, drill-crowned monster:
//   Magazine  -> a side drum that widens with more chambers; its back cap shows one pip per chamber
//   Reload    -> cooling fins on the barrel, then a spinning feeder collar and glowing heat vents
//   Damage    -> a longer, heavier barrel whose steel changes colour, then a muzzle brake
//   Rubber    -> a spring coil wound round the barrel
//   Drill tip -> a ring of drill teeth that whirls round the muzzle
// Every part samples one 16 px pixel atlas (plus a glow map for lamps, loaded pips and hot vents)
// through one shared material, merged into three meshes: body (static), drum (turns one chamber per
// shot) and spin (whirls round the barrel axis). The geometry is rebuilt only when a tier changes.
import * as THREE from 'three';
import { lambert, canvasTex, addGlow } from '../ps1.js';
import { hueRamp } from './world.js';
import { rng } from './px.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const TS = 16, COLS = 8;
const TILES = ['iron', 'ironT', 'dark', 'brass', 'wood', 'muz', 'fin', 'drumS', 'drumC', 'pipOn', 'pipOff', 'coil', 'drill', 'lamp', 'haz', 'vent', 'bar0', 'bar1', 'bar2', 'bar3', 'bar4', 'bar5'];
const BARREL = [0x8a6e34, 0x6c727a, 0x3a4a6c, 0xa05a36, 0x8a2424, 0xc8b060];   // brass, steel, blued, copper, crimson, white gold
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
export const launcherName = mk => 'LAUNCHER MK ' + (ROMAN[mk - 1] || mk);

const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const cl = (a, i) => a[Math.max(0, Math.min(a.length - 1, i))];

let atlas = null;
function getAtlas() {
  if (atlas) return atlas;
  const rows = Math.ceil(TILES.length / COLS), W = COLS * TS, H = rows * TS;
  const col = document.createElement('canvas'), glow = document.createElement('canvas');
  col.width = glow.width = W; col.height = glow.height = H;
  const cg = col.getContext('2d'), gg = glow.getContext('2d'); gg.fillStyle = '#000'; gg.fillRect(0, 0, W, H);
  const R = {};
  TILES.forEach((k, i) => { R[k] = [(i % COLS) * TS, Math.floor(i / COLS) * TS, TS, TS]; });
  const IRON = hueRamp(0x46484e, 7, 3, { up: 0.07 }), BRASS = hueRamp(0x8a7040, 7, 3, { up: 0.08 }), WOOD = hueRamp(0x5a3a22, 7, 3);
  const STEEL = hueRamp(0x7a8088, 7, 3, { up: 0.09 }), AMB = [[58, 26, 4], [122, 58, 8], [200, 102, 26], [255, 179, 71], [255, 216, 144], [255, 244, 216]];
  for (const k of TILES) {
    const [ox, oy] = R[k], r = rng(ox * 31 + oy * 7 + 3);
    const p = (x, y, c) => { if (x < 0 || y < 0 || x >= TS || y >= TS) return; cg.fillStyle = css(c); cg.fillRect(ox + x, oy + y, 1, 1); };
    const g = (x, y, c) => { gg.fillStyle = css(c); gg.fillRect(ox + x, oy + y, 1, 1); };
    const fill = (rp, b, n = 0.3) => { for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const q = r(); p(x, y, cl(rp, b + (q < n / 2 ? -1 : q > 1 - n / 2 ? 1 : 0))); } };
    const rivet = (x, y, rp) => { p(x, y, rp[6]); p(x + 1, y, rp[4]); p(x, y + 1, rp[4]); p(x + 1, y + 1, rp[1]); };
    const frame = rp => { for (let i = 0; i < TS; i++) { p(i, 0, rp[5]); p(0, i, rp[4]); p(i, TS - 1, rp[0]); p(TS - 1, i, rp[1]); } };
    if (k === 'iron' || k === 'ironT' || k === 'dark') {
      fill(IRON, k === 'dark' ? 1 : 2);
      if (k !== 'dark') { frame(IRON); rivet(2, 2, IRON); rivet(12, 2, IRON); rivet(2, 12, IRON); rivet(12, 12, IRON); }
      if (k === 'ironT') for (let x = 4; x < 12; x += 2) for (let y = 4; y < 12; y++) p(x, y, IRON[0]);
      if (k === 'iron') for (let i = 0; i < 4; i++) p(5 + i, 7 + (i & 1), IRON[5]);
    } else if (k === 'brass') { fill(BRASS, 2); frame(BRASS); for (let y = 3; y < TS; y += 5) for (let x = 1; x < TS - 1; x++) p(x, y, BRASS[1]); }
    else if (k === 'wood') {
      fill(WOOD, 2, 0.15);
      for (let l = 0; l < 4; l++) { const ph = r() * 6; for (let x = 0; x < TS; x++) p(x, 2 + l * 4 + Math.round(Math.sin(x / 3 + ph) * 0.7), WOOD[1]); }
      p(9, 6, WOOD[0]); p(10, 6, WOOD[0]);
    } else if (k === 'muz') {
      fill(IRON, 3); frame(IRON);
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 5.5) p(x, y, d < 4 ? [6, 5, 4] : IRON[0]); else if (d < 6.5) p(x, y, IRON[5]); }
    } else if (k === 'fin') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) p(x, y, cl(STEEL, 2 + ((x + y) % 5 === 0 ? 1 : 0)));
      for (let i = 0; i < TS; i++) { p(i, 0, STEEL[6]); p(i, 1, STEEL[5]); p(i, TS - 1, STEEL[0]); }
    } else if (k === 'drumS') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) p(x, y, cl(IRON, x % 4 === 0 ? 1 : x % 4 === 1 ? 4 : 3));
      for (let x = 0; x < TS; x++) { p(x, 0, BRASS[3]); p(x, 1, BRASS[1]); p(x, TS - 2, BRASS[4]); p(x, TS - 1, BRASS[2]); }
      for (let x = 2; x < TS; x += 4) { p(x, 3, IRON[6]); p(x, 12, IRON[6]); }
    } else if (k === 'drumC') {
      fill(IRON, 2);
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 6.6) p(x, y, BRASS[3]); else if (d > 5.8) p(x, y, BRASS[1]); else if (d < 2) p(x, y, BRASS[4]); else if (d < 2.8) p(x, y, IRON[0]); }
    } else if (k === 'pipOn' || k === 'lamp') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5), i = k === 'lamp' ? (y < 3 ? 5 : 3 + ((x + y) % 4 === 0 ? 1 : 0)) : d < 2.5 ? 5 : d < 4.5 ? 4 : d < 6 ? 3 : d < 7.2 ? 2 : 0;
        p(x, y, AMB[i]); g(x, y, AMB[Math.max(0, i - (k === 'lamp' ? 1 : 0))]);
      }
      if (k === 'pipOn') { p(5, 5, [255, 255, 255]); g(5, 5, [255, 255, 255]); }
    } else if (k === 'pipOff') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const d = Math.hypot(x - 7.5, y - 7.5); p(x, y, d < 4.5 ? [10, 9, 12] : d < 6 ? IRON[1] : d < 7.2 ? IRON[3] : IRON[0]); }
    } else if (k === 'coil') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const s = (x + 2 * y) % 8; p(x, y, cl(STEEL, s < 2 ? 6 : s < 4 ? 4 : s < 6 ? 3 : 1)); }
    } else if (k === 'drill') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const s = (x + y) % 6; p(x, y, s < 2 ? STEEL[6] : s < 4 ? cl(BRASS, 4) : STEEL[1]); }
    } else if (k === 'haz') {
      for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) p(x, y, ((x + y) % 8) < 4 ? [190, 140, 30] : [26, 22, 18]);
      frame(IRON);
    } else if (k === 'vent') {
      fill(IRON, 1); frame(IRON);
      for (let y = 3; y < TS - 2; y += 3) for (let x = 2; x < TS - 2; x++) { const c = AMB[x % 5 === 0 ? 3 : 2]; p(x, y, c); g(x, y, AMB[1]); p(x, y + 1, IRON[0]); }
    } else if (k.startsWith('bar')) {
      const t = +k[3], rp = hueRamp(BARREL[t], 7, 3, { up: 0.08 });
      fill(rp, 3, 0.25);
      for (let x = 0; x < TS; x++) { p(x, 0, rp[5]); p(x, 1, rp[4]); p(x, TS - 1, rp[0]); }
      for (let y = 2; y < TS - 1; y += 5) for (let x = 0; x < TS; x++) {
        p(x, y, t >= 4 ? AMB[t === 5 ? 4 : 2] : rp[1]);
        if (t >= 4) g(x, y, AMB[t === 5 ? 3 : 1]);
      }
    }
  }
  const sharp = t => { t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };   // no mips: tiles must not bleed
  const mat = lambert({ map: sharp(canvasTex(col, false)), color: 0xc8c4c0 });   // a little muted: the wall, not the gun, is the subject
  addGlow(mat, sharp(canvasTex(glow, false)), 1.2);
  atlas = { mat, R, W, H };
  return atlas;
}

// atlas rect remap (canvas pixels; flipY textures: v = 1 is the canvas top), inset a quarter pixel
function uvInto(uv, i, r, A) {
  const u = uv.getX(i), v = uv.getY(i);
  uv.setXY(i, (r[0] + 0.25 + u * (r[2] - 0.5)) / A.W, 1 - (r[1] + 0.25 + (1 - v) * (r[3] - 0.5)) / A.H);
}
const all = (geo, tile, A) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uvInto(uv, i, A.R[tile], A); geo.clearGroups(); return geo; };
// box with one tile or six (BoxGeometry face order: +x, -x, +y, -y, +z, -z)
function box(A, w, h, d, x, y, z, f) {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, F = Array.isArray(f) ? f : [f, f, f, f, f, f];
  for (let i = 0; i < 24; i++) uvInto(uv, i, A.R[F[i >> 2]], A);
  geo.clearGroups(); geo.translate(x, y, z); return geo;
}
// cylinder along z (its +y "top" cap turns to face the camera, +z)
function cylZ(A, rb, rf, len, seg, side, cap, x, y, z, capF = cap) {
  const geo = new THREE.CylinderGeometry(rb, rf, len, seg), uv = geo.attributes.uv, ix = geo.index, done = new Set();
  for (const gr of geo.groups) for (let i = gr.start; i < gr.start + gr.count; i++) {
    const v = ix.getX(i); if (done.has(v)) continue; done.add(v);
    uvInto(uv, v, A.R[gr.materialIndex === 0 ? side : gr.materialIndex === 1 ? cap : capF], A);
  }
  geo.clearGroups(); geo.rotateX(Math.PI / 2); geo.translate(x, y, z); return geo;
}
const merge = geos => { const g = mergeGeometries(geos, false); for (const x of geos) x.dispose(); return g; };

const at = (l, th) => th.filter(t => l >= t).length;
// Visual tiers from the existing upgrade levels (no save field): five parts 0..5 and an overall MK 1..6
export function launcherTiers(up = {}) {
  const t = {
    mag: at(up.balls || 0, [1, 4, 8, 13, 19]),
    rate: at(up.rate || 0, [2, 5, 9, 14, 20]),
    dmg: at(up.dmg || 0, [3, 8, 15, 25, 40]),
    coil: at(up.rubber || 0, [1, 4, 8, 13, 18]),
    drill: at(up.drill || 0, [1, 2, 3, 4, 6]),
  };
  const sum = t.mag + t.rate + t.dmg + Math.max(t.coil, t.drill);
  t.mk = 1 + at(sum, [3, 7, 11, 15, 18]);
  t.sig = [t.mag, t.rate, t.dmg, t.coil, t.drill, t.mk].join('');
  return t;
}

// Build the three merged meshes for a tier set. Returns { body, drum, spin, pips, chambers, muzzleZ }.
// body is in gun space; drum and spin are positioned at their own axis and turn about local z.
export function buildLauncher(t) {
  const A = getAtlas(), B = [], D = [], S = [];
  // receiver, grip and the top plate the loaded ball sits on
  B.push(box(A, 0.22, 0.2, 0.7, 0, 0, 0, ['iron', 'iron', 'ironT', 'dark', 'iron', 'iron']));
  B.push(box(A, 0.14, 0.28, 0.16, 0, 0, 0, 'wood').rotateX(0.35).translate(0, -0.2, 0.18));
  B.push(box(A, 0.26, 0.05, 0.3, 0, 0.11, -0.05, 'brass'));
  B.push(box(A, 0.05, 0.1, 0.4, 0.12, 0, -0.1, ['lamp', 'lamp', 'lamp', 'dark', 'lamp', 'lamp']));   // the amber status lamp on the right flank
  // barrel: a square tube at first, round and longer with damage
  const d = t.dmg, L = 0.55 + 0.07 * d, br = 0.065 + 0.008 * d, rear = -0.275, front = rear - L, bz = (rear + front) / 2, bt = 'bar' + d;
  if (d === 0) B.push(box(A, 0.13, 0.13, L, 0, 0.04, bz, [bt, bt, bt, bt, 'muz', 'muz']));
  else B.push(cylZ(A, br, br, L, 8, bt, 'muz', 0, 0.04, bz));
  if (d >= 2) B.push(box(A, 0.04, 0.05, L * 0.8, 0, 0.04 + br + 0.02, bz - L * 0.05, 'dark'));   // top rib
  let mf = front - 0.03;
  if (d < 3) B.push(box(A, 0.17 + 0.02 * d, 0.17 + 0.02 * d, 0.06, 0, 0.04, mf, ['dark', 'dark', 'dark', 'dark', 'muz', 'muz']));
  else {   // muzzle brake: a heavy block with side ports, doubled at the top tier
    const n = d === 5 ? 2 : 1;
    for (let i = 0; i < n; i++) B.push(box(A, 0.24, 0.2, 0.1, 0, 0.04, mf - 0.05 - i * 0.13, ['vent', 'vent', 'dark', 'dark', 'muz', 'muz']));
    mf -= 0.1 + (n - 1) * 0.13;
  }
  const muzzleFront = mf - 0.03;
  // cooling fins along the rear of the barrel; hot vents on the receiver later
  const r = t.rate, nf = [0, 2, 3, 4, 6, 8][r], fs = 0.17 + 0.02 * r + 0.01 * d;
  for (let i = 0; i < nf; i++) B.push(box(A, fs, fs, 0.016, 0, 0.04, rear - 0.05 - i * 0.045, 'fin'));
  if (r >= 4) { B.push(box(A, 0.01, 0.12, 0.34, -0.115, 0.0, 0.08, 'vent')); B.push(box(A, 0.16, 0.01, 0.16, 0, 0.101, 0.22, 'vent')); }
  // spring coil wound round the front of the barrel (rubber)
  const c = t.coil, rings = c ? 2 + 2 * c : 0, coilR = br + 0.03 + (d === 0 ? 0.01 : 0);
  for (let i = 0; i < rings; i++) {
    const tor = all(new THREE.TorusGeometry(coilR, 0.011 + 0.002 * c, 3, 8), 'coil', A);
    tor.rotateY(0.18); tor.translate(0, 0.04, front + 0.06 + i * Math.min(0.045, (L * 0.55) / rings));
    B.push(tor);
  }
  // overall MK dressing: armour plate, a battery pack on the stock, a second lamp
  if (t.mk >= 3) B.push(box(A, 0.012, 0.13, 0.42, -0.118, -0.01, -0.05, ['haz', 'haz', 'dark', 'dark', 'dark', 'dark']));
  if (t.mk >= 4) B.push(box(A, 0.16, 0.1, 0.16, 0, 0.12, 0.27, ['iron', 'iron', 'ironT', 'dark', 'vent', 'iron']));
  if (t.mk >= 5) B.push(box(A, 0.045, 0.06, 0.18, -0.09, 0.15, -0.22, ['lamp', 'lamp', 'lamp', 'dark', 'lamp', 'lamp']));
  if (t.mk >= 6) B.push(box(A, 0.3, 0.02, 0.5, 0, -0.105, -0.1, ['haz', 'haz', 'dark', 'dark', 'haz', 'haz']));
  // drum magazine on the left flank: wider with more chambers, a pip per chamber on its back cap
  const m = t.mag, chambers = [0, 4, 6, 8, 10, 12][m], pips = [];
  let drumPos = null;
  if (m) {
    const R = 0.075 + 0.017 * m, len = 0.2 + 0.035 * m;
    drumPos = new THREE.Vector3(-0.11 - R + 0.02, -0.02 - 0.012 * m, -0.04);
    D.push(cylZ(A, R, R, len, Math.max(8, chambers), 'drumS', 'drumC', 0, 0, 0, 'dark'));
    D.push(cylZ(A, 0.025, 0.025, len + 0.04, 6, 'brass', 'brass', 0, 0, 0));
    // feed throat into the receiver (static)
    B.push(box(A, Math.max(0.03, -drumPos.x - 0.11 + 0.02), 0.07, len * 0.6, (drumPos.x - 0.11) / 2 + 0.01, drumPos.y + 0.02, drumPos.z, 'dark'));
    const ps = Math.min(0.05, R * 0.42), pr = R * 0.64;
    for (let i = 0; i < chambers; i++) {
      const a = (i / chambers) * Math.PI * 2, x = Math.sin(a) * pr, y = Math.cos(a) * pr;
      D.push(box(A, ps, ps, 0.012, x, y, len / 2 + 0.006, 'pipOff'));
    }
  }
  // spin: drill teeth crown at the muzzle (drill) and a feeder collar (reload) round the barrel axis
  const dr = t.drill;
  if (dr) {
    const n = 3 + dr, tr = (d === 0 ? 0.075 : br) + 0.03, tl = 0.05 + 0.025 * dr;
    S.push(cylZ(A, tr + 0.012, tr + 0.012, 0.05, 8, 'drill', 'dark', 0, 0, muzzleFront - 0.005));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, cone = all(new THREE.ConeGeometry(0.022, tl, 4), 'drill', A);
      cone.rotateX(-Math.PI / 2); cone.translate(Math.sin(a) * tr, Math.cos(a) * tr, muzzleFront - 0.03 - tl / 2);
      S.push(cone);
    }
  }
  if (r >= 3) {
    const cr = (d === 0 ? 0.08 : br) + 0.035;
    S.push(cylZ(A, cr, cr, 0.07, 6, 'brass', 'dark', 0, 0, rear - 0.05 - nf * 0.045 - 0.05));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; S.push(box(A, 0.03, 0.03, 0.09, Math.sin(a) * (cr + 0.012), Math.cos(a) * (cr + 0.012), rear - 0.05 - nf * 0.045 - 0.05, 'vent')); }
  }
  const body = new THREE.Mesh(merge(B), A.mat);
  let drum = null, spin = null;
  if (D.length) {
    // remember each pip's UVs both ways so lit chambers can be swapped without a rebuild
    const counts = D.map(g => g.attributes.position.count), first = D.length - chambers;
    let off = 0; for (let i = 0; i < first; i++) off += counts[i];
    for (let i = 0; i < chambers; i++) {
      const off2 = off; off += counts[first + i];
      const uv = D[first + i].attributes.uv.array.slice(), on = uv.slice();
      const tmp = new THREE.BufferAttribute(on, 2); for (let j = 0; j < tmp.count; j++) { tmp.setXY(j, ...unInto(uv[j * 2], uv[j * 2 + 1], A.R.pipOff, A)); uvInto(tmp, j, A.R.pipOn, A); }
      pips.push({ at: off2, off: uv, on });
    }
    drum = new THREE.Mesh(merge(D), A.mat); drum.position.copy(drumPos);
  }
  if (S.length) { spin = new THREE.Mesh(merge(S), A.mat); spin.position.set(0, 0.04, 0); }
  return { body, drum, spin, pips, chambers, muzzleZ: muzzleFront - (dr ? 0.06 + 0.025 * dr : 0) - 0.04 };
}
// inverse of uvInto: atlas UV back to the 0..1 face UV
function unInto(u, v, r, A) { return [(u * A.W - r[0] - 0.25) / (r[2] - 0.5), 1 - ((1 - v) * A.H - r[1] - 0.25) / (r[3] - 0.5)]; }

// light the first `lit` chambers counted from `start` (wrapping); the rest show empty sockets
export function setPips(drum, pips, lit, start) {
  if (!drum) return;
  const uv = drum.geometry.attributes.uv, n = pips.length;
  for (let i = 0; i < n; i++) { const P = pips[i], src = ((i - start) % n + n) % n < lit ? P.on : P.off; uv.array.set(src, P.at * 2); }
  uv.needsUpdate = true;
}
