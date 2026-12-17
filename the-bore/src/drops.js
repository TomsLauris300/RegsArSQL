// Resource drops: bounce out of broken blocks, get vacuumed up by the player's magnet or hauled by drones.
import * as THREE from 'three';
import { TUN, ARENA } from './config.js';
import { basic } from './ps1.js';
import { DROP_COLOR } from './layers.js';
import { iconCanvas } from './art/icons.js';

const GEO = new THREE.OctahedronGeometry(0.13, 0);
const MAX = 260;

export class Drops {
  constructor(G) {
    this.G = G; this.list = []; this.mats = {};
    // drops are billboard sprites of their pixel-art icons (the PS1 way), with the old gem as fallback
    for (const k in DROP_COLOR) {
      const c = iconCanvas(k);
      if (c) { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; this.mats[k] = new THREE.SpriteMaterial({ map: t, alphaTest: 0.5, fog: true }); }
      else this.mats[k] = basic({ color: DROP_COLOR[k] });
    }
    this.tmp = new THREE.Vector3(); this.fullWarn = 0; this.pickT = 0;
  }
  spawn(res, count, amt, p) {
    for (let i = 0; i < count; i++) {
      if (this.list.length >= MAX) { const same = this.list.find(d => d.res === res && !d.claimed); if (same) { same.amt += amt; continue; } }
      const mat = this.mats[res], m = mat.isSpriteMaterial ? new THREE.Sprite(mat) : new THREE.Mesh(GEO, mat); if (m.isSprite) m.scale.setScalar(res === 'relic' ? 0.42 : 0.3); m.position.copy(p).add(this.tmp.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.6));
      this.G.scene.add(m);
      this.list.push({ res, amt, m, v: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3 + 1, Math.random() * 3 + 1.5), claimed: null, magnet: false, age: 0 });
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
    if (this.carryFull()) { d.magnet = false; return; }
    S.carry[d.res] += d.amt; S.carryN++; S.carryC[d.res] = (S.carryC[d.res] || 0) + 1;
    this.remove(d);
    const now = performance.now(); if (now - this.pickT > 40) { this.G.sfx.pick(); this.pickT = now; }
  }

  update(dt) {
    const G = this.G, S = G.S; const pp = G.player.chest();
    const magR = G.m.magnet; this.pullT = Math.max(0, (this.pullT || 0) - dt); const vac = G.power.vacuum > 0 || this.pullT > 0;
    const full = this.carryFull();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]; const p = d.m.position; d.age += dt;
      if (!d.m.isSprite) d.m.rotation.y += dt * 3;
      if (d.claimed) continue; // a drone is moving it
      const dist = p.distanceTo(pp);
      const relic = d.res === 'relic';
      if ((!full || relic) && d.age > 0.35 && (dist < magR || vac)) d.magnet = true;
      if (full && !relic) d.magnet = false;
      if (d.magnet) {
        this.tmp.copy(pp).sub(p).normalize().multiplyScalar(vac ? 22 : 14);
        d.v.lerp(this.tmp, Math.min(1, dt * 8));
        p.addScaledVector(d.v, dt);
        if (p.distanceTo(pp) < 0.6) this.collect(d);
        continue;
      }
      d.v.y -= 16 * dt; p.addScaledVector(d.v, dt);
      if (p.y < 0.13) { p.y = 0.13; d.v.y *= -0.3; d.v.x *= 0.6; d.v.z *= 0.6; }
      const lim = p.z < 0 ? TUN.halfW - 0.15 : ARENA.maxX - 0.2; if (Math.abs(p.x) > lim) { p.x = Math.sign(p.x) * lim; d.v.x *= -0.5; }
      if (p.z > ARENA.maxZ - 0.2) { p.z = ARENA.maxZ - 0.2; d.v.z = 0; }
      if (p.y > TUN.h - 0.2 && p.z < 0) { p.y = TUN.h - 0.2; d.v.y = 0; }
    }
    if (full && this.list.some(d => d.res !== 'relic' && d.m.position.distanceTo(pp) < magR)) {
      this.fullWarn -= dt; if (this.fullWarn <= 0) { G.ui.toast('ORE SACK FULL - ride the cart back to camp'); this.fullWarn = 6; }
    }
  }
}
