// Tunnel events: short, loud surprises that break up the loop (variable rewards on a timer).
// Gold Rush, Vault Gremlin, Tremor, Power Surge, Crystal Rain. Each one ends with stats.events++.
import * as THREE from 'three';
import { TUN, valueScale } from './config.js';
import { lambert, basic } from './ps1.js';

export const EVENTS = {
  rush:    { name: 'GOLD RUSH',    w: 3, dur: 20, desc: 'Every block drops double loot' },
  gremlin: { name: 'VAULT GREMLIN',w: 3, dur: 22, desc: 'Hit the gremlin before it escapes' },
  tremor:  { name: 'TREMOR',       w: 2, dur: 5,  desc: 'The wall cracks by itself' },
  surge:   { name: 'POWER SURGE',  w: 2, dur: 14, desc: 'Rapid fire and multiball' },
  rain:    { name: 'CRYSTAL RAIN', w: 2, dur: 9,  desc: 'Crystals fall from the ceiling' },
};
const GREM_HITS = 8;

export class Events {
  constructor(G) {
    this.G = G; this.cur = null; this.t = 0; this.next = (75 + Math.random() * 45) / (G.m?.eventRate || 1); this.targets = [];
    this.tmp = new THREE.Vector3(); this.tick = 0;
    // the gremlin: a squat gold-sack goblin built from boxes
    const g = this.grem = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.4), lambert({ color: 0x5e8a3a }));
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.32), lambert({ color: 0x6fa044 })); head.position.y = 0.38;
    const eyeM = basic({ color: 0xffee66 });
    for (const x of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.02), eyeM); e.position.set(x, 0.42, 0.17); g.add(e); }
    for (const x of [-0.22, 0.22]) { const ear = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.04), lambert({ color: 0x6fa044 })); ear.position.set(x, 0.46, 0); g.add(ear); }
    const sack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.32), lambert({ color: 0xc9a040, emissive: 0x3a2a00 })); sack.position.set(0, 0.2, -0.3);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), basic({ color: 0xffd700, transparent: true, opacity: 0.12, depthWrite: false }));
    g.add(body, head, sack, glow); g.visible = false; G.scene.add(g);
    this.gremGlow = glow;
  }

  is(id) { return this.cur && this.cur.id === id; }

  start(id) {
    const G = this.G, def = EVENTS[id];
    this.cur = { id, t: def.dur, dur: def.dur, acc: 0 };
    G.ui.toast(`${def.name}! ${def.desc}`); G.sfx.power(); G.fx.screenFlash = 0.3; G.shake(0.3);
    if (id === 'surge') { G.power.rapid = Math.max(G.power.rapid, def.dur); G.power.multi = Math.max(G.power.multi, def.dur); }
    if (id === 'gremlin') this.spawnGremlin();
  }

  end(escaped) {
    const G = this.G, c = this.cur; if (!c) return;
    if (c.id === 'gremlin') {
      this.grem.visible = false; this.targets.length = 0;
      if (escaped) G.ui.toast('The gremlin escaped with its sack');
    }
    G.S.stats.events = (G.S.stats.events || 0) + 1;
    this.cur = null; this.next = (85 + Math.random() * 60) / (G.m.eventRate || 1);
  }

  spawnGremlin() {
    const G = this.G, L = G.layers.front(); if (!L) return this.end(true);
    const z = L.z + 1.0;
    this.gr = { x: 0, y: 0.4, z, vx: 3.2 * (Math.random() < 0.5 ? -1 : 1), vy: 0, hits: 0, hop: 0, flash: 0 };
    this.grem.visible = true; this.grem.position.set(0, 0.4, z);
    this.targets.length = 0;
    this.targets.push({ h: 0.42, get x() { return this.o.gr.x; }, get y() { return this.o.gr.y + 0.25; }, get z() { return this.o.gr.z; }, o: this, onHit: b => this.hitGremlin(b) });
  }

  hitGremlin(b) {
    const G = this.G, gr = this.gr; if (!gr || gr.hits >= GREM_HITS) return;
    gr.hits++; gr.flash = 0.15; gr.vx = -gr.vx * 1.15; gr.vy = 4;
    const p = this.tmp.set(gr.x, gr.y + 0.3, gr.z);
    const n = G.S.layer, val = valueScale(n);
    G.drops.spawn('gold', 2, val * 1.5, p); G.fx.sparks(p, 0xffd700, 12, 6); G.sfx.cash();
    G.fx.number(p, 0, true, false, null, `${gr.hits}/${GREM_HITS}`);
    if (gr.hits >= GREM_HITS) {
      G.drops.spawn('gold', 10, val * 3, p); G.drops.spawn('crystal', 8, val * 2, p);
      G.S.ware.lens += 5 + Math.floor(n / 2);
      if (Math.random() < 0.35 * (G.m.gremlinLuck || 1)) G.drops.spawn('relic', 1, 1, p);
      G.S.stats.gremlins = (G.S.stats.gremlins || 0) + 1;
      G.ui.toast(`GREMLIN CAUGHT! +${5 + Math.floor(n / 2)} lenses and its whole sack`);
      G.fx.screenFlash = 0.35; G.hitstop(0.08); G.shake(0.5); G.sfx.levelup();
      this.end(false);
    }
  }

  update(dt) {
    const G = this.G;
    if (!this.cur) {
      // events only roll while someone is digging at the front
      if (G.player.pos.z < -2 || G.S.up.turret > 0) this.next -= dt;
      if (this.next <= 0) {
        const pool = Object.entries(EVENTS); let tot = 0; for (const [, d] of pool) tot += d.w;
        let x = Math.random() * tot; let pick = 'rush';
        for (const [id, d] of pool) { x -= d.w; if (x <= 0) { pick = id; break; } }
        if (G.S.layer % 10 === 0 && pick === 'tremor') pick = 'rush';  // no free boss damage
        this.start(pick);
      }
      return;
    }
    const c = this.cur; c.t -= dt; c.acc += dt;
    if (c.id === 'tremor' && c.acc > 0.35) {
      c.acc = 0; const L = G.layers.front();
      if (L && !L.boss) {
        const alive = L.blocks.filter(b => !b.dead && !b.boss);
        for (let i = 0; i < 3 && alive.length; i++) {
          const b = alive.splice(Math.floor(Math.random() * alive.length), 1)[0];
          G.layers.damage(b, b.max * 0.3, { show: false, quake: true });
        }
        G.shake(0.25); G.sfx.collapse?.();
      }
    }
    if (c.id === 'rain' && c.acc > 0.25) {
      c.acc = 0; const pp = G.player.pos; const val = valueScale(G.S.layer);
      const p = this.tmp.set(pp.x + (Math.random() - 0.5) * 5, TUN.h - 0.4, pp.z - 1.5 - Math.random() * 3);
      G.drops.spawn(Math.random() < 0.2 ? 'gold' : 'crystal', 1, val, p);
    }
    if (c.id === 'gremlin' && this.gr) {
      const gr = this.gr, L = G.layers.front();
      gr.x += gr.vx * dt; if (Math.abs(gr.x) > TUN.halfW - 0.5) { gr.x = Math.sign(gr.x) * (TUN.halfW - 0.5); gr.vx = -gr.vx; }
      gr.hop -= dt; if (gr.hop <= 0 && gr.y <= 0.41) { gr.vy = 3 + Math.random() * 3; gr.hop = 0.6 + Math.random(); if (Math.random() < 0.3) gr.vx = -gr.vx; }
      gr.vy -= 12 * dt; gr.y = Math.max(0.4, gr.y + gr.vy * dt); if (gr.y <= 0.4) gr.vy = 0;
      if (L) gr.z = L.z + 1.0;
      gr.flash = Math.max(0, gr.flash - dt);
      this.grem.position.set(gr.x, gr.y, gr.z); this.grem.rotation.y = gr.vx > 0 ? 0.5 : -0.5;
      this.grem.scale.setScalar(1 + gr.flash * 2);
      this.gremGlow.material.opacity = 0.1 + 0.08 * Math.sin(G.S.stats.time * 8);
    }
    if (c.t <= 0) this.end(c.id === 'gremlin');
  }

  reset() { if (this.cur) { this.grem.visible = false; this.targets.length = 0; this.cur = null; } this.next = (75 + Math.random() * 45) / (this.G.m?.eventRate || 1); }
}
