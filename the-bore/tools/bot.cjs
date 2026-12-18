// Playtest bots: drive the real game headlessly at high speed and report pacing.
//   node tools/bot.cjs [minutes=60] [strategies=greedy,damage,idle] [--chaos]
// Each bot aims at blocks, collects drops, rides the cart, unloads, sells, buys upgrades,
// researches, trains companions, spends talents and prestiges. The world runs at 30 Hz game time.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const MIN = +(process.argv[2] || 60);
const STRATS = (process.argv[3] || 'greedy,damage,idle').split(',');
const CHAOS = process.argv.includes('--chaos');
const FILE = 'file://' + path.resolve(process.env.BORE_FILE || path.resolve(__dirname, '../dist/index.html'));

// ------------------------------------------------------------------ in-page bot
function installBot(strategy) {
  const G = window.__bore, S = G.S, P = G.player, I = G.input;
  const V = P.pos.constructor;
  G.manual = true; G.noRender = true; G.started = true; G.paused = false;
  document.getElementById('start').classList.remove('on');
  const B = window.__bot = { strategy, mode: 'dig', aim: null, aimT: 0, log: [], milestones: {}, errors: [], buys: {}, t: 0, lastLayerT: 0, lastLayer: S.layer, resets: 0, trips: 0 };
  const DT = 1 / 30;
  const tick = n => { for (let i = 0; i < n; i++) { botAim(); G.tick(DT); B.t += DT; check(); } };
  const mark = (k) => { if (!(k in B.milestones)) B.milestones[k] = Math.round(B.t); };
  function check() {
    if (S.layer !== B.lastLayer) { B.lastLayer = S.layer; B.lastLayerT = B.t; }
    for (const L of [5, 10, 11, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150]) if (S.maxLayer >= L) mark('layer' + L);
    if (S.wardens > 0) mark('firstWarden');
    if (S.level >= 10) mark('level10'); if (S.level >= 25) mark('level25');
    if (S.research.done.length >= 1) mark('research1'); if (S.research.done.length >= 5) mark('research5');
    if (S.up.drone > 0) mark('firstDrone'); if (S.up.turret > 0) mark('firstTurret');
    if (Object.keys(S.comp.lv).length) mark('firstCompanion');
    if (S.fusionsSeen.length) mark('firstFusion');
    for (const n of [5, 10, 15, 20, 25, 30, 35, 40]) if (S.quest.i >= n) mark('order' + n);
    if (S.asc && S.asc.n >= 1) mark('ascend1');
    if (S.journal) mark('journal' + S.journal.length);
    if ((S.stats.gremlins || 0) >= 1) mark('gremlin1');
    if (G.events && G.events.is('meteor')) mark('meteor1');
    if (G.events && G.events.is('blackout')) mark('blackout1');
    for (const id of S.trialsDone || []) mark('won:' + id);
    if ((S.stats.events || 0) >= 1) mark('event1');
    if ((S.stats.items || 0) >= 1) mark('item1'); if ((S.stats.finds || 0) >= 1) mark('find1'); if ((S.stats.boostsGot || 0) >= 1) mark('boost1');
    if ((S.stats.bestRarity || 0) >= 3) mark('epic1'); if ((S.stats.bestRarity || 0) >= 4) mark('legend1');
  }
  function aimAt(p) {
    const eye = new V(P.pos.x, P.pos.y + 1.6, P.pos.z);
    const d = p.clone().sub(eye);
    P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  }
  function botAim() {
    if (B.mode !== 'dig') { I.fire = false; return; }
    const F = G.layers.front(); if (!F) return;
    B.aimT -= DT;
    if (!B.aim || B.aim.dead || B.aim.layer !== F || B.aimT <= 0 || !B.aim.exp) {
      const alive = F.blocks.filter(b => !b.dead && b.exp && !b.filler); if (!alive.length) for (const b of F.blocks) if (!b.dead && b.exp) alive.push(b);
      // prefer TNT / keystones / the warden, otherwise random
      const pri = alive.filter(b => b.type === 'tnt' || b.type === 'keystone' || b.boss);
      B.aim = (pri.length && Math.random() < 0.5 ? pri : alive)[Math.floor(Math.random() * (pri.length && Math.random() < 0.5 ? pri : alive).length)];
      B.aimT = 1.5;
    }
    const gr = G.events && G.events.is('gremlin') && G.events.gr;
    if (S.level >= 5 && !(P.cdF > 0) && B.aim) P.barrage();
    if (S.level >= 15 && !(P.cdR > 0)) P.shockwave();
    const mt = G.events && G.events.is('meteor') && G.events.mt;
    if (mt && mt.landed) { aimAt(new V(mt.x, mt.y, mt.z)); I.fire = true; }
    else if (gr) { aimAt(new V(gr.x + gr.vx * 0.15, gr.y + 0.25, gr.z)); I.fire = true; }
    else if (B.aim) { aimAt(new V(B.aim.cx, B.aim.cy, B.aim.cz)); I.fire = true; }
    // walk toward nearby drops, otherwise the standing spot
    const F2 = G.layers.front();
    const stand = new V(Math.sin(B.t * 0.3) * 2.5, 0, F2.z + 5.5);
    let goal = stand;
    let best = null, bd = 36;
    if (!G.drops.carryFull()) for (const d of G.drops.list) { if (d.claimed || d.m.position.z > F2.z + 9) continue; const dd = d.m.position.distanceToSquared(P.pos); if (dd < bd) { bd = dd; best = d; } }
    if (best) goal = new V(best.m.position.x, 0, Math.max(best.m.position.z, F2.z + 1.2));
    stepToward(goal, DT);
  }
  function stepToward(goal, dt) {
    const d = goal.clone().sub(P.pos); d.y = 0; const l = d.length(); if (l < 0.05) return true;
    P.pos.addScaledVector(d.normalize(), Math.min(l, G.m.move * dt)); P.collide();
    return l < 0.5;
  }
  function walkTo(goal) { let n = 0; while (!stepToward(goal, DT) && n++ < 900) tick(1); }
  function rideTime() { tick(60); }
  // ---------------------------------------------------------------- shopping
  const ui = G.ui;
  const PRIO = {
    greedy: { dmg: 1, rate: 1, speed: 0.6, acc: 0.8, stab: 0.5, balls: 1, multi: 0.8, crit: 0.8, critd: 0.6, size: 0.6, rubber: 0.7, mom: 0.5, rico: 0.7, overpen: 0.5, impact: 0.6, move: 0.4, magnet: 0.8, carry: 1, luck: 0.4, power: 0.3, drone: 0.9, dspeed: 0.6, turret: 0.9, trate: 0.6, tdmg: 0.6, refine: 0.9, yield: 0.6, autosell: 0.8 },
    damage: { dmg: 3, rate: 2, crit: 1.5, critd: 1.2, balls: 1.5, multi: 1, acc: 1, rico: 1, impact: 1, carry: 0.6, magnet: 0.5, refine: 0.5, speed: 0.4, size: 0.4, rubber: 0.5 },
    idle: { drone: 3, dspeed: 1.5, turret: 3, trate: 1.5, tdmg: 1.5, refine: 2, yield: 1, autosell: 3, dmg: 1, rate: 0.8, carry: 1, magnet: 1, balls: 0.6 },
  }[strategy];
  const UP = () => window.__boreConfig.UPGRADES;
  function cost(u) { return window.__boreConfig.upgradeCost(u, S.up[u.id], G.m.discount); }
  function shop() {
    // talents
    const order = { greedy: ['gun', 'pros', 'demo', 'eng'], damage: ['gun', 'demo', 'pros', 'eng'], idle: ['eng', 'pros', 'gun', 'demo'] }[strategy];
    let guard = 0;
    while (G.talentPoints() > 0 && guard++ < 50) {
      const T = window.__boreMeta.TALENTS;
      const cand = T.filter(t => (S.talents[t.id] || 0) < t.max && window.__boreMeta.treeSpent(S, t.tree) >= window.__boreMeta.tierNeed(t.tier))
        .sort((a, b) => order.indexOf(a.tree) - order.indexOf(b.tree) || b.tier - a.tier);
      if (!cand.length) break; ui.act('tal', cand[0].id);
    }
    // research (keeps a reserve of goods)
    const RS = window.__boreMeta.RESEARCH;
    if (!S.research.cur) { const av = RS.filter(r => window.__boreMeta.researchAvailable(S, r)).sort((a, b) => a.cost[0] - b.cost[0]); if (av[0] && ui.canPay4(av[0].cost)) { ui.act('research', av[0].id); B.buys['R:' + av[0].id] = Math.round(B.t); } }
    // companions
    for (const id of G.m.companions) { const l = S.comp.lv[id] || 0; const c = window.__boreMeta.companionCost(l); if (l < 10 && ui.canPay4(c) && S.credits > c[0] * 3) ui.act('comp', id); }
    if (S.comp.active.length < G.m.compSlots) for (const id of ['hauler', 'sparky', 'mole', 'magpie']) if ((S.comp.lv[id] || 0) > 0 && !S.comp.active.includes(id) && S.comp.active.length < G.m.compSlots) ui.act('bring', id);
    // mods: unlock in order and level the recipe pair to the fusion level
    const modOrder = ['chain', 'blast', 'split', 'pierce', 'drill', 'frost', 'acid'];
    for (const id of modOrder) { if (S.mods[id] === 0 && ui.canPay(window.__boreConfig.MODS[id].unlock) && S.credits > window.__boreConfig.MODS[id].unlock[0] * 2) { ui.act('unlock', id); B.buys['M:' + id] = Math.round(B.t); break; } }
    const pair = S.mods.blast > 0 ? ['chain', 'blast'] : S.mods.chain > 0 ? ['bounce', 'chain'] : ['bounce', null];
    S.recipe[0] = pair[0]; S.recipe[1] = pair[1];
    for (const id of pair) if (id && S.mods[id] < 5) { const c = window.__boreConfig.modCost(id, S.mods[id]); if (ui.canPay(c) && S.credits > c[0] * 1.5) ui.act('mod', id); }
    if (!S.slotC && ui.canPay(window.__boreConfig.SLOT_C_COST) && S.credits > 20000) ui.act('slotC');
    // upgrades: best priority per credit, repeatedly
    for (let k = 0; k < 500; k++) {
      let best = null, bs = 0;
      for (const u of UP()) { if (u.id === 'slug' || (u.req && !u.req(S))) continue; const w = PRIO[u.id] || 0.2; if (S.up[u.id] >= ui.maxFor(u)) continue; const c = cost(u); if (c > S.credits) continue; const sc = w / c; if (sc > bs) { bs = sc; best = u; } }
      if (!best) break;
      ui.act('up', best.id); B.buys[best.id] = (B.buys[best.id] || 0) + 1;
    }
    // ascension grid: cheapest available node first
    if (window.__boreAsc) for (let k = 0; k < 10; k++) { const A = window.__boreAsc; const opts = A.ASC_UPS.filter(u => A.ascAvailable(S, u) && (S.asc.up[u.id] || 0) < u.max).sort((a, b) => A.ascCost(a, S.asc.up[a.id] || 0) - A.ascCost(b, S.asc.up[b.id] || 0)); if (!opts.length || A.ascCost(opts[0], S.asc.up[opts[0].id] || 0) > S.asc.essence) break; ui.act('asc', opts[0].id); }
    // Ember Forge and Legacy: cheapest first (direct state writes: the UI for these may not be open)
    const PR = window.__borePres;
    if (PR) {
      for (let k = 0; k < 20; k++) { const o = PR.FORGE.filter(u => PR.forgeAvailable(S, u) && (S.breach.up[u.id] || 0) < u.max).sort((a, b) => PR.forgeCost(a, S.breach.up[a.id] || 0) - PR.forgeCost(b, S.breach.up[b.id] || 0))[0]; if (!o) break; const c = PR.forgeCost(o, S.breach.up[o.id] || 0); if (c > S.breach.embers) break; S.breach.embers -= c; S.breach.up[o.id] = (S.breach.up[o.id] || 0) + 1; B.buys['F:' + o.id] = Math.round(B.t); }
      for (let k = 0; k < 20; k++) { const o = PR.LEGACY.filter(u => (S.legacy.up[u.id] || 0) < u.max).sort((a, b) => PR.legacyCost(a, S.legacy.up[a.id] || 0) - PR.legacyCost(b, S.legacy.up[b.id] || 0))[0]; if (!o) break; const c = PR.legacyCost(o, S.legacy.up[o.id] || 0); if (c > S.legacy.marks) break; S.legacy.marks -= c; S.legacy.up[o.id] = (S.legacy.up[o.id] || 0) + 1; }
      S.auto.reset = true; S.auto.resetAt = Math.max(25, Math.round((B.lastResetGain || 0) * 0.5)); S.auto.asc = true; S.auto.ascAt = 8;
      G.refresh();
    }
    if (S.stats.time - (S.quest.since || 0) > 600) ui.act('qskip');
    // the Works: harvest and replant, craft parts to stock targets, build upgrades, feed and fuel
    const WK = window.__boreWorks;
    if (G.works && WK && G.works.unlocked()) {
      const w = G.works, W = S.works, tg = { compost: 10, plate: 14, coil: 6, ration: 3, fuelcell: 2, flux: 2, drillbit: 5, catalyst: 6 };
      w.harvestAll(); w.plantAll();
      Object.assign(W.fab.target, tg);
      if (!W.up.loader) for (const r of Object.keys(tg)) for (let q = 0; q < 4 && w.n(r) + W.fab.lines.filter(l => l.r === r).length < tg[r]; q++) if (!w.craft(r)) break;
      if (w.n('geode') > 0) w.craft('crack');
      for (let k = 0; k < 12; k++) { const o = WK.WUP.filter(u => w.wupAfford(u.id)); if (!o.length) break; w.upgrade(o[0].id); B.buys['W:' + o[0].id] = Math.round(B.t); }
      if (W.fed <= 0 && G.comps.list.length) w.use('ration');
      if (W.over <= 0 && S.queue.ore + S.queue.crystal > 50) w.use('fuelcell');
      for (const id of Object.keys(S.comp.lv)) if (w.canAwaken(id)) w.awaken(id);
      if (W.up.brokers) for (const id of ['soil', 'rootmoss', 'glowcap', 'firepetal', 'fernglass', 'fossil']) { W.sell[id] = true; W.keep[id] = id === 'soil' ? 40 : 12; }
      else for (const id of ['soil']) if (w.n(id) > 60) w.sell(id, w.n(id) - 40);
    }
    // prestige perks
    for (const p of window.__boreConfig.PERKS) { for (let k = 0; k < 5; k++) { const c = window.__boreConfig.perkCost(p, S.perks[p.id]); if (S.shards >= c && S.perks[p.id] < p.max) ui.act('perk', p.id); } }
  }
  function sellAndContracts() {
    // keep bars/lenses needed for the next research + mods, sell the rest
    const keep = { bar: 120, lens: 40, ingot: 10 };
    const rv = G.works && G.works.reserve && G.works.reserve(); if (rv) for (const g in rv) keep[g] = (keep[g] || 0) + rv[g];
    for (const g of ['scrap', 'bar', 'lens', 'ingot']) {
      const extra = Math.floor(S.ware[g] - (keep[g] || 0));
      if (extra > 0 && (S.market[g] > 0.85 || extra > 200)) { const save = S.ware[g]; S.ware[g] = extra; window.__boreAuto.sell(G, g); S.ware[g] += save - extra; }
    }
    S.contracts.forEach((c, i) => { if (c.done || (c.k === 'deliver' && S.ware[c.t] >= c.need)) G.claimContract(i); });
  }
  function homeTrip() {
    B.trips++; I.fire = false; B.mode = 'home';
    P.pos.set(1.8, 0, 4.6); rideTime();
    walkTo(G.world.stations.refinery.clone().setY(0).add(new V(0, 0, 0.6))); G.api.unload();
    walkTo(G.world.stations.exchange.clone().setY(0).add(new V(-0.6, 0, 0))); sellAndContracts();
    walkTo(G.world.stations.workshop.clone().setY(0).add(new V(0, 0, 0.6))); shop();
    G.ui.renderShop = G.ui.renderShop; // (shop UI renders as a side effect of act)
    P.pos.set(1.6, 0, G.frontCart.position.z - 1.4); rideTime(); B.mode = 'dig';
  }
  B.run = seconds => {
    const end = B.t + seconds;
    try {
      while (B.t < end) {
        tick(15);
        if (G.openCacheInstant && (S.caches.iron + S.caches.silver + S.caches.core) > 0) { while (G.openCacheInstant()); mark('caches' + Math.min(50, Math.floor((S.stats.caches || 0) / 10) * 10)); }
        if (S.boonPick) { const BB = window.__boreBoons.BOONS, rk = { epic: 3, rare: 2, common: 1 }; let bi = 0; S.boonPick.forEach((id, i) => { if (rk[BB.find(b => b.id === id).rarity] > rk[BB.find(b => b.id === S.boonPick[bi]).rarity]) bi = i; }); G.pickBoon(bi); mark('boon' + Object.values(S.boons).reduce((a, b) => a + b, 0)); }
        // loot: drink a held boost when none is running, wear better gear
        if (S.loot && G.loot) {
          if (!Object.keys(S.loot.act).length) { const bid = Object.keys(S.loot.boosts).find(k => S.loot.boosts[k] > 0); if (bid) G.loot.useBoost(bid); }
          const D = G.lootDebug; for (const it of S.loot.items) { const cur = S.loot.items.find(x => x.id === S.loot.eq[it.s]); if (!cur || (cur !== it && D.power(it) > D.power(cur))) { S.loot.eq[it.s] = it.id; G.refresh(); } }
        }
        const full = G.drops.carryFull();
        if (full && G.m.chute && !G.m.autochute && !G.comps.list.some(c => c.id === 'hauler')) G.api.unload('chute');
        // go home when full, or every 2 minutes to spend money
        if ((full && !G.m.autochute && !G.comps.list.some(c => c.id === 'hauler')) || B.t - (B.lastTrip || 0) > 120) { B.lastTrip = B.t; homeTrip(); }
        // prestige when stuck: no new layer for 5 minutes and a decent shard gain
        if (S.resets > (B.seenResets || 0)) { B.seenResets = S.resets; mark('reset' + S.resets); }
        if (S.asc.n > (B.seenAsc || 0)) { B.seenAsc = S.asc.n; mark('ascend' + S.asc.n); }
        if (S.breach.n > (B.seenBreach || 0)) { B.seenBreach = S.breach.n; mark('breach' + S.breach.n); }
        const stuck = () => B.t - B.lastLayerT > 300 || (G.stalled && G.stalled(300));
        const emb = G.emberGain ? G.emberGain() : 0;
        if (emb >= 3 && stuck()) { G.breach(); B.lastLayerT = B.t; shop(); continue; }
        const ess = G.essenceGain ? G.essenceGain() : 0;
        if (ess >= 3 && stuck()) { G.ascend(); B.lastLayerT = B.t; mark('ascend' + S.asc.n); shop(); continue; }
        const gain = G.shardGain();
        if (gain >= 5 && stuck()) { const TR = window.__boreTrials; const nextT = S.resets >= 2 && !S.trial && TR ? TR.TRIALS.find(t => !S.trialsDone.includes(t.id)) : null; if (nextT) mark('trial:' + nextT.id); B.lastResetGain = gain; G.depthReset(nextT ? nextT.id : undefined); B.resets++; B.lastLayerT = B.t; mark('reset' + B.resets); shop(); }
      }
    } catch (e) { B.errors.push(String(e && e.stack || e)); }
    const snap = { t: Math.round(B.t / 60), layer: S.layer, max: S.maxLayer, lvl: S.level, cr: Math.round(S.credits), earned: Math.round(S.stats.earned), blocks: S.stats.blocks, res: S.research.done.length, shards: S.shards, resets: S.resets, ach: S.ach.length, relics: S.relics, comps: JSON.stringify(S.comp.lv), dmg: +G.m.dmg.toFixed(1), balls: G.balls.pool.filter(b => b.alive).length, upLv: Object.values(S.up).reduce((a, b) => a + b, 0), order: S.quest.i, ev: S.stats.events, caches: S.stats.caches || 0, cacheCr: Math.round(S.stats.cacheCr || 0), caroms: S.stats.caroms || 0, items: S.stats.items || 0, finds: S.stats.finds || 0, uniq: S.loot ? Object.keys(S.loot.col).length : 0, boostsGot: S.stats.boostsGot || 0, boostsUsed: S.stats.boostsUsed || 0, dust: S.loot ? S.loot.dust : 0, bestR: S.stats.bestRarity || 0, asc: S.asc.n, ess: S.asc.essence, breach: S.breach.n, embers: S.breach.embers, marks: S.legacy.marks, wFinds: S.works ? S.works.found : 0, wHarv: S.stats.harvests || 0, wCraft: S.stats.crafted || 0, wUp: S.works ? Object.values(S.works.up).reduce((a, b) => a + b, 0) : 0, wBeds: S.works ? S.works.plots.length : 0 };
    B.log.push(snap); return snap;
  };
}

// ------------------------------------------------------------------ chaos bot: random inputs and UI clicks
async function chaos(page, seconds) {
  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE', 'Tab', 'KeyQ', 'KeyT', 'KeyM', 'Escape', 'ShiftLeft', 'KeyF', 'KeyR'];
  const t0 = Date.now();
  await page.evaluate(() => { const G = window.__bore; G.S.credits = 1e9; G.S.ware.bar = 1e5; G.S.ware.lens = 1e5; G.S.ware.ingot = 1e5; G.S.shards = 500; G.S.level = 60; G.S.deepest = 30; G.S.maxLayer = 30; G.refresh(); });
  while (Date.now() - t0 < seconds * 1000) {
    const r = Math.random();
    if (r < 0.35) await page.keyboard.press(keys[Math.floor(Math.random() * keys.length)]);
    else if (r < 0.75) {
      const n = await page.$$('button:visible');
      if (n.length) { const b = n[Math.floor(Math.random() * n.length)]; try { await b.click({ timeout: 300 }); } catch (e) { /* covered */ } }
    } else if (r < 0.85) await page.mouse.click(300 + Math.random() * 600, 200 + Math.random() * 300);
    else await page.evaluate(() => { const G = window.__bore; G.player.pos.set((Math.random() - 0.5) * 7, 0, -Math.random() * 40); G.input.fire = Math.random() < 0.7; });
    await page.waitForTimeout(30);
  }
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = {};
  await Promise.all(STRATS.map(async strat => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
    await page.goto(FILE); await page.waitForTimeout(800);
    await page.evaluate(installBot, strat);
    const t0 = Date.now();
    for (let m = 0; m < MIN; m++) {
      const snap = await page.evaluate(() => window.__bot.run(60));
      if (m % 10 === 9 || m === MIN - 1 || process.env.EVERY_MIN) console.log(`[${strat}] ${JSON.stringify(snap)}`);
    }
    const out = await page.evaluate(() => ({ milestones: window.__bot.milestones, log: window.__bot.log, buys: window.__bot.buys, errors: window.__bot.errors, trips: window.__bot.trips }));
    out.pageErrors = errs; out.realSeconds = Math.round((Date.now() - t0) / 1000);
    results[strat] = out;
    await page.close();
  }));
  if (CHAOS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
    await page.goto(FILE); await page.waitForTimeout(800); await page.click('#bPlay');
    await chaos(page, 60);
    results.chaos = { pageErrors: errs };
    console.log('[chaos] errors:', errs.length ? errs.join('\n') : 'none');
    await page.close();
  }
  await browser.close();
  fs.mkdirSync(path.resolve(__dirname, '../reports'), { recursive: true });
  const file = process.env.BOT_OUT || path.resolve(__dirname, '../reports/bots.json');
  fs.writeFileSync(file, JSON.stringify(results, null, 1));
  for (const [k, v] of Object.entries(results)) if (v.milestones) console.log(`\n== ${k} (${v.realSeconds}s real, ${v.trips} trips)\nmilestones(s): ${JSON.stringify(v.milestones)}\nerrors: ${[...v.errors, ...v.pageErrors].slice(0, 5).join(' | ') || 'none'}`);
})();
