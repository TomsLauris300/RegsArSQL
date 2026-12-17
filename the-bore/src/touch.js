// Touch controls for phones and tablets: a floating stick on the left, drag-to-look on the right,
// and big buttons for fire, charge, use, jump, the workshop, caches, abilities and pause.
export function isTouch() {
  return (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
}

export function initTouch(G, I, api) {
  G.touch = true; G.dragLook = true; document.body.classList.add('touch');
  const root = document.createElement('div'); root.id = 'touch';
  root.innerHTML = `<div id="tStick"><i></i></div>
    <button data-t="fire" class="tb big">FIRE</button><button data-t="alt" class="tb">CHARGE</button>
    <button data-t="use" class="tb">USE</button><button data-t="jump" class="tb">JUMP</button>
    <div class="trow"><button data-t="shop" class="tb sm">SHOP</button><button data-t="cache" class="tb sm">CACHE</button><button data-t="bar" class="tb sm">F</button><button data-t="shock" class="tb sm">R</button><button data-t="pause" class="tb sm">II</button></div>`;
  document.body.appendChild(root);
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
  const canvas = G.renderer.domElement;
  canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.4 && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY;
        stick.style.left = sx - R + 'px'; stick.style.top = sy - R + 'px'; stick.classList.add('on');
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
        if (!G.menuOpen) { I.dx += (t.clientX - p.x) * 1.6; I.dy += (t.clientY - p.y) * 1.6; }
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
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
  // hide the overlay while menus are up
  G.touchSync = () => { const on = G.started && !G.menuOpen && !(G.boonOpen && G.boonOpen()) && !(G.cacheOpen && G.cacheOpen()); if (root.classList.contains('on') !== on) root.classList.toggle('on', on); };
}
