// Ball physics: continuous (swept) collision with exact mirror reflection.
//
// Every frame each ball travels along a straight line. We find the earliest time of impact
// against every surface it could touch (world planes, solid boxes, blocks expanded by the ball
// radius), move it exactly to that contact, reflect the velocity about the surface normal
// (v' = v - 2(v.n)n, so the angle out equals the angle in), and keep going with the time left.
// A ball can bounce many times in one frame and can never tunnel through a block, however fast.
import * as THREE from 'three';
import { TUN, ARENA, MODS, fusionsOf } from './config.js';
import { sweepBox, sweepGrid } from './collide.js';
import { TRAIL_MAX, trailById, TRAILS } from './cosmetics.js';

// balls, halos, trails and impact rings are drawn by the FX batches (src/batch.js): one draw call each
// kind for every ball in play. A ball's quad is 2r across, squashed along the contact normal on impact.
const TRAIL_N = TRAIL_MAX;
const TC = new THREE.Color(), MC = new THREE.Color();
const FL = { chain: [0.75, 0.93, 1], frost: [0.75, 0.95, 1], pierce: [1, 1, 1], heavy: [0.55, 0.55, 0.6], echo: [0.75, 0.6, 1], seeker: [1, 0.42, 0.84], drill: [1, 0.7, 0.28], midas: [1, 0.85, 0.2] };
const MAX_ITER = 12;
const BIG = 1e4;

// Solid boxes that never move: the pit wall around the mouth doubles as the tunnel walls and roof.
const STATIC = [
  { box: [ARENA.minX - 2, -2, -BIG, -TUN.halfW, BIG, 0] },
  { box: [TUN.halfW, -2, -BIG, ARENA.maxX + 2, BIG, 0] },
  { box: [-TUN.halfW, TUN.h, -BIG, TUN.halfW, BIG, 0] },
];

export class Balls {
  constructor(G) {
    this.G = G; this.pool = []; this.fillerHits = 0;
    this.hit0 = { t: 0, axis: 0, sign: 0, blk: null, kind: '' };
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.v3 = new THREE.Vector3();
    for (let i = 0; i < 110; i++) this.addSlot();
    this.du = new THREE.Vector3(); this.dw = new THREE.Vector3(); this.dd = new THREE.Vector3();
  }
  // the pool starts at 110 balls and grows on demand up to 240 (late-game volleys, splits, echoes)
  addSlot() {
    // m is a plain transform (not in the scene): its position is the ball's position, events may set its scale
    const m = new THREE.Object3D();
    const hist = []; for (let k = 0; k < TRAIL_N; k++) hist.push(new THREE.Vector3());
    const slot = { m, hist, hn: 0, alive: false, pos: m.position, vel: new THREE.Vector3(), col: new THREE.Color(), ignore: new Set(), emit: 0 };
    this.pool.push(slot); return slot;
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
    b.burrowMax = b.burrow = o.orb ? 999 : 2 + (m.burrow || 0);
    b.orb = !!o.orb; if (b.orb) b.r *= 1.8;
    b.pos.copy(origin); b.vel.copy(dir).normalize().multiplyScalar(b.baseSpeed);
    b.col.setHex(o.color || this.colorFor(mods, fus));
    b.m.scale.setScalar(b.r);
    for (const h of b.hist) h.copy(origin); b.hn = 0;
    return b;
  }

  kill(b, fizzle) {
    if (b.orb && b.alive) this.G.drops.pullAll?.(1.2);
    if (fizzle) { this.G.fx.sparks(b.pos, b.col.getHex(), 5, 2.5); this.ring(b.pos, 1, 0.25, b.col.getHex()); }
    b.alive = false;
  }

  // ------------------------------------------------------------ swept collision
  // Earliest contact along p + v*s for s in [0, T]. ball may be null (aim ray). Rounded swept-sphere tests
  // (collide.js) give true face, edge and corner normals; the mine is walked as a voxel grid in substeps.
  sweep(p, v, T, r, ball) {
    const G = this.G; const best = this.hit0; best.t = Infinity; best.blk = null; best.kind = ''; best.inside = false; best.depth = 0; best.tg = null;
    const tmp = this.tmpHit || (this.tmpHit = {});
    const take = (h, kind) => { best.t = h.t; best.nx = h.nx; best.ny = h.ny; best.nz = h.nz; best.kind = kind; best.inside = h.inside; best.depth = h.depth || 0; };
    // world planes: [axis, limit, sign] - the ball must stay on the side the normal points to
    const planes = this.planes || (this.planes = [[1, 0, 1], [1, ARENA.h, -1], [0, ARENA.minX, 1], [0, ARENA.maxX, -1], [2, ARENA.maxZ, -1], [2, -BIG, 1]]);
    planes[5][1] = G.fieldZ ?? G.world.endZ ?? -BIG;  // containment field behind the front layers
    const P = [p.x, p.y, p.z], V = [v.x, v.y, v.z];
    for (const [a, lim, s] of planes) {
      const edge = lim + s * r;
      if (V[a] * s >= 0) continue;                 // moving away from this plane
      let t = (edge - P[a]) / V[a];
      if ((P[a] - edge) * s < 0) t = 0;            // already past it
      if (t >= 0 && t < best.t && t <= T) { best.t = t; best.nx = a === 0 ? s : 0; best.ny = a === 1 ? s : 0; best.nz = a === 2 ? s : 0; best.kind = 'wall'; best.inside = false; best.depth = 0; }
    }
    const lim = () => Math.min(T, best.t);
    for (const B of STATIC) if (sweepBox(p.x, p.y, p.z, v.x, v.y, v.z, lim(), r, B.box, tmp) && tmp.t < best.t) take(tmp, 'wall');
    if (p.z > -1 || p.z + v.z * T > -1) {
      const cb = this.cbox || (this.cbox = [0, 0, 0, 0, 0, 0]);
      for (const [x0, x1, z0, z1] of G.world.colliders) {
        cb[0] = x0; cb[1] = 0; cb[2] = z0; cb[3] = x1; cb[4] = 3.4; cb[5] = z1;
        if (sweepBox(p.x, p.y, p.z, v.x, v.y, v.z, lim(), r, cb, tmp) && tmp.t < best.t) take(tmp, 'wall');
      }
    }
    // the mine: a voxel grid, walked in short substeps so no speed can tunnel through it
    this.skipBall = ball;
    const gh = sweepGrid(p.x, p.y, p.z, v.x, v.y, v.z, lim(), r, G.layers.grid, this.gh || (this.gh = {}), this.skipFn || (this.skipFn = blk => !!this.skipBall && this.skipBall.ignore.has(blk)));
    if (gh && gh.t <= best.t) { take(gh, 'block'); best.blk = gh.item; }
    // event targets (the vault gremlin): moving boxes, swept like blocks
    const ev = G.events;
    if (ev && ev.targets.length) {
      const tb = this.tbox || (this.tbox = [0, 0, 0, 0, 0, 0]);
      for (const tg of ev.targets) {
        const h = tg.h; tb[0] = tg.x - h; tb[1] = tg.y - h; tb[2] = tg.z - h; tb[3] = tg.x + h; tb[4] = tg.y + h; tb[5] = tg.z + h;
        if (sweepBox(p.x, p.y, p.z, v.x, v.y, v.z, lim(), r, tb, tmp) && tmp.t < best.t) { take(tmp, 'target'); best.tg = tg; best.blk = null; }
      }
    }
    if (best.t > T) return null;
    // dominant axis of the normal, for cosmetics (impact rings, squash)
    const ax = Math.abs(best.nx), ay = Math.abs(best.ny), az = Math.abs(best.nz);
    best.axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    best.sign = (best.axis === 0 ? best.nx : best.axis === 1 ? best.ny : best.nz) >= 0 ? 1 : -1;
    return best;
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
    for (const L of this.G.layers.map.values()) for (const k of L.live) if (k.well && !k.dead && k.exp) W.push(k, k.cz);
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
          // overlapping (a block grew onto the ball): push out along the contact normal
          b.pos.x += h.nx * (h.depth + 1e-3); b.pos.y += h.ny * (h.depth + 1e-3); b.pos.z += h.nz * (h.depth + 1e-3);
        } else {
          b.pos.addScaledVector(b.vel, h.t);
          t -= h.t;
        }
        this.pushHist(b);
        this.resolve(b, h);
      }
      if (!b.alive) continue;
      this.pushHist(b, true);
      // squash on impact decays (drawn in draw())
      b.sq = Math.max(0, b.sq - dt * 10);
    }
    this.caroms();
  }

  pushHist(b, frame) {
    // history holds the frame positions plus every bounce point, so the trail bends exactly at contacts
    const H = b.hist; const last = H[(b.hn + TRAIL_N - 1) % TRAIL_N];
    if (!frame && last.distanceToSquared(b.pos) < 1e-6) return;
    H[b.hn % TRAIL_N].copy(b.pos); b.hn++;
  }
  // ------------------------------------------------------------ drawing (FX batches, render time only)
  draw(fx, rdt, t) {
    const F = fx.F, cut = fx.cut, add = fx.add, L = fx.lines;
    const stP = trailById(this.G.S.trail);
    const budget = fx.q();
    for (const b of this.pool) {
      if (!b.alive) continue;
      const p = b.pos, r = b.r, k = b.sq;
      // squash: flatten along the contact normal, bulge sideways (a camera-facing quad shows x and y)
      let sx = r, sy = r;
      if (k > 0) { sx = sy = r * (1 + 0.25 * k); if (b.sqAxis === 0) sx = r * (1 - 0.5 * k); else if (b.sqAxis === 1) sy = r * (1 - 0.5 * k); }
      const c = b.col;
      cut.push(p.x, p.y, p.z, 2 * sx, 2 * sy, 0, c.r, c.g, c.b, 1, F.ball);
      const ha = (0.2 + 0.25 * k) * (b.slug ? Math.min(1, b.age * 6) * 0.6 : 1) + 0.12 * (b.carom || 0);
      add.push(p.x, p.y, p.z, 4.8 * sx, 4.8 * sy, 0, c.r, c.g, c.b, ha, F.glow);
      this.drawTrail(b, b.owner === 'player' ? stP : TRAILS[0], L, t);
      if (!b.mini || Math.random() < 0.3) this.drawMods(b, fx, L, rdt, t, budget);
    }
  }
  // the cosmetic trail: history holds every frame position and bounce point, so it bends exactly at contacts
  drawTrail(b, st, L, t) {
    const n = Math.min(b.hn, TRAIL_N), len = Math.min(n, st.len);
    if (len < 2) return;
    const H = b.hist, base = b.hn - 1 + TRAIL_N * 4;
    let a = H[base % TRAIL_N];
    st.col(TC, 0.9, 0, b, t); let r0 = TC.r, g0 = TC.g, b0 = TC.b;
    for (let i = 1; i < len; i++) {
      const q = H[(base - i) % TRAIL_N];
      const f = Math.max(0, 1 - i / len) * 0.9;
      if (f > 0) st.col(TC, f, i, b, t); else TC.setRGB(0, 0, 0);
      L.seg(a.x, a.y, a.z, q.x, q.y, q.z, r0, g0, b0, TC.r, TC.g, TC.b);
      a = q; r0 = TC.r; g0 = TC.g; b0 = TC.b;
    }
  }
  // mod flavour on top of the cosmetic trail: lightning, frost, embers, drips, a white-hot pierce core...
  drawMods(b, fx, L, rdt, t, budget) {
    const m = b.mods; if (!m) return;
    const n = Math.min(b.hn, TRAIL_N); if (n < 3) return;
    const H = b.hist, base = b.hn - 1 + TRAIL_N * 4, r = b.r;
    const seg = Math.min(n, 9);
    // perpendicular frame from the newest trail direction
    const d = this.dd.copy(H[base % TRAIL_N]).sub(H[(base - 2) % TRAIL_N]); if (d.lengthSq() < 1e-8) d.copy(b.vel);
    d.normalize();
    const u = this.du.set(0, 1, 0).cross(d); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize();
    const w = this.dw.copy(d).cross(u);
    const line = (key, off, every, jitter, helix) => {
      const C = FL[key]; let px = 0, py = 0, pz = 0;
      for (let i = 0; i < seg; i++) {
        const q = H[(base - i) % TRAIL_N], f = (1 - i / seg) * 0.85;
        let ox = 0, oy = 0, oz = 0;
        if (off) { ox = u.x * off; oy = u.y * off; oz = u.z * off; }
        if (jitter && i) { const j1 = (Math.random() - 0.5) * jitter, j2 = (Math.random() - 0.5) * jitter; ox += u.x * j1 + w.x * j2; oy += u.y * j1 + w.y * j2; oz += u.z * j1 + w.z * j2; }
        if (helix) { const a = t * 18 + i * 1.1 + helix; const cs = Math.cos(a) * r * 1.3, sn = Math.sin(a) * r * 1.3; ox += u.x * cs + w.x * sn; oy += u.y * cs + w.y * sn; oz += u.z * cs + w.z * sn; }
        const x = q.x + ox, y = q.y + oy, z = q.z + oz;
        if (i && (!every || i % every)) { const fp = (1 - (i - 1) / seg) * 0.85; L.seg(px, py, pz, x, y, z, C[0] * fp, C[1] * fp, C[2] * fp, C[0] * f, C[1] * f, C[2] * f); }
        px = x; py = y; pz = z;
      }
    };
    const fl = 0.6 + 0.4 * Math.sin(t * 40 + b.age * 7);
    if (m.chain) { if (Math.random() < 0.7 * fl + 0.3) line('chain', 0, 0, r * 2.2); }
    if (m.pierce) line('pierce', 0, 0, 0);
    if (m.heavy) { line('heavy', r * 0.7, 0, 0); line('heavy', -r * 0.7, 0, 0); }
    if (m.frost) line('frost', r * 0.9 * Math.sin(t * 6), 2, 0);
    if (m.echo) line('echo', -r * 1.2, 3, 0);
    if (m.seeker) line('seeker', 0, 2, r * 0.8);
    if (m.drill) { line('drill', 0, 0, 0, 1e-3); line('drill', 0, 0, 0, Math.PI); }
    // particle flavour, rate-limited per ball and scaled by the FX budget
    b.emit += rdt * 22 * budget;
    if (b.emit < 1) return;
    b.emit -= 1; if (b.emit > 2) b.emit = 0;
    const p = H[(base - 1) % TRAIL_N];
    if (m.blast) fx.part({ frame: fx.F.mote, add: true, x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 1.5, vy: 0.5 + Math.random(), vz: (Math.random() - 0.5) * 1.5, grav: 4, drag: 1, life: 0.35 + Math.random() * 0.3, size: 0.07, col: MC.setHex(Math.random() < 0.5 ? 0xffa030 : 0xff5a10) });
    else if (m.frost && Math.random() < 0.6) fx.part({ frame: fx.F.mote, x: p.x + (Math.random() - 0.5) * r * 2, y: p.y, z: p.z, vy: -0.4, drag: 0.5, life: 0.5 + Math.random() * 0.4, size: 0.05, col: MC.setHex(0xdff4ff) });
    else if (m.acid && Math.random() < 0.6) fx.part({ frames: fx.F.blob, x: p.x, y: p.y - r * 0.5, z: p.z, vy: -0.5, grav: 10, bounce: -1, life: 0.9, size: 0.07, col: MC.setHex(0x9cff3a) });
    else if (m.midas && Math.random() < 0.4) fx.part({ frames: fx.F.glint, add: true, x: p.x + (Math.random() - 0.5) * r * 3, y: p.y + (Math.random() - 0.5) * r * 3, z: p.z, life: 0.35, size: 0.22, twinkle: 1, col: MC.setHex(0xffd84a) });
    else if (m.quake && Math.random() < 0.3) fx.part({ frame: fx.F.mote, x: p.x, y: p.y, z: p.z, vy: 0.2, grav: 8, bounce: 0.2, life: 0.6, size: 0.06, col: MC.setHex(0xd08a50) });
  }

  // mirror reflection about the contact normal: only the normal component flips, speed is kept
  reflect(b, h) {
    const v = b.vel, d = v.x * h.nx + v.y * h.ny + v.z * h.nz;
    if (d < 0) { v.x -= 2 * d * h.nx; v.y -= 2 * d * h.ny; v.z -= 2 * d * h.nz; }
    b.pos.x += h.nx * 1e-4; b.pos.y += h.ny * 1e-4; b.pos.z += h.nz * 1e-4;
    b.sq = 1; b.sqAxis = h.axis;
    b.burrow = b.burrowMax;
  }

  ring(p, axis, size, color) { this.G.fx.ring(p, axis, size, color); }   // flat on the struck surface (no-op headless)

  contactPoint(b, h, out) { return out.set(b.pos.x - h.nx * b.r, b.pos.y - h.ny * b.r, b.pos.z - h.nz * b.r); }

  resolve(b, h) {
    const G = this.G;
    if (h.kind === 'wall') {
      this.reflect(b, h);
      if (h.axis === 2 && h.sign > 0 && b.pos.z < (this.G.fieldZ ?? -BIG) + 1) this.G.world.fieldHit(b.pos);
      this.onWall(b, h); return;
    }
    if (h.kind === 'target') {
      h.tg.onHit(b);
      this.reflect(b, h); b.ignore.clear(); return;
    }
    const blk = h.blk;
    const killed = this.hit(b, blk, h);
    if (!b.alive) return;
    if (blk.void && !b.rail && !b.fus.voidwalk) {
      G.fx.sparks(b.pos, 0x9a7aff, 10, 3); G.sfx.fizzle?.(); this.kill(b, false); return;  // the void swallows the ball
    }
    if (blk.prism && !b.mini && !blk.dead) {
      const nrm = this.v2.set(h.nx, h.ny, h.nz);
      for (let i = 0; i < 2; i++) {
        const d = b.vel.clone().normalize(); const dn = d.dot(nrm); if (dn < 0) d.addScaledVector(nrm, -2 * dn);
        d.x += (Math.random() - 0.5) * 1.2; d.y += (Math.random() - 0.5) * 1.2; d.normalize();
        this.spawn(b.pos.clone().addScaledVector(nrm, 0.2), d, { mini: true, owner: b.owner, dmgAbs: 0.5 * b.dmg, speedMul: 0.9, recipe: { mods: b.mods, fus: b.fus }, color: 0xffffff });
      }
    }
    if (blk.bumper && !blk.dead) {
      this.reflect(b, h);
      b.speedMul = Math.min(2.5, b.speedMul * 1.25); b.vel.setLength(b.baseSpeed * b.speedMul);
      b.ricoMul += 0.35; G.sfx.bounce(b.wallHits + 3, false); G.fx.sparks(b.pos, 0xff4fa0, 6, 5);
      blk.wob = 1; return;                       // bumpers refund the bounce
    }
    if (blk.mirror && !blk.dead) {
      this.reflect(b, h);
      b.ricoMul += 0.25; G.sfx.mirror();
      return;                                    // mirrors refund the bounce
    }
    let pass = false;
    if (killed && blk.filler && b.burrow > 0) { b.burrow--; b.ignore.add(blk); return; }   // soft rock: the ball chews straight on
    if (b.rail) pass = true;
    else if (b.pierce > 0) { b.pierce--; pass = true; }
    else if (killed && Math.random() < G.m.overpen) { pass = true; G.fx.sparks(b.pos, 0xffffff, 4, 6); }
    if (pass) { b.ignore.add(blk); if (b.fus.voidwalk) this.seekFrom(b); return; }
    this.reflect(b, h);
    this.spend(b);
  }

  spend(b) { b.bounces--; if (b.bounces < 0) this.kill(b, true); }

  onWall(b, h) {
    const G = this.G, M = G.m;
    b.wallHits++;
    b.ignore.clear();
    const cp = this.contactPoint(b, h, this.v1);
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
        const alive = G.layers.exposed(F);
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
    for (const blk of F.blocks) { if (blk.dead || !blk.exp) continue; const d = this.v2.set(blk.cx, blk.cy, blk.cz).distanceToSquared(b.pos); if (d < bd) { bd = d; best = blk; } }
    if (!best) return;
    this.v2.set(best.cx, best.cy, best.cz).sub(b.pos);
    if (this.v2.lengthSq() < 0.01) return;
    b.vel.copy(this.v2.normalize().multiplyScalar(b.vel.length()));
    G.fx.sparks(b.pos, 0xff6ad5, 3, 2);
  }

  // Gravity wells bend a ball's path toward them (inverse-square, capped), keeping its speed: a pure curve.
  gravity(b, W, dt) {
    const sp = b.vel.length(); if (sp < 1e-3) return;
    let ax = 0, ay = 0, az = 0;
    for (let i = 0; i < W.length; i += 2) {
      const k = W[i], dx = k.cx - b.pos.x, dy = k.cy - b.pos.y, dz = W[i + 1] - b.pos.z;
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
    const cp = this.contactPoint(b, h, this.v1).clone();
    if (!blk.filler || ++this.fillerHits % 3 === 0) G.combo();   // chewing filler builds the combo slower than real veins
    b.blockHits++;
    G.sfx.hit(G.comboN, b.owner !== 'player'); if (crit) G.sfx.crit();
    G.fx.sparks(cp, crit ? 0xffffff : 0xffd9a0, crit ? 8 : 4, crit ? 7 : 4);
    this.ring(cp, h.axis, crit ? 0.9 : 0.55, crit ? 0xffffff : b.col.getHex());
    if (crit && dmg > blk.hp * 0.5) G.fx.punch(0.03);   // rate-limited hit-stop (none headless)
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
      const nrm = this.v2.set(h.nx, h.ny, h.nz);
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
