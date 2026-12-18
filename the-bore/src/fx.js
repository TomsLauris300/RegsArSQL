// Visual effects. Everything is pooled and drawn through a handful of batches (src/batch.js):
//   cutout quads (dust, chunks of crystal, blobs, decals, fireballs, balls, drops)  -> 1 draw call
//   additive quads (sparks, glints, flashes, shock rings, halos, embers)             -> 1 draw call
//   line segments (ball trails, lightning)                                           -> 1 draw call
//   debris cubes (src/debris.js)                                                     -> 1 draw call
// Per-material hit/break feedback (dust, sparks, crystal shards, splashes, gold glints), crack decals
// and impact flashes on the struck face, shockwaves, collapse cascades, TNT rain, the Warden death
// spectacle and the full-screen prestige transitions live here. An FX budget scales spawn counts down
// on phones and when a lot is already alive. Headless bot mode (G.noRender) skips all of it.
import * as THREE from 'three';
import { TUN, fmtBig, stratumOf } from './config.js';
import { glowCanvas, ballCanvas } from './art/props.js';
import { iconCanvas } from './art/icons.js';
import { boomFrames, BOOM_FRAMES, dustFrames, DUST_FRAMES, chunkCanvases, CHUNK_VARIANTS, sparkFrames, starFrames, ringFrames, RING_FRAMES,
  shardFrames, blobFrames, glintFrames, moteCanvas, flashCanvas, crackFrames } from './art/fx-art.js';
import { Atlas, QuadBatch, LineBatch } from './batch.js';
import { Debris } from './debris.js';

function fmtDmg(n) { return n < 100 ? n.toFixed(n < 10 ? 1 : 0) : fmtBig(n); }
const DUST_GREY = new THREE.Color(0x9a9088), SMOKE = new THREE.Color(0x2a2828), WHITE = new THREE.Color(1, 1, 1);
const BOOM_LIFE = 0.5, STAR_LIFE = 0.3;
const R = Math.random, rs = () => R() - 0.5;

// how each block type answers a hit: dust, sparks, crystal shards, liquid splashes or gold glints
const KIND = { dirt: 'dust', gravel: 'dust', rubble: 'dust', stone: 'dust', relic: 'dust',
  ore: 'spark', armor: 'spark', capsule: 'spark', tnt: 'spark', bumper: 'spark', warden: 'spark',
  crystal: 'shard', mirror: 'shard', prism: 'shard', ward: 'shard', void: 'shard', rift: 'shard', well: 'shard', keystone: 'shard',
  magma: 'splash', spore: 'splash', ember: 'splash',
  gold: 'glint', vault: 'glint', lucky: 'glint' };
// particle tint per type (the vein's accent, what the eye reads as "the material")
const TINT = { ore: 0xff9a2e, crystal: 0x6fe3ff, armor: 0xc9d0d6, tnt: 0xffb060, capsule: 0xfff2a0, lucky: 0x7cff6a, keystone: 0xc8a0ff,
  gold: 0xffd700, mirror: 0xe8f6ff, magma: 0xffa020, ward: 0x9fe8c0, relic: 0xf0e0c0, warden: 0xff3a2a, bumper: 0xff7ac0, prism: 0xffffff,
  vault: 0xffd700, spore: 0xa8ff5a, void: 0xc8a0ff, well: 0x9a7aff, rift: 0xc07aff, ember: 0xff7a2a };
const BIG = { gold: 1, vault: 1, lucky: 1, relic: 1, keystone: 1, crystal: 1, armor: 1, rift: 1, ember: 1, void: 1, well: 1, capsule: 1 };
const TIERS = {
  1: { name: 'DEPTH RESET', cur: 'Core shards', col: '#6fe3ff', hex: 0x6fe3ff, deep: '#06202a' },
  2: { name: 'ASCENSION', cur: 'Void Essence', col: '#c07aff', hex: 0xc07aff, deep: '#16062a' },
  3: { name: 'CORE BREACH', cur: 'Embers', col: '#ff7a2a', hex: 0xff7a2a, deep: '#2a0c02' },
};

export class FX {
  constructor(G) {
    this.G = G; const scene = G.scene;
    // ---- one atlas for every pixel frame
    const A = this.atlas = new Atlas(512, 1024);
    const reg = (key, list) => list.map((c, i) => A.add(key + i, c));
    this.F = {
      ball: A.add('ball', ballCanvas()), glow: A.add('glow', glowCanvas()),
      chunk: reg('chunk', chunkCanvases()), dust: reg('dust', dustFrames()), spark: reg('spark', sparkFrames()),
      star: reg('star', starFrames()), ring: reg('ring32_', ringFrames(32)), ring16: reg('ring16_', ringFrames(16)),
      shard: reg('shard', shardFrames()), blob: reg('blob', blobFrames()), glint: reg('glint', glintFrames()),
      mote: A.add('mote', moteCanvas()), flash: A.add('flash', flashCanvas()), crack: reg('crack', crackFrames()),
      icon: {},
    };
    for (const k of ['scrap', 'ore', 'crystal', 'gold', 'relic', 'bar', 'lens', 'ingot']) { const c = iconCanvas(k); if (c) this.F.icon[k] = A.add('icon:' + k, c); }
    this.boomSets = new Map(); this.boomSet(0xff9a2e); this.boomSet(0x9fe8ff); this.boomSet(0x8a6aff);
    // ---- batches
    this.cut = new QuadBatch(scene, A, 2000, false);
    this.add = new QuadBatch(scene, A, 2000, true, 2);
    this.lines = new LineBatch(scene, 24000);
    this.chunks = new Debris(scene, 360);
    // ---- generic particle pool: dust, sparks, shards, blobs, glints, motes, rings, flashes, decals
    this.cap = 1100;
    this.parts = []; this.freeP = [];
    for (let i = 0; i < this.cap; i++) this.freeP.push({});
    this.booms = []; for (let i = 0; i < 12; i++) this.booms.push({ x: 0, y: 0, z: 0, life: 0, rad: 1, frames: null, rot: 0, r: 1, g: 1, b: 1 });
    this.stars = []; for (let i = 0; i < 6; i++) this.stars.push({ x: 0, y: 0, z: 0, life: 0, s: 1, spin: 1, rot: 0 });
    this.bolts = []; for (let i = 0; i < 16; i++) this.bolts.push({ pts: new Float32Array(11 * 3), life: 0 });
    this.flashLight = new THREE.PointLight(0xff9a2e, 0, 14, 1.5); scene.add(this.flashLight);
    this.nums = []; this.numLayer = document.getElementById('nums');
    for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.className = 'num'; this.numLayer.appendChild(d); this.nums.push({ d, p: new THREE.Vector3(), life: 0 }); }
    this.timers = []; this.crk = new WeakMap();
    this.ni = 0; this.v = new THREE.Vector3(); this.c = new THREE.Color(); this.c2 = new THREE.Color();
    this.screenFlash = 0; this.starCd = 0; this.puffBudget = 12; this.hsCd = 0; this.hitN = 0; this.lastR = performance.now();
    // all batching happens right before the scene is drawn: no rendering, no work
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = (...a) => { prev && prev.apply(scene, a); this.render(); };
  }
  get off() { return this.G.noRender; }
  get lite() { return !!this.G.touch; }   // phones: smaller pools (G.touch is set after construction)
  get capN() { return this.lite ? 520 : this.cap; }
  boomSet(color) {
    let s = this.boomSets.get(color);
    if (s) return s;
    if (this.boomSets.size >= 9) return this.boomSets.get(0xff9a2e);   // atlas budget: unusual tints reuse the fire set
    s = boomFrames(color).map((c, i) => this.atlas.add('boom' + color + ':' + i, c));
    if (s.some(f => !f)) s = this.boomSets.get(0xff9a2e);
    this.boomSets.set(color, s); return s;
  }
  // FX budget: phones get fewer particles, and so does a screen that is already busy
  q() { const load = this.parts.length / this.capN; let k = this.lite ? 0.6 : 1; if (load > 0.45) k *= Math.max(0.1, 1 - (load - 0.45) * 1.6); return k; }
  n(n) { const x = n * this.q(); return Math.floor(x + R()); }

  // ---------------------------------------------------------------- generic particles
  // o: frames(array) | frame, add, x,y,z, vx,vy,vz, life, size (sx, sy), rot, spin, col (Color), a,
  //    grav, drag, bounce (floor restitution; -1 sticks), grow (size multiplier at end), mode (0 billboard,
  //    1-3 flat), delay, anim ('life' steps through frames over the lifetime)
  part(o) {
    if (this.parts.length >= this.capN) return null;
    const e = this.freeP.pop(); if (!e) return null;
    e.f = o.frames || null; e.f1 = o.frame || (o.frames && o.frames[0]);
    e.add = !!o.add; e.x = o.x; e.y = o.y; e.z = o.z; e.vx = o.vx || 0; e.vy = o.vy || 0; e.vz = o.vz || 0;
    e.life = e.max = o.life; e.sx = o.sx ?? o.size; e.sy = o.sy ?? o.size; e.rot = o.rot || 0; e.spin = o.spin || 0;
    const c = o.col || WHITE; e.r = c.r; e.g = c.g; e.b = c.b; e.a = o.a ?? 1;
    e.grav = o.grav || 0; e.drag = o.drag || 0; e.bounce = o.bounce ?? null; e.grow = o.grow ?? 1; e.mode = o.mode || 0;
    e.delay = o.delay || 0; e.twinkle = o.twinkle || 0; e.key = o.key || null; e.sqrtGrow = !!o.sqrtGrow;
    this.parts.push(e); return e;
  }

  // ---------------------------------------------------------------- classic API
  debris(p, color, n, sz = 1) {
    if (this.off) return;
    const col = this.c.setHex(color);
    const cn = Math.max(1, this.n(n));
    for (let i = 0; i < cn; i++) {
      const s = (0.09 + R() * 0.16) * sz;
      this.chunks.spawn(p.x + rs() * 0.6, p.y + rs() * 0.6, p.z + R() * 0.4 + 0.3, rs() * 6, R() * 5 + 1, R() * 6 + 1, s, col, 1.6 + R() * 1.4);
    }
    // a few billows of dust in the block's colour
    const puffs = Math.min(this.lite ? 1 : 3, Math.ceil(n / 5) + (sz > 1 ? 2 : 0), this.puffBudget | 0); this.puffBudget -= puffs;   // a whole wall collapsing shouldn't fog the screen
    this.c2.setHex(color).lerp(DUST_GREY, 0.45);
    for (let i = 0; i < puffs; i++) this.dust(this.v.set(p.x + rs() * 0.7 * sz, p.y + rs() * 0.6 * sz, p.z + 0.45), this.c2, (0.6 + R() * 0.4) * sz, 0.55 * (0.8 + R() * 0.5));
  }
  dust(p, col, size, life, delay = 0, vz = 0) {
    if (this.off) return;
    return this.part({ frames: this.F.dust, x: p.x, y: p.y, z: p.z, vx: rs() * 1.2, vy: 0.5 + R() * 0.8, vz: 0.4 + R() * 0.6 + vz, drag: 2.5, life, size: size * 0.7, grow: 1.86,
      rot: ((R() * 4) | 0) * Math.PI / 2, col, delay });
  }
  sparks(p, color, n, speed = 5) {
    if (this.off) return;
    n = this.n(n); const col = this.c.setHex(color);
    for (let i = 0; i < n; i++) {
      this.v.set(rs(), rs(), rs()).normalize().multiplyScalar(speed * (0.5 + R()));
      const s = 0.13 + R() * 0.12;
      this.part({ frames: this.F.spark, add: true, x: p.x, y: p.y, z: p.z, vx: this.v.x, vy: this.v.y, vz: this.v.z, grav: 6, life: 0.25 + R() * 0.3, size: s, col });
    }
  }
  explosion(p, rad, color = 0xff9a2e, quiet = false) {
    if (this.off) return;
    let e = this.booms[0]; for (const b of this.booms) if (b.life < e.life) e = b;   // free or oldest
    e.frames = this.boomSet(color); e.rot = ((R() * 4) | 0) * Math.PI / 2;
    e.x = p.x; e.y = p.y; e.z = p.z + 0.5; e.rad = rad; e.life = BOOM_LIFE;
    this.c.setHex(color); e.r = this.c.r; e.g = this.c.g; e.b = this.c.b;
    // flash and shock ring
    this.c.setHex(color).lerp(WHITE, 0.5);
    this.part({ frame: this.F.glow, add: true, x: e.x, y: e.y, z: e.z + 0.05, life: 0.12, size: rad * 2.4, grow: 0.5, col: this.c, a: 0.8 });
    this.c.setHex(color).lerp(WHITE, 0.35);
    this.part({ frames: this.F.ring, add: true, x: e.x, y: e.y, z: e.z + 0.1, life: 0.19, size: rad * 0.8, grow: 4.25, sqrtGrow: true, col: this.c });
    if (quiet) return;
    this.flashLight.position.copy(p); this.flashLight.intensity = 40; this.flashLight.color.setHex(color);
    this.sparks(p, 0xffd27a, 14, 9);
    // lingering smoke rolls in as the fireball breaks up, plus a few slow embers
    this.c2.setHex(color).lerp(SMOKE, 0.85);
    for (let i = 0, n = this.lite ? 1 : 3; i < n; i++) this.dust(this.v.set(p.x + rs() * rad * 0.9, p.y + (R() - 0.2) * rad * 0.6, p.z + 0.35), this.c2, rad * (0.6 + R() * 0.35), 0.8 + R() * 0.4, 0.18 + i * 0.06);
    this.sparks(p, color === 0xff9a2e ? 0xff6a1a : color, this.lite ? 3 : 6, 3);
    this.screenFlash = Math.min(0.35, this.screenFlash + 0.12);
  }
  starburst(p, size = 1) {
    if (this.off) return;
    let e = this.stars[0]; for (const s of this.stars) if (s.life < e.life) e = s;
    e.x = p.x; e.y = p.y; e.z = p.z + 0.6; e.s = size; e.life = STAR_LIFE; e.spin = R() < 0.5 ? -2 : 2; e.rot = R() * 0.8;
  }
  bolt(a, b) {
    if (this.off) return;
    const e = this.bolts.find(x => x.life <= 0) || this.bolts[0];
    const arr = e.pts; const n = 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n; const j = (i === 0 || i === n) ? 0 : 0.25;
      arr[i * 3] = a.x + (b.x - a.x) * t + rs() * j;
      arr[i * 3 + 1] = a.y + (b.y - a.y) * t + rs() * j;
      arr[i * 3 + 2] = a.z + (b.z - a.z) * t + rs() * j;
    }
    e.life = 0.14;
    // a hot spark where the arc lands
    this.part({ frame: this.F.flash, add: true, x: b.x, y: b.y, z: b.z + 0.05, life: 0.1, size: 0.45, grow: 0.4, col: this.c.setHex(0xbfefff) });
  }
  // impact ring on a surface (balls): flat in the plane facing the given axis
  ring(p, axis, size, color, life = 0.22) {
    if (this.off) return;
    this.part({ frames: this.F.ring16, add: true, x: p.x, y: p.y, z: p.z + (axis === 2 ? 0.02 : 0), life, size: size * 0.5, grow: 4.8, col: this.c.setHex(color), mode: axis + 1, sqrtGrow: true });
  }
  // camera-facing shockwave for big hits, crits and kills
  shock(p, size, color, life = 0.28) {
    if (this.off) return;
    this.part({ frames: this.F.ring, add: true, x: p.x, y: p.y, z: p.z + 0.3, life, size: size * 0.25, grow: 4, col: this.c.setHex(color) });
  }
  number(p, amount, crit, bank, key, label) {
    if (this.off) return;
    if (crit && !label && this.starCd <= 0) { this.starburst(p, 1.1); this.starCd = this.lite ? 0.12 : 0.06; }
    // rapid hits on the same block add up into one number instead of stacking
    // (crits merge with crits the same way); and past a cap only labels and new crits get a fresh number
    if (key && !label) for (const n of this.nums) if (n.key === key && n.life > 0.45 && n.crit === crit) { n.sum += amount; n.life = 0.7; n.d.textContent = (crit ? 'CRIT ' : '') + fmtDmg(n.sum); return; }
    const touch = !!this.G?.touch;
    if (!label) { let live = 0; for (const n of this.nums) if (n.life > 0) live++; if (live >= (touch ? 8 : 18) && !(crit && live < (touch ? 11 : 26))) return; }
    const pos = this.tmpP || (this.tmpP = new THREE.Vector3());
    pos.copy(p).add(this.v.set(rs() * 0.4, 0.3, 0.6));
    // where will it land on screen? Numbers of the same kind right on top of a live one merge into it
    // (side-by-side blocks would otherwise print "891k891k"); anything else takes the nearest free row
    // above or below inside the safe area, and a plain number with no free row is dropped
    let oy = 0, sx = null, sy = 0;
    const sc = this.numScreen(pos);
    if (sc) {
      const txt = label || (crit ? 'CRIT ' : '') + fmtDmg(amount), cw = (touch ? 8.5 : 11) * (crit ? 1.25 : 1), row = touch ? 20 : 26;
      const hits = (y, w) => this.nums.find(n => n.life > 0.1 && n.sx != null && Math.abs(n.sx - sc.x) < (w + n.w) / 2 + 4 && Math.abs(n.sy - (sc.y + y)) < row - 2);
      const w = txt.length * cw, near = hits(0, w);
      if (near && !label && !near.label && near.crit === crit) { near.sum += amount; near.life = 0.7; near.d.textContent = (crit ? 'CRIT ' : '') + fmtDmg(near.sum); near.w = near.d.textContent.length * cw; return; }
      if (near) {
        let ok = false;
        for (const k of [-1, 1, -2, 2, -3, 3]) { const y = sc.y + k * row; if (y < sc.y0 - 2 || y > sc.y1 + 2 || hits(k * row, w)) continue; oy = k * row; ok = true; break; }
        if (!ok && !label && !crit) return;
      }
      sx = sc.x; sy = sc.y + oy;
    }
    // the clamp into the safe area is fixed at spawn: every number then rises the same way, so two
    // numbers never slide into each other against the edge of the safe area
    const e = this.nums[this.ni++ % this.nums.length];
    e.key = key; e.sum = amount; e.crit = crit; e.label = !!label; e.oy = oy; e.sx = sx; e.sy = sy;
    e.dx = sc ? sc.x - sc.rx : 0; e.dy = sc ? sc.y - sc.ry : 0;
    e.p.copy(pos); e.life = 0.7;
    e.d.textContent = label || (crit ? 'CRIT ' : '') + fmtDmg(amount);
    e.w = e.d.textContent.length * (touch ? 8.5 : 11) * (crit ? 1.25 : 1);
    e.d.className = crit ? 'num crit' : bank ? 'num bank' : 'num';
  }
  // screen position of a world point, clamped into the safe middle of the screen (clear of the HUD
  // columns, the top button row and the touch buttons); null when behind the camera
  numScreen(p) {
    const cam = this.cam; if (!cam) return null;
    const v = this.v2 || (this.v2 = new THREE.Vector3()); v.copy(p).project(cam);
    if (v.z > 1) return null;
    const w = this.vw, h = this.vh, t = !!this.G?.touch;
    const x0 = w * (t ? 0.25 : 0.22), x1 = w * (t ? 0.74 : 0.78), y0 = h * (t ? 0.3 : 0.14), y1 = h * (t ? 0.74 : 0.8);
    const out = this.scOut || (this.scOut = { x: 0, y: 0 });
    out.rx = (v.x + 1) / 2 * w; out.ry = (1 - v.y) / 2 * h;
    out.x = Math.max(x0, Math.min(x1, out.rx)); out.y = Math.max(y0, Math.min(y1, out.ry)); out.x0 = x0; out.x1 = x1; out.y0 = y0; out.y1 = y1;
    return out;
  }
  toast(t) { this.G.ui.toast(t); }
  after(t, fn) { this.timers.push({ t, fn }); }
  // hit-stop with a cooldown: big moments freeze for a beat, a stream of crits never turns into a slideshow
  punch(t) { if (this.off) return; if (this.hsCd <= 0) { this.G.hitstop(t); this.hsCd = 0.45; } }

  // ---------------------------------------------------------------- per-material feedback
  matColor(b, out) {
    const t = TINT[b.type];
    if (t) return out.setHex(t);
    const st = stratumOf(b.layer?.n || 1);
    out.setHex(st.stone);
    if (b.type === 'dirt') out.lerp(this.c2.setHex(0x6a4a2e), 0.45);
    else if (b.type === 'gravel') out.lerp(this.c2.setHex(0x8a8a86), 0.35);
    else if (b.type === 'rubble') out.setHex(st.rock).lerp(this.c2.setHex(st.stone), 0.4);
    return out.multiplyScalar(1.25);
  }
  // the face a hit landed on: the side the ball came from (o.dir is the ball's velocity into the block)
  face(b, o, out) {
    const d = o.dir; let ax = 2, s = 1;
    if (d) { const x = Math.abs(d.x), y = Math.abs(d.y), z = Math.abs(d.z); ax = x >= y && x >= z ? 0 : y >= z ? 1 : 2; s = -Math.sign(ax === 0 ? d.x : ax === 1 ? d.y : d.z) || 1; }
    const h = (b.half || 0.5) + 0.03;
    out.set(b.cx, b.cy, b.cz);
    const j = h * 0.5;
    if (ax === 0) { out.x += s * h; out.y += rs() * j; out.z += rs() * j; } else if (ax === 1) { out.y += s * h; out.x += rs() * j; out.z += rs() * j; } else { out.z += s * h; out.x += rs() * j; out.y += rs() * j; }
    this.fax = ax; this.fs = s; return out;
  }
  burst(kind, p, col, k, nx, ny, nz) {
    // k: strength (1 = a hit, ~4 = a break). n* = outward normal of the face
    const F = this.F;
    const out = (sp, up = 1) => { this.v.set(nx * sp + rs() * sp, ny * sp + rs() * sp + up, nz * sp + rs() * sp); return this.v; };
    if (kind === 'dust') {
      for (let i = 0, n = this.n(1 * k); i < n; i++) { const v = out(0.8, 0.4); this.part({ frames: F.dust, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, drag: 2.6, life: 0.45 + R() * 0.3, size: (0.35 + R() * 0.25) * Math.sqrt(k), grow: 1.9, rot: ((R() * 4) | 0) * 1.5708, col: this.c2.copy(col).lerp(DUST_GREY, 0.35) }); }
      for (let i = 0, n = this.n(2.5 * k); i < n; i++) { const v = out(2.2, 1.5); this.part({ frame: F.mote, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: 12, bounce: 0.3, life: 0.5 + R() * 0.5, size: 0.05 + R() * 0.05, col }); }
    } else if (kind === 'spark') {
      for (let i = 0, n = this.n(3 * k); i < n; i++) { const v = out(4 + k, 1.5); this.part({ frames: F.spark, add: true, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: 14, bounce: 0.5, life: 0.3 + R() * 0.35, size: 0.12 + R() * 0.12, col: this.c2.copy(col).lerp(WHITE, 0.5) }); }
      for (let i = 0, n = this.n(1.5 * k); i < n; i++) { const v = out(3, 2); this.part({ frame: F.mote, add: true, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: 10, bounce: 0.4, life: 0.5 + R() * 0.4, size: 0.06, col: this.c2.setHex(0xffb050) }); }
    } else if (kind === 'shard') {
      for (let i = 0, n = this.n(2 * k); i < n; i++) { const v = out(2.6, 2); this.part({ frames: F.shard, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: 13, bounce: 0.35, life: 0.7 + R() * 0.6, sx: 0.12 + R() * 0.1, sy: 0.24 + R() * 0.16, rot: R() * 6.28, spin: rs() * 18, col: this.c2.copy(col).multiplyScalar(1.2) }); }
      for (let i = 0, n = this.n(0.8 * k); i < n; i++) { const v = out(1.2, 0.5); this.part({ frames: F.glint, add: true, x: p.x + rs() * 0.4, y: p.y + rs() * 0.4, z: p.z, vx: v.x, vy: v.y, vz: v.z, drag: 3, life: 0.3 + R() * 0.25, size: 0.3 + R() * 0.2, twinkle: 1, col }); }
    } else if (kind === 'splash') {
      for (let i = 0, n = this.n(2.5 * k); i < n; i++) { const v = out(2.4, 2.4); this.part({ frames: F.blob, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: 15, bounce: -1, life: 0.8 + R() * 0.7, size: 0.1 + R() * 0.12, col: this.c2.copy(col).multiplyScalar(1.15) }); }
      for (let i = 0, n = this.n(1 * k); i < n; i++) { const v = out(1.6, 1.2); this.part({ frame: F.mote, add: true, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: -1, drag: 1.5, life: 0.5 + R() * 0.4, size: 0.07, col }); }
    } else if (kind === 'glint') {
      for (let i = 0, n = this.n(1.2 * k); i < n; i++) this.part({ frames: F.glint, add: true, x: p.x + rs() * 0.8, y: p.y + rs() * 0.8, z: p.z + R() * 0.3, vx: rs() * 0.4, vy: 0.4 + R() * 0.8, vz: 0.3, drag: 1, life: 0.4 + R() * 0.5, size: 0.3 + R() * 0.3, twinkle: 1, col: this.c2.copy(col).lerp(WHITE, 0.3) });
      for (let i = 0, n = this.n(2 * k); i < n; i++) { const v = out(3, 2.5); this.part({ frames: F.spark, add: true, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, grav: 10, bounce: 0.45, life: 0.4 + R() * 0.4, size: 0.12 + R() * 0.08, col }); }
    }
  }
  // a non-lethal hit: impact flash and crack decal on the struck face, a material-flavoured puff
  hitMat(b, o = {}) {
    if (this.off || !b) return;
    if (++this.hitN > (this.lite ? 14 : 28)) return;   // per-frame cap: a 200-ball volley can't flood the pool
    const kind = KIND[b.type] || 'dust';
    const col = this.matColor(b, this.c);
    if (o.acid) { if (R() < 0.15) this.burst('splash', this.v.set(b.cx + rs() * 0.8, b.cy + 0.5, b.cz + 0.5), this.c.setHex(0x9cff3a), 0.4, 0, 1, 0); return; }
    const p = this.face(b, o, this.pp || (this.pp = new THREE.Vector3()));
    const ax = this.fax, s = this.fs, nx = ax === 0 ? s : 0, ny = ax === 1 ? s : 0, nz = ax === 2 ? s : 0;
    if (!o.blast && !o.chain) {
      this.part({ frame: this.F.flash, add: true, x: p.x, y: p.y, z: p.z, life: 0.09, size: (b.half || 0.5) * 1.3, grow: 0.5, mode: ax + 1, col: this.c2.copy(col).lerp(WHITE, 0.6), a: 0.9 });
      // one crack decal per block, deepening with damage (filler is chewed too fast to bother)
      if (!b.filler && !b.boss) {
        const st = b.hp < b.max * 0.33 ? 2 : b.hp < b.max * 0.66 ? 1 : 0;
        const old = this.crk.get(b), d = old && old.key === b && old.life > 0 ? old : null;
        if (d) { d.f1 = this.F.crack[Math.max(st, d.st)]; d.st = Math.max(st, d.st); d.life = d.max; }
        else { const e = this.part({ frame: this.F.crack[st], x: p.x, y: p.y, z: p.z, life: 0.9, size: (b.half || 0.5) * (0.9 + R() * 0.3), rot: ((R() * 4) | 0) * 1.5708, mode: ax + 1, key: b, col: this.c2.copy(col).multiplyScalar(0.6) }); if (e) { e.st = st; this.crk.set(b, e); } }
      }
    }
    this.burst(kind, p, col, o.crit ? 1.8 : b.filler ? 0.5 : 1, nx, ny, nz);
    if (o.crit) this.shock(p, 1.4, 0xffffff, 0.24);
  }
  // a block destroyed at p: a bigger, material-flavoured burst; big veins get a shockwave and a beat of hit-stop
  breakMat(b, p, o = {}) {
    if (this.off || !b || b.boss) return;
    const kind = KIND[b.type] || 'dust';
    const col = this.matColor(b, this.c);
    if (o.collapse) { if (R() < (o.quiet ? 0.2 : 0.6)) this.burst(kind, p, col, 1.2, 0, 0.3, 1); return; }
    if (b.filler) { this.burst('dust', p, col, b.type === 'dirt' ? 1.6 : 1.2, 0, 0.3, 1); return; }
    const ck = this.crk.get(b); if (ck && ck.key === b) ck.life = Math.min(ck.life, 0.05);
    this.burst(kind, p, col, 3.5, 0, 0.3, 1);
    if (kind !== 'dust') this.burst('dust', p, this.matColor({ type: 'stone', layer: b.layer }, this.c2.clone()), 1.2, 0, 0.3, 1);
    if (BIG[b.type]) {
      this.shock(p, 2.6, TINT[b.type] || 0xffffff, 0.32);
      this.part({ frame: this.F.glow, add: true, x: p.x, y: p.y, z: p.z + 0.5, life: 0.16, size: 2.6, grow: 0.4, col: this.c2.setHex(TINT[b.type] || 0xffffff), a: 0.7 });
      this.punch(o.crit ? 0.05 : 0.035); this.G.shake(0.12);
      if (kind === 'glint') for (let i = 0, n = this.n(10); i < n; i++) this.part({ frames: this.F.glint, add: true, x: p.x, y: p.y, z: p.z + 0.4, vx: Math.cos(i * 0.9) * 1.4, vy: 1.5 + i * 0.25, vz: Math.sin(i * 0.9) * 1.4 + 0.6, drag: 1.4, life: 0.8 + R() * 0.4, size: 0.35, twinkle: 1, col: this.c2.setHex(0xffe680), delay: i * 0.035 });
    } else if (o.crit) this.shock(p, 1.8, 0xffffff, 0.24);
  }

  // ---------------------------------------------------------------- set pieces
  // a layer caves in: a dust wave rolls through the slab front to back, rock rains from the roof, the floor rumbles
  collapse(L) {
    if (this.off || !L) return;
    const st = stratumOf(L.n || 1), dust = new THREE.Color(st.stone).lerp(DUST_GREY, 0.2).multiplyScalar(0.85), rock = new THREE.Color(st.rock).lerp(new THREE.Color(st.stone), 0.5);
    const z0 = L.z ?? 0, W = TUN.halfW;
    for (let k = 0; k < 3; k++) {
      this.after(0.1 + k * 0.16, () => {
        const cols = this.lite ? 3 : 5;
        for (let i = 0; i < cols; i++) {
          const x = -W + (i + 0.5) * (2 * W / cols) + rs() * 0.6;
          this.part({ frames: this.F.dust, x, y: 0.5 + R() * 1.2, z: z0 - k + 0.6, vx: rs() * 0.8, vy: 0.4 + R() * 0.5, vz: 1.8 + R() * 1.2, drag: 1.2, life: 0.9 + R() * 0.4, size: 0.7 + R() * 0.4, grow: 1.9, rot: ((R() * 4) | 0) * 1.5708, col: dust, delay: R() * 0.06 });
          if (!this.lite || i % 2) this.part({ frames: this.F.dust, x, y: 2.6 + R() * 2.4, z: z0 - k + 0.5, vx: rs() * 0.6, vy: -0.2, vz: 1.2 + R(), drag: 1.2, life: 0.8 + R() * 0.4, size: 0.6 + R() * 0.35, grow: 1.8, col: dust });
        }
        this.G.shake(0.22);
      });
    }
    // chunks rain from the roof over the slab
    const rain = this.lite ? 20 : 44;
    for (let i = 0; i < rain; i++) this.after(0.05 + R() * 1.1, () => this.chunks.spawn(rs() * 2 * W * 0.9, TUN.h - 0.3, z0 + 0.8 - R() * 3, rs(), -1 - R() * 4, 0.5 + R() * 1.5, 0.12 + R() * 0.25, rock, 1.8 + R()));
    for (let i = 0; i < (this.lite ? 10 : 24); i++) this.after(R() * 1.3, () => this.part({ frame: this.F.mote, x: rs() * 2 * W, y: TUN.h - 0.2, z: z0 + 1 + R() * 4, vy: -0.6, grav: 3, life: 1.4, size: 0.05 + R() * 0.04, col: dust }));
    this.after(0.55, () => this.G.shake(0.3)); this.after(0.95, () => this.G.shake(0.2));
  }
  // TNT goes off: burning rock flung out, embers, a couple of secondary pops and dust shaken off the roof
  tntRain(p) {
    if (this.off) return;
    const hot = this.c2.setHex(0x3a1c10);
    for (let i = 0, n = this.n(16); i < n; i++) this.chunks.spawn(p.x + rs() * 0.5, p.y + rs() * 0.5, p.z + 0.4, rs() * 9, 2 + R() * 7, 1 + R() * 7, 0.1 + R() * 0.18, hot, 1.8 + R() * 1.2, 0.8);
    for (let i = 0, n = this.n(22); i < n; i++) this.part({ frame: this.F.mote, add: true, x: p.x, y: p.y, z: p.z + 0.3, vx: rs() * 8, vy: 1 + R() * 6, vz: R() * 6, grav: 6, drag: 1.2, bounce: 0.3, life: 0.8 + R() * 0.8, size: 0.07 + R() * 0.05, col: this.c.setHex(R() < 0.5 ? 0xffa030 : 0xff5a10) });
    for (let i = 0; i < 2; i++) this.after(0.1 + i * 0.12, () => this.explosion(this.v.set(p.x + rs() * 1.6, p.y + rs() * 1.2, p.z + 0.2), 0.6 + R() * 0.3, 0xff9a2e, true));
    const rock = this.c.setHex(stratumOf(this.G.S.layer || 1).rock).clone();
    for (let i = 0, n = this.n(10); i < n; i++) this.after(0.1 + R() * 0.5, () => this.chunks.spawn(p.x + rs() * 3, TUN.h - 0.3, p.z + 0.5 + R() * 2, 0, -2 - R() * 3, 0.5, 0.1 + R() * 0.2, rock, 1.6));
  }
  // the Warden dies: a rolling chain of blasts across its body, then a final burst of rock, light and gold
  wardenDeath(p, color = 0xff3a2a) {
    if (this.off) return;
    const P = p.clone(), dark = new THREE.Color(0x2a1a1a), acc = new THREE.Color(color).lerp(dark, 0.55);
    this.shock(P, 4, color, 0.4);
    this.sparks(P, color, 30, 9);
    for (let i = 0; i < 6; i++) this.after(0.06 + i * 0.11, () => {
      this.v.set(P.x + rs() * 2, P.y + rs() * 2, P.z + R() * 0.6);
      this.explosion(this.v, 0.9 + R() * 0.7, i % 2 ? color : 0xff9a2e, i % 3 !== 0);
      for (let k = 0, n = this.n(8); k < n; k++) this.chunks.spawn(this.v.x, this.v.y, this.v.z + 0.3, rs() * 8, 1 + R() * 6, 0.5 + R() * 3.5, 0.12 + R() * 0.2, k % 3 ? dark : acc, 2.2 + R(), k % 4 === 0 ? 0.35 : 0);
      this.G.shake(0.35);
    });
    this.after(0.78, () => {
      this.explosion(P, 2.8, color);
      this.shock(P, 9, 0xffffff, 0.5); this.shock(P, 6, color, 0.6);
      this.part({ frame: this.F.glow, add: true, x: P.x, y: P.y, z: P.z + 0.8, life: 0.35, size: 9, grow: 0.3, col: this.c.setHex(color).lerp(WHITE, 0.4) });
      for (let k = 0, n = this.n(50); k < n; k++) this.chunks.spawn(P.x + rs() * 1.6, P.y + rs() * 1.6, P.z + 0.4, rs() * 12, 2 + R() * 9, 1 + R() * 4.5, 0.12 + R() * 0.26, k % 3 ? dark : acc, 2.5 + R() * 1.5, k % 5 === 0 ? 0.4 : 0);
      for (let k = 0, n = this.n(26); k < n; k++) this.part({ frames: this.F.glint, add: true, x: P.x + rs() * 2.4, y: P.y + rs() * 2, z: P.z + 0.6, vx: rs() * 2, vy: 1 + R() * 2.5, vz: 1 + R() * 1.5, drag: 1.1, life: 1 + R() * 0.8, size: 0.35 + R() * 0.3, twinkle: 1, col: this.c.setHex(0xffd84a), delay: R() * 0.3 });
      for (let k = 0, n = this.n(4); k < n; k++) this.dust(this.v.set(P.x + rs() * 3, 0.6 + R() * 2, P.z + 0.8), this.c.setHex(0x4a3a34), 1.6 + R(), 1.3 + R() * 0.5, 0.1 + k * 0.08, 1.5);
      this.screenFlash = Math.min(0.6, this.screenFlash + 0.4); this.G.shake(1);
    });
  }

  // ---------------------------------------------------------------- prestige transitions
  // tier 1 Depth Reset, 2 Ascension, 3 Core Breach. ~2.5 s: the world implodes into the crosshair,
  // a flash in the tier colour covers the screen (onMidpoint swaps the world there), the title slams
  // in and everything bursts back out. o: { gain, title, sub } optional text overrides.
  prestige(tier, onMidpoint, o = {}) {
    const G = this.G;
    const call = () => { if (!onMidpoint) return; const f = onMidpoint; onMidpoint = null; try { f(); } catch (e) { console.error(e); } };
    if (G.manual || G.noRender || typeof document === 'undefined' || !document.body) { call(); return; }
    if (this.pres) { this.pres.finish(); }
    const T = TIERS[tier] || TIERS[1];
    const sub = o.sub || (o.gain != null ? `+${typeof o.gain === 'number' ? fmtBig(o.gain) : o.gain} ${T.cur}` : T.cur);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:auto;overflow:hidden;touch-action:none;';
    const cv = document.createElement('canvas');
    const scale = 4, W = Math.max(80, Math.ceil(innerWidth / scale)), H = Math.max(60, Math.ceil(innerHeight / scale));
    cv.width = W; cv.height = H;
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;image-rendering:crisp-edges;';
    const title = document.createElement('div');
    const small = innerHeight < 500, fs = Math.round(Math.min(64, Math.max(30, innerWidth / 13)));
    title.style.cssText = `position:absolute;left:0;right:0;top:50%;transform:translateY(-60%);text-align:center;font-family:inherit;font-weight:900;letter-spacing:.12em;
      font-size:${fs}px;color:#fff;text-shadow:3px 0 0 ${T.deep},-3px 0 0 ${T.deep},0 3px 0 ${T.deep},0 -3px 0 ${T.deep},4px 5px 0 #000,0 0 22px ${T.col};opacity:0;white-space:nowrap;`;
    title.textContent = o.title || T.name;
    const subEl = document.createElement('div');
    subEl.style.cssText = `position:absolute;left:0;right:0;top:50%;transform:translateY(${small ? 38 : 60}%);margin-top:${small ? 14 : 26}px;text-align:center;font-family:inherit;font-weight:700;
      font-size:${small ? 17 : 26}px;color:${T.col};text-shadow:2px 0 0 #000,-2px 0 0 #000,0 2px 0 #000,0 -2px 0 #000;opacity:0;letter-spacing:.08em;white-space:nowrap;`;
    subEl.textContent = sub;
    const band = document.createElement('div');
    band.style.cssText = `position:absolute;left:0;right:0;top:50%;height:${small ? 120 : 210}px;transform:translateY(-50%);opacity:0;
      background:linear-gradient(transparent,rgba(0,0,0,.62) 28%,rgba(0,0,0,.62) 72%,transparent);`;
    root.append(cv, band, title, subEl); document.body.appendChild(root);
    const g = cv.getContext('2d');
    const col = new THREE.Color(T.hex), cr = col.r * 255 | 0, cg = col.g * 255 | 0, cb = col.b * 255 | 0;
    const cx = W / 2, cy = H / 2, maxR = Math.hypot(cx, cy);
    // particles: start scattered, spiral into the crosshair; after the flash they fly back out
    const N = this.lite ? 140 : 260, ps = [];
    for (let i = 0; i < N; i++) {
      const a = R() * Math.PI * 2, d = maxR * (0.55 + R() * 0.6);
      ps.push({ a, d, d0: d, sp: 0.6 + R() * 0.8, sz: R() < 0.2 ? 2 : 1, w: (tier === 2 ? 2.2 : tier === 3 ? 0.4 : 1) * (R() < 0.5 ? 1 : -1) * (0.5 + R()), hot: R() });
    }
    const cam = G.camera, fov0 = G.S.settings?.fov || cam?.fov || 72, motion = G.S.settings?.shake ?? 1;
    const MID = 1.0, END = 2.5, t0 = performance.now();
    let raf = 0, midDone = false;
    const finish = () => {
      cancelAnimationFrame(raf); call(); root.remove(); this.pres = null;
      if (cam) { cam.fov = fov0 + (G.fk || 0); cam.updateProjectionMatrix(); }
    };
    this.pres = { finish };
    G.shake?.(0.25); G.sfx?.collapse?.();
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= END) { finish(); return; }
      raf = requestAnimationFrame(step);
      g.clearRect(0, 0, W, H);
      if (t < MID) {
        const k = t / MID, e = k * k;
        // a tightening vignette in the tier colour, the view pulled in toward the crosshair
        const grad = g.createRadialGradient(cx, cy, maxR * (1 - e * 0.85), cx, cy, maxR * 1.05);
        grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(0.5, `rgba(${cr >> 2},${cg >> 2},${cb >> 2},${0.6 * e})`); grad.addColorStop(1, `rgba(0,0,0,${0.95 * e})`);
        g.fillStyle = `rgba(0,0,0,${0.3 * e})`; g.fillRect(0, 0, W, H);
        g.fillStyle = grad; g.fillRect(0, 0, W, H);
        if (cam && motion > 0) { cam.fov = fov0 - 14 * e * motion; cam.updateProjectionMatrix(); }
        for (const q of ps) {
          q.d = q.d0 * Math.max(0, 1 - Math.pow(k, 1.6) * (0.9 + q.sp * 0.25));
          q.a += q.w * 0.03 * (1 + 2 * k);
          const x = cx + Math.cos(q.a) * q.d, y = cy + Math.sin(q.a) * q.d * 0.8;
          const tail = 4 + 10 * k * q.sp;
          g.strokeStyle = `rgba(${cr},${cg},${cb},${0.35 + 0.5 * k})`; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(q.a) * tail, y + Math.sin(q.a) * tail * 0.8); g.stroke();
          g.fillStyle = q.hot > 0.7 ? '#fff' : T.col; g.fillRect(x | 0, y | 0, q.sz, q.sz);
        }
        // the core: a hot dot that swells as everything pours in
        const rr = 1 + 6 * e;
        g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.fill();
        g.strokeStyle = T.col; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, maxR * (1 - e) + rr, 0, 7); g.stroke();
      } else {
        if (!midDone) {
          midDone = true; call();
          G.fovKick?.(16); G.shake?.(0.9); G.hitstop?.(0.08);
          if (cam) { cam.fov = fov0 + (G.fk || 0); cam.updateProjectionMatrix(); }
          for (const q of ps) { q.d = 0; q.sp = 0.6 + R() * 2.2; q.a = R() * Math.PI * 2; }
          root.style.pointerEvents = 'none';
        }
        const k = (t - MID) / (END - MID);
        // flash: white, then the tier colour, then clear
        const fl = k < 0.08 ? 1 : Math.max(0, 1 - (k - 0.08) / 0.32);
        if (fl > 0) {
          const w = Math.max(0, 1 - k / 0.12);
          g.fillStyle = `rgba(${cr + ((255 - cr) * w) | 0},${cg + ((255 - cg) * w) | 0},${cb + ((255 - cb) * w) | 0},${fl})`; g.fillRect(0, 0, W, H);
        }
        // outward shock rings and the burst
        for (let r = 0; r < 2; r++) {
          const rk = Math.min(1, k * (1.6 - r * 0.5)); if (rk >= 1) continue;
          g.strokeStyle = r ? T.col : '#fff'; g.globalAlpha = 1 - rk; g.lineWidth = 3 - r;
          g.beginPath(); g.arc(cx, cy, maxR * 1.1 * Math.sqrt(rk), 0, 7); g.stroke(); g.globalAlpha = 1;
        }
        const ease = 1 - Math.pow(1 - Math.min(1, k * 1.4), 3);
        for (const q of ps) {
          const d = maxR * 1.2 * ease * q.sp * 0.7;
          const x = cx + Math.cos(q.a) * d, y = cy + Math.sin(q.a) * d * 0.8 - (tier === 3 ? k * k * 30 * q.sp : 0);
          if (1 - k < q.hot * 0.5) continue;
          g.fillStyle = q.hot > 0.6 ? '#fff' : T.col; g.fillRect(x | 0, y | 0, q.sz + (k < 0.3 ? 1 : 0), q.sz);
        }
        // the title slams in, holds, then everything fades
        const tk = Math.min(1, k / 0.14), out = k > 0.72 ? 1 - (k - 0.72) / 0.28 : 1;
        title.style.opacity = String(Math.max(0, Math.min(1, tk * 1.5) * out));
        title.style.transform = `translateY(-60%) scale(${(1 + 1.4 * Math.pow(1 - tk, 2)).toFixed(3)})`;
        const sk = Math.max(0, Math.min(1, (k - 0.12) / 0.15));
        subEl.style.opacity = String(sk * out); band.style.opacity = String(Math.min(1, tk * 1.5) * out * 0.9);
        root.style.opacity = String(k > 0.8 ? Math.max(0, 1 - (k - 0.8) / 0.2) : 1);
      }
    };
    raf = requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- simulation
  update(dt, camera, w, h) {
    this.hitN = 0;
    if (this.off) return;
    // hit-stop freezes the debris too: that frozen beat is what sells the impact
    const G = this.G, sdt = G.hs > 0 ? dt * 0.12 : G.slow > 0 ? dt * 0.5 : dt;
    this.hsCd -= dt;
    for (let i = this.timers.length - 1; i >= 0; i--) { const e = this.timers[i]; e.t -= sdt; if (e.t <= 0) { this.timers[i] = this.timers[this.timers.length - 1]; this.timers.pop(); e.fn(); } }
    this.chunks.limit = this.lite ? 180 : 360; this.chunks.update(sdt);
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const e = P[i];
      if (e.delay > 0) { e.delay -= sdt; continue; }
      e.life -= sdt;
      if (e.life <= 0) { P[i] = P[P.length - 1]; P.pop(); e.key = null; this.freeP.push(e); continue; }
      if (e.grav) e.vy -= e.grav * sdt;
      if (e.drag) { const k = Math.max(0, 1 - e.drag * sdt); e.vx *= k; e.vy *= k; e.vz *= k; }
      e.x += e.vx * sdt; e.y += e.vy * sdt; e.z += e.vz * sdt;
      e.rot += e.spin * sdt;
      if (e.bounce !== null && e.y < e.sy * 0.4) {
        e.y = e.sy * 0.4;
        if (e.bounce < 0) { e.vx = e.vy = e.vz = 0; e.spin = 0; if (e.f && e.f.length > 1) { e.f1 = e.f[1]; e.f = null; e.sx *= 1.6; } }   // splat
        else { e.vy *= -e.bounce; e.vx *= 0.6; e.vz *= 0.6; e.spin *= 0.5; }
      }
      if (e.z < 0) { const lim = TUN.halfW - 0.05; if (e.x > lim) { e.x = lim; e.vx *= -0.4; } else if (e.x < -lim) { e.x = -lim; e.vx *= -0.4; } }
    }
    for (const e of this.booms) if (e.life > 0) e.life -= sdt;
    this.starCd -= dt; this.puffBudget = Math.min(12, this.puffBudget + dt * 40);
    for (const e of this.stars) if (e.life > 0) { e.life -= sdt; e.rot += e.spin * sdt; }
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 160);
    for (const e of this.bolts) if (e.life > 0) e.life -= dt;
    this.screenFlash = Math.max(0, this.screenFlash - dt * 1.5);
    this.cam = camera; this.vw = w; this.vh = h;
    for (const e of this.nums) {
      if (e.life <= 0) { if (e.d.style.opacity !== '0') e.d.style.opacity = '0'; e.sx = null; continue; }
      e.life -= dt; e.p.y += dt * 1.2;
      const sc = this.numScreen(e.p);
      if (!sc) { e.d.style.opacity = '0'; e.sx = null; continue; }
      e.sx = Math.max(sc.x0, Math.min(sc.x1, sc.rx + (e.dx || 0))); e.sy = Math.max(sc.y0 - 36, Math.min(sc.y1 + 30, sc.ry + (e.dy || 0) + (e.oy || 0)));
      e.d.style.transform = `translate(${e.sx | 0}px,${e.sy | 0}px) translate(-50%,-50%)`;
      e.d.style.opacity = String(Math.min(1, e.life * 3) * Math.max(0, Math.min(1, (e.sy - (sc.y0 - 36)) / 20)));   // fades out rising past the top of the safe area
    }
  }

  // ---------------------------------------------------------------- batching (runs right before the scene renders)
  render() {
    const now = performance.now(), rdt = Math.min(0.05, (now - this.lastR) / 1000); this.lastR = now;
    const cut = this.cut, add = this.add;
    cut.begin(); add.begin(); this.lines.begin();
    const G = this.G;
    G.balls?.draw?.(this, rdt, now / 1000);
    G.drops?.draw?.(this); G.juice?.draw?.(this);
    for (const e of this.parts) {
      if (e.delay > 0) continue;
      const k = 1 - e.life / e.max;
      let f = e.f1;
      if (e.f) { const n = e.f.length; f = e.f[Math.min(n - 1, (k * n) | 0)]; }
      let s = 1 + (e.grow - 1) * (e.sqrtGrow ? Math.sqrt(k) : k);
      if (e.twinkle) s *= k < 0.2 ? k * 5 : 1 - (k - 0.2) * 0.9;
      if (e.add) {
        const a = e.a * (k > 0.6 ? (1 - k) / 0.4 : 1);
        add.push(e.x, e.y, e.z, e.sx * s, e.sy * s, e.rot, e.r, e.g, e.b, a, f, e.mode);
      } else {
        const a = e.a * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
        cut.push(e.x, e.y, e.z, e.sx * s, e.sy * s, e.rot, e.r, e.g, e.b, a, f, e.mode);
      }
    }
    for (const e of this.booms) {
      if (e.life <= 0) continue;
      const k = Math.min(1, 1 - e.life / BOOM_LIFE);
      // early frames go by fast (the flash), the smoke tail lingers
      const f = e.frames[Math.min(BOOM_FRAMES - 1, (Math.pow(k, 0.8) * BOOM_FRAMES) | 0)];
      const s = e.rad * (2.9 + 0.5 * k);
      cut.push(e.x, e.y, e.z, s, s, e.rot, 1, 1, 1, 1, f);
    }
    for (const e of this.stars) {
      if (e.life <= 0) continue;
      const k = 1 - e.life / STAR_LIFE, s = e.s * (k < 0.25 ? 0.4 + 3.2 * k : 1.2 - 0.5 * (k - 0.25));
      add.push(e.x, e.y, e.z, s, s, e.rot, 1, 1, 1, 1, this.F.star[k < 0.55 ? 0 : 1]);
    }
    const L = this.lines;
    for (const e of this.bolts) {
      if (e.life <= 0) continue;
      const a = e.pts, k = Math.min(1, e.life / 0.07), r = 0.75 * k, g = 0.94 * k, b = 1 * k;
      for (let i = 0; i < 10; i++) L.seg(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], a[i * 3 + 3], a[i * 3 + 4], a[i * 3 + 5], r, g, b, r, g, b);
    }
    this.chunks.sync();
    cut.end(); add.end(); L.end();
  }
}
