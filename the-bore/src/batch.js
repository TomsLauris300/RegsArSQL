// Batched renderers for everything small and numerous: balls, halos, impact rings, drops, particles,
// trails and lightning. Each batch is ONE draw call however many quads or segments it holds.
//
//  - Atlas: every pixel-art frame packed into one nearest-filtered texture (shelf packer, grows lazily).
//  - QuadBatch: instanced quads, either camera-facing billboards (rotation in screen space) or flat
//    quads lying in an axis plane (impact rings and decals on block faces). Two flavours: cutout
//    (alpha-tested, depth-writing, a dithered dissolve instead of alpha) and additive glow.
//  - LineBatch: one LineSegments buffer with per-vertex colours for every ball trail and bolt.
//
// Batches are immediate mode: begin() clears, systems push() what they want drawn this frame, end()
// uploads only the used range. The FX layer drives that from scene.onBeforeRender, so in headless bot
// mode (no rendering) none of this work happens at all.
import * as THREE from 'three';
import { SNAP } from './ps1.js';

// ---------------------------------------------------------------- texture atlas
export class Atlas {
  constructor(w = 512, h = 1024) {
    this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h;
    this.g = this.c.getContext('2d'); this.W = w; this.H = h;
    this.frames = new Map(); this.x = 1; this.y = 1; this.rowH = 0;
    const t = this.tex = new THREE.CanvasTexture(this.c);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  }
  has(key) { return this.frames.has(key); }
  get(key) { return this.frames.get(key); }
  // pack a canvas; returns the frame [u0, v0, u1, v1] (v flipped for a flipY texture)
  add(key, cv) {
    if (this.frames.has(key)) return this.frames.get(key);
    const w = cv.width, h = cv.height;
    if (this.x + w + 1 > this.W) { this.x = 1; this.y += this.rowH + 1; this.rowH = 0; }
    if (this.y + h + 1 > this.H) return null;   // full: caller falls back to another frame
    this.g.drawImage(cv, this.x, this.y);
    const f = [this.x / this.W, 1 - (this.y + h) / this.H, (this.x + w) / this.W, 1 - this.y / this.H];
    this.frames.set(key, f);
    this.x += w + 1; this.rowH = Math.max(this.rowH, h);
    this.tex.needsUpdate = true;
    return f;
  }
}

const QUAD_VS = /* glsl */`
attribute vec4 iPos;   // xyz, rotation
attribute vec4 iSize;  // sx, sy, mode (0 billboard, 1/2/3 flat in the plane facing x/y/z), unused
attribute vec4 iCol;   // rgb, alpha (cutout: dither dissolve; additive: intensity)
attribute vec4 iUv;    // atlas frame u0 v0 u1 v1
uniform vec2 uSnap;
varying vec2 vUv; varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  vec2 c = position.xy;
  float cs = cos(iPos.w), sn = sin(iPos.w);
  vec2 rc = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * iSize.xy;
  vec4 mvPosition;
  if (iSize.z < 0.5) { mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0); mvPosition.xy += rc; }
  else {
    vec3 w = iPos.xyz;
    if (iSize.z < 1.5) w += vec3(0.0, rc.y, rc.x); else if (iSize.z < 2.5) w += vec3(rc.x, 0.0, rc.y); else w += vec3(rc, 0.0);
    mvPosition = modelViewMatrix * vec4(w, 1.0);
  }
  gl_Position = projectionMatrix * mvPosition;
  gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
  vUv = mix(iUv.xy, iUv.zw, uv);
  vCol = iCol;
  #include <fog_vertex>
}`;
const QUAD_FS = /* glsl */`
uniform sampler2D map;
varying vec2 vUv; varying vec4 vCol;
#include <fog_pars_fragment>
float b2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer(vec2 a) { return b2(0.5 * a) * 0.25 + b2(a) + 0.05; }
void main() {
  vec4 t = texture2D(map, vUv);
  float fogK = 0.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      fogK = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      fogK = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  #ifdef CUTOUT
    if (t.a < 0.5) discard;
    if (vCol.a < 0.999 && bayer(gl_FragCoord.xy) > vCol.a) discard;
    gl_FragColor = vec4(t.rgb * vCol.rgb, 1.0);
    #ifdef USE_FOG
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogK);
    #endif
  #else
    gl_FragColor = vec4(t.rgb * t.a * vCol.rgb * vCol.a * (1.0 - fogK), 1.0);
  #endif
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- instanced quads
export class QuadBatch {
  constructor(scene, atlas, cap, additive, order = 0) {
    this.cap = cap; this.n = 0; this.atlas = atlas;
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    const mk = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.aPos = mk('iPos'); this.aSize = mk('iSize'); this.aCol = mk('iCol'); this.aUv = mk('iUv');
    this.P = this.aPos.array; this.Sz = this.aSize.array; this.C = this.aCol.array; this.U = this.aUv.array;
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
      vertexShader: QUAD_VS, fragmentShader: QUAD_FS, fog: true,
      defines: additive ? {} : { CUTOUT: 1 },
      transparent: additive, depthWrite: !additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    mat.uniforms.map.value = atlas.tex; mat.uniforms.uSnap = SNAP;
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    this.geo = g; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  get full() { return this.n >= this.cap; }
  // f: atlas frame; mode 0 billboard (rot in screen space), 1/2/3 flat facing x/y/z
  push(x, y, z, sx, sy, rot, r, g, b, a, f, mode = 0) {
    if (this.n >= this.cap || !f) return;
    const i = this.n++ * 4, P = this.P, S = this.Sz, C = this.C, U = this.U;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = rot;
    S[i] = sx; S[i + 1] = sy; S[i + 2] = mode;
    C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = a;
    U[i] = f[0]; U[i + 1] = f[1]; U[i + 2] = f[2]; U[i + 3] = f[3];
  }
  pushC(p, sx, sy, rot, col, a, f, mode) { this.push(p.x, p.y, p.z, sx, sy, rot, col.r, col.g, col.b, a, f, mode); }
  end() {
    const n = this.n; this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (!n) return;
    for (const a of [this.aPos, this.aSize, this.aCol, this.aUv]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- line segments
export class LineBatch {
  constructor(scene, cap) {
    this.cap = cap; this.n = 0;
    const g = new THREE.BufferGeometry();
    this.aP = new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP); g.setAttribute('color', this.aC);
    this.P = this.aP.array; this.C = this.aC.array;
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false; this.geo = g; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  // one segment a->b with end colours
  seg(ax, ay, az, bx, by, bz, r0, g0, b0, r1, g1, b1) {
    if (this.n + 2 > this.cap) return;
    const i = this.n * 3, P = this.P, C = this.C; this.n += 2;
    P[i] = ax; P[i + 1] = ay; P[i + 2] = az; P[i + 3] = bx; P[i + 4] = by; P[i + 5] = bz;
    C[i] = r0; C[i + 1] = g0; C[i + 2] = b0; C[i + 3] = r1; C[i + 4] = g1; C[i + 5] = b1;
  }
  end() {
    const n = this.n; this.geo.setDrawRange(0, n); this.mesh.visible = n > 0;
    if (!n) return;
    for (const a of [this.aP, this.aC]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 3); a.needsUpdate = true; }
  }
}
