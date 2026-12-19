// Touch controls for phones and tablets: a floating stick on one side, drag-to-look on the other,
// and big buttons for fire, charge, use, jump, the workshop, caches, abilities and pause.
// Feel: FIRE doubles as a look pad (hold it and slide to aim, like the fire button of a mobile
// shooter), look drags get a mild speed curve and optional aim assist, and gyro aiming can add on top.
import { ico } from './art/ui-icons.js';

export function isTouch() {
  return (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
}

// Go fullscreen and lock to landscape (must run inside a tap). Silently does nothing where unsupported.
export function goFullscreen() {
  const d = document.documentElement;
  try {
    const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen?.();
    Promise.resolve(p).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  } catch (e) { /* unsupported */ }
}

// block kinds worth slowing the look for (aim assist friction)
const RICH = new Set(['ore', 'crystal', 'gold', 'lucky', 'keystone', 'capsule', 'mirror', 'ward']);
export const richKind = b => !b || b.dead ? null : b.boss ? 'boss' : RICH.has(b.type) ? 'hi' : null;

export function initTouch(G, I, api) {
  G.touch = true; G.dragLook = true; document.body.classList.add('touch');
  const root = document.createElement('div'); root.id = 'touch';
  root.innerHTML = `<div id="tStick"><i></i></div><div id="tAim"></div>
    <button data-t="fire" class="tb pos big">FIRE</button><button data-t="alt" class="tb pos">CHARGE</button>
    <button data-t="use" class="tb pos">USE</button><button data-t="jump" class="tb pos">JUMP</button>
    <div class="trow"><button data-t="shop" class="tb sm">SHOP</button><button data-t="cache" class="tb sm">CACHE</button><button data-t="bar" class="tb sm">F</button><button data-t="shock" class="tb sm">R</button><button data-t="pause" class="tb sm">II</button></div>`;
  document.body.appendChild(root);
  const rot = document.createElement('div'); rot.id = 'rotate'; rot.innerHTML = '<div><b>↻</b><p>Turn your phone sideways</p><span>The Bore plays in landscape</span></div>'; document.body.appendChild(rot);
  const stick = root.querySelector('#tStick'), knob = stick.querySelector('i'), aimDot = root.querySelector('#tAim');
  const fireBtn = root.querySelector('[data-t="fire"]');
  const cs = () => G.S.settings;
  let stickId = null, sx = 0, sy = 0, stickTap = null, stickP = null, fireId = null; const look = new Map();
  // where the reload was when a finger landed (null if the magazine wasn't dry): a quick still tap is judged there
  const pullAt = () => G.player.ammo < 1 && G.player.pos.z < 0.5 ? G.player.ammo % 1 : null;
  const pullTap = (p, t, e) => { if (p && p.p0 != null && e.type === 'touchend' && performance.now() - p.t0 < 300 && Math.hypot(t.clientX - p.x0, t.clientY - p.y0) < TAP_PX) { I.pullP = p.p0; I.pull = (I.pull | 0) + 1; } };
  const R = 60;
  // which side the stick lives on (swap sides puts it on the right, the buttons on the left)
  const stickSide = x => cs().lefty ? x > innerWidth * 0.6 : x < innerWidth * 0.4;
  G.touchLayout = () => {
    const c = cs(); root.style.setProperty('--s', c.tbSize || 1);
    document.body.classList.toggle('lefty', !!c.lefty);
  };
  G.touchLayout();

  const onBtn = (t, down) => {
    if (t === 'fire') I.fire = down && !G.menuOpen;
    else if (t === 'alt') I.alt = down && !G.menuOpen;
    else if (t === 'jump') I.k.Space = down && !G.menuOpen;
    else if (!down) return;
    else if (t === 'use') G.player.target?.use();
    else if (t === 'shop') G.shopOpen ? api.closeShop() : api.openShop('workshop');
    else if (t === 'cache') G.openCache();
    else if (t === 'bar') G.player.barrage();
    else if (t === 'shock') G.player.shockwave();
    else if (t === 'pause') api.pause(true);
  };
  // A finger's later events go to the element it first touched. If that element is re-rendered away
  // mid-touch (HUD text changes), its events stop bubbling to window, so each element we start a
  // touch on also gets the move/end handlers directly; `seen` keeps them from running twice.
  const seen = new WeakSet(), hooked = new WeakSet();
  const hook = el => {
    if (!el || hooked.has(el) || el === window) return; hooked.add(el);
    el.addEventListener('touchmove', onMove, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  };
  for (const b of root.querySelectorAll('.tb')) {
    b.addEventListener('touchstart', e => {
      e.preventDefault(); e.stopPropagation(); hook(e.target);
      // the fire button is also a look pad: hold it and slide the same thumb to aim while shooting.
      // A second finger landing on it while one already holds it is a tap (the active-reload pull), not a new trigger.
      if (b.dataset.t === 'fire') {
        for (const t of e.changedTouches) {
          const now = performance.now();
          if (fireId === null) { fireId = t.identifier; b.classList.add('on'); onBtn('fire', true); look.set(t.identifier, { x: t.clientX, y: t.clientY, tap: null, dist: 0, fire: true, t: now, x0: t.clientX, y0: t.clientY }); }
          else look.set(t.identifier, { x: t.clientX, y: t.clientY, tap: null, dist: 0, t: now, t0: now, x0: t.clientX, y0: t.clientY, p0: pullAt() });
        }
        return;
      }
      b.classList.add('on'); onBtn(b.dataset.t, true);
    }, { passive: false });
    const up = e => {
      if (e.cancelable) e.preventDefault();
      if (b.dataset.t === 'fire') { if ([...e.changedTouches].some(t => t.identifier === fireId)) { fireId = null; b.classList.remove('on'); onBtn('fire', false); aimDot.classList.remove('on'); } return; }
      b.classList.remove('on'); onBtn(b.dataset.t, false);
    };
    b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
  }
  // settings sliders: a mostly vertical swipe that starts on a slider is a scroll, so undo any change it made
  {
    let sl = null;
    addEventListener('touchstart', e => { const r = e.target.closest?.('input[type=range]'); sl = r ? { r, v: r.value, x: e.touches[0].clientX, y: e.touches[0].clientY, vert: false } : null; }, { capture: true, passive: true });
    addEventListener('touchmove', e => { if (!sl) return; const t = e.touches[0], dx = Math.abs(t.clientX - sl.x), dy = Math.abs(t.clientY - sl.y); if (!sl.vert && dy > 10 && dy > dx * 1.2) { sl.vert = true; } if (sl.vert && sl.r.value !== sl.v) { sl.r.value = sl.v; sl.r.dispatchEvent(new Event('input', { bubbles: true })); } }, { capture: true, passive: true });
    addEventListener('touchend', () => { if (sl?.vert && sl.r.value !== sl.v) { sl.r.value = sl.v; sl.r.dispatchEvent(new Event('input', { bubbles: true })); sl.r.dispatchEvent(new Event('change', { bubbles: true })); } sl = null; }, { capture: true, passive: true });
  }
  // safety net: every new touch lists all fingers still down, so drop any we lost the end of
  addEventListener('touchstart', e => {
    const live = new Set(); for (const t of e.touches) live.add(t.identifier);
    if (stickId !== null && !live.has(stickId)) { stickId = null; stickTap = null; I.ax = I.az = 0; knob.style.transform = ''; stick.classList.remove('on'); }
    for (const id of [...look.keys()]) if (!live.has(id)) look.delete(id);
    if (fireId !== null && !live.has(fireId)) { fireId = null; I.fire = false; fireBtn.classList.remove('on'); aimDot.classList.remove('on'); }
  }, { capture: true, passive: true });
  // portrait: the rotate screen covers everything, so pause the run under it
  const portrait = matchMedia('(orientation: portrait)');
  const onOrient = () => { if (portrait.matches && G.started && !G.paused && !G.menuOpen) api.pause?.(true); };
  portrait.addEventListener?.('change', onOrient); setTimeout(onOrient, 0);
  // first-play coach marks: where to drag to move and to look; each fades once used
  const hint = (id, txt) => { const d = document.createElement('div'); d.id = id; d.className = 'thint'; d.innerHTML = txt; root.appendChild(d); return d; };
  const taught = () => G.S.stats.touchTaught || ((G.S.stats.time || 0) > 900 ? 3 : 0);   // veterans skip the coach marks; bit 1 = moved, bit 2 = looked
  const hM = hint('tHintM', '<b>MOVE</b><br>drag here'), hL = hint('tHintL', '<b>LOOK</b><br>drag this side<br><small>or hold <b>FIRE</b> + slide</small>');
  const teach = bit => { G.S.stats.touchTaught = taught() | bit; (bit === 1 ? hM : hL).style.opacity = 0; };
  if (taught() & 1) hM.style.display = 'none'; if (taught() & 2) hL.style.display = 'none';
  // button-only players never drag: retire the marks after a few minutes of play anyway
  const retire = setInterval(() => { if ((G.S.stats.time || 0) > 150) { if (!(taught() & 1)) teach(1); if (!(taught() & 2)) teach(2); clearInterval(retire); } }, 5000);
  // Gestures. Every finger that lands on the canvas or on a tappable HUD element (the prompt, the
  // XP bar, the mod slots) becomes the stick or a look-drag. A tappable element only acts if that
  // finger lifts again without having moved: resting or dragging a thumb never fires it.
  const LOOK = 2.8, TAP_PX = 12;
  const taps = {
    prompt: () => G.player.target?.use(),
    xp: () => { G.ui.tab = 'Talents'; api.openShop('workshop'); },
    slotA: () => { G.ui.tab = 'Ball Lab'; api.openShop('workshop'); },
    slotB: () => api.cycleSlotB?.(),
    slotC: () => { G.ui.tab = 'Ball Lab'; api.openShop('workshop'); },
    // HUD drawers: the order, the layer readout and the stock
    quest: () => G.ui.toggleDD('quest'),
    depthP: () => G.ui.toggleDD('depthP'),
    purse: () => G.ui.toggleDD('purse'),
  };
  const start = e => {
    e.preventDefault(); hook(e.target);
    const tapFn = taps[e.currentTarget.id];
    for (const t of e.changedTouches) {
      const tap = tapFn ? { fn: tapFn, x: t.clientX, y: t.clientY, t0: performance.now() } : null;
      if (stickSide(t.clientX) && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY; stickTap = tap; stickP = { p0: pullAt(), t0: performance.now(), x0: t.clientX, y0: t.clientY };
        stick.style.left = sx - R + 'px'; stick.style.top = sy - R + 'px'; stick.classList.add('on'); if (!(taught() & 1)) teach(1);
      } else look.set(t.identifier, { x: t.clientX, y: t.clientY, tap, dist: 0, x0: t.clientX, y0: t.clientY, t0: performance.now(), t: performance.now(), p0: pullAt() });
    }
  };
  const canvas = G.renderer.domElement;
  canvas.addEventListener('touchstart', start, { passive: false });
  for (const id in taps) { const el = document.getElementById(id); if (el) { el.style.pointerEvents = 'auto'; el.addEventListener('touchstart', start, { passive: false }); } }
  const moved = (tap, t) => tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > TAP_PX;
  // look gain: the touch sensitivity setting (player.js multiplies by the mouse one, so divide it out),
  // a gentle speed curve (slow drags stay precise, quick flicks turn further) and aim-assist friction
  // while the crosshair sits on loot or a Warden (only for slow, fine adjustments: a flick breaks free)
  const gain = (d, ms) => {
    const c = cs(), v = d / Math.max(4, ms);   // px per ms
    let k = LOOK * (c.tsens || 1) / (c.sens || 1) * (1 + 0.5 * Math.min(1, Math.max(0, (v - 0.5) / 1.5)));
    if (c.assist && G.aimKind && v < 1.2) k *= G.aimKind === 'boss' ? 0.6 : 0.7;
    return k;
  };
  const onMove = e => {
    if (seen.has(e)) return; seen.add(e);
    let mine = false; const now = performance.now();
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        mine = true; if (moved(stickTap, t)) stickTap = null;
        let dx = t.clientX - sx, dy = t.clientY - sy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        I.ax = G.menuOpen ? 0 : dx / R; I.az = G.menuOpen ? 0 : dy / R;
      } else if (look.has(t.identifier)) {
        mine = true; const p = look.get(t.identifier); if (moved(p.tap, t)) p.tap = null;
        const ddx = t.clientX - p.x, ddy = t.clientY - p.y, d = Math.hypot(ddx, ddy);
        if (!G.menuOpen && d > 0) { const k = gain(d, now - p.t); I.dx += ddx * k; I.dy += ddy * k; p.dist += d; if (!(taught() & 2) && p.dist > 20) teach(2); }
        p.x = t.clientX; p.y = t.clientY; p.t = now;
        // the fire thumb slid off the button: a ghost ring under it says it is still firing and aiming
        if (p.fire) { const off = Math.hypot(t.clientX - p.x0, t.clientY - p.y0) > 40 && !G.menuOpen; aimDot.classList.toggle('on', off); if (off) aimDot.style.transform = `translate(${t.clientX}px,${t.clientY}px)`; }
      }
    }
    if (mine && e.cancelable) e.preventDefault();
  };
  addEventListener('touchmove', onMove, { passive: false });
  const end = e => {
    if (seen.has(e)) return; seen.add(e);
    if (e.type === 'touchend') G.gyroAsk?.(true);   // a lifted finger counts as a tap for iOS's motion prompt
    for (const t of e.changedTouches) {
      let tap = null;
      if (t.identifier === stickId) {
        tap = stickTap; stickId = null; stickTap = null; I.ax = I.az = 0; knob.style.transform = ''; stick.classList.remove('on');
        if (!tap) pullTap(stickP, t, e);   // the left thumb can pull the reload too, so the right one never has to stop aiming
      }
      else if (look.has(t.identifier)) {
        const p = look.get(t.identifier); tap = p.tap; look.delete(t.identifier);
        if (p.fire) { aimDot.classList.remove('on'); if (fireId === t.identifier) { fireId = null; I.fire = false; fireBtn.classList.remove('on'); } }
        // a quick, still tap anywhere while reloading is the active-reload pull (judged at touch-down)
        if (!p.fire && !tap) pullTap(p, t, e);
      }
      if (tap && e.type === 'touchend' && !moved(tap, t) && performance.now() - tap.t0 < 350 && !G.menuOpen && G.started) tap.fn();
    }
  };
  G.touchReset = () => {
    stickId = null; stickTap = null; fireId = null; look.clear(); I.ax = I.az = 0; I.fire = false; I.alt = false; I.k.Space = false;
    knob.style.transform = ''; stick.classList.remove('on'); aimDot.classList.remove('on'); root.querySelectorAll('.tb.on').forEach(b => b.classList.remove('on'));
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  addEventListener('blur', () => G.touchReset());

  // ---- gyro aiming (setting, off by default): the phone's rotation rate turns the view, added to drags
  let gyroT = 0, gyroSeen = false, gyroAsked = false;
  const D2R = Math.PI / 180;
  addEventListener('devicemotion', e => {
    const r = e.rotationRate; if (!r || r.beta == null) return; gyroSeen = true;
    const c = cs(), now = performance.now(), dt = gyroT ? Math.min(0.05, (now - gyroT) / 1000) : 0; gyroT = now;
    if (!c.gyro || !dt || !G.started || G.paused || G.menuOpen) return;
    const a = (((screen.orientation?.angle ?? window.orientation ?? 0) % 360) + 360) % 360;
    // rotation (deg/s) about the screen's up axis (turn) and its right axis (tilt), whichever way the phone is held
    let turn, tilt;
    if (a === 90) { turn = r.beta; tilt = -r.gamma; } else if (a === 270) { turn = -r.beta; tilt = r.gamma; }
    else if (a === 180) { turn = -r.gamma; tilt = -r.beta; } else { turn = r.gamma; tilt = r.beta; }
    const dz = v => Math.abs(v) < 1.2 ? 0 : v;   // a still hand drifts a little: ignore it
    const g = 1.5 * (c.gyroSens || 1) * D2R * dt, sv = 0.0022 * (c.sens || 1);
    I.dx -= dz(turn) * g / sv; I.dy -= dz(tilt) * g / sv * (c.invY ? -1 : 1);
  });
  // iOS only hands out motion data after a permission prompt, which must come from a tap
  G.gyroAsk = quiet => {
    if (!cs().gyro || (quiet && gyroAsked)) return; gyroAsked = true;
    const DM = window.DeviceMotionEvent;
    if (DM && typeof DM.requestPermission === 'function') DM.requestPermission().then(s => { if (s !== 'granted') G.ui.toast('Gyro aiming needs motion access: allow it in your browser settings'); }).catch(() => {});
    if (!quiet) setTimeout(() => { if (!gyroSeen && cs().gyro) G.ui.toast('No gyroscope found: gyro aiming does nothing on this device'); }, 1500);
  };

  // ---- aim assist magnetism: while a thumb is aiming, a Warden near the crosshair pulls it in a little
  let lastT = performance.now();
  const tmp = { x: 0, y: 0, z: 0 };
  const magnet = () => {
    const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    if (!cs().assist || !look.size || G.menuOpen || G.paused || G.player.pos.z > 0.5) return;
    const B = G.layers.boss?.(); if (!B) return;
    const P = G.player, cam = G.camera.position;
    tmp.x = B.cx - cam.x; tmp.y = B.cy - cam.y; tmp.z = B.cz - cam.z;
    const want = Math.atan2(-tmp.x, -tmp.z), wantP = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z));
    let dy = want - P.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = wantP - P.pitch;
    const ang = Math.hypot(dy, dp), CONE = 0.16;   // ~9 degrees
    if (ang < 0.01 || ang > CONE) return;
    const k = Math.min(1, dt * 2.2 * (1 - ang / CONE));
    P.yaw += dy * k; P.pitch += dp * k;
  };

  // hide the overlay while menus are up
  const btn = t => root.querySelector(`[data-t="${t}"]`), st = {};
  const ICON_OF = { shop: 'shop', cache: 'cache_core', bar: 'barrage', shock: 'shockwave', pause: 'pause', alt: 'charge' };
  const put = (t, show, label) => { const k = t + show + label; if (st[t] === k) return; st[t] = k; const b = btn(t); b.style.display = show ? '' : 'none'; b.innerHTML = (ICON_OF[t] ? ico(ICON_OF[t], 16) : '') + label; };
  G.touchSync = () => {
    const on = G.started && !G.menuOpen && !(G.boonOpen && G.boonOpen()) && !(G.cacheOpen && G.cacheOpen());
    if (root.classList.contains('on') !== on) root.classList.toggle('on', on);
    if (!on) { lastT = performance.now(); return; }
    magnet();
    const S = G.S, P = G.player, cn = (S.caches.iron || 0) + (S.caches.silver || 0) + (S.caches.core || 0);
    const front = P.pos.z < 0.5;   // abilities only matter at the wall: hide them in camp
    put('bar', S.level >= 5 && front, P.cdF > 0 ? Math.ceil(P.cdF) + 's' : 'BARRAGE');
    put('shock', S.level >= 15 && front, P.cdR > 0 ? Math.ceil(P.cdR) + 's' : 'SHOCK');
    put('cache', cn > 0, `CACHE ${cn}`);
    put('alt', S.level >= 8, 'CHARGE');
    put('use', !!P.target, 'USE');
    // the SHOP button wears a count of upgrades you can afford; it pulses while the current order wants one
    const an = Math.min(9, G.ui.affordN()), q = G.quest?.(), want = an > 0 && q && ['reload', 'magazine', 'drill', 'rubber', 'ups'].includes(q.v);
    put('fire', true, 'FIRE'); put('shop', true, an ? `SHOP<em class="bdg">${an}</em>` : 'SHOP');
    if (st.want !== want) { st.want = want; btn('shop').classList.toggle('want', want); } put('pause', true, ''); btn('fire').classList.toggle('auto', !!S.settings.autofire);
  };
}
