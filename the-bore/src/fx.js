// Visual effects: debris chunks, sparks, explosions, lightning arcs, floating damage numbers.
import * as THREE from 'three';
import { TUN, fmtBig } from './config.js';
import { lambert, basic } from './ps1.js';

const CUBE = new THREE.BoxGeometry(1, 1, 1);
function fmtDmg(n) { return n < 100 ? n.toFixed(n < 10 ? 1 : 0) : fmtBig(n); }

export class FX {
  constructor(G) {
    this.G = G; const scene = G.scene;
    this.debrisPool = [];
    for (let i = 0; i < 180; i++) { const m = new THREE.Mesh(CUBE, lambert({ color: 0xffffff })); m.visible = false; scene.add(m); this.debrisPool.push({ m, v: new THREE.Vector3(), life: 0, spin: new THREE.Vector3() }); }
    this.sparkPool = [];
    for (let i = 0; i < 120; i++) { const m = new THREE.Mesh(CUBE, basic({ color: 0xffffff })); m.visible = false; scene.add(m); this.sparkPool.push({ m, v: new THREE.Vector3(), life: 0 }); }
    this.booms = [];
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), basic({ color: 0xff9a2e, transparent: true, opacity: 0.9, depthWrite: false })); m.visible = false; scene.add(m); this.booms.push({ m, life: 0, rad: 1 }); }
    this.flashLight = new THREE.PointLight(0xff9a2e, 0, 14, 1.5); scene.add(this.flashLight);
    this.bolts = [];
    for (let i = 0; i < 16; i++) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
      const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xbfefff })); l.visible = false; l.frustumCulled = false; scene.add(l); this.bolts.push({ l, life: 0 });
    }
    this.nums = []; this.numLayer = document.getElementById('nums');
    for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.className = 'num'; this.numLayer.appendChild(d); this.nums.push({ d, p: new THREE.Vector3(), life: 0 }); }
    this.ni = 0; this.di = 0; this.si = 0; this.v = new THREE.Vector3();
    this.screenFlash = 0;
  }

  debris(p, color, n, sz = 1) {
    for (let i = 0; i < n; i++) {
      const e = this.debrisPool[this.di++ % this.debrisPool.length];
      const s = (0.08 + Math.random() * 0.2) * sz;
      e.m.scale.setScalar(s); e.m.position.copy(p).add(this.v.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, Math.random() * 0.4));
      e.m.material.color.setHex(color).multiplyScalar(0.8 + Math.random() * 0.4);
      e.v.set((Math.random() - 0.5) * 6, Math.random() * 5 + 1, Math.random() * 6 + 1);
      e.spin.set(Math.random() * 10, Math.random() * 10, 0); e.life = 1.2 + Math.random(); e.m.visible = true;
    }
  }
  sparks(p, color, n, speed = 5) {
    for (let i = 0; i < n; i++) {
      const e = this.sparkPool[this.si++ % this.sparkPool.length];
      e.m.scale.setScalar(0.06); e.m.position.copy(p); e.m.material.color.setHex(color);
      e.v.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).normalize().multiplyScalar(speed * (0.5 + Math.random()));
      e.life = 0.25 + Math.random() * 0.3; e.m.visible = true;
    }
  }
  explosion(p, rad, color = 0xff9a2e) {
    const e = this.booms.find(b => b.life <= 0) || this.booms[0];
    e.m.position.copy(p); e.rad = rad; e.life = 0.35; e.m.visible = true; e.tint = color;
    this.flashLight.position.copy(p); this.flashLight.intensity = 40; this.flashLight.color.setHex(color);
    this.sparks(p, 0xffd27a, 14, 9);
    this.screenFlash = Math.min(0.35, this.screenFlash + 0.12);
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
      if (e.life <= 0) continue; e.life -= dt;
      e.v.y -= 18 * dt; e.m.position.addScaledVector(e.v, dt);
      if (e.m.position.y < e.m.scale.y / 2) { e.m.position.y = e.m.scale.y / 2; e.v.y *= -0.35; e.v.x *= 0.7; e.v.z *= 0.7; }
      const lim = e.m.position.z < 0 ? TUN.halfW - 0.1 : 13.8; if (Math.abs(e.m.position.x) > lim) { e.m.position.x = Math.sign(e.m.position.x) * lim; e.v.x *= -0.5; }
      e.m.rotation.x += e.spin.x * dt; e.m.rotation.y += e.spin.y * dt;
      if (e.life < 0.3) e.m.scale.multiplyScalar(0.9);
      if (e.life <= 0) e.m.visible = false;
    }
    for (const e of this.sparkPool) { if (e.life <= 0) continue; e.life -= dt; e.v.y -= 6 * dt; e.m.position.addScaledVector(e.v, dt); if (e.life <= 0) e.m.visible = false; }
    for (const e of this.booms) {
      if (e.life <= 0) continue; e.life -= dt; const k = 1 - e.life / 0.35;
      e.m.scale.setScalar(e.rad * (0.3 + k * 0.9)); e.m.material.opacity = 0.9 * (1 - k);
      if (k < 0.3) e.m.material.color.setHex(0xffffff); else e.m.material.color.setHex(e.tint).multiplyScalar(k < 0.6 ? 1.2 : 0.8);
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
