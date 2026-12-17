// Touch controls for phones and tablets: a floating stick on the left, drag-to-look on the right,
// and big buttons for fire, charge, use, jump, the workshop, caches, abilities and pause.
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
  // the interaction prompt doubles as a button
  const pr = document.getElementById('prompt');
  if (pr) { pr.style.pointerEvents = 'auto'; pr.addEventListener('touchstart', e => { e.preventDefault(); if (!G.menuOpen) G.player.target?.use(); }, { passive: false }); }
  // the XP bar opens Talents (there is no T key on a phone)
  const xp = document.getElementById('xp');
  if (xp) xp.addEventListener('touchstart', e => { e.preventDefault(); if (!G.menuOpen && G.started) { G.ui.tab = 'Talents'; api.openShop('workshop'); } }, { passive: false });
  // tap a mod slot: slot B cycles mods (Q), the others open the Ball Lab
  for (const id of ['slotA', 'slotB', 'slotC']) {
    const el = document.getElementById(id); if (!el) continue; el.style.pointerEvents = 'auto';
    el.addEventListener('touchstart', e => { e.preventDefault(); if (G.menuOpen || !G.started) return; if (id === 'slotB' && api.cycleSlotB) api.cycleSlotB(); else { G.ui.tab = 'Ball Lab'; api.openShop('workshop'); } }, { passive: false });
  }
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
    b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); onBtn(b.dataset.t, true); }, { passive: false });
    const up = e => { e.preventDefault(); b.classList.remove('on'); onBtn(b.dataset.t, false); };
    b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
  }
  // first-play coach marks: where to drag to move and to look; each fades once used
  const hint = (id, txt, css) => { const d = document.createElement('div'); d.id = id; d.className = 'thint'; d.innerHTML = txt; d.style.cssText = css; root.appendChild(d); return d; };
  const taught = () => G.S.stats.touchTaught || 0;   // bit 1 = moved, bit 2 = looked
  const hM = hint('tHintM', '<b>MOVE</b><br>drag here', 'left:8%;bottom:22%'), hL = hint('tHintL', '<b>LOOK</b><br>drag anywhere here', 'right:24%;top:30%');
  const teach = bit => { G.S.stats.touchTaught = taught() | bit; (bit === 1 ? hM : hL).style.opacity = 0; };
  if (taught() & 1) hM.style.display = 'none'; if (taught() & 2) hL.style.display = 'none';
  const canvas = G.renderer.domElement;
  canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.4 && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY;
        stick.style.left = sx - R + 'px'; stick.style.top = sy - R + 'px'; stick.classList.add('on'); if (!(taught() & 1)) teach(1);
      } else look.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        I.ax = G.menuOpen ? 0 : dx / R; I.az = G.menuOpen ? 0 : dy / R;
      } else if (look.has(t.identifier)) {
        const p = look.get(t.identifier);
        if (!G.menuOpen) { I.dx += (t.clientX - p.x) * 1.6; I.dy += (t.clientY - p.y) * 1.6; if (!(taught() & 2) && Math.abs(t.clientX - p.x) > 2) teach(2); }
        p.x = t.clientX; p.y = t.clientY;
      }
    }
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; I.ax = I.az = 0; knob.style.transform = ''; stick.classList.remove('on'); }
      look.delete(t.identifier);
    }
  };
  G.touchReset = () => { stickId = null; look.clear(); I.ax = I.az = 0; I.fire = false; I.alt = false; knob.style.transform = ''; stick.classList.remove('on'); root.querySelectorAll('.tb.on').forEach(b => b.classList.remove('on')); };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
  // hide the overlay while menus are up
  const btn = t => root.querySelector(`[data-t="${t}"]`), st = {};
  const put = (t, show, label) => { const k = t + show + label; if (st[t] === k) return; st[t] = k; const b = btn(t); b.style.display = show ? '' : 'none'; b.textContent = label; };
  G.touchSync = () => {
    const on = G.started && !G.menuOpen && !(G.boonOpen && G.boonOpen()) && !(G.cacheOpen && G.cacheOpen());
    if (root.classList.contains('on') !== on) root.classList.toggle('on', on);
    if (!on) return;
    const S = G.S, P = G.player, cn = (S.caches.iron || 0) + (S.caches.silver || 0) + (S.caches.core || 0);
    put('bar', S.level >= 5, P.cdF > 0 ? Math.ceil(P.cdF) + 's' : 'BARRAGE');
    put('shock', S.level >= 15, P.cdR > 0 ? Math.ceil(P.cdR) + 's' : 'SHOCK');
    put('cache', cn > 0, `CACHE ${cn}`);
    put('alt', S.level >= 8, 'CHARGE');
    put('use', !!P.target, 'USE');
    put('fire', true, S.settings.autofire ? 'FIRE·A' : 'FIRE');
  };
}
