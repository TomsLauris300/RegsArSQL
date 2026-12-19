// Game-feel sequences that live in the 3D world: the sack emptying into the refinery hopper, the
// furnace flaring, refined goods and coins flying to the HUD, the cart ride (lurch, sway, rail clacks,
// brake) and a nudge when lots of blocks pop at once. All of it is cosmetic: game state is already
// final when a sequence starts, so nothing here blocks input or can desync a save.
import * as THREE from 'three';
import { flyIcon, countTo, countHint, popText, bump } from './anim.js';
import { fmtBig } from './config.js';

const STREAM = 24;
const REFINED = { ore: 'bar', crystal: 'lens', gold: 'ingot', scrap: 'scrap' };
const TALLY = { ore: 'ORE', crystal: 'CRYSTAL', gold: 'GOLD', scrap: 'SCRAP' };
const $ = id => document.getElementById(id);
const smooth = t => t * t * (3 - 2 * t);

export class Juice {
  constructor(G) {
    this.G = G; this.items = []; this.pool = []; this.timers = [];
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.steam = new THREE.Color(0xd8d4cc);
    this.ride = null; this.blocks0 = -1; this.breakCd = 0;
  }
  get off() { return !!this.G.noRender; }
  // flying items are plain transforms drawn by the batched FX layer (draw() below), like drops
  sprite(res) {
    const m = this.pool.pop() || { position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), visible: true };
    m.visible = true; return m;
  }
  draw(fx) {
    const I = fx.F.icon, cut = fx.cut;
    for (const it of this.items) {
      const m = it.m; if (!m || !m.visible) continue;
      const f = I[it.res] || I.ore; if (f == null) continue;
      cut.push(m.position.x, m.position.y, m.position.z, m.scale.x, m.scale.y, 0, 1, 1, 1, 1, f);
    }
  }
  later(t, fn) { this.timers.push({ t, fn }); }
  screen(p) {
    const s = this.v2.copy(p).project(this.G.camera);
    if (s.z > 1 || Math.abs(s.x) > 1.1 || Math.abs(s.y) > 1.1) return null;
    return { x: (s.x * 0.5 + 0.5) * innerWidth, y: (-s.y * 0.5 + 0.5) * innerHeight };
  }

  // ------------------------------------------------------------ unloading
  // C: item counts per resource, n: items in the sack (both before the state was cleared)
  unload(how, C, n) {
    if (this.off || n <= 0) return;
    const G = this.G, touch = !!G.touch;
    const k = Math.min(n, how === 'auto' ? 6 : how === 'chute' ? 10 : touch ? 14 : 20);
    // pick sprites in proportion to what was carried
    const order = []; const kinds = Object.keys(C).filter(r => C[r] > 0);
    for (let i = 0; i < k; i++) { let acc = 0; const want = (i + 0.5) / k * n; for (const r of kinds) { acc += C[r]; if (want <= acc) { order.push(r); break; } } if (order.length <= i) order.push(kinds[0] || 'ore'); }
    for (let i = order.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
    // items leave from just in front of you, low, so they read as thrown, not as a sprite in your face
    const chest = G.player.chest().clone(), fw = new THREE.Vector3(); G.camera.getWorldDirection(fw); fw.y = 0; fw.normalize();
    chest.addScaledVector(fw, 1.1); chest.y -= 0.35;
    let to, gap, dur, arc;
    if (how === 'chute') { to = new THREE.Vector3(-2.4, 0.5, G.frontCart.position.z); gap = 0.04; dur = 0.34; arc = 0.9; }
    else if (how === 'auto') { to = chest.clone().add(new THREE.Vector3(0, 3.5, 7)); gap = 0.03; dur = 0.4; arc = 0.4; G.sfx.pneu?.(); }
    else { to = new THREE.Vector3(6.0, 2.0, 6.4); gap = Math.min(0.065, 0.95 / k); dur = 0.45; arc = 0.7; }
    const sack = $('sack');
    if (sack) countHint(sack, { from: n, dur: Math.round((gap * k + dur) * 1000) });
    order.forEach((res, i) => {
      const from = chest.clone().add(this.v.set((Math.random() - 0.5) * 0.4, 0, 0));
      const tgt = to.clone().add(this.v.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.4));
      const ctrl = from.clone().lerp(tgt, 0.5); ctrl.y = Math.max(from.y, tgt.y) + arc;
      this.items.push({ res, from, ctrl, tgt, t: -i * gap, dur, m: null, i, how, last: i === k - 1, s: 0.2 });
    });
    if (how === 'auto') return;
    // the furnace answers once the last item drops in
    const end = gap * k + dur + 0.05;
    this.later(end, () => this.flare(how, C));
  }
  flare(how, C) {
    const G = this.G, S = G.S;
    if (how === 'chute') { G.fx.sparks(new THREE.Vector3(-2.4, 0.7, G.frontCart.position.z), 0xffb347, 12, 4); G.sfx.pneu?.(); return; }
    const top = new THREE.Vector3(6.0, 2.4, 6.4), face = new THREE.Vector3(6.0, 0.9, 7.65);
    G.furnaceFlare = 1.4; G.sfx.furnace?.(); G.shake(0.12);
    G.fx.sparks(face, 0xff9a2e, 18, 4.5); G.fx.sparks(top, 0xffd27a, 8, 3);
    for (let i = 0; i < (G.touch ? 2 : 4); i++) G.fx.dust(this.v.set(6.0 + (Math.random() - 0.5) * 0.9, 2.3 + i * 0.25, 6.4 + (Math.random() - 0.5) * 0.6), this.steam, 0.45 + Math.random() * 0.3, 0.8 + Math.random() * 0.4, i * 0.1);
    // refined goods pop out of the furnace mouth and fly to the STOCK readout
    const at = this.screen(face) || { x: innerWidth * 0.5, y: innerHeight * 0.55 };
    const ware = () => { const w = $('ware'); return w && w.getClientRects().length ? w : $('sack'); };   // the stock drawer may be shut
    let d = 0;
    for (const r in C) {
      if (!(C[r] > 0) || !REFINED[r]) continue;
      const c = Math.min(4, 1 + Math.floor(Math.log2(C[r] + 1)));
      for (let i = 0; i < c; i++, d += 0.06) flyIcon(REFINED[r], at, ware, { delay: d, burst: true, size: G.touch ? 24 : 30, pop: 1.9, dur: 0.6, onLand: () => G.sfx.coin?.(i) });
    }
    // the tally stands to the left of the furnace mouth: the goods burst up and right to the STOCK readout, so they never cross it
    const tot = Object.values(C).reduce((a, b) => a + (b || 0), 0), y0 = Math.max(60, at.y - 120), tx = Math.max(130, Math.min(innerWidth - 130, at.x - 170));
    popText(`+${tot} INTO THE FURNACE`, { x: tx, y: y0 }, 'gold', 1500, { rise: 14 });
    // the delivery tally: one line per kind, ticking in one after another
    const kinds = Object.keys(C).filter(r => C[r] > 0).sort((a, b) => C[b] - C[a]).slice(0, 4);
    kinds.forEach((r, i) => this.later(0.16 + i * 0.15, () => { popText(`${TALLY[r] || r.toUpperCase()}  x${C[r]}`, { x: tx, y: y0 + 34 + i * 28 }, 'tally', 1350 - i * 120, { rise: 8 }); G.sfx.tick?.(8 + i * 4); }));
    // a personal best for one trip
    const best = S.stats.bestHaul || 0;
    if (tot > best) { S.stats.bestHaul = tot; if (best >= 10) this.later(0.2 + kinds.length * 0.15, () => { popText('BIGGEST HAUL!', { x: tx, y: y0 - 34 }, 'gold stamp', 1300, { slam: true }); G.sfx.levelup?.(); G.buzz?.([15, 30, 15]); }); }
  }

  // ------------------------------------------------------------ selling: coins burst to the credits
  sell(got, srcEl, streak = 0) {
    if (this.off || !(got > 0)) return;
    const G = this.G, S = G.S;
    const shopOn = $('shop')?.classList.contains('on');
    const target = () => (shopOn ? ($('wallet')?.querySelector('b') || $('cr')) : $('cr'));
    const src = srcEl && srcEl.getBoundingClientRect ? srcEl : null;
    const r = src ? src.getBoundingClientRect() : null;
    const at = r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight * 0.6 };
    // back-to-back sales build a streak: more coins, a climbing chime (audio.js) and a counted callout
    const n = Math.max(4, Math.min((G.touch ? 9 : 14) + 2 * Math.min(streak, 3), 3 + Math.round(Math.log2(got + 1)) + streak));
    for (let i = 0; i < n; i++) flyIcon('cr', at, target, { delay: i * 0.035, burst: true, size: G.touch ? 22 : 26, pop: 1.8, dur: 0.5 + Math.random() * 0.15, onLand: () => G.sfx.coin?.(i + streak) });
    popText(streak ? `+${fmtBig(got)} cr  x${streak + 1}` : `+${fmtBig(got)} cr`, { x: at.x, y: Math.max(40, at.y - 24) }, streak >= 2 ? 'gold combo' : 'gold', 1100);
    if (streak >= 2) { requestAnimationFrame(() => bump($('wallet'), 1.15)); G.buzz?.(10 + 4 * Math.min(streak, 5)); }
    const old = S.credits - got, hold = 480;
    if ($('cr')) countHint($('cr'), { hold, dur: 700 });
    // the shop wallet is re-rendered as HTML: count its credits up once it is back on the page
    requestAnimationFrame(() => { const b = shopOn && $('wallet')?.querySelector('b'); if (b) { countTo(b, old, fmtBig); countTo(b, S.credits, fmtBig, { hold, dur: 700 }); } });
  }

  // ------------------------------------------------------------ income the broker makes on its own
  // a small green "+123" under the credits so automatic sales are seen, not just a number creeping up
  income(got) {
    if (this.off || !(got > 0) || this.G.manual) return;
    const now = performance.now(); this.incAcc = (this.incAcc || 0) + got;
    if (now - (this.incT || 0) < 1200) return; this.incT = now;
    const cr = $('cr'), r = cr && cr.getBoundingClientRect(); if (!r || !r.width) { this.incAcc = 0; return; }
    popText(`+${fmtBig(this.incAcc)}`, { x: r.left + r.width / 2 + 10, y: r.bottom + 12 }, 'good', 900, { rise: 18 }); this.incAcc = 0;
    this.G.sfx.coin?.(0);
  }

  // ------------------------------------------------------------ a combo runs out: bank it with a callout
  comboEnd(n) {
    const G = this.G;
    if (this.off || G.manual || n < 15 || G.menuOpen || G.player.pos.z > 0.5) return;
    const best = n >= 25 && n >= (G.S.stats.bestCombo || 0);
    popText(best ? `x${n} COMBO · BEST!` : `x${n} COMBO`, { x: innerWidth / 2, y: innerHeight * (G.touch ? 0.3 : 0.36) }, best ? 'gold combo' : 'combo', 1000, { rise: 30 });
    G.sfx.coin?.(Math.min(12, n / 10)); if (best) G.sfx.levelup?.();
  }

  // ------------------------------------------------------------ layer cleared: the dig drops a level
  // a stamped callout, a short sting over the collapse rumble, the depth readout punches. Never blocks play.
  layerClear(n, special) {
    if (this.off || this.G.manual) return false;
    const G = this.G;
    G.sfx.clear?.(n);
    bump($('layer'), 1.7, 380);
    G.fx.screenFlash = Math.max(G.fx.screenFlash || 0, 0.12);
    G.buzz?.([12, 40, 24]);
    const stamp = () => popText(`LAYER ${n} CLEARED`, { x: innerWidth / 2, y: innerHeight * (G.touch ? 0.58 : 0.33) }, 'gold combo stamp', special ? 1000 : 1400, { slam: true });
    if (G.ui.callout) G.ui.callout(stamp, 700, 'stamp'); else stamp();
    return true;
  }

  // ------------------------------------------------------------ purchases
  // back-to-back purchases climb a note each (sfx.buy(n)); the bought card glows and punches, its level
  // pops, a few coins leave the wallet for it and the wallet counts down instead of snapping
  buyStreak() { const now = performance.now(); this.buyN = now - (this.buyT || 0) < 1500 ? (this.buyN || 0) + 1 : 0; this.buyT = now; return this.buyN; }
  bought(key, label, cr0) {
    if (this.off || typeof requestAnimationFrame !== 'function') return;
    const G = this.G, S = G.S;
    requestAnimationFrame(() => {
      const body = $('shopBody'), card = body && body.querySelector(`[data-k="${key}"]`);
      if (!card || !card.animate) return;
      card.animate([{ transform: 'scale(1.05)', boxShadow: '0 0 0 2px #ffd25a, 0 0 24px rgba(255,190,60,.85)' }, { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,190,60,0)' }], { duration: 460, easing: 'cubic-bezier(.2,1.6,.4,1)' });
      const lv = card.querySelector('.lv') || card.querySelector('.t .small');
      if (lv) { bump(lv, 1.7, 320); lv.animate([{ color: '#fff6c0', textShadow: '0 0 10px #ffd25a' }, { color: '', textShadow: 'none' }], { duration: 600 }); }
      const pip = card.querySelector('.pip i'); if (pip) pip.animate([{ filter: 'brightness(2.6)' }, { filter: 'brightness(1)' }], { duration: 520 });
      const r = (lv || card).getBoundingClientRect();
      if (label && r.width) popText(label, { x: r.left - 30, y: r.top + r.height / 2 + 4 }, 'lvup', 800, { rise: 14 });
      const w = $('wallet')?.querySelector('b');
      if (w) {
        for (let i = 0; i < 3; i++) flyIcon('cr', w, card, { delay: i * 0.05, size: G.touch ? 18 : 22, dur: 0.3, pop: 1.3, bump: false, lift: 30, spread: 0.2 });
        if (cr0 != null && cr0 > S.credits) { countTo(w, cr0, fmtBig); countTo(w, S.credits, fmtBig, { dur: 380 }); }
      }
    });
  }

  // ------------------------------------------------------------ cart ride
  depart(toFront) {
    if (this.off) return;
    const G = this.G; G.fovKick(7); G.sfx.whoosh?.(1.1); G.shake(0.12);
    this.lurch = 0.4; this.railT = 0; this.railN = 0;
  }
  // called once the fade is black and the player has been placed at the destination
  arrive(toFront) {
    if (this.off) return;
    const G = this.G, P = G.player;
    const cart = toFront ? G.frontCart : G.world.campCart;
    if (!cart) return;
    const dest = P.pos.clone(), yaw = P.yaw;
    const cartEnd = toFront ? cart.position.z : 4.2;
    const dir = toFront ? -1 : 1, L = 9;
    this.ride = { t: 0, dur: 1.5, hop: 0.35, dest, yaw, cart, cartEnd, cartStart: cartEnd - dir * L, dir, travelYaw: toFront ? 0 : Math.PI };
    P.yaw = this.ride.travelYaw;
    this.railT = 0; this.railN = 0;
  }
  updateRide(dt) {
    const R = this.ride, G = this.G, P = G.player, cam = G.camera;
    R.t += dt; const run = R.dur, t = Math.min(1, R.t / run);
    // cart decelerates into the stop (ease-out), then you hop out to the platform
    const k = 1 - Math.pow(1 - t, 2.4), speed = (1 - t) * 2.4;
    const cz = R.cartStart + (R.cartEnd - R.cartStart) * k;
    R.cart.position.z = cz;
    const hop = t >= 1 ? Math.min(1, (R.t - run) / R.hop) : 0, h = smooth(hop);
    const seat = this.v.set(0, 0.45, cz + R.dir * -0.1);
    P.pos.set(seat.x + (R.dest.x - seat.x) * h, seat.y * (1 - h) + Math.sin(h * Math.PI) * 0.35, seat.z + (R.dest.z - seat.z) * h);
    if (hop > 0) { const dy = ((R.yaw - R.travelYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; P.yaw = R.travelYaw + dy * h; }
    // rail joints: clack-clack pairs that slow down with the cart
    if (t < 1) {
      this.railT -= dt * (0.4 + speed * 3.2);
      if (this.railT <= 0) { this.railN++; this.railT = this.railN % 2 ? 0.18 : 1; G.sfx.rail?.(this.railN % 2 === 0); this.jolt = 1; }
    }
    if (t >= 1 && !R.braked) { R.braked = true; G.sfx.brake?.(); G.shake(0.25); G.fx.sparks(this.v2.set(0.7, 0.1, cz), 0xffc26a, 8, 3); G.fx.sparks(this.v2.set(-0.7, 0.1, cz), 0xffc26a, 8, 3); }
    // camera: re-place it from the scripted position with sway and joint bumps
    this.jolt = Math.max(0, (this.jolt || 0) - dt * 9);
    const sh = G.S.settings.shake ?? 1, sway = (1 - h) * sh;
    cam.position.set(P.pos.x, P.pos.y + 1.6 - this.jolt * 0.03 * sh + Math.sin(R.t * 9) * 0.012 * speed * sh, P.pos.z);
    cam.rotation.y = P.yaw;
    cam.rotation.z = Math.sin(R.t * 5.3) * 0.022 * sway * (0.3 + speed) + (t >= 1 ? 0 : 0);
    if (hop >= 1) { cam.rotation.z = 0; P.pos.copy(R.dest); P.yaw = R.yaw; this.ride = null; }
  }

  // ------------------------------------------------------------ per-frame
  update(dt) {
    if (this.off) return;
    const G = this.G;
    for (let i = this.timers.length - 1; i >= 0; i--) { const tm = this.timers[i]; tm.t -= dt; if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); } }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.t += dt;
      if (it.t < 0) continue;
      if (!it.m) it.m = this.sprite(it.res);
      const u = Math.min(1, it.t / it.dur), a = 1 - u;
      it.m.position.set(a * a * it.from.x + 2 * a * u * it.ctrl.x + u * u * it.tgt.x, a * a * it.from.y + 2 * a * u * it.ctrl.y + u * u * it.tgt.y, a * a * it.from.z + 2 * a * u * it.ctrl.z + u * u * it.tgt.z);
      const s = it.s * (u < 0.15 ? 0.6 + 2.7 * u : it.how === 'auto' ? 1 - u * 0.8 : 1 - Math.max(0, u - 0.8) * 2.5);
      it.m.scale.set(s, s, 1);
      if (u >= 1) {
        it.m.visible = false; this.pool.push(it.m); this.items.splice(i, 1);
        if (it.how !== 'auto') { G.sfx.tick?.(it.i); if (it.i % 3 === 0) G.fx.sparks(it.tgt, it.how === 'chute' ? 0xffb347 : 0xff9a2e, 2, 2); }
      }
    }
    // the furnace flare fades back to the refinery's own glow
    if (G.furnaceFlare > 0) G.furnaceFlare = Math.max(0, G.furnaceFlare - dt * 1.1);
    // the pre-fade lurch: a small dip forward as the cart kicks off
    if (this.lurch > 0) { this.lurch -= dt; G.camera.rotation.x += Math.sin((0.4 - this.lurch) / 0.4 * Math.PI) * 0.035 * (G.S.settings.shake ?? 1); }
    if (this.ride) this.updateRide(dt);
    // many blocks popping in one frame (collapses, chains): a tiny nudge so it registers in the hands
    const b = G.S.stats.blocks; this.breakCd -= dt;
    if (this.blocks0 >= 0 && b - this.blocks0 >= 4 && this.breakCd <= 0) { G.shake(Math.min(0.3, 0.05 * (b - this.blocks0))); this.breakCd = 0.25; }
    this.blocks0 = b;
  }
  // ride state for the HUD/stations (E prompts are ignored while the cart is rolling)
  get riding() { return !!this.ride; }
}
