// Ball physics: continuous (swept) collision with exact mirror reflection.
//
// Every frame each ball travels along a straight line. We find the earliest time of impact
// against every surface it could touch (world planes, solid boxes, blocks expanded by the ball
// radius), move it exactly to that contact, reflect the velocity about the surface normal
// (v' = v - 2(v.n)n, so the angle out equals the angle in), and keep going with the time left.
// A ball can bounce many times in one frame and can never tunnel through a block, however fast.
import * as THREE from 'three';
import { TUN, ARENA, BLOCK_HALF, MODS, fusionsOf } from './config.js';
import { basic, canvasTex } from './ps1.js';
import { ballCanvas, glowCanvas } from './art/props.js';
import { ringFrames, RING_FRAMES } from './art/fx-art.js';
import { TRAIL_MAX, trailById, TRAILS } from './cosmetics.js';

// balls are camera-facing pixel sprites (a shaded 16px ball tinted per mod) with a dithered additive glow;
// the sprite quad is doubled so scale == radius, exactly like the old unit sphere
const SPR = (() => { const g = new THREE.Sprite().geometry.clone(); g.scale(2, 2, 2); return g; })();
let BALL_T = null, GLOW_T = null;
const ballTex = () => BALL_T || (BALL_T = canvasTex(ballCanvas(), false));
const glowTex = () => GLOW_T || (GLOW_T = canvasTex(glowCanvas(), false));
// impact shock ring: a pixel ring texture on a quad laid flat against the struck surface
const RING = new THREE.PlaneGeometry(2, 2);
let RING_T = null;
const ringTex = () => RING_T || (RING_T = ringFrames(16).map(c => canvasTex(c, false)));
const TRAIL_N = TRAIL_MAX;
const TC = new THREE.Color();
const MAX_ITER = 12;
const BIG = 1e4;
const AX = ['x', 'y', 'z'];

// Solid boxes that never move: the pit wall around the mouth doubles as the tunnel walls and roof.
const STATIC = [
  { min: [ARENA.minX - 2, -2, -BIG], max: [-TUN.halfW, BIG, 0] },
  { min: [TUN.halfW, -2, -BIG], max: [ARENA.maxX + 2, BIG, 0] },
  { min: [-TUN.halfW, TUN.h, -BIG], max: [TUN.halfW, BIG, 0] },
];

export class Balls {
  constructor(G) {
    this.G = G; this.pool = [];
    this.hit0 = { t: 0, axis: 0, sign: 0, blk: null, kind: '' };
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.v3 = new THREE.Vector3();
    for (let i = 0; i < 110; i++) this.addSlot();
    this.rings = [];
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(RING, basic({ map: ringTex()[0], color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; this.G.scene.add(m); this.rings.push({ m, life: 0, size: 1, f: 0 });
    }
    this.ri = 0;
  }
  // the pool starts at 110 balls and grows on demand up to 240 (late-game volleys, splits, echoes)
  addSlot() {
    const G = this.G;
    {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: ballTex(), color: 0xffffff, alphaTest: 0.5 })); m.geometry = SPR; m.visible = false; G.scene.add(m);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffffff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.geometry = SPR; m.add(halo); halo.scale.setScalar(2.4);
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
      tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
      const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      trail.frustumCulled = false; trail.visible = false; G.scene.add(trail);
      const hist = []; for (let k = 0; k < TRAIL_N; k++) hist.push(new THREE.Vector3());
      const slot = { m, halo, trail, hist, hn: 0, alive: false, pos: m.position, vel: new THREE.Vector3(), col: new THREE.Color(), ignore: new Set() };
      this.pool.push(slot); return slot;
    }
  }

  // ------------------------------------------------------------ recipe & stats
  recipe() {
    const S = this.G.S;
    const mods = {};
    for (let i = 0; i < 3; i++) { const id = S.recipe[i]; if (id && S.mods[id] > 0 && (i < 2 || S.slotC)) mods[id] = S.mods[id]; }
    const rec = S.slotC ? S.recipe : [S.recipe[0], S.recipe[1]];
    const fus = {}; for (const f of fusionsOf(rec, S.mods, this.G.m.fusionLvl)) fus[f.id] = f;
    return { mods, fus };
  }
  playerCount() { let c = 0; for (const b of this.pool) if (b.alive && b.owner === 'player' && !b.mini) c++; return c; }
  miniCount() { let c = 0; for (const b of this.pool) if (b.alive && b.mini) c++; return c; }
  ownerCount(o) { let c = 0; for (const b of this.pool) if (b.alive && b.owner === o) c++; return c; }

  colorFor(mods, fus) {
    const f = Object.values(fus)[0]; if (f) return f.color;
    const id = Object.keys(mods).find(k => k !== 'bounce') || 'bounce';
    return MODS[id].color;
  }

  spawn(origin, dir, o = {}) {
    const G = this.G, m = G.m;
    const b = this.pool.find(x => !x.alive) || (this.pool.length < 240 ? this.addSlot() : null); if (!b) return null;
    const { mods, fus } = o.recipe || this.recipe();
    const heavy = mods.heavy || 0;
    b.alive = true; b.owner = o.owner || 'player'; b.mini = !!o.mini;
    b.mods = mods; b.fus = fus;
    b.r = m.radius * (1 + 0.2 * heavy) * (o.mini ? 0.6 : 1);
    b.baseSpeed = m.speed * (1 - 0.08 * heavy) * (o.speedMul || 1);
    b.dmg = o.dmgAbs != null ? o.dmgAbs : m.dmg * (1 + 0.3 * heavy) * (o.dmgMul || 1) * (b.owner === 'turret' ? m.turretDmg : b.owner === 'pet' ? 1 : 1);
    b.bounces = m.bounces + 2 * (mods.bounce || 0);
    b.pierce = (mods.pierce || 0) + (o.pierce || 0);
    b.rail = !!fus.railgun;
    b.split = !o.mini && !!mods.split;
    b.seek = !!o.seek || (o.mini && !!fus.swarm);
    b.slug = false; b.carom = 0; b.cue = false; b.mass = 0; b.wallHits = 0; b.blockHits = 0; b.bankKills = 0; b.ricoMul = 1; b.speedMul = 1; b.deadeyeAt = -1;
    b.age = 0; b.sq = 0; b.sqAxis = 0; b.ignore.clear();
    b.pos.copy(origin); b.vel.copy(dir).normalize().multiplyScalar(b.baseSpeed);
    b.col.setHex(o.color || this.colorFor(mods, fus));
    b.m.material.color.copy(b.col); b.halo.material.color.copy(b.col);
    b.m.scale.setScalar(b.r); b.m.visible = true;
    for (const h of b.hist) h.copy(origin); b.hn = 0;
    b.trail.visible = true;
    return b;
  }

  kill(b, fizzle) {
    if (fizzle) { this.G.fx.sparks(b.pos, b.col.getHex(), 5, 2.5); this.ring(b.pos, 1, 0.25, b.col.getHex()); }
    b.alive = false; b.m.visible = false; b.trail.visible = false;
  }

  // ------------------------------------------------------------ swept collision
  // Ray p + v*s, s in [0, T], against the box [min - r, max + r]. Writes into out, returns true on hit.
  rayBox(p, v, T, r, minx, miny, minz, maxx, maxy, maxz, out) {
    let tmin = -Infinity, tmax = Infinity, axis = -1, sign = 0;
    const P = [p.x, p.y, p.z], V = [v.x, v.y, v.z], MN = [minx - r, miny - r, minz - r], MX = [maxx + r, maxy + r, maxz + r];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(V[a]) < 1e-12) { if (P[a] < MN[a] || P[a] > MX[a]) return false; continue; }
      let t1 = (MN[a] - P[a]) / V[a], t2 = (MX[a] - P[a]) / V[a];
      let s = -1; if (t1 > t2) { const k = t1; t1 = t2; t2 = k; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = a; sign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
    if (tmax <= 1e-7 || tmin > T) return false;
    if (tmin < -1e-3) {
      // Starting inside (a block fell or grew onto the ball): leave through the nearest face.
      let best = Infinity;
      for (let a = 0; a < 3; a++) {
        const dLo = P[a] - MN[a], dHi = MX[a] - P[a];
        if (dLo < best) { best = dLo; axis = a; sign = -1; }
        if (dHi < best) { best = dHi; axis = a; sign = 1; }
      }
      out.t = 0; out.axis = axis; out.sign = sign; out.inside = true; out.face = sign < 0 ? MN[axis] : MX[axis];
      return true;
    }
    if (axis < 0) return false;
    out.t = Math.max(0, tmin); out.axis = axis; out.sign = sign; out.inside = false;
    return true;
  }

  // Earliest contact along p + v*s for s in [0, T]. ball may be null (aim ray).
  sweep(p, v, T, r, ball) {
    const G = this.G; const best = this.hit0; best.t = Infinity; best.blk = null; best.kind = ''; best.inside = false;
    const tmp = this.tmpHit || (this.tmpHit = {});
    // world planes: [axis, limit, sign] - the ball must stay on the side the normal points to
    const planes = this.planes || (this.planes = [[1, 0, 1], [1, ARENA.h, -1], [0, ARENA.minX, 1], [0, ARENA.maxX, -1], [2, ARENA.maxZ, -1], [2, -BIG, 1]]);
    planes[5][1] = G.fieldZ ?? G.world.endZ ?? -BIG;  // containment field behind the front wall
    const P = [p.x, p.y, p.z], V = [v.x, v.y, v.z];
    for (const [a, lim, s] of planes) {
      const edge = lim + s * r;
      if (V[a] * s >= 0) continue;                 // moving away from this plane
      let t = (edge - P[a]) / V[a];
      if ((P[a] - edge) * s < 0) t = 0;            // already past it
      if (t >= 0 && t < best.t && t <= T) { best.t = t; best.axis = a; best.sign = s; best.kind = 'wall'; best.inside = false; }
    }
    for (const B of STATIC) {
      if (this.rayBox(p, v, T, r, B.min[0], B.min[1], B.min[2], B.max[0], B.max[1], B.max[2], tmp) && tmp.t < best.t) {
        best.t = tmp.t; best.axis = tmp.axis; best.sign = tmp.sign; best.kind = 'wall'; best.inside = tmp.inside; best.face = tmp.face;
      }
    }
    if (p.z > -1 || p.z + v.z * T > -1) {
      for (const [x0, x1, z0, z1] of G.world.colliders) {
        if (this.rayBox(p, v, T, r, x0, 0, z0, x1, 3.4, z1, tmp) && tmp.t < best.t) {
          best.t = tmp.t; best.axis = tmp.axis; best.sign = tmp.sign; best.kind = 'wall'; best.inside = tmp.inside; best.face = tmp.face;
        }
      }
    }
    // blocks
    const z0 = Math.min(p.z, p.z + v.z * T), z1 = Math.max(p.z, p.z + v.z * T);
    for (const L of G.layers.map.values()) {
      if (L.z + 1.1 + r < z0 || L.z - 1.1 - r > z1) continue;
      for (const blk of L.blocks) {
        if (blk.dead || (ball && ball.ignore.has(blk))) continue;
        const h = blk.half, cx = blk.cx, cy = blk.mesh.position.y, cz = L.z;
        if (this.rayBox(p, v, T, r, cx - h, cy - h, cz - h, cx + h, cy + h, cz + h, tmp) && tmp.t < best.t) {
          best.t = tmp.t; best.axis = tmp.axis; best.sign = tmp.sign; best.kind = 'block'; best.blk = blk; best.inside = tmp.inside; best.face = tmp.face;
        }
      }
    }
    // event targets (the vault gremlin): moving boxes, swept like blocks
    const ev = G.events;
    if (ev && ev.targets.length) for (const tg of ev.targets) {
      const h = tg.h, cx = tg.x, cy = tg.y, cz = tg.z;
      if (this.rayBox(p, v, T, r, cx - h, cy - h, cz - h, cx + h, cy + h, cz + h, tmp) && tmp.t < best.t) {
        best.t = tmp.t; best.axis = tmp.axis; best.sign = tmp.sign; best.kind = 'target'; best.tg = tg; best.inside = tmp.inside; best.face = tmp.face;
      }
    }
    return best.t <= T ? best : null;
  }

  // Where does the crosshair ray land? Used to aim balls from the muzzle at exactly that point.
  aimPoint(eye, dir, out) {
    const v = this.v3.copy(dir);
    const h = this.sweep(eye, v, 80, 0.03, null);
    return out.copy(eye).addScaledVector(dir, h ? Math.max(0.5, h.t) : 80);
  }

  // Move from a to b with radius r, stopping at the first contact. Used for safe muzzle placement.
  clampSegment(a, b, r, out) {
    const v = this.v3.copy(b).sub(a);
    const h = this.sweep(a, v, 1, r, null);
    return out.copy(a).addScaledVector(v, h ? Math.max(0, h.t - 0.02) : 1);
  }

  // ------------------------------------------------------------ simulation
  update(dt) {
    // gravity wells: gather live wells in the nearest layers once per frame
    const W = this.wells || (this.wells = []); W.length = 0;
    for (const L of this.G.layers.near ? this.G.layers.near(this.G.player.pos.z - 30, 40) : []) for (const k of L.blocks) if (k.well && !k.dead) W.push(k, L.z);
    for (const b of this.pool) {
      if (!b.alive) continue;
      b.age += dt;
      if (W.length && !b.cue) this.gravity(b, W, dt);
      if (b.age > 14 && !b.cue) { this.kill(b, true); continue; }
      let t = dt, iter = 0;
      while (t > 1e-7 && b.alive && iter++ < MAX_ITER) {
        const h = this.sweep(b.pos, b.vel, t, b.r, b);
        if (!h) { b.pos.addScaledVector(b.vel, t); break; }
        if (h.inside) {
          // snap out through the nearest face
          b.pos[AX[h.axis]] = h.face + h.sign * 1e-3;
        } else {
          b.pos.addScaledVector(b.vel, h.t);
          t -= h.t;
        }
        this.pushHist(b);
        this.resolve(b, h);
      }
      if (!b.alive) continue;
      this.pushHist(b, true);
      // squash on impact: flatten along the contact normal, bulge sideways
      b.sq = Math.max(0, b.sq - dt * 10);
      const k = b.sq, r = b.r;
      b.m.scale.set(r, r, r);
      if (k > 0) { b.m.scale.multiplyScalar(1 + 0.25 * k); b.m.scale[AX[b.sqAxis]] = r * (1 - 0.5 * k); }
      b.halo.material.opacity = (0.2 + 0.25 * k) * (b.slug ? Math.min(1, b.age * 6) * 0.6 : 1) + 0.12 * (b.carom || 0);
      this.drawTrail(b);
    }
    this.caroms();
    for (const e of this.rings) {
      if (e.life <= 0) continue;
      e.life -= dt; const k = 1 - e.life / e.max;
      e.m.scale.setScalar(e.size * (0.25 + 0.95 * Math.sqrt(k)));
      const f = Math.min(RING_FRAMES - 1, (k * RING_FRAMES) | 0); if (f !== e.f) { e.f = f; e.m.material.map = ringTex()[f]; }
      if (e.life <= 0) e.m.visible = false;
    }
  }

  pushHist(b, frame) {
    // history holds the frame positions plus every bounce point, so the trail bends exactly at contacts
    const H = b.hist; const last = H[(b.hn + TRAIL_N - 1) % TRAIL_N];
    if (!frame && last.distanceToSquared(b.pos) < 1e-6) return;
    H[b.hn % TRAIL_N].copy(b.pos); b.hn++;
  }
  drawTrail(b) {
    const pos = b.trail.geometry.attributes.position.array, col = b.trail.geometry.attributes.color.array;
    const n = Math.min(b.hn, TRAIL_N);
    const st = b.owner === 'player' ? trailById(this.G.S.trail) : TRAILS[0], L = Math.min(n, st.len), t = performance.now() / 1000;
    for (let i = 0; i < TRAIL_N; i++) {
      const src = b.hist[(b.hn - 1 - Math.min(i, n - 1) + TRAIL_N * 4) % TRAIL_N];
      pos[i * 3] = src.x; pos[i * 3 + 1] = src.y; pos[i * 3 + 2] = src.z;
      const f = Math.max(0, 1 - i / L) * 0.9;
      if (f > 0) st.col(TC, f, i, b, t); else TC.setRGB(0, 0, 0);
      col[i * 3] = TC.r; col[i * 3 + 1] = TC.g; col[i * 3 + 2] = TC.b;
    }
    b.trail.geometry.attributes.position.needsUpdate = true; b.trail.geometry.attributes.color.needsUpdate = true;
  }

  reflect(b, axis, sign) {
    const k = AX[axis];
    b.vel[k] = Math.abs(b.vel[k]) * sign;          // mirror: only the normal component flips
    b.pos[k] += sign * 1e-4;
    b.sq = 1; b.sqAxis = axis;
  }

  ring(p, axis, size, color) {
    const e = this.rings[this.ri++ % this.rings.length];
    e.m.position.copy(p); e.m.rotation.set(axis === 1 ? Math.PI / 2 : 0, axis === 0 ? Math.PI / 2 : 0, 0);
    e.m.material.color.setHex(color); e.size = size; e.max = e.life = 0.22; e.m.visible = true; e.m.scale.setScalar(0.01);
    e.f = 0; e.m.material.map = ringTex()[0];
    e.m.position.z += axis === 2 ? 0.02 : 0;   // keep it off the face it hit
  }

  contactPoint(b, axis, sign, out) { out.copy(b.pos); out[AX[axis]] -= sign * b.r; return out; }

  resolve(b, h) {
    const G = this.G;
    if (h.kind === 'wall') {
      this.reflect(b, h.axis, h.sign);
      if (h.axis === 2 && h.sign > 0 && b.pos.z < (this.G.fieldZ ?? -BIG) + 1) this.G.world.fieldHit(b.pos);
      this.onWall(b, h); return;
    }
    if (h.kind === 'target') {
      h.tg.onHit(b);
      this.reflect(b, h.axis, h.sign); b.ignore.clear(); return;
    }
    const blk = h.blk;
    const killed = this.hit(b, blk, h);
    if (!b.alive) return;
    if (blk.void && !b.rail && !b.fus.voidwalk) {
      G.fx.sparks(b.pos, 0x9a7aff, 10, 3); G.sfx.fizzle?.(); this.kill(b, false); return;  // the void swallows the ball
    }
    if (blk.prism && !b.mini && !blk.dead) {
      const nrm = this.v2.set(0, 0, 0); nrm[AX[h.axis]] = h.sign;
      for (let i = 0; i < 2; i++) {
        const d = b.vel.clone().normalize(); d[AX[h.axis]] = Math.abs(d[AX[h.axis]]) * h.sign;
        d.x += (Math.random() - 0.5) * 1.2; d.y += (Math.random() - 0.5) * 1.2; d.normalize();
        this.spawn(b.pos.clone().addScaledVector(nrm, 0.2), d, { mini: true, owner: b.owner, dmgAbs: 0.5 * b.dmg, speedMul: 0.9, recipe: { mods: b.mods, fus: b.fus }, color: 0xffffff });
      }
    }
    if (blk.bumper && !blk.dead) {
      this.reflect(b, h.axis, h.sign);
      b.speedMul = Math.min(2.5, b.speedMul * 1.25); b.vel.setLength(b.baseSpeed * b.speedMul);
      b.ricoMul += 0.35; G.sfx.bounce(b.wallHits + 3, false); G.fx.sparks(b.pos, 0xff4fa0, 6, 5);
      blk.wob = 1; return;                       // bumpers refund the bounce
    }
    if (blk.mirror && !blk.dead) {
      this.reflect(b, h.axis, h.sign);
      b.ricoMul += 0.25; G.sfx.mirror();
      return;                                    // mirrors refund the bounce
    }
    let pass = false;
    if (b.rail) pass = true;
    else if (b.pierce > 0) { b.pierce--; pass = true; }
    else if (killed && Math.random() < G.m.overpen) { pass = true; G.fx.sparks(b.pos, 0xffffff, 4, 6); }
    if (pass) { b.ignore.add(blk); if (b.fus.voidwalk) this.seekFrom(b); return; }
    this.reflect(b, h.axis, h.sign);
    this.spend(b);
  }

  spend(b) { b.bounces--; if (b.bounces < 0) this.kill(b, true); }

  onWall(b, h) {
    const G = this.G, M = G.m;
    b.wallHits++;
    b.ignore.clear();
    const cp = this.contactPoint(b, h.axis, h.sign, this.v1);
    this.ring(cp, h.axis, 0.35 + b.r, b.col.getHex());
    G.fx.sparks(cp, b.col.getHex(), 3, 3);
    G.sfx.bounce(b.wallHits, b.owner !== 'player');
    // Ricochet: bank shots hit harder. Momentum: every bounce is faster.
    b.ricoMul += M.rico;   // additive: +X% per wall bounce
    const mom = M.mom + 0.05 * (b.mods.bounce || 0);
    if (mom > 0) { b.speedMul = Math.min(2.5, b.speedMul * (1 + mom)); b.vel.setLength(b.baseSpeed * b.speedMul); }
    if (b.fus.lance) b.pierce++;
    if (b.fus.tesla) this.chain(cp, null, 1, b.dmg * 0.6, 0, b);
    // Echo: a bounce can split off a ghost copy (only full balls echo, so it never cascades)
    const echoL = b.mods.echo || 0;
    const tunnelWall = h.axis !== 2;   // the containment field doesn't count
    if (echoL && !b.mini && tunnelWall && Math.random() < (0.15 + 0.07 * echoL) * (b.fus.mirrorhall ? 2 : 1) && this.miniCount() < M.maxBalls * 2) {
      const d = b.vel.clone().normalize().applyAxisAngle(this.v2.set(0, 1, 0), (Math.random() - 0.5) * 0.5);
      this.spawn(b.pos.clone(), d, { mini: true, owner: b.owner, dmgAbs: (b.fus.reverb ? 1 : 0.65) * b.dmg, speedMul: 0.95, recipe: { mods: b.mods, fus: b.fus }, color: 0xc0a0ff });
    }
    // Quake: the bounce shakes the front wall
    const qL = b.mods.quake || 0;
    if (qL && tunnelWall && !b.mini) {
      const F = G.layers.front();
      if (F && !F.collapsed) {
        const alive = F.blocks.filter(x => !x.dead);
        for (let i = 0, n = qL >= 4 ? 2 : 1; i < n && alive.length; i++) {
          const t = alive.splice(Math.floor(Math.random() * alive.length), 1)[0];
          const amt = b.dmg * (0.05 + 0.02 * qL) * (b.fus.seismic ? 1.6 : 1);
          if (b.fus.aftershock) G.layers.explode(G.layers.blockPos(t, this.v3.set(0, 0, 0)).clone(), 0.9, amt, { src: 'Quake' });
          else G.layers.damage(t, amt, { src: 'Quake', show: false, pierce: !!b.fus.seismic });
        }
      }
    }
    const seekL = b.mods.seeker || 0;
    if (b.seek || b.fus.meteor || (seekL && Math.random() < Math.min(1, 0.3 + 0.14 * seekL))) this.seekFrom(b);
    this.spend(b);
  }

  seekFrom(b) {
    const G = this.G; const F = G.layers.front(); if (!F) return;
    let best = null, bd = Infinity;
    for (const blk of F.blocks) { if (blk.dead) continue; const d = this.v2.set(blk.cx, blk.mesh.position.y, F.z).distanceToSquared(b.pos); if (d < bd) { bd = d; best = blk; } }
    if (!best) return;
    this.v2.set(best.cx, best.mesh.position.y, F.z + best.half + b.r * 0.5).sub(b.pos);
    if (this.v2.lengthSq() < 0.01) return;
    b.vel.copy(this.v2.normalize().multiplyScalar(b.vel.length()));
    G.fx.sparks(b.pos, 0xff6ad5, 3, 2);
  }

  // Gravity wells bend a ball's path toward them (inverse-square, capped), keeping its speed: a pure curve.
  gravity(b, W, dt) {
    const sp = b.vel.length(); if (sp < 1e-3) return;
    let ax = 0, ay = 0, az = 0;
    for (let i = 0; i < W.length; i += 2) {
      const k = W[i], dx = k.cx - b.pos.x, dy = k.mesh.position.y - b.pos.y, dz = W[i + 1] - b.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz; if (d2 > 9 || d2 < 0.25) continue;   // range 3 m
      const f = 80 / Math.max(d2, 0.36) / Math.sqrt(d2);
      ax += dx * f; ay += dy * f; az += dz * f;
    }
    if (!ax && !ay && !az) return;
    b.vel.x += ax * dt; b.vel.y += ay * dt; b.vel.z += az * dt;
    b.vel.multiplyScalar(sp / b.vel.length());
  }

  // ------------------------------------------------------------ ball-ball caroms
  // Elastic collisions between live balls (mass ~ r^3). Speeds are exchanged along the contact normal,
  // so energy is conserved. Each carom charges both balls: +25% damage per carom (up to 4) on their next block.
  caroms() {
    const G = this.G, A = this.live || (this.live = []); A.length = 0;
    if (G.m.noCarom) return;
    for (const b of this.pool) if (b.alive && b.age > 0.12) A.push(b);
    const n = A.length; if (n < 2) return;
    const d = this.cv || (this.cv = new THREE.Vector3());
    for (let i = 0; i < n; i++) {
      const a = A[i];
      for (let j = i + 1; j < n; j++) {
        const b = A[j], rr = a.r + b.r;
        const dx = b.pos.x - a.pos.x; if (dx > rr || dx < -rr) continue;
        const dz = b.pos.z - a.pos.z; if (dz > rr || dz < -rr) continue;
        const dy = b.pos.y - a.pos.y; const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-10) continue;
        const dist = Math.sqrt(d2); d.set(dx / dist, dy / dist, dz / dist);
        const rel = (a.vel.x - b.vel.x) * d.x + (a.vel.y - b.vel.y) * d.y + (a.vel.z - b.vel.z) * d.z;
        if (rel <= 0) continue;   // already separating
        const ma = a.mass || a.r * a.r * a.r, mb = b.mass || b.r * b.r * b.r, J = 2 * rel / (ma + mb);
        a.vel.addScaledVector(d, -J * mb); b.vel.addScaledVector(d, J * ma);
        const push = (rr - dist) / 2 + 1e-4; a.pos.addScaledVector(d, -push); b.pos.addScaledVector(d, push);
        a.carom = Math.min(4, (a.carom || 0) + 1); b.carom = Math.min(4, (b.carom || 0) + 1);
        if (a.cue || b.cue) { const c = a.cue ? a : b, o = a.cue ? b : a; if (o.owner === 'player') G.events.cueHit(c); }
        a.sq = b.sq = 1; a.sqAxis = b.sqAxis = Math.abs(d.x) > Math.abs(d.z) ? 0 : 2;
        G.S.stats.caroms = (G.S.stats.caroms || 0) + 1;
        if (G.S.stats.caroms === 3 && G.started) G.ui.toast('CAROM! Balls that hit each other charge +25% damage for their next block');
        if (!G.noRender) { const p = this.tmpC || (this.tmpC = new THREE.Vector3()); p.copy(a.pos).addScaledVector(d, a.r); G.fx.sparks(p, 0xffffff, 4, 3); G.sfx.clack?.(rel); }
      }
    }
  }

  // ------------------------------------------------------------ damage & mod effects
  hit(b, blk, h) {
    const G = this.G, S = G.S, L = G.layers, M = G.m;
    const m = b.mods, f = b.fus;
    let crit = Math.random() * 100 < (M.crit + (G.events?.is('blackout') ? 30 : 0)) * (b.owner === 'turret' && !M.overseer ? 0.5 : 1);
    // Deadeye: the first block after each wall bounce always crits
    if (M.deadeye && b.owner === 'player' && b.wallHits > 0 && b.deadeyeAt !== b.wallHits) { crit = true; b.deadeyeAt = b.wallHits; }
    const armored = blk.boss || blk.type === 'armor';
    const rich = blk.type === 'ore' || blk.type === 'gold' || blk.type === 'keystone';
    const drillL = m.drill || 0;
    let dmg = b.dmg * b.ricoMul * G.comboMul() * (G.power.over > 0 ? 2 : 1) * (crit ? M.critMul : 1) * (rich ? 1 + 0.2 * drillL : 1) * (armored ? M.armorMul : 1) * (G.frenzy > 0 ? 1.25 : 1);
    if (b.carom) { dmg *= 1 + 0.25 * b.carom * (M.caromMul || 1); b.carom = 0; }
    if (f.meteor) b.dmg *= 1.08;
    let drillBonus = 0.25 * drillL; if (b.mini && f.prospector) drillBonus = drillBonus * 2 + 0.5;
    const midas = (m.midas || 0) * 0.04 * (f.goldrush ? 3 : 1);
    const cp = this.contactPoint(b, h.axis, h.sign, this.v1).clone();
    G.combo();
    b.blockHits++;
    G.sfx.hit(G.comboN, b.owner !== 'player'); if (crit) G.sfx.crit();
    G.fx.sparks(cp, crit ? 0xffffff : 0xffd9a0, crit ? 8 : 4, crit ? 7 : 4);
    this.ring(cp, h.axis, crit ? 0.9 : 0.55, crit ? 0xffffff : b.col.getHex());
    if (crit && dmg > blk.hp * 0.5) G.hitstop(0.03);
    const o = { src: b.owner === 'turret' ? 'Turrets' : b.cue ? 'Cue ball' : b.mini ? 'Mini balls' : undefined, pierce: !!m.pierce || b.rail, crit, drillBonus, midas, valueMul: 1 + 0.1 * (m.midas || 0), dir: b.vel, bank: b.wallHits > 0 };
    // frost applies before the damage so the opening hit already benefits
    if (m.frost) L.freeze(blk, 2 + 0.5 * m.frost, 1 + (0.2 + 0.1 * m.frost) * M.elemMul);
    let killed = L.damage(blk, dmg, o);
    if (f.pinball) b.ricoMul += M.rico;
    if (!killed && f.avalanche && blk.frozen > 0 && !blk.boss && blk.hp < blk.max * 0.3) { G.fx.sparks(cp, 0xdff4ff, 14, 6); L.destroy(blk, o); killed = true; }
    if (killed && b.wallHits > 0 && b.owner === 'player') { b.bankKills++; G.contractEvent('bank', b.bankKills); if (b.bankKills > (S.stats.bestBank || 0)) S.stats.bestBank = b.bankKills; }
    // Impact shock: splash to the four touching blocks
    if (M.splash > 0) for (const nb of L.neighbours(blk)) L.damage(nb, dmg * M.splash, { show: false, drillBonus });
    if (m.acid || (b.mini && f.plague)) L.corrode(blk, dmg * (1.5 + 0.5 * (m.acid || 1)) * M.elemMul, f.plague ? 2 : 1, !!f.corrosion);
    const chainL = m.chain || 0;
    if (chainL) this.chain(cp, blk, Math.min(1 + chainL, 6), dmg * (0.3 + 0.06 * chainL) * M.chainDmgMul, drillBonus, b);
    const blastL = m.blast || (b.mini && f.cluster ? 1 : 0);
    if (blastL) {
      const rad = (0.9 + 0.25 * blastL) * (f.singularity ? 2 : 1) * M.blastRadMul;
      L.explode(cp, rad, dmg * (0.4 + 0.1 * blastL) * M.elemMul, { freeze: !!f.permafrost, pull: !!f.singularity, drillBonus, midas: f.supernova ? 0.12 : 0 });
      if (f.storm) this.chain(cp, null, 3, dmg * 0.5, drillBonus, b);
    }
    if (b.split) {
      b.split = false;
      const n = Math.min((m.split || 1) + 1, 5);
      const mods = { ...m }; delete mods.split;
      const nrm = this.v2.set(0, 0, 0); nrm[AX[h.axis]] = h.sign;
      for (let i = 0; i < n; i++) {
        // fan out across the hemisphere facing away from the face that was hit
        const d = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
        if (d.dot(nrm) < 0.25) d.addScaledVector(nrm, 0.25 - d.dot(nrm) + 0.4).normalize();
        this.spawn(cp.clone().addScaledVector(nrm, 0.25), d, { mini: true, owner: b.owner, dmgAbs: 0.6 * b.dmg, speedMul: 0.85, recipe: { mods, fus: f }, color: b.col.getHex() });
      }
    }
    return killed;
  }

  chain(from, skip, n, dmg, drillBonus, b) {
    const G = this.G; const L = G.layers;
    const targets = L.blocksInRadius(from, 3.4).filter(x => x !== skip).slice(0, n);
    let a = from.clone();
    const shatter = b && b.fus.shatter;
    for (const t of targets) {
      const bp = L.blockPos(t, new THREE.Vector3()); bp.z += t.half;
      G.fx.bolt(a, bp); G.fx.sparks(bp, 0xbfefff, 3, 3);
      L.damage(t, dmg * (shatter && t.frozen > 0 ? 3 : 1), { chain: true, drillBonus });
      if (b && b.fus.venom && !t.dead && !t.acid) L.corrode(t, dmg * 1.2 * this.G.m.elemMul, 1, false);
      a = bp;
    }
    if (targets.length) G.sfx.zap();
  }
}
