// Swept sphere vs axis-aligned box, with true rounded Minkowski sums: a ball meeting a box face gets
// the face normal, an edge gets the normal from the edge line, a corner the normal from the corner.
// Pure maths on plain {x,y,z} objects (no three.js), so the headless collision harness
// (tools/collide-test.mjs) runs the exact same code as the game.
//
// sweepBox(p, v, T, r, box, out): earliest s in [0, T] at which a sphere of radius r centred at
// p + v*s touches the box [mn, mx]. On a hit out = { t, nx, ny, nz, inside, depth } and returns true.
// inside: the sphere already overlaps the box at s = 0 (depth = penetration along n).

const EPS = 1e-9;

// distance from p to the box, and the closest point (written into q)
function closest(px, py, pz, b, q) {
  q.x = px < b[0] ? b[0] : px > b[3] ? b[3] : px;
  q.y = py < b[1] ? b[1] : py > b[4] ? b[4] : py;
  q.z = pz < b[2] ? b[2] : pz > b[5] ? b[5] : pz;
}

// smallest root s >= -tol of |o + d s|^2 = r^2 (2D or 3D, pass dz=oz=0 for 2D); -1 when none or moving away
function rootSphere(ox, oy, oz, dx, dy, dz, r) {
  const a = dx * dx + dy * dy + dz * dz; if (a < EPS) return -1;
  const b = ox * dx + oy * dy + oz * dz;
  if (b >= 0) return -1;                              // moving away from (or parallel to) the surface
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - a * c; if (disc < 0) return -1;
  return (-b - Math.sqrt(disc)) / a;
}

const Q = { x: 0, y: 0, z: 0 };
// box: [minx, miny, minz, maxx, maxy, maxz]
export function sweepBox(px, py, pz, vx, vy, vz, T, r, b, out) {
  // already overlapping?
  closest(px, py, pz, b, Q);
  let dx = px - Q.x, dy = py - Q.y, dz = pz - Q.z, d2 = dx * dx + dy * dy + dz * dz;
  if (d2 < (r - 1e-5) * (r - 1e-5)) {
    out.inside = true; out.t = 0;
    if (d2 > 1e-12) { const d = Math.sqrt(d2); out.nx = dx / d; out.ny = dy / d; out.nz = dz / d; out.depth = r - d; }
    else {
      // centre inside the box: leave through the nearest face
      const c = [px - b[0], b[3] - px, py - b[1], b[4] - py, pz - b[2], b[5] - pz];
      let k = 0; for (let i = 1; i < 6; i++) if (c[i] < c[k]) k = i;
      out.nx = k === 0 ? -1 : k === 1 ? 1 : 0; out.ny = k === 2 ? -1 : k === 3 ? 1 : 0; out.nz = k === 4 ? -1 : k === 5 ? 1 : 0;
      out.depth = c[k] + r;
    }
    return true;
  }
  // slab test against the box grown by r (square corners): a quick reject and the candidate entry time
  let tmin = 0, tmax = T;
  const P = [px, py, pz], V = [vx, vy, vz];
  for (let a = 0; a < 3; a++) {
    const lo = b[a] - r, hi = b[a + 3] + r;
    if (Math.abs(V[a]) < EPS) { if (P[a] < lo || P[a] > hi) return false; continue; }
    let t1 = (lo - P[a]) / V[a], t2 = (hi - P[a]) / V[a];
    if (t1 > t2) { const k = t1; t1 = t2; t2 = k; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  // where the centre enters the grown box: which axes lie outside the real box there?
  const ex = px + vx * tmin, ey = py + vy * tmin, ez = pz + vz * tmin;
  const E = [ex, ey, ez];
  let mask = 0, n = 0;
  for (let a = 0; a < 3; a++) if (E[a] < b[a] || E[a] > b[a + 3]) { mask |= 1 << a; n++; }
  if (n <= 1) {
    // face region: the grown box face is the real contact
    if (n === 0) return false;   // cannot happen outside the box (handled above) - be safe
    const a = mask === 1 ? 0 : mask === 2 ? 1 : 2;
    const s = E[a] < b[a] ? -1 : 1;
    if (V[a] * s >= 0) return false;
    out.inside = false; out.t = tmin; out.nx = a === 0 ? s : 0; out.ny = a === 1 ? s : 0; out.nz = a === 2 ? s : 0; out.depth = 0;
    return true;
  }
  // edge or corner region: test the rounded edges (cylinders) and corner spheres near the entry point
  let best = Infinity, bx = 0, by = 0, bz = 0;
  const cx = ex < b[0] ? b[0] : b[3], cy = ey < b[1] ? b[1] : b[4], cz = ez < b[2] ? b[2] : b[5];   // nearest corner/edge coords
  const tryHit = (s, qx, qy, qz) => {
    if (s < -1e-6 || s > T || s >= best) return;
    best = Math.max(0, s); bx = qx; by = qy; bz = qz;
  };
  // the three edges that can be involved: along x, y or z. An edge along axis a is a candidate when the
  // other two axes are outside at the entry point (mask has both of their bits).
  for (let a = 0; a < 3; a++) {
    const o1 = (a + 1) % 3, o2 = (a + 2) % 3;
    if (!((mask >> o1) & 1) || !((mask >> o2) & 1)) continue;
    const C = [cx, cy, cz];
    const s = rootSphere(P[o1] - C[o1], P[o2] - C[o2], 0, V[o1], V[o2], 0, r);
    if (s < -1e-6) continue;
    const along = P[a] + V[a] * Math.max(0, s);
    if (along < b[a] || along > b[a + 3]) continue;   // off the end of the edge: a corner sphere handles it
    const q = [0, 0, 0]; q[a] = along; q[o1] = C[o1]; q[o2] = C[o2];
    tryHit(s, q[0], q[1], q[2]);
  }
  // corner spheres: every corner of the entry region (cheap enough: at most 8, usually 1-2)
  {
    const xs = (mask & 1) ? [cx] : [b[0], b[3]], ys = (mask & 2) ? [cy] : [b[1], b[4]], zs = (mask & 4) ? [cz] : [b[2], b[5]];
    for (const qx of xs) for (const qy of ys) for (const qz of zs) {
      const s = rootSphere(px - qx, py - qy, pz - qz, vx, vy, vz, r);
      if (s >= -1e-6) tryHit(s, qx, qy, qz);
    }
  }
  // Missing the rounded edge/corner here means missing the box: the rounded box is convex, and any path
  // from this region into a face region crosses one of the cylinders tested above.
  if (best === Infinity) return false;
  const hx = px + vx * best, hy = py + vy * best, hz = pz + vz * best;
  let nx = hx - bx, ny = hy - by, nz = hz - bz; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= l; ny /= l; nz /= l;
  if (nx * vx + ny * vy + nz * vz >= 0) return false;
  out.inside = false; out.t = best; out.nx = nx; out.ny = ny; out.nz = nz; out.depth = 0;
  return true;
}

// Reflect v about unit normal n (only the normal component flips). Returns v.
export function reflect(v, nx, ny, nz) {
  const d = v.x * nx + v.y * ny + v.z * nz;
  if (d < 0) { v.x -= 2 * d * nx; v.y -= 2 * d * ny; v.z -= 2 * d * nz; }
  return v;
}

// Velocity-based substeps over a voxel grid. grid.query(x0,y0,z0,x1,y1,z1, visit) calls visit(box, item)
// for every solid cell overlapping that box (each item at most once per query). Returns the earliest hit
// within [0, T] (out.item set) or null. Substeps keep each queried region small (<= STEP of travel).
const STEP = 0.45;
const H = { t: 0, nx: 0, ny: 0, nz: 0, inside: false, depth: 0 };
export function sweepGrid(px, py, pz, vx, vy, vz, T, r, grid, out, skip) {
  const len = Math.sqrt(vx * vx + vy * vy + vz * vz) * T;
  const n = Math.max(1, Math.ceil(len / STEP));
  const dt = T / n;
  out.t = Infinity; out.item = null;
  let found = false;
  const visit = (box, item, center) => {
    if (skip && skip(item)) return;
    if (!sweepBox(sx, sy, sz, vx, vy, vz, dt, r, box, H)) return;
    const t = s0 + H.t;
    if (t > out.t + 1e-9) return;
    // tie (a seam between two blocks): keep the block whose centre is nearest the contact
    if (t > out.t - 1e-9 && out.item) {
      const cx = px + vx * t - H.nx * r, cy = py + vy * t - H.ny * r, cz = pz + vz * t - H.nz * r;
      const dNew = (center[0] - cx) ** 2 + (center[1] - cy) ** 2 + (center[2] - cz) ** 2;
      if (dNew >= out.cd) return;
      out.cd = dNew;
    } else {
      const cx = px + vx * t - H.nx * r, cy = py + vy * t - H.ny * r, cz = pz + vz * t - H.nz * r;
      out.cd = (center[0] - cx) ** 2 + (center[1] - cy) ** 2 + (center[2] - cz) ** 2;
    }
    out.t = t; out.nx = H.nx; out.ny = H.ny; out.nz = H.nz; out.inside = H.inside; out.depth = H.depth; out.item = item; found = true;
  };
  let sx = px, sy = py, sz = pz, s0 = 0;
  for (let i = 0; i < n; i++) {
    s0 = i * dt; sx = px + vx * s0; sy = py + vy * s0; sz = pz + vz * s0;
    const ex = sx + vx * dt, ey = sy + vy * dt, ez = sz + vz * dt;
    grid.query(Math.min(sx, ex) - r, Math.min(sy, ey) - r, Math.min(sz, ez) - r, Math.max(sx, ex) + r, Math.max(sy, ey) + r, Math.max(sz, ez) + r, visit);
    if (found) return out;
  }
  return null;
}
