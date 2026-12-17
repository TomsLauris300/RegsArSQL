// Visual effects: pixel-art debris chunks, dust puffs, sparks, sprite-sheet explosions with a shock
// ring, crit starbursts, lightning arcs, floating damage numbers. Everything is pooled sprites whose
// frame textures (src/art/fx-art.js) are swapped on the material, so nothing allocates per frame.
import * as THREE from 'three';
import { TUN, fmtBig } from './config.js';
import { canvasTex } from './ps1.js';
import { glowCanvas } from './art/props.js';
import { boomFrames, BOOM_FRAMES, dustFrames, DUST_FRAMES, chunkCanvases, CHUNK_VARIANTS, sparkFrames, starFrames, ringFrames, RING_FRAMES } from './art/fx-art.js';

function fmtDmg(n) { return n < 100 ? n.toFixed(n < 10 ? 1 : 0) : fmtBig(n); }
const texCache = new Map();
const texs = (key, canvases) => { if (!texCache.has(key)) texCache.set(key, canvases.map(c => canvasTex(c, false))); return texCache.get(key); };
const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
const DUST_GREY = new THREE.Color(0x9a9088), SMOKE = new THREE.Color(0x2a2828);
const BOOM_LIFE = 0.5, DUST_LIFE = 0.55, STAR_LIFE = 0.3;
function sprite(scene, opts) { const m = new THREE.Sprite(new THREE.SpriteMaterial(opts)); m.visible = false; scene.add(m); return m; }

export class FX {
  constructor(G) {
    this.G = G; const scene = G.scene;
    this.T = {
      chunk: texs('chunk', chunkCanvases()), dust: texs('dust', dustFrames()), spark: texs('spark', sparkFrames()),
      star: texs('star', starFrames()), ring: texs('ring', ringFrames()), glow: texs('glow', [glowCanvas()])[0],
    };
    // chunky rock debris: tinted pixel chunks spun in screen space
    this.debrisPool = [];
    for (let i = 0; i < 160; i++) this.debrisPool.push({ m: sprite(scene, { map: this.T.chunk[i % CHUNK_VARIANTS], alphaTest: 0.5 }), v: new THREE.Vector3(), life: 0, spin: 0, s: 1 });
    // dust / smoke billows
    this.dustPool = [];
    for (let i = 0; i < 48; i++) this.dustPool.push({ m: sprite(scene, { map: this.T.dust[0], alphaTest: 0.5 }), v: new THREE.Vector3(), life: 0, max: 1, s: 1 });
    // additive glints
    this.sparkPool = [];
    for (let i = 0; i < 140; i++) this.sparkPool.push({ m: sprite(scene, { map: this.T.spark[0], color: 0xffffff, ...ADD }), v: new THREE.Vector3(), life: 0, max: 1, s: 1 });
    // explosions: sprite-sheet fireball + additive flash + shock ring
    this.booms = [];
    for (let i = 0; i < 12; i++) this.booms.push({
      m: sprite(scene, { map: texs('boom' + 0xff9a2e, boomFrames(0xff9a2e))[0], alphaTest: 0.5 }),
      flash: sprite(scene, { map: this.T.glow, color: 0xffffff, ...ADD }),
      ring: sprite(scene, { map: this.T.ring[0], color: 0xffffff, ...ADD }),
      life: 0, rad: 1, frames: null, f: -1,
    });
    this.stars = [];
    for (let i = 0; i < 6; i++) this.stars.push({ m: sprite(scene, { map: this.T.star[0], color: 0xffffff, ...ADD }), life: 0, s: 1, spin: 1 });
    this.flashLight = new THREE.PointLight(0xff9a2e, 0, 14, 1.5); scene.add(this.flashLight);
    this.bolts = [];
    for (let i = 0; i < 16; i++) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
      const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xbfefff })); l.visible = false; l.frustumCulled = false; scene.add(l); this.bolts.push({ l, life: 0 });
    }
    this.nums = []; this.numLayer = document.getElementById('nums');
    for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.className = 'num'; this.numLayer.appendChild(d); this.nums.push({ d, p: new THREE.Vector3(), life: 0 }); }
    this.ni = 0; this.di = 0; this.si = 0; this.ui = 0; this.v = new THREE.Vector3(); this.c = new THREE.Color();
    this.screenFlash = 0; this.starCd = 0; this.puffBudget = 12;
  }
  get lite() { return !!this.G.touch; }

  debris(p, color, n, sz = 1) {
    if (this.lite) n = Math.ceil(n * 0.6);
    for (let i = 0; i < n; i++) {
      const e = this.debrisPool[this.di++ % this.debrisPool.length];
      e.s = (0.1 + Math.random() * 0.2) * sz * 1.2; e.m.scale.setScalar(e.s);
      e.m.position.copy(p).add(this.v.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, Math.random() * 0.4 + 0.3));
      e.m.material.map = this.T.chunk[(Math.random() * CHUNK_VARIANTS) | 0];
      e.m.material.color.setHex(color).multiplyScalar(1.15 + Math.random() * 0.45);   // unlit sprite: push it so the bevel reads on dark stone
      e.m.material.rotation = Math.random() * 6.28;
      e.v.set((Math.random() - 0.5) * 6, Math.random() * 5 + 1, Math.random() * 6 + 1);
      e.spin = (Math.random() - 0.5) * 14; e.life = 1.1 + Math.random() * 0.9; e.m.visible = true;
    }
    // a few billows of dust in the block's colour
    const puffs = Math.min(this.lite ? 1 : 3, Math.ceil(n / 5) + (sz > 1 ? 2 : 0), this.puffBudget); this.puffBudget -= puffs;   // a whole wall collapsing shouldn't fog the screen
    this.c.setHex(color).lerp(DUST_GREY, 0.45);
    for (let i = 0; i < puffs; i++) this.dust(this.v.set(p.x + (Math.random() - 0.5) * 0.7 * sz, p.y + (Math.random() - 0.5) * 0.6 * sz, p.z + 0.45), this.c, (0.6 + Math.random() * 0.4) * sz, DUST_LIFE * (0.8 + Math.random() * 0.5));
  }
  dust(p, col, size, life, delay = 0) {
    const e = this.dustPool[this.ui++ % this.dustPool.length];
    e.delay = delay;
    e.m.position.copy(p); e.m.material.color.copy(col); e.m.material.map = this.T.dust[0]; e.f = 0;
    e.m.material.rotation = ((Math.random() * 4) | 0) * Math.PI / 2;   // quarter turns keep the pixels square
    e.v.set((Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.8, 0.4 + Math.random() * 0.6);
    e.s = size; e.m.scale.setScalar(size * 0.7); e.max = e.life = life; e.m.visible = !delay;
  }
  sparks(p, color, n, speed = 5) {
    if (this.lite) n = Math.ceil(n * 0.6);
    for (let i = 0; i < n; i++) {
      const e = this.sparkPool[this.si++ % this.sparkPool.length];
      e.s = 0.13 + Math.random() * 0.12; e.m.scale.setScalar(e.s); e.m.position.copy(p);
      e.m.material.color.setHex(color); e.m.material.map = this.T.spark[0]; e.f = 0;
      e.v.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).normalize().multiplyScalar(speed * (0.5 + Math.random()));
      e.max = e.life = 0.25 + Math.random() * 0.3; e.m.visible = true;
    }
  }
  explosion(p, rad, color = 0xff9a2e) {
    let e = this.booms[0]; for (const b of this.booms) if (b.life < e.life) e = b;   // free or oldest
    e.frames = texs('boom' + color, boomFrames(color)); e.f = 0; e.m.material.map = e.frames[0];
    e.m.material.rotation = ((Math.random() * 4) | 0) * Math.PI / 2;
    e.m.position.copy(p); e.m.position.z += 0.5; e.rad = rad; e.life = BOOM_LIFE; e.m.visible = true;
    e.m.scale.setScalar(rad * 2.2);
    e.flash.position.copy(e.m.position); e.flash.position.z += 0.05; e.flash.material.color.setHex(color).lerp(this.c.setHex(0xffffff), 0.5); e.flash.visible = true;
    e.ring.position.copy(e.m.position); e.ring.position.z += 0.1; e.ring.material.color.setHex(color).lerp(this.c.setHex(0xffffff), 0.35); e.ring.material.map = this.T.ring[0]; e.ring.visible = true;
    this.flashLight.position.copy(p); this.flashLight.intensity = 40; this.flashLight.color.setHex(color);
    this.sparks(p, 0xffd27a, 14, 9);
    // lingering smoke rolls in as the fireball breaks up, plus a few slow embers
    this.c.setHex(color).lerp(SMOKE, 0.85);
    for (let i = 0, n = this.lite ? 1 : 3; i < n; i++) this.dust(this.v.set(p.x + (Math.random() - 0.5) * rad * 0.9, p.y + (Math.random() - 0.2) * rad * 0.6, p.z + 0.35), this.c, rad * (0.6 + Math.random() * 0.35), 0.8 + Math.random() * 0.4, 0.18 + i * 0.06);
    this.sparks(p, color === 0xff9a2e ? 0xff6a1a : color, this.lite ? 3 : 6, 3);
    this.screenFlash = Math.min(0.35, this.screenFlash + 0.12);
  }
  starburst(p, size = 1) {
    let e = this.stars[0]; for (const s of this.stars) if (s.life < e.life) e = s;
    e.m.position.copy(p); e.m.position.z += 0.6; e.s = size; e.life = STAR_LIFE; e.spin = Math.random() < 0.5 ? -2 : 2;
    e.m.material.map = this.T.star[0]; e.m.material.rotation = Math.random() * 0.8; e.m.scale.setScalar(0.01); e.m.visible = true;
  }
  bolt(a, b) {
    const e = this.bolts.find(x => x.life <= 0) || this.bolts[0];
    const arr = e.l.geometry.attributes.position.array; const n = 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n; const j = (i === 0 || i === n) ? 0 : 0.25;
      arr[i * 3] = a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j;
      arr[i * 3 + 1] = a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j;
      arr[i * 3 + 2] = a.z + (b.z - a.z) * t + (Math.random() - 0.5) * j;
    }
    e.l.geometry.setDrawRange(0, n + 1); e.l.geometry.attributes.position.needsUpdate = true; e.life = 0.14; e.l.visible = true;
  }
  number(p, amount, crit, bank, key, label) {
    if (crit && !label && this.starCd <= 0) { this.starburst(p, 1.1); this.starCd = this.lite ? 0.12 : 0.06; }
    // rapid hits on the same block add up into one number instead of stacking
    // (crits merge with crits the same way); and past a cap only labels and new crits get a fresh number
    if (key && !label) for (const n of this.nums) if (n.key === key && n.life > 0.45 && n.crit === crit) { n.sum += amount; n.life = 0.7; n.d.textContent = (crit ? 'CRIT ' : '') + fmtDmg(n.sum); return; }
    if (!label) { let live = 0; for (const n of this.nums) if (n.life > 0) live++; if (live >= (this.G?.touch ? 12 : 22) && !(crit && live < 30)) return; }
    const e = this.nums[this.ni++ % this.nums.length];
    e.key = key; e.sum = amount; e.crit = crit;
    e.p.copy(p).add(this.v.set((Math.random() - 0.5) * 0.4, 0.3, 0.6)); e.life = 0.7;
    e.d.textContent = label || (crit ? 'CRIT ' : '') + fmtDmg(amount);
    e.d.className = crit ? 'num crit' : bank ? 'num bank' : 'num';
  }
  toast(t) { this.G.ui.toast(t); }

  update(dt, camera, w, h) {
    for (const e of this.debrisPool) {
      if (e.life <= 0) continue; e.life -= dt; const m = e.m;
      e.v.y -= 18 * dt; m.position.addScaledVector(e.v, dt);
      const floor = e.s * 0.35;
      if (m.position.y < floor) { m.position.y = floor; e.v.y *= -0.35; e.v.x *= 0.7; e.v.z *= 0.7; e.spin *= 0.6; }
      const lim = m.position.z < 0 ? TUN.halfW - 0.1 : 13.8; if (Math.abs(m.position.x) > lim) { m.position.x = Math.sign(m.position.x) * lim; e.v.x *= -0.5; }
      m.material.rotation += e.spin * dt;
      if (e.life < 0.3) m.scale.setScalar(e.s * Math.max(0.2, e.life / 0.3));
      if (e.life <= 0) m.visible = false;
    }
    for (const e of this.dustPool) {
      if (e.life <= 0) continue;
      if (e.delay > 0) { e.delay -= dt; if (e.delay > 0) continue; e.m.visible = true; }
      e.life -= dt; const k = 1 - e.life / e.max;
      e.m.position.addScaledVector(e.v, dt); e.v.multiplyScalar(1 - 2.5 * dt);
      e.m.scale.setScalar(e.s * (0.7 + 0.6 * Math.sqrt(k)));
      const f = Math.min(DUST_FRAMES - 1, (k * DUST_FRAMES) | 0); if (f !== e.f) { e.f = f; e.m.material.map = this.T.dust[f]; }
      if (e.life <= 0) e.m.visible = false;
    }
    for (const e of this.sparkPool) {
      if (e.life <= 0) continue; e.life -= dt; e.v.y -= 6 * dt; e.m.position.addScaledVector(e.v, dt);
      const k = 1 - e.life / e.max, f = k < 0.4 ? 0 : k < 0.75 ? 1 : 2;
      if (f !== e.f) { e.f = f; e.m.material.map = this.T.spark[f]; }
      if (e.life <= 0) e.m.visible = false;
    }
    for (const e of this.booms) {
      if (e.life <= 0) continue; e.life -= dt; const k = Math.min(1, 1 - e.life / BOOM_LIFE);
      // early frames go by fast (the flash), the smoke tail lingers
      const f = Math.min(BOOM_FRAMES - 1, (Math.pow(k, 0.8) * BOOM_FRAMES) | 0);
      if (f !== e.f) { e.f = f; e.m.material.map = e.frames[f]; }
      e.m.scale.setScalar(e.rad * (2.9 + 0.5 * k));
      e.flash.scale.setScalar(e.rad * (2.4 - 1.2 * k)); e.flash.material.opacity = Math.max(0, 0.8 - k * 4); e.flash.visible = k < 0.2;
      const rk = Math.min(1, k * 2.6); e.ring.scale.setScalar(e.rad * (0.8 + 2.6 * Math.sqrt(rk)));
      const rf = Math.min(RING_FRAMES - 1, (rk * RING_FRAMES) | 0); e.ring.material.map = this.T.ring[rf]; e.ring.visible = rk < 1;
      if (e.life <= 0) { e.m.visible = false; e.flash.visible = false; e.ring.visible = false; }
    }
    this.starCd -= dt; this.puffBudget = Math.min(12, this.puffBudget + dt * 40);
    for (const e of this.stars) {
      if (e.life <= 0) continue; e.life -= dt; const k = 1 - e.life / STAR_LIFE;
      e.m.scale.setScalar(e.s * (k < 0.25 ? 0.4 + 3.2 * k : 1.2 - 0.5 * (k - 0.25)));
      e.m.material.rotation += e.spin * dt; e.m.material.map = this.T.star[k < 0.55 ? 0 : 1];
      if (e.life <= 0) e.m.visible = false;
    }
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 160);
    for (const e of this.bolts) { if (e.life <= 0) continue; e.life -= dt; if (e.life <= 0) e.l.visible = false; }
    this.screenFlash = Math.max(0, this.screenFlash - dt * 1.5);
    for (const e of this.nums) {
      if (e.life <= 0) { if (e.d.style.opacity !== '0') e.d.style.opacity = '0'; continue; }
      e.life -= dt; e.p.y += dt * 1.2;
      this.v.copy(e.p).project(camera);
      if (this.v.z > 1) { e.d.style.opacity = '0'; continue; }
      e.d.style.transform = `translate(${((this.v.x + 1) / 2 * w) | 0}px,${((1 - this.v.y) / 2 * h) | 0}px)`;
      e.d.style.opacity = String(Math.min(1, e.life * 3));
    }
  }
}
