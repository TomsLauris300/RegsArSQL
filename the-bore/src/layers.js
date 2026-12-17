// Block layers inside the Bore: generation, damage and status effects, gravity, chain reactions,
// Warden boss layers and collapse.
import * as THREE from 'three';
import { TUN, BLOCKS, BLOCK_HALF, layerZ, hpScale, valueScale, stratumOf, isBossLayer, wardenOf, AFFIXES, AFFIX_IDS, deepCycle } from './config.js';
import { blockXp } from './meta.js';
import { blockTex, blockGlow, glowK, blockMaterial } from './ps1.js';

// cubes a little under the 1 m cell: a dark seam between neighbours makes each block read on its own
const GEO = new THREE.BoxGeometry(0.93, 0.93, 0.93);
const BOSS_GEO = new THREE.BoxGeometry(1.93, 1.93, 1.93);
const ACCENT = { stone: 0x9a8e80, ore: 0xff9a2e, crystal: 0x6fe3ff, armor: 0xc9d0d6, tnt: 0xf2e0c0, capsule: 0xfff2a0, lucky: 0x7cff6a, keystone: 0xc8a0ff,
  gold: 0xffd700, mirror: 0xe8f6ff, magma: 0xffb020, ward: 0x9fe8c0, relic: 0xf0e0c0, warden: 0xff3a2a,
  bumper: 0xffe0f0, prism: 0xffffff, vault: 0xffd700, spore: 0xb8ff6a, void: 0xc8a0ff, well: 0x9a7aff };
const BASE = { ore: 0x6e6155, crystal: 0x3e6b7a, armor: 0x55606a, tnt: 0x8a2a1a, capsule: 0xb08a20, lucky: 0x1e3a22, keystone: 0x4a3e66,
  gold: 0x7a6230, mirror: 0x8aa0b4, magma: 0x5a1a0a, ward: 0x2f5a48, relic: 0x6a5a48, warden: 0x2a1a1a,
  bumper: 0xd02a78, prism: 0x7aa8c8, vault: 0x4a4038, spore: 0x4a6a2a, void: 0x120a1e, well: 0x1a1230 };
export const DROP_COLOR = { scrap: 0xb0a490, ore: 0xff9a2e, crystal: 0x6fe3ff, gold: 0xffd700, relic: 0xff6af0 };
const RARE = ['gold', 'relic', 'lucky', 'capsule', 'crystal', 'keystone'];

function pick(w, r) { let t = 0; for (const k in w) t += w[k]; let x = r * t; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return 'stone'; }

class Layer {
  constructor(G, n) {
    this.G = G; this.n = n; this.z = layerZ(n);
    this.cells = new Array(TUN.rows * TUN.cols).fill(null);
    this.blocks = [];
    this.collapsed = false; this.dirty = false; this.boss = null;
    const st = stratumOf(n), S = G.S;
    const w = { ...st.w };
    if (deepCycle(n) > 0) w.well = (w.well || 0) + 3;   // deep cycles mix in gravity wells everywhere
    const M = G.m;
    for (const k of RARE) if (w[k]) w[k] *= M.rareMul;
    if (w.capsule) w.capsule *= M.capsuleMul;
    if (w.lucky) w.lucky *= M.capsuleMul;
    if (w.relic) w.relic *= M.fossilMul;
    let seed = (n * 7919 + 13 + S.resets * 104729) % 2147483647; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    this.rng = r;
    // Rich vein event: some layers are loaded with ore, crystal and gold
    this.rich = !isBossLayer(n) && n > 2 && r() < 0.14;
    if (this.rich) { w.ore = (w.ore || 0) * 2.5; w.crystal = (w.crystal || 4) * 2.5; w.gold = (w.gold || 1) * 4; w.stone *= 0.6; }
    // elite wall affix (never on Warden or rich layers)
    this.affix = !isBossLayer(n) && !this.rich && n >= 6 && r() < 0.2 * (M.affixMul || 1) ? AFFIX_IDS[Math.floor(r() * AFFIX_IDS.length)] : null;
    this.ax = this.affix ? AFFIXES[this.affix] : null;
    if (this.ax && this.ax.w) for (const k in this.ax.w) w[k] = (w[k] || 1) * this.ax.w[k];
    if (isBossLayer(n)) {
      w.armor = (w.armor || 0) * 2.5;
      const WV = wardenOf(n); if (WV.shell !== 'armor') w[WV.shell] = (w[WV.shell] || 0) + 22;
      const def = BLOCKS.warden;
      const mesh = new THREE.Mesh(BOSS_GEO, blockMaterial(blockTex('warden', WV.base || BASE.warden, WV.accent || ACCENT.warden), blockGlow('warden', WV.base || BASE.warden, WV.accent || ACCENT.warden), 0.9));
      const cx = -TUN.halfW + 4, cy = 2.5;
      mesh.position.set(cx, cy, this.z); G.scene.add(mesh);
      const hp = def.hp * hpScale(n) * G.m.hpMul * (WV.hpMul || 1);
      const b = this.boss = { type: 'warden', hp, max: hp, r: 2, c: 3, cx, half: 0.99, mesh, layer: this, flash: 0, dead: false, anchored: true, boss: true, phase: 0, lastHit: 0, wob: 0, wobDir: new THREE.Vector3(), base: new THREE.Vector3(cx, cy, this.z), frozen: 0, frostMul: 1, acid: null };
      mesh.userData.block = b;
      for (const [rr, cc] of [[2, 3], [2, 4], [3, 3], [3, 4]]) this.cells[rr * TUN.cols + cc] = b;
      this.blocks.push(b);
    }
    const keyAt = n >= 3 && !this.boss ? [1 + Math.floor(r() * 4), Math.floor(r() * TUN.cols)] : null;
    for (let row = 0; row < TUN.rows; row++) for (let c = 0; c < TUN.cols; c++) {
      if (this.cells[row * TUN.cols + c]) continue;
      let type = pick(w, r());
      if (keyAt && keyAt[0] === row && keyAt[1] === c) type = 'keystone';
      if (n <= 2 && (type === 'armor' || type === 'relic')) type = 'stone';
      this.add(type, row, c);
    }
    this.total = this.blocks.length; this.alive = this.total;
  }
  add(type, row, c, fallFrom) {
    const st = stratumOf(this.n);
    const base = type === 'stone' ? st.stone : BASE[type];
    const vr = (row * 7 + c * 3 + this.n) & 7;   // rock pattern variant so a wall never visibly repeats
    const mat = blockMaterial(blockTex(type, base, ACCENT[type], vr), glowK(type) ? blockGlow(type, base, ACCENT[type], vr) : null, glowK(type));
    if (type === 'mirror') { mat.emissive.setHex(0x101820); }
    if (type === 'bumper') mat.emissive.setHex(0x30081a);
    if (type === 'well') mat.emissive.setHex(0x1a0a3a);
    if (type === 'void') mat.emissive.setHex(0x14082a);
    if (type === 'prism') mat.emissive.setHex(0x102028);
    if (this.ax && mat.emissive.getHex() === 0) mat.emissive.setHex(this.ax.color).multiplyScalar(0.13);
    // plain stone is the filler: a step darker than every special block so those pop
    mat.userData.base = type === 'stone' ? 0.84 : 1; if (type === 'stone') mat.color.setScalar(0.84);
    const mesh = new THREE.Mesh(GEO, mat);
    if (this.vis === false) mesh.visible = false;
    const x = -TUN.halfW + 0.5 + c, y = 0.5 + row;
    mesh.position.set(x, fallFrom != null ? fallFrom : y, this.z);
    this.G.scene.add(mesh);
    const def = BLOCKS[type];
    const hp = def.hp * hpScale(this.n) * this.G.m.hpMul * (this.ax?.hp || 1);
    const b = { type, hp, max: hp, r: row, c, cx: x, half: BLOCK_HALF, mesh, layer: this, flash: 0, dead: false,
      mirror: !!def.mirror, ward: !!def.ward, regrow: !!def.regrow, bumper: !!def.bumper, prism: !!def.prism, void: !!def.void, well: !!def.well, lastHit: 0, wob: 0, wobDir: new THREE.Vector3(),
      frozen: 0, frostMul: 1, acid: null };
    mesh.userData.block = b;
    this.cells[row * TUN.cols + c] = b;
    this.blocks.push(b);
    return b;
  }
  at(row, c) { if (row < 0 || row >= TUN.rows || c < 0 || c >= TUN.cols) return null; return this.cells[row * TUN.cols + c]; }
  remove(b) {
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === b) this.cells[i] = null;
    const i = this.blocks.indexOf(b); if (i >= 0) this.blocks.splice(i, 1);
    this.alive--; this.dirty = true;
  }
  // Gravity: blocks fall to fill holes beneath them. The Warden is anchored and acts as a floor.
  settle() {
    for (let c = 0; c < TUN.cols; c++) {
      let w = 0;
      for (let row = 0; row < TUN.rows; row++) {
        const b = this.cells[row * TUN.cols + c];
        if (!b) continue;
        if (b.anchored) { w = row + 1; continue; }
        if (row !== w) { this.cells[w * TUN.cols + c] = b; this.cells[row * TUN.cols + c] = null; b.r = w; }
        w++;
      }
    }
    this.dirty = false;
  }
  update(dt, t) {
    if (this.dirty) this.settle();
    // walls more than one layer behind the front are hidden behind a full wall and deep in fog: skip their draw calls
    const vis = this.n <= this.G.S.layer + 1;
    if (this.vis !== vis) { this.vis = vis; for (const b of this.blocks) b.mesh.visible = vis; }
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i]; if (!b) continue;
      const m = b.mesh;
      if (!b.anchored) {
        const ty = 0.5 + b.r;
        if (m.position.y > ty) { b.vy = (b.vy || 0) + 30 * dt; m.position.y = Math.max(ty, m.position.y - b.vy * dt); if (m.position.y === ty) { b.vy = 0; b.wob = Math.max(b.wob, 0.5); b.wobDir.set(0, -1, 0); } }
      }
      // wobble: knocked along the ball's direction, springs back with a scale punch
      if (b.wob > 0) {
        b.wob = Math.max(0, b.wob - dt * 7);
        const k = b.wob * b.wob;
        m.position.x = b.cx + b.wobDir.x * 0.1 * k; m.position.z = this.z + b.wobDir.z * 0.1 * k;
        m.scale.setScalar(1 + 0.12 * k);
      } else if (m.scale.x !== 1) { m.scale.setScalar(1); m.position.x = b.cx; m.position.z = this.z; }
      // status effects
      if (b.frozen > 0) b.frozen -= dt;
      if (b.acid) {
        b.acid.t -= dt;
        this.G.layers.damage(b, b.acid.dps * dt, { show: false, acid: true, drillBonus: b.acid.corr ? 1 : 0 });
        if (b.dead) continue;
        if (b.acid.t <= 0) b.acid = null;
      }
      if (b.regrow && b.hp < b.max && t - b.lastHit > 2.5) { b.hp = Math.min(b.max, b.hp + b.max * 0.1 * dt); this.tint(b); }
      if (b.boss) this.G.layers.bossTick(b, dt, t);
      let e = 0x000000;
      if (b.flash > 0) { b.flash -= dt; e = 0x7a6040; }
      else if (b.frozen > 0) e = 0x103a5a;
      else if (b.acid) e = (t * 8 | 0) % 2 ? 0x1a4a08 : 0x0a2a04;
      else if (b.mirror) e = 0x101820;
      else if (b.boss && b.shield > 0) e = (t * 10 | 0) % 2 ? 0x2a4aff : 0x1a2a9a;
      else if (b.boss) e = (Math.sin(t * 4) > 0.6) ? 0x3a0804 : 0x000000;
      else if (b.regrow) e = 0x2a0800 + ((Math.sin(t * 3 + b.c) * 0.5 + 0.5) * 24 | 0) * 0x10000;
      if (b.ec !== e) { b.ec = e; m.material.emissive.setHex(e); }
    }
  }
  // damage: the face cracks in three stages and dims a little (no longer a muddy fade to black)
  tint(b) { const f = Math.max(0, Math.min(1, b.hp / b.max)); const c = (0.72 + 0.28 * f) * (b.mesh.material.userData.base || 1); b.mesh.material.color.setRGB(c, c, c); b.mesh.material.userData.dmg.value = 1 - f; }
  dispose() { for (const b of this.blocks) { this.G.scene.remove(b.mesh); b.mesh.material.dispose(); } this.blocks.length = 0; }
}

export class Layers {
  constructor(G) {
    this.G = G; this.map = new Map(); this.pending = []; this.tmp = new THREE.Vector3(); this.t = 0;
  }
  ensure() {
    const S = this.G.S;
    for (let n = S.layer; n <= S.layer + TUN.ahead; n++) if (!this.map.has(n)) this.map.set(n, new Layer(this.G, n));
    for (const [n, L] of this.map) if (n < S.layer - 1 || (L.collapsed && L.alive === 0)) { L.dispose(); this.map.delete(n); }
    this.G.world.ensureSegments(S.layer + TUN.ahead);
  }
  reset() { for (const L of this.map.values()) L.dispose(); this.map.clear(); this.pending.length = 0; }
  front() { return this.map.get(this.G.S.layer); }
  boss() { const F = this.front(); return F && F.boss && !F.boss.dead ? F.boss : null; }
  near(z, pad) { const out = []; for (const L of this.map.values()) if (Math.abs(L.z - z) < 1 + pad) out.push(L); return out; }

  blockPos(b, v = this.tmp) { return v.set(b.cx, b.mesh.position.y, b.layer.z); }

  blocksInRadius(p, rad) {
    const out = [];
    for (const L of this.near(p.z, rad)) for (const b of L.blocks) {
      if (b.dead) continue;
      const dx = b.cx - p.x, dy = b.mesh.position.y - p.y, dz = L.z - p.z;
      const d2 = dx * dx + dy * dy + dz * dz; if (d2 < (rad + b.half - 0.5) ** 2) out.push([d2, b]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out.map(e => e[1]);
  }

  neighbours(b) {
    const L = b.layer, out = [];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = L.at(b.r + dr, b.c + dc); if (n && n !== b && !n.dead && !out.includes(n)) out.push(n); }
    return out;
  }
  warded(b) { for (const n of this.neighbours(b)) if (n.ward) return true; return false; }

  freeze(b, time, mul) { if (b.dead) return; b.frozen = Math.max(b.frozen, time); b.frostMul = mul; }
  corrode(b, total, spread, corr) { if (b.dead) return; b.acid = { dps: total / 3, t: 3, spread, corr }; }

  // Apply damage. Returns true if destroyed.
  damage(b, amount, o = {}) {
    if (!b || b.dead) return false;
    const G = this.G; const def = BLOCKS[b.type];
    if (b.boss && b.shield > 0) { if (o.show !== false) G.fx.number(this.blockPos(b, new THREE.Vector3()), 0, false, false, b, 'SHIELD'); return false; }
    if (def.armor && !o.pierce && !o.blast && !o.acid) amount *= b.boss ? 0.5 : 0.25;
    if (!b.ward && this.warded(b)) amount *= 0.5;
    if (b.frozen > 0) amount *= b.frostMul;
    // damage meter: which source did the work (decays in main.tick)
    const src = o.src || (o.quake ? 'Tremor' : o.acid ? 'Acid' : o.tnt ? 'TNT' : o.blast ? 'Blast' : o.chain ? 'Chain lightning' : o.show === false ? 'Impact splash' : 'Direct hits');
    const ds = G.dmgSrc; ds[src] = (ds[src] || 0) + Math.min(amount, Math.max(0, b.hp));
    b.hp -= amount; b.lastHit = this.t;
    if (!o.acid) {
      b.flash = 0.06; b.wob = Math.min(1, b.wob + (b.boss ? 0.25 : 0.8));
      if (o.dir) b.wobDir.copy(o.dir).normalize(); else b.wobDir.set(0, 0, -1);
    }
    b.layer.tint(b);
    if (o.show !== false) G.fx.number(this.blockPos(b, new THREE.Vector3()), amount, o.crit, o.bank, b);
    if (b.boss) this.bossPhase(b);
    if (b.hp <= 0) { this.destroy(b, o); return true; }
    return false;
  }

  // Per-variant boss behaviour: regen, immune shield, blizzard, spore healing.
  bossTick(b, dt, t) {
    const G = this.G, W = wardenOf(b.layer.n);
    let regen = t - b.lastHit > 3 ? 0.006 * (W.regen || 1) * this.G.m.wardenRegen * (!this.G.S.wardensEver.length && !this.G.S.resets ? 0.5 : 1) : 0;
    if (W.spore) { const pods = this.neighbours(b).filter(n => n.type === 'spore').length + b.layer.blocks.filter(n => !n.dead && n.type === 'spore').length * 0.25; regen += 0.004 * pods; }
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

  // At 66% and 33% the Warden rebuilds an armor shell in empty cells.
  bossPhase(b) {
    const ph = b.hp < b.max * 0.33 ? 2 : b.hp < b.max * 0.66 ? 1 : 0;
    if (ph <= b.phase || b.hp <= 0) return;
    const G = this.G, L = b.layer;
    // a player's very first Warden is gentler: one shell rebuild (at 33%) of 4 blocks
    const first = !G.S.wardensEver.length && !G.S.resets;
    if (first && ph === 1) { b.phase = 1; return; }
    b.phase = ph;
    const W = wardenOf(L.n);
    G.fx.toast(`THE ${W.name.toUpperCase()} REBUILDS ITS SHELL`); G.sfx.collapse(); G.shake(0.5);
    let made = 0;
    const cap = first ? 4 : 8;
    for (let row = 0; row < TUN.rows && made < cap; row++) for (let c = 2; c <= 5 && made < cap; c++) {
      if (L.at(row, c)) continue;
      const type = W.ward && made % 3 === 2 ? 'ward' : W.shell;
      L.add(type, row, c, TUN.h + 1 + Math.random() * 2); L.alive++; L.total++; made++;
    }
    L.dirty = true;
  }

  destroy(b, o = {}) {
    if (b.dead) return; b.dead = true;
    const G = this.G, S = G.S; const L = b.layer; const p = this.blockPos(b, new THREE.Vector3());
    L.remove(b); G.scene.remove(b.mesh); b.mesh.material.dispose();
    const def = BLOCKS[b.type];
    S.stats.blocks++; S.stats.kinds[b.type] = (S.stats.kinds[b.type] || 0) + 1;
    G.contractEvent('break', b.type);
    G.fx.debris(p, b.type === 'stone' ? stratumOf(L.n).stone : BASE[b.type], o.quiet ? 4 : b.boss ? 40 : 9, b.boss ? 2 : 1);
    if (!o.quiet) G.sfx.brk();
    let drop = def.drop;
    if (drop && drop[0] !== 'gold' && drop[0] !== 'relic' && Math.random() < (o.midas || 0) + G.m.goldChance + (L.ax?.gold || 0)) { drop = ['gold', 1, 2]; G.fx.sparks(p, 0xffd700, 10, 5); }
    G.gainXp(blockXp(def.hp, L.n) * (b.boss ? 3 : 1) * (L.ax?.xp || 1));
    // Mother Lode: every 30th block is a jackpot
    if (G.m.motherlode && !b.boss && ++S.lodeN % 30 === 0) {
      G.drops.spawn('gold', 6, valueScale(L.n) * 2, p); G.fx.sparks(p, 0xffd700, 24, 8); G.sfx.cash(); G.fx.number(p, 0, true, false, null, 'MOTHER LODE');
    }
    if (L.ax?.boom && !def.explode && !o.quiet && Math.random() < L.ax.boom) this.pending.push({ t: 0.08, fn: () => this.explode(p, 1.5, 12 * hpScale(L.n), { src: 'Volatile wall' }) });
    if (G.m.explodeChance && !def.explode && !b.boss && Math.random() < G.m.explodeChance) this.pending.push({ t: 0.06, fn: () => this.explode(p, 1.3, 10 * hpScale(L.n), { src: 'Chain Reaction' }) });
    if (drop) {
      const [res, a, z] = drop; let count = a + Math.floor(Math.random() * (z - a + 1));
      let mul = (1 + (o.drillBonus || 0)) * (L.ax?.loot || 1) * G.m.dropMul * (o.collapse ? 1 + G.m.collapseLoot : 1);
      if (Math.random() < G.m.luckDouble) mul *= 2;
      if (G.events?.is('rush')) mul *= 2;
      if (res !== 'relic') count = Math.max(1, Math.round(count * mul));
      const val = valueScale(L.n) * (o.valueMul || 1) * (G.power.gold > 0 ? 3 : 1);
      G.drops.spawn(res, count, res === 'relic' ? 1 : val, p);
    }
    G.loot?.onBreak(b, L, p, o);   // gear, collection finds (items.js)
    if (def.explode) this.pending.push({ t: 0.09, fn: () => this.explode(p, 1.8 * G.m.tntRad, 40 * hpScale(L.n) * G.m.tntMul, { tnt: true }) });
    if (def.capsule) G.powerup(p);
    if (def.lucky) G.lucky?.(p, valueScale(L.n) * (o.valueMul || 1));
    if (def.vault) { S.ware.lens += 3; G.fx.sparks(p, 0xffd700, 20, 7); G.sfx.cash(); }
    if (def.spore) for (const nb of this.blocksInRadius(p, 1.6)) if (!nb.acid && !nb.boss) this.corrode(nb, nb.max * 0.6, 1, false);
    if (b.acid && b.acid.spread) {
      // acid spreads to neighbours when its host dies
      for (const nb of this.blocksInRadius(p, 1.1 * b.acid.spread)) if (!nb.acid) this.corrode(nb, b.acid.dps * 3 * 0.6, b.acid.spread, b.acid.corr);
    }
    if (def.keystone) {
      G.fx.toast('KEYSTONE! The column caves in');
      for (let row = 0; row < TUN.rows; row++) { const nb = L.at(row, b.c); if (nb && !nb.boss) { const k = nb; this.pending.push({ t: 0.05 + row * 0.07, fn: () => this.destroy(k, { quiet: true }) }); } }
      G.hitstop(0.06); G.shake(0.35);
    }
    if (b.boss) { G.onWardenKilled(L.n, p); this.collapse(L); return; }
    this.checkCollapse(L);
  }

  explode(p, rad, dmg, o = {}) {
    const G = this.G;
    G.fx.explosion(p, rad, o.freeze ? 0x9fe8ff : o.pull ? 0x8a6aff : 0xff9a2e);
    G.sfx.boom(); G.shake(o.tnt ? 0.5 : 0.22);
    if (o.tnt) G.hitstop(0.05);
    if (o.pull) G.drops.pullAll(1.5);
    for (const b of this.blocksInRadius(p, rad)) {
      if (o.freeze) this.freeze(b, 3, 1.5);
      this.damage(b, dmg, { blast: true, tnt: !!o.tnt, src: o.src, crit: false, show: !o.tnt, drillBonus: o.drillBonus, midas: o.midas || 0, dir: this.tmp.copy(this.blockPos(b, new THREE.Vector3())).sub(p) });
    }
  }

  checkCollapse(L) {
    if (L.collapsed || L.boss || L.alive > L.total * this.G.m.collapseAt) return;
    this.collapse(L);
  }
  collapse(L) {
    if (L.collapsed) return;
    L.collapsed = true;
    const G = this.G;
    G.sfx.collapse(); G.buzz?.(25); G.shake(0.8); G.hitstop(0.08); G.slowmo?.(0.45); G.fovKick?.(6);
    let i = 0;
    for (const b of L.blocks.slice()) { const k = b; this.pending.push({ t: 0.25 + (i++) * 0.05, fn: () => this.destroy(k, { quiet: true, collapse: true }) }); }
    if (L.ax) G.onAffixBroken?.(L);
    G.onLayerCollapsed(L.n);
  }

  update(dt) {
    this.t += dt;
    for (let i = this.pending.length - 1; i >= 0; i--) { const e = this.pending[i]; e.t -= dt; if (e.t <= 0) { this.pending.splice(i, 1); e.fn(); } }
    for (const L of this.map.values()) L.update(dt, this.t);
  }
}
