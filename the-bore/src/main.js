// The Bore: boot, game context, input, stations, cart rides, power-ups, combo, prestige and the main loop.
import * as THREE from 'three';
import { TUN, layerZ, POWERUPS, stratumOf, seedMoney, shardsFor, MODS } from './config.js';
import { loadState, saveState, wipeSave, freshState } from './state.js';
import { PS1Pipeline } from './ps1.js';
import { initAudio, setMuted, sfx } from './audio.js';
import { World } from './world.js';
import { Layers } from './layers.js';
import { FX } from './fx.js';
import { Balls } from './balls.js';
import { Drops } from './drops.js';
import { UI, fmt } from './ui.js';
import { Player } from './player.js';
import { Automation } from './automation.js';
import { ensureContracts, contractEvent } from './contracts.js';

const $ = id => document.getElementById(id);

function start(hotData) {
  const fromHot = !!(hotData && hotData.v === 2);
  const S = loadState(fromHot ? hotData : null);
  setMuted(S.muted);

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  document.body.prepend(renderer.domElement);
  const pipeline = new PS1Pipeline(renderer);
  const scene = new THREE.Scene();
  const camp = new THREE.Color(0x15110d);
  scene.background = camp.clone();
  scene.fog = new THREE.Fog(camp.clone(), 10, 48);
  scene.add(new THREE.HemisphereLight(0xffe0c0, 0x201810, 1.1));
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 140);
  scene.add(camera);
  function resize() { renderer.setSize(innerWidth, innerHeight); pipeline.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize);

  // ---------------------------------------------------------------- context
  const G = window.__bore = {
    S, scene, camera, renderer, sfx,
    power: { multi: 0, over: 0, vacuum: 0, rapid: 0, laser: 0, gold: 0 },
    comboN: 0, comboT: 0, hs: 0, shakeAmt: 0, started: false, paused: false, shopOpen: false, dragLook: false,
    input: { k: {}, dx: 0, dy: 0, fire: false },
    get menuOpen() { return !this.started || this.paused || this.shopOpen; },
  };
  G.world = new World(scene);
  G.fx = new FX(G);
  G.layers = new Layers(G);
  G.drops = new Drops(G);
  G.balls = new Balls(G);
  G.ui = new UI(G);
  G.player = new Player(G);
  G.auto = new Automation(G);
  G.frontCart = G.world.makeCart(0, layerZ(S.layer) + 7.5);

  G.save = () => { const p = G.player.pos; S.pos = { x: p.x, y: p.y, z: p.z, yaw: G.player.yaw }; saveState(S); };
  G.hitstop = t => { G.hs = Math.max(G.hs, t); };
  G.shake = a => { G.shakeAmt = Math.min(1.2, Math.max(G.shakeAmt, a)); };
  G.comboMul = () => 1 + 0.015 * Math.min(G.comboN, 200);
  G.combo = () => {
    G.comboN++; G.comboT = 1.6;
    if (G.comboN > S.stats.bestCombo) S.stats.bestCombo = G.comboN;
    if (G.comboN % 5 === 0) G.contractEvent('combo', G.comboN);
  };
  G.contractEvent = (kind, val) => {
    const c = contractEvent(S, kind, val);
    if (c) { G.ui.toast(`CONTRACT DONE: ${c.text}. Claim at the Exchange`); sfx.power(); }
  };
  G.claimContract = i => {
    const c = S.contracts[i]; if (!c) return;
    if (c.k === 'deliver') { if (S.ware[c.t] < c.need) return sfx.deny(); S.ware[c.t] -= c.need; } else if (!c.done) return sfx.deny();
    S.credits += c.reward; S.stats.earned += c.reward; S.ware.lens += c.lens; c.claimed = true;
    ensureContracts(S); sfx.cash(); G.ui.toast(`Contract paid ${fmt(c.reward)} cr${c.lens ? ` + ${c.lens} lenses` : ''}`);
  };
  let earnAcc = 0, earnT = 0;
  G.earned = n => { earnAcc += n; };

  G.powerup = p => {
    const pu = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    const t = pu.time * (1 + 0.15 * S.up.power);
    G.power[pu.id] = pu.id === 'vacuum' ? 2.5 : Math.max(G.power[pu.id], t);
    G.ui.toast('POWER-UP: ' + pu.name); sfx.power(); G.fx.sparks(p, 0xfff2a0, 16, 7); G.fx.screenFlash = 0.25;
  };

  G.onLayerCollapsed = n => {
    if (n !== S.layer) return;
    S.layer++;
    S.maxLayer = Math.max(S.maxLayer, S.layer); S.deepest = Math.max(S.deepest, S.layer);
    G.contractEvent('depth', S.layer - 1);
    G.layers.ensure(); G.auto.placeTurrets(false);
    const st = stratumOf(S.layer);
    G.ui.toast(S.layer % 10 === 1 && S.layer > 1 ? `NEW STRATUM: ${st.name.toUpperCase()}` : S.layer % 10 === 0 ? `LAYER ${n} BROKEN. A WARDEN STIRS AHEAD` : `LAYER ${n} BROKEN`);
    G.save();
  };
  G.onWardenKilled = (n, p) => {
    S.wardens++;
    sfx.warden(); G.shake(1.2); G.hitstop(0.15); G.fx.screenFlash = 0.5;
    if (!S.wardensEver.includes(n)) { S.wardensEver.push(n); S.shards += 1; G.ui.toast(`WARDEN ${n / 10} DESTROYED. First kill: +1 Core shard`); }
    else G.ui.toast('WARDEN DESTROYED');
    G.drops.spawn('relic', 1, 1, p);
  };
  G.onUpgrade = id => { if (['drone', 'turret', 'crew'].includes(id)) G.auto.sync(); };

  // ---------------------------------------------------------------- runs & prestige
  function resetWorld() {
    for (const b of G.balls.pool) if (b.alive) G.balls.kill(b);
    for (const d of G.drops.list.slice()) G.drops.remove(d);
    G.layers.reset(); G.auto.reset();
    G.layers.ensure(); G.auto.sync();
    G.player.pos.set(0, 0, 9); G.player.yaw = 0; G.player.pitch = 0;
    G.frontCart.position.z = layerZ(S.layer) + 7.5;
    G.power = { multi: 0, over: 0, vacuum: 0, rapid: 0, laser: 0, gold: 0 }; G.comboN = 0;
  }
  G.depthReset = () => {
    const gain = shardsFor(S.maxLayer, S.wardens); if (gain <= 0) return sfx.deny();
    const keep = {
      shards: S.shards + gain, resets: S.resets + 1, perks: S.perks, relics: S.relics, fusionsSeen: S.fusionsSeen, deepest: S.deepest,
      wardensEver: S.wardensEver, stats: S.stats, muted: S.muted, tutorial: Math.max(5, S.tutorial), market: S.market, contractSeed: S.contractSeed,
    };
    const mem = S.perks.memory, oldMods = S.mods, oldRecipe = S.recipe, oldC = S.slotC;
    Object.assign(S, freshState(), keep);
    if (mem > 0) for (const id in MODS) if (oldMods[id] > 0) S.mods[id] = mem >= 4 ? oldMods[id] : Math.max(1, Math.min(oldMods[id], mem));
    if (mem >= 2) S.slotC = oldC;
    S.recipe = oldRecipe.map((id, i) => id && S.mods[id] > 0 && (i < 2 || S.slotC) ? id : null);
    if (!S.recipe.some(Boolean)) S.recipe[0] = 'bounce';
    S.credits = seedMoney(S.perks.seed);
    S.layer = S.maxLayer = 1 + 3 * S.perks.express;
    S.up.drone = S.perks.crew;
    ensureContracts(S);
    closeShop(true); fade(() => resetWorld());
    G.ui.toast(`DEPTH RESET #${S.resets}: +${gain} Core shards`); sfx.collapse();
    G.save();
  };
  function newGame() {
    wipeSave();
    Object.assign(S, freshState());
    ensureContracts(S); resetWorld(); G.save();
  }

  // ---------------------------------------------------------------- stations
  const front = new THREE.Vector3();
  const stations = [
    { pos: G.world.stations.workshop, label: () => 'Workshop: upgrades, Ball Lab', use: () => openShop('workshop') },
    { pos: G.world.stations.refinery, label: () => S.carryN > 0 ? `Unload ${S.carryN} items into the refinery` : 'Refinery (your sack is empty)', use: unload },
    { pos: G.world.stations.exchange, label: () => 'Exchange: market and contracts', use: () => openShop('exchange') },
    { pos: G.world.stations.campCart, label: () => `Ride the cart to the front (layer ${S.layer})`, use: () => ride(true) },
    { pos: front, label: () => `Ride the cart back to camp${S.carryN ? ` (${S.carryN} items)` : ''}`, use: () => ride(false) },
  ];
  G.stations = () => { front.copy(G.frontCart.position); return stations; };
  function unload() {
    if (S.carryN <= 0) return sfx.deny();
    S.queue.ore += S.carry.ore; S.queue.crystal += S.carry.crystal; S.queue.gold += S.carry.gold; S.ware.scrap += S.carry.scrap;
    G.ui.toast(`Unloaded ${S.carryN} items`);
    S.carry = { scrap: 0, ore: 0, crystal: 0, gold: 0 }; S.carryN = 0;
    if (S.tutorial === 2) S.tutorial = 3;
    sfx.cash(); G.save();
  }
  function fade(mid) {
    const f = $('fade'); f.style.opacity = '1';
    setTimeout(() => { mid(); setTimeout(() => { f.style.opacity = '0'; }, 120); }, 360);
  }
  function ride(toFront) {
    sfx.cart();
    fade(() => {
      if (toFront) { G.player.pos.set(1.6, 0, G.frontCart.position.z - 1.4); G.player.yaw = 0; }
      else { G.player.pos.set(1.8, 0, 4.6); G.player.yaw = Math.PI; }
      G.player.pitch = 0;
    });
  }
  function openShop(mode) {
    G.shopOpen = true; G.input.fire = false;
    G.ui.open(mode); $('shop').classList.add('on');
    try { document.exitPointerLock?.(); } catch (e) { /* ignore */ }
    sfx.ui();
  }
  function closeShop(silent) {
    if (!G.shopOpen) return;
    G.shopOpen = false; $('shop').classList.remove('on');
    if (!silent) sfx.ui();
    lock(); G.save();
  }
  $('bClose').addEventListener('click', () => closeShop());

  // ---------------------------------------------------------------- input
  const canvas = renderer.domElement, I = G.input;
  function lock() {
    if (G.dragLook) return;
    try {
      const r = canvas.requestPointerLock?.();
      if (r && r.catch) r.catch(() => { G.dragLook = true; });
    } catch (e) { G.dragLook = true; }
  }
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && G.started && !G.shopOpen && !G.dragLook) pause(true);
  });
  document.addEventListener('pointerlockerror', () => { G.dragLook = true; });
  function pause(on) {
    G.paused = on; $('pause').classList.toggle('on', on); I.fire = false;
    if (on) G.save();
  }
  $('bResume').addEventListener('click', () => { pause(false); lock(); initAudio(); });
  canvas.addEventListener('click', () => { if (G.started && !G.menuOpen && !document.pointerLockElement) lock(); });
  addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas || (G.dragLook && e.buttons)) { I.dx += e.movementX; I.dy += e.movementY; }
  });
  canvas.addEventListener('mousedown', e => { if (e.button === 0 && !G.menuOpen) I.fire = true; });
  addEventListener('mouseup', e => { if (e.button === 0) I.fire = false; });
  addEventListener('blur', () => { I.fire = false; for (const k in I.k) I.k[k] = false; });
  addEventListener('keydown', e => {
    if (e.code === 'Tab') { e.preventDefault(); if (!G.started || G.paused) return; if (G.shopOpen) closeShop(); else openShop('workshop'); return; }
    if (e.code === 'KeyE' && G.shopOpen && G.ui.mode === 'exchange') { closeShop(); return; }
    if (e.code === 'Escape' && G.shopOpen) { closeShop(); return; }
    if (G.menuOpen) return;
    I.k[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'KeyE' && G.player.target) G.player.target.use();
    if (e.code === 'KeyM') { S.muted = !S.muted; setMuted(S.muted); G.ui.toast(S.muted ? 'Sound off' : 'Sound on'); }
    if (e.code === 'KeyQ') cycleSlotB();
    if (e.code === 'KeyP' && G.dragLook) pause(true);
  });
  addEventListener('keyup', e => { I.k[e.code] = false; });
  function cycleSlotB() {
    const opts = [null, ...Object.keys(MODS).filter(id => S.mods[id] > 0 && id !== S.recipe[0] && id !== S.recipe[2])];
    const i = opts.indexOf(S.recipe[1]);
    S.recipe[1] = opts[(i + 1) % opts.length];
    sfx.ui(); G.ui.toast(`Slot B: ${S.recipe[1] ? MODS[S.recipe[1]].name : 'empty'}`);
  }

  // ---------------------------------------------------------------- start screen & offline earnings
  if (S.stats.shots > 0) { $('bPlay').textContent = 'Continue digging'; $('bNew').style.display = ''; }
  if (!fromHot && S.savedAt > 0 && S.rate > 0 && (S.up.drone > 0 || S.up.turret > 0 || S.up.autosell > 0)) {
    const away = (Date.now() - S.savedAt) / 1000;
    const cap = (2 + 2 * S.perks.offline) * 3600, frac = 0.1 + 0.08 * S.perks.offline;
    const got = Math.floor(S.rate * Math.min(away, cap) * frac);
    if (away > 60 && got > 0) {
      S.credits += got; S.stats.earned += got;
      const p = document.createElement('p'); p.className = 'sub'; p.style.color = 'var(--acc)';
      p.textContent = `While you were away the night shift earned ${fmt(got)} credits.`;
      $('bPlay').parentElement.before(p);
    }
  }
  let confirmNew = false;
  $('bNew').addEventListener('click', () => {
    if (!confirmNew) { confirmNew = true; $('bNew').textContent = 'Click again to wipe your save'; return; }
    newGame(); $('bNew').style.display = 'none'; $('bPlay').textContent = 'Start digging';
  });
  $('bPlay').addEventListener('click', () => {
    initAudio(); G.started = true; $('start').classList.remove('on'); $('hud').classList.remove('off'); lock();
  });

  // ---------------------------------------------------------------- boot world
  ensureContracts(S);
  G.layers.ensure(); G.auto.sync();
  G.player.restore(S.pos);
  resize();

  // hot reload: keep state across republishes
  window.claude?.hot?.snapshot?.(() => { const p = G.player.pos; S.pos = { x: p.x, y: p.y, z: p.z, yaw: G.player.yaw }; return JSON.parse(JSON.stringify(S)); });
  addEventListener('visibilitychange', () => { if (document.hidden) G.save(); });
  addEventListener('pagehide', () => G.save());

  // ---------------------------------------------------------------- loop
  let last = performance.now(), saveT = 0;
  const fogTarget = new THREE.Color();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const running = G.started && !G.paused && !G.shopOpen;
    if (running || (G.started && G.shopOpen)) {
      // hit-stop slows the world, not the camera
      const gdt = G.hs > 0 ? dt * 0.06 : dt; G.hs -= dt;
      S.stats.time += dt;
      G.player.update(dt);
      G.balls.update(gdt); G.layers.update(gdt); G.drops.update(gdt); G.auto.update(gdt);
      for (const k in G.power) if (G.power[k] > 0) G.power[k] = Math.max(0, G.power[k] - gdt);
      G.comboT -= gdt; if (G.comboT <= 0) G.comboN = 0;
      G.shakeAmt = Math.max(0, G.shakeAmt - dt * 2.5);
      // tutorial
      if (S.tutorial === 0 && S.stats.blocks > 0) S.tutorial = 1;
      if (S.tutorial === 1 && S.carryN > 0) S.tutorial = 2;
      // front cart follows the wall
      const fz = layerZ(S.layer) + 7.5; G.frontCart.position.z += (fz - G.frontCart.position.z) * Math.min(1, dt * 2);
      // income rate for offline earnings
      earnT += dt; if (earnT >= 10) { S.rate = S.rate * 0.7 + 0.3 * earnAcc / earnT; earnAcc = 0; earnT = 0; }
      saveT += dt; if (saveT > 10) { saveT = 0; G.save(); }
    } else G.player.update(0);
    G.fx.update(dt, camera, innerWidth, innerHeight);
    G.world.updateLights(G.player.pos);
    // fog colour follows the stratum you stand in
    const pz = G.player.pos.z;
    if (pz < 0) { const n = Math.max(1, Math.floor((TUN.firstZ - pz) / TUN.gap) + 2); fogTarget.setHex(stratumOf(n).fog); } else fogTarget.copy(camp);
    scene.fog.color.lerp(fogTarget, Math.min(1, dt * 2)); scene.background.copy(scene.fog.color);
    pipeline.mat.uniforms.uFlash.value = G.fx.screenFlash;
    pipeline.render(scene, camera);
    if (G.started) G.ui.update();
  }
  requestAnimationFrame(frame);
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
