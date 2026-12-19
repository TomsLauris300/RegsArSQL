// Tiny DOM juice kit: counting numbers, pulses, shakes and pixel icons that fly into HUD counters.
// Everything is pooled and runs on one requestAnimationFrame loop that sleeps when idle, so a wall
// of 50 pickups costs at most a handful of <img> nodes and no layout thrash (transforms only).
import { iconURL } from './art/ui-icons.js';

const CSS = `
#flyLayer{position:fixed;inset:0;pointer-events:none;z-index:120;overflow:hidden;contain:strict}
#flyLayer img{position:absolute;left:0;top:0;width:24px;height:24px;margin:-12px 0 0 -12px;image-rendering:pixelated;image-rendering:crisp-edges;will-change:transform,opacity;display:none;filter:drop-shadow(2px 2px 0 #000)}
#flyLayer .jt{position:absolute;left:0;top:0;font:22px VT323,monospace;color:#ffd9a0;text-shadow:2px 2px 0 #000,0 0 8px #000;white-space:nowrap;will-change:transform,opacity;display:none;transform-origin:50% 50%}
#flyLayer .jt.bad{color:#ff6a4a;font-size:24px}#flyLayer .jt.good{color:#9dff7a}#flyLayer .jt.gold{color:#ffd700;font-size:26px}
.jt.stamp{font-size:46px!important;letter-spacing:5px;color:#ffe9a0!important;text-shadow:0 0 16px rgba(255,140,40,.75),3px 3px 0 #000,-1px -1px 0 #5a2a00}body.touch #flyLayer .jt.stamp{font-size:34px!important}
#flyLayer .jt.tally{font-size:20px;color:#ffe9a0;background:rgba(10,8,6,.72);padding:2px 10px;border-top:2px solid #ffb347;border-bottom:2px solid #ffb347}
#flyLayer .jt.lvup{font-size:22px;color:#9dff7a}
.cnt-up{color:#c8ff9a!important}.cnt-dn{color:#ff9a7a!important}
`;

let layer = null, raf = 0, last = 0;
const fliers = [], texts = [], tweens = new Map();
const POOL = 16, TEXTS = 8;
const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function init() {
  if (layer || typeof document === 'undefined') return !!layer;
  const st = document.createElement('style'); st.id = 'animCss'; st.textContent = CSS; document.head.appendChild(st);
  layer = document.createElement('div'); layer.id = 'flyLayer'; document.body.appendChild(layer);
  for (let i = 0; i < POOL; i++) { const im = document.createElement('img'); im.alt = ''; im.draggable = false; layer.appendChild(im); fliers.push({ im, life: 0, name: '' }); }
  for (let i = 0; i < TEXTS; i++) { const d = document.createElement('div'); d.className = 'jt'; layer.appendChild(d); texts.push({ d, life: 0 }); }
  return true;
}
const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
const easeIn = t => t * t, easeOut = t => 1 - (1 - t) * (1 - t);

// centre of an element (or a {x,y} point) in viewport px
export function centerOf(t) {
  if (typeof t === 'function') t = t();
  if (!t) return null;
  if (typeof t.x === 'number' && !t.getBoundingClientRect) return t;
  const r = t.getBoundingClientRect(); if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Scale pulse without forcing layout (Web Animations, compositor-only).
const lastBump = new WeakMap();
export function bump(el, amt = 1.3, ms = 200) {
  if (!el || !el.animate || reduce) return;
  const now = performance.now(); if (now - (lastBump.get(el) || 0) < 70) return; lastBump.set(el, now);
  el.animate([{ transform: `scale(${amt})` }, { transform: 'scale(1)' }], { duration: ms, easing: 'cubic-bezier(.2,1.6,.4,1)' });
}
export function shake(el, px = 6, ms = 360) {
  if (!el || !el.animate || reduce) return;
  el.animate([0, -px, px, -px * 0.7, px * 0.5, -px * 0.25, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: ms, easing: 'linear' });
}

// A pixel icon arcs from a screen point into an element, pops on arrival.
// Returns false when the pool is busy (callers just skip: the counter still ticks).
export function flyIcon(name, from, to, o = {}) {
  if (!init()) return false;
  const a = centerOf(from), b0 = centerOf(to); if (!a || !b0) return false;
  const f = fliers.find(e => e.life <= 0); if (!f) return false;
  const url = iconURL(name); if (!url) return false;
  if (f.name !== name) { f.im.src = url; f.name = name; }
  const size = o.size || 24; f.im.style.width = f.im.style.height = size + 'px'; f.im.style.margin = `${-size / 2}px 0 0 ${-size / 2}px`;
  f.a = a; f.to = to; f.b = b0; f.delay = o.delay || 0; f.dur = o.dur || 0.42 + Math.random() * 0.12;
  // control point: pull sideways and up so streams fan out instead of drawing a line
  const dx = b0.x - a.x, dy = b0.y - a.y, len = Math.hypot(dx, dy) || 1, side = (o.spread ?? 0.35) * (Math.random() - 0.5) * 2;
  f.c = { x: a.x + dx * 0.35 - dy / len * len * side + (o.burst ? (Math.random() - 0.5) * 160 : 0), y: a.y + dy * 0.35 + dx / len * len * side - (o.lift ?? 60) - (o.burst ? Math.random() * 90 : 0) };
  f.reread = false; f.t = 0; f.life = 1; f.pop = o.pop ?? 1.6; f.onLand = o.onLand; f.bumpTo = o.bump !== false;
  f.im.style.display = 'none'; kick(); return true;
}

// Floating text (e.g. SACK FULL, +120) that rises and fades. Pooled.
// o.slam: stamps in from big and holds still (no drift) instead of popping up and rising
export function popText(text, at, cls = '', ms = 900, o) {
  if (!init()) return;
  const p = centerOf(at); if (!p) return;
  // o.key: a newer callout of the same kind replaces the live one instead of stacking on it
  let e = (o && o.key && texts.find(t => t.life > 0 && t.key === o.key)) || texts.find(t => t.life <= 0); if (!e) e = texts.reduce((m, t) => (t.t > m.t ? t : m));
  e.key = o && o.key; e.d.textContent = text; e.d.className = 'jt ' + cls; e.x = p.x; e.y = p.y; e.t = 0; e.dur = ms / 1000; e.life = 1; e.d.style.display = 'block'; e.slam = !!(o && o.slam) && !reduce; e.rise = o && o.rise != null ? o.rise : 36;
  kick();
}

// Count a number up/down instead of snapping. Call every frame with the real value; cheap when unchanged.
// fmt formats the shown value; opt.hold delays the start (e.g. until flying coins land), opt.dur overrides.
export function countTo(el, value, fmt = String, opt) {
  if (!el) return;
  let s = tweens.get(el);
  if (!s) { s = { shown: value, target: value, from: value, t0: 0, dur: 0, fmt, txt: '' }; tweens.set(el, s); write(el, s, value); return; }
  s.fmt = fmt;
  if (opt) { if (opt.hold) s.holdUntil = performance.now() + opt.hold; if (opt.dur) s.nextDur = opt.dur; if (opt.from != null) s.shown = opt.from; }
  if (value === s.target) { if (!s.active) write(el, s, value); return; }
  const now = performance.now(), d = value - s.shown;
  s.from = s.shown; s.target = value; s.t0 = Math.max(now, s.holdUntil || 0);
  s.dur = s.nextDur || Math.min(900, 220 + 110 * Math.log10(Math.abs(d) + 1)); s.nextDur = 0;
  if (s.cls) { el.classList.remove(s.cls); s.cls = null; }
  s.active = true; s.dir = d > 0 ? 1 : -1;
  if (init()) kick();
}
// Prepare an element's next change (works even before the value changes this frame).
export function countHint(el, opt) { if (!el) return; const s = tweens.get(el); if (!s) return; if (opt.hold) s.holdUntil = performance.now() + opt.hold; if (opt.dur) s.nextDur = opt.dur; if (opt.from != null) { s.shown = opt.from; s.from = opt.from; } }
function write(el, s, v) { const t = s.fmt(v); if (t !== s.txt) { s.txt = t; el.textContent = t; } }

function loop(now) {
  raf = 0; const dt = Math.min(0.05, (now - last) / 1000); last = now; let busy = false;
  for (const f of fliers) {
    if (f.life <= 0) continue; busy = true;
    if (f.delay > 0) { f.delay -= dt; continue; }
    f.t += dt / f.dur; const t = Math.min(1, f.t);
    if (t >= 1) {
      f.life = 0; f.im.style.display = 'none';
      if (f.bumpTo && f.to) { const el = typeof f.to === 'function' ? f.to() : f.to; if (el && el.getBoundingClientRect) bump(el); }
      if (f.onLand) f.onLand();
      continue;
    }
    // the target can move (HUD reflow): re-read it now and then
    if (f.to && t > 0.5 && !f.reread) { f.reread = true; const b = centerOf(f.to); if (b) f.b = b; }
    const e = easeIn(t), u = 1 - e;
    const x = u * u * f.a.x + 2 * u * e * f.c.x + e * e * f.b.x, y = u * u * f.a.y + 2 * u * e * f.c.y + e * e * f.b.y;
    const sc = t < 0.15 ? 0.4 + (f.pop - 0.4) * easeOut(t / 0.15) : f.pop + (0.75 - f.pop) * ((t - 0.15) / 0.85);
    f.im.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${sc.toFixed(2)})`;
    if (f.im.style.display !== 'block') f.im.style.display = 'block';
  }
  for (const e of texts) {
    if (e.life <= 0) continue; busy = true;
    e.t += dt; const t = e.t / e.dur;
    if (t >= 1) { e.life = 0; e.d.style.display = 'none'; continue; }
    const sc = e.slam ? (t < 0.08 ? 2.6 - 1.75 * (t / 0.08) : 0.85 + 0.15 * Math.min(1, (t - 0.08) / 0.1) + (t > 0.7 ? (t - 0.7) * 0.4 : 0))
      : t < 0.12 ? 0.5 + 0.9 * (t / 0.12) : 1.4 - 0.4 * Math.min(1, (t - 0.12) / 0.2);
    const dy = e.slam ? (t > 0.7 ? -20 * (t - 0.7) / 0.3 : 0) : -e.rise * easeOut(t);
    e.d.style.transform = `translate(-50%,-50%) translate(${e.x}px,${(e.y + dy).toFixed(1)}px) scale(${sc.toFixed(2)})`;
    e.d.style.opacity = t > 0.7 ? ((1 - t) / 0.3).toFixed(2) : '1';
  }
  for (const [el, s] of tweens) {
    if (!el.isConnected) { tweens.delete(el); continue; }
    if (!s.active) continue; busy = true;
    if (now < s.t0) continue;
    const t = Math.min(1, (now - s.t0) / s.dur), k = easeOut(t);
    let v = s.from + (s.target - s.from) * k;
    if (t < 1 && (Math.abs(s.target - s.from) >= 2 || (Number.isInteger(s.from) && Number.isInteger(s.target)))) v = s.dir > 0 ? Math.floor(v) : Math.ceil(v);
    s.shown = t >= 1 ? s.target : v; write(el, s, s.shown);
    if (!s.cls) { s.cls = s.dir > 0 ? 'cnt-up' : 'cnt-dn'; el.classList.add(s.cls); if (s.dir > 0) bump(el, 1.18, 180); }
    if (t >= 1) { s.active = false; el.classList.remove(s.cls); s.cls = null; }
  }
  if (busy) raf = requestAnimationFrame(loop);
}

// debugging / tests: how many pooled things are alive
export function animStats() { return { fliers: fliers.filter(f => f.life > 0).length, texts: texts.filter(t => t.life > 0).length, tweens: [...tweens.values()].filter(s => s.active).length, nodes: layer ? layer.childElementCount : 0 }; }
