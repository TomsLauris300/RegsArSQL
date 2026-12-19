// Touch controls for phones and tablets: a floating stick on the left, drag-to-look on the right,
// and big buttons for fire, charge, use, jump, the workshop, caches, abilities and pause.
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

export function initTouch(G, I, api) {
  G.touch = true; G.dragLook = true; document.body.classList.add('touch');
  const root = document.createElement('div'); root.id = 'touch';
  root.innerHTML = `<div id="tStick"><i></i></div>
    <button data-t="fire" class="tb big">FIRE</button><button data-t="alt" class="tb">CHARGE</button>
    <button data-t="use" class="tb">USE</button><button data-t="jump" class="tb">JUMP</button>
    <div class="trow"><button data-t="shop" class="tb sm">SHOP</button><button data-t="cache" class="tb sm">CACHE</button><button data-t="bar" class="tb sm">F</button><button data-t="shock" class="tb sm">R</button><button data-t="pause" class="tb sm">II</button></div>`;
  document.body.appendChild(root);
  const rot = document.createElement('div'); rot.id = 'rotate'; rot.innerHTML = '<div><b>↻</b><p>Turn your phone sideways</p><span>The Bore plays in landscape</span></div>'; document.body.appendChild(rot);
  const stick = root.querySelector('#tStick'), knob = stick.querySelector('i');
  let stickId = null, sx = 0, sy = 0; const look = new Map();
  const R = 60;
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
  for (const b of root.querySelectorAll('.tb')) {
    b.addEventListener('touchstart', e => {
      e.preventDefault(); e.stopPropagation(); b.classList.add('on'); onBtn(b.dataset.t, true);
      // the fire button is also a look pad: hold it and slide the same thumb to aim while shooting
      if (b.dataset.t === 'fire') for (const t of e.changedTouches) look.set(t.identifier, { x: t.clientX, y: t.clientY, tap: null, dist: 0, fire: true });
    }, { passive: false });
    const up = e => { e.preventDefault(); b.classList.remove('on'); onBtn(b.dataset.t, false); };
    b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
  }
  // settings sliders: a mostly vertical swipe that starts on a slider is a scroll, so undo any change it made
  {
    let sl = null;
    addEventListener('touchstart', e => { const r = e.target.closest?.('input[type=range]'); sl = r ? { r, v: r.value, x: e.touches[0].clientX, y: e.touches[0].clientY, vert: false } : null; }, { capture: true, passive: true });
    addEventListener('touchmove', e => { if (!sl) return; const t = e.touches[0], dx = Math.abs(t.clientX - sl.x), dy = Math.abs(t.clientY - sl.y); if (!sl.vert && dy > 10 && dy > dx * 1.2) { sl.vert = true; } if (sl.vert && sl.r.value !== sl.v) { sl.r.value = sl.v; sl.r.dispatchEvent(new Event('input', { bubbles: true })); } }, { capture: true, passive: true });
    addEventListener('touchend', () => { if (sl?.vert && sl.r.value !== sl.v) { sl.r.value = sl.v; sl.r.dispatchEvent(new Event('input', { bubbles: true })); sl.r.dispatchEvent(new Event('change', { bubbles: true })); } sl = null; }, { capture: true, passive: true });
  }
  // portrait: the rotate screen covers everything, so pause the run under it
  const portrait = matchMedia('(orientation: portrait)');
  const onOrient = () => { if (portrait.matches && G.started && !G.paused && !G.menuOpen) api.pause?.(true); };
  portrait.addEventListener?.('change', onOrient); setTimeout(onOrient, 0);
  // first-play coach marks: where to drag to move and to look; each fades once used
  const hint = (id, txt, css) => { const d = document.createElement('div'); d.id = id; d.className = 'thint'; d.innerHTML = txt; d.style.cssText = css; root.appendChild(d); return d; };
  const taught = () => G.S.stats.touchTaught || ((G.S.stats.time || 0) > 900 ? 3 : 0);   // veterans skip the coach marks   // bit 1 = moved, bit 2 = looked
  const hM = hint('tHintM', '<b>MOVE</b><br>drag here', 'left:8%;bottom:16%'), hL = hint('tHintL', '<b>LOOK</b><br>drag anywhere here', 'right:22%;top:42%');
  const teach = bit => { G.S.stats.touchTaught = taught() | bit; (bit === 1 ? hM : hL).style.opacity = 0; };
  if (taught() & 1) hM.style.display = 'none'; if (taught() & 2) hL.style.display = 'none';
  // button-only players never drag: retire the marks after a few minutes of play anyway
  const retire = setInterval(() => { if ((G.S.stats.time || 0) > 150) { if (!(taught() & 1)) teach(1); if (!(taught() & 2)) teach(2); clearInterval(retire); } }, 5000);
  // Gestures. Every finger that lands on the canvas or on a tappable HUD element (the prompt, the
  // XP bar, the mod slots) becomes the stick (left 40%) or a look-drag. A tappable element only
  // acts if that finger lifts again without having moved: resting or dragging a thumb never fires it.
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
    e.preventDefault();
    const tapFn = taps[e.currentTarget.id];
    for (const t of e.changedTouches) {
      const tap = tapFn ? { fn: tapFn, x: t.clientX, y: t.clientY, t0: performance.now() } : null;
      if (t.clientX < innerWidth * 0.4 && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY; stickTap = tap;
        stick.style.left = sx - R + 'px'; stick.style.top = sy - R + 'px'; stick.classList.add('on'); if (!(taught() & 1)) teach(1);
      } else look.set(t.identifier, { x: t.clientX, y: t.clientY, tap, dist: 0, x0: t.clientX, y0: t.clientY, t0: performance.now(), p0: G.player.ammo < 1 ? G.player.ammo % 1 : null });
    }
  };
  const canvas = G.renderer.domElement;
  canvas.addEventListener('touchstart', start, { passive: false });
  for (const id in taps) { const el = document.getElementById(id); if (el) { el.style.pointerEvents = 'auto'; el.addEventListener('touchstart', start, { passive: false }); } }
  let stickTap = null;
  const moved = (tap, t) => tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > TAP_PX;
  addEventListener('touchmove', e => {
    let mine = false;
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        mine = true; if (moved(stickTap, t)) stickTap = null;
        let dx = t.clientX - sx, dy = t.clientY - sy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        I.ax = G.menuOpen ? 0 : dx / R; I.az = G.menuOpen ? 0 : dy / R;
      } else if (look.has(t.identifier)) {
        mine = true; const p = look.get(t.identifier); if (moved(p.tap, t)) p.tap = null;
        const k = LOOK;   // the sensitivity setting scales this again in player.js
        if (!G.menuOpen) { I.dx += (t.clientX - p.x) * k; I.dy += (t.clientY - p.y) * k; p.dist += Math.hypot(t.clientX - p.x, t.clientY - p.y); if (!(taught() & 2) && p.dist > 20) teach(2); }
        p.x = t.clientX; p.y = t.clientY;
      }
    }
    if (mine) e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      let tap = null;
      if (t.identifier === stickId) { tap = stickTap; stickId = null; stickTap = null; I.ax = I.az = 0; knob.style.transform = ''; stick.classList.remove('on'); }
      else if (look.has(t.identifier)) {
        const p = look.get(t.identifier); tap = p.tap; look.delete(t.identifier);
        // a quick, still tap on the look side while reloading is the active-reload pull (judged at touch-down)
        if (!p.fire && !tap && p.p0 != null && e.type === 'touchend' && performance.now() - p.t0 < 300 && Math.hypot(t.clientX - p.x0, t.clientY - p.y0) < TAP_PX && G.player.ammo < 1) { I.pullP = p.p0; I.pull = (I.pull | 0) + 1; }
      }
      if (tap && e.type === 'touchend' && !moved(tap, t) && performance.now() - tap.t0 < 350 && !G.menuOpen && G.started) tap.fn();
    }
  };
  G.touchReset = () => { stickId = null; stickTap = null; look.clear(); I.ax = I.az = 0; I.fire = false; I.alt = false; knob.style.transform = ''; stick.classList.remove('on'); root.querySelectorAll('.tb.on').forEach(b => b.classList.remove('on')); };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  // hide the overlay while menus are up
  const btn = t => root.querySelector(`[data-t="${t}"]`), st = {};
  const ICON_OF = { shop: 'shop', cache: 'cache_core', bar: 'barrage', shock: 'shockwave', pause: 'pause', alt: 'charge' };
  const put = (t, show, label) => { const k = t + show + label; if (st[t] === k) return; st[t] = k; const b = btn(t); b.style.display = show ? '' : 'none'; b.innerHTML = (ICON_OF[t] ? ico(ICON_OF[t], 16) : '') + label; };
  G.touchSync = () => {
    const on = G.started && !G.menuOpen && !(G.boonOpen && G.boonOpen()) && !(G.cacheOpen && G.cacheOpen());
    if (root.classList.contains('on') !== on) root.classList.toggle('on', on);
    if (!on) return;
    const S = G.S, P = G.player, cn = (S.caches.iron || 0) + (S.caches.silver || 0) + (S.caches.core || 0);
    const front = P.pos.z < 0.5;   // abilities only matter at the wall: hide them in camp
    put('bar', S.level >= 5 && front, P.cdF > 0 ? Math.ceil(P.cdF) + 's' : 'BARRAGE');
    put('shock', S.level >= 15 && front, P.cdR > 0 ? Math.ceil(P.cdR) + 's' : 'SHOCK');
    put('cache', cn > 0, `CACHE ${cn}`);
    put('alt', S.level >= 8, 'CHARGE');
    put('use', !!P.target, 'USE');
    put('fire', true, 'FIRE'); put('shop', true, 'SHOP'); put('pause', true, ''); btn('fire').classList.toggle('auto', !!S.settings.autofire);
  };
}
