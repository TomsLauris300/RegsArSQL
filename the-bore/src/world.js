// Static world: the camp pit, its stations, and the endless tunnel built segment by segment.
import * as THREE from 'three';
import { TUN, ARENA, stratumOf, layerZ, layerAt } from './config.js';
import { lambert, basic, rockTex, stripeTex, textTex, canvasTex, calm } from './ps1.js';
import * as ART from './art/world.js';
import * as PROP from './art/props.js';
import { isTouch } from './touch.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildWorks } from './works-view.js';
const AT = (c, rep = true) => canvasTex(c, rep);   // pixel-art canvas -> nearest-filtered texture

// calm() (ps1.js): background surfaces get lower-contrast, darker, cooler copies of their pixel art.
const RECEDE = [0.62, 0.64, 0.74];   // tunnel shell: darker and a little cooler than the wall
const CAMP_BG = [0.8, 0.8, 0.86];

// Merge a group's static meshes that share a material into one mesh each (fewer draw calls).
function mergeStatic(group) {
  const by = new Map();
  for (const m of group.children) if (m.isMesh && !m.userData.keep) { if (!by.has(m.material)) by.set(m.material, []); by.get(m.material).push(m); }
  for (const [mat, list] of by) {
    if (list.length < 2) continue;
    const geos = list.map(m => { m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; });
    const merged = mergeGeometries(geos, false); if (!merged) continue;
    for (const m of list) { group.remove(m); m.geometry.dispose(); }
    for (const g of geos) g.dispose();
    group.add(new THREE.Mesh(merged, mat));
  }
}

let railM0 = null; const RAIL = () => railM0 || (railM0 = lambert({ map: canvasTex(ART.metalTile(0x5a5a55)) }));
function rep(tex, rx, ry) { const t = tex.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; return t; }

export class World {
  constructor(scene) {
    this.scene = scene;
    this.segments = [];       // tunnel segments
    this.lamps = [];          // {pos, color, seg}
    this.colliders = [];      // camp AABBs on xz: [minX, maxX, minZ, maxZ]
    this.stations = {};       // named world positions for interaction
    this.group = new THREE.Group(); scene.add(this.group);
    this.anims = [];          // animated pixel-art canvases {c, t}
    this.buildCamp();
    this.lights = [];
    // a pool of point lights moved onto the nearest lamps; phones get fewer (per-pixel cost)
    const nL = isTouch() ? 4 : 6;
    for (let i = 0; i < nL; i++) { const l = new THREE.PointLight(0xffb347, 0, 12, 1.6); scene.add(l); this.lights.push(l); }
  }

  box(w, h, d, x, y, z, mat, parent = this.group) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m;
  }
  plane(w, h, mat, x, y, z, rx = 0, ry = 0, parent = this.group) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); parent.add(m); return m;
  }
  sign(text, w, h, x, y, z, ry, fg = '#d9a21e', bg = '#1a1612') {
    const t = AT(ART.signCanvas(text, Math.max(24, Math.round(24 * w / h)), 24, bg === '#1a1612' ? undefined : bg, fg), false);
    return this.plane(w, h, basic({ map: t }), x, y, z, 0, ry);
  }
  // animated pixel screen: material whose canvas redraws a few times a second
  animMat(c) { const t = AT(c, false); this.anims.push({ c, t }); return basic({ map: t }); }
  tickProps(time) {
    if ((this._pt = (this._pt || 0) + 1) % 6) return;   // ~10 fps at 60
    for (const a of this.anims) { a.c.draw(time); a.t.needsUpdate = true; }
  }
  collide(cx, cz, w, d) { this.colliders.push([cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2]); }

  buildCamp() {
    const S0 = stratumOf(1);
    const floorT = AT(calm(ART.floorTile(0x4e4236, 3), 0.6, CAMP_BG));
    const wallT = AT(calm(ART.rockTile(0x3d342c, 5), 0.55, [0.8, 0.79, 0.86], 0.85));
    const W = ARENA.maxX - ARENA.minX, D = ARENA.maxZ - ARENA.minZ;
    this.plane(W, D, lambert({ map: rep(floorT, W / 2, D / 2) }), 0, 0, D / 2, -Math.PI / 2);
    // pit walls
    const wm = (w, h) => lambert({ map: rep(wallT, w / 2, h / 2) });
    this.plane(W, ARENA.h, wm(W, ARENA.h), 0, ARENA.h / 2, ARENA.maxZ, 0, Math.PI);
    this.plane(D, ARENA.h, wm(D, ARENA.h), ARENA.minX, ARENA.h / 2, D / 2, 0, Math.PI / 2);
    this.plane(D, ARENA.h, wm(D, ARENA.h), ARENA.maxX, ARENA.h / 2, D / 2, 0, -Math.PI / 2);
    const sideW = ARENA.maxX - TUN.halfW;
    this.plane(sideW, ARENA.h, wm(sideW, ARENA.h), -(TUN.halfW + sideW / 2), ARENA.h / 2, 0);
    this.plane(sideW, ARENA.h, wm(sideW, ARENA.h), TUN.halfW + sideW / 2, ARENA.h / 2, 0);
    this.plane(TUN.halfW * 2, ARENA.h - TUN.h, wm(8, 6), 0, TUN.h + (ARENA.h - TUN.h) / 2, 0);
    // mouth frame with hazard stripes
    // muted hazard frame: still says 'tunnel mouth', no longer the loudest thing on screen
    const hzT = AT(calm(ART.hazardTile('#b8892a', '#1a1612'), 0.55, [0.74, 0.72, 0.72], 0.7));
    const hz = (w, h, x, y) => this.box(w, h, 0.5, x, y, 0.2, lambert({ map: rep(hzT, w / 1.2, h / 1.2) }));
    hz(9.2, 0.6, 0, 6.3); hz(0.6, 6.6, -4.3, 3.3); hz(0.6, 6.6, 4.3, 3.3);
    this.sign('THE BORE', 6, 1.1, 0, 7.45, 0.06, 0);
    // play-area border (amber glow strips)
    const glow = basic({ color: 0xffb347 });
    for (const [w, d, x, z] of [[24, 0.1, 0, 1.4], [24, 0.1, 0, 18.6], [0.1, 17.2, -12, 10], [0.1, 17.2, 12, 10]]) this.box(w, 0.02, d, x, 0.01, z, glow);

    // workshop hut (left)
    const hutM = lambert({ map: rep(AT(ART.plankTile(0x6a5038)), 2, 2) });
    const roofM = lambert({ map: rep(AT(ART.roofTile(0x3a2f26)), 3, 1) });
    this.box(4.4, 3.2, 3.4, -8.2, 1.6, 5.2, hutM); this.box(5.2, 0.35, 4.2, -8.2, 3.35, 5.2, roofM);
    this.box(2.4, 1.6, 0.1, -7.8, 1.6, 6.95, lambert({ map: AT(ART.metalTile(0x2a2a28), false) }));
    this.screen = this.box(2.0, 1.2, 0.05, -7.8, 1.6, 7.02, this.animMat(PROP.workshopScreen()));
    this.sign('WORKSHOP', 3.6, 0.7, -8.2, 4.0, 7.35, 0);
    this.box(1.4, 0.9, 0.8, -5.0, 0.45, 7.5, lambert({ map: AT(ART.crateTile(0x4a4a46), false) }));
    this.collide(-8.2, 5.2, 4.6, 3.6); this.collide(-5.0, 7.5, 1.6, 1.0);
    this.stations.workshop = new THREE.Vector3(-7.8, 1.6, 8.3);
    this.lamps.push({ pos: new THREE.Vector3(-7.8, 2.4, 8.2), color: 0x5fd06a, seg: -1 });

    // refinery tank + furnace hopper (right)
    const metal = lambert({ map: rep(AT(ART.metalTile(0x6a6a62)), 2, 2) });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 4.5, 10), metal); tank.position.set(8.6, 2.25, 3.4); this.group.add(tank);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.3, 10), lambert({ map: AT(ART.metalTile(0x4a4a46)) })); cap.position.set(8.6, 4.6, 3.4); this.group.add(cap);
    this.tankGauge = this.box(0.36, 1.6, 0.06, 8.6, 1.5, 4.95, this.animMat(PROP.gaugeCanvas()));
    this.sign('REFINERY', 2.6, 0.6, 8.6, 5.3, 4.95, 0);
    this.box(2.6, 1.6, 2.2, 6.0, 0.8, 6.4, metal);
    this.furnace = this.box(1.4, 0.3, 0.06, 6.0, 0.9, 7.53, this.animMat(PROP.furnaceCanvas()));
    const darkM = lambert({ map: AT(ART.metalTile(0x2b2620), false) });
    this.box(1.6, 0.5, 1.2, 6.0, 1.85, 6.4, darkM); // hopper
    this.collide(8.6, 3.4, 3.2, 3.2); this.collide(6.0, 6.4, 2.8, 2.4);
    this.stations.refinery = new THREE.Vector3(6.0, 1.2, 8.1);
    this.lamps.push({ pos: new THREE.Vector3(6.0, 1.4, 8.4), color: 0xff7a1a, seg: -1 });
    // pipe from tunnel side
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(4.2, 5.2, -0.3), new THREE.Vector3(6.0, 5.6, 0.9), new THREE.Vector3(7.6, 5.0, 2.2), new THREE.Vector3(8.2, 4.6, 2.7)]);
    this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.22, 6), lambert({ map: rep(AT(ART.metalTile(0x4a4a46)), 6, 1) })));

    // exchange kiosk (right, back)
    this.box(2.4, 2.6, 3.0, 12.2, 1.3, 12.5, hutM); this.box(2.8, 0.3, 3.6, 12.2, 2.75, 12.5, roofM);
    this.box(0.06, 1.0, 1.8, 10.97, 1.4, 12.5, this.animMat(PROP.exchangeScreen()));
    this.sign('EXCHANGE', 2.8, 0.6, 10.9, 3.35, 12.5, -Math.PI / 2);
    const crateM = lambert({ map: AT(ART.crateTile(0x6a5038), false) });
    for (let i = 0; i < 4; i++) this.box(0.9, 0.9, 0.9, 12.6 - (i % 2) * 1.0, 0.45 + Math.floor(i / 2) * 0.9, 15.2, crateM);
    this.collide(12.2, 12.5, 2.6, 3.2); this.collide(12.1, 15.2, 2.2, 1.0);
    this.stations.exchange = new THREE.Vector3(10.2, 1.4, 12.5);
    this.lamps.push({ pos: new THREE.Vector3(10.4, 2.6, 12.5), color: 0xd9a21e, seg: -1 });

    // research lab (left, back): a domed hut with a radar dish
    this.box(3.6, 2.8, 3.4, -11.6, 1.4, 13.6, hutM); this.box(4.2, 0.3, 4.0, -11.6, 2.95, 13.6, roofM);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), lambert({ map: rep(AT(ART.metalTile(0x6a6a62)), 3, 1) })); dome.position.set(-11.6, 3.1, 13.6); this.group.add(dome);
    this.dish = new THREE.Group(); this.dish.position.set(-11.6, 4.6, 13.6); this.group.add(this.dish);
    this.box(0.12, 0.9, 0.12, 0, -0.3, 0, lambert({ color: 0x3a3a36 }), this.dish);
    this.box(1.4, 1.0, 0.1, 0, 0.3, 0.1, lambert({ color: 0xc8c0b0 }), this.dish);
    this.labScreen = this.box(0.06, 1.0, 1.6, -9.78, 1.5, 13.6, this.animMat(PROP.labScreen()));
    this.sign('LAB', 1.6, 0.6, -9.74, 3.4, 13.6, Math.PI / 2);
    this.collide(-11.6, 13.6, 3.8, 3.6);
    this.stations.lab = new THREE.Vector3(-9.0, 1.4, 13.6);
    this.lamps.push({ pos: new THREE.Vector3(-9.2, 2.6, 13.6), color: 0x9f7aff, seg: -1 });

    // rails out of the mouth + camp cart
    const railM = RAIL();
    for (const rx of [-0.7, 0.7]) this.box(0.1, 0.1, 6, rx, 0.06, 3, railM);
    this.campCart = this.makeCart(0, 4.2);
    this.stations.campCart = new THREE.Vector3(0, 1, 4.2);
    this.collide(0, 4.2, 1.8, 1.4);

    // floodlights on the rim
    for (const x of [-11, 11]) {
      const sl = new THREE.SpotLight(0xffb347, 260, 36, 0.75, 0.6, 1.4); sl.position.set(x, 11, 17); sl.target.position.set(x * 0.4, 0, 5); this.scene.add(sl, sl.target);
      this.box(1.2, 0.5, 0.5, x, 11, 17.5, this.floodM || (this.floodM = basic({ map: AT(PROP.floodCanvas(), false) })));
    }
    this.buildWorks({ hutM, roofM, metal, darkM, crateM });   // Grotto Garden + Fabricator (works-view.js)
    mergeStatic(this.group);   // huts, roofs, crates, glow strips, rails: one draw call per material
  }

  buildWorks(mats) { buildWorks(this, mats); }

  makeCart(x, z) {
    const g = new THREE.Group();
    const m = lambert({ map: AT(ART.metalTile(0x4a4a46), false) });
    this.box(1.6, 0.8, 1.2, 0, 0.62, 0, m, g);
    for (const [dx, dz] of [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]]) this.box(0.1, 0.3, 0.3, dx * 1.15, 0.18, dz, lambert({ color: 0x2b2620 }), g);
    this.box(1.3, 0.2, 0.9, 0, 1.05, 0, lambert({ map: AT(ART.plankTile(0x6e6155), false) }), g);
    g.position.set(x, 0, z); this.group.add(g); return g;
  }

  // Containment field: an energy membrane 1.6 m behind the front wall. Balls that slip through
  // holes rattle around behind the bricks instead of flying off into deeper walls.
  // A beacon over the station the player needs next: a light column with a bobbing arrow.
  makeBeacon() {
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), basic({ color: 0xffb347, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
    col.position.y = 3.5; g.add(col); this.beaconCol = col;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.7, 4), basic({ color: 0xffd060 })); arrow.rotation.x = Math.PI; g.add(arrow);
    g.visible = false; this.scene.add(g); this.beacon = { g, arrow };
  }
  updateBeacon(pos, t, pp) {
    if (!this.beacon) this.makeBeacon();
    const B = this.beacon; B.g.visible = !!pos; this.beaconTarget = pos; if (!pos) return;
    // the light column fades as you get close, and never stands in front of the tunnel mouth
    const d = pp ? Math.hypot(pp.x - pos.x, pp.z - pos.z) : 99;
    this.beaconCol.visible = Math.abs(pos.x) > 2 && d > 5; this.beaconCol.material.opacity = Math.min(0.14, 0.02 * (d - 5));
    B.g.position.set(pos.x, 0, pos.z); B.arrow.position.y = 3.6 + Math.sin(t * 3) * 0.3; B.arrow.rotation.y = t * 2;
  }

  makeField() {
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#ffb347';
    for (let i = 0; i < 32; i += 8) { g.fillRect(i, 0, 1, 32); g.fillRect(0, i, 32, 1); }
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(TUN.halfW * 2 / 2, TUN.h / 2); t.colorSpace = THREE.SRGBColorSpace;
    const mat = basic({ map: t, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.field = this.plane(TUN.halfW * 2, TUN.h, mat, 0, TUN.h / 2, -20);
    this.fieldGlow = 0;
  }
  fieldHit() { this.fieldGlow = Math.min(1, this.fieldGlow + 0.25); }
  updateField(z, dt) {
    if (!this.field) this.makeField();
    this.field.position.z += (z - this.field.position.z) * Math.min(1, dt * 4);
    this.fieldGlow = Math.max(0, this.fieldGlow - dt * 3);
    this.field.material.opacity = 0.22 + 0.5 * this.fieldGlow + 0.05 * Math.sin(performance.now() / 200);
    this.field.material.map.offset.y += dt * 0.2;
  }

  // Build tunnel dressing segments down to the back of layer n (segments are TUN.seg long, independent of layers).
  ensureSegments(n) {
    const k = Math.ceil((-layerZ(n) + TUN.gap) / TUN.seg);
    while (this.segments.length <= k) this.buildSegment(this.segments.length);
    const endZ = -(this.segments.length) * TUN.seg;
    if (!this.cap) { this.cap = this.plane(TUN.halfW * 2, TUN.h, lambert({ color: 0x0a0908 }), 0, TUN.h / 2, endZ); }
    this.cap.position.z = endZ;
    this.endZ = endZ;
  }

  buildSegment(k) {
    const z0 = -k * TUN.seg, len = TUN.seg, zc = z0 - len / 2;
    const n = layerAt(zc); const st = stratumOf(n);
    const g = new THREE.Group(); this.group.add(g);
    const wallT = AT(calm(ART.rockTile(st.rock, 30 + (k % 4)), 0.55, RECEDE, 0.85));
    const wall = lambert({ map: rep(wallT, len / 2, TUN.h / 2) });
    const roof = lambert({ map: rep(AT(calm(ART.rockTile(st.rock2, 40 + (k % 3)), 0.5, [0.5, 0.52, 0.6], 0.8)), len / 2, TUN.halfW) });
    this.plane(len, TUN.h, wall, -TUN.halfW, TUN.h / 2, zc, 0, Math.PI / 2, g);
    this.plane(len, TUN.h, wall, TUN.halfW, TUN.h / 2, zc, 0, -Math.PI / 2, g);
    this.plane(TUN.halfW * 2, len, roof, 0, TUN.h, zc, Math.PI / 2, 0, g);
    this.plane(TUN.halfW * 2, len, lambert({ map: rep(AT(calm(ART.floorTile(st.rock2, 50 + (k % 3)), 0.5, RECEDE, 0.85)), TUN.halfW, len / 2) }), 0, 0.001, zc, -Math.PI / 2, 0, g);
    // rails and sleepers
    const railM = RAIL(); const slM = lambert({ map: rep(AT(calm(ART.plankTile(st.rib), 0.7, RECEDE)), 2, 0.3) });
    for (const rx of [-0.7, 0.7]) this.box(0.1, 0.1, len, rx, 0.06, zc, railM, g);
    for (let s = 0; s < 7; s++) this.box(2, 0.06, 0.3, 0, 0.03, z0 - 0.6 - s * 1.3, slM, g);
    // support rib + lamp
    const ribM = lambert({ map: rep(AT(calm(ART.ribTile(st.rib), 0.75, [0.8, 0.8, 0.86])), 1, 3) });
    const rz = z0 - 2.5;
    this.box(0.4, TUN.h, 0.4, -TUN.halfW + 0.2, TUN.h / 2, rz, ribM, g);
    this.box(0.4, TUN.h, 0.4, TUN.halfW - 0.2, TUN.h / 2, rz, ribM, g);
    this.box(TUN.halfW * 2, 0.4, 0.4, 0, TUN.h - 0.2, rz, ribM, g);
    this.box(0.3, 0.2, 0.3, 0, TUN.h - 0.5, rz, basic({ color: st.lamp }), g);
    this.lamps.push({ pos: new THREE.Vector3(0, TUN.h - 0.8, rz), color: st.lamp, seg: k });
    // depth sign
    if (k > 0) this.sign(`L${n}  -${Math.round(-z0)}m`, 1.8, 0.5, -TUN.halfW + 0.02, 4.4, rz + 1.2, Math.PI / 2, '#' + new THREE.Color(st.lamp).getHexString());
    if (k > 0 && n > 10 && Math.floor((n - 1) / 10) !== Math.floor((layerAt(zc + TUN.seg) - 1) / 10)) this.sign(st.name.toUpperCase(), 3.2, 0.55, TUN.halfW - 0.02, 4.6, rz + 2.4, -Math.PI / 2, '#' + new THREE.Color(st.lamp).getHexString());
    mergeStatic(g);
    this.segments.push(g); this._segP = null;
  }

  // Move the light pool onto the lamps nearest the player.
  updateLights(p) {
    const near = [];
    const segP = Math.floor(-p.z / TUN.seg);
    // only the stretch of tunnel the fog lets you see is drawn
    if (segP !== this._segP) { this._segP = segP; for (let i = 0; i < this.segments.length; i++) this.segments[i].visible = i >= segP - 2 && i <= segP + 6; }
    for (const L of this.lamps) {
      if (L.seg >= 0 && Math.abs(L.seg - segP) > 3) continue;
      near.push([L.pos.distanceToSquared(p), L]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i]; const e = near[i];
      if (e) { l.position.copy(e[1].pos); l.color.setHex(e[1].color); l.intensity = (e[1].seg < 0 ? 6 : 14) * (e[1].seg < 0 ? 1 : (this.dim ?? 1)); }
      else l.intensity = 0;
    }
  }

  // Is the point inside walkable/flyable space? Used by drones and drops.
  inTunnel(z) { return z < 0; }
}
