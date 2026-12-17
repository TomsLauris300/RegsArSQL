import { BOOST_BY_ID } from './boosts.js';
// Supply drops: every few minutes of digging, a crate parachutes into the camp pit with a random
// prize. It waits until you walk over and open it, so a trip back to camp always has a small treat.
import * as THREE from 'three';
import { lambert, basic, canvasTex } from './ps1.js';
import { crateTile, hazardTile } from './art/world.js';
import { glowCanvas } from './art/props.js';
import { xpNeed } from './meta.js';
import { fmtBig } from './config.js';

const EVERY = 300;            // seconds of play between drops (first one sooner)
const SPOTS = [[-3.5, 9.5], [3.8, 10.5], [-1.5, 13.5], [5.5, 14], [-6, 11]];

export class Supply {
  constructor(G) {
    this.G = G; const S = G.S;
    S.supply = S.supply || { next: 150, ready: false, spot: 0, got: 0 };
    const g = this.g = new THREE.Group(); g.visible = false; G.scene.add(g);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), lambert({ map: canvasTex(crateTile(0x3a6a8a), false) }));
    box.position.y = 0.35; g.add(box); this.box = box;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.14, 0.94), lambert({ map: canvasTex(hazardTile('#ffb020', '#1a1612', 16)) }));
    band.position.y = 0.5; g.add(band);
    // parachute: a dome of pale cloth on four lines (only while falling)
    const chute = this.chute = new THREE.Group(); chute.position.y = 2.4; g.add(chute);
    chute.add(new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), lambert({ color: 0xe8e0c8, side: THREE.DoubleSide })));
    for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.9, 0.02), basic({ color: 0x2a2620 })); l.position.set(x * 0.55, -0.95, z * 0.55); l.lookAt(0, -2.4, 0); chute.add(l);
    }
    // pulsing glow so it reads from across the camp
    const gm = new THREE.SpriteMaterial({ map: canvasTex(glowCanvas(), false), color: 0x6fd0ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glow = new THREE.Sprite(gm); this.glow.scale.setScalar(2.4); this.glow.position.y = 0.5; g.add(this.glow);
    this.fall = 0; this.pos = new THREE.Vector3();
    this.station = { pos: this.pos, label: () => 'Open the SUPPLY DROP', use: () => this.open(), supply: true };
    if (S.supply.ready) this.place(true);
  }
  place(landed) {
    const S = this.G.S, [x, z] = SPOTS[S.supply.spot % SPOTS.length];
    this.pos.set(x, 0, z); this.g.position.set(x, landed ? 0 : 14, z); this.g.visible = true;
    this.fall = landed ? 0 : 1; this.chute.visible = !landed;
  }
  update(dt) {
    const G = this.G, S = G.S, U = S.supply;
    if (!U.ready) {
      if (G.started && !G.paused) U.next -= dt;
      if (U.next <= 0) { U.ready = true; U.spot = (U.spot + 1 + Math.floor(Math.random() * 3)) % SPOTS.length; this.place(false); G.ui.toast('SUPPLY DROP incoming: it lands in camp'); G.sfx.power?.(); }
      return;
    }
    if (G.noRender) { this.fall = 0; return; }
    const g = this.g, t = performance.now() / 1000;
    if (this.fall > 0) {
      g.position.y = Math.max(0, g.position.y - dt * 3.2); g.rotation.y += dt * 0.6; g.position.x = this.pos.x + Math.sin(t * 1.7) * 0.25 * (g.position.y / 14);
      if (g.position.y <= 0) { this.fall = 0; this.chute.visible = false; g.position.x = this.pos.x; G.fx?.dust?.(new THREE.Vector3(this.pos.x, 0.3, this.pos.z), 0xc8b898, 1.4, 0.6); G.sfx.thud?.(); }
    } else this.box.position.y = 0.35 + Math.abs(Math.sin(t * 2.4)) * 0.06;
    this.glow.material.opacity = 0.35 + 0.25 * Math.sin(t * 3);
  }
  stations() { return this.G.S.supply.ready && this.fall === 0 ? [this.station] : []; }
  open() {
    const G = this.G, S = G.S, U = S.supply; if (!U.ready || this.fall > 0) return;
    U.ready = false; U.got++; U.next = EVERY * (0.8 + Math.random() * 0.4); this.g.visible = false;
    S.stats.supply = (S.stats.supply || 0) + 1;
    const inc = Math.max(S.rate || 0, S.rateAll || 0, 2 + S.deepest * 1.5), r = Math.random();
    let txt;
    // boosts come from the item system when it is present
    if (r < 0.3 && G.grantBoost) { const id = G.grantBoost(null, 'supply'); if (id) txt = `a ${BOOST_BY_ID[id]?.name || 'boost'} boost`; }
    if (!txt && r < 0.5) { const tier = Math.random() < 0.2 ? 'silver' : 'iron'; G.grantCache(tier); txt = `a ${tier === 'silver' ? 'Silver' : 'Iron'} Cache`; }
    if (!txt && r < 0.65) { const lv = 0.5 + Math.random() * 0.5; G.gainXp(lv * xpNeed(S.level) / (G.m.xpMul || 1)); txt = 'an XP surge'; }
    if (!txt && r < 0.8) { const n = Math.ceil((2 + S.deepest * 0.4) * (1 + Math.random())); S.ware.bar += n; S.ware.lens += Math.ceil(n / 2); txt = `${n} bars and ${Math.ceil(n / 2)} lenses`; }
    if (!txt) { const c = Math.floor(inc * (40 + Math.random() * 40)); S.credits += c; S.stats.earned += c; txt = `${fmtBig(c)} credits`; }
    G.ui.toast(`SUPPLY DROP: ${txt}`); G.sfx.levelup?.(); G.fx.screenFlash = 0.25; G.save();
    G.fx.sparks?.(new THREE.Vector3(this.pos.x, 0.6, this.pos.z), 0x6fd0ff, 16, 5);
  }
}
