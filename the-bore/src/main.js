// The Bore: boot, game context, input, stations, cart rides, power-ups, combo, prestige and the main loop.
import { TRAILS } from './cosmetics.js';
import { isTouch, initTouch, goFullscreen } from './touch.js';
import { expById, expLoot, lootText, EXPEDITIONS } from './expeditions.js';
import { SLUG_LVL } from './player.js';
import { PASS_TIERS, PASS_XP, PASS_GAIN, passReward, rollPass } from './pass.js';
import { ico } from './art/ui-icons.js';
import { logoCanvas } from './art/world.js';
import { CACHE_TIERS, REWARD_ICON, rollReward, cacheCount, nextCache } from './caches.js';
import * as THREE from 'three';
import { TUN, layerZ, POWERUPS, stratumOf, seedMoney, shardsFor, MODS, valueScale } from './config.js';
import { loadState, saveState, wipeSave, freshState, exportSave, importSave } from './state.js';
import { PS1Pipeline } from './ps1.js';
import { initAudio, setMuted, setVolume, sfx, music, suspendAudio } from './audio.js';
import { World } from './world.js';
import { Layers } from './layers.js';
import { FX } from './fx.js';
import { Balls } from './balls.js';
import { Drops } from './drops.js';
import { Juice } from './juice.js';
import { flyIcon, popText, bump } from './anim.js';
import { UI, fmt, fmtTime } from './ui.js';
import { Player } from './player.js';
import { Automation } from './automation.js';
import { ensureContracts, contractEvent } from './contracts.js';
import { computeMods } from './mods.js';
import { Companions } from './companions.js';
import { Events } from './events.js';
import { essenceFor, ASC_UPS } from './ascend.js';
import { Works } from './works.js';
import { WorksView } from './works-view.js';
import * as WK from './works.js';
import * as PRES from './prestige.js';
import { embersFor, marksFor, FORGE } from './prestige.js';
import { trialById } from './trials.js';
import { pressureBonus, PRESSURE_UNLOCK } from './pressure.js';
import { JOURNAL } from './journal.js';
import { BOONS, BOON_RARITY, boonById, rollBoons } from './boons.js';
import { rollDaily, dailyProgress, dailyReward, dailyMod } from './daily.js';
import { QUESTS, questAt, questValue, questProgress, rewardText } from './quests.js';
import { researchAvailable } from './meta.js';
import { xpNeed, TALENTS, RESEARCH, ACHIEVEMENTS, rollRelic, relicLevel, RARITY, COMPANIONS } from './meta.js';
import { UPGRADES, upgradeCost } from './config.js';
import * as CFG from './config.js';
import * as META from './meta.js';
import * as AUTO from './automation.js';
import * as ASC from './ascend.js';
import * as TRIALS_MOD from './trials.js';
import { checkUnlocks, isUnlocked } from './unlocks.js';
import { Loot, lootDebug } from './items.js';
import { tickChips } from './autopilot.js';
import { Supply } from './supply.js';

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
  // crisper default: 360 render lines on desktop, 300 on phones (once; the slider and the phone
  // auto-downscale still work from there)
  if (!S.settings.crisp) { S.settings.crisp = 1; if (S.settings.res <= 240) S.settings.res = isTouch() ? 300 : 360; }
  const scene = new THREE.Scene();
  const camp = new THREE.Color(0x221a14);
  scene.background = camp.clone();
  scene.fog = new THREE.Fog(camp.clone(), 12, 52);
  // cool blue-violet fill against warm lamps: shadows read as shadows, lit things as lit
  const hemi = new THREE.HemisphereLight(0xffe4c8, 0x2a2238, 1.1); scene.add(hemi);
  const HEMI = { campSky: new THREE.Color(0xffe0c4), campGnd: new THREE.Color(0x2a2238), tunSky: new THREE.Color(0x8890c0), tunGnd: new THREE.Color(0x181428) };
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 140);
  scene.add(camera);
  function resize() { renderer.setSize(innerWidth, innerHeight); pipeline.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize);

  // ---------------------------------------------------------------- context
  const G = window.__bore = {
    S, scene, camera, renderer, sfx, m: computeMods(S), frenzy: 0, frenzyCd: 0, manual: false, noRender: false,
    power: { multi: 0, over: 0, vacuum: 0, rapid: 0, laser: 0, gold: 0 },
    dmgSrc: {}, comboN: 0, comboT: 0, hs: 0, shakeAmt: 0, started: false, paused: false, shopOpen: false, dragLook: false,
    input: { k: {}, dx: 0, dy: 0, fire: false },
    get menuOpen() { return !this.started || this.paused || this.shopOpen; },
  };
  G.world = new World(scene);
  G.fx = new FX(G);
  G.layers = new Layers(G);
  G.drops = new Drops(G); G.juice = new Juice(G);
  G.balls = new Balls(G);
  G.ui = new UI(G);
  G.player = new Player(G);
  G.auto = new Automation(G);
  G.comps = new Companions(G);
  G.works = new Works(G); window.__boreWorks = WK;
  G.worksView = new WorksView(G);   // garden beds, crops, harvest drone, Fabricator press and belt   // rare finds, the Grotto Garden, the Fabricator, logistics (works.js)
  G.events = new Events(G);
  G.loot = new Loot(G); G.lootDebug = lootDebug(G);   // gear, collection finds, boosts (items.js)
  G.refresh = () => { if (G.shopOpen) G.ui.dirty = true; G.m = computeMods(S); if (new Set(S.comp.active).size !== S.comp.active.length) S.comp.active = [...new Set(S.comp.active)]; if (S.comp.active.length > G.m.compSlots) { S.comp.active = S.comp.active.slice(-G.m.compSlots); G.m = computeMods(S); } G.auto.sync(); G.comps.sync(); };

  // ---------------------------------------------------------------- XP, talents, relics, achievements
  G.talentPoints = () => S.level + (G.m.talentBonus ? Math.floor(S.level / 5) : 0) - TALENTS.reduce((n, t) => n + (S.talents[t.id] || 0), 0);
  G.gainXp = x => {
    S.xp += x * G.m.xpMul;
    let up = 0;
    while (S.xp >= xpNeed(S.level)) { S.xp -= xpNeed(S.level); S.level++; up++; }
    if (up) {
      if (S.level > (S.stats.bestLevel || 0)) S.stats.bestLevel = S.level;
      // milestone levels pay out a cache (once per level per prestige; each run climbs again)
      for (let L = S.level - up + 1; L <= S.level; L++) if (L % 5 === 0 && !G.manual) {
        const tier = L % 20 === 0 ? 'core' : L % 10 === 0 ? 'silver' : 'iron';
        S.caches[tier] = (S.caches[tier] || 0) + 1;
        if (G.started) G.ui.reveal({ label: 'LEVEL ' + L, icon: 'xp', name: CACHE_TIERS[tier].name, desc: `Milestone reward. ${G.touch ? 'Tap CACHE' : 'Press C'} to open it. Next at level ${L + 5}.` });
      }
      if (S.level === 1 && !S.stats.talentTaught) { S.stats.talentTaught = true; G.ui.banner?.('LEVEL UP', 'Press T to spend your talent point'); }
      else if (S.level <= 3 || S.level % 5 === 0 || G.talentPoints() <= 1) G.ui.toast(`LEVEL ${S.level}! Talent point ready [T]`);
      sfx.levelup(); G.buzz([15, 40, 15]); G.fx.screenFlash = 0.3;
      if (S.level >= 5 && S.level - up < 5 && !S.stats.barTaught) { S.stats.barTaught = true; setTimeout(() => G.ui.banner?.('NEW ABILITY: BARRAGE', 'Press F (LB) to fire a fan of 12 balls'), 900); }
      if (S.level >= 15 && S.level - up < 15 && !S.stats.shockTaught) { S.stats.shockTaught = true; setTimeout(() => G.ui.banner?.('NEW ABILITY: SHOCKWAVE', 'Press R (RB) near the wall to hit every block'), 900); }
      if (S.level >= SLUG_LVL && S.level - up < SLUG_LVL && !S.stats.slugTaught) { S.stats.slugTaught = true; setTimeout(() => G.ui.toast('NEW: CHARGE SHOT. Hold right mouse (LT) and release to fire a piercing Slug'), 1500); }
    }
  };
  G.findRelic = min => {
    const r = rollRelic(min); const before = relicLevel(S.relicN[r.id] || 0); const setsBefore = META.setsOwned(S).map(z => z.id);
    S.relicN[r.id] = (S.relicN[r.id] || 0) + (G.m.relicDouble ? 2 : 1); S.relics++;
    const after = relicLevel(S.relicN[r.id]);
    G.ui.toast(`${r.rarity.toUpperCase()} RELIC: ${r.name}${after > before ? ` reaches Lv ${after}` : ''}`);
    sfx.power(); G.fx.screenFlash = 0.25; G.refresh();
    const fresh = META.setsOwned(S).find(z => !setsBefore.includes(z.id)); if (fresh) setTimeout(() => { G.ui.toast(`RELIC SET COMPLETE: ${fresh.name}. ${fresh.desc}`); sfx.levelup(); }, 900);
  };
  G.checkAch = () => {
    const mt = CFG.masteryTotal(S); G.lastMastery ??= mt;
    if (mt > G.lastMastery && G.started) G.ui.toast(`BLOCK MASTERY RANK ${mt}: +${mt}% damage and value`);
    if (mt !== G.lastMastery || mt !== G.m.mastery) { G.lastMastery = mt; G.refresh(); }
    for (const t of TRAILS) if (!S.trailsSeen.includes(t.id) && t.check(S)) { S.trailsSeen.push(t.id); if (G.started) { G.ui.toast(`NEW BALL TRAIL: ${t.name}. Equip it in the Ball Lab`); sfx.levelup(); } }
    let got = false;
    for (const a of ACHIEVEMENTS) if (!S.ach.includes(a.id) && a.check(S)) { S.ach.push(a.id); got = true; G.ui.toast(`ACHIEVEMENT: ${a.name} (+${a.pts * 2}% damage and value)`); }
    if (got) { sfx.buy(); G.refresh(); }
  };
  // ---------------------------------------------------------------- Foreman's Orders
  G.quest = () => S.quest.i < QUESTS.length ? QUESTS[S.quest.i] : (S.quest.gen || (S.quest.gen = questAt(S.quest.i, S)));
  G.questCredits = q => Math.max(q.reward.cr || 0, Math.floor(Math.max(S.rate || 0, S.rateAll || 0) * (q.reward.secs || 0)));
  // progressive unlocks: tabs and stations open as the orders introduce them (unlocks.js)
  G.checkUnlocks = () => { for (const u of checkUnlocks(S)) { G.ui.reveal(u); G.save(); } };
  G.isUnlocked = id => isUnlocked(S, id);
  G.checkQuest = () => {
    if (G.started) G.checkUnlocks();
    // orders that are already satisfied complete together, with one toast
    const done = [];
    for (let k = 0; k < 8; k++) {
      const q = G.quest(); if (questProgress(q, S) < q.need) break;
      const r = q.reward, cr = G.questCredits(q);
      S.credits += cr; S.stats.earned += cr;
      S.ware.lens += r.lens || 0; S.ware.bar += r.bar || 0; S.shards += r.shards || 0;
      done.push(`${q.text}. ${rewardText(r, cr, fmt)}`);
      if (r.relic) G.findRelic(r.relic);
      G.passXp('order'); G.loot.onQuest();
      G.nextQuest();
    }
    if (!done.length) return;
    G.ui.toast(done.length === 1 ? `ORDER DONE: ${done[0]}` : `${done.length} ORDERS DONE: ${done.map(t => t.split('.')[0]).join(' · ')}`); sfx.levelup(); G.fx.screenFlash = 0.2;
    // an order finished from inside the shop (a purchase, a sale) also gets a stamp, just above the toast box that sits over the shop
    if (G.shopOpen && !G.manual && !G.noRender) popText(done.length === 1 ? 'ORDER DONE' : `${done.length} ORDERS DONE`, { x: innerWidth / 2, y: innerHeight - (G.touch ? 92 : 112) }, 'gold stamp', 1500, { slam: true });
  };
  G.checkTrial = () => {
    const T = S.trial; if (!T) return; const t = trialById(T.id); if (!t) { S.trial = null; return; }   // a trial this build doesn't know
    if (G.m.timeLimit && S.stats.time - T.start > G.m.timeLimit) { S.trial = null; G.ui.toast(`TRIAL FAILED: ${t.name} (out of time)`); sfx.deny(); G.refresh(); return; }
    if (S.maxLayer >= T.goal) {
      S.trial = null; if (!S.trialsDone.includes(t.id)) S.trialsDone.push(t.id);
      G.ui.toast(`TRIAL COMPLETE: ${t.name}. ${t.reward}`); sfx.levelup(); G.fx.screenFlash = 0.5; G.shake(0.6); G.refresh();
    }
  };
  G.nextQuest = () => { S.quest.i++; S.stats.bestComboQ = 0; S.quest.gen = null; S.quest.since = S.stats.time; S.quest.base = questValue(G.quest(), S); G.ui.questFlash = 1.2; };
  G.skipQuest = () => { G.ui.toast('Order skipped'); sfx.ui(); G.nextQuest(); };
  // ---------------------------------------------------------------- Daily Dig
  G.checkDaily = () => {
    if (rollDaily(S)) { G.refresh(); if (G.started) G.ui.toast(`NEW DAY: ${dailyMod(S.daily.day).name} (${dailyMod(S.daily.day).desc})`); }
    const D = S.daily;
    if (!D.done && D.goal && dailyProgress(S) >= D.goal.need) {
      D.done = true; D.streak++; D.best = Math.max(D.best || 0, D.streak);
      const r = dailyReward(D.streak);
      S.ware.lens += r.lens; S.shards += r.shards;
      G.ui.toast(`DAILY DONE · ${D.streak} day streak: +${r.lens} lenses${r.shards ? ` +${r.shards} shards` : ''}`); sfx.levelup(); G.fx.screenFlash = 0.3;
      if (r.relic) G.findRelic(r.relic);
      G.grantCache(D.streak % 7 === 0 ? 'core' : 'silver'); G.passXp('daily'); G.loot.onDaily(D.streak);
    }
  };
  rollPass(S);
  // saves from older builds can hold levels past a node's current max
  { const cl = (up, list) => { if (!up) return; for (const u of list) if (up[u.id] > u.max) up[u.id] = u.max; };
    cl(S.breach.up, PRES.FORGE); cl(S.legacy.up, PRES.LEGACY); cl(S.asc.up, ASC_UPS); }
  const newDay = rollDaily(S); G.m = computeMods(S);
  G.frontCart = G.world.makeCart(0, layerZ(S.layer) + 7.5);

  G.save = () => { if (G.loadingSave || G.cacheSpinning) return; /* mid-spin: keep the last save */ const p = G.player.pos; S.pos = { x: p.x, y: p.y, z: p.z, yaw: G.player.yaw }; S.wall = G.layers.snapshot(); saveState(S); };
  // hit-stop and slow motion are motion effects: off with screen shake at 0 or the OS "reduce motion" setting
  const rmq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const stillMode = () => (S.settings.shake ?? 1) <= 0 || !!(rmq && rmq.matches);
  G.hitstop = t => { if (!stillMode()) G.hs = Math.max(G.hs, t); };
  G.buzz = p => { if (G.touch && S.settings.haptics && !G.manual && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* unsupported */ } };
  // big moments: a short slow-motion and a field-of-view punch (scaled by the screen shake setting)
  G.slowmo = t => { if (!G.manual && !stillMode()) G.slow = Math.max(G.slow || 0, t); };
  G.fovKick = k => { G.fk = Math.max(G.fk || 0, k * (S.settings.shake ?? 1)); };
  G.shake = a => { a *= S.settings.shake; G.shakeAmt = Math.min(1.2, Math.max(G.shakeAmt, a)); };
  G.comboMul = () => 1 + 0.01 * Math.min(G.comboN, 100) * G.m.comboMul;
  G.combo = () => {
    G.comboN++; G.comboT = G.m.comboWindow;
    if (G.comboN % 50 === 0 && G.frenzyCd <= 0) { G.frenzy = 6; G.frenzyCd = 20; G.ui.toast(`FRENZY! x${G.comboN} combo: faster fire, +25% damage`); sfx.power(); G.fx.screenFlash = 0.3; G.fovKick(5); }
    if (G.comboN > S.stats.bestCombo) S.stats.bestCombo = G.comboN;
    if (G.comboN > (S.stats.bestComboToday || 0)) S.stats.bestComboToday = G.comboN;
    if (G.comboN > (S.stats.bestComboQ || 0)) S.stats.bestComboQ = G.comboN;
    if (G.comboN % 5 === 0) G.contractEvent('combo', G.comboN);
    // milestone pops: the combo counter punches and a callout rises from the crosshair
    if (!G.manual && (G.comboN === 10 || G.comboN === 25 || G.comboN % 50 === 0) && !G.menuOpen && G.player.pos.z < 0.5) {   // never over a menu or in camp
      const word = G.comboN >= 200 ? 'UNSTOPPABLE' : G.comboN >= 100 ? 'RAMPAGE' : G.comboN >= 50 ? 'ON FIRE' : G.comboN >= 25 ? 'GREAT' : 'NICE';
      popText(`x${G.comboN} ${word}!`, { x: innerWidth / 2, y: innerHeight * 0.36 }, 'gold combo', 1100); bump($('combo'), 1.5, 260);
      sfx.tick?.(Math.min(24, G.comboN / 5)); G.buzz(12);
    }
  };
  G.pop = (t, cls = 'gold') => { if (!G.manual && !G.noRender) popText(t, { x: innerWidth / 2, y: G.touch ? innerHeight / 2 - 92 : innerHeight * 0.62 }, cls, 800, { key: 'gun', rise: G.touch ? 14 : 36 }); };   // phones: above the ring, clear of the block label and the prompt
  G.contractEvent = (kind, val) => {
    const c = contractEvent(S, kind, val);
    if (c) { G.ui.toast(`CONTRACT DONE: ${c.text}. Claim at the Exchange`); sfx.power(); }
  };
  G.claimContract = i => {
    const c = S.contracts[i]; if (!c) return;
    if (c.k === 'deliver') { if (S.ware[c.t] < c.need) return sfx.deny(); S.ware[c.t] -= c.need; } else if (!c.done) return sfx.deny();
    S.credits += c.reward; S.stats.earned += c.reward; S.ware.lens += c.lens; c.claimed = true; S.stats.contracts++;
    ensureContracts(S); sfx.cash(); G.ui.toast(`Contract paid ${fmt(c.reward)} cr${c.lens ? ` + ${c.lens} lenses` : ''}`);
  };
  // two income rates: automatic income only (offline earnings) and a slow average of all sales (order rewards)
  let earnAcc = 0, allAcc = 0, earnT = 0;
  G.earned = (n, auto) => { allAcc += n; if (auto) earnAcc += n; };

  // Lucky stone: a rare block that pays out one of several jackpots
  G.lucky = (p, val) => {
    if (G.manual) { S.credits += Math.round(val * 20); return; }
    const r = Math.random(); let name;
    if (r < 0.34) { name = 'GOLD FOUNTAIN'; G.drops.spawn('gold', 14 + Math.floor(Math.random() * 10), val, p); }
    else if (r < 0.56) { name = 'TRIPLE POWER'; for (let i = 0; i < 3; i++) setTimeout(() => G.powerup(p), i * 260); }
    else if (r < 0.74) { const t = Math.random() < 0.25 ? 'core' : 'silver'; name = CACHE_TIERS[t].name.toUpperCase(); G.grantCache(t); }
    else if (r < 0.88 && G.grantBoost) { name = 'BOOST'; G.grantBoost(null, 'lucky'); }
    else { name = 'XP SURGE'; G.gainXp(xpNeed(S.level) * 0.5 / (G.m.xpMul || 1)); }
    S.stats.lucky = (S.stats.lucky || 0) + 1;
    G.ui.banner?.('LUCKY!', name); sfx.levelup(); G.buzz([20, 30, 20, 30, 40]);
    G.fx.sparks(p, 0xffd84a, 40, 10); G.fx.screenFlash = 0.35;
  };
  G.powerup = p => {
    const pu = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    const t = pu.time * G.m.powerTime;
    G.power[pu.id] = pu.id === 'vacuum' ? 2.5 : Math.max(G.power[pu.id], t);
    G.ui.toast('POWER-UP: ' + pu.name); sfx.power(); G.fx.sparks(p, 0xfff2a0, 16, 7); G.fx.screenFlash = 0.25;
  };

  G.journal = (at, n) => {
    for (const j of JOURNAL) if (j.at === at && j.n === n && !S.journal.includes(j.id)) {
      S.journal.push(j.id); setTimeout(() => G.ui.toast(`JOURNAL PAGE: "${j.title}" (Workshop > Codex)`), 2200);
    }
  };
  // A run has stalled when no new layer came for `sec` seconds, or when it only creeps
  // (fewer than 2 new layers in the last 5 minutes): a crawl is a stall too.
  G.layerHist = []; G.lastProgress = S.stats.time; G.sessionT = S.stats.time;   // a fresh load is never 'stalled'
  G.stalled = (sec = 60) => {
    const t = S.stats.time, since = t - (G.lastProgress ?? S.runStart.time ?? 0);
    if (since > sec) return true;
    if (t - (S.runStart.time || 0) < 300 || t - (G.sessionT ?? 0) < 300) return false;   // the crawl rule needs 5 min of this session
    let n = 0; for (const h of G.layerHist) if (t - h <= 300) n++;
    return n < 2;
  };
  G.onLayerCollapsed = n => {
    if (n + 1 > S.maxLayer) { G.lastProgress = S.stats.time; G.layerHist.push(S.stats.time); if (G.layerHist.length > 24) G.layerHist.shift(); }
    if (n !== S.layer) return;
    // balls can slip through holes and collapse deeper walls early: skip past any of those
    do { S.layer++; } while (G.layers.map.get(S.layer)?.collapsed);
    S.maxLayer = Math.max(S.maxLayer, S.layer); S.deepest = Math.max(S.deepest, S.layer);
    G.contractEvent('depth', S.layer - 1);
    if (n % 10 === 0) G.split(n, G.manual);
    G.layers.ensure(); G.auto.placeTurrets(false);
    const st = stratumOf(S.layer);
    const ln = S.layer;  // delayed toasts are dropped if that layer is already gone
    if (G.layers.front()?.rich) setTimeout(() => { if (S.layer === ln) G.ui.toast('RICH VEIN AHEAD: ore, crystal and gold'); }, 1200);
    const fx = G.layers.front()?.ax; if (fx) setTimeout(() => { if (S.layer === ln) G.ui.toast(`ELITE WALL: ${fx.name.toUpperCase()} (${fx.desc})`); }, 1200);
    if (S.layer % 10 === 1) G.journal('stratum', S.layer);
    if (S.layer % 10 === 0) { const W = CFG.wardenOf(S.layer); setTimeout(() => G.ui.banner(W.name.toUpperCase(), W.tip, '#ff5a3a'), 900); }
    else if (S.layer % 10 === 1 && S.layer > 1) setTimeout(() => G.ui.banner(st.name.toUpperCase(), `Stratum ${Math.floor((S.layer - 1) / 10) + 1} · layers ${S.layer}-${S.layer + 9}`, '#' + new THREE.Color(st.lamp).getHexString()), 900);
    const plainLayer = S.layer % 10 !== 0 && !(S.layer % 10 === 1 && S.layer > 1);
    const stamped = G.juice?.layerClear(n, !plainLayer);   // the cleared-layer beat (stamp, sting, depth punch); it replaces the plain toast
    if (!(plainLayer && stamped)) G.ui.toast(S.layer % 10 === 1 && S.layer > 1 ? `NEW STRATUM: ${st.name.toUpperCase()}` : S.layer % 10 === 0 ? `LAYER ${n} BROKEN. THE ${CFG.wardenOf(n + 1).name.toUpperCase()} STIRS AHEAD` : `LAYER ${n} BROKEN`);
    G.save();
  };
  // speed records: fastest run time to each 10th layer, across all runs
  G.split = (n, quiet) => {
    const t = S.stats.time - (S.runStart.time || 0), best = S.records[n];
    if (S.startLayer > 1 && n <= S.startLayer + 9) return;            // head starts don't count
    if (best == null || t < best) { S.records[n] = t; if (!quiet && best != null) setTimeout(() => G.ui.toast(`NEW RECORD: layer ${n} in ${fmtTime(t)} (was ${fmtTime(best)})`), 1600); }
  };
  const legacyRow = (tier, gain) => { const n = marksFor(tier, gain); return n > 0 ? [['Legacy Marks', '+' + fmt(n)]] : []; };
  G.runReport = (title, extra, next) => {
    const R = S.runStart, st = S.stats, t = st.time - (R.time || 0);
    const rows = [
      ['Run time', fmtTime(t)], ['Deepest layer', S.maxLayer], ['Blocks broken', fmt(st.blocks - (R.blocks || 0))],
      ['Credits earned', fmt(st.earned - (R.earned || 0))], ['Wardens destroyed', S.wardens], ['Talent level', S.level],
      ['Tunnel events', (st.events || 0) - (R.events || 0)], ['Gremlins caught', (st.gremlins || 0) - (R.gremlins || 0)],
    ];
    const bl = Object.keys(S.boons || {}); if (bl.length) rows.push(['Boons', bl.map(id => boonById(id).name + (S.boons[id] > 1 ? ' x' + S.boons[id] : '')).join(', ')]);
    let html = rows.map(([k, v]) => k === 'Boons' ? `<span class="wide">${k}</span><b class="wide">${v}</b>` : `<span>${k}</span><b>${v}</b>`).join('');
    html += extra.map(([k, v]) => `<span>${k}</span><b class="rec">${v}</b>`).join('');
    if (next) html += `<span class="nx">${next}</span>`;
    const recs = Object.keys(S.records).map(Number).sort((a, b) => a - b).filter(k => k <= S.maxLayer).slice(-4);
    if (recs.length) html += `<span class="hd">YOUR SPEED RECORDS</span>` + recs.map(k => `<span>Layer ${k}</span><b>${fmtTime(S.records[k])}</b>`).join('');
    const share = `THE BORE · ${title}\n⛏ Layer ${S.maxLayer} in ${fmtTime(t)} · ${fmt(st.blocks - (R.blocks || 0))} blocks · ${S.wardens} Warden${S.wardens === 1 ? '' : 's'}\n🔥 Best combo x${st.bestCombo} · ${S.resets} reset${S.resets === 1 ? '' : 's'}${S.asc.n ? ` · ascended ${S.asc.n}x` : ''}${bl.length ? `\n✨ ${bl.slice(0, 4).map(id => boonById(id).name).join(', ')}` : ''}\nHow deep can you dig?`;
    return { title, html, share };
  };
  G.showReport = rep => {
    if (G.manual) return;
    // the prestige cinematic is still drawing its title: show the report once it has finished
    // (the world holds still meanwhile, so no boon draft or cache opens in between)
    if (G.fx && G.fx.pres) { G.paused = true; clearTimeout(G.repWait); G.repWait = setTimeout(() => G.showReport(rep), 100); return; }
    $('repTitle').textContent = rep.title; $('repBody').innerHTML = rep.html; $('report').classList.add('on'); G.lastShare = rep.share; $('bShare').textContent = 'Share run'; $('bShare').style.display = ''; $('bReport').textContent = 'Dig again'; G.wbPending = null;
    G.paused = true; try { document.exitPointerLock?.(); } catch (e) { /* ignore */ }
  };
  $('bShare').addEventListener('click', async () => {
    const text = G.lastShare || ''; let ok = false;
    try { if (navigator.share) { await navigator.share({ text }); ok = true; } } catch (e) { /* cancelled */ }
    if (!ok) try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { /* no clipboard */ }
    $('bShare').textContent = ok ? 'Copied!' : 'Could not copy'; sfx.ui();
  });
  $('bReport').addEventListener('click', () => {
    const wb = G.wbPending; G.wbPending = null;
    $('report').classList.remove('on');
    // only resume play if nothing else (pause menu, boon draft, cache) was waiting underneath
    if (!wb || !($('pause').classList.contains('on') || boonOpen || cacheOpen)) { G.paused = false; lock(); }
    if (wb) {   // collect the night shift's haul: coins arc into the counter
      if (wb.got > 0) { S.credits += wb.got; S.stats.earned += wb.got; if (wb.daily && S.daily.goal && S.daily.goal.v === 'earned') S.daily.base += wb.got; }
      sfx.cash();
      const from = $('bReport'), to = $('cr');
      for (let i = 0; i < Math.min(14, 4 + Math.floor(Math.log10(wb.got + 1) * 2)); i++) flyIcon('cr', from, to, { delay: i * 0.05, burst: true, size: 26, pop: 1.8, onLand: () => sfx.coin?.(i) });
      G.save();
    }
  });
  // Welcome-back card: what the camp did while you were gone. Credits land when you tap Collect.
  G.welcome = (away, got, opts = {}) => {
    if (G.manual) return;
    if (G.wbPending) { got += G.wbPending.got; away = Math.max(away, G.wbPending.away || 0); }   // an uncollected card folds into the new one
    else if ($('report').classList.contains('on')) { if (got > 0) { S.credits += got; S.stats.earned += got; G.ui.toast(`Night shift: +${fmt(got)} credits`); } return; }
    const h = away / 3600, dur = h >= 1 ? `${Math.floor(h)}h ${Math.floor((away % 3600) / 60)}m` : `${Math.max(1, Math.floor(away / 60))}m`;
    const rows = [['Away', dur]];
    if (got > 0) rows.push(['Night shift earned', `<b class="rec">+${fmt(got)} cr</b>`]);
    if (opts.research) rows.push(['Research', opts.research]);
    if (S.supply && S.supply.ready) rows.push(['Supply drop', 'waiting in camp']);
    const cachesN = Object.values(S.caches || {}).reduce((a, b) => a + (+b || 0), 0);
    if (cachesN > 0) rows.push(['Caches to open', cachesN]);
    if (Object.values(S.loot?.act || {}).some(t => t > 0)) rows.push(['Boosts', 'still ticking']);
    $('repTitle').textContent = 'WELCOME BACK';
    $('repBody').innerHTML = rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('') + (got > 0 || S.up.drone > 0 || S.up.turret > 0 ? '' : `<span class="hd">Buy a drone or turret and the camp earns while you're away.</span>`);
    $('bReport').textContent = got > 0 ? `Collect ${fmt(got)}` : 'Back to the dig'; $('bShare').style.display = 'none';
    G.wbPending = { got, away, daily: !!opts.daily };
    $('report').classList.add('on'); G.paused = true; try { document.exitPointerLock?.(); } catch (e) { /* ignore */ }
  };
  const markRun = () => { const st = S.stats; G.lastProgress = st.time; G.layerHist = []; G.sessionT = st.time; S.runStart = { time: st.time, blocks: st.blocks, earned: st.earned, events: st.events || 0, gremlins: st.gremlins || 0, shots: st.shots }; };
  G.onWardenKilled = (n, p) => {
    const firstKill = !S.wardensEver.includes(n);
    S.wardens++; G.journal('warden', n); G.passXp('warden');
    sfx.warden(); G.buzz([40, 30, 80]); G.shake(1.2); G.hitstop(0.15); G.fx.screenFlash = 0.5; G.slowmo(0.9); G.fovKick(9);
    if (!S.wardensEver.includes(n)) { S.wardensEver.push(n); S.shards += 1; G.ui.toast(`WARDEN ${n / 10} DESTROYED. First kill: +1 Core shard`); }
    else G.ui.toast('WARDEN DESTROYED');
    G.drops.spawn('relic', 1, 2, p);
    G.grantCache(firstKill || Math.random() < 0.2 ? 'core' : 'silver');
    G.loot.onWarden(n, p);
    for (let i = 0; i < G.m.wardenCaches; i++) G.grantCache(Math.random() < 0.3 ? 'core' : 'silver');
    // Warden Boon draft: pick one of three run-only boons
    const pick = rollBoons(S, 3 + G.m.boonChoices, G.m.boonLuck);
    if (pick.length) { S.boonPick = pick; S.boonRerolls = G.m.boonRerolls; S.boonFrom = `${CFG.wardenOf(n).name.toUpperCase()} DESTROYED`; }
  };
  // ---------------------------------------------------------------- Warden Boons
  G.pickBoon = i => {
    const id = S.boonPick && S.boonPick[i]; if (!id) return;
    S.boons[id] = (S.boons[id] || 0) + 1; S.boonPick = null;
    const b = boonById(id); G.ui.toast(`BOON: ${b.name} ${S.boons[id] > 1 ? 'x' + S.boons[id] : ''}`); sfx.levelup();
    G.refresh(); closeBoon(); G.save();
  };
  G.rerollBoon = () => {
    if (!S.boonPick) return;
    if (S.boonRerolls <= 0) { $('bBoonRe').textContent = 'No rerolls left'; return sfx.deny(); }
    S.boonRerolls--; S.boonPick = rollBoons(S, S.boonPick.length, G.m.boonLuck); sfx.ui(); renderBoon();
  };
  let boonOpen = false;
  function renderBoon() {
    $('boonCards').innerHTML = S.boonPick.map((id, i) => {
      const b = boonById(id), R = BOON_RARITY[b.rarity], have = S.boons[id] || 0;
      return `<button class="bcard" data-i="${i}" style="border-color:${R.color}"><span class="k">${i + 1}</span><span class="r" style="color:${R.color}">${R.label}</span><b>${b.name}</b><span class="d">${b.desc(have + 1)}</span><span class="small">${have ? `stack ${have} → ${have + 1} of ${b.max}` : b.max > 1 ? `stacks up to ${b.max}` : 'unique'}</span></button>`;
    }).join('');
    $('boonH').textContent = S.boonFrom ? S.boonFrom + ' · CHOOSE A BOON' : 'WARDEN BOON';
    $('bBoonRe').textContent = `Reroll${G.touch?'':' [X]'} (${S.boonRerolls} left)`; $('bBoonRe').disabled = S.boonRerolls <= 0;
  }
  function openBoon() {
    boonOpen = true; renderBoon(); $('boon').classList.add('on'); G.paused = true; I.fire = false; G.touchReset?.();
    try { document.exitPointerLock?.(); } catch (e) { /* ignore */ }
  }
  function closeBoon() { if (!boonOpen) return; boonOpen = false; $('boon').classList.remove('on'); G.paused = false; lock(); }
  G.boonOpen = () => boonOpen;
  $('boonCards').addEventListener('click', e => { const c = e.target.closest('.bcard'); if (c) G.pickBoon(+c.dataset.i); });
  $('bBoonRe').addEventListener('click', () => G.rerollBoon());
  // ---------------------------------------------------------------- Dig Pass
  G.passXp = (kind, mul = 1) => {
    rollPass(S); const P = S.pass;
    P.xp += PASS_GAIN[kind] * mul * (G.m.passMul || 1);
    // past tier 30 the pass keeps paying: a Silver Cache every 3 tiers' worth of XP
    if (P.tier >= PASS_TIERS) { while (P.xp >= PASS_XP * 3) { P.xp -= PASS_XP * 3; P.bonus = (P.bonus || 0) + 1; S.caches.silver++; if (!G.manual) { G.ui.toast(`DIG PASS BONUS ${P.bonus}: Silver Cache · press C`); sfx.levelup(); } } return; }
    while (P.xp >= PASS_XP && P.tier < PASS_TIERS) {
      P.xp -= PASS_XP; P.tier++;
      const r = passReward(P.tier);
      for (const t of ['iron', 'silver', 'core']) if (r[t]) S.caches[t] += r[t];
      if (r.shards) S.shards += r.shards;
      if (!G.manual) { G.ui.toast(`DIG PASS TIER ${P.tier}: ${r.text} · press C`); sfx.levelup(); }
    }
  };
  let passT = 0, passBlk = S.stats.blocks;
  // ---------------------------------------------------------------- Expeditions
  G.sendExpedition = (cid, eid) => {
    const e = expById(eid); if (!e || !S.comp.lv[cid] || S.comp.exp[cid]) return sfx.deny();
    S.comp.exp[cid] = { id: eid, end: Date.now() + e.mins * 60000 };
    const i = S.comp.active.indexOf(cid); if (i >= 0) S.comp.active.splice(i, 1);
    G.ui.toast(`${COMPANIONS[cid].name} left on a ${e.name} expedition (${e.mins >= 60 ? e.mins / 60 + ' h' : e.mins + ' min'})`); sfx.ui(); G.refresh(); G.save();
  };
  G.checkExpeditions = () => {
    const now = Date.now();
    for (const [cid, ex] of Object.entries(S.comp.exp)) {
      if (now < ex.end) continue;
      delete S.comp.exp[cid];
      const e = expById(ex.id), loot = expLoot(e, S.comp.lv[cid] || 0);
      for (const t in loot) S.caches[t] += loot[t];
      S.stats.expeditions = (S.stats.expeditions || 0) + 1;
      if (!S.comp.active.includes(cid) && S.comp.active.length < G.m.compSlots) S.comp.active.push(cid);
      G.ui.toast(`${COMPANIONS[cid].name.toUpperCase()} IS BACK: ${lootText(loot)} cache${Object.values(loot).reduce((a, b) => a + b, 0) > 1 ? 's' : ''} · press C`); sfx.levelup();
      G.refresh();
    }
  };
  // ---------------------------------------------------------------- Core Caches
  G.grantCache = tier => {
    S.caches[tier] = (S.caches[tier] || 0) + 1;
    if (G.started && !G.manual) { G.ui.toast(`+1 ${CACHE_TIERS[tier].name.toUpperCase()} · press C to open`); sfx.pick(); }
  };
  G.cacheReward = (rw, tier) => {
    if (rw.k === 'cr' || rw.k === 'jackpot') { S.credits += rw.v; S.stats.cacheCr = (S.stats.cacheCr || 0) + rw.v; }
    else if (rw.k === 'bar' || rw.k === 'lens' || rw.k === 'ingot') S.ware[rw.k] += rw.v;
    else if (rw.k === 'shards') S.shards += rw.v;
    else if (rw.k === 'xp') G.gainXp(rw.v * xpNeed(S.level) / G.m.xpMul);
    else if (rw.k === 'relic') G.findRelic(rw.v);
    else G.loot.cacheReward(rw);
  };
  const cacheIncome = () => Math.max(S.rate || 0, S.rateAll || 0);
  G.openCacheInstant = () => {   // bots: open without the reel animation
    const t = nextCache(S); if (!t) return null;
    S.caches[t]--; S.stats.caches = (S.stats.caches || 0) + 1;
    const out = [0, 1, 2].map(() => rollReward(t, S, cacheIncome()));
    for (const rw of out) G.cacheReward(rw, t);
    return out;
  };
  let cacheOpen = false, cacheSpin = null;
  const rwText = rw => rw.k === 'cr' ? `${fmt(rw.v)} cr` : rw.k === 'jackpot' ? `JACKPOT<br>${fmt(rw.v)} cr` : rw.k === 'relic' ? `${rw.v.toUpperCase()}<br>RELIC` : rw.text;
  function renderCacheIdle(fresh) {
    const t = nextCache(S), n = cacheCount(S);
    if (fresh) { $('cacheH').textContent = t ? CACHE_TIERS[t].name.toUpperCase() : 'NO CACHES LEFT'; $('cacheH').style.color = t ? CACHE_TIERS[t].color : ''; }
    $('cacheN').textContent = (t ? (fresh ? '' : 'Left: ') : 'All caches opened') + ['core', 'silver', 'iron'].filter(k => S.caches[k]).map(k => `${CACHE_TIERS[k].name} x${S.caches[k]}`).join(' · ');
    $('bCacheGo').textContent = t ? (G.touch ? 'Open' : 'Open [Space]') : 'Close'; $('bCacheGo').disabled = false;
    $('bCacheAll').style.display = n > 1 ? '' : 'none';
    if (fresh) for (let i = 0; i < 3; i++) { const r = $('reel' + i); r.className = 'reel'; r.innerHTML = `<b>?</b>`; }
  }
  function spinCache() {
    if (cacheSpin) return;
    const t = nextCache(S); if (!t) { closeCache(); return; }
    S.caches[t]--; S.stats.caches = (S.stats.caches || 0) + 1;
    const out = [0, 1, 2].map(() => rollReward(t, S, cacheIncome()));
    const icons = Object.keys(REWARD_ICON).map(k => ico(k, 48) || REWARD_ICON[k]), stopAt = [700, 1100, 1550], t0 = performance.now();
    G.cacheSpinning = true; $('bCacheGo').disabled = true; $('bCacheAll').style.display = 'none'; renderCacheIdle(); $('bCacheGo').disabled = true; $('bCacheAll').style.display = 'none'; $('cacheH').textContent = CACHE_TIERS[t].name.toUpperCase(); $('cacheH').style.color = CACHE_TIERS[t].color;
    const done = [false, false, false];
    cacheSpin = setInterval(() => {
      const el = performance.now() - t0;
      for (let i = 0; i < 3; i++) {
        if (done[i]) continue;
        const r = $('reel' + i);
        if (el >= stopAt[i]) {
          done[i] = true; const rw = out[i];
          r.className = 'reel stop ' + (rw.k === 'bar' ? 'bars' : rw.k); r.innerHTML = `<i>${ico(rw.k, 64) || REWARD_ICON[rw.k]}</i><span>${rwText(rw)}</span>`;
          if (rw.k === 'jackpot') { sfx.levelup(); G.buzz([30, 40, 60]); G.fx.screenFlash = 0.4; } else if (rw.k === 'relic' || rw.k === 'shards') { sfx.power(); G.buzz(25); } else { sfx.cash(); G.buzz(8); }
        } else { r.innerHTML = `<i>${icons[Math.floor(el / 60 + i * 3) % icons.length]}</i>`; if (Math.floor(el / 60) !== Math.floor((el - 45) / 60)) sfx.ui(); }
      }
      if (done.every(Boolean)) {
        clearInterval(cacheSpin); cacheSpin = null; G.cacheSpinning = false;
        for (const rw of out) G.cacheReward(rw, t);
        G.save(); setTimeout(() => { if (cacheOpen) renderCacheIdle(); }, 450);
      }
    }, 45);
  }
  function openAllCaches() {
    if (cacheSpin) return;
    const sum = {}; let relics = 0, n = 0;
    while (nextCache(S)) { const t = nextCache(S); for (const rw of G.openCacheInstant()) { if (rw.k === 'relic') relics++; else { const k = rw.k === 'jackpot' ? 'cr' : rw.k; sum[k] = (sum[k] || 0) + rw.v; } } n++; }
    const parts = Object.entries(sum).map(([k, v]) => k === 'xp' ? `${v.toFixed(1)} levels of XP` : k === 'cr' ? `${fmt(v)} cr` : k === 'item' || k === 'boost' || k === 'find' ? `${v} ${k === 'item' ? 'gear' : k}${v > 1 ? 's' : ''}` : `${fmt(v)} ${k === 'bar' ? 'bars' : k === 'lens' ? 'lenses' : k === 'ingot' ? 'ingots' : 'shards'}`);
    if (relics) parts.push(`${relics} relic${relics > 1 ? 's' : ''}`);
    G.ui.toast(`OPENED ${n} CACHES: ${parts.join(', ')}`); sfx.levelup(); G.save(); closeCache();
  }
  function openCache() {
    if (!cacheCount(S) || cacheOpen || boonOpen || !G.started || G.paused || G.shopOpen) return;
    cacheOpen = true; renderCacheIdle(true); $('cache').classList.add('on'); G.paused = true; I.fire = false; G.touchReset?.();
    try { document.exitPointerLock?.(); } catch (e) { /* ignore */ }
  }
  function closeCache() { if (!cacheOpen || cacheSpin) return; cacheOpen = false; $('cache').classList.remove('on'); G.paused = false; lock(); }
  // Works cache cracker: open everything in one go while no menu is up
  G.autoCrack = () => { if (!cacheCount(S) || cacheOpen || cacheSpin || boonOpen || G.shopOpen || G.paused || !G.started && !G.manual) return; openAllCaches(); };
  // Works lab scheduler: the cheapest open project, if affordable
  G.startResearch = () => {
    const av = RESEARCH.filter(r => researchAvailable(S, r)).sort((a, b) => a.cost[0] - b.cost[0]);
    const r = av[0]; if (!r || !isUnlocked(S, 'lab') || !G.ui.canPay4(r.cost)) return false;
    G.ui.pay4(r.cost); S.research.cur = r.id; S.research.prog = 0; G.ui.toast(`Lab scheduler started: ${r.name}`); return true;
  };
  G.EXPEDITIONS = EXPEDITIONS;
  G.cacheOpen = () => cacheOpen; G.openCache = openCache; G.openAllCaches = openAllCaches;
  $('bCacheGo').addEventListener('click', () => nextCache(S) ? spinCache() : closeCache());
  $('bCacheAll').addEventListener('click', openAllCaches);
  $('bCacheX').addEventListener('click', closeCache);
  $('cacheT').addEventListener('click', openCache);
  G.onAffixBroken = L => {
    S.stats.elites = (S.stats.elites || 0) + 1; G.contractEvent('elite', 1); G.passXp('elite');
    const ax = L.ax, p = new THREE.Vector3(0, 3, L.z + 0.6);
    if (ax.bounty) { const c = Math.max(50, Math.floor(Math.max(S.rate || 0, S.rateAll || 0) * ax.bounty)); S.credits += c; S.stats.earned += c; G.ui.toast(`BOUNTY PAID: +${fmt(c)} credits`); sfx.cash(); }
    if (ax.relicRoll && Math.random() < ax.relicRoll) G.drops.spawn('relic', 1, 1, p);
    G.fx.sparks(p, ax.color, 30, 8);
    G.grantCache(Math.random() < 0.15 ? 'silver' : 'iron');
    G.loot.onElite(L, p);
  };
  G.onUpgrade = () => G.refresh();

  // ---------------------------------------------------------------- runs & prestige
  function resetWorld() {
    for (const b of G.balls.pool) if (b.alive) G.balls.kill(b);
    for (const d of G.drops.list.slice()) G.drops.remove(d);
    G.layers.reset(); G.auto.reset(); G.comps.reset(); G.events.reset(); G.loot.clearWorld();
    G.m = computeMods(S);
    G.layers.ensure(); G.auto.sync(); G.comps.sync();
    G.player.pos.set(0, 0, 9); G.player.yaw = 0; G.player.pitch = 0;
    G.frontCart.position.z = layerZ(S.layer) + 7.5;
    G.power = { multi: 0, over: 0, vacuum: 0, rapid: 0, laser: 0, gold: 0 }; G.comboN = 0;
  }
  G.depthReset = (trial) => {
    const gain = G.shardGain(); if (gain <= 0 && !trial) return sfx.deny();
    if (G.resetting) return; G.resetting = true;
    G.cinematic(1, () => { G.resetting = false; doDepthReset(trial, gain); }, { gain });
  };
  function doDepthReset(trial, gain) {
    const report = G.runReport(`DEPTH RESET #${S.resets + 1}`, [['Core shards gained', '+' + fmt(gain)], ...(pressureBonus(S.pressure) ? [['Pressure bonus', `+${Math.round(pressureBonus(S.pressure) * 100)}%`]] : []), ...legacyRow(1, gain)], 'Spend shards in Workshop > Deep Core. Research, companions, relics and the Works stayed.');
    S.stats.shardsEarned = (S.stats.shardsEarned || 0) + gain; if (gain > 0) S.stats.lastShardGain = gain;
    const marks = G.payMarks(1, gain);
    const keep = {
      shards: S.shards + gain, resets: S.resets + (gain > 0 ? 1 : 0), perks: S.perks, relics: S.relics, fusionsSeen: S.fusionsSeen, deepest: S.deepest,
      wardensEver: S.wardensEver, stats: S.stats, muted: S.muted, musicOff: S.musicOff, settings: S.settings, trail: S.trail, trailsSeen: S.trailsSeen, caches: S.caches, pass: S.pass, presets: S.presets, tutorial: Math.max(5, S.tutorial), market: S.market, contractSeed: S.contractSeed,
      research: S.research, comp: S.comp, chips: S.chips, chipOff: S.chipOff, supply: S.supply, unl: S.unl, unlNew: S.unlNew, relicN: S.relicN, ach: S.ach, foreman: S.foreman, quest: S.quest, asc: S.asc, records: S.records, daily: S.daily, trialsDone: S.trialsDone, journal: S.journal, pressureNext: S.pressureNext, loot: S.loot, flags: S.flags, keepReserve: S.keepReserve, breach: S.breach, legacy: S.legacy, auto: S.auto, forge: S.forge, works: S.works,
    };
    const pr = pressureBonus(S.pressure); if (gain > 0 && pr > (S.stats.maxPressure || 0)) S.stats.maxPressure = pr;
    const mem = S.perks.memory, oldMods = S.mods, oldRecipe = S.recipe, oldC = S.slotC, oldUp = S.up, keepAuto = G.m.keepAuto, startAdd = G.m.startAdd;
    Object.assign(S, freshState(), keep);
    if (mem > 0) for (const id in MODS) if (oldMods[id] > 0) S.mods[id] = mem >= 4 ? oldMods[id] : Math.max(1, Math.min(oldMods[id], mem));
    if (mem >= 2) S.slotC = oldC;
    S.recipe = oldRecipe.map((id, i) => id && S.mods[id] > 0 && (i < 2 || S.slotC) ? id : null);
    S.credits = seedMoney(S.perks.seed);
    S.pressure = S.resets >= PRESSURE_UNLOCK && !trial ? { ...S.pressureNext } : {};
    S.layer = S.maxLayer = S.startLayer = 1 + 3 * S.perks.express + startAdd;
    S.up.drone = S.perks.crew;
    if (trial) S.trial = { id: trial, start: S.stats.time, goal: S.startLayer - 1 + trialById(trial).goal };
    if (keepAuto >= 1) S.up.drone = Math.max(S.up.drone, oldUp.drone);
    if (keepAuto >= 2) for (const k of ['turret', 'trate', 'tdmg', 'tspeed', 'tburst']) S.up[k] = oldUp[k];
    if (keepAuto >= 3) for (const u of UPGRADES) if (u.cat === 'Automation') S.up[u.id] = oldUp[u.id];
    ensureContracts(S);
    closeShop(true); resetWorld(); fade(() => {});
    if (trial) G.ui.toast(`TRIAL: ${trialById(trial).name}. ${trialById(trial).rule}. Reach layer ${S.trial.goal}`);
    G.m = computeMods(S); G.headStart(); G.m = computeMods(S);
    G.ui.toast(`DEPTH RESET #${S.resets}: +${fmt(gain)} Core shards${marks ? ` · +${fmt(marks)} Legacy` : ''}`); sfx.collapse();
    markRun(); G.showReport(report);
    G.save();
  }
  // shards only pay for progress past the layer this run started at (Express shaft can't farm them)
  G.shardGain = () => Math.max(0, Math.floor((shardsFor(S.maxLayer, S.wardens) - shardsFor(S.startLayer || 1, 0)) * G.m.shardMul + (S.riftShards || 0)));
  G.essenceGain = () => essenceFor(S, G.m.essMul);
  G.emberGain = () => embersFor(S, G.m.emberMul);
  // Legacy Marks: every prestige of every tier pays some, and they are never reset
  G.payMarks = (tier, gain) => { const n = marksFor(tier, gain); if (n > 0) { S.legacy.marks += n; S.legacy.total += n; } return n; };
  // every run starts with a few Workshop levels from Old Hands (Legacy)
  G.headStart = () => { const h = G.m.headUps || 0; if (h) for (const k of ['dmg', 'rate', 'balls']) S.up[k] = Math.max(S.up[k] || 0, h); };
  // the prestige cinematic swaps the world at its peak (instant for bots)
  G.cinematic = (tier, fn, o) => { if (G.manual || G.noRender || !G.fx.prestige) return fn(); let ran = false; const once = () => { if (!ran) { ran = true; fn(); } }; try { G.fx.prestige(tier, once, o); } catch (e) { console.error(e); once(); } };
  G.ascend = () => {
    const gain = G.essenceGain(); if (gain <= 0) return sfx.deny();
    if (G.resetting) return; G.resetting = true;
    G.cinematic(2, () => { G.resetting = false; doAscend(gain); }, { gain });
  };
  function doAscend(gain) {
    S.stats.essenceEarned = (S.stats.essenceEarned || 0) + gain;
    const marks = G.payMarks(2, gain);
    const report = G.runReport(`ASCENSION #${S.asc.n + 1}`, [['Void Essence gained', '+' + fmt(gain)], ...legacyRow(2, gain)], 'Spend Void Essence in Workshop > Ascension (the Reforge chart). Shards and perks were wiped; research, companions and the Works stayed.');
    const asc = { n: S.asc.n + 1, essence: S.asc.essence + gain, up: S.asc.up, shardsAt: S.stats.shardsEarned || 0, resetsAt: S.resets };
    const keep = {
      asc, relics: S.relics, relicN: S.relicN, fusionsSeen: S.fusionsSeen, deepest: S.deepest, stats: S.stats, muted: S.muted, musicOff: S.musicOff, settings: S.settings, trail: S.trail, trailsSeen: S.trailsSeen, caches: S.caches, pass: S.pass, presets: S.presets,
      tutorial: Math.max(5, S.tutorial), market: S.market, contractSeed: S.contractSeed, research: S.research, comp: S.comp, chips: S.chips, chipOff: S.chipOff, supply: S.supply, unl: S.unl, unlNew: S.unlNew,
      ach: S.ach, foreman: S.foreman, quest: S.quest, resets: S.resets, records: S.records, daily: S.daily, trialsDone: S.trialsDone, journal: S.journal, wardensEver: S.wardensEver, pressureNext: S.pressureNext, loot: S.loot, flags: S.flags, keepReserve: S.keepReserve, breach: S.breach, legacy: S.legacy, auto: S.auto, forge: S.forge, works: S.works,
    };
    Object.assign(S, freshState(), keep);
    G.m = computeMods(S);
    S.layer = S.maxLayer = S.startLayer = 1 + G.m.startAdd;
    ensureContracts(S);
    closeShop(true); resetWorld(); fade(() => {});
    markRun(); G.showReport(report);
    G.journal('ascend', 1);
    G.headStart(); G.m = computeMods(S);
    G.ui.toast(`ASCENSION ${S.asc.n}: +${fmt(gain)} Void Essence${marks ? ` · +${fmt(marks)} Legacy` : ''}. The Bore is reforged`); sfx.warden(); G.fx.screenFlash = 0.8; G.shake(1);
    G.save();
  }
  // ---------------------------------------------------------------- tier 3: Core Breach
  // Breach the core: wipes Void Essence and the Reforge chart (Rekindle keeps part) for Embers.
  G.breach = () => {
    const gain = G.emberGain(); if (gain <= 0) return sfx.deny();
    if (G.resetting) return; G.resetting = true;
    G.cinematic(3, () => { G.resetting = false; doBreach(gain); }, { gain });
  };
  function doBreach(gain) {
    const report = G.runReport(`CORE BREACH #${S.breach.n + 1}`, [['Embers gained', '+' + fmt(gain)], ...legacyRow(3, gain)], 'Spend Embers in Workshop > Core Breach (the Ember Forge). Part of the Reforge chart, the Works beds and Logistics stayed.');
    S.stats.embersEarned = (S.stats.embersEarned || 0) + gain;
    const marks = G.payMarks(3, gain);
    const rk = (G.m.rekindle || 0) + 1, ascUp = {};   // a Breach always keeps a quarter of the chart; Rekindle keeps more
    if (rk) for (const id in S.asc.up) { const u = ASC_UPS.find(x => x.id === id); const l = Math.min(u ? u.max : Infinity, Math.floor(S.asc.up[id] * Math.min(1, 0.25 * rk))); if (l > 0) ascUp[id] = l; }
    const breach = { ...S.breach, n: S.breach.n + 1, embers: S.breach.embers + gain, essAt: S.stats.essenceEarned || 0, ascAt: S.asc.n };
    const asc = { n: S.asc.n, essence: 0, up: ascUp, shardsAt: S.stats.shardsEarned || 0, resetsAt: S.resets };
    const keep = {
      asc, breach, legacy: S.legacy, auto: S.auto, forge: S.forge, works: { ...S.works, up: WK.breachKeep(S.works.up) },   // a Breach melts the Works machines; beds, Logistics, stores and seeds stay
      relics: S.relics, relicN: S.relicN, fusionsSeen: S.fusionsSeen, deepest: S.deepest, stats: S.stats, muted: S.muted, musicOff: S.musicOff, settings: S.settings, trail: S.trail, trailsSeen: S.trailsSeen, caches: S.caches, pass: S.pass, presets: S.presets,
      tutorial: Math.max(5, S.tutorial), market: S.market, contractSeed: S.contractSeed, research: S.research, comp: S.comp, chips: S.chips, chipOff: S.chipOff, supply: S.supply, unl: S.unl, unlNew: S.unlNew,
      ach: S.ach, foreman: S.foreman, quest: S.quest, resets: S.resets, records: S.records, daily: S.daily, trialsDone: S.trialsDone, journal: S.journal, wardensEver: S.wardensEver, pressureNext: S.pressureNext, loot: S.loot, flags: S.flags, keepReserve: S.keepReserve,
    };
    Object.assign(S, freshState(), keep);
    G.m = computeMods(S);
    S.layer = S.maxLayer = S.startLayer = 1 + G.m.startAdd;
    G.headStart(); G.m = computeMods(S);
    ensureContracts(S);
    closeShop(true); resetWorld(); fade(() => {});
    markRun(); G.showReport(report);
    G.ui.toast(`CORE BREACH ${S.breach.n}: +${fmt(gain)} Embers${marks ? ` · +${marks} Legacy` : ''}. The core is open`); sfx.warden(); G.fx.screenFlash = 0.9; G.shake(1.2);
    G.save();
  }
  // Auto-prestige (Echo Protocol, Eternal Return): fire once the target is met and the run has stalled a minute
  G.autoPrestige = () => {
    if (G.resetting || S.trial || G.menuOpen || S.boonPick) return;
    if (!G.stalled(60)) return;
    if (G.m.autoAsc && S.auto.asc && G.emberGain() <= 0 && G.essenceGain() >= Math.max(1, S.auto.ascAt)) { G.ui.toast('ETERNAL RETURN: auto-ascending'); G.ascend(); return; }
    // never auto-reset away a run that is ready (or one Depth Reset short) to climb a higher tier
    if (G.essenceGain() > 0 || G.emberGain() > 0) return;
    if (G.m.autoReset && S.auto.reset && G.shardGain() >= Math.max(1, S.auto.resetAt)) { G.ui.toast('ECHO PROTOCOL: auto Depth Reset'); G.depthReset(); }
  };
  // Shard Forge (Reforge chart): presses Core shards while you play and while you are away
  G.forgeTick = sec => {
    if (!G.m.shardForge) return 0;
    S.forge = (S.forge || 0) + sec * G.m.shardForge * Math.max(1, 0.02 * (S.stats.lastShardGain || 0)) / 600;   // keeps pace with your reset size
    const n = Math.floor(S.forge); if (n > 0) { S.forge -= n; S.shards += n; S.stats.shardsForged = (S.stats.shardsForged || 0) + n; }
    return n;
  };

  function newGame() {
    wipeSave();
    const prefs = { settings: S.settings, muted: S.muted, musicOff: S.musicOff };   // preferences survive a new game
    Object.assign(S, freshState(), prefs);
    ensureContracts(S); resetWorld(); G.save();
  }

  // ---------------------------------------------------------------- stations
  const front = new THREE.Vector3();
  const stations = [
    { pos: G.world.stations.workshop, label: () => 'Workshop: upgrades, Ball Lab', use: () => openShop('workshop') },
    { pos: G.world.stations.refinery, r: 3.4, label: () => S.carryN > 0 ? `Unload ${S.carryN} items into the refinery` : 'Refinery (your sack is empty)', use: unload },
    { pos: G.world.stations.exchange, label: () => 'Exchange: market and contracts', use: () => openShop('exchange') },
    { pos: G.world.stations.campCart, label: () => S.carryN >= G.m.carry ? 'Sack full: unload at the REFINERY first' : `Ride the cart to the front (layer ${S.layer})`, use: () => {
      // a full sack can't take any more loot: the first press on the cart says so (a double tap on arrival won't bounce you back)
      if (S.carryN >= G.m.carry && !G.manual && !G.noRender && performance.now() - (G.cartWarn || 0) > 3000) { G.cartWarn = performance.now(); G.ui.toast('Your sack is full: unload it at the REFINERY first (use the cart again to ride anyway)'); sfx.deny(); return; }
      ride(true);
    } },
    { pos: front, label: () => `Ride the cart back to camp${S.carryN ? ` (${S.carryN} items)` : ''}`, use: () => ride(false) },
    { pos: G.world.stations.lab, locked: () => !isUnlocked(S, 'lab'), lockText: 'Research Lab: opens after the next Foreman orders (or layer 5)', label: () => S.research.cur ? `Research Lab: ${RESEARCH.find(r => r.id === S.research.cur).name} ${Math.floor(100 * S.research.prog / RESEARCH.find(r => r.id === S.research.cur).time)}%` : 'Research Lab: tech tree and companions', use: () => openShop('lab') },
  ];
  // the Works stations (works-view.js builds them)
  const wlock = () => !isUnlocked(S, 'Works');
  if (G.world.stations.garden) stations.push({ pos: G.world.stations.garden, r: 3.6, locked: wlock, lockText: 'Grotto Garden: opens with your first seed or rare find (or layer 6)', label: () => { const r = G.works.readyCount(), e = G.works.emptyCount(); return `Grotto Garden${r ? `: ${r} ripe` : e ? `: ${e} empty bed${e > 1 ? 's' : ''}` : ''}`; }, use: () => openShop('workshop', 'Works', 'Garden') });
  if (G.world.stations.fabricator) stations.push({ pos: G.world.stations.fabricator, r: 3.0, locked: wlock, lockText: 'Fabricator: opens with your first seed or rare find (or layer 6)', label: () => `Fabricator${S.works.fab.lines.length ? ': working' : ''}`, use: () => openShop('workshop', 'Works', 'Fabricator') });
  // stations that are still locked say so instead of opening
  for (const st of stations) if (st.locked) { const l = st.label, u = st.use; st.label = () => st.locked() ? st.lockText : l(); st.use = () => { if (st.locked()) { G.ui.toast(st.lockText); sfx.deny(); return; } u(); }; }
  const chuteSt = { pos: new THREE.Vector3(), label: () => S.carryN ? `Ore chute: send ${S.carryN} items to the refinery` : 'Ore chute (sack empty)', use: () => unload('chute') };
  G.supply = new Supply(G);
  G.stations = () => { front.copy(G.frontCart.position); const sp = G.supply.stations(); if (G.m.chute) { chuteSt.pos.set(-2.4, 0, front.z); return [...stations, chuteSt, ...sp]; } return sp.length ? [...stations, ...sp] : stations; };
  function unload(how) {
    if (!G.manual) G.ui.toastDrop(/SACK FULL/);
    if (S.carryN <= 0) return sfx.deny();
    if (how === 'chute') G.fx.sparks(G.player.chest(), 0xffb347, 10, 4);
    S.queue.ore += S.carry.ore; S.queue.crystal += S.carry.crystal; S.queue.gold += S.carry.gold; S.ware.scrap += S.carry.scrap;
    if (how || G.noRender) G.ui.toast(how === 'auto' ? `Pneumatic line: ${S.carryN} items sent to the refinery` : how === 'chute' ? `Chute: ${S.carryN} items sent to the refinery` : `Unloaded ${S.carryN} items`);
    G.juice.unload(how, { ...S.carryC }, S.carryN);   // items stream into the hopper, the furnace flares (cosmetic)
    S.carry = { scrap: 0, ore: 0, crystal: 0, gold: 0 }; S.carryC = { scrap: 0, ore: 0, crystal: 0, gold: 0 }; S.carryN = 0; S.stats.unloads++;
    if (S.tutorial === 2) S.tutorial = 3;
    if (G.noRender) sfx.cash(); G.save();
  }
  function fade(mid) {
    const f = $('fade'); f.style.opacity = '1';
    setTimeout(() => { mid(); setTimeout(() => { f.style.opacity = '0'; }, 120); }, 360);
  }
  function ride(toFront) {
    if (G.juice.riding) return;   // already rolling
    sfx.cart(); G.juice.depart(toFront);
    fade(() => {
      if (toFront) { G.player.pos.set(1.6, 0, G.frontCart.position.z - 1.4); G.player.yaw = 0; }
      else { G.player.pos.set(1.8, 0, 4.6); const r = G.world.stations.refinery; G.player.yaw = S.carryN > 0 && r ? Math.atan2(-(r.x - 1.8), -(r.z - 4.6)) : Math.PI; }   // face the refinery when the sack has loot
      G.player.pitch = 0;
      G.juice.arrive(toFront);   // roll in on the cart: sway, rail clacks, brake, hop out
    });
  }
  function openShop(mode, tab, sub) {
    G.shopOpen = true; G.input.fire = false;
    if (tab) { G.ui.tab = tab; if (sub) G.ui.worksSub = sub; }
    // show the panel first: a hidden panel ignores scrollTop, so a reopen kept the last tab's scroll
    $('shop').classList.add('on'); G.ui.open(mode); $('shopBody').scrollTop = 0;
    try { document.exitPointerLock?.(); } catch (e) { /* ignore */ }
    sfx.ui();
  }
  function closeShop(silent) {
    if (!G.shopOpen) return;
    G.shopOpen = false; $('shop').classList.remove('on'); G.ui.confirmReset = G.ui.confirmAsc = G.ui.confirm3 = false;
    if (!silent) sfx.ui();
    lock(); G.save();
  }
  $('bClose').addEventListener('click', () => closeShop());

  // ---------------------------------------------------------------- input
  const canvas = renderer.domElement, I = G.input;
  function lock() {
    if (G.dragLook || G.padActing) return;   // a gamepad press is not a user gesture: requesting lock would fail
    try {
      const r = canvas.requestPointerLock?.();
      if (r && r.catch) r.catch(() => { G.dragLook = true; });
    } catch (e) { G.dragLook = true; }
  }
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && G.started && !G.shopOpen && !G.dragLook && !$('report').classList.contains('on') && !boonOpen && !cacheOpen) pause(true);
  });
  document.addEventListener('pointerlockerror', () => { G.dragLook = true; });
  function pause(on) {
    G.paused = on; $('pause').classList.toggle('on', on); I.fire = false;
    if (on) G.save();
  }
  // ---------------------------------------------------------------- settings
  const SET = [
    ['sens', 'Look sensitivity', 0.2, 3, 0.05, v => v.toFixed(2) + 'x', 2], ['fov', 'Field of view', 55, 100, 1, v => v + '°'],
    ['vol', 'Sound volume', 0, 1.5, 0.05, v => Math.round(v * 100) + '%'], ['mus', 'Music volume', 0, 1.5, 0.05, v => Math.round(v * 100) + '%'],
    ['res', 'Render lines (PS1 = 240)', 180, 480, 60, v => v + 'p'], ['shake', 'Screen shake', 0, 1.5, 0.05, v => Math.round(v * 100) + '%'],
    ['fps', 'Frame rate cap (30 saves battery)', 30, 60, 30, v => v + ' fps'],
    // touch-only rows (flag 1: hidden on desktop, listed first on touch): their own look speed, the gyro and the button layout; flag 2: mouse/pad only
    ['tsens', 'Touch: look sensitivity', 0.3, 3, 0.05, v => v.toFixed(2) + 'x', 1], ['gyroSens', 'Touch: gyro sensitivity', 0.3, 3, 0.05, v => v.toFixed(2) + 'x', 1],
    ['tbSize', 'Touch: button size', 0.85, 1.15, 0.15, v => (v < 0.9 ? 'S' : v > 1.1 ? 'L' : 'M'), 1],
  ];
  const CHK = [['invY', 'Invert look Y'], ['autofire', 'Touch: auto-fire at blocks', 1], ['assist', 'Touch: aim assist (slows on loot, Wardens)', 1], ['gyro', 'Touch: gyro aiming (tilt the phone)', 1], ['lefty', 'Touch: swap sides (left-handed)', 1], ['haptics', 'Touch: vibration', 1]];
  G.applySettings = () => {
    const c = S.settings; camera.fov = c.fov; pipeline.lh = c.res; resize(); setVolume(c.vol, c.mus); G.touchLayout?.();
  };
  $('settings').innerHTML = SET.map(([k, label, lo, hi, st, , tc]) => `<label${tc ? ` class="${tc > 1 ? 'kb' : 'tc'}"` : ''}><span>${label}</span><input type="range" data-set="${k}" min="${lo}" max="${hi}" step="${st}"><em id="set_${k}"></em></label>`).join('')
    + CHK.map(([k, l, tc]) => `<label${tc ? ' class="tc"' : ''}><span>${l}</span><input type="checkbox" data-set="${k}"><em></em></label>`).join('');
  const syncSettings = () => {
    for (const [k, , , , , f] of SET) { $('settings').querySelector(`[data-set="${k}"]`).value = S.settings[k]; $('set_' + k).textContent = f(S.settings[k]); }
    for (const [k] of CHK) $('settings').querySelector(`[data-set="${k}"]`).checked = !!S.settings[k];
  };
  $('settings').addEventListener('input', e => {
    const k = e.target.dataset.set; if (!k) return;
    S.settings[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; syncSettings(); G.applySettings();
    if (k === 'gyro' && S.settings.gyro) G.gyroAsk?.();   // iOS asks for motion access, and only from inside a tap
  });
  syncSettings(); G.applySettings();
  $('bExport').addEventListener('click', () => {
    G.save(); const code = exportSave(S); const ta = $('saveCode'); ta.style.display = ''; ta.value = code; ta.dataset.mine = '1'; ta.select();
    (navigator.clipboard?.writeText(code) || Promise.reject()).then(() => { $('bExport').textContent = 'Copied!'; }, () => { $('bExport').textContent = 'Select and copy the code below'; });
  });
  $('bImport').addEventListener('click', () => {
    const ta = $('saveCode');
    if (ta.style.display === 'none' || !ta.value.startsWith('BORE1:') || ta.dataset.mine) { ta.dataset.mine = ''; ta.style.display = ''; ta.value = ''; ta.focus(); $('bImport').textContent = 'Load save code'; return; }
    if (!confirm('Replace your current dig with this save?')) return;
    G.loadingSave = true;
    if (importSave(ta.value)) location.reload(); else { G.loadingSave = false; $('bImport').textContent = 'That code is not valid'; }
  });
  $('saveCode').addEventListener('input', e => { e.target.dataset.mine = ''; });
  $('bResume').addEventListener('click', () => { pause(false); lock(); initAudio(); music.start(); });
  canvas.addEventListener('click', () => { if (G.started && !G.menuOpen && !document.pointerLockElement) lock(); });
  addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas || (G.dragLook && e.buttons)) { I.dx += e.movementX; I.dy += e.movementY; }
  });
  canvas.addEventListener('mousedown', e => { if (e.button === 0 && !G.menuOpen) I.fire = true; if (e.button === 2 && !G.menuOpen) I.alt = true; });
  addEventListener('mouseup', e => { if (e.button === 0) I.fire = false; if (e.button === 2) I.alt = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', () => { I.fire = false; I.alt = false; for (const k in I.k) I.k[k] = false; });
  addEventListener('keydown', e => {
    if (e.code === 'Tab') { e.preventDefault(); if (!G.started || G.paused) return; if (G.shopOpen) closeShop(); else openShop('workshop'); return; }
    if (e.code === 'KeyE' && G.shopOpen && G.ui.mode !== 'workshop') { closeShop(); return; }
    if (e.code === 'Escape' && G.shopOpen) { closeShop(); return; }
    if (cacheOpen) { if (e.code === 'Space' || e.code === 'KeyC' || e.code === 'KeyE' || e.code === 'Enter') { e.preventDefault(); nextCache(S) ? spinCache() : closeCache(); } else if (e.code === 'Escape') closeCache(); else if (e.code === 'KeyA') openAllCaches(); return; }
    if (boonOpen) { const d = /^Digit([1-9])$/.exec(e.code); if (d) G.pickBoon(+d[1] - 1); else if (e.code === 'KeyX') G.rerollBoon(); return; }
    if (G.menuOpen) return;
    I.k[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'KeyE' && G.player.target) G.player.target.use();
    if (e.code === 'KeyN') { S.musicOff = !S.musicOff; music.setOn(!S.musicOff); G.ui.toast(S.musicOff ? 'Music off' : 'Music on'); }
    if (e.code === 'KeyM') { S.muted = !S.muted; setMuted(S.muted); G.ui.toast(S.muted ? 'Sound off' : 'Sound on'); }
    if (e.code === 'KeyQ') cycleSlotB();
    if (e.code === 'KeyC') openCache();
    if (e.code === 'KeyF') G.player.barrage();
    if (e.code === 'KeyR') G.player.shockwave();
    if (e.code === 'KeyT') { G.ui.tab = 'Talents'; openShop('workshop'); }
    if (e.code === 'KeyP' && G.dragLook) pause(true);
  });
  addEventListener('keyup', e => { I.k[e.code] = false; });
  // ---------------------------------------------------------------- gamepad
  // Left stick move, right stick look, RT fire, A jump, X use, Y workshop, LB Barrage, RB Shockwave,
  // L3 sprint, D-pad swaps slot B, B closes menus, Start pauses. In a boon draft: X/A/B pick, Y rerolls.
  const padPrev = [];
  function pollPad(dt) { G.padActing = true; try { pollPad2(dt); } finally { G.padActing = false; } }
  function pollPad2(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null; for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { if (I.padFire) { I.fire = false; I.padFire = false; } if (!G.touch) I.ax = I.az = 0; return; }
    const dz = v => Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82;
    const btn = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
    const down = i => btn(i) && !padPrev[i];
    const play = G.started && !G.menuOpen;
    I.ax = play ? dz(gp.axes[0] || 0) : 0; I.az = play ? dz(gp.axes[1] || 0) : 0;
    if (play) { const rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0); I.dx += Math.sign(rx) * rx * rx * 1300 * dt; I.dy += Math.sign(ry) * ry * ry * 1000 * dt; }
    const lt = btn(6); if (lt !== !!padPrev[6]) I.alt = lt && play;
    const rt = btn(7);
    if (rt && play) { I.fire = true; I.padFire = true; } else if (I.padFire) { I.fire = false; I.padFire = false; }
    if (btn(0) !== !!padPrev[0]) I.k.Space = btn(0) && play;   // only touch keys the pad changed
    if (btn(10) !== !!padPrev[10]) I.k.ShiftLeft = btn(10) && play;
    if (cacheOpen) { if (down(0) || down(2)) (nextCache(S) ? spinCache() : closeCache()); else if (down(1)) closeCache(); else if (down(3)) openAllCaches(); }
    else if (boonOpen) { if (down(2)) G.pickBoon(0); else if (down(0)) G.pickBoon(1); else if (down(1)) G.pickBoon(2); else if (down(3)) G.rerollBoon(); }
    else if ($('report').classList.contains('on')) { if (down(0) || down(1)) $('bReport').click(); }
    else if (!G.started) { if (down(0) || down(9)) $('bPlay').click(); }
    else if (G.paused) { if (down(9) || down(0) || down(1)) { pause(false); initAudio(); music.start(); } }
    else if (G.shopOpen) { if (down(1) || down(3)) closeShop(); }
    else {
      if (down(2) && G.player.target) G.player.target.use();
      if (down(3)) openShop('workshop');
      if (down(4)) G.player.barrage();
      if (down(5)) G.player.shockwave();
      if (down(14) || down(15)) cycleSlotB();
      if (down(9)) pause(true);
      if (down(8)) openCache();
    }
    for (let i = 0; i < gp.buttons.length; i++) padPrev[i] = btn(i);
  }
  addEventListener('gamepadconnected', () => G.ui.toast('Controller connected: RT fire, X use, Y workshop, LB/RB abilities'));
  function cycleSlotB() {
    const opts = [null, ...Object.keys(MODS).filter(id => S.mods[id] > 0 && id !== S.recipe[0] && id !== S.recipe[2])];
    const i = opts.indexOf(S.recipe[1]);
    S.recipe[1] = opts[(i + 1) % opts.length];
    sfx.ui(); G.ui.toast(`Slot B: ${S.recipe[1] ? MODS[S.recipe[1]].name : 'empty'}`);
  }

  // ---------------------------------------------------------------- start screen & offline earnings
  try { const lc = logoCanvas(), h1 = document.querySelector('#start h1'); if (lc && h1) { h1.innerHTML = `<img class="logo" src="${lc.toDataURL()}" alt="THE BORE" width="${lc.width * 3}" height="${lc.height * 3}">`; } } catch (e) { /* keep the text title */ }
  if (S.stats.shots > 0) {
    $('bPlay').textContent = 'Continue digging'; $('bNew').style.display = '';
    const p = document.createElement('p'); p.className = 'sub';
    p.textContent = `Your dig: layer ${S.layer} (deepest ${S.deepest}) · ${S.resets} Depth Reset${S.resets === 1 ? '' : 's'}${S.asc.n ? ` · Ascension ${S.asc.n}` : ''} · ${S.relics} relic${S.relics === 1 ? '' : 's'} · order ${S.quest.i + 1}`;
    $('bPlay').parentElement.before(p);
  }
  const attractYaw = G.player.yaw;
  if (!fromHot && S.savedAt > 0 && S.rate > 0 && (S.up.drone > 0 || S.up.turret > 0 || S.up.autosell > 0)) {
    const away = (Date.now() - S.savedAt) / 1000;
    const cap = (2 + 2 * S.perks.offline + G.m.offlineCapAdd) * 3600, frac = (0.1 + 0.08 * S.perks.offline) * G.m.offlineMul;
    const got = Math.floor(S.rate * Math.min(away, cap) * frac);
    if (away > 60 && got > 0) {
      G.bootAway = { away, got };   // shown as the welcome-back card once you start
      const p = document.createElement('p'); p.className = 'sub'; p.style.color = 'var(--acc)';
      p.textContent = `While you were away the night shift earned ${fmt(got)} credits.`;
      $('bPlay').parentElement.before(p);
    }
  }
  // research keeps running while you're away
  const bootSavedAt = S.savedAt;   // offline steps below must not see a save made while catching up
  if (!fromHot && S.savedAt > 0) { G.loadingSave = true; try { G.works.offline(Math.min(Math.max(0, (Date.now() - S.savedAt) / 1000), (2 + 2 * S.perks.offline + G.m.offlineCapAdd) * 3600)); } catch (e) { console.error(e); } G.loadingSave = false; S.savedAt = bootSavedAt; }   // the garden grew, the machines ran
  if (!fromHot && S.savedAt > 0 && G.m.shardForge) {
    const pressed = G.forgeTick(Math.min(Math.max(0, (Date.now() - S.savedAt) / 1000), (2 + 2 * S.perks.offline + G.m.offlineCapAdd) * 3600));
    if (pressed > 0) setTimeout(() => G.ui.toast(`Shard Forge pressed ${pressed} Core shard${pressed > 1 ? 's' : ''} while you were away`), 3000);
  }
  if (!fromHot && S.savedAt > 0 && S.research.cur) {
    const away = Math.max(0, (Date.now() - S.savedAt) / 1000);
    S.research.prog += away * G.m.labSpeed;
    if (away > 60) G.bootAway = Object.assign(G.bootAway || { away, got: 0 }, { research: 'kept running in the lab' });
  }
  let confirmNew = false;
  $('bNew').addEventListener('click', () => {
    if (!confirmNew) { confirmNew = true; $('bNew').textContent = (G.touch ? 'Tap' : 'Click') + ' again to wipe your save'; return; }
    newGame(); $('bNew').style.display = 'none'; $('bPlay').textContent = 'Start digging';
  });
  $('bPlay').addEventListener('click', () => {
    if (G.touch) goFullscreen();
    initAudio(); music.on = !S.musicOff; music.start(); setTimeout(() => G.journal('stratum', 1), 25000); G.player.yaw = attractYaw; G.player.pitch = 0; G.started = true; $('start').classList.remove('on'); $('hud').classList.remove('off'); lock();
    if (G.bootAway && G.bootAway.away > 120) { const b = G.bootAway; G.bootAway = null; setTimeout(() => G.welcome(b.away, b.got, { research: b.research, daily: newDay }), 700); }
    else if (G.bootAway && G.bootAway.got > 0) { S.credits += G.bootAway.got; S.stats.earned += G.bootAway.got; G.bootAway = null; }
  });

  // ---------------------------------------------------------------- boot world
  ensureContracts(S);
  G.layers.ensure(); try { G.layers.restore(S.wall); } catch (e) { console.error(e); } G.auto.sync(); G.comps.sync();
  G.player.restore(S.pos);
  resize();

  // hot reload: keep state across republishes
  window.claude?.hot?.snapshot?.(() => { const p = G.player.pos; S.pos = { x: p.x, y: p.y, z: p.z, yaw: G.player.yaw }; S.wall = G.layers.snapshot(); return JSON.parse(JSON.stringify(S)); });
  addEventListener('visibilitychange', () => {
    // Phones: going to the home screen or taking a call pauses the run and silences audio
    if (document.hidden) { G.touchReset?.(); I.alt = false; for (const k in I.k) I.k[k] = false; G.hiddenAt = Date.now(); G.save(); suspendAudio(true); if (G.touch && G.started && !G.paused && !G.menuOpen) pause(true); }
    else {
      suspendAudio(false);
      // Back from the home screen: the night shift and the lab kept working (the frame loop did not)
      const away = G.hiddenAt ? (Date.now() - G.hiddenAt) / 1000 : 0; G.hiddenAt = 0;
      if (away > 60 && G.started && !G.manual) {
        if (S.research.cur) S.research.prog += away * G.m.labSpeed;
        try { G.works.offline(Math.min(away, (2 + 2 * S.perks.offline + G.m.offlineCapAdd) * 3600)); } catch (e) { console.error(e); }
        { const f = G.forgeTick(Math.min(away, (2 + 2 * S.perks.offline + G.m.offlineCapAdd) * 3600)); if (f > 0) setTimeout(() => G.ui.toast(`SHARD FORGE: +${f} Core shards while you were away`), 1500); }
        if (S.rate > 0 && (S.up.drone > 0 || S.up.turret > 0 || S.up.autosell > 0)) {
          const cap = (2 + 2 * S.perks.offline + G.m.offlineCapAdd) * 3600, frac = (0.1 + 0.08 * S.perks.offline) * G.m.offlineMul;
          const got = Math.floor(S.rate * Math.min(away, cap) * frac);
          if (got > 0 || away > 1800) G.welcome(away, got, { daily: true, research: S.research.cur ? 'kept running in the lab' : '' });
        } else if (away > 1800) G.welcome(away, 0, { research: S.research.cur ? 'kept running in the lab' : '' });
      }
    }
  });
  addEventListener('pagehide', () => { if (!G.loadingSave) G.save(); });

  // ---------------------------------------------------------------- loop
  let last = performance.now(), saveT = 0;
  const fogTarget = new THREE.Color();
  // One simulation step. The render loop calls it; bots call it directly to fast-forward.
  let achT = 0, achN = 0, foreT = 0;
  G.tick = dt => {
    // hit-stop slows the world, not the camera
    const gdt = G.hs > 0 ? dt * 0.06 : G.slow > 0 ? dt * 0.35 : dt; G.hs -= dt; G.slow = Math.max(0, (G.slow || 0) - dt);
    if (G.fk > 0.01 || G.fkOn) { G.fk = (G.fk || 0) * Math.exp(-dt * 5); G.fkOn = G.fk > 0.01; camera.fov = S.settings.fov + G.fk; camera.updateProjectionMatrix(); }
    S.stats.time += dt;
    G.player.update(dt);
    G.balls.update(gdt); G.layers.update(gdt); G.drops.update(gdt); G.auto.update(gdt); G.comps.update(gdt); G.works.tick(gdt); G.worksView.update(gdt, performance.now() / 1000); G.events.update(gdt); G.loot.update(dt);
    for (const k in G.power) if (G.power[k] > 0) G.power[k] = Math.max(0, G.power[k] - gdt);
    G.comboT -= gdt; if (G.comboT <= 0 && G.comboN > G.m.comboFloor) { G.juice?.comboEnd(G.comboN); G.comboN = G.m.comboFloor; }
    G.frenzy = Math.max(0, G.frenzy - gdt); G.frenzyCd -= gdt;
    G.shakeAmt = Math.max(0, G.shakeAmt - dt * 2.5);
    const dk = Math.pow(0.5, dt / 30); for (const k in G.dmgSrc) G.dmgSrc[k] *= dk;   // 30 s half-life
    // safety net: the front wall must exist and be standing
    const F = G.layers.front();
    G.fieldZ = layerZ(S.layer) - 1.6;
    G.world.updateField(G.fieldZ, dt);
    if (!F) G.layers.ensure(); else if (F.collapsed && !G.layers.pending.length) G.onLayerCollapsed(S.layer);
    // tutorial
    if (S.tutorial === 0 && S.stats.blocks > 0) S.tutorial = 1;
    if (S.tutorial === 1 && S.carryN > 0) S.tutorial = 2;
    // pneumatic line empties a full sack
    if (G.m.autochute && G.drops.carryFull() && !G.comps.list.some(c => c.id === 'hauler')) unload('auto');
    // research
    const R = S.research;
    if (R.cur) {
      const node = RESEARCH.find(r => r.id === R.cur);
      R.prog += dt * G.m.labSpeed;
      if (node && R.prog >= node.time) { R.done.push(R.cur); R.cur = null; R.prog = 0; G.ui.toast(`RESEARCH COMPLETE: ${node.name}`); sfx.levelup(); G.refresh(); }
    }
    // foreman auto-buy
    foreT += dt;
    if (foreT > 3) { foreT = 0; if (G.m.foreman && S.foreman.on) G.foremanBuy(); }
    passT += dt; if (passT >= 60) { passT = 0; if (S.stats.blocks > passBlk) G.passXp('minute'); passBlk = S.stats.blocks; }
    tickChips(G, dt); G.supply.update(dt);
    // Twin Bore (Ember Forge): a shoulder launcher that fires your recipe at the face by itself
    if (G.m.twinBore && G.player.pos.z < -0.5) {
      G.twinT = (G.twinT || 0) - gdt;
      if (G.twinT <= 0) {
        G.twinT = G.m.fireInterval / [0, 0.35, 0.5, 0.7][Math.min(3, G.m.twinBore)];
        const tgt = G.layers.exposed(G.layers.front()); const b = tgt[Math.floor(Math.random() * tgt.length)];
        if (b && G.balls.ownerCount('twin') < 4 + 2 * G.m.twinBore) {
          const from = G.player.pos.clone(); from.y += 2.1; from.x += 0.45;
          G.balls.spawn(from, new THREE.Vector3(b.cx, b.cy, b.cz).sub(from).normalize(), { owner: 'twin' });
        }
      }
    }
    G.forgeTick(dt);
    G.autoT = (G.autoT || 0) + dt; if (G.autoT > 2) { G.autoT = 0; G.autoPrestige(); }
    achT += dt; if (achT > 0.5) { achT = 0; G.checkQuest(); G.checkTrial(); if (++achN % 4 === 0) { G.checkAch(); G.checkDaily(); G.checkExpeditions(); rollPass(S); } }
    // front cart follows the wall
    // beacon: in camp, mark the station the current order (or a full sack) needs
    let bt = null;
    if (G.player.pos.z > 0.5) {
      const q = G.quest(), st = G.world.stations;
      if (S.carryN > 0) bt = st.refinery;
      else if ((q.v === 'sold' || q.v === 'contracts') && S.ware.bar + S.ware.lens + S.ware.ingot + S.ware.scrap >= 1) bt = st.exchange;
      else if (['ups', 'mods', 'drones', 'turrets', 'fusions', 'reload', 'magazine', 'drill', 'rubber'].includes(q.v)) bt = st.workshop;
      else if (['research', 'researchDone', 'comp1', 'comp3'].includes(q.v)) bt = st.lab;
      else if (S.stats.time < 3600 && !G.shopOpen) bt = st.campCart;
    }
    if (!G.noRender) G.world.updateBeacon(bt, S.stats.time, G.player.pos); if (!G.noRender && G.player.pos.z > -2) G.world.tickProps(performance.now() / 1000);
    const fz = layerZ(S.layer) + 7.5; G.frontCart.position.z += (fz - G.frontCart.position.z) * Math.min(1, dt * 2);
    // music follows the stratum and how hot the fight is
    if (!G.noRender) { music.stratum = Math.floor((S.layer - 1) / 10); const want = G.player.pos.z > 0.5 ? 0 : G.layers.boss() ? 0.95 : G.events.cur ? 0.65 : Math.min(0.75, G.comboN / 50); music.intensity += (want - music.intensity) * Math.min(1, dt * 0.6); }
    // income rate for offline earnings
    earnT += dt; if (earnT >= 10) { { const smp = earnAcc / earnT, cap = Math.max(3 * (S.rate || 0), 3 * (S.rateAll || 0), 20 * valueScale(Math.max(1, S.maxLayer))); S.rate = S.rate * 0.7 + 0.3 * Math.min(smp, cap); } S.rateAll = (S.rateAll || 0) * 0.95 + 0.05 * allAcc / earnT; earnAcc = 0; allAcc = 0; earnT = 0; }   // the rate sample is capped: one big batch sale can't spike the night-shift rate
    saveT += dt; if (saveT > 10) { saveT = 0; if (!G.manual) G.save(); }
    G.juice.update(dt);
    G.fx.update(dt, camera, innerWidth, innerHeight);
  };
  G.foremanBuy = () => {
    const tab = S.foreman.tab;
    // up to 25 cheapest-first buys per round, so a whole run's re-buying takes minutes, not half an hour
    let bought = 0;
    for (let k = 0; k < 25; k++) {
      let best = null, bc = Infinity;
      for (const u of UPGRADES) { if (!(tab === 'All' || u.cat === tab) || S.up[u.id] >= G.ui.maxFor(u) || (u.req && !u.req(S))) continue; const c = upgradeCost(u, S.up[u.id], G.m.discount); if (c < bc) { bc = c; best = u; } }
      if (!best || S.credits < bc) break;
      S.credits -= bc; S.up[best.id]++; bought++;
    }
    if (bought) G.refresh();
  };
  let last0 = performance.now(), fpsEma = 1 / 60, slowT = 0;
  G.api = { unload, ride, openShop, closeShop, resetWorld, newGame, pause, cycleSlotB };
  G.pipeline = pipeline; G.renderer = renderer;
  if (isTouch()) { G.renderer = renderer; initTouch(G, I, G.api); }
  window.__boreConfig = CFG; window.__boreMeta = META; window.__boreAuto = AUTO; window.__boreAsc = ASC; window.__borePres = PRES; window.__boreTrials = TRIALS_MOD; window.__boreBoons = { BOONS, rollBoons };

  function frame(now) {
    requestAnimationFrame(frame);
    if (S.settings.fps <= 30 && !G.manual && now - last < 30) return;   // 30 fps cap: skip every other display frame
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // adaptive quality on phones: a sustained slide under ~22 fps drops the render lines one step
    if (G.touch && G.started && !G.paused && !G.menuOpen) {
      const raw = (now - last0) / 1000; fpsEma = fpsEma * 0.95 + 0.05 * Math.min(raw, 0.2);
      slowT = fpsEma > 0.045 ? slowT + raw : 0;
      if (slowT > 4 && S.settings.res > 180) { S.settings.res -= 60; syncSettings(); G.applySettings(); slowT = 0; fpsEma = 1 / 40; G.ui.toast(`Render lines lowered to ${S.settings.res}p to keep it smooth (Pause > settings)`); }
    }
    last0 = now;
    if (G.manual) { if (!G.noRender) { pipeline.render(scene, camera); G.ui.update(); } return; }
    pollPad(dt); G.touchSync?.();
    if (G.started && !G.paused && !G.shopOpen && S.boonPick && !boonOpen && !cacheOpen && !$('report').classList.contains('on')) openBoon();
    if (G.started && !G.paused) G.tick(dt);
    else {
      // attract mode: the camera drifts slowly behind the title card
      if (!G.started) { G.player.yaw = attractYaw + Math.sin(now / 5200) * 0.45; G.player.pitch = 0.06 + Math.sin(now / 3700) * 0.05; }
      G.player.update(0); G.fx.update(dt, camera, innerWidth, innerHeight);
    }
    G.world.updateLights(G.player.pos);
    { const inT = G.player.pos.z < 0; hemi.intensity = inT ? 0.9 * Math.max(0.1, G.world.dim ?? 1) : 1.1; hemi.color.copy(inT ? HEMI.tunSky : HEMI.campSky); hemi.groundColor.copy(inT ? HEMI.tunGnd : HEMI.campGnd); }
    // fog colour follows the stratum you stand in
    const pz = G.player.pos.z;
    if (pz < 0) { const n = CFG.layerAt(pz - 6); fogTarget.setHex(stratumOf(n).fog); } else fogTarget.copy(camp);
    scene.fog.color.lerp(fogTarget, Math.min(1, dt * 2)); scene.background.copy(scene.fog.color);
    pipeline.mat.uniforms.uFlash.value = Math.max(G.fx.screenFlash, G.frenzy > 0 ? 0.06 + 0.04 * Math.sin(now / 60) : 0);
    pipeline.render(scene, camera);
    if (G.started) G.ui.update();
  }
  requestAnimationFrame(frame);
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
