// Block layers inside the Bore: generation, damage and status effects, gravity, chain reactions,
// Warden boss layers and collapse.
import * as THREE from 'three';
import { TUN, BLOCKS, BLOCK_HALF, layerZ, blockScale, wardenScale, wallHump, valueScale, stratumOf, isBossLayer, wardenOf, AFFIXES, AFFIX_IDS, deepCycle } from './config.js';
import { blockXp } from './meta.js';
import { blockTex, blockGlow, blockMaterial } from './ps1.js';
import { MineRender } from './mine.js';

const BOSS_GEO = new THREE.BoxGeometry(1.98, 1.98, 1.98);
const ACCENT = { stone: 0x9a8e80, ore: 0xff9a2e, crystal: 0x6fe3ff, armor: 0xc9d0d6, tnt: 0xf2e0c0, capsule: 0xfff2a0, lucky: 0x7cff6a, keystone: 0xc8a0ff,
  gold: 0xffd700, mirror: 0xe8f6ff, magma: 0xffb020, ward: 0x9fe8c0, relic: 0xf0e0c0, warden: 0xff3a2a,
  bumper: 0xffe0f0, prism: 0xffffff, vault: 0xffd700, spore: 0xb8ff6a, void: 0xc8a0ff, well: 0x9a7aff, rift: 0xc07aff, ember: 0xff7a2a, dirt: 0x8a6a4a, gravel: 0x9a9080, rubble: 0x8a8074 };
const BASE = { ore: 0x6e6155, crystal: 0x3e6b7a, armor: 0x55606a, tnt: 0x8a2a1a, capsule: 0xb08a20, lucky: 0x1e3a22, keystone: 0x4a3e66,
  gold: 0x7a6230, mirror: 0x8aa0b4, magma: 0x5a1a0a, ward: 0x2f5a48, relic: 0x6a5a48, warden: 0x2a1a1a,
  bumper: 0xd02a78, prism: 0x7aa8c8, vault: 0x4a4038, spore: 0x4a6a2a, void: 0x120a1e, well: 0x1a1230, rift: 0x1a1030, ember: 0x3a1408 };
// constant self-light per type (mirrors glint, bumpers glow...): the per-instance emissive rests here
const BASE_E = { rift: 0x1a0830, ember: 0x2a0a00, mirror: 0x101820, bumper: 0x30081a, well: 0x1a0a3a, void: 0x14082a, prism: 0x102028 };
export const DROP_COLOR = { scrap: 0xb0a490, ore: 0xff9a2e, crystal: 0x6fe3ff, gold: 0xffd700, relic: 0xff6af0 };
const RARE = ['gold', 'relic', 'lucky', 'capsule', 'crystal', 'keystone'];
const FILLER = ['dirt', 'gravel', 'rubble'];
const R = TUN.rows, C = TUN.cols, D = TUN.depth;
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];   // [dc, drow, dk]

function pick(w, r) { let t = 0; for (const k in w) t += w[k]; let x = r * t; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return 'stone'; }
const TC = new THREE.Color(), TC2 = new THREE.Color();
const fillerCache = new Map();
// filler colours come from the stratum: dirt warmer and darker, gravel greyer, loose rock the tunnel's own rock
function fillerBase(type, st) {
  const key = type + st.stone + '|' + st.rock; if (fillerCache.has(key)) return fillerCache.get(key);
  TC.setHex(st.stone);
  if (type === 'dirt') TC.lerp(TC2.setHex(0x5a4030), 0.4).multiplyScalar(0.78);
  else if (type === 'gravel') TC.lerp(TC2.setHex(0x707070), 0.3).multiplyScalar(0.86);
  else TC.lerp(TC2.setHex(st.rock), 0.5).multiplyScalar(0.95);
  const h = TC.getHex(); fillerCache.set(key, h); return h;
}

class Layer {
  constructor(G, n) {
    this.G = G; this.n = n; this.z = layerZ(n);     // z of the front slice centre; slice k sits at z - k
    this.cells = new Array(R * C * D).fill(null);
    this.blocks = [];
    this.live = new Set();                         // blocks animating or ticking status effects
    this.collapsed = false; this.boss = null;
    const st = stratumOf(n), S = G.S;
    const w = { ...st.w };
    if (deepCycle(n) > 0) w.well = (w.well || 0) + 3;   // deep cycles mix in gravity wells everywhere
    const M = G.m;
    for (const k of RARE) if (w[k]) w[k] *= M.rareMul;
    if (w.capsule) w.capsule *= M.capsuleMul;
    if (w.lucky) w.lucky *= M.capsuleMul;
    if (w.relic) w.relic *= M.fossilMul;
    if (M.riftW) w.rift = M.riftW; if (M.emberW) w.ember = M.emberW;   // prestige block types (Reforge chart, Ember Forge)
    let seed = (n * 7919 + 13 + S.resets * 104729 + (S.asc?.n || 0) * 7) % 2147483647; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    this.rng = r;
    const boss = isBossLayer(n);
    // Rich vein event: some layers are loaded with ore, crystal and gold
    this.rich = !boss && n > 2 && r() < 0.14;
    if (this.rich) { w.ore = (w.ore || 0) * 2.5; w.crystal = (w.crystal || 4) * 2.5; w.gold = (w.gold || 1) * 4; w.stone *= 0.6; }
    // elite wall affix (never on Warden or rich layers)
    this.affix = !boss && !this.rich && n >= 6 && r() < 0.2 * (M.affixMul || 1) ? AFFIX_IDS[Math.floor(r() * AFFIX_IDS.length)] : null;
    this.ax = this.affix ? AFFIXES[this.affix] : null;
    if (this.ax && this.ax.w) for (const k in this.ax.w) w[k] = (w[k] || 1) * this.ax.w[k];
    if (boss) {
      w.armor = (w.armor || 0) * 2.5;
      const WV = wardenOf(n); if (WV.shell !== 'armor') w[WV.shell] = (w[WV.shell] || 0) + 22;
      const def = BLOCKS.warden;
      const mesh = new THREE.Mesh(BOSS_GEO, blockMaterial(blockTex('warden', WV.base || BASE.warden, WV.accent || ACCENT.warden), blockGlow('warden', WV.base || BASE.warden, WV.accent || ACCENT.warden), 0.9));
      const cx = 0, cy = 3, cz = this.z - 0.5;
      mesh.position.set(cx, cy, cz); G.scene.add(mesh);
      // a player's very first Warden is a gentler fight (8-12 minutes in, not a wall)
      const hp = def.hp * wardenScale(n) * G.m.hpMul * (WV.hpMul || 1) * (!S.wardensEver.length && !S.resets ? 0.4 : 1);
      const b = this.boss = { type: 'warden', hp, max: hp, r: 2, c: 3, k: 0, cx, cy, cz, half: 1.0, mesh, layer: this, flash: 0, dead: false, anchored: true, boss: true, phase: 0, lastHit: 0, wob: 0, wobDir: new THREE.Vector3(), frozen: 0, frostMul: 1, acid: null, exp: true, slot: -1, ec: 0, baseE: 0, bri: 1 };
      mesh.userData.block = b;
      for (const [rr, cc, kk] of [[2, 3, 0], [2, 4, 0], [3, 3, 0], [3, 4, 0], [2, 3, 1], [2, 4, 1], [3, 3, 1], [3, 4, 1]]) this.cells[this.idx(rr, cc, kk)] = b;
      this.blocks.push(b); this.live.add(b);
    }
    // Veins: a few 3D blobs of valuable rock run through each layer; everything else is filler.
    const veins = [], nv = (this.rich ? 5 : 3) + Math.floor(r() * 2);
    for (let i = 0; i < nv; i++) veins.push([r() * C, r() * R, r() * D * 1.6 - 0.3, (this.rich ? 1.6 : 1.2) + r() * 1.1]);
    const veinAt = (row, c, k) => { let v = 0; for (const [vc, vr, vk, rad] of veins) { const d = Math.hypot(c + 0.5 - vc, row + 0.5 - vr, (k - vk) * 1.3); v = Math.max(v, 1 - d / rad); } return v; };
    const fphase = r() * 6.28;
    const keyAt = n >= 3 && !boss ? [1 + Math.floor(r() * 4), Math.floor(r() * C), 0] : null;
    for (let k = 0; k < D; k++) for (let row = 0; row < R; row++) for (let c = 0; c < C; c++) {
      if (this.cells[this.idx(row, c, k)]) continue;
      const v = veinAt(row, c, k);
      // the face slice always shows some veins, so every new wall has something worth aiming at
      const pv = (boss ? 0.55 : 0.1) + 0.8 * v + (k === 0 ? 0.08 : 0) + (M.veinAdd || 0);
      let type;
      if (r() < pv) { type = pick(w, r()); if (type === 'stone' && r() < 0.35) type = 'rubble'; }
      else {
        const f = Math.sin(c * 0.8 + fphase) + Math.cos(row * 1.1 + k * 0.9 + fphase * 0.7) + (r() - 0.5) * 0.9;
        type = f > 0.7 ? 'dirt' : f < -0.6 ? 'rubble' : 'gravel';
        if (row === 0 && r() < 0.4) type = 'gravel';
      }
      if (keyAt && keyAt[0] === row && keyAt[1] === c && keyAt[2] === k) type = 'keystone';
      if (n <= 2 && (type === 'armor' || type === 'relic')) type = 'stone';
      this.add(type, row, c, k, null, true);
    }
    this.total = this.blocks.length; this.alive = this.total;
    // valuable blocks (not filler): the HUD's wall integrity and collapse count these and filler alike
    for (const b of this.blocks) this.G.layers.refreshExp(b);
  }
  idx(row, c, k) { return (k * R + row) * C + c; }
  add(type, row, c, k = 0, fallFrom, init) {
    const st = stratumOf(this.n);
    const def = BLOCKS[type];
    const base = type === 'stone' ? st.stone : def.filler ? fillerBase(type, st) : BASE[type];
    const vr = (row * 7 + c * 3 + k * 5 + this.n) & 7;   // rock pattern variant so a wall never visibly repeats
    const x = -TUN.halfW + 0.5 + c, y = 0.5 + row, z = this.z - k;
    const hp = def.hp * blockScale(this.n) * this.G.m.hpMul * (this.ax?.hp || 1);
    let baseE = BASE_E[type] || 0;
    if (this.ax && !baseE && !def.filler) { TC.setHex(this.ax.color).multiplyScalar(0.13); baseE = TC.getHex(); }
    const b = { type, hp, max: hp, r: row, c, k, cx: x, cy: y, cz: z, half: BLOCK_HALF, layer: this, flash: 0, dead: false, filler: !!def.filler,
      mirror: !!def.mirror, ward: !!def.ward, regrow: !!def.regrow, bumper: !!def.bumper, prism: !!def.prism, void: !!def.void, well: !!def.well, lastHit: 0, wob: 0, wobDir: new THREE.Vector3(),
      frozen: 0, frostMul: 1, acid: null, vr, bri: type === 'stone' ? 0.84 : def.filler ? 0.8 : 1, baseE, ec: baseE, exp: false, slot: -1, dy: 0,
      g: this.G.layers.render.group(type, base, ACCENT[type]) };
    if (fallFrom != null) { b.dy = fallFrom - y; this.live.add(b); }
    if (b.regrow || b.well) this.live.add(b);
    this.cells[this.idx(row, c, k)] = b;
    this.blocks.push(b);
    if (!init) this.G.layers.refreshExp(b);
    return b;
  }
  at(row, c, k = 0) { if (row < 0 || row >= R || c < 0 || c >= C || k < 0 || k >= D) return null; return this.cells[this.idx(row, c, k)]; }
  remove(b) {
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === b) this.cells[i] = null;
    const i = this.blocks.indexOf(b); if (i >= 0) { this.blocks[i] = this.blocks[this.blocks.length - 1]; this.blocks.pop(); }
    this.live.delete(b);
    this.alive--;
  }
  update(dt, t) {
    const render = this.G.layers.render;
    for (const b of this.live) {
      if (b.dead) { this.live.delete(b); continue; }
      let busy = false;
      if (b.dy) { b.vy = (b.vy || 0) + 30 * dt; b.dy = Math.max(0, b.dy - b.vy * dt); if (!b.dy) { b.vy = 0; b.wob = Math.max(b.wob, 0.5); b.wobDir.set(0, -1, 0); } busy = true; }
      if (b.wob > 0) { b.wob = Math.max(0, b.wob - dt * 7); busy = true; }
      if (b.pop) { b.pop = Math.min(1, b.pop + dt * 6); if (b.pop >= 1) b.pop = 0; busy = true; }
      if (b.frozen > 0) { b.frozen -= dt; busy = true; }
      if (b.acid) {
        b.acid.t -= dt;
        this.G.layers.damage(b, b.acid.dps * dt, { show: false, acid: true, drillBonus: b.acid.corr ? 1 : 0 });
        if (b.dead) continue;
        if (b.acid.t <= 0) b.acid = null;
        busy = true;
      }
      if (b.regrow) { if (b.hp < b.max && t - b.lastHit > 2.5) b.hp = Math.min(b.max, b.hp + b.max * 0.1 * dt); busy = b.exp; }
      if (b.well) busy = b.exp;
      if (b.boss) { this.G.layers.bossTick(b, dt, t); busy = true; }
      let e = b.baseE;
      if (b.flash > 0) { b.flash -= dt; e = 0x7a6040; busy = true; }
      else if (b.frozen > 0) e = 0x103a5a;
      else if (b.acid) e = (t * 8 | 0) % 2 ? 0x1a4a08 : 0x0a2a04;
      else if (b.boss && b.shield > 0) e = (t * 10 | 0) % 2 ? 0x2a4aff : 0x1a2a9a;
      else if (b.boss) e = (Math.sin(t * 4) > 0.6) ? 0x3a0804 : 0x000000;
      else if (b.regrow) e = 0x2a0800 + ((Math.sin(t * 3 + b.c) * 0.5 + 0.5) * 24 | 0) * 0x10000;
      if (b.boss) {
        const m = b.mesh;
        if (b.ec !== e) { b.ec = e; m.material.emissive.setHex(e); }
        if (b.wob > 0) { const k = b.wob * b.wob; m.position.set(b.cx + b.wobDir.x * 0.1 * k, b.cy, b.cz + b.wobDir.z * 0.1 * k); m.scale.setScalar(1 + 0.12 * k); }
        else if (m.scale.x !== 1) { m.scale.setScalar(1); m.position.set(b.cx, b.cy, b.cz); }
        continue;
      }
      b.ec = e;
      render.write(b);
      if (!busy) this.live.delete(b);
    }
  }
  tint(b) { if (b.boss) { const f = Math.max(0, Math.min(1, b.hp / b.max)), c = 0.72 + 0.28 * f; b.mesh.material.color.setRGB(c, c, c); b.mesh.material.userData.dmg.value = 1 - f; } else this.G.layers.render.write(b); }
  dispose() {
    const render = this.G.layers.render;
    for (const b of this.blocks) { if (b.boss) { this.G.scene.remove(b.mesh); b.mesh.material.dispose(); } else render.hide(b); }
    this.blocks.length = 0; this.live.clear();
  }
}

export class Layers {
  constructor(G) {
    this.G = G; this.map = new Map(); this.pending = []; this.tmp = new THREE.Vector3(); this.t = 0;
    this.render = new MineRender(G.scene);
    this.stamp = 0; this.qbox = [0, 0, 0, 0, 0, 0]; this.qc = [0, 0, 0];
    // grid adapter for collide.js
    this.grid = { query: (x0, y0, z0, x1, y1, z1, visit) => this.query(x0, y0, z0, x1, y1, z1, visit) };
  }
  ensure() {
    const S = this.G.S;
    for (let n = S.layer; n <= S.layer + TUN.ahead; n++) if (!this.map.has(n)) {
      const L = new Layer(this.G, n); this.map.set(n, L);
      // the layer in front may have holes reaching our front slice (and vice versa)
      const P = this.map.get(n - 1); if (P) for (const b of P.blocks) if (b.k === D - 1 && !b.dead) this.refreshExp(b);
    }
    for (const [n, L] of this.map) if (n < S.layer - 1 || (L.collapsed && L.alive === 0)) { L.dispose(); this.map.delete(n); }
    this.G.world.ensureSegments(S.layer + TUN.ahead);
  }
  reset() { for (const L of this.map.values()) L.dispose(); this.map.clear(); this.pending.length = 0; }
  // Save the dug state of the loaded walls (front and the ones behind it) compactly: per layer a base64
  // bitset of emptied cells, damaged blocks as [cell, hp%] and the Warden's hp% and phase. 'sd' ties it to
  // this run's wall seed, so a stale entry is ignored after any reset.
  seedKey() { const S = this.G.S; return S.resets + '.' + (S.asc?.n || 0); }
  snapshot() {
    const out = [], sd = this.seedKey();
    for (const [n, L] of this.map) {
      if (n < this.G.S.layer || L.collapsed) continue;
      const bits = new Uint8Array(Math.ceil(L.cells.length / 8)), h = []; let any = false;
      for (let i = 0; i < L.cells.length; i++) {
        const b = L.cells[i];
        if (!b || b.dead) { bits[i >> 3] |= 1 << (i & 7); any = true; }
        else if (!b.boss && b.hp < b.max) { const p = Math.max(1, Math.min(99, Math.round(b.hp / b.max * 100))); if (p < 99) { h.push(i, p); any = true; } }
      }
      const e = { n, sd, g: btoa(String.fromCharCode(...bits)) };
      if (h.length) e.h = h;
      if (L.boss && !L.boss.dead && (L.boss.hp < L.boss.max || L.boss.phase)) { e.w = [Math.round(L.boss.hp / L.boss.max * 1000), L.boss.phase]; any = true; }
      if (any) out.push(e);
    }
    return out.length ? out : null;
  }
  restore(list) {
    if (!Array.isArray(list)) return 0;
    const sd = this.seedKey(); let gone = 0;
    for (const e of list) {
      const L = e && this.map.get(e.n);
      if (!L || e.sd !== sd || L.collapsed || typeof e.g !== 'string') continue;
      let bits; try { bits = atob(e.g); } catch (err) { continue; }
      const kill = [];
      for (let i = 0; i < L.cells.length; i++) if ((bits.charCodeAt(i >> 3) >> (i & 7)) & 1) { const b = L.cells[i]; if (b && !b.dead && !b.boss && !kill.includes(b)) kill.push(b); }
      for (const b of kill) { b.dead = true; L.remove(b); this.render.hide(b); gone++; }
      const h = Array.isArray(e.h) ? e.h : [];
      for (let j = 0; j + 1 < h.length; j += 2) { const b = L.cells[h[j]]; if (b && !b.dead && !b.boss) { b.hp = b.max * Math.max(0.01, Math.min(1, h[j + 1] / 100)); L.tint(b); } }
      const B = L.boss;
      if (B && !B.dead && Array.isArray(e.w)) { B.hp = B.max * Math.max(0.001, Math.min(1, (+e.w[0] || 1000) / 1000)); B.phase = Math.max(0, Math.min(2, e.w[1] | 0)); L.tint(B); }
    }
    if (gone) for (const L of this.map.values()) for (const b of L.blocks) this.refreshExp(b);
    return gone;
  }
  front() { return this.map.get(this.G.S.layer); }
  boss() { const F = this.front(); return F && F.boss && !F.boss.dead ? F.boss : null; }
  near(z, pad) { const out = []; for (const L of this.map.values()) if (z < L.z + 0.5 + pad && z > L.z - D + 0.5 - pad) out.push(L); return out; }
  // live blocks a ball or the player can actually see (open on at least one side)
  exposed(L) { const out = []; if (L) for (const b of L.blocks) if (!b.dead && b.exp) out.push(b); return out; }

  // ------------------------------------------------------------ the voxel grid
  // global slice index zi: layer n slice k is zi = (n-1)*D + k, centred at z = firstZ - zi
  cellAt(c, row, zi) {
    if (zi < 0) return null;
    const n = Math.floor(zi / D) + 1, L = this.map.get(n); if (!L) return null;
    return L.cells[((zi - (n - 1) * D) * R + row) * C + c];
  }
  // is this cell solid rock? Outside the tunnel is wall; unloaded layers ahead are solid, behind are dug
  solid(c, row, zi) {
    if (c < 0 || c >= C || row < 0 || row >= R) return true;
    if (zi < 0) return false;
    const n = Math.floor(zi / D) + 1, L = this.map.get(n);
    if (!L) return n >= this.G.S.layer;
    const b = L.cells[((zi - (n - 1) * D) * R + row) * C + c];
    return !!b && !b.dead;
  }
  ziOf(b) { return (b.layer.n - 1) * D + b.k; }
  refreshExp(b) {
    if (b.dead || b.boss) return;
    const zi = this.ziOf(b); let open = false;
    for (const [dc, dr, dk] of DIRS) if (!this.solid(b.c + dc, b.r + dr, zi + dk)) { open = true; break; }
    if (open !== b.exp) { b.exp = open; if (open) { this.render.show(b); if (b.regrow || b.well) b.layer.live.add(b); } else this.render.hide(b); }
  }
  // visit(box, block, centre) for every live block overlapping the box (each block once)
  query(x0, y0, z0, x1, y1, z1, visit) {
    const c0 = Math.max(0, Math.floor(x0 + TUN.halfW)), c1 = Math.min(C - 1, Math.floor(x1 + TUN.halfW));
    const r0 = Math.max(0, Math.floor(y0)), r1 = Math.min(R - 1, Math.floor(y1));
    if (c0 > c1 || r0 > r1) return;
    const zi0 = Math.max(0, Math.floor(TUN.firstZ - z1 + 0.5)), zi1 = Math.floor(TUN.firstZ - z0 + 0.5);
    if (zi1 < zi0) return;
    const st = ++this.stamp, box = this.qbox, ctr = this.qc;
    for (let zi = zi0; zi <= zi1; zi++) {
      const n = Math.floor(zi / D) + 1, L = this.map.get(n); if (!L) continue;
      const base = (zi - (n - 1) * D) * R;
      for (let row = r0; row <= r1; row++) for (let c = c0; c <= c1; c++) {
        const b = L.cells[(base + row) * C + c];
        if (!b || b.dead || b._q === st) continue;
        b._q = st;
        const h = b.half;
        box[0] = b.cx - h; box[1] = b.cy - h; box[2] = b.cz - h; box[3] = b.cx + h; box[4] = b.cy + h; box[5] = b.cz + h;
        ctr[0] = b.cx; ctr[1] = b.cy; ctr[2] = b.cz;
        visit(box, b, ctr);
      }
    }
  }

  blockPos(b, v = this.tmp) { return v.set(b.cx, b.cy, b.cz); }

  blocksInRadius(p, rad) {
    const out = [];
    this.query(p.x - rad, p.y - rad, p.z - rad, p.x + rad, p.y + rad, p.z + rad, (box, b) => {
      const dx = b.cx - p.x, dy = b.cy - p.y, dz = b.cz - p.z;
      const d2 = dx * dx + dy * dy + dz * dz; if (d2 < (rad + b.half - 0.5) ** 2) out.push([d2, b]);
    });
    out.sort((a, b) => a[0] - b[0]);
    return out.map(e => e[1]);
  }

  neighbours(b) {
    const out = [];
    if (b.boss) {
      for (const L of [b.layer]) for (let k = 0; k < 3; k++) for (let row = 1; row <= 4; row++) for (let c = 2; c <= 5; c++) { const n = L.at(row, c, k); if (n && n !== b && !n.dead && !out.includes(n)) out.push(n); }
      return out;
    }
    const zi = this.ziOf(b);
    for (const [dc, dr, dk] of DIRS) { const n = this.cellAt(b.c + dc, b.r + dr, zi + dk); if (n && n !== b && !n.dead && !out.includes(n)) out.push(n); }
    return out;
  }
  warded(b) { for (const n of this.neighbours(b)) if (n.ward) return true; return false; }

  freeze(b, time, mul) { if (b.dead) return; b.frozen = Math.max(b.frozen, time); b.frostMul = mul; b.layer.live.add(b); }
  corrode(b, total, spread, corr) { if (b.dead) return; b.acid = { dps: total / 3, t: 3, spread, corr }; b.layer.live.add(b); }

  // Apply damage. Returns true if destroyed.
  damage(b, amount, o = {}) {
    if (!b || b.dead) return false;
    const G = this.G; const def = BLOCKS[b.type];
    if (b.boss && b.layer.n !== this.G.S.layer) return false;   // a Warden sealed behind the front wall can't be hurt yet
    if (b.boss && b.shield > 0) { if (o.show !== false) G.fx.number(this.blockPos(b, new THREE.Vector3()), 0, false, false, b, 'SHIELD'); return false; }
    if (def.armor && !o.pierce && !o.blast && !o.acid) amount *= b.boss ? 0.5 : 0.25;
    if (b.boss) amount *= G.m.wardenDmg;
    if (!b.ward && !b.filler && this.warded(b)) amount *= 0.5;
    if (b.frozen > 0) amount *= b.frostMul;
    // damage meter: which source did the work (decays in main.tick)
    const src = o.src || (o.quake ? 'Tremor' : o.acid ? 'Acid' : o.tnt ? 'TNT' : o.blast ? 'Blast' : o.chain ? 'Chain lightning' : o.show === false ? 'Impact splash' : 'Direct hits');
    const ds = G.dmgSrc; ds[src] = (ds[src] || 0) + Math.min(amount, Math.max(0, b.hp));
    b.hp -= amount; b.lastHit = this.t;
    if (!o.acid) {
      b.flash = 0.06; b.wob = Math.min(1, b.wob + (b.boss ? 0.25 : 0.8));
      if (o.dir) b.wobDir.copy(o.dir).normalize(); else b.wobDir.set(0, 0, -1);
      b.layer.live.add(b);
    }
    b.layer.tint(b);
    // filler is chewed in bulk: no number per pebble unless it crits
    if (o.show !== false && (!b.filler || o.crit)) G.fx.number(this.blockPos(b, new THREE.Vector3()), amount, o.crit, o.bank, b);
    if (b.boss) { if (!o.acid && !G.noRender) G.sfx.bossHit?.(Math.max(0, b.hp / b.max)); this.bossPhase(b); }
    if (b.hp <= 0) { this.destroy(b, o); return true; }
    G.fx.hitMat?.(b, o);
    return false;
  }

  // Per-variant boss behaviour: regen, immune shield, blizzard, spore healing.
  bossTick(b, dt, t) {
    const G = this.G, W = wardenOf(b.layer.n);
    let regen = t - b.lastHit > 3 ? 0.006 * (W.regen || 1) * this.G.m.wardenRegen * (!this.G.S.wardensEver.length && !this.G.S.resets ? 0.5 : 1) : 0;
    if (W.spore) { const pods = this.neighbours(b).filter(n => n.type === 'spore').length + b.layer.blocks.filter(n => !n.dead && n.type === 'spore').length * 0.1; regen += 0.004 * pods; }
    if (regen && b.hp < b.max) b.hp = Math.min(b.max, b.hp + b.max * regen * dt);
    b.bt = (b.bt || 0) + dt;
    if (W.shield) {
      if (b.shield > 0) b.shield -= dt;
      else if (b.bt > 9) { b.bt = 0; b.shield = 2.5; G.fx.toast('SHIELD UP: hold fire'); G.sfx.mirror?.(); }
    }
    if (W.blizzard && b.bt > 7) {
      b.bt = 0; G.fx.toast('BLIZZARD: balls slowed'); G.shake(0.3);
      for (const ball of G.balls.pool) if (ball.alive) { ball.speedMul = Math.max(0.4, ball.speedMul * 0.5); ball.vel.setLength(ball.baseSpeed * ball.speedMul); }
      G.fx.sparks(this.blockPos(b, new THREE.Vector3()), 0xdff4ff, 40, 9);
    }
  }

  // At 66% and 33% the Warden rebuilds a shell in empty cells around it.
  bossPhase(b) {
    const ph = b.hp < b.max * 0.33 ? 2 : b.hp < b.max * 0.66 ? 1 : 0;
    if (ph <= b.phase || b.hp <= 0) return;
    const G = this.G, L = b.layer;
    // a player's very first Warden is gentler: one shell rebuild (at 33%) of 4 blocks
    const first = !G.S.wardensEver.length && !G.S.resets;
    if (first && ph === 1) { b.phase = 1; return; }
    b.phase = ph;
    G.hitstop(0.1); G.fovKick?.(5); G.fx.screenFlash = Math.max(G.fx.screenFlash || 0, 0.3); G.buzz?.([30, 20, 50]);   // a phase break lands like a hit on the Warden itself
    const W = wardenOf(L.n);
    G.fx.toast(`THE ${W.name.toUpperCase()} REBUILDS ITS SHELL`); G.sfx.collapse(); G.shake(0.5);
    let made = 0;
    const cap = first ? 4 : 8;
    for (let k = 0; k < 2 && made < cap; k++) for (let row = 0; row < R && made < cap; row++) for (let c = 2; c <= 5 && made < cap; c++) {
      if (L.at(row, c, k)) continue;
      const type = W.ward && made % 3 === 2 ? 'ward' : W.shell;
      L.add(type, row, c, k, TUN.h + 1 + Math.random() * 2); L.alive++; L.total++; made++;
    }
  }

  destroy(b, o = {}) {
    if (b.dead) return; b.dead = true;
    const G = this.G, S = G.S; const L = b.layer; const p = this.blockPos(b, new THREE.Vector3());
    const zi = b.boss ? 0 : this.ziOf(b);
    L.remove(b);
    if (b.boss) { G.scene.remove(b.mesh); b.mesh.material.dispose(); } else this.render.hide(b);
    // carve: whatever was behind this block is now open to the tunnel
    if (b.boss) { for (const n of this.neighbours(b)) this.refreshExp(n); }
    else for (const [dc, dr, dk] of DIRS) { const n = this.cellAt(b.c + dc, b.r + dr, zi + dk); if (n && !n.exp) this.refreshExp(n); }
    const def = BLOCKS[b.type];
    const st = stratumOf(L.n);
    const col = b.type === 'stone' ? st.stone : b.filler ? fillerBase(b.type, st) : BASE[b.type];
    if (b.filler) {
      S.stats.filler = (S.stats.filler || 0) + 1;
      G.fx.debris(p, col, o.quiet ? 1 : 4, 0.7);
      G.fx.breakMat?.(b, p, o);
      G.works?.onBreak(b, p, o);
      if (!o.quiet) G.sfx.brk(true);
      G.gainXp(blockXp(def.hp, L.n) * 0.5);
      if (def.drop && Math.random() < (def.dropChance ?? 1) * (o.collapse ? 0.5 : 1)) {
        let count = 1; if (G.events?.is('rush')) count *= 2;
        G.drops.spawn(def.drop[0], count, valueScale(L.n) * (o.valueMul || 1) * (G.power.gold > 0 ? 3 : 1), p);
      }
      if (!o.collapse && G.m.seamChance && Math.random() < G.m.seamChance) this.pending.push({ t: 0.05, fn: () => this.explode(p, 1.4, 6 * blockScale(L.n) * G.m.hpMul, { wall: true, src: 'Seam charge' }) });
      if (o.collapse) return;
      this.checkCollapse(L); return;
    }
    S.stats.blocks++; S.stats.kinds[b.type] = (S.stats.kinds[b.type] || 0) + 1;
    G.contractEvent('break', b.type);
    G.fx.debris(p, col, o.quiet ? 4 : b.boss ? 40 : 9, b.boss ? 2 : 1);
    G.fx.breakMat?.(b, p, o);
    let drop = def.drop;
    if (drop && drop[0] !== 'gold' && drop[0] !== 'relic' && Math.random() < (o.midas || 0) + G.m.goldChance + (L.ax?.gold || 0)) { drop = ['gold', 1, 2]; G.fx.sparks(p, 0xffd700, 10, 5); }
    if (!o.quiet) G.sfx.brk(false, drop && drop[0], G.comboN || 0);
    G.gainXp(blockXp(def.hp, L.n) * (b.boss ? 3 : 1) * (L.ax?.xp || 1));
    // Mother Lode: every 30th block is a jackpot
    if (G.m.motherlode && !b.boss && ++S.lodeN % 30 === 0) {
      G.drops.spawn('gold', 6, valueScale(L.n) * 2, p); G.fx.sparks(p, 0xffd700, 24, 8); G.sfx.cash(); G.fx.number(p, 0, true, false, null, 'MOTHER LODE');
    }
    if (L.ax?.boom && !def.explode && !o.quiet && Math.random() < L.ax.boom) this.pending.push({ t: 0.08, fn: () => this.explode(p, 1.5, 12 * blockScale(L.n), { wall: true, src: 'Volatile wall' }) });
    if (G.m.explodeChance && !def.explode && !b.boss && Math.random() < G.m.explodeChance) this.pending.push({ t: 0.06, fn: () => this.explode(p, 1.3, 10 * blockScale(L.n), { wall: true, src: 'Chain Reaction' }) });
    if (drop) {
      const [res, a, z] = drop; let count = a + Math.floor(Math.random() * (z - a + 1));
      let mul = (1 + (o.drillBonus || 0)) * (L.ax?.loot || 1) * G.m.dropMul * (o.collapse ? 1 + G.m.collapseLoot : 1);
      if (Math.random() < G.m.luckDouble) mul *= 2;
      if (G.events?.is('rush')) mul *= 2;
      if (res !== 'relic') count = Math.max(1, Math.round(count * mul));
      const val = valueScale(L.n) * (o.valueMul || 1) * (G.power.gold > 0 ? 3 : 1);
      G.drops.spawn(res, count, res === 'relic' ? 1 : val, p);
    }
    G.loot?.onBreak(b, L, p, o);
    G.works?.onBreak(b, p, o);   // rare finds and seeds (works.js)   // gear, collection finds (items.js)
    if (def.explode) this.pending.push({ t: 0.09, fn: () => this.explode(p, 1.8 * G.m.tntRad, 40 * blockScale(L.n) * G.m.tntMul, { wall: true, tnt: true }) });
    if (def.capsule) G.powerup(p);
    if (def.lucky) G.lucky?.(p, valueScale(L.n) * (o.valueMul || 1));
    if (def.rift) { S.riftShards = (S.riftShards || 0) + 0.25 * (G.m.riftW / 2) * Math.max(1, (S.stats.lastShardGain || 0) / 40); G.fx.sparks(p, 0xc07aff, 18, 6); G.fx.number(p, 0, true, false, null, 'RIFT +SHARDS'); }
    if (def.ember) { G.drops.spawn('gold', 3, valueScale(L.n) * 5 * (o.valueMul || 1), p); this.pending.push({ t: 0.05, fn: () => this.explode(p, 1.5, 15 * blockScale(L.n), { wall: true, src: 'Ember burst' }) }); }
    if (def.vault) { S.ware.lens += 3; G.fx.sparks(p, 0xffd700, 20, 7); G.sfx.cash(); }
    if (def.spore) for (const nb of this.blocksInRadius(p, 1.6)) if (!nb.acid && !nb.boss) this.corrode(nb, nb.max * 0.6, 1, false);
    if (b.acid && b.acid.spread) {
      // acid spreads to neighbours when its host dies
      for (const nb of this.blocksInRadius(p, 1.1 * b.acid.spread)) if (!nb.acid) this.corrode(nb, b.acid.dps * 3 * 0.6, b.acid.spread, b.acid.corr);
    }
    if (def.keystone) {
      G.fx.toast('KEYSTONE! The column caves in');
      let i = 0;
      for (let k = 0; k < D; k++) for (let row = 0; row < R; row++) { const nb = L.at(row, b.c, k); if (nb && !nb.boss) { const q = nb; this.pending.push({ t: 0.05 + (i++) * 0.03, fn: () => this.destroy(q, { quiet: true }) }); } }
      G.hitstop(0.06); G.shake(0.35);
    }
    if (b.boss) { G.fx.wardenDeath?.(p, wardenOf(L.n).accent || 0xff3a2a); G.onWardenKilled(L.n, p); this.collapse(L); return; }
    if (o.collapse) return;
    this.checkCollapse(L);
  }

  explode(p, rad, dmg, o = {}) {
    const G = this.G;
    G.fx.explosion(p, rad, o.freeze ? 0x9fe8ff : o.pull ? 0x8a6aff : 0xff9a2e);
    G.sfx.boom(); G.shake(o.tnt ? 0.5 : 0.22);
    if (o.tnt) { G.hitstop(0.05); G.fx.tntRain?.(p); }
    if (o.pull) G.drops.pullAll(1.5);
    for (const b of this.blocksInRadius(p, rad)) {
      if (o.freeze) this.freeze(b, 3, 1.5);
      // blasts sized to rock (o.wall) hit a Warden for its own, softer scale
      this.damage(b, o.wall && b.boss ? dmg * Math.pow(wallHump(b.layer.n), -0.4) : dmg, { blast: true, tnt: !!o.tnt, src: o.src, crit: false, show: !o.tnt, drillBonus: o.drillBonus, midas: o.midas || 0, dir: this.tmp.copy(this.blockPos(b, new THREE.Vector3())).sub(p) });
    }
  }

  // Only the front layer collapses: deeper layers a ball has already chewed into wait their turn.
  checkCollapse(L) {
    if (L.collapsed || L.boss || L.n !== this.G.S.layer || L.alive > L.total * this.G.m.collapseAt) return;
    this.collapse(L);
  }
  collapse(L) {
    if (L.collapsed) return;
    L.collapsed = true;
    const G = this.G;
    G.sfx.collapse(); G.buzz?.(25); G.shake(0.8); G.hitstop(0.08); G.slowmo?.(0.45); G.fovKick?.(6);
    // the rest of the slab caves in front to back, valuable rock first so its loot rains out
    const rest = L.blocks.filter(b => !b.dead).sort((a, b) => a.k - b.k || (a.filler - b.filler) || Math.abs(a.cx) - Math.abs(b.cx));
    const step = Math.min(0.03, 1.2 / Math.max(1, rest.length));
    let i = 0;
    for (const b of rest) { const k = b, quiet = i % 3 !== 0; this.pending.push({ t: 0.2 + (i++) * step, fn: () => this.destroy(k, { quiet, collapse: true }) }); }
    G.fx.collapse?.(L);
    // The Second Sun (Ember Forge capstone): the collapse erupts into the next face
    if (G.m.secondSun) this.pending.push({ t: 0.6, fn: () => { const N = this.map.get(L.n + 1); if (N) for (const b of N.blocks) if (!b.dead && b.k === 0 && !b.boss) this.damage(b, b.max * 0.3, { blast: true, show: false, src: 'Second Sun' }); } });
    if (L.ax) G.onAffixBroken?.(L);
    G.onLayerCollapsed(L.n);
  }

  update(dt) {
    this.t += dt;
    for (let i = this.pending.length - 1; i >= 0; i--) { const e = this.pending[i]; e.t -= dt; if (e.t <= 0) { this.pending.splice(i, 1); e.fn(); } }
    for (const L of this.map.values()) L.update(dt, this.t);
    const F = this.front(); if (F && !F.collapsed) this.checkCollapse(F);
    if (!this.G.noRender) this.render.flush();
  }
}
