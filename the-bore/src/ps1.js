// PS1-style rendering: low resolution target, vertex snapping, 15-bit colour with Bayer dithering,
// nearest-filtered procedural textures.
import * as THREE from 'three';
import { blockFaceCanvas, wardenCanvas, blockEmissiveCanvas, wardenEmissiveCanvas } from './art/blocks.js';

export const SNAP = { value: new THREE.Vector2(160, 120) };

export function ps1ify(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnap = SNAP;
    sh.vertexShader = 'uniform vec2 uSnap;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;'
    );
  };
  mat.customProgramCacheKey = () => 'ps1-' + mat.type;
  return mat;
}

// Self-lit pixels (magma cracks, Warden eyes, runes): a glow map added on top of the material's own
// emissive, so hit flashes and status tints still light the whole block.
export function addGlow(mat, glowTex, k) {
  if (!glowTex) return mat;
  const prev = mat.onBeforeCompile;
  mat.userData.glow = { value: glowTex }; mat.userData.glowK = { value: k };
  mat.onBeforeCompile = (sh, r) => {
    prev && prev(sh, r);
    sh.uniforms.uGlow = mat.userData.glow; sh.uniforms.uGlowK = mat.userData.glowK;
    sh.fragmentShader = 'uniform sampler2D uGlow;\nuniform float uGlowK;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += texture2D(uGlow, vMapUv).rgb * uGlowK;');
  };
  mat.customProgramCacheKey = () => 'ps1-glow-' + mat.type;
  return mat;
}
const GLOW_K = { magma: 0.8, capsule: 0.8, void: 0.8, well: 0.8, warden: 0.8, ward: 0.8, crystal: 0.4, mirror: 0.4, prism: 0.4, bumper: 0.4, ore: 0.2, gold: 0.25, keystone: 0.5 };
export function blockGlow(type, hex, accent, variant = 0) {
  const key = 'glow' + type + hex + accent + ':' + variant; if (cache.has(key)) return cache.get(key);
  let t = null;
  try { const c = type === 'warden' ? wardenEmissiveCanvas(hex, accent, 64, 64) : blockEmissiveCanvas(type, hex, accent, 32, variant); if (c) t = texFromCanvas(c, false); } catch (e) { t = null; }
  cache.set(key, t); return t;
}
export const glowK = type => GLOW_K[type] || 0;
const cache = new Map();
export function lambert(opts) { return ps1ify(new THREE.MeshLambertMaterial(opts)); }
export function basic(opts) { return ps1ify(new THREE.MeshBasicMaterial(opts)); }
export function cachedLambert(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function canvasTex(c, repeat = true) { return texFromCanvas(c, repeat); }
function texFromCanvas(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function rgb(c, k) { const col = new THREE.Color(c); return `rgb(${Math.min(255, col.r * 255 * k) | 0},${Math.min(255, col.g * 255 * k) | 0},${Math.min(255, col.b * 255 * k) | 0})`; }

// Rock/wall texture: noisy with horizontal strata lines.
export function rockTex(hex, seed = 1, size = 32) {
  const key = 'rock' + hex + seed; if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); const r = rng(seed * 997 + hex);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let k = 0.72 + r() * 0.4; if (y % 11 === 0) k -= 0.18; if ((x + y * 3) % 17 === 0) k -= 0.1;
    g.fillStyle = rgb(hex, k); g.fillRect(x, y, 1, 1);
  }
  const t = texFromCanvas(c, true); cache.set(key, t); return t;
}

// Block faces, 16x16, with a bevel and a type motif.
export function blockTex(type, hex, accent, variant = 0) {
  const key = 'blk' + type + hex + accent + ':' + variant; if (cache.has(key)) return cache.get(key);
  // hand-made pixel art (src/art/blocks.js); the old procedural face below is the fallback
  try { const art = type === 'warden' ? wardenCanvas(hex, accent, 64, 64) : blockFaceCanvas(type, hex, accent, 32, variant); if (art) { const t = texFromCanvas(art, false); cache.set(key, t); return t; } } catch (e) { /* fall through */ }
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); const r = rng(type.length * 31 + hex);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = rgb(hex, 0.8 + r() * 0.35); g.fillRect(x, y, 1, 1); }
  g.fillStyle = rgb(hex, 1.35); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  g.fillStyle = rgb(hex, 0.5); g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
  const A = '#' + new THREE.Color(accent).getHexString();
  g.fillStyle = A;
  if (type === 'ore') for (const [x, y] of [[3, 4], [4, 4], [9, 3], [10, 8], [11, 8], [5, 11], [6, 10], [12, 12]]) g.fillRect(x, y, 2, 2);
  if (type === 'crystal') { g.fillRect(7, 3, 2, 10); g.fillRect(5, 6, 6, 4); g.fillStyle = '#ffffff'; g.fillRect(7, 4, 1, 3); }
  if (type === 'armor') { for (const [x, y] of [[2, 2], [12, 2], [2, 12], [12, 12]]) g.fillRect(x, y, 2, 2); g.fillRect(3, 7, 10, 2); }
  if (type === 'tnt') { g.fillRect(1, 6, 14, 4); g.fillStyle = '#3a0a04'; g.font = 'bold 5px monospace'; g.fillText('TNT', 3, 10); }
  if (type === 'capsule') { g.fillRect(6, 3, 4, 10); g.fillRect(3, 6, 10, 4); g.fillStyle = '#ffffff'; g.fillRect(7, 7, 2, 2); }
  if (type === 'keystone') { g.fillRect(4, 3, 8, 2); g.fillRect(7, 3, 2, 10); g.fillRect(4, 11, 8, 2); g.fillRect(3, 7, 2, 2); g.fillRect(11, 7, 2, 2); }
  if (type === 'gold') for (const [x, y, w, h] of [[2, 3, 4, 2], [8, 6, 5, 2], [4, 10, 3, 3], [11, 11, 3, 2], [3, 6, 2, 1]]) g.fillRect(x, y, w, h);
  if (type === 'mirror') { g.fillRect(2, 2, 12, 12); g.fillStyle = '#ffffff'; for (let i = 0; i < 6; i++) g.fillRect(4 + i, 9 - i, 2, 1); g.fillStyle = rgb(hex, 0.6); g.fillRect(9, 10, 3, 2); }
  if (type === 'magma') { g.fillRect(2, 7, 5, 1); g.fillRect(6, 4, 1, 4); g.fillRect(6, 4, 6, 1); g.fillRect(11, 4, 1, 8); g.fillRect(4, 11, 8, 1); g.fillStyle = '#ffee80'; g.fillRect(6, 7, 1, 1); g.fillRect(11, 8, 1, 1); }
  if (type === 'ward') { g.fillRect(7, 2, 2, 12); g.fillRect(2, 7, 12, 2); g.fillRect(4, 4, 8, 1); g.fillRect(4, 11, 8, 1); g.fillRect(4, 4, 1, 8); g.fillRect(11, 4, 1, 8); }
  if (type === 'relic') { g.fillRect(4, 7, 8, 2); g.fillRect(3, 5, 2, 2); g.fillRect(3, 9, 2, 2); g.fillRect(11, 5, 2, 2); g.fillRect(11, 9, 2, 2); g.fillRect(7, 4, 2, 2); }
  if (type === 'bumper') { g.fillRect(4, 4, 8, 8); g.fillStyle = rgb(hex, 0.6); g.fillRect(6, 6, 4, 4); g.fillStyle = '#ffffff'; g.fillRect(5, 5, 2, 1); }
  if (type === 'prism') { for (let i = 0; i < 6; i++) g.fillRect(7 - i, 3 + i * 2, 2 + i * 2, 2); g.fillStyle = '#ff6a6a'; g.fillRect(12, 9, 3, 1); g.fillStyle = '#6aff8a'; g.fillRect(12, 11, 3, 1); g.fillStyle = '#6a8aff'; g.fillRect(12, 13, 3, 1); }
  if (type === 'vault') { g.fillRect(2, 2, 12, 2); g.fillRect(2, 12, 12, 2); g.fillRect(2, 2, 2, 12); g.fillRect(12, 2, 2, 12); g.fillRect(6, 6, 4, 4); g.fillStyle = '#2a2018'; g.fillRect(7, 7, 2, 2); }
  if (type === 'spore') for (const [x, y, s] of [[3, 3, 3], [9, 4, 4], [4, 10, 3], [10, 11, 2], [7, 7, 2]]) { g.fillRect(x, y, s, s); }
  if (type === 'well') { for (let r = 0; r < 3; r++) { const a = 2 + r * 2, b = 14 - r * 4; g.fillRect(a, a, b - a + 2 + r * 2, 1); g.fillRect(a, 13 - r * 2, b - a + 2 + r * 2, 1); g.fillRect(a, a, 1, 12 - r * 4); g.fillRect(13 - r * 2, a, 1, 12 - r * 4); } g.fillStyle = '#ffffff'; g.fillRect(7, 7, 2, 2); }
  if (type === 'void') { g.fillRect(6, 6, 4, 4); g.fillRect(7, 2, 2, 3); g.fillRect(7, 11, 2, 3); g.fillRect(2, 7, 3, 2); g.fillRect(11, 7, 3, 2); g.fillStyle = '#000000'; g.fillRect(7, 7, 2, 2); }
  if (type === 'warden') { g.fillRect(3, 5, 3, 3); g.fillRect(10, 5, 3, 3); g.fillStyle = '#ffd0a0'; g.fillRect(4, 6, 1, 1); g.fillRect(11, 6, 1, 1); g.fillStyle = A; g.fillRect(4, 11, 8, 1); for (let i = 0; i < 4; i++) g.fillRect(4 + i * 2, 10, 1, 1); }
  const t = texFromCanvas(c, false); cache.set(key, t); return t;
}

export function stripeTex(a, b) {
  const key = 'stripe' + a + b; if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
  g.fillStyle = b; g.fillRect(0, 0, 16, 16); g.fillStyle = a;
  for (let i = -16; i < 32; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 4, 0); g.lineTo(i + 4 - 16, 16); g.lineTo(i - 16, 16); g.fill(); }
  const t = texFromCanvas(c, true); cache.set(key, t); return t;
}

export function textTex(text, w, h, bg, fg, px) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `bold ${px}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 1);
  return texFromCanvas(c, false);
}

// Fullscreen pass: nearest upscale + ordered dithering to 5 bits per channel + vignette.
export class PS1Pipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(320, 240, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiff: { value: this.rt.texture }, uRes: { value: new THREE.Vector2(320, 240) }, uFlash: { value: 0 }, uHurt: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `
        uniform sampler2D tDiff; uniform vec2 uRes; uniform float uFlash; uniform float uHurt; varying vec2 vUv;
        float bayer(vec2 p){ int x=int(mod(p.x,4.)); int y=int(mod(p.y,4.));
          int i=x+y*4; float m[16];
          m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
          for(int k=0;k<16;k++){ if(k==i) return m[k]/16.; } return 0.; }
        void main(){
          vec2 px = floor(vUv*uRes);
          vec3 c = texture2D(tDiff, (px+0.5)/uRes).rgb;
          c = pow(c, vec3(1.0/2.2));
          float d = bayer(px) - 0.5;
          c = floor(c*31.0 + d + 0.5)/31.0;
          vec2 q = vUv-0.5; c *= 1.0 - dot(q,q)*0.9;
          c = mix(c, vec3(1.0,0.85,0.6), uFlash);
          c = mix(c, vec3(0.6,0.05,0.0), uHurt);
          gl_FragColor = vec4(c,1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
  }
  setSize(w, h) {
    const lh = this.lh || 240; const lw = Math.max(200, Math.round(lh * w / h));
    this.rt.setSize(lw, lh);
    this.mat.uniforms.uRes.value.set(lw, lh);
    SNAP.value.set(lw / 2, lh / 2);
  }
  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
