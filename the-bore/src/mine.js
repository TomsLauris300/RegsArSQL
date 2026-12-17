// Instanced rendering for the solid mine. One InstancedMesh per (block type, base colour): a handful of
// draw calls for the whole volume. Only exposed blocks (at least one open neighbour) hold an instance;
// interiors cost nothing until a ball carves down to them.
// Per instance: variant (texture atlas column), crack stage, brightness and an emissive colour.
import * as THREE from 'three';
import { blockFaceCanvas, blockEmissiveCanvas } from './art/blocks.js';
import { SNAP, WALL_LIFT, crackTex, calm, canvasTex, glowK } from './ps1.js';

const NV = 8;            // texture variants per type, side by side in one atlas
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CALM = { stone: [0.85, [1, 1, 1], 0.72], dirt: [0.9, [0.96, 0.96, 0.96], 0.8], gravel: [0.9, [0.96, 0.96, 0.96], 0.8], rubble: [0.9, [0.96, 0.96, 0.96], 0.8] };

function atlas(type, base, accent, emissive) {
  const c = document.createElement('canvas'); c.width = 32 * NV; c.height = 32; const g = c.getContext('2d');
  let any = false;
  for (let v = 0; v < NV; v++) {
    let art = emissive ? blockEmissiveCanvas(type, base, accent, 32, v) : blockFaceCanvas(type, base, accent, 32, v);
    if (!art) continue; any = true;
    if (!emissive && CALM[type]) art = calm(art, ...CALM[type]);
    g.drawImage(art, v * 32, 0);
  }
  if (!any) return null;
  const t = canvasTex(c, false);
  t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;   // atlas columns must not bleed into each other
  return t;
}

function instMaterial(map, glow, k) {
  const mat = new THREE.MeshLambertMaterial({ map, emissive: 0x000000 });
  const gk = { value: k || 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnap = SNAP; sh.uniforms.uLift = WALL_LIFT; sh.uniforms.uCrack = { value: crackTex() };
    if (glow) { sh.uniforms.uGlow = { value: glow }; sh.uniforms.uGlowK = gk; }
    sh.vertexShader = 'uniform vec2 uSnap;\nattribute vec4 aV;\nattribute vec3 aE;\nvarying vec3 vE;\nvarying vec3 vV;\nvarying vec2 vUv0;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vUv0 = uv; vMapUv.x = (vMapUv.x + aV.x) / ${NV.toFixed(1)}; vE = aE; vV = aV.yzw;`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;');
    sh.fragmentShader = 'uniform float uLift;\nuniform sampler2D uCrack;\nvarying vec3 vE;\nvarying vec3 vV;\nvarying vec2 vUv0;\n' + (glow ? 'uniform sampler2D uGlow;\nuniform float uGlowK;\n' : '') + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  { float dm = vV.x; vec3 ck = texture2D(uCrack, vUv0).rgb; float cr = dm > 0.75 ? ck.b : dm > 0.5 ? ck.g : dm > 0.25 ? ck.r : 0.0;
    diffuseColor.rgb *= (1.0 - 0.9 * cr) * vV.y; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += vE + diffuseColor.rgb * uLift * (0.45 + 0.55 * max(normal.z, 0.0));` + (glow ? '\n  totalEmissiveRadiance += texture2D(uGlow, vMapUv).rgb * uGlowK;' : ''));
  };
  mat.customProgramCacheKey = () => glow ? 'ps1-inst-glow' : 'ps1-inst';
  return mat;
}

class Group {
  constructor(scene, key, type, base, accent) {
    this.scene = scene; this.key = key; this.type = type;
    this.map = atlas(type, base, accent, false);
    const k = glowK(type); this.glow = k ? atlas(type, base, accent, true) : null;
    this.mat = instMaterial(this.map, this.glow, k);
    this.owners = []; this.cap = 0; this.mesh = null;
    this.grow(32);
  }
  grow(cap) {
    const old = this.mesh, n = this.owners.length;
    const geo = BOX.clone();
    const aV = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), aE = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    aV.setUsage(THREE.DynamicDrawUsage); aE.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aV', aV); geo.setAttribute('aE', aE);
    const m = new THREE.InstancedMesh(geo, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.count = n;
    if (old) {
      m.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0, n * 16));
      aV.array.set(old.geometry.attributes.aV.array.subarray(0, n * 4)); aE.array.set(old.geometry.attributes.aE.array.subarray(0, n * 3));
      this.scene.remove(old); old.geometry.dispose(); old.dispose?.();
    }
    this.mesh = m; this.cap = cap; this.aV = aV; this.aE = aE; this.scene.add(m);
    this.dirty = true;
  }
  add(b) {
    if (this.owners.length >= this.cap) this.grow(this.cap * 2);
    b.slot = this.owners.length; this.owners.push(b); this.mesh.count = this.owners.length; this.mesh.visible = true;
    this.write(b);
  }
  remove(b) {
    const i = b.slot, last = this.owners.length - 1;
    if (i < 0 || this.owners[i] !== b) return;
    if (i !== last) {
      const o = this.owners[last]; this.owners[i] = o; o.slot = i;
      const M = this.mesh.instanceMatrix.array; M.copyWithin(i * 16, last * 16, last * 16 + 16);
      this.aV.array.copyWithin(i * 4, last * 4, last * 4 + 4); this.aE.array.copyWithin(i * 3, last * 3, last * 3 + 3);
    }
    this.owners.pop(); this.mesh.count = this.owners.length; this.mesh.visible = this.owners.length > 0; b.slot = -1; this.dirty = true;
  }
  write(b) {
    const i = b.slot, M = this.mesh.instanceMatrix.array, o = i * 16;
    let s = 1, x = b.cx, y = b.cy + (b.dy || 0), z = b.cz;
    if (b.wob > 0) { const k = b.wob * b.wob; x += b.wobDir.x * 0.1 * k; y += b.wobDir.y * 0.06 * k; z += b.wobDir.z * 0.1 * k; s = 1 + 0.12 * k; }
    if (b.pop) s *= b.pop;
    M[o] = s; M[o + 1] = 0; M[o + 2] = 0; M[o + 3] = 0;
    M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = 0; M[o + 9] = 0; M[o + 10] = s; M[o + 11] = 0;
    M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    const f = Math.max(0, Math.min(1, b.hp / b.max));
    const V = this.aV.array, E = this.aE.array;
    V[i * 4] = b.vr; V[i * 4 + 1] = 1 - f; V[i * 4 + 2] = (0.72 + 0.28 * f) * b.bri; V[i * 4 + 3] = 0;
    const e = b.ec || 0;
    E[i * 3] = ((e >> 16) & 255) / 255; E[i * 3 + 1] = ((e >> 8) & 255) / 255; E[i * 3 + 2] = (e & 255) / 255;
    this.dirty = true;
  }
  flush() {
    if (!this.dirty) return; this.dirty = false;
    this.mesh.instanceMatrix.needsUpdate = true; this.aV.needsUpdate = true; this.aE.needsUpdate = true;
  }
}

export class MineRender {
  constructor(scene) { this.scene = scene; this.groups = new Map(); }
  group(type, base, accent) {
    const key = type + '|' + base;
    let g = this.groups.get(key); if (!g) { g = new Group(this.scene, key, type, base, accent); this.groups.set(key, g); }
    return g;
  }
  show(b) { if (b.slot >= 0 || !b.g) return; b.g.add(b); }
  hide(b) { if (b.slot < 0 || !b.g) return; b.g.remove(b); }
  write(b) { if (b.slot >= 0 && b.g) b.g.write(b); }
  flush() { for (const g of this.groups.values()) g.flush(); }
  drawCalls() { let n = 0; for (const g of this.groups.values()) if (g.mesh.count) n++; return n; }
  instances() { let n = 0; for (const g of this.groups.values()) n += g.mesh.count; return n; }
}
