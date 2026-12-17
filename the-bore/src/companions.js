// Companions: Sparky zaps blocks, the Mole gnaws the wall, the Magpie fetches drops,
// the Hauler carries your full sack to the refinery. They level up permanently.
import * as THREE from 'three';
import { TUN } from './config.js';
import { COMPANIONS } from './meta.js';
import { lambert, basic } from './ps1.js';

const box = (g, w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };

export class Companions {
  constructor(G) { this.G = G; this.list = []; this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.v3 = new THREE.Vector3(); }

  sync() {
    const G = this.G, S = G.S;
    const want = S.comp.active.filter(id => (S.comp.lv[id] || 0) > 0 && G.m.companions.includes(id) && !(S.comp.exp || {})[id]);
    for (const c of this.list.slice()) if (!want.includes(c.id)) { G.scene.remove(c.g); this.list.splice(this.list.indexOf(c), 1); this.release(c); }
    for (const id of want) if (!this.list.find(c => c.id === id)) this.list.push(this.make(id));
  }

  make(id) {
    const G = this.G, g = new THREE.Group(), col = COMPANIONS[id].color;
    const c = { id, g, t: Math.random(), state: 'follow', parts: {} };
    if (id === 'sparky') {
      box(g, 0.45, 0.45, 0.45, 0, 0, 0, lambert({ color: 0x55606a }));
      c.parts.core = box(g, 0.25, 0.25, 0.25, 0, 0, -0.18, basic({ color: col }));
      c.parts.ring = box(g, 0.8, 0.05, 0.08, 0, 0.3, 0, lambert({ color: 0x2b2620 }));
    } else if (id === 'mole') {
      box(g, 0.7, 0.45, 0.9, 0, 0.3, 0, lambert({ color: col }));
      box(g, 0.4, 0.3, 0.3, 0, 0.32, -0.55, lambert({ color: 0xd8a07a }));
      box(g, 0.08, 0.08, 0.05, -0.12, 0.42, -0.71, basic({ color: 0x000000 })); box(g, 0.08, 0.08, 0.05, 0.12, 0.42, -0.71, basic({ color: 0x000000 }));
      c.parts.claw = box(g, 0.55, 0.1, 0.2, 0, 0.18, -0.75, lambert({ color: 0xeeeeee }));
      c.parts.lamp = box(g, 0.18, 0.12, 0.12, 0, 0.6, -0.3, basic({ color: 0xffd060 }));
    } else if (id === 'magpie') {
      box(g, 0.3, 0.3, 0.6, 0, 0, 0, lambert({ color: 0x1a1a22 }));
      box(g, 0.32, 0.2, 0.3, 0, -0.06, 0.05, basic({ color: 0xf0f0f0 }));
      box(g, 0.12, 0.08, 0.2, 0, 0.02, -0.38, basic({ color: 0xffb347 }));
      c.parts.wl = box(g, 0.7, 0.04, 0.3, -0.45, 0.05, 0, lambert({ color: col }));
      c.parts.wr = box(g, 0.7, 0.04, 0.3, 0.45, 0.05, 0, lambert({ color: col }));
    } else if (id === 'hauler') {
      box(g, 1.0, 0.6, 1.2, 0, 0.75, 0, lambert({ color: 0x4a4a46 }));
      box(g, 1.1, 0.1, 1.3, 0, 1.08, 0, lambert({ color: col }));
      c.parts.load = box(g, 0.8, 0.4, 0.9, 0, 1.3, 0, basic({ color: 0xff9a2e })); c.parts.load.visible = false;
      c.parts.legs = [];
      for (const [x, z] of [[-0.4, -0.45], [0.4, -0.45], [-0.4, 0.45], [0.4, 0.45]]) c.parts.legs.push(box(g, 0.15, 0.5, 0.15, x, 0.25, z, lambert({ color: 0x2b2620 })));
      box(g, 0.3, 0.15, 0.05, 0, 0.85, -0.62, basic({ color: 0x9fe8ff }));
      c.cargo = { scrap: 0, ore: 0, crystal: 0, gold: 0 };
    }
    const p = G.player.pos; g.position.set(p.x + 1, id === 'sparky' || id === 'magpie' ? 2.4 : 0, p.z + 1);
    G.scene.add(g);
    return c;
  }

  // a companion leaving must let go of what it holds: a claimed drop, or a hauled load
  release(c) {
    const S = this.G.S;
    if (c.target) { c.target.claimed = null; c.target = null; }
    if (c.cargo) { S.queue.ore += c.cargo.ore; S.queue.crystal += c.cargo.crystal; S.queue.gold += c.cargo.gold; S.ware.scrap += c.cargo.scrap; c.cargo = { scrap: 0, ore: 0, crystal: 0, gold: 0 }; }
  }

  level(id) { return this.G.S.comp.lv[id] || 0; }

  // Move toward goal, routing through the tunnel mouth when crossing between camp and tunnel.
  moveTo(c, goal, speed, dt, fly) {
    const p = c.g.position, v = this.v;
    let tgt = goal;
    if (goal.z < 0) { goal = this.v3.copy(goal); goal.x = Math.max(-TUN.halfW + 0.4, Math.min(TUN.halfW - 0.4, goal.x)); goal.y = Math.min(TUN.h - 0.4, goal.y); tgt = goal; }
    if ((p.z > 0.3) !== (goal.z > 0.3) && (Math.abs(p.x) > 3.2 || p.y > 5)) tgt = this.v2.set(Math.max(-2.5, Math.min(2.5, p.x)), fly ? Math.min(p.y, 4) : 0, p.z > 0.3 ? 1.5 : -1);
    v.copy(tgt).sub(p); if (!fly) v.y = 0;
    const d = v.length();
    if (d > 0.05) { p.addScaledVector(v.normalize(), Math.min(d, speed * dt)); c.g.rotation.y = Math.atan2(-v.x, -v.z); }
    if (p.z < 0) { p.x = Math.max(-TUN.halfW + 0.4, Math.min(TUN.halfW - 0.4, p.x)); p.y = Math.min(TUN.h - 0.4, p.y); }
    return tgt === goal && d < 0.4;
  }

  update(dt) {
    const G = this.G, S = G.S, pl = G.player;
    for (const c of this.list) {
      c.t += dt; const l = this.level(c.id), p = c.g.position;
      const side = this.v2.set(Math.cos(pl.yaw) * 1.2, 0, -Math.sin(pl.yaw) * 1.2);
      if (c.id === 'sparky') {
        const goal = new THREE.Vector3(pl.pos.x + side.x, pl.pos.y + 2.3 + Math.sin(c.t * 3) * 0.15, pl.pos.z + side.z + 0.4);
        this.moveTo(c, goal, 14, dt, true);
        c.parts.ring.rotation.y += dt * 8;
        c.cool = (c.cool ?? 1) - dt;
        if (c.cool <= 0) {
          c.cool = 2.2 * Math.pow(0.9, l);
          const n = 1 + Math.floor(l / 3);
          const tgts = G.layers.blocksInRadius(p, 22).filter(b => b.layer.n >= S.layer).slice(0, n);
          let from = p.clone();
          for (const b of tgts) {
            const bp = G.layers.blockPos(b, new THREE.Vector3()); bp.z += b.half;
            G.fx.bolt(from, bp); G.fx.sparks(bp, 0x9fe8ff, 4, 3);
            G.layers.damage(b, G.m.dmg * (0.4 + 0.15 * l) * G.comboMul(), { chain: true, show: true, src: 'Sparky' });
            from = bp;
          }
          if (tgts.length) { G.sfx.zap(); c.parts.core.material.color.setHex(0xffffff); }
        } else if (c.cool < 1.5) c.parts.core.material.color.setHex(COMPANIONS.sparky.color);
      } else if (c.id === 'mole') {
        const F = G.layers.front();
        let target = null;
        if (F && pl.pos.z < 2) {
          if (!c.aim || c.aim.dead || c.aim.layer !== F) {
            const low = F.blocks.filter(b => !b.dead && b.mesh.position.y < 1.2);
            c.aim = low.sort((a, b) => Math.abs(a.cx - p.x) - Math.abs(b.cx - p.x))[0] || F.blocks.find(b => !b.dead);
          }
          target = c.aim;
        }
        if (target) {
          const goal = new THREE.Vector3(target.cx, 0, target.layer.z + target.half + 0.55);
          if (this.moveTo(c, goal, 6 + 0.3 * l, dt, false)) {
            c.g.rotation.y = 0;
            c.parts.claw.position.z = -0.75 - Math.abs(Math.sin(c.t * 14)) * 0.15;
            c.tick = (c.tick ?? 0) - dt;
            if (c.tick <= 0) {
              c.tick = 0.5;
              G.layers.damage(target, G.m.dmg * (0.6 + 0.25 * l) * 0.5, { drillBonus: 0.1 * l, dir: new THREE.Vector3(0, 0, -1) });
              G.fx.debris(new THREE.Vector3(target.cx, 0.4, target.layer.z + 0.6), 0x8a7a6a, 2, 0.6);
              if (Math.random() < 0.3) G.sfx.step();
            }
          }
        } else this.moveTo(c, new THREE.Vector3(pl.pos.x - side.x, 0, pl.pos.z - side.z + 1), 6, dt, false);
      } else if (c.id === 'magpie') {
        c.parts.wl.rotation.z = Math.sin(c.t * 18) * 0.6; c.parts.wr.rotation.z = -Math.sin(c.t * 18) * 0.6;
        const range = 10 + 2 * l, speed = 10 + 1.5 * l;
        if (c.state === 'follow') {
          this.moveTo(c, new THREE.Vector3(pl.pos.x + Math.cos(c.t) * 1.5, pl.pos.y + 3 + Math.sin(c.t * 2) * 0.3, pl.pos.z + Math.sin(c.t) * 1.5), speed, dt, true);
          if (!G.drops.carryFull()) {
            let best = null, bd = range * range;
            for (const d of G.drops.list) { if (d.claimed || d.magnet || d.age < 0.5) continue; const dd = d.m.position.distanceToSquared(pl.pos); if (dd < bd) { bd = dd; best = d; } }
            if (best) { best.claimed = c; c.target = best; c.state = 'fetch'; c.fetchT = 0; }
          }
        } else if (c.state === 'fetch') {
          const d = c.target;
          if (!d || !G.drops.list.includes(d)) { c.state = 'follow'; continue; }
          c.fetchT += dt; if (c.fetchT > 5) { d.claimed = null; c.target = null; c.state = 'follow'; continue; }
          if (this.moveTo(c, d.m.position.clone().add(new THREE.Vector3(0, 0.3, 0)), speed, dt, true)) c.state = 'return';
        } else if (c.state === 'return') {
          const d = c.target;
          if (!d || !G.drops.list.includes(d)) { c.state = 'follow'; continue; }
          d.m.position.copy(p).add(new THREE.Vector3(0, -0.3, 0));
          if (this.moveTo(c, pl.chest().clone(), speed, dt, true)) {
            if (G.drops.carryFull()) d.claimed = null; else G.drops.collect(d);
            if (!G.drops.carryFull() && Math.random() < 0.03 + 0.01 * l) { S.carry.gold += 1; S.carryN++; S.carryC.gold++; G.ui.toast('Magpie found a gold nugget'); }
            c.state = 'follow'; c.target = null;
          }
        }
      } else if (c.id === 'hauler') {
        for (let i = 0; i < 4; i++) c.parts.legs[i].position.y = 0.25 + (c.moving ? Math.abs(Math.sin(c.t * 10 + i * 1.6)) * 0.1 : 0);
        if (c.state === 'follow') {
          c.moving = !this.moveTo(c, new THREE.Vector3(pl.pos.x - side.x * 1.4, 0, pl.pos.z + 2.2), 5.5 + 0.3 * l, dt, false);
          if (G.drops.carryFull() && S.carryN > 0) {
            for (const k in c.cargo) { c.cargo[k] += S.carry[k]; S.carry[k] = 0; S.carryC[k] = 0; }
            S.carryN = 0; c.state = 'haul'; c.parts.load.visible = true;
            G.ui.toast('Hauler takes your load to the refinery'); G.sfx.cart();
          }
        } else if (c.state === 'haul') {
          c.moving = true;
          if (this.moveTo(c, G.world.stations.refinery.clone().setY(0).add(new THREE.Vector3(0, 0, 0.8)), 7 + 0.5 * l, dt, false)) {
            S.queue.ore += c.cargo.ore; S.queue.crystal += c.cargo.crystal; S.queue.gold += c.cargo.gold; S.ware.scrap += c.cargo.scrap;
            c.cargo = { scrap: 0, ore: 0, crystal: 0, gold: 0 }; c.parts.load.visible = false; c.state = 'follow';
            if (S.tutorial === 2) S.tutorial = 3;
          }
        }
      }
    }
  }

  reset() { for (const c of this.list) { this.G.scene.remove(c.g); this.release(c); } this.list.length = 0; }
}
