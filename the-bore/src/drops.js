// Resource drops: pop out of broken blocks in a little arc, bounce, then get vacuumed into the sack.
// Base pickup feels good on its own (anything lying around for a couple of seconds flies to you while
// the sack has room); the Magnet stat widens the instant-grab radius. A full sack visibly rejects loot.
import * as THREE from 'three';
import { TUN, ARENA } from './config.js';
import { basic } from './ps1.js';
import { DROP_COLOR } from './layers.js';
import { iconCanvas } from './art/icons.js';
import { flyIcon, bump, shake, popText } from './anim.js';

const GEO = new THREE.OctahedronGeometry(0.13, 0);
const MAX = 200;            // hard cap on loose drops; past it new ones merge into a resting pile of the same kind
const AUTO_T = 2.2;         // seconds on the floor before a drop drifts to you on its own (sack has room)
const AUTO_R = 32;          // ...from at most this far away (the whole wall face, not the far end of the tunnel)
const REJ = new THREE.Color(0xff4a3a);
const backOut = t => { const c = 2.2; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export class Drops {
  constructor(G) {
    this.G = G; this.list = []; this.mats = {}; this.red = {};
    // drops are billboard sprites of their pixel-art icons (the PS1 way), with the old gem as fallback
    for (const k in DROP_COLOR) {
      const c = iconCanvas(k);
      if (c) {
        const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
        this.mats[k] = new THREE.SpriteMaterial({ map: t, alphaTest: 0.5, fog: true });
        this.red[k] = new THREE.SpriteMaterial({ map: t, alphaTest: 0.5, fog: false, color: REJ });   // "no room" flash
      } else this.mats[k] = this.red[k] = basic({ color: DROP_COLOR[k] });
    }
    this.tmp = new THREE.Vector3(); this.scr = new THREE.Vector3(); this.fullWarn = 0; this.pickT = 0; this.streak = 0; this.streakT = 0; this.flyT = 0; this.fullT = 0;
  }
  spawn(res, count, amt, p) {
    for (let i = 0; i < count; i++) {
      if (this.list.length >= MAX) {
        const same = this.list.find(d => d.res === res && !d.claimed && !d.magnet) || this.list.find(d => d.res === res && !d.claimed);
        if (same) { same.amt += amt; same.n = (same.n || 1) + 1; same.pop = Math.min(same.pop, 0.55); continue; }
      }
      const mat = this.mats[res], m = mat.isSpriteMaterial ? new THREE.Sprite(mat) : new THREE.Mesh(GEO, mat);
      const s0 = res === 'relic' ? 0.42 : 0.3; if (m.isSprite) m.scale.setScalar(0.01);
      m.position.copy(p).add(this.tmp.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.6));
      this.G.scene.add(m);
      // pop out toward the shooter in a fountain arc
      const ang = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 2.2;
      this.list.push({ res, amt, m, s0, v: new THREE.Vector3(Math.cos(ang) * sp, 3.2 + Math.random() * 2.6, 2 + Math.random() * 2.4), claimed: null, magnet: false, age: 0, pop: 0, sq: 0, mt: 0, rej: 0, ph: Math.random() * 6.28, rest: false, n: 1, base: s0 });
    }
  }
  remove(d) { this.G.scene.remove(d.m); const i = this.list.indexOf(d); if (i >= 0) this.list.splice(i, 1); }
  carryFull() { return this.G.S.carryN >= this.G.m.carry; }
  pullAll(t) { this.pullT = Math.max(this.pullT || 0, t); }
  collect(d) {
    const S = this.G.S;
    if (d.res === 'relic') {
      this.remove(d); this.G.findRelic(d.amt > 1 ? 'epic' : null);
      return;
    }
    if (this.carryFull()) { this.reject(d); return; }
    const room = this.G.m.carry - S.carryN;
    if (d.n > room) {   // a clumped pile only partly fits: take what fits, the rest bounces off
      const amt = d.amt * room / d.n; S.carry[d.res] += amt; S.carryN += room; S.carryC[d.res] = (S.carryC[d.res] || 0) + room;
      d.amt -= amt; d.n -= room; this.juice(d); this.reject(d); return;
    }
    S.carry[d.res] += d.amt; S.carryN += d.n; S.carryC[d.res] = (S.carryC[d.res] || 0) + d.n;
    this.juice(d);
    this.remove(d);
  }
  // pickup feedback: a rising streak note and a pixel icon that zips into the SACK counter
  juice(d) {
    const G = this.G; if (G.noRender) return;
    const now = performance.now();
    this.streak = now - this.streakT < 650 ? this.streak + 1 : 0; this.streakT = now;
    if (now - this.pickT > 45) { G.sfx.pick(this.streak); this.pickT = now; }
    if (now - this.flyT < 40) return;   // 50 pickups in a frame still spawn only a few fliers
    const sack = document.getElementById('sack'); if (!sack) return;
    const p = this.scr.copy(d.m.position).project(G.camera);
    const W = innerWidth, H = innerHeight;
    let x = (p.x * 0.5 + 0.5) * W, y = (-p.y * 0.5 + 0.5) * H;
    if (p.z > 1 || x < 0 || x > W || y < 0 || y > H) { x = W * (0.45 + Math.random() * 0.1); y = H * 0.78; }   // grabbed off-screen: start under the crosshair
    if (flyIcon(d.res, { x, y }, sack, { size: G.touch ? 22 : 26, dur: 0.38 + Math.random() * 0.1 })) this.flyT = now;
  }
  // sack full: the drop hops back off you, flashes red, and the SACK counter shakes
  reject(d) {
    d.magnet = false; d.mt = 0;
    if (d.rej > 0) return;
    const pp = this.G.player.chest();
    this.tmp.copy(d.m.position).sub(pp).setY(0); if (this.tmp.lengthSq() < 1e-4) this.tmp.set(0, 0, -1);
    this.tmp.normalize().multiplyScalar(2.6);
    d.v.set(this.tmp.x, 4.2, this.tmp.z); d.rej = 1.4; d.rest = false;
    if (d.m.isSprite) d.m.material = this.red[d.res];
    this.fullPing();
  }
  fullPing() {
    const G = this.G; if (G.noRender) return;
    const now = performance.now(); if (now - this.fullT < 900) return; this.fullT = now;
    G.sfx.full?.();
    const sack = document.getElementById('sack'); if (!sack) return;
    const row = sack.parentElement || sack; shake(row, 7); bump(sack, 1.25);
    const r = row.getBoundingClientRect(); if (r.width) popText('SACK FULL', { x: r.left - 64, y: r.top + r.height / 2 + 18 }, 'bad', 1100);
  }

  merge() {
    const L = this.list;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!a.rest || a.claimed || a.age < 5 || a.res === 'relic') continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (b.res !== a.res || !b.rest || b.claimed || b.age < 5) continue;
        if (Math.abs(a.m.position.x - b.m.position.x) > 1.1 || Math.abs(a.m.position.z - b.m.position.z) > 1.1) continue;
        a.amt += b.amt; a.n += b.n; a.pop = 0.55; a.s0 = a.base * Math.min(1.7, 1 + 0.2 * Math.log2(a.n));
        this.G.scene.remove(b.m); L.splice(j, 1); j--;
      }
    }
  }

  update(dt) {
    const G = this.G; const pp = G.player.chest();
    const magR = G.m.magnet; this.pullT = Math.max(0, (this.pullT || 0) - dt); const vac = G.power.vacuum > 0 || this.pullT > 0;
    const full = this.carryFull();
    let nearFull = false;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]; const p = d.m.position; d.age += dt;
      // spawn pop (overshoot), landing squash, and a soft idle hover once it rests
      if (d.m.isSprite) {
        if (d.pop < 1) d.pop = Math.min(1, d.pop + dt / 0.22);
        d.sq = Math.max(0, d.sq - dt * 6);
        const s = d.s0 * (d.pop < 1 ? Math.max(0.05, backOut(d.pop)) : 1) * Math.max(0.2, Math.min(1, d.m.position.distanceTo(G.camera.position) / (d.magnet ? 2.2 : 1.6)));   // shrink as it nears the lens
        d.m.scale.set(s * (1 + 0.3 * d.sq), s * (1 - 0.35 * d.sq), 1);
        if (d.rej > 0) { d.rej -= dt; if (d.rej <= 0.9 && d.m.material !== this.mats[d.res]) d.m.material = this.mats[d.res]; }
      } else d.m.rotation.y += dt * 3;
      if (d.claimed) continue; // a drone is moving it
      const relic = d.res === 'relic';
      const dist = p.distanceTo(pp);
      if (!d.magnet && d.age > 0.35 && (!full || relic) && d.rej <= 0 && (dist < magR || vac || (d.age > AUTO_T && dist < AUTO_R && (p.z < 0.5) === (pp.z < 0.5) && (d.rest || d.age > AUTO_T + 1.5)))) { d.magnet = true; d.mt = 0; d.rest = false; }
      if (full && !relic && d.magnet) this.reject(d);
      if (full && !relic && d.age > 0.35 && dist < magR) { nearFull = true; if (dist < 1.3 && d.rej <= 0) this.reject(d); }
      if (d.magnet) {
        // accelerate into you on a slight swirl; far ones (auto pickup) ramp up gently
        d.mt += dt;
        const top = vac ? 24 : 16, sp = Math.min(top, 3 + d.mt * 34);
        this.tmp.copy(pp).sub(p).normalize().multiplyScalar(sp);
        d.v.lerp(this.tmp, Math.min(1, dt * (6 + d.mt * 10)));
        p.addScaledVector(d.v, dt);
        if (p.distanceTo(pp) < 0.8 || d.mt > 4) this.collect(d);
        continue;
      }
      if (d.rest) { p.y = d.s0 * 0.55 + 0.05 + 0.04 * Math.sin(d.age * 3 + d.ph); continue; }
      d.v.y -= 16 * dt; p.addScaledVector(d.v, dt);
      const floor = d.s0 * 0.55;
      if (p.y < floor) {
        p.y = floor; if (d.v.y < -1.2) d.sq = Math.min(1, -d.v.y / 6);
        d.v.y *= -0.42; d.v.x *= 0.6; d.v.z *= 0.6;
        if (Math.abs(d.v.y) < 0.6 && d.v.x * d.v.x + d.v.z * d.v.z < 0.2) d.rest = true;
      }
      const lim = p.z < 0 ? TUN.halfW - 0.15 : ARENA.maxX - 0.2; if (Math.abs(p.x) > lim) { p.x = Math.sign(p.x) * lim; d.v.x *= -0.5; }
      if (p.z > ARENA.maxZ - 0.2) { p.z = ARENA.maxZ - 0.2; d.v.z = 0; }
      if (p.y > TUN.h - 0.2 && p.z < 0) { p.y = TUN.h - 0.2; d.v.y = 0; }
    }
    // clutter control: piles that sit around (sack full, or nobody near) clump into fewer, bigger sprites
    this.mergeT = (this.mergeT || 0) - dt;
    if (this.mergeT <= 0) { this.mergeT = 0.5; if (this.list.length > 24) this.merge(); }
    if (nearFull) {
      this.fullWarn -= dt; if (this.fullWarn <= 0 && !(G.layers.boss && G.layers.boss())) { G.ui.toast('ORE SACK FULL - ride the cart back to camp'); this.fullWarn = 6; }
    }
  }
}
