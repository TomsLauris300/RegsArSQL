// Headless collision harness: fires thousands of balls into dense random voxel grids using the game's own
// swept-sphere code (src/collide.js) and asserts: no penetration, no NaN, speed (energy) conserved by
// pure reflections, no ball escaping the closed arena, and no double hits on one contact.
//   node tools/collide-test.mjs [balls=4000] [frames=240]
import { sweepGrid, sweepBox, reflect } from '../src/collide.js';

const NB = +(process.argv[2] || 4000), FR = +(process.argv[3] || 240);
let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// arena: 8 x 6 x 24 cells, cell size 1, closed by walls (solid border cells)
const NX = 10, NY = 8, NZ = 26;
function makeGrid(density) {
  const g = new Uint8Array(NX * NY * NZ);
  for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const border = x === 0 || y === 0 || z === 0 || x === NX - 1 || y === NY - 1 || z === NZ - 1;
    g[(z * NY + y) * NX + x] = border ? 2 : (z > 12 && rnd() < density ? 1 : 0);
  }
  return g;
}
function gridAdapter(g) {
  const box = [0, 0, 0, 0, 0, 0], ctr = [0, 0, 0];
  const items = new Map();
  return {
    g,
    solid: (x, y, z) => x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ || g[(z * NY + y) * NX + x] > 0,
    query(x0, y0, z0, x1, y1, z1, visit) {
      const ax = Math.max(0, Math.floor(x0)), bx = Math.min(NX - 1, Math.floor(x1));
      const ay = Math.max(0, Math.floor(y0)), by = Math.min(NY - 1, Math.floor(y1));
      const az = Math.max(0, Math.floor(z0)), bz = Math.min(NZ - 1, Math.floor(z1));
      for (let z = az; z <= bz; z++) for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
        if (!g[(z * NY + y) * NX + x]) continue;
        box[0] = x; box[1] = y; box[2] = z; box[3] = x + 1; box[4] = y + 1; box[5] = z + 1;
        ctr[0] = x + 0.5; ctr[1] = y + 0.5; ctr[2] = z + 0.5;
        visit(box, (z * NY + y) * NX + x, ctr);
      }
    },
  };
}
// signed clearance of a sphere centre from every solid cell nearby (min distance to boxes)
function clearance(G, p) {
  let m = Infinity;
  for (let z = Math.floor(p.z) - 1; z <= Math.floor(p.z) + 1; z++) for (let y = Math.floor(p.y) - 1; y <= Math.floor(p.y) + 1; y++) for (let x = Math.floor(p.x) - 1; x <= Math.floor(p.x) + 1; x++) {
    if (!G.solid(x, y, z)) continue;
    const qx = Math.max(x, Math.min(p.x, x + 1)), qy = Math.max(y, Math.min(p.y, y + 1)), qz = Math.max(z, Math.min(p.z, z + 1));
    m = Math.min(m, Math.hypot(p.x - qx, p.y - qy, p.z - qz));
  }
  return m;
}

const fails = []; let hits = 0, edgeHits = 0, cornerHits = 0, maxPen = 0, maxDrift = 0, iters = 0, maxIterFrames = 0;
const H = {};
function run(density, breakBlocks) {
  const G = gridAdapter(makeGrid(density));
  const balls = [];
  for (let i = 0; i < NB / 4; i++) {
    const r = 0.06 + rnd() * 0.3;
    let p; do { p = { x: 1 + r + rnd() * (NX - 2 - 2 * r), y: 1 + r + rnd() * (NY - 2 - 2 * r), z: 1 + r + rnd() * 10 }; } while (clearance(G, p) < r);
    const sp = [5, 30, 120, 400][i % 4];
    const d = { x: rnd() - 0.5, y: rnd() - 0.5, z: -rnd() }; const l = Math.hypot(d.x, d.y, d.z);
    balls.push({ p, v: { x: d.x / l * sp, y: d.y / l * sp, z: d.z / l * sp }, r, sp, alive: true });
  }
  const dt = 1 / 60;
  for (let f = 0; f < FR; f++) for (const b of balls) {
    if (!b.alive) continue;
    let t = dt, it = 0; const lastItem = { id: -1, t: -1 };
    while (t > 1e-9 && it++ < 16) {
      iters++;
      const h = sweepGrid(b.p.x, b.p.y, b.p.z, b.v.x, b.v.y, b.v.z, t, b.r, G, H);
      if (!h) { b.p.x += b.v.x * t; b.p.y += b.v.y * t; b.p.z += b.v.z * t; break; }
      if (h.inside) { b.p.x += h.nx * (h.depth + 1e-4); b.p.y += h.ny * (h.depth + 1e-4); b.p.z += h.nz * (h.depth + 1e-4); reflect(b.v, h.nx, h.ny, h.nz); maxPen = Math.max(maxPen, h.depth); continue; }
      b.p.x += b.v.x * h.t; b.p.y += b.v.y * h.t; b.p.z += b.v.z * h.t; t -= h.t;
      b.p.x += h.nx * 1e-5; b.p.y += h.ny * 1e-5; b.p.z += h.nz * 1e-5;
      const axis = Math.abs(h.nx) > 0.999 || Math.abs(h.ny) > 0.999 || Math.abs(h.nz) > 0.999;
      if (!axis) { const k = [h.nx, h.ny, h.nz].filter(v => Math.abs(v) > 1e-6).length; if (k === 2) edgeHits++; else cornerHits++; }
      // the same block twice at the same instant would be a double hit
      if (lastItem.id === h.item && Math.abs(h.t) < 1e-9 && it > 1) fails.push(`double hit on ${h.item}`);
      lastItem.id = h.item;
      reflect(b.v, h.nx, h.ny, h.nz); hits++;
      if (breakBlocks && G.g[h.item] === 1 && rnd() < 0.3) G.g[h.item] = 0;
    }
    if (it >= 16) maxIterFrames++;
    const { p, v } = b;
    if (![p.x, p.y, p.z, v.x, v.y, v.z].every(Number.isFinite)) { fails.push('NaN'); b.alive = false; continue; }
    const c = clearance(G, p);
    if (c < b.r - 1e-3) { maxPen = Math.max(maxPen, b.r - c); if (b.r - c > 0.02) fails.push(`penetration ${(b.r - c).toFixed(4)} r=${b.r.toFixed(2)} sp=${b.sp}`); }
    if (p.x < 1 || p.y < 1 || p.z < 1 || p.x > NX - 1 || p.y > NY - 1 || p.z > NZ - 1) { fails.push('escaped arena'); b.alive = false; }
    const sp = Math.hypot(v.x, v.y, v.z); maxDrift = Math.max(maxDrift, Math.abs(sp - b.sp) / b.sp);
  }
}

// unit checks on sweepBox normals
const o = {};
const box = [0, 0, 0, 1, 1, 1];
const approx = (a, b) => Math.abs(a - b) < 1e-6;
if (!sweepBox(0.5, 0.5, 3, 0, 0, -10, 1, 0.2, box, o) || !approx(o.nz, 1) || !approx(o.t, (3 - 1.2) / 10)) fails.push('face normal');
if (!sweepBox(1.5, 1.5, 0.5, -1, -1, 0, 2, 0.2, box, o) || !approx(o.nx, Math.SQRT1_2) || !approx(o.ny, Math.SQRT1_2)) fails.push('edge normal');
if (!sweepBox(2, 2, 2, -1, -1, -1, 3, 0.3, box, o) || !approx(o.nx, 1 / Math.sqrt(3))) fails.push('corner normal');
if (sweepBox(1.25, 1.25, 0.5, -1, 1, 0, 2, 0.3, box, o)) fails.push('grazing edge false hit');
// a ball sliding along a flat face made of two boxes must not catch the seam
{
  const G = gridAdapter(new Uint8Array(NX * NY * NZ)); G.g[(5 * NY + 1) * NX + 3] = 1; G.g[(5 * NY + 1) * NX + 4] = 1;
  const h = sweepGrid(3.2, 2.25, 5.5, 10, -0.0001, 0, 0.2, 0.25, G, {});
  if (h && Math.abs(h.nx) > 1e-3) fails.push('seam catch: normal ' + [h.nx, h.ny, h.nz].map(v => v.toFixed(3)));
}

const t0 = Date.now();
run(0.35, false); run(0.6, false); run(0.8, true); run(0.5, true);
const ms = Date.now() - t0;
console.log(`balls ${NB}, frames ${FR}, hits ${hits} (edge ${edgeHits}, corner ${cornerHits}), sweeps ${iters}, ${ms} ms`);
console.log(`max penetration ${maxPen.toExponential(2)}, max speed drift ${maxDrift.toExponential(2)}, frames hitting iteration cap ${maxIterFrames}`);
const uniq = [...new Set(fails)];
if (maxDrift > 1e-6) uniq.push('energy drift ' + maxDrift);
console.log(uniq.length ? 'FAIL:\n' + uniq.slice(0, 20).join('\n') + `\n(${fails.length} total)` : 'PASS');
process.exit(uniq.length ? 1 : 0);
