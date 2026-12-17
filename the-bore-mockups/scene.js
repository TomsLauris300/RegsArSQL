import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';

const QS = new URLSearchParams(location.search);
const STYLE = QS.get('style') || 'toon';
const VIEW = QS.get('view') || 'bore';

function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const PAL = {
  toon: { sky: 0x7ec8ff, fog: 0xbfe6ff, fogNear: 30, fogFar: 95, floor: 0xf2c879, cliff: 0xe08b5a, cliffB: 0xc9714a, tunnel: 0x8a5a44, tunnelB: 0x7a4c39, rib: 0x5b3423,
    stone: 0xd8c6a8, armor: 0x6f8fb0, ore: 0xc4ab8f, oreGlow: 0xff8a2a, crystal: 0x4fe3ff, tnt: 0xff4b5c, power: 0xffd23f, deep: 0x9c7c64,
    shop: 0xff6f61, roof: 0x3d5a80, tank: 0x4ecdc4, metal: 0x3d5a80, accent: 0xffd23f, lamp: 0xfff1b0, balls: [0xffe14d, 0xff4fd8, 0x4fe3ff], zap: 0x7ff6ff, boom: 0xffb020,
    hazA: '#ffd23f', hazB: '#222', signBg: '#ffffff', signFg: '#1d1d1d', rail: 0x6d6d6d, belt: 0x3a3a3a },
  voxel: { sky: 0x9fd3ff, fog: 0xd9ecff, fogNear: 30, fogFar: 110, floor: 0x8d8173, cliff: 0xa3876a, cliffB: 0x8c6f55, tunnel: 0x6e5a49, tunnelB: 0x5d4b3c, rib: 0x6b4a2b,
    strata: [0xb08d6a, 0x9c7a5a, 0xc2a07a, 0x8a6a50, 0xa98863],
    stone: 0x9a8f84, armor: 0x5f6b75, ore: 0x857a70, oreGlow: 0xff9c33, crystal: 0x7ef0ff, tnt: 0xd9452b, power: 0xffd34d, deep: 0x6d645b,
    shop: 0x7a5236, roof: 0xb5443a, tank: 0x8f9aa3, metal: 0x5f6b75, accent: 0xffd34d, lamp: 0xffcf7a, balls: [0xfff06a, 0xff7a3d, 0x7ef0ff], zap: 0x9ff8ff, boom: 0xff9c33,
    hazA: '#f2b01e', hazB: '#2a2520', signBg: '#2a2520', signFg: '#f2b01e', rail: 0x7b7b7b, belt: 0x3c3835 },
  low: { sky: 0xff9a8b, sky2: 0x5b4bb5, fog: 0xc97bb5, fogNear: 18, fogFar: 75, floor: 0xe8a87c, cliff: 0xc38d9e, cliffB: 0xa8748a, tunnel: 0x4a3a86, tunnelB: 0x3d2f72, rib: 0x2b2156,
    stone: 0x9f86c0, armor: 0x5e548e, ore: 0x8e78b0, oreGlow: 0xffd166, crystal: 0x06d6a0, tnt: 0xef476f, power: 0xffd166, deep: 0x5e548e,
    shop: 0xf7f0e8, roof: 0xef476f, tank: 0x118ab2, metal: 0x2b2156, accent: 0xffd166, lamp: 0xffe3a3, balls: [0xffd166, 0xef476f, 0x06d6a0], zap: 0x9bf6ff, boom: 0xffd166,
    hazA: '#ffd166', hazB: '#2b2156', signBg: '#f7f0e8', signFg: '#2b2156', rail: 0x2b2156, belt: 0x2b2156 },
  neon: { sky: 0x05030f, fog: 0x0b0520, fogNear: 20, fogFar: 85, floor: 0x07051a, cliff: 0x0a0818, cliffB: 0x0a0818, tunnel: 0x08061a, tunnelB: 0x08061a, rib: 0x0a0818,
    stone: 0x0d0a2a, armor: 0x0d0a2a, ore: 0x0d0a2a, oreGlow: 0xffb000, crystal: 0x7df9ff, tnt: 0xff4060, power: 0xffe14d, deep: 0x0d0a2a,
    shop: 0x0d0a2a, roof: 0x0d0a2a, tank: 0x0d0a2a, metal: 0x0d0a2a, accent: 0x7df9ff, lamp: 0xff2fa8, balls: [0x39ff88, 0xff2fa8, 0x7df9ff], zap: 0x7df9ff, boom: 0xff2fa8,
    edge: { cliff: 0x5a2bd6, tunnel: 0x7df9ff, rib: 0xff2fa8, stone: 0x6b5cff, armor: 0xb8c4ff, ore: 0xffb000, crystal: 0x7df9ff, tnt: 0xff4060, power: 0xffe14d, deep: 0x3b2b9a, shop: 0xff2fa8, tank: 0x39ff88, metal: 0x7df9ff, rail: 0xff2fa8, belt: 0x7df9ff },
    hazA: '#ff2fa8', hazB: '#120626', signBg: '#120626', signFg: '#7df9ff', rail: 0x0a0818, belt: 0x0a0818 },
  ps1: { sky: 0x0b0a08, fog: 0x15110d, fogNear: 6, fogFar: 46, floor: 0x5a4c3e, cliff: 0x4b4036, cliffB: 0x3d342c, tunnel: 0x4a3e33, tunnelB: 0x3b3129, rib: 0x5a3a22,
    stone: 0x7a6e62, armor: 0x55606a, ore: 0x6e6155, oreGlow: 0xff9a2e, crystal: 0x6fe3ff, tnt: 0x8a2a1a, power: 0xd9b030, deep: 0x4a4038,
    shop: 0x5e5245, roof: 0x3a2f26, tank: 0x6a6a62, metal: 0x4a4a46, accent: 0xffb347, lamp: 0xffb347, balls: [0xffe08a, 0xff7a1a, 0x8fd8ff], zap: 0xbfefff, boom: 0xff7a1a,
    hazA: '#d9a21e', hazB: '#1a1612', signBg: '#1a1612', signFg: '#d9a21e', rail: 0x5a5a55, belt: 0x2b2620 },
};
const P = PAL[STYLE];
const BIOME = QS.get('biome');
const DOFF = BIOME === 'magma' ? 60 : BIOME === 'crystal' ? 120 : 0;
if (BIOME === 'magma') Object.assign(P, { sky: 0x1a0805, fog: 0x3a1206, fogNear: 8, fogFar: 58, tunnel: 0x2e201c, tunnelB: 0x221714, strata: [0x3a2620, 0x2a1d1a, 0x4a2a1e, 0x30201a], rib: 0x26262a,
  stone: 0x4e3c34, deep: 0x3a2a24, ore: 0x4e3c34, oreGlow: 0xff5a1a, lamp: 0xff8a3a, crystal: 0xffb020, armor: 0x3d4248, tnt: 0xb02a1a, power: 0xffd34d, floor: 0x2e201c });
if (BIOME === 'crystal') Object.assign(P, { sky: 0x0a0820, fog: 0x1a1440, fogNear: 10, fogFar: 70, tunnel: 0x2e2860, tunnelB: 0x241f50, strata: [0x2e2860, 0x3a3270, 0x262050, 0x342c68], rib: 0x8a86c8,
  stone: 0x6a64a8, deep: 0x4a4488, ore: 0x6a64a8, oreGlow: 0xff6ad5, crystal: 0x7ef0ff, lamp: 0xaef6ff, armor: 0x3e3a70, power: 0xffd34d, floor: 0x241f50 });
const R = rng(42);
const VOX = STYLE === 'voxel';
const LOW = STYLE === 'low';
const NEON = STYLE === 'neon';
const PS1 = STYLE === 'ps1';

// ---------- renderer ----------
const W = 1280, H = 720;
const renderer = new THREE.WebGLRenderer({ antialias: !PS1, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(W, H);
renderer.shadowMap.enabled = !NEON && !PS1;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = NEON ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(P.sky);
scene.fog = new THREE.Fog(P.fog, P.fogNear, P.fogFar);
if (LOW) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#5b4bb5'); gr.addColorStop(0.55, '#c97bb5'); gr.addColorStop(1, '#ff9a8b');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
if (STYLE === 'toon' || VOX) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, VOX ? '#5fa8f0' : '#4aa8ff'); gr.addColorStop(1, VOX ? '#e6f2ff' : '#c9ecff');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}

const camera = new THREE.PerspectiveCamera(70, W / H, 0.05, 200);
if (VIEW === 'bore' && BIOME === 'crystal') { camera.position.set(-1.3, 1.55, -0.5); camera.lookAt(0.6, 3.0, -30); }
else if (VIEW === 'bore' && BIOME === 'magma') { camera.position.set(1.2, 1.8, 0.4); camera.lookAt(-0.7, 2.2, -30); }
else if (VIEW === 'bore') { camera.position.set(0.4, 1.7, 0.6); camera.lookAt(-0.3, 2.45, -30); }
else if (VIEW === 'auto') { camera.position.set(2.0, 7.0, 15.2); camera.lookAt(-0.6, 0.6, -1); }
else { camera.position.set(-1.0, 1.8, 14); camera.lookAt(-0.6, 2.9, -20); }
scene.add(camera);

// ---------- materials ----------
const gradMap = (() => { const d = new Uint8Array([70, 160, 255]); const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const texCache = {};
function noiseTex(hex) {
  if (texCache[hex]) return texCache[hex];
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const col = new THREE.Color(hex); const r2 = rng(hex);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const k = 0.7 + r2() * 0.45 - ((y % 8 === 0) ? 0.15 : 0); g.fillStyle = `rgb(${Math.min(255, col.r * 255 * k) | 0},${Math.min(255, col.g * 255 * k) | 0},${Math.min(255, col.b * 255 * k) | 0})`; g.fillRect(x, y, 1, 1); }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; texCache[hex] = t; return t;
}
const matCache = {};
function M(hex, o = {}) {
  const key = hex + JSON.stringify(o);
  if (matCache[key]) return matCache[key];
  let m;
  if (o.glow) m = new THREE.MeshBasicMaterial({ color: hex, transparent: !!o.opacity, opacity: o.opacity ?? 1, fog: !o.nofog, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !o.add });
  else if (STYLE === 'toon') m = new THREE.MeshToonMaterial({ color: hex, gradientMap: gradMap });
  else if (VOX) m = new THREE.MeshLambertMaterial({ color: hex });
  else if (LOW) m = new THREE.MeshStandardMaterial({ color: hex, flatShading: true, roughness: 0.85, metalness: 0.05 });
  else if (NEON) m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.4, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  else if (PS1) { m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: noiseTex(hex) }); }
  matCache[key] = m; return m;
}

// ---------- voxel accumulator ----------
const voxGroups = {};
function pushVox(x, y, z, s, hex, glow) {
  const k = (glow ? 'g' : 'l') + s;
  (voxGroups[k] ||= { s, glow, list: [] }).list.push([x, y, z, hex]);
}
function flushVox() {
  const m4 = new THREE.Matrix4(); const col = new THREE.Color();
  for (const k in voxGroups) {
    const g = voxGroups[k];
    const geo = new THREE.BoxGeometry(g.s, g.s, g.s);
    const mat = g.glow ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshLambertMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, mat, g.list.length);
    g.list.forEach(([x, y, z, hex], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); col.setHex(hex); if (!g.glow) col.multiplyScalar(0.9 + R() * 0.2); im.setColorAt(i, col); });
    im.castShadow = !g.glow; im.receiveShadow = !g.glow;
    scene.add(im);
  }
}
function jit(hex, a = 0.08) { const c = new THREE.Color(hex); c.multiplyScalar(1 - a + R() * a * 2); return c.getHex(); }

// ---------- primitives ----------
const edgeMats = {};
function addEdges(mesh, role) {
  if (!NEON) return;
  const ec = P.edge[role] ?? 0x6b5cff;
  const em = edgeMats[ec] ||= new THREE.LineBasicMaterial({ color: ec });
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), em);
  mesh.add(l);
}
function jitterGeo(geo, amt, r = R) {
  const p = geo.attributes.position; const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i).toFixed(3), p.getY(i).toFixed(3), p.getZ(i).toFixed(3)].join();
    if (!map.has(key)) map.set(key, [(r() - 0.5) * amt, (r() - 0.5) * amt, (r() - 0.5) * amt]);
    const d = map.get(key); p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  geo.computeVertexNormals(); return geo;
}
// box with min corner semantics via center
function box(w, h, d, x, y, z, hex, o = {}) {
  if (VOX && !o.noVox) {
    const v = o.v ?? 0.5;
    const nx = Math.max(1, Math.round(w / v)), ny = Math.max(1, Math.round(h / v)), nz = Math.max(1, Math.round(d / v));
    const sx = w / nx;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      // shell only for big ones
      if (nx > 2 && ny > 2 && nz > 2 && i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nz - 1) continue;
      const px = x - w / 2 + (i + 0.5) * w / nx, py = y - h / 2 + (j + 0.5) * h / ny, pz = z - d / 2 + (k + 0.5) * d / nz;
      let c = o.colorAt ? o.colorAt(px, py, pz) : hex;
      pushVox(px, py, pz, sx, o.glow ? c : jit(c, o.jit ?? 0.08), !!o.glow);
    }
    return null;
  }
  let geo = new THREE.BoxGeometry(w, h, d, o.seg ?? 1, o.seg ?? 1, o.seg ?? 1);
  if (LOW && o.facet) geo = jitterGeo(geo.toNonIndexed ? geo : geo, o.facet);
  const mesh = new THREE.Mesh(geo, M(hex, o));
  mesh.position.set(x, y, z);
  if (o.rot) mesh.rotation.set(...o.rot);
  mesh.castShadow = !o.glow; mesh.receiveShadow = !o.glow;
  scene.add(mesh); if (o.role) addEdges(mesh, o.role);
  return mesh;
}
function cyl(r, h, x, y, z, hex, o = {}) {
  if (VOX && !o.noVox) {
    const v = o.v ?? 0.5;
    for (let a = -r; a <= r; a += v) for (let b = -r; b <= r; b += v) {
      const dd = Math.hypot(a, b); if (dd > r || dd < r - v * 1.5) continue;
      for (let yy = 0; yy < h; yy += v) pushVox(x + a, y - h / 2 + yy + v / 2, z + b, v, jit(o.colorAt ? o.colorAt(yy) : hex), !!o.glow);
    }
    for (let a = -r; a <= r; a += v) for (let b = -r; b <= r; b += v) if (Math.hypot(a, b) <= r) pushVox(x + a, y + h / 2 - v / 2, z + b, v, jit(o.top ?? hex), false);
    return null;
  }
  const m = new THREE.Mesh(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.segs ?? (LOW || PS1 ? 8 : 24)), M(hex, o));
  m.position.set(x, y, z); if (o.rot) m.rotation.set(...o.rot); m.castShadow = !o.glow; m.receiveShadow = true; scene.add(m); if (o.role) addEdges(m, o.role); return m;
}
function sphere(r, x, y, z, hex, o = {}) {
  if (VOX && !o.noVox) { box(r * 1.6, r * 1.6, r * 1.6, x, y, z, hex, { ...o, v: r * 0.8 }); return null; }
  const geo = o.ico ? new THREE.IcosahedronGeometry(r, o.detail ?? 0) : new THREE.SphereGeometry(r, LOW || PS1 ? 8 : 24, LOW || PS1 ? 6 : 16);
  const m = new THREE.Mesh(geo, M(hex, o)); m.position.set(x, y, z); scene.add(m); if (o.role) addEdges(m, o.role); return m;
}
function textTex(text, bg, fg, w = 512, h = 128, size = 72, font = 'bold') {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `${font} ${size}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (PS1 || VOX) { g.imageSmoothingEnabled = false; }
  g.fillText(text, w / 2, h / 2 + 4); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (PS1) t.magFilter = THREE.NearestFilter; return t;
}
function sign(text, w, h, x, y, z, ry = 0, o = {}) {
  const t = textTex(text, o.bg ?? P.signBg, o.fg ?? P.signFg, 512, Math.round(512 * h / w), o.size ?? Math.round(512 * h / w * 0.6));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), NEON || o.glowSign ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshLambertMaterial({ map: t }));
  m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
}
function hazardTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = P.hazB; g.fillRect(0, 0, 64, 64); g.fillStyle = P.hazA;
  for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - 64, 64); g.lineTo(i - 64, 64); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; if (PS1 || VOX) t.magFilter = THREE.NearestFilter; return t;
}
function hazardBar(w, h, x, y, z, vertical) {
  if (VOX) { // striped voxels
    const v = 0.5; const n = Math.round((vertical ? h : w) / v);
    for (let i = 0; i < n; i++) { const c = (i % 2) ? new THREE.Color(P.hazA).getHex() : new THREE.Color(P.hazB).getHex(); const px = vertical ? x : x - w / 2 + (i + 0.5) * v; const py = vertical ? y - h / 2 + (i + 0.5) * v : y; pushVox(px, py, z, v, c, false); }
    return;
  }
  const t = hazardTex(); t.repeat.set(vertical ? 1 : w / 1, vertical ? h / 1 : 1);
  const mat = NEON ? new THREE.MeshBasicMaterial({ map: t }) : (STYLE === 'toon' ? new THREE.MeshToonMaterial({ map: t, gradientMap: gradMap }) : new THREE.MeshLambertMaterial({ map: t }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.5), mat); m.position.set(x, y, z); m.castShadow = true; scene.add(m);
}

// ---------- lights ----------
if (NEON) { scene.add(new THREE.AmbientLight(0x4030a0, 0.3)); }
else if (PS1) { scene.add(new THREE.AmbientLight(0x9a8060, 3.0)); scene.add(new THREE.HemisphereLight(0xffcc88, 0x201810, 1.0)); for (const x of [-9, 9]) { const sl = new THREE.SpotLight(0xffb347, 320, 34, 0.8, 0.6, 1.4); sl.position.set(x, 11, 10); sl.target.position.set(x * 0.5, 0, 2); scene.add(sl, sl.target); } }
else {
  scene.add(new THREE.HemisphereLight(LOW ? 0xffc6d9 : 0xdff1ff, LOW ? 0x5b4bb5 : 0x8a6a50, STYLE === 'toon' ? 1.4 : 1.1));
  const sun = new THREE.DirectionalLight(LOW ? 0xffd6a5 : 0xffffff, STYLE === 'toon' ? 2.2 : 2.0);
  sun.position.set(-14, 22, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 }); sun.shadow.bias = -0.0005;
  scene.add(sun);
}

// ---------- arena (quarry pit) ----------
const strataAt = (y) => P.strata ? P.strata[Math.floor((y + 0.01) / 1.5) % P.strata.length] : P.cliff;
box(34, 0.5, 22, 0, -0.25, 10, P.floor, { v: 1, role: 'cliff', seg: LOW ? 10 : 1, facet: 0.35, colorAt: VOX ? (x, y, z) => ((Math.floor(x) + Math.floor(z)) % 7 === 0 ? 0x7d7266 : P.floor) : undefined });
// back cliff wall with tunnel mouth (x -4..4, y 0..6)
box(13, 12, 2, -10.5, 6, -1, P.cliff, { v: 1, role: 'cliff', seg: LOW ? 6 : 1, facet: 0.8, colorAt: VOX ? (x, y) => strataAt(y) : undefined });
box(13, 12, 2, 10.5, 6, -1, P.cliff, { v: 1, role: 'cliff', seg: LOW ? 6 : 1, facet: 0.8, colorAt: VOX ? (x, y) => strataAt(y) : undefined });
box(8, 6, 2, 0, 9, -1, P.cliffB, { v: 1, role: 'cliff', seg: LOW ? 4 : 1, facet: 0.6, colorAt: VOX ? (x, y) => strataAt(y) : undefined });
// side cliffs
box(2, 12, 22, -17, 6, 10, P.cliffB, { v: 1, role: 'cliff', seg: LOW ? 6 : 1, facet: 0.9, colorAt: VOX ? (x, y) => strataAt(y) : undefined });
box(2, 12, 22, 17, 6, 10, P.cliffB, { v: 1, role: 'cliff', seg: LOW ? 6 : 1, facet: 0.9, colorAt: VOX ? (x, y) => strataAt(y) : undefined });
if (LOW) { // faceted boulders on cliff tops
  for (let i = 0; i < 10; i++) { const m = sphere(1.5 + R() * 2, -16 + i * 3.5, 12 + R(), -1.5, i % 2 ? P.cliff : P.cliffB, { ico: true }); }
}
// mouth frame with hazard stripes
hazardBar(9.2, 0.6, 0, 6.3, 0.1, false);
hazardBar(0.6, 6.6, -4.3, 3.3, 0.1, true);
hazardBar(0.6, 6.6, 4.3, 3.3, 0.1, true);
sign('THE BORE', 6, 1.1, 0, 7.4, 0.05, 0, { glowSign: true, size: 80 });

// ---------- tunnel ----------
const TL = 70;
box(1, 7, TL, -4.5, 3.5, -TL / 2, P.tunnel, { v: 0.5, role: 'tunnel', seg: LOW ? 12 : 1, facet: 0.5, colorAt: VOX ? (x, y, z) => (R() < 0.04 ? P.oreGlow : strataAt(y)) : undefined });
box(1, 7, TL, 4.5, 3.5, -TL / 2, P.tunnel, { v: 0.5, role: 'tunnel', seg: LOW ? 12 : 1, facet: 0.5, colorAt: VOX ? (x, y, z) => (R() < 0.04 ? P.oreGlow : strataAt(y)) : undefined });
box(10, 1, TL, 0, 6.5, -TL / 2, P.tunnelB, { v: 0.5, role: 'tunnel', seg: LOW ? 10 : 1, facet: 0.4, colorAt: VOX ? () => P.tunnelB : undefined });
box(8, 0.2, TL, 0, -0.1, -TL / 2, P.tunnelB, { v: 0.5, role: 'tunnel' });
// ribs + lamps
let lampCount = 0;
for (let z = -2; z > -TL; z -= 5) {
  box(0.4, 6, 0.4, -3.8, 3, z, P.rib, { v: 0.25, role: 'rib' });
  box(0.4, 6, 0.4, 3.8, 3, z, P.rib, { v: 0.25, role: 'rib' });
  box(8, 0.4, 0.4, 0, 5.8, z, P.rib, { v: 0.25, role: 'rib' });
  box(0.3, 0.2, 0.3, 0, 5.45, z, P.lamp, { glow: true, noVox: false, v: 0.25 });
  if (NEON) { const nc = (Math.abs(z) / 5) % 2 ? 0xff2fa8 : 0x7df9ff; box(0.06, 6, 0.06, -3.58, 3, z + 0.21, nc, { glow: true }); box(0.06, 6, 0.06, 3.58, 3, z + 0.21, nc, { glow: true }); box(7.2, 0.06, 0.06, 0, 5.58, z + 0.21, nc, { glow: true }); }
  if (lampCount < 7 && !NEON) {
    const l = new THREE.PointLight(P.lamp, PS1 ? 16 : 6, PS1 ? 13 : 10, 1.6); l.position.set(0, 5, z); scene.add(l); lampCount++;
  }
}
if (NEON) { // neon strip lights along tunnel
  for (const yy of [1, 2, 3, 4, 5]) for (const sx of [-3.98, 3.98]) box(0.03, 0.03, TL, sx, yy, -TL / 2, 0x5a2bd6, { glow: true });
  for (let zz = 0; zz > -TL; zz -= 1.5) for (const sx of [-3.98, 3.98]) box(0.03, 6, 0.03, sx, 3, zz, 0x3b1f9a, { glow: true });
  box(0.08, 0.08, TL, -3.9, 0.05, -TL / 2, 0xff2fa8, { glow: true });
  box(0.08, 0.08, TL, 3.9, 0.05, -TL / 2, 0xff2fa8, { glow: true });
  box(0.08, 0.08, TL, 0, 5.95, -TL / 2, 0x7df9ff, { glow: true });
  const g = new THREE.GridHelper(34, 34, 0xff2fa8, 0xff2fa8); g.position.set(0, 0.01, 10); g.scale.z = 22 / 34; g.material.transparent = true; g.material.opacity = 0.45; scene.add(g);
}
// rails into the tunnel
for (const rx of [-0.7, 0.7]) box(0.12, 0.12, TL + 8, rx, 0.08, -TL / 2 + 4, P.rail, { noVox: VOX ? false : true, v: 0.25, role: 'rail' });
for (let z = 3; z > -TL; z -= 1.2) box(2, 0.08, 0.3, 0, 0.02, z, P.rib, { v: 0.25, role: 'rib' });
// depth markers
[[-10, `-${10 + DOFF} m`], [-20, `-${20 + DOFF} m`], [-30, `-${30 + DOFF} m`], [-40, `-${40 + DOFF} m`]].forEach(([z, t]) => sign(t, 1.6, 0.6, -3.95, 4.3, z + 1, Math.PI / 2, { size: 46 }));
[[-8, 'L1'], [-16, 'L2'], [-26, 'L3'], [-38, 'L4']].forEach(([z, t]) => sign(t, 0.8, 0.6, 3.95, 4.3, z + 1.5, -Math.PI / 2, { size: 50 }));

// ---------- block walls (layers) ----------
const TYPES = ['stone', 'stone', 'stone', 'stone', 'ore', 'ore', 'armor', 'crystal', 'tnt', 'power'];
const centers = {};
function block(x, y, z, t, opt = {}) {
  const base = { stone: P.stone, ore: P.ore, armor: P.armor, crystal: P.crystal, tnt: P.tnt, power: P.power, deep: P.deep }[t];
  const s = opt.s ?? 0.96;
  if (VOX) {
    const v = 0.24;
    const n = 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      if (i > 0 && j > 0 && i < n - 1 && j < n - 1 && k > 0 && k < n - 1) continue;
      const px = x - 0.36 + i * v, py = y - 0.36 + j * v, pz = z - 0.36 + k * v;
      let c = base, glow = false;
      if (t === 'ore' && k === n - 1 && R() < 0.35) { c = P.oreGlow; glow = true; }
      if (t === 'crystal') { glow = (i + j) % 2 === 0 && k === n - 1; c = glow ? 0xc8fbff : P.crystal; }
      if (t === 'tnt' && (j === 1 || j === 2) && k === n - 1) c = 0xf2e0c0;
      if (t === 'power' && k === n - 1 && (i === 1 || i === 2) && (j === 1 || j === 2)) { c = 0xffffff; glow = true; }
      if (t === 'armor' && k === n - 1 && (i === 0 || i === 3) && (j === 0 || j === 3)) c = 0xc9d0d6;
      if (opt.dmg && k === n - 1 && R() < 0.25) continue;
      pushVox(px, py, pz, v * 0.98, glow ? c : jit(c, 0.1), glow);
    }
    return;
  }
  const o = { role: t, seg: LOW ? 2 : 1, facet: LOW ? 0.12 : 0 };
  let mat = t;
  if (t === 'crystal' && !NEON) { box(s, s, s, x, y, z, P.crystal, { ...o, glow: STYLE !== 'toon' && !LOW, }); if (STYLE === 'toon' || LOW) box(0.5, 0.5, 0.05, x, y, z + 0.5, 0xffffff, { glow: true }); }
  else box(s, s, s, x, y, z, base, o);
  const fz = z + s / 2 + 0.01;
  if (t === 'ore') for (let i = 0; i < 4; i++) box(0.14 + R() * 0.1, 0.14 + R() * 0.1, 0.06, x - 0.3 + R() * 0.6, y - 0.3 + R() * 0.6, fz, P.oreGlow, { glow: true });
  if (t === 'armor') { box(0.7, 0.12, 0.05, x, y, fz, NEON ? 0xb8c4ff : 0xc9d0d6, { glow: NEON }); for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) box(0.09, 0.09, 0.06, x + a, y + b, fz, NEON ? 0xb8c4ff : 0xdfe6ec, { glow: NEON }); }
  if (t === 'tnt') box(s + 0.01, 0.26, s + 0.01, x, y, z, 0xf2e0c0, { glow: NEON });
  if (t === 'power') { box(0.4, 0.4, 0.06, x, y, fz, 0xffffff, { glow: true }); }
  if (t === 'crystal' && NEON) box(0.4, 0.4, 0.06, x, y, fz, P.crystal, { glow: true });
  if (NEON && (t === 'ore' || t === 'stone')) {} // edges carry it
}
function wall(z, keep, typeSeed, opts = {}) {
  const r2 = rng(typeSeed);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) {
    const x = -3.5 + c, y = 0.5 + r;
    let t = TYPES[Math.floor(r2() * TYPES.length)];
    if (opts.force && opts.force[`${r},${c}`]) t = opts.force[`${r},${c}`];
    if (opts.deep && t === 'stone') t = 'deep';
    centers[`${z}:${r},${c}`] = [x, y, z + 0.5];
    if (!keep(r, c)) continue;
    block(x, y, z, t, { dmg: opts.dmg && opts.dmg(r, c) });
  }
}
// L1 — broken through (walkable hole)
wall(-8, (r, c) => c === 0 || c === 7 || r === 5 || (r === 4 && (c === 1 || c === 6)) || (r === 0 && c === 1), 11);
// rubble from L1
for (let i = 0; i < 26; i++) {
  const x = -3 + R() * 6, z = -7 + R() * 5.5, s = 0.25 + R() * 0.45;
  if (Math.abs(x) < 1.0 && R() < 0.6) continue;
  box(s, s, s, x, s / 2, z, R() < 0.25 ? P.ore : P.stone, { v: 0.25, role: 'stone', rot: [R(), R(), R()], seg: LOW ? 1 : 1 });
}
// L2 — active target
const L2 = -16;
const holes2 = new Set(['2,3', '2,4', '3,3', '3,4', '1,4', '3,5']);
wall(L2, (r, c) => !holes2.has(`${r},${c}`), 22, { force: { '4,6': 'ore', '5,6': 'crystal', '3,6': 'ore', '4,7': 'tnt', '1,1': 'power', '2,1': 'armor' }, dmg: (r, c) => Math.abs(r - 2.5) + Math.abs(c - 3.5) < 3 });
// L3 — deeper, crystal-rich
wall(-26, () => true, 33, { force: { '2,2': 'crystal', '3,5': 'crystal', '1,6': 'crystal', '4,1': 'crystal' } });
// L4 — very deep
wall(-38, () => true, 44, { deep: true, force: { '2,3': 'power', '2,4': 'crystal', '3,3': 'crystal', '3,4': 'power' } });
wall(-52, () => true, 55, { deep: true });

// ---------- action: explosion, lightning, balls ----------
const ex = new THREE.Vector3(-1.6, 1.6, L2 + 0.8);
sphere(0.75, ex.x, ex.y, ex.z, P.boom, { glow: true, ico: true, detail: 0, opacity: 0.9, noVox: !VOX ? true : false });
for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.3, 4), M(P.boom, { glow: true })); sp.position.set(ex.x + Math.cos(a) * 0.8, ex.y + Math.sin(a) * 0.8, ex.z + 0.2); sp.rotation.z = a - Math.PI / 2; if (!VOX) scene.add(sp); }
sphere(0.4, ex.x, ex.y, ex.z, 0xffffff, { glow: true, ico: true, detail: 1, noVox: true });
if (!VOX) sphere(1.7, ex.x, ex.y, ex.z, P.boom, { glow: true, ico: true, detail: 1, opacity: 0.25, add: true, noVox: true });
{ const l = new THREE.PointLight(P.boom, NEON ? 30 : (PS1 ? 25 : 10), 12, 1.7); l.position.copy(ex).add(new THREE.Vector3(0, 0, 1.5)); scene.add(l); }
// shards
for (let i = 0; i < 22; i++) {
  const a = R() * Math.PI * 2, b = (R() - 0.3) * 1.2, d = 1.4 + R() * 2.6;
  const p = ex.clone().add(new THREE.Vector3(Math.cos(a) * d, Math.sin(a) * d * 0.8, 0.5 + R() * 3));
  const s = 0.12 + R() * 0.22;
  box(s, s, s, p.x, p.y, p.z, R() < 0.3 ? P.oreGlow : P.stone, { v: s, glow: false, rot: [R() * 3, R() * 3, 0], role: 'stone' });
}
// lightning chain
function bolt(pts, color) {
  const all = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]);
    for (let k = 0; k < 6; k++) { const t = k / 6; const p = a.clone().lerp(b, t); if (k) p.add(new THREE.Vector3((R() - 0.5) * 0.35, (R() - 0.5) * 0.35, 0)); all.push(p); }
  }
  all.push(new THREE.Vector3(...pts[pts.length - 1]));
  for (let i = 0; i < all.length - 1; i++) {
    const a = all[i], b = all[i + 1]; const len = a.distanceTo(b); const mid = a.clone().add(b).multiplyScalar(0.5);
    if (VOX) { const n = Math.ceil(len / 0.1); for (let k = 0; k < n; k++) { const p = a.clone().lerp(b, k / n); pushVox(p.x, p.y, p.z, 0.1, 0xffffff, true); } continue; }
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 5), M(0xffffff, { glow: true }));
    m.position.copy(mid); m.lookAt(b); m.rotateX(Math.PI / 2); scene.add(m);
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 6), M(color, { glow: true, opacity: 0.45, add: true }));
    g.position.copy(mid); g.lookAt(b); g.rotateX(Math.PI / 2); scene.add(g);
  }
  for (const p of pts) { if (VOX) { pushVox(p[0], p[1], p[2], 0.2, color, true); } else sphere(0.16, p[0], p[1], p[2], color, { glow: true, noVox: true }); }
  const l = new THREE.PointLight(color, 10, 8, 1.6); l.position.set(pts[1][0], pts[1][1], pts[1][2] + 1); scene.add(l);
}
bolt([[1.5, 5.5, L2 + 0.55], [2.5, 4.5, L2 + 0.55], [2.5, 3.5, L2 + 0.55], [3.5, 2.5, L2 + 0.55], [2.5, 0.5, L2 + 0.55]], P.zap);

// gun (viewmodel)
const gun = new THREE.Group(); camera.add(gun); gun.visible = VIEW !== 'auto';
gun.position.set(0.36, -0.3, -0.72); gun.rotation.set(0.04, 0.1, 0.0); gun.scale.setScalar(0.62);
function gpart(geo, hex, pos, rot, o = {}) {
  const m = new THREE.Mesh(geo, o.glow ? M(hex, { glow: true }) : M(hex)); m.position.set(...pos); if (rot) m.rotation.set(...rot); gun.add(m);
  if (NEON) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: o.edge ?? 0x7df9ff })); m.add(l); }
  if (STYLE === 'toon' && !o.glow) {}
  return m;
}
const gb = VOX ? (w, h, d) => new THREE.BoxGeometry(w, h, d) : (w, h, d) => new THREE.BoxGeometry(w, h, d);
const gunCol = { toon: [0x3d5a80, 0xffd23f, 0xff6f61], voxel: [0x5f6b75, 0xb5443a, 0x7a5236], low: [0x2b2156, 0xef476f, 0xf7f0e8], neon: [0x0d0a2a, 0x1a1450, 0x0d0a2a], ps1: [0x4a4a46, 0x6a5a40, 0x3a2f26] }[STYLE];
gpart(gb(0.22, 0.2, 0.7), gunCol[0], [0, 0, 0]);
gpart(VOX || PS1 ? gb(0.13, 0.13, 0.55) : new THREE.CylinderGeometry(0.07, 0.085, 0.55, LOW ? 6 : 18), gunCol[1], [0, 0.04, -0.55], VOX || PS1 ? null : [Math.PI / 2, 0, 0]);
gpart(VOX || PS1 ? gb(0.17, 0.17, 0.06) : new THREE.TorusGeometry(0.085, 0.025, 8, LOW ? 6 : 20), gunCol[2], [0, 0.04, -0.82], null);
gpart(gb(0.14, 0.26, 0.16), gunCol[2], [0, -0.2, 0.18], [0.35, 0, 0]);
gpart(VOX || PS1 ? gb(0.18, 0.18, 0.18) : new THREE.SphereGeometry(0.1, LOW ? 6 : 20, LOW ? 5 : 14), P.balls[0], [0, 0.19, -0.05], null, { glow: true });
gpart(gb(0.26, 0.05, 0.3), gunCol[1], [0, 0.11, -0.05]);
gpart(gb(0.04, 0.12, 0.5), P.accent, [0.12, 0.0, -0.1], null, { glow: true });
{ const l = new THREE.PointLight(P.balls[0], 1.2, 2); l.position.set(0.1, 0.4, 0); gun.add(l); }
if (!NEON) { const fill = new THREE.PointLight(0xffffff, PS1 ? 0.6 : 1.0, 3); fill.position.set(-0.3, 0.4, 0.5); camera.add(fill); }

// balls in flight
camera.updateMatrixWorld(true);
const muzzle = new THREE.Vector3(0, 0.04, -0.9); gun.localToWorld(muzzle);
const targets = [[1.0, 2.6, L2 + 1.6, 0], [-2.0, 4.4, -9.5, 1], [1.9, 2.3, -9.0, 2], [0.3, 3.4, -24.5, 0]];
targets.forEach(([x, y, z, ci], i) => {
  const end = new THREE.Vector3(x, y, z);
  const from = i === 1 ? new THREE.Vector3(3.6, 5.2, -12) : muzzle.clone().lerp(end, 0.12 + i * 0.05);
  const r = 0.2;
  const col = P.balls[ci];
  if (VOX) { box(0.36, 0.36, 0.36, x, y, z, col, { glow: true, v: 0.18 }); const n = 14; for (let k = 1; k < n; k++) { const p = end.clone().lerp(from, k / n * 0.7); pushVox(p.x, p.y, p.z, 0.2 * (1 - k / n) + 0.04, col, true); } }
  else {
    sphere(r, x, y, z, col, { glow: true, noVox: true });
    sphere(r * 2.1, x, y, z, col, { glow: true, opacity: 0.3, add: true, noVox: true });
    const len = from.distanceTo(end) * 0.6; const dir = from.clone().sub(end).normalize(); const mid = end.clone().add(dir.clone().multiplyScalar(len / 2));
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, 0.01, len, 10, 1, true), M(col, { glow: true, opacity: 0.45, add: true }));
    tr.position.copy(mid); tr.lookAt(from); tr.rotateX(Math.PI / 2); tr.rotateX(Math.PI); scene.add(tr);
  }
  const l = new THREE.PointLight(col, 4, 5, 1.6); l.position.copy(end); scene.add(l);
});
// bounce ring on tunnel wall for ricochet ball
if (!VOX) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 6, 24), M(P.balls[1], { glow: true })); ring.position.set(3.95, 5.2, -12); ring.rotation.y = Math.PI / 2; scene.add(ring); }

// ---------- arena props ----------
// workshop (left)
box(4.4, 3.2, 3.4, -7.4, 1.6, 5.2, P.shop, { v: 0.5, role: 'shop', seg: LOW ? 2 : 1, facet: 0.15 });
box(5.2, 0.4, 4.2, -7.4, 3.4, 5.2, P.roof, { v: 0.5, role: 'shop' });
box(2.4, 1.6, 0.1, -6.8, 1.5, 6.95, NEON ? 0x7df9ff : 0x2a2a2a, { v: 0.25, glow: NEON });
if (!NEON) box(2.0, 1.2, 0.05, -6.8, 1.5, 7.02, VOX ? 0x7ef0ff : (PS1 ? 0x6fd06a : 0x7df9ff), { glow: true, v: 0.25 });
sign('WORKSHOP', 3.6, 0.7, -7.4, 4.1, 7.35, 0.0, { size: 58 });
box(1.4, 0.9, 0.8, -4.4, 0.45, 7.6, P.metal, { v: 0.25, role: 'metal' }); // workbench / anvil
box(0.6, 0.25, 0.5, -4.4, 1.05, 7.6, P.accent, { v: 0.25, role: 'metal' });
// refinery (right)
cyl(1.5, 4.5, 8.6, 2.25, 3.4, P.tank, { role: 'tank', top: P.metal });
cyl(1.6, 0.3, 8.6, 4.6, 3.4, P.metal, { role: 'metal' });
box(0.5, 2.6, 0.1, 8.6, 2.0, 4.95, 0x1a1a1a, { v: 0.25 });
box(0.36, 1.6, 0.06, 8.6, 1.5, 5.0, P.oreGlow, { glow: true, v: 0.25 });
sign('REFINERY', 2.6, 0.6, 8.6, 5.4, 4.9, 0, { size: 54 });
box(2.6, 1.6, 2.2, 6.0, 0.8, 6.2, P.metal, { v: 0.5, role: 'metal' }); // furnace
box(1.4, 0.3, 0.06, 6.0, 0.9, 7.33, P.oreGlow, { glow: true, v: 0.25 });
// pipe from tunnel side into refinery
if (!VOX) {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(4.2, 5.2, -0.5), new THREE.Vector3(6.0, 5.6, 0.8), new THREE.Vector3(7.6, 5.0, 2.2), new THREE.Vector3(8.0, 4.6, 2.6)]);
  const pm = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.22, LOW || PS1 ? 6 : 12), M(P.metal)); scene.add(pm); addEdges(pm, 'metal'); pm.castShadow = true;
} else { for (let t = 0; t <= 1; t += 0.03) { const x = 4.2 + t * 3.8, y = 5.2 + Math.sin(t * Math.PI) * 0.6 - t * 0.6, z = -0.5 + t * 3.1; pushVox(Math.round(x * 4) / 4, Math.round(y * 4) / 4, Math.round(z * 4) / 4, 0.25, jit(P.metal), false); } }
// conveyor from tunnel to refinery
box(1.2, 0.5, 9, 2.6, 0.25, -1.5, P.belt, { v: 0.25, role: 'belt' });
box(5.0, 0.5, 1.2, 4.5, 0.25, 3.6, P.belt, { v: 0.25, role: 'belt' });
// drops on the belt & floor
const gemCols = [P.oreGlow, P.crystal, P.oreGlow, P.stone];
for (let i = 0; i < 16; i++) {
  const onBelt = i < 9; const x = onBelt ? 2.6 + (R() - 0.5) * 0.7 : -2.5 + R() * 5, z = onBelt ? -5 + i * 0.85 : 0.5 + R() * 3.5;
  const c = gemCols[i % 4]; const y = onBelt ? 0.65 : 0.18;
  if (VOX) pushVox(x, y, z, 0.25, c, c !== P.stone);
  else { const m = sphere(0.17, x, y, z, c, { ico: true, glow: c !== P.stone && !LOW && STYLE !== 'toon', role: 'ore' }); if (m) m.rotation.set(R() * 3, R() * 3, 0); }
}
// mine cart on rails inside the tunnel
box(1.6, 0.8, 1.2, 0, 0.6, -11.5, P.metal, { v: 0.25, role: 'metal' });
for (let i = 0; i < 6; i++) { const x = -0.5 + R(), z = -11.5 + (R() - 0.5) * 0.7; if (VOX) pushVox(x, 1.1, z, 0.25, i % 2 ? P.oreGlow : P.ore, i % 2 === 1); else sphere(0.2, x, 1.08, z, i % 2 ? P.oreGlow : P.ore, { ico: true, glow: i % 2 === 1 && !LOW, role: 'ore' }); }
// collector drone
box(1.0, 0.25, 1.0, 2.3, 4.7, -11.5, P.metal, { v: 0.25, role: 'metal' });
box(0.5, 0.15, 0.5, 2.3, 4.52, -11.5, P.accent, { glow: true, v: 0.25 });
for (const [dx, dz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) box(0.6, 0.04, 0.6, 2.3 + dx, 4.85, -11.5 + dz, NEON ? 0x7df9ff : 0x222222, { v: 0.25, glow: NEON });
{ const l = new THREE.SpotLight(P.accent, 12, 6, 0.5, 0.5); l.position.set(2.3, 4.5, -11.5); l.target.position.set(2.3, 0, -11.5); scene.add(l, l.target); }
// auto turret (automation teaser) left of mouth
cyl(0.5, 0.8, -3.0, 0.4, 2.2, P.metal, { role: 'metal' });
box(0.7, 0.5, 0.9, -3.0, 1.05, 2.2, gunCol[1], { v: 0.25, role: 'metal' });
box(0.18, 0.18, 1.1, -2.9, 1.1, 1.3, P.metal, { v: 0.25, role: 'metal', rot: [0.12, -0.08, 0] });
box(0.24, 0.24, 0.05, -3.0, 1.25, 2.67, P.accent, { glow: true, v: 0.25 });
// play-area border on floor
for (const [w, d, x, z] of [[22, 0.12, 0, 1.2], [22, 0.12, 0, 16], [0.12, 14.8, -11, 8.6], [0.12, 14.8, 11, 8.6]]) box(w, 0.03, d, x, 0.02, z, P.accent, { glow: true, noVox: true });
// floor arrow: ENTER THE BORE
if (!VOX) { const ar = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 1.2), new THREE.Vector2(1.1, 1.2), new THREE.Vector2(0, 2.3), new THREE.Vector2(-1.1, 1.2), new THREE.Vector2(-0.5, 1.2)])), M(P.accent, { glow: true, opacity: 0.7 })); ar.rotation.x = -Math.PI / 2; ar.position.set(-1.1, 0.03, 5.2); scene.add(ar); }
else { for (let i = 0; i < 5; i++) for (let j = -i; j <= i; j++) if (i > 0) pushVox(-1.1 + j * 0.25, 0.05, 2.6 + i * 0.25, 0.24, P.accent, true); for (let i = 0; i < 6; i++) for (const j of [-1, 0, 1]) pushVox(-1.1 + j * 0.25, 0.05, 3.85 + i * 0.25, 0.24, P.accent, true); }


// ---------- biome dressing ----------
const BR = rng(77);
if (BIOME === 'magma') {
  // lava channels along tunnel floor edges
  box(0.9, 0.06, TL, -3.4, 0.04, -TL / 2, 0xff4a10, { glow: true, v: 0.25 });
  box(0.9, 0.06, TL, 3.4, 0.04, -TL / 2, 0xff6a1a, { glow: true, v: 0.25 });
  for (let z = -1; z > -50; z -= 7) { const l = new THREE.PointLight(0xff5a1a, 9, 9, 1.6); l.position.set(BR() < 0.5 ? -3 : 3, 0.6, z); scene.add(l); }
  // glowing cracks on walls
  for (let i = 0; i < 70; i++) { const side = BR() < 0.5 ? -1 : 1; const z = -BR() * 45, y = 0.5 + BR() * 5; box(0.06, 0.1 + BR() * 0.9, 0.08 + BR() * 0.6, side * 3.97, y, z, BR() < 0.5 ? 0xff5a1a : 0xffa030, { glow: true, v: 0.25 }); }
  // embers
  for (let i = 0; i < 90; i++) { const p = [(BR() - 0.5) * 7, BR() * 5.5, -BR() * 30]; if (VOX) pushVox(p[0], p[1], p[2], 0.07, 0xffa030, true); else box(0.05, 0.05, 0.05, p[0], p[1], p[2], BR() < 0.5 ? 0xffa030 : 0xff5a1a, { glow: true, noVox: true }); }
  // obsidian spikes
  for (let i = 0; i < 10; i++) { const x = (BR() < 0.5 ? -1 : 1) * (2.6 + BR() * 0.9), z = -2 - BR() * 22, h = 0.8 + BR() * 1.6;
    if (VOX) box(0.5, h, 0.5, x, h / 2, z, 0x1a1418, { v: 0.25 }); else { const m = new THREE.Mesh(new THREE.ConeGeometry(0.35, h, LOW || PS1 ? 5 : 8), M(0x1a1418)); m.position.set(x, h / 2, z); scene.add(m); } }
}
if (BIOME === 'crystal') {
  const cl = (x, y, z, h, rx, rz, col) => {
    if (VOX) { const n = Math.round(h / 0.25); for (let k = 0; k < n; k++) pushVox(x + Math.sin(rz) * -k * 0.25 * 0.6, y + k * 0.25 * Math.cos(rz), z + Math.sin(rx) * k * 0.25 * 0.6, 0.25 * (1 - k / n * 0.5), k > n - 3 ? 0xffffff : col, k % 2 === 0); return; }
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), LOW || STYLE === 'toon' ? M(col) : M(col, { glow: true }));
    m.scale.set(0.22, h / 2, 0.22); m.position.set(x, y, z); m.rotation.set(rx, BR() * 3, rz); scene.add(m);
    const g = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), M(col, { glow: true, opacity: 0.25, add: true })); g.scale.set(0.34, h / 2 + 0.15, 0.34); g.position.copy(m.position); g.rotation.copy(m.rotation); scene.add(g);
  };
  for (let i = 0; i < 46; i++) {
    const side = BR() < 0.5 ? -1 : 1; const z = -1 - BR() * 40; const col = BR() < 0.7 ? 0x7ef0ff : 0xff6ad5;
    const place = BR();
    if (place < 0.45) for (let k = 0; k < 3; k++) cl(side * (3.3 - BR() * 0.4), 0.1, z + BR() * 0.8, 0.8 + BR() * 1.8, (BR() - 0.5) * 0.6, side * (0.2 + BR() * 0.5), col);
    else if (place < 0.8) cl(side * 3.9, 1 + BR() * 4, z, 0.6 + BR() * 1.2, 0, side * (1.2 + BR() * 0.4), col);
    else cl((BR() - 0.5) * 6, 5.9, z, 0.6 + BR() * 1.4, Math.PI, 0, col);
  }
  for (let z = -3; z > -45; z -= 8) { const l = new THREE.PointLight(BR() < 0.6 ? 0x7ef0ff : 0xff6ad5, 10, 10, 1.6); l.position.set((BR() - 0.5) * 5, 1.2, z); scene.add(l); }
  for (let i = 0; i < 60; i++) { const p = [(BR() - 0.5) * 7, BR() * 5.5, -BR() * 30]; if (VOX) pushVox(p[0], p[1], p[2], 0.06, 0xbffaff, true); else box(0.04, 0.04, 0.04, p[0], p[1], p[2], 0xbffaff, { glow: true, noVox: true }); }
}
// ---------- late-game automation ----------
if (VIEW === 'auto') {
  const turret = (x, z, aimX, aimY, aimZ, col) => {
    cyl(0.5, 0.8, x, 0.4, z, P.metal, { role: 'metal' });
    box(0.7, 0.5, 0.9, x, 1.05, z, gunCol[1], { v: 0.25, role: 'metal' });
    box(0.2, 0.2, 0.9, x, 1.1, z - 0.8, P.metal, { v: 0.25, role: 'metal' });
    box(0.24, 0.24, 0.05, x, 1.25, z + 0.47, P.accent, { glow: true, v: 0.25 });
    const from = new THREE.Vector3(x, 1.1, z - 1.3), to = new THREE.Vector3(aimX, aimY, aimZ);
    for (let k = 1; k <= 5; k++) { const p = from.clone().lerp(to, k / 6); if (VOX) pushVox(p.x, p.y, p.z, 0.25, col, true); else sphere(0.13, p.x, p.y, p.z, col, { glow: true, noVox: true }); }
  };
  turret(3.0, 2.4, 0.5, 2.5, -14, P.balls[1]);
  turret(-5.5, 3.0, -1, 3.0, -14, P.balls[2]);
  turret(5.8, 1.8, 1.5, 1.8, -14, P.balls[0]);
  // silos
  for (const [x, z, c] of [[-12, 8, P.tank], [-12, 11.5, P.tank], [12.5, 9, P.oreGlow]]) { cyl(1.4, 6, x, 3, z, x < 0 ? P.metal : P.tank, { role: 'tank', top: P.metal }); box(0.4, 3.5 * (x < 0 ? 0.6 : 0.9), 0.1, x + (x < 0 ? 1.42 : -1.42), 1.9, z, c, { glow: true, v: 0.25, rot: [0, Math.PI / 2, 0] }); }
  // extra belts
  box(1.2, 0.5, 8, 6.0, 0.25, 8.0, P.belt, { v: 0.25, role: 'belt' });
  box(13, 0.5, 1.2, -5.5, 0.25, 9.8, P.belt, { v: 0.25, role: 'belt' });
  box(1.2, 0.5, 8, -11.8, 0.25, 5.8, P.belt, { v: 0.25, role: 'belt' });
  for (let i = 0; i < 26; i++) { const t = BR(); let x, z; if (i < 9) { x = 6 + (BR() - 0.5) * 0.6; z = 4.5 + BR() * 7; } else if (i < 20) { x = -11.5 + BR() * 12.5; z = 9.8 + (BR() - 0.5) * 0.6; } else { x = -11.8 + (BR() - 0.5) * 0.6; z = 2.5 + BR() * 6.5; }
    const c = [P.oreGlow, P.crystal, P.stone][i % 3]; if (VOX) pushVox(x, 0.65, z, 0.25, c, c !== P.stone); else sphere(0.17, x, 0.66, z, c, { ico: true, glow: c !== P.stone && !LOW, role: 'ore' }); }
  // exchange kiosk
  box(3, 2.6, 2.4, 10.5, 1.3, 13.5, P.shop, { v: 0.5, role: 'shop' }); box(3.6, 0.3, 3, 10.5, 2.75, 13.5, P.roof, { v: 0.5, role: 'shop' });
  sign('EXCHANGE', 2.8, 0.6, 10.5, 3.3, 15.05, 0, { size: 54 });
  // drones
  for (const [x, y, z] of [[-3, 4.6, 6], [7.5, 4.4, 2.5], [-6.5, 3.6, 1.5], [1, 5.6, 0.5]]) { box(1.0, 0.25, 1.0, x, y, z, P.metal, { v: 0.25, role: 'metal' }); box(0.5, 0.15, 0.5, x, y - 0.18, z, P.accent, { glow: true, v: 0.25 }); for (const [dx, dz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) box(0.6, 0.04, 0.6, x + dx, y + 0.15, z + dz, 0x222222, { v: 0.25 }); box(0.35, 0.35, 0.35, x, y - 0.5, z, P.oreGlow, { glow: true, v: 0.175 }); }
  // minion bots pushing carts
  const bot = (x, z, ry) => { box(0.5, 0.6, 0.4, x, 0.5, z, P.accent, { v: 0.25, role: 'shop' }); sphere(0.24, x, 1.02, z, P.metal, { role: 'metal' }); box(0.3, 0.08, 0.05, x, 1.05, z - 0.22, P.balls[2], { glow: true, v: 0.1 }); };
  bot(-1.6, 6.5); box(1.2, 0.6, 0.9, -1.6, 0.45, 5.3, P.metal, { v: 0.25, role: 'metal' }); for (let i = 0; i < 3; i++) box(0.3, 0.3, 0.3, -1.9 + i * 0.3, 0.9, 5.3, P.oreGlow, { glow: true, v: 0.15 });
  bot(-7.5, 8.2); bot(8.5, 6.8); bot(0.9, 3.4);
  // overseer catwalk railing (foreground)
  box(14, 0.12, 0.12, 2.0, 5.75, 14.0, P.accent, { v: 0.125, role: 'metal' });
  box(14, 0.1, 0.1, 2.0, 5.3, 14.0, P.metal, { v: 0.125, role: 'metal' });
  for (let x = -4; x <= 8; x += 1.5) box(0.1, 1.2, 0.1, x, 5.2, 14.0, P.metal, { v: 0.1, role: 'metal' });
  box(14, 0.2, 1.6, 2.0, 4.65, 14.8, P.metal, { v: 0.25, role: 'metal' });
  if (PS1) { scene.add(new THREE.AmbientLight(0x9a8060, 2.4)); for (const [x, z] of [[-6, 6], [6, 6], [0, 10], [-10, 10], [10, 11]]) { const l = new THREE.PointLight(0xffb347, 60, 18, 1.3); l.position.set(x, 6, z); scene.add(l); } }
  // pipeline along cliff
  box(0.4, 0.4, 14, 15.6, 5.5, 7.5, P.metal, { v: 0.25, role: 'metal' });
  box(0.4, 0.4, 14, -15.6, 5.5, 7.5, P.metal, { v: 0.25, role: 'metal' });
}

if (VOX) flushVox();

// ---------- render ----------
let composer = null;
if (NEON) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.7, 0.35, 0.3));
  composer.addPass(new OutputPass());
} else if (PS1) {
  composer = new EffectComposer(renderer);
  const px = new RenderPixelatedPass(3 * window.devicePixelRatio, scene, camera, { normalEdgeStrength: 0.25, depthEdgeStrength: 0.35 });
  composer.addPass(px);
  composer.addPass(new OutputPass());
}
if (STYLE === 'toon') { const eff = new OutlineEffect(renderer, { defaultThickness: 0.0055, defaultColor: [0.08, 0.06, 0.1] }); eff.render(scene, camera); }
else if (composer) composer.render();
else renderer.render(scene, camera);
window.DONE = true;
