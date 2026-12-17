// Refinery processing, auto-selling, collector drones and Bore turrets.
import * as THREE from 'three';
import { TUN, PRICES, GOODS, REFINE, layerZ, valueScale } from './config.js';
import { lambert, basic } from './ps1.js';

// Current sale price of one unit of a good (market swing x prestige greed).
export function priceOf(G, k) { return PRICES[k] * G.S.market[k] * G.m.valueMul; }

// Sell one good (or all goods when k is null). Selling a lot at once dents the market price.
export function sell(G, k, minMul = 0, auto = false) {
  const S = G.S; let total = 0;
  for (const g of k ? [k] : GOODS) {
    const n = Math.floor(S.ware[g]); if (n <= 0 || S.market[g] < minMul) continue;
    total += n * priceOf(G, g); S.ware[g] -= n;
    const value = n * PRICES[g];
    S.market[g] = Math.max(0.5, S.market[g] - Math.min(0.25, value / (2000 * Math.pow(1.1, S.maxLayer))));
  }
  total = Math.floor(total);
  if (total > 0) { S.credits += total; S.stats.earned += total; S.stats.sold = (S.stats.sold || 0) + 1; G.earned(total, auto); }
  return total;
}
export function sellAll(G) { return sell(G, null); }

// Prices drift on a random walk with momentum and recover toward 1.0 after being dumped.
export function tickMarket(S, dt) {
  for (const g of GOODS) {
    S.trend[g] = Math.max(-0.08, Math.min(0.08, S.trend[g] * 0.97 + (Math.random() - 0.5) * 0.02 * dt * 10));
    S.market[g] = Math.max(0.5, Math.min(1.8, S.market[g] + S.trend[g] * dt * 0.3 + (1 - S.market[g]) * 0.01 * dt));
  }
}

export class Automation {
  constructor(G) {
    this.G = G; this.drones = []; this.turrets = []; this.sellT = 0; this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3();
    this.home = new THREE.Vector3(6.0, 2.6, 7.6);
    this.mouth = new THREE.Vector3(0, 3.6, -0.5);
  }

  sync() {
    const G = this.G, S = G.S;
    while (this.drones.length < G.m.drones) this.drones.push(this.makeDrone());
    while (this.drones.length > G.m.drones) {
      const d = this.drones.pop(); G.scene.remove(d.g); if (d.target) d.target.claimed = null;
      S.queue.ore += d.cargo.ore; S.queue.crystal += d.cargo.crystal; S.queue.gold += d.cargo.gold; S.ware.scrap += d.cargo.scrap;
    }
    while (this.turrets.length < G.m.turrets) this.turrets.push(this.makeTurret(this.turrets.length));
    while (this.turrets.length > G.m.turrets) G.scene.remove(this.turrets.pop().g);
    this.placeTurrets(true);
  }

  makeDrone() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.7), lambert({ color: 0x55606a })); g.add(body);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), basic({ color: 0xffb347 })); eye.position.y = -0.14; g.add(eye);
    const rotors = [];
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.08), lambert({ color: 0x222222 })); r.position.set(x, 0.14, z); g.add(r); rotors.push(r); }
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), basic({ color: 0xff9a2e })); pod.position.y = -0.35; pod.visible = false; g.add(pod);
    g.position.copy(this.home).add(new THREE.Vector3(Math.random() * 2 - 1, Math.random(), Math.random() * 2 - 1));
    this.G.scene.add(g);
    return { g, rotors, pod, state: 'seek', target: null, cargo: { scrap: 0, ore: 0, crystal: 0, gold: 0 }, n: 0, path: [] };
  }

  makeTurret(i) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.8, 8), lambert({ color: 0x4a4a46 })); base.position.y = 0.4; g.add(base);
    const head = new THREE.Group(); head.position.y = 1.0; g.add(head);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.8), lambert({ color: 0x6a5a40 })));
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.8), lambert({ color: 0x3a3a36 })); barrel.position.z = -0.7; head.add(barrel);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.05), basic({ color: 0xff7a1a })); glow.position.set(0, 0.1, 0.42); head.add(glow);
    this.G.scene.add(g);
    return { g, head, i, cool: Math.random() };
  }

  placeTurrets(snap) {
    const z = layerZ(this.G.S.layer) + 6.5;
    const xs = [-3.0, 3.0, -1.9, 1.9, -3.0, 3.0, 0], zs = [0, 0, 1.6, 1.6, 3.2, 3.2, 3.6];
    for (const t of this.turrets) {
      const k = t.i % xs.length;
      const target = new THREE.Vector3(xs[k], 0, z + zs[k]);
      if (snap) t.g.position.copy(target); else t.g.position.lerp(target, 0.05);
      t.dest = target;
    }
  }

  update(dt) {
    const G = this.G, S = G.S;
    // refinery
    // queue amounts carry depth value, so the coils work in items of the current depth
    const rate = G.m.refine * valueScale(Math.max(1, S.maxLayer)) * dt;
    let work = rate; let busy = false;
    const yieldMul = G.m.yield;
    for (const k of ['ore', 'crystal', 'gold']) {
      const take = Math.min(S.queue[k], work); if (take > 0) { S.queue[k] -= take; S.ware[REFINE[k]] += take * yieldMul; work -= take; busy = true; }
      if (S.queue[k] < 1e-6) S.queue[k] = 0;
    }
    tickMarket(S, dt);
    const fl = G.world.furnace.material.color; const pulse = busy ? 0.7 + 0.3 * Math.sin(performance.now() / 120) : 0.25; fl.setRGB(1 * pulse, 0.48 * pulse, 0.1 * pulse);
    const q = Math.min(1, (S.queue.ore + S.queue.crystal + S.queue.gold) / 60); G.world.tankGauge.scale.y = Math.max(0.05, q); G.world.tankGauge.position.y = 0.7 + 0.8 * Math.max(0.05, q);
    // auto sell
    if (S.up.autosell) { this.sellT -= dt; if (this.sellT <= 0) { this.sellT = 4; const got = sell(G, null, [0, 0, 1.0, 1.2][S.up.autosell], true); if (got > 0 && S.tutorial === 3) S.tutorial = 4; } }
    // drones
    const dSpeed = G.m.droneSpeed, cap = G.m.droneCap;
    for (const d of this.drones) {
      for (const r of d.rotors) r.rotation.y += dt * 40;
      const p = d.g.position;
      if (d.state === 'seek') {
        let best = null, bd = 1e9;
        for (const it of G.drops.list) { if (it.claimed || it.magnet || it.age < 0.6) continue; const dd = it.m.position.distanceToSquared(p); if (dd < bd) { bd = dd; best = it; } }
        if (best) { best.claimed = d; d.target = best; d.state = 'fly'; d.flyT = 0; d.path = p.z > 0 && best.m.position.z < 0 ? [this.mouth.clone()] : []; }
        else if (d.n > 0) this.goHome(d);
        else { this.v.copy(this.home); this.v.y += Math.sin(performance.now() / 700 + d.g.id) * 0.3; this.moveTo(d, this.v, dSpeed * 0.4, dt); }
      } else if (d.state === 'fly') {
        const t = d.target; if (!t || !G.drops.list.includes(t)) { d.state = 'seek'; continue; }
        d.flyT = (d.flyT || 0) + dt; if (d.flyT > 8) { t.claimed = null; d.target = null; d.state = 'seek'; continue; }
        const goal = d.path[0] || this.v.copy(t.m.position).add({ x: 0, y: 0.45, z: 0 });
        if (this.moveTo(d, goal, dSpeed, dt)) {
          if (d.path.length) d.path.shift();
          else { if (t.res === 'relic') { G.drops.collect(t); } else { d.cargo[t.res] += t.amt; d.n++; } if (t.res !== 'relic') G.drops.remove(t); d.pod.visible = true; d.pod.material.color.copy(t.m.material.color); d.target = null; d.state = d.n >= cap ? 'home' : 'seek'; if (d.state === 'home') this.goHome(d); }
        }
      } else if (d.state === 'home') {
        const goal = d.path[0] || this.home;
        if (this.moveTo(d, goal, dSpeed, dt)) {
          if (d.path.length) d.path.shift();
          else { S.queue.ore += d.cargo.ore; S.queue.crystal += d.cargo.crystal; S.queue.gold += d.cargo.gold; S.ware.scrap += d.cargo.scrap; d.cargo = { scrap: 0, ore: 0, crystal: 0, gold: 0 }; d.n = 0; d.pod.visible = false; d.state = 'seek'; }
        }
      }
    }
    // turrets
    const F = G.layers.front(); const ti = G.m.turretInterval;
    for (const t of this.turrets) {
      if (t.dest) t.g.position.lerp(t.dest, Math.min(1, dt * 1.5));
      t.cool -= dt; if (!F) continue;
      const alive = F.blocks.filter(b => !b.dead);
      if (!alive.length) continue;
      if (!t.aim || t.aim.dead || t.aim.layer !== F) {
        // Turret AI picks the richest block; otherwise a random one
        if (G.m.turretAI) { const val = { gold: 5, relic: 6, crystal: 4, keystone: 4, ore: 3, warden: 7, capsule: 3, tnt: 2 }; t.aim = alive.reduce((a, b) => ((val[b.type] || 1) + Math.random() > (val[a.type] || 1) + Math.random() ? b : a)); }
        else t.aim = alive[Math.floor(Math.random() * alive.length)];
      }
      const tp = G.layers.blockPos(t.aim, new THREE.Vector3());
      t.head.lookAt(tp.x, tp.y, tp.z); t.head.rotateY(Math.PI);
      if (t.cool <= 0 && G.balls.ownerCount('turret') < (G.m.overseer ? 6 : 3) * this.turrets.length) {
        t.cool = ti;
        const from = new THREE.Vector3(0, 0, 1.1); t.head.localToWorld(from);
        const dir = tp.clone().sub(from).normalize();
        G.balls.spawn(from, dir, { owner: 'turret' });
        if (G.m.overseer) G.balls.spawn(from, dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.05), { owner: 'turret' });
        t.aim = null;
      }
    }
  }

  reset() {
    for (const d of this.drones) this.G.scene.remove(d.g);
    for (const t of this.turrets) this.G.scene.remove(t.g);
    this.drones.length = 0; this.turrets.length = 0;
  }

  goHome(d) { d.state = 'home'; d.path = d.g.position.z < 0 ? [this.mouth.clone()] : []; }
  moveTo(d, goal, speed, dt) {
    const p = d.g.position;
    if (goal.z < 0) { goal = this.v2.copy(goal); goal.x = Math.max(-TUN.halfW + 0.5, Math.min(TUN.halfW - 0.5, goal.x)); goal.y = Math.min(TUN.h - 0.4, goal.y); }
    this.v.copy(goal).sub(p); const dist = this.v.length();
    if (dist < 0.25) return true;
    p.addScaledVector(this.v.normalize(), Math.min(dist, speed * dt));
    if (p.z < 0) { p.x = Math.max(-TUN.halfW + 0.5, Math.min(TUN.halfW - 0.5, p.x)); p.y = Math.min(TUN.h - 0.4, p.y); }
    d.g.rotation.y = Math.atan2(this.v.x, this.v.z);
    return false;
  }
}
