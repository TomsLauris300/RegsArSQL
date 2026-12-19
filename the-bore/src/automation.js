// Refinery processing, auto-selling, collector drones and Crawler turrets (wheeled rail turrets).
import * as THREE from 'three';
import { TUN, PRICES, GOODS, REFINE, layerZ, valueScale } from './config.js';
import { makeDroneModel, makeCrawlerModel } from './art/entities.js';
import { lambert } from './ps1.js';

// Crawler turrets ride two narrow-gauge side lanes, alternating left/right, ranks queued back toward camp
const CR = { scale: 1.12, laneX: 2.9, gauge: 0.5, lead: 3.3, rank: 1.75, accel: 3.2 };
const AI_VAL = { gold: 5, relic: 6, crystal: 4, keystone: 4, ore: 3, warden: 7, capsule: 3, tnt: 2 };   // Turret AI target priority

// Current sale price of one unit of a good (market swing x prestige greed).
export function priceOf(G, k) { return PRICES[k] * G.S.market[k] * G.m.valueMul; }

// Sell one good (or all goods when k is null). Selling a lot at once dents the market price.
export function sell(G, k, minMul = 0, auto = false) {
  const S = G.S; let total = 0;
  // bulk and broker sales hold back what the Fabricator needs for its next few parts
  const hold = (!k || auto) && S.keepReserve !== false && G.works ? G.works.reserve() : null;
  for (const g of k ? [k] : GOODS) {
    const n = Math.floor(S.ware[g] - (hold ? hold[g] || 0 : 0)); if (n <= 0 || S.market[g] < minMul) continue;
    // the price slides while the batch sells: it pays the average of the slide, so dumping a hoard costs something
    const value = n * PRICES[g], m0 = S.market[g], m1 = Math.max(0.5, m0 - Math.min(0.25, value / (2000 * Math.pow(1.1, S.maxLayer))));
    total += n * priceOf(G, g) * ((m0 + m1) / 2) / m0; S.ware[g] -= n; S.market[g] = m1;
  }
  total = Math.floor(total);
  if (total > 0) { S.credits += total; S.stats.earned += total; S.stats.sold = (S.stats.sold || 0) + 1; G.earned(total, auto); }
  return total;
}
export function sellAll(G) { return sell(G, null); }

const DUST = new THREE.Color(0x8a7a66);
function mergeBoxes(geos) {
  // merge indexed BoxGeometries that carry position/normal/uv/color into one geometry
  const out = new THREE.BufferGeometry(), names = ['position', 'normal', 'uv', 'color'], idx = [];
  const arrs = names.map(() => []); let base = 0;
  for (const g of geos) {
    names.forEach((n, k) => arrs[k].push(...g.attributes[n].array));
    for (const i of g.index.array) idx.push(i + base); base += g.attributes.position.count; g.dispose();
  }
  names.forEach((n, k) => out.setAttribute(n, new THREE.BufferAttribute(new Float32Array(arrs[k]), [3, 3, 2, 3][k])));
  out.setIndex(idx); return out;
}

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
    this.home = new THREE.Vector3(6.0, 2.6, 7.6); this.q = new THREE.Quaternion(); this.q0 = new THREE.Quaternion(); this.lanes = null;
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
    // pixel-art model (src/art/entities.js): hull, dome, arms, rotor discs, lens, cargo pod
    const { g, rotors, pod } = makeDroneModel();
    g.position.copy(this.home).add(new THREE.Vector3(Math.random() * 2 - 1, Math.random(), Math.random() * 2 - 1));
    this.G.scene.add(g);
    return { g, rotors, pod, state: 'seek', target: null, cargo: { scrap: 0, ore: 0, crystal: 0, gold: 0 }, n: 0, path: [] };
  }

  makeTurret(i) {
    // wheeled rail cart + slewing turret head (src/art/entities.js): 4 draw calls per crawler
    const M = makeCrawlerModel(); M.g.scale.setScalar(CR.scale);
    this.G.scene.add(M.g);
    return { ...M, i, cool: 0.5 + Math.random() * 1.5, v: 0, delay: 0, post: null, driving: false, rush: 0, volley: 0, volleyT: 0, kick: 0, dustT: 0, roll: 0 };
  }

  // The two side lanes: rails + a dark ballast bed, one merged vertex-coloured mesh (1 draw call),
  // modelled 1 m long and stretched from the tunnel mouth to just short of the front wall.
  makeLanes() {
    const geos = [], add = (w, h, d, x, y, hex) => {
      const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, -0.5);
      const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { const sh = g.attributes.normal.getY(k) > 0.5 ? 1 : 0.6; col[k * 3] = c.r * sh; col[k * 3 + 1] = c.g * sh; col[k * 3 + 2] = c.b * sh; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); geos.push(g);
    };
    for (const sx of [-1, 1]) {
      const x = sx * CR.laneX;
      add(1.5, 0.03, 1, x, 0.015, 0x231c16);                                    // ballast bed
      for (const r of [-1, 1]) { add(0.07, 0.1, 1, x + r * CR.gauge, 0.07, 0x8a8478); add(0.12, 0.03, 1, x + r * CR.gauge, 0.035, 0x3a3630); }   // rail + foot
    }
    const geo = mergeBoxes(geos);
    const m = new THREE.Mesh(geo, lambert({ color: 0xffffff, vertexColors: true }));
    this.G.scene.add(m); return m;
  }

  // where crawler i parks for the current front: alternating lanes, ranks queued back toward camp
  postOf(t) {
    const side = t.i % 2 ? 1 : -1, rank = Math.floor(t.i / 2);
    return { x: side * CR.laneX, z: layerZ(this.G.S.layer) + CR.lead + rank * CR.rank, rank, side };
  }

  // new crawlers appear parked at their post; ones already on the rails drive there in updateCrawlers
  // (sync() runs on every refresh, so this must never yank a crawler that is mid-drive)
  placeTurrets() {
    for (const t of this.turrets) if (!t.post) { const P = this.postOf(t); t.g.position.set(P.x, 0, P.z); t.v = 0; t.driving = false; t.post = P; }
  }

  update(dt) {
    const G = this.G, S = G.S;
    // refinery
    // queue amounts carry depth value, so the coils work in items of the current depth
    const rate = G.m.refine * valueScale(Math.max(1, S.maxLayer)) * dt * (G.works ? G.works.refineMul() : 1);   // fuel cells: Overdrive
    let work = rate; let busy = false;
    const yieldMul = G.m.yield + (G.works ? G.works.yieldAdd() : 0);   // flux
    for (const k of ['ore', 'crystal', 'gold']) {
      const take = Math.min(S.queue[k], work); if (take > 0) { S.queue[k] -= take; S.ware[REFINE[k]] += take * yieldMul; work -= take; busy = true; }
      if (S.queue[k] < 1e-6) S.queue[k] = 0;
    }
    tickMarket(S, dt);
    const fl = G.world.furnace.material.color; const pulse = (busy ? 0.7 + 0.3 * Math.sin(performance.now() / 120) : 0.25) + (G.furnaceFlare || 0) * (0.8 + 0.4 * Math.random());   // flare: unloading (juice.js) fl.setRGB(1 * pulse, 0.48 * pulse, 0.1 * pulse);
    const q = Math.min(1, (S.queue.ore + S.queue.crystal + S.queue.gold) / 60); G.world.tankGauge.scale.y = Math.max(0.05, q); G.world.tankGauge.position.y = 0.7 + 0.8 * Math.max(0.05, q);
    // auto sell
    if (S.up.autosell) { this.sellT -= dt; if (this.sellT <= 0) { this.sellT = 4; const got = sell(G, null, [0, 0, 1.0, 1.2][S.up.autosell], true); if (got > 0) G.juice?.income(got); if (got > 0 && S.tutorial === 3) S.tutorial = 4; } }
    // drones
    const dSpeed = G.m.droneSpeed * (G.works ? G.works.droneMul() : 1), cap = G.m.droneCap;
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
    this.updateCrawlers(dt);
  }

  // Crawler turrets: park on the side lanes behind the front, plink it slowly, and when a layer
  // falls drive (accelerate, roll, brake) down the rails to the new post as a staggered convoy.
  updateCrawlers(dt) {
    const G = this.G, S = G.S, m = G.m;
    if (this.turrets.length && !this.lanes) this.lanes = this.makeLanes();
    if (this.lanes) {
      this.lanes.visible = this.turrets.length > 0;
      const z1 = layerZ(S.layer) + 1.2, z0 = -0.2; this.lanes.position.z = z0; this.lanes.scale.z = Math.max(0.1, z0 - z1);
    }
    if (!this.turrets.length) return;
    const F = G.layers.front(), alive = F ? G.layers.exposed(F) : null;
    const speed = m.turretSpeed || 1.5, ti = m.turretInterval, burst = m.turretBurst || 1;
    const cap = (m.overseer ? 6 : 3) * this.turrets.length * burst;
    for (const t of this.turrets) {
      const P = this.postOf(t), p = t.g.position;
      if (!t.post || t.post.z !== P.z) {
        // new post: queue up behind the convoy (lead pair rolls first), or snap if it is far away
        if (!t.post || Math.abs(P.z - p.z) > 40) { p.set(P.x, 0, P.z); t.v = 0; }
        else t.delay = P.rank * 0.45 + (P.side > 0 ? 0.2 : 0);
        t.post = P;
      }
      p.x = P.x;
      const dz = P.z - p.z, dist = Math.abs(dz);
      if (dist > 0.01) {
        if (t.delay > 0) { t.delay -= dt; }
        else {
          if (!t.driving) { t.driving = true; t.volley = 0; }
          t.v = Math.min(t.v + CR.accel * dt, speed, Math.sqrt(2 * CR.accel * dist) + 0.05);
          const step = Math.min(dist, t.v * dt) * Math.sign(dz);
          p.z += step; t.roll += step;
          for (const w of t.wheels) w.rotation.x += step / (t.radius * CR.scale);
          // dust kicked up off the rails behind the rear wheels
          if (G.fx && !G.noRender && (t.dustT -= dt) <= 0) { t.dustT = 0.12; this.v.set(p.x + (Math.random() - 0.5) * 0.9, 0.15, p.z + 0.55 * CR.scale * Math.sign(-dz)); G.fx.dust(this.v, DUST, 0.35, 0.5); }
        }
      } else if (t.driving) {
        // parked: brake clunk, then a short rush of double fire (Crawler treads)
        t.driving = false; t.v = 0; p.z = P.z; t.rush = m.turretRush || 0; t.cool = Math.min(t.cool, 0.3);
        if (G.fx && !G.noRender) { this.v.set(p.x, 0.2, p.z - 0.6); G.fx.dust(this.v, DUST, 0.5, 0.6); }
      }
      // body: rattle and nose-dip while rolling, settle when parked
      const rolling = t.driving && t.v > 0.05;
      t.body.position.y = rolling ? Math.abs(Math.sin(t.roll * 9)) * 0.025 : t.body.position.y * Math.max(0, 1 - dt * 10);
      t.body.rotation.x += ((rolling ? -0.04 * Math.min(1, t.v) * Math.sign(dz) : 0) - t.body.rotation.x) * Math.min(1, dt * 6);
      t.kick = Math.max(0, t.kick - dt * 0.8); t.head.position.z = -0.06 + t.kick;
      if (t.rush > 0) t.rush -= dt;
      // head: face down the rails while driving, track the target while parked
      if (t.driving || !alive || !alive.length) { this.q0.identity(); t.head.quaternion.slerp(this.q0, Math.min(1, dt * 4)); continue; }
      if (!t.aim || t.aim.dead || t.aim.layer !== F) {
        // Turret AI picks the richest block; otherwise a random one
        if (m.turretAI) t.aim = alive.reduce((a, b) => ((AI_VAL[b.type] || 1) + Math.random() > (AI_VAL[a.type] || 1) + Math.random() ? b : a));
        else t.aim = alive[Math.floor(Math.random() * alive.length)];
      }
      const tp = G.layers.blockPos(t.aim, this.v2);
      this.q.copy(t.head.quaternion); t.head.lookAt(tp.x, tp.y, tp.z); t.head.rotateY(Math.PI);
      this.q0.copy(t.head.quaternion); t.head.quaternion.copy(this.q).slerp(this.q0, Math.min(1, dt * 7));
      t.cool -= dt * (t.rush > 0 ? 2 : 1);
      if (t.volley > 0) { t.volleyT -= dt; if (t.volleyT > 0) continue; }
      else if (t.cool > 0) continue;
      if (G.balls.ownerCount('turret') >= cap) continue;
      if (t.volley <= 0) { t.volley = burst; t.cool = ti; }
      t.volley--; t.volleyT = 0.14;
      const from = new THREE.Vector3(0, 0, -0.86); t.head.localToWorld(from);
      const dir = tp.clone().sub(from).normalize();
      G.balls.spawn(from, dir, { owner: 'turret' });
      if (m.overseer) G.balls.spawn(from, dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.05), { owner: 'turret' });
      t.kick = 0.07;
      if (G.fx && !G.noRender) G.fx.sparks(from, 0xffc060, 3, 2.5);
      t.aim = null;
    }
  }

  reset() {
    for (const d of this.drones) this.G.scene.remove(d.g);
    for (const t of this.turrets) this.G.scene.remove(t.g);
    this.drones.length = 0; this.turrets.length = 0;
    if (this.lanes) this.lanes.visible = false;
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
