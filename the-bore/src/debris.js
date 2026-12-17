// Rock debris: small tumbling cubes tinted by the block they came from. They fly out, fall with
// gravity, bounce on the tunnel floor and walls, settle, then shrink away. Every chunk in the game
// is one instance of a single InstancedMesh: one draw call for the lot.
import * as THREE from 'three';
import { TUN, ARENA } from './config.js';
import { SNAP } from './ps1.js';

function chunkTex() {
  // 8x8 grey face with a bevel: light top-left rim, dark bottom-right rim, a few flecks
  const N = 8, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let k = 0.78 + rnd() * 0.16;
    if (x === 0 || y === 0) k = 1; else if (x === N - 1 || y === N - 1) k = 0.5;
    if (rnd() < 0.08) k *= 0.75;
    const v = Math.round(k * 255); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1);
  }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Debris {
  constructor(scene, cap) {
    this.cap = cap; this.list = []; this.free = [];
    const mat = new THREE.MeshLambertMaterial({ map: chunkTex() });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSnap = SNAP;
      sh.vertexShader = 'uniform vec2 uSnap;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n  gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;');
      // the tunnel is dark: chunks carry part of their own colour as light so they read as rock, not holes
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.42;');
    };
    mat.customProgramCacheKey = () => 'ps1-debris';
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false; scene.add(this.mesh);
    for (let i = 0; i < cap; i++) this.free.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, s: 0, life: 0, max: 0, rest: false, r: 1, g: 1, b: 1, glow: 0 });
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.col = new THREE.Color();
  }
  get alive() { return this.list.length; }
  // size: cube edge in metres; col: THREE.Color (linear); glow 0..1 makes it a hot ember chunk
  spawn(x, y, z, vx, vy, vz, size, col, life, glow = 0) {
    let c = this.list.length < (this.limit || this.cap) ? this.free.pop() : null;
    if (!c) { c = this.list[(Math.random() * this.list.length) | 0]; if (!c) return; }   // full: recycle a random live chunk
    else this.list.push(c);
    c.x = x; c.y = y; c.z = z; c.vx = vx; c.vy = vy; c.vz = vz;
    c.rx = Math.random() * 6.28; c.ry = Math.random() * 6.28; c.rz = Math.random() * 6.28;
    c.sx = (Math.random() - 0.5) * 16; c.sy = (Math.random() - 0.5) * 16; c.sz = (Math.random() - 0.5) * 16;
    c.s = size; c.life = c.max = life; c.rest = false; c.glow = glow;
    // a little shape variety: not every chunk is a perfect cube
    c.kx = 0.7 + Math.random() * 0.5; c.ky = 0.6 + Math.random() * 0.5; c.kz = 0.7 + Math.random() * 0.5;
    const v = 0.85 + Math.random() * 0.35; c.r = col.r * v; c.g = col.g * v; c.b = col.b * v;
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i];
      c.life -= dt;
      if (c.life <= 0) { L[i] = L[L.length - 1]; L.pop(); this.free.push(c); continue; }
      if (c.rest) continue;
      c.vy -= 19 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.rx += c.sx * dt; c.ry += c.sy * dt; c.rz += c.sz * dt;
      const h = c.s * 0.4;
      if (c.y < h) {
        c.y = h;
        if (c.vy < -1.5) { c.vy *= -0.38; c.vx *= 0.65; c.vz *= 0.65; c.sx *= 0.5; c.sy *= 0.5; c.sz *= 0.5; }
        else {
          // settle: lie flat on a face and stop
          c.vy = 0; c.vx *= 0.8; c.vz *= 0.8;
          if (c.vx * c.vx + c.vz * c.vz < 0.05) { c.rest = true; c.rx = Math.round(c.rx / 1.5708) * 1.5708; c.rz = Math.round(c.rz / 1.5708) * 1.5708; c.life = Math.min(c.life, 1.6 + Math.random() * 1.4); }
        }
      }
      const inT = c.z < 0, lim = (inT ? TUN.halfW : ARENA.maxX) - h;
      if (c.x > lim) { c.x = lim; c.vx *= -0.45; } else if (c.x < -lim) { c.x = -lim; c.vx *= -0.45; }
      if (inT && c.y > TUN.h - h) { c.y = TUN.h - h; if (c.vy > 0) c.vy *= -0.3; }
      if (c.z > ARENA.maxZ) { c.z = ARENA.maxZ; c.vz *= -0.4; }
      c.glow *= Math.exp(-dt * 2.5);
    }
  }
  sync() {
    const L = this.list, n = L.length, m = this.mesh, A = m.instanceMatrix.array, C = m.instanceColor.array;
    for (let i = 0; i < n; i++) {
      const c = L[i];
      const k = c.life < 0.45 ? c.life / 0.45 : 1;   // shrink away at the end
      const s = c.s * k;
      this.e.set(c.rx, c.ry, c.rz); this.q.setFromEuler(this.e);
      this.m4.compose(this.p.set(c.x, c.y, c.z), this.q, this.sc.set(s * c.kx, s * c.ky, s * c.kz));
      this.m4.toArray(A, i * 16);
      const gl = c.glow;
      C[i * 3] = c.r + gl * 1.6; C[i * 3 + 1] = c.g + gl * 0.55; C[i * 3 + 2] = c.b + gl * 0.1;
    }
    m.count = n; m.visible = n > 0;
    if (n) {
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
      m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true;
    }
  }
  clear() { for (const c of this.list) this.free.push(c); this.list.length = 0; }
}
