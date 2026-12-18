// Pixel-art props for the camp: animated station screens, the furnace mouth, the tank gauge,
// the exchange price board, floodlight grilles, and the shaded ball sprite used for the gun's
// breech orb. Animated canvases expose draw(t) and are redrawn a few times a second by World.
import { drawText, textWidth, signCanvas } from './world.js';
import { rng } from './px.js';

function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// CRT frame + scanlines over whatever was drawn.
function crt(g, w, h, glow) {
  g.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 1; y < h; y += 2) g.fillRect(0, y, w, 1);
  // rounded-corner vignette
  g.fillStyle = '#0a0a08';
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) g.fillRect(x, y, 1, 1);
  g.fillStyle = glow; g.globalAlpha = 0.25; g.fillRect(1, 1, w - 2, 1); g.globalAlpha = 1;
}

// Workshop terminal: a ball schematic bouncing inside a box, with a stats readout.
export function workshopScreen() {
  const w = 64, h = 40, c = mk(w, h), g = c.getContext('2d');
  const G0 = '#0b2a10', G1 = '#2f8a3a', G2 = '#5fd06a', G3 = '#c8ffb8';
  c.draw = t => {
    g.fillStyle = G0; g.fillRect(0, 0, w, h);
    // header
    g.fillStyle = G1; g.fillRect(2, 2, w - 4, 7);
    drawText(g, 'BALL LAB', 4, 2, G0);
    if ((t * 2 | 0) % 2) { g.fillStyle = G3; g.fillRect(w - 7, 4, 3, 3); }
    // arena box with a bouncing ball and a dotted trail
    g.fillStyle = G1; g.fillRect(3, 12, 34, 1); g.fillRect(3, 36, 34, 1); g.fillRect(3, 12, 1, 25); g.fillRect(36, 12, 1, 25);
    const pos = k => { const u = t * 1.3 - k * 0.09; const px = 5 + Math.abs(((u * 23) % 60) - 30); const py = 14 + Math.abs(((u * 17) % 40) - 20); return [px | 0, py | 0]; };
    g.fillStyle = G1; for (let k = 6; k > 0; k--) { const [x, y] = pos(k); g.fillRect(x + 1, y + 1, 1, 1); }
    const [bx, by] = pos(0);
    g.fillStyle = G2; g.fillRect(bx, by, 3, 3); g.fillStyle = G3; g.fillRect(bx, by, 1, 1);
    // stat bars on the right
    const labs = ['DMG', 'SPD', 'BNC'];
    for (let i = 0; i < 3; i++) {
      const y = 13 + i * 8;
      drawText(g, labs[i], 40, y - 1, G2);
      const v = 0.55 + 0.4 * Math.sin(t * (0.7 + i * 0.4) + i * 2);
      g.fillStyle = G1; g.fillRect(40, y + 6, 21, 1);
      g.fillStyle = G2; g.fillRect(40, y + 6, Math.round(21 * v), 1);
    }
    crt(g, w, h, G3);
  };
  c.draw(0); return c;
}

// Lab screen: a research tree whose nodes light up in sequence, with data pulses on the links.
export function labScreen() {
  const w = 64, h = 40, c = mk(w, h), g = c.getContext('2d');
  const P0 = '#160c2a', P1 = '#4a3290', P2 = '#9f7aff', P3 = '#e8dcff';
  const nodes = [[8, 20], [22, 10], [22, 30], [38, 6], [38, 18], [38, 30], [54, 12], [54, 26]];
  const links = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [4, 6], [5, 7], [4, 7]];
  c.draw = t => {
    g.fillStyle = P0; g.fillRect(0, 0, w, h);
    // faint grid
    g.fillStyle = '#1e1238'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 1, h); for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1);
    for (const [a, b] of links) {
      const [x0, y0] = nodes[a], [x1, y1] = nodes[b]; const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      g.fillStyle = P1; for (let i = 0; i <= n; i += 2) g.fillRect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), 1, 1);
      const u = (t * 0.8 + a * 0.37) % 1; g.fillStyle = P3; g.fillRect(Math.round(x0 + (x1 - x0) * u), Math.round(y0 + (y1 - y0) * u), 1, 1);
    }
    const lit = (t * 1.5 | 0) % (nodes.length + 3);
    nodes.forEach(([x, y], i) => {
      const on = i <= lit;
      g.fillStyle = on ? P2 : P1; g.fillRect(x - 2, y - 2, 5, 5);
      g.fillStyle = P0; g.fillRect(x - 1, y - 1, 3, 3);
      g.fillStyle = on ? P3 : P1; g.fillRect(x, y, 1, 1);
    });
    crt(g, w, h, P3);
  };
  c.draw(0); return c;
}

// Exchange board: scrolling ticker of ore prices in gold.
export function exchangeScreen() {
  const w = 64, h = 40, c = mk(w, h), g = c.getContext('2d');
  const Y0 = '#2a1a06', Y1 = '#8a6414', Y2 = '#d9a21e', Y3 = '#ffe8a0', UP = '#7fe07a', DN = '#ff6a4a';
  const rows = ['ORE', 'CRY', 'GLD', 'SCR', 'ORE', 'CRY'];
  c.draw = t => {
    g.fillStyle = Y0; g.fillRect(0, 0, w, h);
    g.fillStyle = Y1; g.fillRect(2, 2, w - 4, 7); drawText(g, 'MARKET', 4, 2, Y0);
    const off = (t * 6) % 9;
    g.save(); g.beginPath(); g.rect(0, 10, w, h - 10); g.clip();
    for (let i = 0; i < 5; i++) {
      const y = 11 + i * 9 - off | 0; const k = ((t * 6 / 9) | 0) + i;
      const r = rng(k * 31 + 7); const up = r() > 0.45;
      drawText(g, rows[k % rows.length], 4, y, Y2);
      const val = String(10 + (r() * 90 | 0));
      drawText(g, val, 40 - textWidth(val), y, Y3);
      g.fillStyle = up ? UP : DN;
      if (up) { g.fillRect(48, y + 4, 5, 1); g.fillRect(49, y + 3, 3, 1); g.fillRect(50, y + 2, 1, 1); }
      else { g.fillRect(48, y + 2, 5, 1); g.fillRect(49, y + 3, 3, 1); g.fillRect(50, y + 4, 1, 1); }
    }
    g.restore();
    crt(g, w, h, Y3);
  };
  c.draw(0); return c;
}

// Furnace mouth: grate bars over licking flames. Drawn bright and neutral so the
// material colour (pulsed by the refinery) tints it.
export function furnaceCanvas() {
  const w = 32, h = 8, c = mk(w, h), g = c.getContext('2d');
  const F = ['#3a1004', '#a0300a', '#ff7a1a', '#ffc04a', '#fff0b0'];
  c.draw = t => {
    for (let x = 0; x < w; x++) {
      const fl = 2 + Math.sin(x * 0.9 + t * 9) * 1.5 + Math.sin(x * 2.3 - t * 13) * 1.2;
      for (let y = 0; y < h; y++) { const k = Math.max(0, Math.min(4, Math.round((y - (h - 1 - fl)) * 0.9 + 1))); g.fillStyle = F[k]; g.fillRect(x, y, 1, 1); }
    }
    g.fillStyle = '#1a1612'; for (let x = 0; x < w; x += 5) g.fillRect(x, 0, 1, h); g.fillRect(0, 0, w, 1);
  };
  c.draw(0); return c;
}

// Tank sight-glass: glowing liquid with rising bubbles.
export function gaugeCanvas() {
  const w = 8, h = 32, c = mk(w, h), g = c.getContext('2d');
  c.draw = t => {
    g.fillStyle = '#ff9a2e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffc46a'; g.fillRect(1, 0, 1, h);
    g.fillStyle = '#c86a14'; g.fillRect(w - 2, 0, 1, h);
    for (let i = 0; i < 4; i++) { const y = h - 1 - (((t * 10 + i * 9) % h) | 0); g.fillStyle = '#ffe8b0'; g.fillRect(2 + (i * 3) % 4, y, 1, 1); }
    g.fillStyle = '#3a3a36'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, 3, 1);
  };
  c.draw(0); return c;
}

// Floodlight grille (static).
export function floodCanvas() {
  const w = 24, h = 10, c = mk(w, h), g = c.getContext('2d');
  g.fillStyle = '#fff4d0'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd9a0'; g.fillRect(0, 6, w, 4);
  g.fillStyle = '#3a3a36'; g.fillRect(0, 0, w, 1); g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(w - 1, 0, 1, h);
  for (let x = 4; x < w; x += 4) g.fillRect(x, 0, 1, h);
  return c;
}

// Shaded ball sprite (light greys so a material colour tints it to any ball colour).
let ballC = null;
export function ballCanvas() {
  if (ballC) return ballC;
  const n = 16, c = mk(n, n), g = c.getContext('2d');
  const R = 7.2, cx = 7.5, cy = 7.5, L = [-0.5, -0.6, 0.62];
  const ramp = ['#3a3a3a', '#6e6e6e', '#a0a0a0', '#cfcfcf', '#f2f2f2', '#ffffff'];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x - cx) / R, dy = (y - cy) / R, d2 = dx * dx + dy * dy; if (d2 > 1) continue;
    const dz = Math.sqrt(1 - d2); let k = dx * L[0] + dy * L[1] + dz * L[2];
    k = Math.max(0, k); let i = Math.min(4, Math.floor(k * 5 + ((x + y) & 1) * 0.35));
    if (d2 > 0.78) i = Math.max(0, i - 1);
    g.fillStyle = ramp[i]; g.fillRect(x, y, 1, 1);
  }
  g.fillStyle = ramp[5]; g.fillRect(4, 4, 2, 1); g.fillRect(4, 5, 1, 1);
  ballC = c; return c;
}

// Soft pixel glow (quantised radial falloff, dithered) for additive halos.
let glowC = null;
export function glowCanvas() {
  if (glowC) return glowC;
  const n = 16, c = mk(n, n), g = c.getContext('2d');
  const lv = [0.0, 0.18, 0.38, 0.62, 0.9];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5) / 8; if (d >= 1) continue;
    let k = (1 - d) * 4 + (((x ^ y) & 1) ? 0.3 : 0); k = lv[Math.min(4, Math.floor(k))];
    if (!k) continue; const v = Math.round(255 * k); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1);
  }
  glowC = c; return c;
}

// The Works panel atlas (one animated canvas, one draw call): the GROTTO GARDEN and FABRICATOR
// signs, the Fabricator status screen, the conveyor belt surface and the grow-lamp diffusers.
// WorksView writes c.st each frame; World redraws the canvas a few times a second.
// Regions (px): garden sign 0,0 144x24 | fab sign 144,0 112x24 | screen 0,24 64x40 |
//               belt 64,24 64x8 | lamp 64,32 32x8
export const WORKS_PANEL = { w: 256, h: 64, gsign: [0, 0, 144, 24], fsign: [144, 0, 112, 24], screen: [0, 24, 64, 40], belt: [64, 24, 64, 8], lamp: [64, 32, 32, 8] };
export function worksPanel() {
  const P = WORKS_PANEL, c = mk(P.w, P.h), g = c.getContext('2d');
  g.drawImage(signCanvas('GROTTO GARDEN', 144, 24, '#1a1612', '#9fd86a'), 0, 0);
  g.drawImage(signCanvas('FABRICATOR', 112, 24, '#1a1612', '#d9a21e'), 144, 0);
  c.st = { busy: false, label: '', prog: 0, lines: 0, plates: 0, lamps: 0, belt: 0 };
  const C0 = '#06161a', C1 = '#1f6a74', C2 = '#4fd0e0', C3 = '#c8f8ff', AM = '#d9a21e';
  const lampRamp = ['#3a1a40', '#5a2668', '#7a3290', '#9a40b0', '#b852cc', '#d068e0', '#e488f0', '#f2aaf8', '#ffd0ff'];
  c.draw = t => {
    const s = c.st;
    // ---- status screen
    const [sx, sy, sw, sh] = P.screen;
    g.save(); g.translate(sx, sy);
    g.fillStyle = C0; g.fillRect(0, 0, sw, sh);
    g.fillStyle = C1; g.fillRect(2, 2, sw - 4, 7); drawText(g, 'PRESS', 4, 2, C0);
    if (s.busy && (t * 3 | 0) % 2) { g.fillStyle = C3; g.fillRect(sw - 7, 4, 3, 3); }
    if (s.busy) {
      drawText(g, s.label, 3, 12, C3);
      g.fillStyle = C1; g.fillRect(3, 22, sw - 6, 6);
      g.fillStyle = C0; g.fillRect(4, 23, sw - 8, 4);
      g.fillStyle = C2; g.fillRect(4, 23, Math.round((sw - 8) * Math.max(0, Math.min(1, s.prog))), 4);
      const pct = Math.floor(100 * s.prog) + '%'; drawText(g, pct, 3, 30, C2);
      if (s.lines > 1) drawText(g, 'X' + s.lines, sw - 4 - textWidth('X' + s.lines), 30, C3);
    } else {
      if ((t * 1.5 | 0) % 2) drawText(g, 'IDLE', (sw - textWidth('IDLE')) / 2 | 0, 13, AM);
      drawText(g, 'PLATES', 3, 26, C1);
      const n = String(Math.min(9999, s.plates | 0)); drawText(g, n, sw - 4 - textWidth(n), 26, C2);
    }
    crt(g, sw, sh, C3);
    g.restore();
    // ---- conveyor belt: rubber with ribs that scroll while the press runs
    const [bx, by, bw, bh] = P.belt, off = ((s.belt * 16) % 8 + 8) % 8 | 0;
    g.fillStyle = '#26221e'; g.fillRect(bx, by, bw, bh);
    g.fillStyle = '#4a433a'; for (let x = -8 + off; x < bw; x += 8) if (x >= 0) g.fillRect(bx + x, by + 1, 2, bh - 2);
    g.fillStyle = '#6a6a62'; g.fillRect(bx, by, bw, 1); g.fillRect(bx, by + bh - 1, bw, 1);
    // ---- grow-lamp diffuser: a row of bulbs, brighter with every lamp upgrade
    const [lx, ly, lw, lh] = P.lamp, lv = Math.max(0, Math.min(8, s.lamps | 0));
    g.fillStyle = '#1a1018'; g.fillRect(lx, ly, lw, lh);
    g.fillStyle = lampRamp[Math.max(0, lv - 2)]; g.fillRect(lx + 1, ly + 1, lw - 2, lh - 2);
    for (let x = 2; x < lw - 2; x += 4) {
      const fl = lv > 0 && ((x * 7 + (t * 4 | 0)) % 23 === 0) ? -1 : 0;
      g.fillStyle = lampRamp[Math.max(0, lv + fl)]; g.fillRect(lx + x, ly + 2, 3, lh - 4);
      g.fillStyle = lampRamp[Math.min(8, lv + 1)]; g.fillRect(lx + x + 1, ly + 3, 1, 1);
    }
  };
  c.draw(0); return c;
}
