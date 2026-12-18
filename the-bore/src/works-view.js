// The Works in the camp: the Grotto Garden (planter beds, grow-lamp rig, crops, compost bin,
// drip irrigation, harvest drone) and the Fabricator (press, overhead conveyor from the refinery
// furnace, output tray). buildWorks() adds the static parts to the camp group before it is merged
// (they reuse the camp's own materials, so they cost no extra draw calls; the signs, screen, belt
// and lamp diffusers share one animated atlas = 1 call). WorksView owns the moving parts, six
// instanced meshes in all: kit boxes, plant stems, plant heads, plant leaves, glow motes, lamp beams.
import * as THREE from 'three';
import { lambert, basic, canvasTex } from './ps1.js';
import * as PROP from './art/props.js';
import { CROPS, PLOTS_BASE, PLOTS_MAX } from './works.js';

// ---------------------------------------------------------------- layout
// bed slots fill from the middle of the front row outwards, then the back row
const BED_X = [-1.05, 1.05, -3.15, 3.15], ROW_Z = [15.35, 17.3];
export const BEDS = Array.from({ length: PLOTS_MAX }, (_, i) => ({ x: BED_X[i % 4], z: ROW_Z[i < 4 ? 0 : 1] }));
const PLANT_K = 1.5;   // crops are drawn a size up so they read from across the camp
const BED_W = 1.7, BED_D = 1.3, BED_H = 0.5, SOIL_Y = 0.42;
const RIG_Y = 2.95, LAMP_Y = 2.71;
const BIN = { x: 5.45, z: 17.3 }, DOCK = { x: 5.45, z: 15.5, y: 1.62 }, POND = { x: -5.5, z: 16.6 };
const PIPE_Z = 16.33, PIPE_Y = 0.62;
const FX = 10.6, FZ = 7.6;                 // fabricator centre
const TRAY = { x: 11.1, y: 0.97, z: 8.72 };
const RAM_DOWN = 1.81, RAM_UP = 3.1, BEAM_BOT = 3.425;
const BELT_A = new THREE.Vector3(6.7, 2.25, 6.45), BELT_B = new THREE.Vector3(9.0, 2.85, 7.3);
const BELT_DIR = BELT_B.clone().sub(BELT_A), BELT_L = BELT_DIR.length(); BELT_DIR.normalize();
const BELT_Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), BELT_DIR);
export const WORKS_STATIONS = { garden: new THREE.Vector3(0, 1.2, 13.4), fabricator: new THREE.Vector3(10.3, 1.2, 9.8) };

// remap a geometry's 0..1 uvs into a pixel rectangle of the panel atlas (half-texel inset)
function atlasUV(geo, [x, y, w, h]) {
  const P = PROP.WORKS_PANEL, uv = geo.attributes.uv;
  const u0 = (x + 0.5) / P.w, u1 = (x + w - 0.5) / P.w, v0 = 1 - (y + h - 0.5) / P.h, v1 = 1 - (y + 0.5) / P.h;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return geo;
}

// ---------------------------------------------------------------- static parts (World calls this from buildCamp)
// mats: the camp's own materials { hutM (planks), roofM, metal, darkM, crateM }
export function buildWorks(world, mats) {
  const { hutM, metal, darkM } = mats, B = (w, h, d, x, y, z, m) => world.box(w, h, d, x, y, z, m);
  const panel = PROP.worksPanel(), panelM = world.animMat(panel);
  panelM.map.generateMipmaps = false; panelM.map.minFilter = THREE.NearestFilter;   // keep the sign lettering crisp at range
  const P = PROP.WORKS_PANEL;
  const aplane = (w, h, region, x, y, z, rx, ry) => { const m = new THREE.Mesh(atlasUV(new THREE.PlaneGeometry(w, h), region), panelM); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); world.group.add(m); return m; };

  // ---- Grotto Garden: 8 raised timber beds (all frames stand; soil only in the beds you own)
  const t = 0.12;
  for (const b of BEDS) {
    B(BED_W, BED_H, t, b.x, BED_H / 2, b.z - BED_D / 2 + t / 2, hutM);
    B(BED_W, BED_H, t, b.x, BED_H / 2, b.z + BED_D / 2 - t / 2, hutM);
    B(t, BED_H, BED_D - 2 * t, b.x - BED_W / 2 + t / 2, BED_H / 2, b.z, hutM);
    B(t, BED_H, BED_D - 2 * t, b.x + BED_W / 2 - t / 2, BED_H / 2, b.z, hutM);
    B(BED_W - 2 * t, 0.04, BED_D - 2 * t, b.x, 0.02, b.z, darkM);   // bed floor
  }
  // grow-lamp rig: four posts, a frame, one lamp housing + diffuser over every bed slot
  const RX = 4.3, RZ0 = 14.6, RZ1 = 18.05;
  for (const x of [-RX, RX]) for (const z of [RZ0, RZ1]) B(0.14, RIG_Y + 0.1, 0.14, x, (RIG_Y + 0.1) / 2, z, metal);
  for (const z of [RZ0, ROW_Z[0], ROW_Z[1], RZ1]) B(2 * RX + 0.14, 0.1, 0.1, 0, RIG_Y, z, darkM);
  for (const x of [-RX, RX]) B(0.1, 0.1, RZ1 - RZ0, x, RIG_Y, (RZ0 + RZ1) / 2, darkM);
  for (const b of BEDS) {
    B(1.1, 0.16, 0.46, b.x, RIG_Y - 0.14, b.z, metal);
    B(0.04, 0.1, 0.04, b.x, RIG_Y - 0.02, b.z, darkM);
    aplane(1.0, 0.36, P.lamp, b.x, LAMP_Y, b.z, Math.PI / 2, 0);
  }
  // sign over the front bar, facing the camp
  B(3.75, 0.72, 0.06, 0, RIG_Y + 0.46, RZ0 + 0.03, hutM);
  aplane(3.6, 0.6, P.gsign, 0, RIG_Y + 0.46, RZ0 - 0.01, 0, Math.PI);
  // compost bin (right of the beds): an open plank box; the fill is dynamic
  const bw = 1.0, bh = 0.9;
  B(bw, bh, 0.08, BIN.x, bh / 2, BIN.z - bw / 2 + 0.04, hutM); B(bw, bh, 0.08, BIN.x, bh / 2, BIN.z + bw / 2 - 0.04, hutM);
  B(0.08, bh, bw - 0.16, BIN.x - bw / 2 + 0.04, bh / 2, BIN.z, hutM); B(0.08, bh, bw - 0.16, BIN.x + bw / 2 - 0.04, bh / 2, BIN.z, hutM);
  B(bw - 0.16, 0.04, bw - 0.16, BIN.x, 0.02, BIN.z, darkM);
  // harvest-drone dock: a pad on a post
  B(0.12, DOCK.y - 0.4, 0.12, DOCK.x, (DOCK.y - 0.4) / 2, DOCK.z, metal);
  B(0.56, 0.06, 0.56, DOCK.x, DOCK.y - 0.37, DOCK.z, darkM);
  world.collide(0, (RZ0 + RZ1) / 2, 2 * RX + 0.2, RZ1 - RZ0 + 0.1);   // beds + rig
  world.collide(BIN.x, BIN.z, bw + 0.1, bw + 0.1);
  world.collide(DOCK.x, DOCK.z, 0.4, 0.4);
  world.stations.garden = WORKS_STATIONS.garden.clone();
  const gl = { pos: new THREE.Vector3(0, 2.4, 16.3), color: 0x7a3a90, seg: -1 }; world.lamps.push(gl);

  // ---- Fabricator: a press on a plinth, fed by an overhead belt from the refinery furnace
  B(2.4, 0.25, 2.0, FX, 0.125, FZ, darkM);
  B(2.2, 1.25, 1.6, FX, 0.875, FZ, metal);
  B(1.3, 0.15, 1.0, FX, 1.575, FZ, darkM);                      // anvil
  for (const x of [FX - 0.98, FX + 0.98]) B(0.26, 1.95, 0.5, x, 2.475, FZ, metal);
  B(2.4, 0.45, 0.8, FX, 3.65, FZ, darkM);                       // crown
  B(0.55, 0.5, 0.55, FX, 4.12, FZ, metal);                      // cylinder housing
  B(0.6, 0.4, 0.6, BELT_B.x + 0.2, 2.55, BELT_B.z, darkM);      // intake hopper
  B(0.9, 0.1, 0.65, TRAY.x, TRAY.y - 0.05, TRAY.z, darkM);      // output tray
  B(0.9, 0.16, 0.05, TRAY.x, TRAY.y + 0.03, TRAY.z + 0.32, darkM);
  for (const x of [TRAY.x - 0.45, TRAY.x + 0.45]) B(0.05, 0.16, 0.65, x, TRAY.y + 0.03, TRAY.z, darkM);
  const chute = B(0.55, 0.05, 0.78, TRAY.x, 1.3, 8.33, metal); chute.rotation.x = 0.8;
  aplane(0.9, 0.5625, P.screen, FX - 0.55, 0.95, FZ + 0.81, 0, 0);
  aplane(2.2, 0.47, P.fsign, FX, 3.65, FZ + 0.42, 0, 0);
  // the belt: slab, side rails, rubber top (atlas, scrolls), end rollers
  const mid = BELT_A.clone().add(BELT_B).multiplyScalar(0.5), side = new THREE.Vector3();
  const along = (w, h, d, ox, oy, oz, m) => { const s = B(w, h, d, 0, 0, 0, m); side.set(ox, oy, oz).applyQuaternion(BELT_Q); s.position.copy(mid).add(side); s.quaternion.copy(BELT_Q); return s; };
  along(BELT_L, 0.1, 0.46, 0, 0, 0, darkM);
  along(BELT_L, 0.12, 0.05, 0, 0.04, 0.25, metal); along(BELT_L, 0.12, 0.05, 0, 0.04, -0.25, metal);
  along(0.12, 0.14, 0.5, BELT_L / 2, 0, 0, metal); along(0.12, 0.14, 0.5, -BELT_L / 2, 0, 0, metal);
  const top = new THREE.Mesh(atlasUV(new THREE.PlaneGeometry(BELT_L, 0.44), P.belt).rotateX(-Math.PI / 2), panelM);
  side.set(0, 0.056, 0).applyQuaternion(BELT_Q); top.position.copy(mid).add(side); top.quaternion.copy(BELT_Q); world.group.add(top);
  world.collide(FX, FZ + 0.15, 2.4, 2.3);                       // body, plinth and the tray in front
  world.stations.fabricator = WORKS_STATIONS.fabricator.clone();
  const fl = { pos: new THREE.Vector3(FX - 0.3, 2.2, FZ + 1.6), color: 0x4a9ab0, seg: -1 }; world.lamps.push(fl);

  // the pond's collider only exists once irrigation is built (WorksView moves it into place)
  const pond = [1e4, 1e4, 1e4, 1e4]; world.colliders.push(pond);
  world.works = { panel, gardenLamp: gl, pondCol: pond };
}

// ---------------------------------------------------------------- instancing helpers
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color(), _v = new THREE.Vector3();

class Inst {
  constructor(geo, mat, max, parent, glow = false) {
    this.max = max; this.n = 0;
    if (glow) geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, max);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.count = 0; parent.add(m);
    this.glow = glow ? geo.attributes.aGlow : null;
  }
  begin() { this.n = 0; }
  // position, scale, euler (YXZ: yaw, then tilt), colour, glow
  put(x, y, z, sx, sy, sz, rx, ry, rz, col, gl = 0) {
    if (this.n >= this.max) return;
    _e.set(rx, ry, rz); _q.setFromEuler(_e); return this.putQ(x, y, z, sx, sy, sz, _q, col, gl);
  }
  putQ(x, y, z, sx, sy, sz, q, col, gl = 0) {
    if (this.n >= this.max) return;
    _p.set(x, y, z); _s.set(sx, sy, sz); _m.compose(_p, q, _s);
    this.mesh.setMatrixAt(this.n, _m); this.mesh.instanceColor.setXYZ(this.n, col.r, col.g, col.b);
    if (this.glow) this.glow.array[this.n] = gl;
    this.n++;
  }
  end() {
    const m = this.mesh; m.count = this.n;
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; if (this.glow) this.glow.needsUpdate = true;
  }
}

// lambert with a per-instance self-glow (aGlow x the instance colour, added as emission)
function glowLambert(opts) {
  const m = lambert(opts), prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev && prev(sh, r);
    sh.vertexShader = 'attribute float aGlow;\nvarying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
    sh.fragmentShader = 'varying float vGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  m.customProgramCacheKey = () => 'ps1-works-glow-' + (opts.side || 0) + (opts.flatShading ? 'f' : '');
  return m;
}

// greyscale grain with a bevel: tinted per instance, it reads as soil, crates, plates or metal
function grainCanvas() {
  const n = 16, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 196 + r() * 50; if (x === 0 || y === 0) v = 250; if (x === n - 1 || y === n - 1) v = 140;
    v |= 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1);
  }
  return c;
}

const hex = (c, h) => c.setHex(h);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// fixed per-slot jitter so every bed looks a little different
const JIT = Array.from({ length: PLOTS_MAX * 8 }, (_, i) => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); });

// ---------------------------------------------------------------- the moving parts
export class WorksView {
  constructor(G) {
    this.G = G;
    const root = this.root = new THREE.Group(); G.scene.add(root);
    const grain = canvasTex(grainCanvas(), true);
    // kit: every dynamic box (soil, stakes, compost, irrigation, drone, ram, plates, crates)
    this.kit = new Inst(new THREE.BoxGeometry(1, 1, 1), lambert({ map: grain }), 112, root);
    // plants
    const stemG = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1).translate(0, 0.5, 0);
    const headG = new THREE.IcosahedronGeometry(0.5, 0);
    const leafG = new THREE.BufferGeometry();
    leafG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.5, 0.42, 0, 0, 1, 0, -0.5, 0.42, 0], 3));
    leafG.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1], 3));
    leafG.setIndex([0, 1, 2, 0, 2, 3]);
    this.stem = new Inst(stemG, glowLambert({ color: 0xffffff }), PLOTS_MAX * 3, root, true);
    this.head = new Inst(headG, glowLambert({ color: 0xffffff, flatShading: true }), PLOTS_MAX * 8, root, true);
    this.leaf = new Inst(leafG, glowLambert({ color: 0xffffff, side: THREE.DoubleSide }), PLOTS_MAX * 8, root, true);
    // additive glow: ready beacons, sparkles, drips, drone eye, status lights
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    this.glow = new Inst(new THREE.OctahedronGeometry(0.5, 0), basic({ color: 0xffffff, ...add }), 56, root);
    const beamG = new THREE.ConeGeometry(0.5, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, -0.5, 0);
    this.beam = new Inst(beamG, basic({ color: 0xffffff, side: THREE.DoubleSide, forceSinglePass: true, ...add }), PLOTS_MAX, root);
    // per-bed view state
    this.popT = new Float32Array(PLOTS_MAX).fill(-1); this.popCrop = new Array(PLOTS_MAX).fill(null);
    this.pend = new Array(PLOTS_MAX).fill(null);         // ripe crop waiting for the drone
    this.queue = [];
    this.drone = { p: new THREE.Vector3(DOCK.x, DOCK.y, DOCK.z), yaw: 0, mode: 0, slot: -1, wait: 0, carry: null, spin: 0 };
    this.ramY = RAM_UP; this.ramPh = 0; this.slam = 0; this.belt = 0; this.beltRun = 0; this.plateBump = 0;
    this.capC = {}; for (const k in CROPS) this.capC[k] = new THREE.Color(CROPS[k].cap);
  }

  get W() { return this.G.S && this.G.S.works; }
  owned() { const W = this.W; if (!W) return 0; return Math.min(PLOTS_MAX, this.G.works && this.G.works.plots ? this.G.works.plots() : PLOTS_BASE + ((W.up && W.up.beds) || 0)); }

  startPop(i, crop) {
    this.popT[i] = 0; this.popCrop[i] = crop;
    const b = BEDS[i], c = CROPS[crop];
    if (c) this.G.fx?.sparks?.(_v.set(b.x, SOIL_Y + 0.45, b.z), c.cap, 18, 4);
  }

  events(W) {
    const E = this.G.works && this.G.works.events; if (!E || !E.length) return;
    const drone = W && W.up && W.up.harvester > 0;
    for (const e of E) {
      if (e.k === 'harvest' && e.i < PLOTS_MAX) {
        if (drone && this.queue.length < 8 && !this.pend[e.i]) { this.pend[e.i] = e.crop; this.queue.push(e.i); }
        else this.startPop(e.i, e.crop);
      } else if (e.k === 'craft') {
        this.slam = 1; if (e.r === 'plate') this.plateBump = 1;
        this.G.fx?.sparks?.(_v.set(TRAY.x, TRAY.y + 0.3, TRAY.z), 0xffd27a, 10, 3);
      }
    }
    E.length = 0;
  }

  update(dt, time) {
    const G = this.G;
    if (G.noRender) { if (G.works && G.works.events) G.works.events.length = 0; return; }
    const W = this.W;
    this.events(W);
    // nothing here can be seen from the tunnel
    const far = G.player && G.player.pos.z < -6;
    this.root.visible = !far;
    if (far) { this.flushDrone(); return; }
    dt = Math.min(dt, 0.1);
    const up = (W && W.up) || {}, st = (W && W.st) || {}, owned = this.owned();
    const kit = this.kit, glow = this.glow, beam = this.beam;
    kit.begin(); glow.begin(); beam.begin(); this.stem.begin(); this.head.begin(); this.leaf.begin();

    // ---------------- beds
    const lamps = up.lamps || 0, lk = Math.min(1, lamps / 8);
    for (let i = 0; i < PLOTS_MAX; i++) {
      const b = BEDS[i];
      if (i >= owned) {   // an empty frame: two stakes, a string and a blank tag ("more beds" at the Works)
        const j = JIT[i * 8];
        hex(_c, 0x8a6a48); kit.put(b.x - 0.6, 0.45, b.z, 0.05, 0.9, 0.05, 0, 0, 0.05 * (j - 0.5), _c); kit.put(b.x + 0.6, 0.45, b.z, 0.05, 0.9, 0.05, 0, 0, -0.05 * (j - 0.5), _c);
        hex(_c, 0xb8a888); kit.put(b.x, 0.78, b.z, 1.2, 0.015, 0.015, 0, 0, 0, _c);
        hex(_c, 0xd8d0b8); kit.put(b.x + 0.6, 0.62, b.z - 0.04, 0.22, 0.15, 0.02, 0, 0.2 * (j - 0.5), 0, _c);
        continue;
      }
      const P = W && W.plots && W.plots[i];
      hex(_c, P && P.fert ? 0x2e2016 : 0x5a4232); kit.put(b.x, SOIL_Y - 0.04, b.z, BED_W - 0.24, 0.1, BED_D - 0.24, 0, 0, 0, _c);
      // lamp beam over every owned bed
      const bk = 0.03 + 0.08 * lk + 0.01 * Math.sin(time * 2 + i);
      _c.setRGB(0.75 * bk, 0.3 * bk, bk); beam.put(b.x, LAMP_Y - 0.02, b.z, 1.15, LAMP_Y - SOIL_Y - 0.05, 0.6, 0, 0, 0, _c);
      // what grows here: a popping harvest, a ripe crop the drone has yet to pick, or the plot itself
      let crop = null, g = 0, ps = 1;
      if (this.popT[i] >= 0) {
        this.popT[i] += dt; const k = this.popT[i] / 0.42;
        if (k >= 1) { this.popT[i] = -1; this.popCrop[i] = null; }
        else { crop = this.popCrop[i]; g = 1; ps = k < 0.25 ? 1 + 1.6 * k : 1.4 * Math.pow(1 - (k - 0.25) / 0.75, 2); }
      }
      if (!crop && this.pend[i]) { crop = this.pend[i]; g = 1; }
      if (!crop && P && P.crop && CROPS[P.crop]) { crop = P.crop; g = P.need > 0 ? Math.min(1, P.t / P.need) : 1; }
      if (crop) this.plant(i, crop, g, ps, time);
      // drip irrigation: a drop falls from the pipe stub into each owned bed
      if (up.irrig > 0) {
        const fz = b.z < PIPE_Z ? b.z + BED_D / 2 - 0.25 : b.z - BED_D / 2 + 0.25, dz = b.z < PIPE_Z ? -1 : 1;
        hex(_c, 0x4a7a9a); kit.put(b.x, PIPE_Y, (PIPE_Z + fz) / 2, 0.05, 0.05, Math.abs(PIPE_Z - fz), 0, 0, 0, _c);
        const u = (time * 0.9 + JIT[i * 8 + 3]) % 1;
        _c.setRGB(0.15, 0.45 * (1 - u), 0.8 * (1 - u)); glow.put(b.x, PIPE_Y - 0.04 - u * (PIPE_Y - SOIL_Y), fz + dz * 0.0, 0.05, 0.09, 0.05, 0, 0, 0, _c);
      }
    }
    // the rig's point light follows the lamp level
    const gl = G.world.works && G.world.works.gardenLamp;
    if (gl) { const k = 0.35 + 0.65 * lk; gl.color = (Math.round(0xb0 * k) << 16) | (Math.round(0x50 * k) << 8) | Math.round(0xe0 * k); }

    // ---------------- compost bin fills with compost in stock
    const cf = Math.min(1, (st.compost || 0) / 20);
    if (cf > 0) { hex(_c, 0x3a2a1a); const h = 0.08 + 0.72 * cf; kit.put(BIN.x, 0.04 + h / 2, BIN.z, 0.82, h, 0.82, 0, 0, 0, _c); }
    if ((st.soil || 0) >= 1) { const h = Math.min(0.45, 0.1 + 0.02 * Math.sqrt(st.soil)); hex(_c, 0x6a5240); kit.put(BIN.x + 0.05, h / 2, BIN.z - 0.85, 0.5 + h, h, 0.45 + h * 0.6, 0, Math.PI / 4, 0, _c); }

    // ---------------- drip irrigation: pond, pump, header pipe
    const pc = G.world.works && G.world.works.pondCol;
    if (up.irrig > 0) {
      hex(_c, 0x5a5650);
      kit.put(POND.x, 0.12, POND.z - 0.65, 1.4, 0.24, 0.12, 0, 0, 0, _c); kit.put(POND.x, 0.12, POND.z + 0.65, 1.4, 0.24, 0.12, 0, 0, 0, _c);
      kit.put(POND.x - 0.65, 0.12, POND.z, 0.12, 0.24, 1.2, 0, 0, 0, _c); kit.put(POND.x + 0.65, 0.12, POND.z, 0.12, 0.24, 1.2, 0, 0, 0, _c);
      const sh = 0.04 * Math.sin(time * 2.1); _c.setRGB(0.12 + sh, 0.34 + sh, 0.5 + sh); kit.put(POND.x, 0.17, POND.z, 1.2, 0.04, 1.2, 0, 0, 0, _c);
      hex(_c, 0x4a4a46); kit.put(POND.x, 0.3, POND.z + 0.95, 0.4, 0.6, 0.3, 0, 0, 0, _c);
      hex(_c, 0x4a7a9a);
      kit.put(POND.x + 0.62, (0.24 + PIPE_Y) / 2, PIPE_Z, 0.07, PIPE_Y - 0.24, 0.07, 0, 0, 0, _c);
      kit.put((POND.x + 0.62 + 4.0) / 2, PIPE_Y, PIPE_Z, 4.0 - POND.x - 0.62, 0.07, 0.07, 0, 0, 0, _c);
      if (pc) { pc[0] = POND.x - 0.75; pc[1] = POND.x + 0.75; pc[2] = POND.z - 0.75; pc[3] = POND.z + 1.15; }
    } else if (pc) pc[0] = pc[1] = pc[2] = pc[3] = 1e4;

    // ---------------- harvest drone
    this.droneTick(dt, time, up.harvester > 0);

    // ---------------- fabricator
    this.fabTick(dt, time, W, st);

    kit.end(); glow.end(); beam.end(); this.stem.end(); this.head.end(); this.leaf.end();
  }

  // one bed's crop: g = growth 0..1, ps = harvest pop scale
  plant(i, crop, g, ps, time) {
    const C = CROPS[crop], b = BEDS[i], ripe = g >= 1, glowy = !!C.glow;
    const sc = (0.2 + 0.8 * g) * ps * PLANT_K, J = k => JIT[i * 8 + k];
    const bob = ripe ? 0.03 * Math.sin(time * 2.4 + i * 1.3) : 0, sway = 0.06 * Math.sin(time * 1.3 + i) + (ripe ? 0.06 * Math.sin(time * 2.1 + i) : 0);
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + i);
    const gHead = glowy ? (ripe ? 0.55 + 0.35 * pulse : 0.12 + 0.3 * g) : (ripe ? 0.12 * pulse : 0);
    const k = smooth(0.35, 1, g);
    _c1.setHex(C.color); _c2.setHex(C.cap);
    const y0 = SOIL_Y + 0.01 + bob;
    const S = this.stem, H = this.head, L = this.leaf;
    if (C.shape === 'tuft') {   // rootmoss: a carpet of moss blobs with a few blades, darkening to rich green
      const pts = [[-0.45, -0.18, 1], [0.05, 0.2, 1.15], [0.46, -0.12, 0.95], [-0.08, -0.26, 0.8], [-0.4, 0.25, 0.75]];
      for (let n = 0; n < 5; n++) {
        const [ox, oz, s] = pts[n]; _c.copy(n % 2 ? _c1 : _c2).lerp(n % 2 ? _c2 : _c1, 0.3 + 0.4 * k);
        if (ripe) _c.offsetHSL(0, 0, 0.06 * pulse);
        H.put(b.x + ox, y0 + 0.06 * sc * s, b.z + oz, 0.36 * sc * s, 0.22 * sc * s, 0.32 * sc * s, 0, J(n) * 6, 0, _c, gHead);
      }
      _c.copy(_c1).offsetHSL(0, 0, 0.1);
      for (let n = 0; n < 4; n++) L.put(b.x + (J(n + 2) - 0.5) * 1.1, y0, b.z + (J(n + 4) - 0.5) * 0.7, 0.07 * sc, 0.42 * sc, 1, 0.3 + sway, J(n) * 6.3, 0, _c, ripe ? 0.1 : 0);
      if (ripe) { _c.setHex(0xd8ff9a); for (let n = 0; n < 3; n++) H.put(b.x + pts[n][0], y0 + 0.16 * pts[n][2], b.z + pts[n][1], 0.07, 0.07, 0.07, 0, 0, 0, _c, 0.6 * pulse); }
    } else if (C.shape === 'cap') {   // glowcap: three mushrooms, caps ripen to luminous cyan
      const pts = [[-0.32, 0.05, 1], [0.3, -0.16, 0.8], [0.06, 0.28, 0.62]];
      for (let n = 0; n < 3; n++) {
        const [ox, oz, s] = pts[n], h = 0.44 * s * sc, x = b.x + ox, z = b.z + oz, tl = sway * (n % 2 ? -1 : 1);
        _c.copy(_c1); S.put(x, y0, z, 0.09 * s * sc, h, 0.09 * s * sc, tl * 0.5, 0, tl * 0.5, _c, 0);
        _c.copy(_c1).lerp(_c2, k); H.put(x + tl * 0.25 * h, y0 + h, z, 0.46 * s * sc, 0.24 * s * sc, 0.46 * s * sc, 0, J(n) * 6, 0, _c, gHead);
      }
      _c.setHex(0x4a6a3a); for (let n = 0; n < 2; n++) L.put(b.x + (J(n + 3) - 0.5) * 1.0, y0, b.z + (J(n + 5) - 0.5) * 0.6, 0.06 * sc, 0.3 * sc, 1, 0.4 + sway, J(n) * 6.3, 0, _c, 0);
    } else if (C.shape === 'flower') {   // firepetal: two flowers, petals catch fire as they ripen
      const pts = [[-0.3, 0.02, 1], [0.34, -0.1, 0.8]];
      for (let n = 0; n < 2; n++) {
        const [ox, oz, s] = pts[n], h = 0.72 * s * sc, x = b.x + ox, z = b.z + oz, tl = sway * (n ? -1 : 1);
        const hx = x + Math.sin(tl) * h, hy = y0 + Math.cos(tl) * h;
        _c.copy(_c1); S.put(x, y0, z, 0.05 * sc, h, 0.05 * sc, 0, 0, -tl, _c, 0);
        _c.copy(_c2).lerp(_c3.setHex(0xffe08a), 0.5).lerp(_c1, 1 - k); H.put(hx, hy, z, 0.13 * s * sc, 0.1 * s * sc, 0.13 * s * sc, 0, 0, 0, _c, gHead);
        _c.copy(_c1).lerp(_c2, k);
        for (let p = 0; p < 3; p++) L.put(hx, hy, z, 0.26 * s * sc, 0.3 * s * sc, 1, 1.05 - 0.25 * (1 - g), J(n) * 6 + p * 2.094, 0, _c, gHead * 0.8);
        _c.setHex(0x4a6a2a); L.put(x, y0 + 0.15 * h, z, 0.1 * sc, 0.32 * sc, 1, 0.9, J(n + 2) * 6, 0, _c, 0);
      }
    } else {   // fern (fernglass): two glassy ferns with a crystal bud each
      const pts = [[-0.3, 0.04, 1], [0.33, -0.06, 0.85]];
      for (let n = 0; n < 2; n++) {
        const [ox, oz, s] = pts[n], x = b.x + ox, z = b.z + oz, h = 0.14 * s * sc;
        _c.copy(_c1).multiplyScalar(0.7); S.put(x, y0, z, 0.06 * sc, h, 0.06 * sc, 0, 0, 0, _c, 0);
        _c.copy(_c1).lerp(_c2, k * 0.6);
        for (let p = 0; p < 4; p++) L.put(x, y0 + h * 0.8, z, 0.24 * s * sc, 0.78 * s * sc, 1, 0.55 + 0.15 * (p % 2) + sway * 0.5, J(n) * 6 + p * 1.571, 0, _c, glowy ? (ripe ? 0.25 + 0.25 * pulse : 0.15 * g) : 0);
        _c.copy(_c2); H.put(x, y0 + h + 0.12 * sc, z, 0.11 * sc, 0.22 * sc, 0.11 * sc, 0, time * (ripe ? 1.5 : 0), 0, _c, gHead);
      }
    }
    // ready: a spinning beacon spindle and two orbiting motes, visible across the camp
    if (ripe && ps >= 1) {
      const by = SOIL_Y + 1.55 + 0.08 * Math.sin(time * 2.2 + i);
      _c.copy(_c2).lerp(_c1.setHex(0xffffff), 0.35).multiplyScalar(0.55 + 0.3 * pulse);
      this.glow.put(b.x, by, b.z, 0.13, 0.42, 0.13, 0, time * 2.5, 0, _c);
      _c.multiplyScalar(0.8);
      for (let m = 0; m < 2; m++) { const a = time * 1.8 + m * Math.PI + i; this.glow.put(b.x + Math.cos(a) * 0.55, SOIL_Y + 0.5 + 0.15 * Math.sin(a * 1.3), b.z + Math.sin(a) * 0.4, 0.07, 0.07, 0.07, 0, a, 0, _c); }
    }
  }

  // drone without the upgrade (or the view went away): every waiting harvest pops at once
  flushDrone() {
    for (let i = 0; i < PLOTS_MAX; i++) if (this.pend[i]) { this.startPop(i, this.pend[i]); this.pend[i] = null; }
    this.queue.length = 0; const D = this.drone; D.mode = 0; D.carry = null; D.p.set(DOCK.x, DOCK.y, DOCK.z);
  }

  droneTick(dt, time, has) {
    const D = this.drone, kit = this.kit;
    if (!has) { if (this.queue.length || D.mode) this.flushDrone(); return; }
    // 0 docked, 1 flying to a bed, 2 picking, 3 flying home
    let tx = DOCK.x, ty = DOCK.y + 0.05, tz = DOCK.z;
    if (D.mode === 0 && this.queue.length) { D.slot = this.queue.shift(); D.mode = 1; }
    if (D.mode === 1 || D.mode === 2) { const b = BEDS[D.slot]; tx = b.x; ty = SOIL_Y + 0.95; tz = b.z; }
    const dx = tx - D.p.x, dy = ty - D.p.y, dz = tz - D.p.z, d = Math.hypot(dx, dy, dz);
    if (d > 0.02) {
      const sp = Math.min(d, (D.mode === 3 || D.mode === 1 ? 4.5 : 1) * dt * Math.min(1, 0.4 + d));
      D.p.x += dx / d * sp; D.p.y += dy / d * sp; D.p.z += dz / d * sp;
      if (Math.hypot(dx, dz) > 0.2) { const want = Math.atan2(dx, dz); let dy2 = want - D.yaw; dy2 = Math.atan2(Math.sin(dy2), Math.cos(dy2)); D.yaw += dy2 * Math.min(1, dt * 6); }
    }
    if (D.mode === 1 && d < 0.06) {
      D.mode = 2; D.wait = 0.45;
      const crop = this.pend[D.slot]; this.pend[D.slot] = null; if (crop) { this.startPop(D.slot, crop); D.carry = crop; }
    } else if (D.mode === 2) { D.wait -= dt; if (D.wait <= 0) { if (this.queue.length) { D.slot = this.queue.shift(); D.mode = 1; } else D.mode = 3; } }
    else if (D.mode === 3 && d < 0.06) { D.mode = 0; D.carry = null; }
    // draw: body, crossed arms, four spinning rotors, cargo pod, eye
    D.spin += dt * 30;
    const x = D.p.x, y = D.p.y + 0.04 * Math.sin(time * 3.1), z = D.p.z, cy = Math.cos(D.yaw), sy = Math.sin(D.yaw);
    const tilt = D.mode === 1 || D.mode === 3 ? 0.18 : 0;
    hex(_c, 0x3a3c44); kit.put(x, y, z, 0.34, 0.14, 0.34, tilt, D.yaw, 0, _c);
    hex(_c, 0x2a2a2e); kit.put(x, y + 0.05, z, 0.8, 0.04, 0.06, 0, D.yaw + Math.PI / 4, 0, _c); kit.put(x, y + 0.05, z, 0.8, 0.04, 0.06, 0, D.yaw - Math.PI / 4, 0, _c);
    hex(_c, 0x9a9a90);
    for (let r = 0; r < 4; r++) { const a = D.yaw + Math.PI / 4 + r * Math.PI / 2, ox = Math.sin(a) * 0.28, oz = Math.cos(a) * 0.28; kit.put(x + ox, y + 0.09, z + oz, 0.24, 0.015, 0.05, 0, D.spin + r, 0, _c); }
    if (D.carry) { _c.copy(this.capC[D.carry] || _c.setHex(0x8a6a40)); kit.put(x, y - 0.17, z, 0.16, 0.16, 0.16, 0, D.yaw, 0, _c); }
    _c.setRGB(0.2, 0.8, 1).multiplyScalar(0.7 + 0.3 * Math.sin(time * 6)); this.glow.put(x + sy * 0.18, y, z + cy * 0.18, 0.08, 0.08, 0.08, 0, 0, 0, _c);
  }

  fabTick(dt, time, W, st) {
    const G = this.G, kit = this.kit, glow = this.glow, works = G.works;
    const lines = W && W.fab && W.fab.lines, busy = !!(works ? works.busy : lines && lines.length);
    // press ram: a quick slam, a short hold, a slow rise
    if (busy) {
      const prev = this.ramPh; this.ramPh = (this.ramPh + dt * 1.1) % 1; const p = this.ramPh;
      if (prev < 0.2 && p >= 0.2) { this.slam = Math.max(this.slam, 0.6); G.fx?.sparks?.(_v.set(FX + 0.3, 1.75, FZ + 0.45), 0xffc04a, 4, 2.5); }
      const k = p < 0.2 ? (p / 0.2) * (p / 0.2) : p < 0.3 ? 1 : 1 - (p - 0.3) / 0.7;
      this.ramY = RAM_UP + (RAM_DOWN - RAM_UP) * k;
    } else { this.ramPh = 0; this.ramY += (RAM_UP - this.ramY) * Math.min(1, dt * 3); }
    hex(_c, 0x8a8a7e); kit.put(FX, this.ramY, FZ, 1.15, 0.32, 0.75, 0, 0, 0, _c);
    const rodBot = this.ramY + 0.16; hex(_c, 0xc8c8b8); kit.put(FX, (rodBot + BEAM_BOT) / 2, FZ, 0.18, BEAM_BOT - rodBot, 0.18, 0, 0, 0, _c);
    if (this.slam > 0) { this.slam = Math.max(0, this.slam - dt * 3); _c.setRGB(1, 0.6, 0.2).multiplyScalar(this.slam * 0.8); glow.put(FX, 1.68, FZ, 1.4 * (1 + this.slam), 0.12, 0.9, 0, 0, 0, _c); }
    // plates in stock stack up on the output tray
    this.plateBump = Math.max(0, this.plateBump - dt * 2.5);
    const np = Math.min(8, Math.floor(st.plate || 0));
    hex(_c, 0x9aa0a4);
    for (let n = 0; n < np; n++) { const top = n === np - 1 ? this.plateBump : 0; kit.put(TRAY.x + (n % 2 ? 0.02 : -0.02), TRAY.y + 0.03 + n * 0.065 + top * 0.15, TRAY.z + (n % 3 - 1) * 0.015, 0.5, 0.055, 0.38, 0, (n % 2) * 0.08, 0, _c); }
    // the belt runs while the press does; crates of refined goods ride it from the furnace
    this.beltRun += ((busy ? 1 : 0) - this.beltRun) * Math.min(1, dt * 3);
    this.belt += dt * 0.32 * this.beltRun;
    const CR = [0x8a6a40, 0x7a7a72, 0xb8902a, 0x5aa0b8];
    for (let n = 0; n < 4; n++) {
      const u = (this.belt + n / 4) % 1, s = 0.24 * Math.min(1, u / 0.06, (1 - u) / 0.06);
      if (s <= 0.01) continue;
      _v.set(0, 0.06 + s / 2, 0).applyQuaternion(BELT_Q);
      hex(_c, CR[n]); kit.putQ(BELT_A.x + BELT_DIR.x * BELT_L * u + _v.x, BELT_A.y + BELT_DIR.y * BELT_L * u + _v.y, BELT_A.z + BELT_DIR.z * BELT_L * u + _v.z, s, s, s, BELT_Q, _c);
    }
    // status light on the crown
    if (busy) _c.setRGB(0.2, 1, 0.4).multiplyScalar(0.6 + 0.4 * Math.sin(time * 8)); else _c.setRGB(0.5, 0.3, 0.05);
    glow.put(FX, 4.45, FZ, 0.16, 0.16, 0.16, 0, time, 0, _c);
    // the screen (World redraws the atlas a few times a second)
    const panel = G.world.works && G.world.works.panel;
    if (panel) {
      const s = panel.st, L0 = lines && lines[0];
      s.busy = busy && !!L0; s.prog = L0 ? L0.t / L0.need : 0; s.label = L0 ? (SHORT[L0.r] || 'WORKING') : ''; s.lines = lines ? lines.length : 0;
      s.plates = st.plate || 0; s.lamps = (W && W.up && W.up.lamps) || 0; s.belt = this.belt * BELT_L;
    }
  }
}
const SHORT = { compost: 'COMPOST', plate: 'PLATE', coil: 'COIL', crack: 'GEODE', ration: 'RATION', fuelcell: 'FUEL CELL', flux: 'FLUX', drillbit: 'DRILL BIT', catalyst: 'CATALYST' };

// testing hook (the game wires WorksView itself)

