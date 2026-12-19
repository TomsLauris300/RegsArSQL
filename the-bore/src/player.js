// First-person controller, launcher viewmodel, firing and station interaction.
import * as THREE from 'three';
import { TUN, ARENA } from './config.js';
import { basic, canvasTex } from './ps1.js';
import { launcherTiers, buildLauncher, setPips, launcherName } from './art/launcher.js';
import { ballCanvas } from './art/props.js';
export const SLUG_LVL = 8;

const R = 0.35, EYE = 1.6;

export const RELOAD_SWEET = [0.5, 0.7];   // active reload window, as a fraction of the reloading ball
export const RELOAD_PAD = 0.03;   // touch: this much extra on each side of the window (a thumb lands a frame or two late)

export class Player {
  constructor(G) {
    this.G = G;
    this.pos = new THREE.Vector3(0, 0, 9); this.vy = 0; this.onGround = true;
    this.yaw = 0; this.pitch = 0; this.bob = 0; this.recoil = 0; this.cool = 0;
    this.prompt = ''; this.target = null; this.stepT = 0; this.bloom = 0; this.muzzleT = 0;
    const cam = G.camera;
    // launcher viewmodel
    const gun = this.gun = new THREE.Group(); cam.add(gun);
    gun.position.set(0.32, -0.28, -0.62); gun.scale.setScalar(0.37);   // compact viewmodel: the wall is the subject
    // the launcher grows with the Launcher upgrades (src/art/launcher.js): body, drum and spin meshes, rebuilt on a tier change
    this.muzzleZ = -0.9; this.drumStep = 0; this.drumA = 0; this.spinV = 0;
    this.buildGun();
    { const sm = new THREE.SpriteMaterial({ map: canvasTex(ballCanvas(), false), color: 0xffe08a, alphaTest: 0.5 });
      this.orb = new THREE.Sprite(sm); this.orb.position.set(0, 0.2, -0.05); gun.add(this.orb); this.orbBase = 0.22; this.orb.scale.setScalar(0.22); }
    // helmet flashlight
    this.flash = new THREE.SpotLight(0xffe0b0, 22, 26, 0.5, 0.55, 1.3);
    this.flash.position.set(0.1, 0.1, 0); cam.add(this.flash); cam.add(this.flash.target); this.flash.target.position.set(0, 0, -6);
    this.fwd = new THREE.Vector3(); this.tmp = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.mz = new THREE.Vector3(); this.safe = new THREE.Vector3();
    this.flashM = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.05), basic({ color: 0xfff0c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gun.add(this.flashM);
    this.flashM.position.set(0, 0.04, this.muzzleZ - 0.02); this.flashM.visible = false;
  }

  // ---- launcher viewmodel: rebuilt only when a visual tier (derived from upgrade levels) changes
  buildGun() {
    const G = this.G, t = launcherTiers(G.S.up);
    if (this.mk && t.mk > this.mk) { G.pop?.(launcherName(t.mk)); G.sfx.reload?.(); }
    this.mk = t.mk; this.gunSig = t.sig; this.gunM = G.m;
    for (const k of ['gBody', 'gDrum', 'gSpin']) if (this[k]) { this.gun.remove(this[k]); this[k].geometry.dispose(); this[k] = null; }
    const L = buildLauncher(t);
    this.gBody = L.body; this.gDrum = L.drum; this.gSpin = L.spin; this.pips = L.pips; this.chambers = L.chambers; this.muzzleZ = L.muzzleZ;
    for (const o of [L.body, L.drum, L.spin]) if (o) this.gun.add(o);
    if (this.flashM) this.flashM.position.z = this.muzzleZ - 0.02;
    this.litWas = -1;
  }
  gunTick(dt) {
    const G = this.G;
    if (this.gunM !== G.m) {   // upgrades bought, a save loaded or a reset: G.m is replaced, so only then re-derive the tiers
      this.gunM = G.m; const t = launcherTiers(G.S.up);
      if (t.sig !== this.gunSig) { if (G.noRender) { this.mk = t.mk; this.gunSig = null; } else this.buildGun(); }
    }
    if (G.noRender) return;
    if (this.gunSig === null) this.buildGun();
    const n = this.chambers;
    if (this.gDrum && n) {
      // the drum turns one chamber per shot (eased), and its pips show the loaded share of the magazine
      this.drumA += (this.drumStep * Math.PI * 2 / n - this.drumA) * Math.min(1, dt * 16);
      this.gDrum.rotation.z = this.drumA;
      const cap = G.m.magCap || 1, lit = Math.max(0, Math.min(n, Math.round((Math.floor(this.ammo ?? cap) / cap) * n)));
      const key = lit * 64 + this.drumStep % n;
      if (key !== this.litWas) { this.litWas = key; setPips(this.gDrum, this.pips, lit, this.drumStep); }
    }
    if (this.gSpin) {
      // the drill crown and feeder idle slowly, whirl up while firing and reloading
      const want = 1.5 + (this.ammo < (G.m.magCap || 1) ? 5 : 0) + 18 * Math.min(1, this.recoil);
      this.spinV += (want - this.spinV) * Math.min(1, dt * 4); this.gSpin.rotation.z -= this.spinV * dt;
    }
  }

  chest() { return this.tmp.set(this.pos.x, this.pos.y + 1.0, this.pos.z); }
  // saves from before the solid mine (or from a deeper run) can put the player inside the rock: step back out
  restore(p) { if (p && [p.x, p.z].every(Number.isFinite)) { this.pos.set(p.x, p.y || 0, p.z); this.yaw = p.yaw || 0; this.collide(); } }

  update(dt) {
    const G = this.G, I = G.input, S = G.S;
    if (!G.menuOpen) {
      const cs = S.settings || {}, sv = 0.0022 * (cs.sens || 1);
      this.yaw -= I.dx * sv; this.pitch -= I.dy * sv * (cs.invY ? -1 : 1);
      const kl = (I.k.ArrowLeft ? 1 : 0) - (I.k.ArrowRight ? 1 : 0), ku = (I.k.ArrowUp ? 1 : 0) - (I.k.ArrowDown ? 1 : 0);
      this.yaw += kl * dt * 2.2; this.pitch += ku * dt * 1.6;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
    }
    I.dx = I.dy = 0;
    // movement
    let mx = 0, mz = 0;
    if (!G.menuOpen) { if (I.k.KeyW) mz -= 1; if (I.k.KeyS) mz += 1; if (I.k.KeyA) mx -= 1; if (I.k.KeyD) mx += 1; mx += I.ax || 0; mz += I.az || 0; }
    const len = Math.hypot(mx, mz);
    const speed = G.m.move * (I.k.ShiftLeft || I.k.ShiftRight ? 1.5 : 1);
    if (len) {
      const nl = Math.max(1, len); mx /= nl; mz /= nl;   // analog sticks keep partial speed
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      const vx = (mx * c + mz * s) * speed, vz = (-mx * s + mz * c) * speed;
      this.pos.x += vx * dt; this.collide();
      this.pos.z += vz * dt; this.collide();
      this.bob += dt * speed * 1.6;
      this.stepT -= dt * speed; if (this.stepT <= 0 && this.onGround) { G.sfx.step(); this.stepT = 2.2; }
    }
    if (I.k.Space && this.onGround && !G.menuOpen) { this.vy = 6.2; this.onGround = false; }
    this.vy -= 20 * dt; this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }
    // camera
    const cam = G.camera;
    cam.position.set(this.pos.x, this.pos.y + EYE + Math.sin(this.bob) * 0.04 * (len ? 1 : 0), this.pos.z);
    cam.rotation.set(0, 0, 0, 'YXZ'); cam.rotation.order = 'YXZ'; cam.rotation.y = this.yaw; cam.rotation.x = this.pitch;
    if (G.shakeAmt > 0) { cam.position.x += (Math.random() - 0.5) * G.shakeAmt * 0.3; cam.position.y += (Math.random() - 0.5) * G.shakeAmt * 0.3; }
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.gun.position.set(0.32 + Math.sin(this.bob) * 0.012, -0.28 + Math.abs(Math.cos(this.bob)) * 0.01, -0.62 + this.recoil * 0.1);
    this.flash.intensity = this.pos.z < 0 ? 26 : 8;
    // firing: spread blooms while the trigger is held, then settles
    this.bloom = Math.max(0, this.bloom - dt * 5);
    this.muzzleT -= dt; this.flashM.visible = this.muzzleT > 0; if (this.muzzleT > 0) this.flashM.rotation.z += 1.3;
    this.cool -= dt;
    // magazine: balls reload one at a time; a full magazine fires as a quick burst
    { const M = G.m, cap = M.magCap || 1; if (!(this.ammo >= 0)) this.ammo = cap;
      if (this.ammo < cap) {
        const a0 = this.ammo; this.ammo = Math.min(cap, this.ammo + dt / this.reloadTime());
        if (this.ammo >= cap && this.ammoWas < cap && cap > 1) G.sfx.reload?.();
        else if (a0 < 1 && this.ammo >= 1) this.seated();
      }
      else this.ammo = Math.min(this.ammo, cap);
      this.ammoWas = this.ammo; }
    // charge shot: hold right mouse / LT, release to fire a Slug
    const wantCharge = I.alt && !G.menuOpen && G.S.level >= SLUG_LVL && !G.m.loneBall;
    if (wantCharge) {
      const c0 = this.charge || 0; this.charge = Math.min(1, c0 + dt / G.m.chargeTime);
      if (Math.floor(this.charge * 8) !== Math.floor(c0 * 8)) G.sfx.charge(this.charge);
      this.gun.position.x += (Math.random() - 0.5) * 0.006 * this.charge;
    } else if ((this.charge || 0) > 0) { if (this.charge >= 0.15 && !G.menuOpen) this.slug(this.charge); this.charge = 0; }
    else if (I.alt && G.S.level < SLUG_LVL && !G.menuOpen && !this.slugHint) { this.slugHint = true; G.ui.toast(`Charge shot unlocks at level ${SLUG_LVL}`); }
    if (!I.alt) this.slugHint = false;
    { const a = this.ammo ?? 1, ld = a >= 1 ? 1 : 0.25 + 0.6 * (a % 1);   // the loaded ball sits on the gun; it shrinks away when the magazine is dry
      this.orb.scale.setScalar(this.orbBase * ld * (1 + 1.6 * (this.charge || 0)) * (this.hot ? 1.3 + 0.15 * Math.sin(performance.now() / 55) : 1)); }
    this.gunTick(dt);
    const auto = G.touch && G.S.settings.autofire && G.aimBlock && this.pos.z < 0.5;   // touch: fire while the crosshair is on a block
    // active reload: a fresh trigger pull while the magazine is empty, timed inside the sweet spot, snaps the ball in hot
    if (this.ammo >= 1) this.jam = false;
    const tapPull = (I.pull | 0) !== (this.pullSeen | 0); this.pullSeen = I.pull | 0;   // touch: a quick tap on the look side also pulls
    this.seatAgo = (this.seatAgo ?? 9) + dt;
    // a thumb tap is judged where it landed but only arrives when it lifts: if the ball seated in between, still pay the perfect
    if (tapPull && this.ammo >= 1 && this.seatAgo < 0.3 && this.lateOk && I.pullP != null && I.pullP >= RELOAD_SWEET[0] - RELOAD_PAD && I.pullP <= RELOAD_SWEET[1] + RELOAD_PAD && this.pos.z < 0.5 && !G.menuOpen) {
      this.lateOk = false; this.pstreak = this.pstreakWas || 0; this.perfect();
    }
    if (((I.fire && !this.fireWas) || tapPull) && !G.menuOpen && this.ammo < 1 && this.pos.z < 0.5 && !this.jam) {
      const p = tapPull && I.pullP != null ? I.pullP : this.ammo % 1, pad = G.touch ? RELOAD_PAD : 0;   // a tap is judged where it landed, not where it lifted
      this.lateOk = false;   // this dry spell's pull is spent: a second finger lifting right after can't claim the late grace too
      if (p < RELOAD_SWEET[0] - pad || p > RELOAD_SWEET[1] + pad) { this.jam = true; this.pstreak = 0; G.sfx.jam?.(); G.pop?.('JAMMED', 'bad'); this.recoil = 0.35; }   // a missed pull jams the active reload until this ball is in: no click-spamming the window
      else { this.ammo = Math.floor(this.ammo) + 1; this.perfect(); }
    }
    this.fireWas = !!I.fire;
    if ((I.fire || auto) && !G.menuOpen && this.cool <= 0 && !(this.charge > 0)) this.fire();
    // firing from camp rarely reaches the wall: tell new players once
    if (I.fire && this.pos.z > 0.5 && !G.menuOpen) { this.campFire = (this.campFire || 0) + dt; if (this.campFire > 2.5 && !G.S.stats.campHint) { G.S.stats.campHint = true; G.ui.toast('The wall is far from camp: ride the CART [E] down the tunnel to dig'); } } else this.campFire = 0;
    this.cdF = Math.max(0, (this.cdF || 0) - dt); this.cdR = Math.max(0, (this.cdR || 0) - dt);
    this.interact();
  }

  collide() {
    const G = this.G, p = this.pos;
    if (p.z > 0.4) {
      p.x = Math.max(ARENA.minX + 0.5, Math.min(ARENA.maxX - 0.5, p.x));
      p.z = Math.min(ARENA.maxZ - 0.5, p.z);
    } else {
      if (Math.abs(p.x) > TUN.halfW - R) { if (p.z > -0.2 && p.z <= 0.4) p.z = 0.4 + 0.001; else p.x = Math.sign(p.x) * (TUN.halfW - R); }
      // never step into the wall itself: falling blocks would land on the camera
      const F = G.layers.front();
      const end = Math.max((G.world.endZ ?? -1000) + 0.5, (G.fieldZ ?? -1000) + 0.5, F && !F.collapsed ? F.z + 3.0 : -1000); if (p.z < end) p.z = end;
    }
    for (const [x0, x1, z0, z1] of G.world.colliders) this.pushBox(x0, x1, z0, z1);
    G.layers.query(p.x - R - 0.1, p.y + 0.05, p.z - R - 0.1, p.x + R + 0.1, p.y + 1.75, p.z + R + 0.1, (box, b) => {
      const h = b.half + 0.01; this.pushBox(b.cx - h, b.cx + h, b.cz - h, b.cz + h);
    });
  }
  pushBox(x0, x1, z0, z1) {
    const p = this.pos;
    const cx = Math.max(x0, Math.min(p.x, x1)), cz = Math.max(z0, Math.min(p.z, z1));
    let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= R * R) return;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * R; p.z = cz + dz / d * R; return; }
    // centre inside box: push out the shortest way
    const opts = [[p.x - x0 + R, -1, 0], [x1 - p.x + R, 1, 0], [p.z - z0 + R, 0, -1], [z1 - p.z + R, 0, 1]].sort((a, b) => a[0] - b[0]);
    p.x += opts[0][1] * opts[0][0]; p.z += opts[0][2] * opts[0][0];
  }

  // a ball seats into an empty magazine by itself: a click-clack so a one-ball launcher has a rhythm
  // (skipped once reloads get so quick it would chatter). It also means the active reload was missed.
  perfect() {
    const G = this.G; this.hot = 1; this.perfects = (this.perfects || 0) + 1; G.S.stats.perfectReloads = (G.S.stats.perfectReloads || 0) + 1;
    // perfect reloads in a row build a streak: the chime climbs and the callout counts it
    this.pstreak = (this.pstreak || 0) + 1;
    G.sfx.perfect?.(this.pstreak - 1); G.pop?.(this.pstreak > 1 ? `PERFECT x${this.pstreak}` : 'PERFECT RELOAD', this.pstreak > 2 ? 'gold combo' : 'gold'); G.buzz?.(15);
    this.recoil = 0.6; G.fovKick?.(1.2);
    if (!G.noRender) this.orb.material.color.setHex(0xffd060);   // the hot ball glows gold on the launcher until it's fired
  }
  seated() {
    const G = this.G; this.pstreakWas = this.pstreak; this.pstreak = 0; this.seatAgo = 0; this.lateOk = !this.jam;
    if (G.noRender || this.pos.z > 0.5 || this.reloadTime() < 0.3) return;
    G.sfx.load?.(); this.recoil = Math.max(this.recoil, 0.2);
  }
  reloadTime() { const G = this.G; return G.m.fireInterval * (G.power.rapid > 0 ? 0.45 : 1) * (G.frenzy > 0 ? 0.6 : 1); }
  spreadNow() { const G = this.G; return G.power.laser > 0 ? 0 : G.m.spread + this.bloom; }

  // Random direction inside a cone of half-angle ang (radians) around dir, uniform over the cap.
  cone(dir, ang) {
    if (ang <= 0) return dir;
    const u = Math.abs(dir.y) < 0.99 ? new THREE.Vector3(0, 1, 0).cross(dir).normalize() : new THREE.Vector3(1, 0, 0).cross(dir).normalize();
    const w = dir.clone().cross(u);
    const a = ang * Math.sqrt(Math.random()), ph = Math.random() * Math.PI * 2;
    return dir.multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a) * Math.cos(ph)).addScaledVector(w, Math.sin(a) * Math.sin(ph)).normalize();
  }

  fire() {
    const G = this.G, S = G.S; this.orbN = this.orbN || 0;
    const M = G.m; const max = M.maxBalls;
    if (this.ammo < 1 || G.balls.playerCount() >= 120 || (M.loneBall && G.balls.playerCount() >= 1)) { if (!this.dryT || this.dryT < performance.now()) { this.dryT = performance.now() + 400; G.sfx.dry?.(); } return; }
    this.ammo -= 1; this.cool = 0.11; this.drumStep++;   // burst gap
    const cam = G.camera;
    cam.getWorldDirection(this.fwd);
    const eye = cam.position;
    // aim where the crosshair actually lands, then fire from the muzzle at that point
    G.balls.aimPoint(eye, this.fwd, this.aim);
    this.mz.set(0, 0.04, this.muzzleZ); this.gun.localToWorld(this.mz);
    G.balls.clampSegment(eye, this.mz, M.radius * 1.3, this.safe);
    const spread = this.spreadNow() * Math.PI / 180;
    if (G.power.laser <= 0) this.bloom = Math.min(M.bloom * 6, this.bloom + M.bloom);
    let shots = (G.power.multi > 0 ? 3 : 1) + M.extraShots;
    if (Math.random() * 100 < M.multi) shots++;
    if (M.loneBall) shots = 1;
    const base = this.aim.clone().sub(this.safe);
    if (base.lengthSq() < 1e-4) base.copy(this.fwd);
    base.normalize();
    for (let i = 0; i < shots; i++) {
      if (i > 0 && G.balls.playerCount() >= 120) break;
      const dir = this.cone(base.clone(), spread);
      if (shots > 1) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - (shots - 1) / 2) * 0.07);
      const hb = G.balls.spawn(this.safe, dir, this.hot ? { dmgMul: 1.6, color: 0xffd060 } : {}); if (hb && this.hot) { this.hot = 0; G.fx.sparks?.(this.safe, 0xffd060, 6, 4); G.sfx.hotShot?.(); G.fovKick?.(2); this.recoil = 1.4; }
    }
    // Void Orb (Reforge chart): every Nth shot is a heavy orb that eats filler and pierces
    if (M.voidOrb && ++this.orbN % (10 - 2 * M.voidOrb) === 0) G.balls.spawn(this.safe, base.clone(), { orb: true, dmgMul: 3, pierce: 2, color: 0xb070ff });
    S.stats.shots++;
    this.recoil = Math.max(this.recoil, 1); this.muzzleT = 0.045; G.sfx.shoot();
    const c = G.balls.colorFor(G.balls.recipe().mods, G.balls.recipe().fus);
    this.orb.material.color.setHex(c); this.flashM.material.color.setHex(c);
  }

  // ---- Slug: a charged heavy shot. Damage grows with the square of the charge; a full charge pierces.
  slug(c) {
    const G = this.G, M = G.m, S = G.S;
    if (this.ammo < 1 || this.cool > 0) return G.sfx.dry?.();
    this.ammo -= 1; this.drumStep++;
    const cam = G.camera; cam.getWorldDirection(this.fwd);
    G.balls.aimPoint(cam.position, this.fwd, this.aim);
    this.mz.set(0, 0.04, this.muzzleZ); this.gun.localToWorld(this.mz);
    G.balls.clampSegment(cam.position, this.mz, M.radius * 2.5, this.safe);
    const dir = this.aim.clone().sub(this.safe); if (dir.lengthSq() < 1e-4) dir.copy(this.fwd); dir.normalize();
    const full = c >= 0.999;
    const b = G.balls.spawn(this.safe, dir, { dmgMul: (1.5 + 6.5 * c * c) * M.chargeDmg, speedMul: 1.15 + 0.25 * c, pierce: (full ? 2 : 0) + M.chargePierce, slug: 1 + 0.9 * c, color: full ? 0xffffff : null });
    if (b) { b.r *= 1 + 0.9 * c; b.m.scale.setScalar(b.r); b.slug = true; }
    S.stats.shots++; S.stats.slugs = (S.stats.slugs || 0) + 1;
    this.recoil = 1.5 + 1.5 * c; this.cool = Math.max(this.cool, 0.3); this.muzzleT = 0.08;
    G.shake(0.15 + 0.35 * c); G.sfx.slug(c); G.buzz?.(full ? 30 : 12); if (full) G.fovKick(3); if (full) G.fx.screenFlash = Math.max(G.fx.screenFlash, 0.12);
  }

  // ---- active abilities: F Barrage (level 5), R Shockwave (level 15)
  barrage() {
    const G = this.G; if (G.S.level < 5) return G.ui.toast('Barrage unlocks at level 5');
    if (G.m.loneBall) { G.ui.toast('Lone Ball trial: no Barrage'); return G.sfx.deny(); }
    if (this.cdF > 0) return G.sfx.deny();
    this.cdF = 35 * G.m.abilityCd;
    const cam = G.camera; cam.getWorldDirection(this.fwd);
    this.mz.set(0, 0.04, this.muzzleZ); this.gun.localToWorld(this.mz);
    G.balls.clampSegment(cam.position, this.mz, G.m.radius * 1.3, this.safe);
    const n = 12 + G.m.barrageAdd;
    for (let i = 0; i < n; i++) {
      const dir = this.fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - (n - 1) / 2) * 0.06);
      dir.y += (Math.random() - 0.5) * 0.12; dir.normalize();
      G.balls.spawn(this.safe, dir, { dmgMul: 1.5 });
    }
    this.recoil = 2; G.shake(0.4); G.sfx.power(); G.fx.screenFlash = 0.15; G.ui.toast('BARRAGE!');
  }
  shockwave() {
    const G = this.G; if (G.S.level < 15) return G.ui.toast('Shockwave unlocks at level 15');
    if (this.cdR > 0) return G.sfx.deny();
    const F = G.layers.front(); if (!F || this.pos.z > F.z + 14) return G.ui.toast('Get closer to the wall');
    this.cdR = 60 * G.m.abilityCd;
    const dmg = G.m.dmg * 8 * G.m.critMul;
    // the shockwave rolls through everything open to the tunnel in the front two layers
    const hit = G.layers.exposed(F).concat(G.layers.exposed(G.layers.map.get(F.n + 1)));
    for (const b of hit) if (!b.dead) G.layers.damage(b, dmg * (b.boss ? 2 : 1), { blast: true, show: false, src: 'Shockwave' });
    G.drops.pullAll(2.5); G.shake(1); G.hitstop(0.1); G.sfx.collapse(); G.fx.screenFlash = 0.4;
    G.fx.explosion(new THREE.Vector3(0, 2.5, F.z + 0.6), 4, 0xffe0a0);
    G.ui.toast('SHOCKWAVE!');
  }

  interact() {
    // every station in reach (big props carry a larger radius `r`); with several in reach, the one you
    // FACE wins, so standing between the refinery and the fabricator looking at the fabricator picks it
    const G = this.G; let best = null, bs = -Infinity;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    for (const s of G.stations()) {
      const dx = s.pos.x - this.pos.x, dz = s.pos.z - this.pos.z, d = Math.hypot(dx, dz), r = s.r || 2.6;
      if (d >= r) continue;
      const dot = d < 0.6 ? 1 : (dx * fx + dz * fz) / d;
      const sc = dot - 0.25 * d / r - (s.locked?.() ? 0.6 : 0);   // a locked station never steals the prompt from an open one
      if (sc > bs) { bs = sc; best = s; }
    }
    this.target = best; this.prompt = best ? `<b>[E]</b> ${best.label()}` : '';
  }
}
