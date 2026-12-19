// DOM HUD, toasts, goals, the workshop and the exchange.
import { Vector3, Color } from 'three';
import { TRAILS, trailsOwned } from './cosmetics.js';
import { EXPEDITIONS, expById, lootText } from './expeditions.js';
import { ico, iconURL } from './art/ui-icons.js';
import { countTo } from './anim.js';
import { PASS_XP, PASS_TIERS, PASS_GAIN, PASS_SRC_TEXT, passReward, weekEndsIn } from './pass.js';
import {
  UPGRADES, UPGRADE_TABS, MODS, MOD_MAX, FUSIONS, FUSION_LVL, modCost, upgradeCost, carryCap, stratumOf, layerZ, fusionsOf,
  GOODS, GOOD_NAME, PERKS, perkCost, shardsFor, PRESTIGE_MIN_LAYER, SLOT_C_COST, BLOCKS, BLOCK_INFO, isBossLayer, wardenOf, valueScale, AFFIXES, masteryOf, MASTERY_AT,
  fmtBig,
} from './config.js';
import { priceOf, sell } from './automation.js';
import { RELIC_SETS, setsOwned } from './meta.js';
import { TREES, TALENTS, tierNeed, treeSpent, respecCost, RESEARCH, researchAvailable, COMPANIONS, companionCost, COMP_MAX, RELICS, RARITY, relicLevel, ACHIEVEMENTS, xpNeed } from './meta.js';
import { achPoints } from './mods.js';
import { questProgress, rewardText } from './quests.js';
import { EVENTS } from './events.js';
import { dailyProgress, dailyMod, dailyReward } from './daily.js';
import { ASC_UPS, ascCost, ascAvailable, ASC_MIN_LAYER, ascResetsLeft, ascResetsNeed } from './ascend.js';
import { worksTab, worksAct, awakenHtml, worksHint, WORKS_CSS, stores as worksStores } from './works-ui.js';
import { ladder, confirmCard, confirmBtns, keepLose, autoControls, breachTab, legacyTab, prestigeAct, readyLine, PRESTIGE_CSS } from './prestige-ui.js';
import { TRIALS, trialById } from './trials.js';
import { boonById, BOONS, BOON_RARITY } from './boons.js';
import { PRESSURES, PRESSURE_UNLOCK, pressureBonus } from './pressure.js';
import { JOURNAL } from './journal.js';
import { isUnlocked, isNew, seen, upgradeOpen } from './unlocks.js';
import { RELOAD_SWEET, RELOAD_PAD } from './player.js';
import { richKind } from './touch.js';
import { lootTabs, lootTab, lootAct, lootWallet } from './items.js';
import { chipsHtml, chipsAct } from './autopilot.js';

const $ = id => document.getElementById(id);
export const fmt = n => fmtBig(n);
const SLOTS = ['A', 'B', 'C'];
export const fmtTime = s => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s` : `${Math.ceil(s)}s`;

export class UI {
  constructor(G) {
    // HUD labels become pixel-art icons (the word stays as a tooltip)
    for (const el of document.querySelectorAll('[data-ico]')) { const h = ico(el.dataset.ico, 16); if (h) { el.title = el.textContent; el.innerHTML = h; } }
    { const st = document.createElement('style'); st.textContent = PRESTIGE_CSS + WORKS_CSS; document.head.appendChild(st); }
    this.G = G; this.cache = {}; this.tab = 'Launcher'; this.mode = 'workshop'; this.confirmReset = false;
    $('tabs').addEventListener('click', e => { const t = e.target.closest('button'); if (t) { this.tab = t.dataset.tab; this.confirmReset = this.confirmAsc = this.confirm3 = false; G.sfx.ui(); this.renderShop(); $('shopBody').scrollTop = 0; } });
    // never re-render the panel between mousedown and click, or the click lands on a dead node
    // touch: a finger counts as down from touchstart to the last touchend (a scroll fires pointercancel
    // early, which must not let a live refresh swap the panel under the finger)
    const unpress = () => { clearTimeout(this.unpT); this.unpT = setTimeout(() => { this.press = false; }, 250); };
    $('shop').addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') { clearTimeout(this.unpT); this.press = true; } });
    $('shop').addEventListener('touchstart', () => { clearTimeout(this.unpT); this.press = true; }, { passive: true });
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (e.pointerType !== 'touch') unpress(); });
    for (const ev of ['touchend', 'touchcancel']) addEventListener(ev, e => { if (!e.touches || !e.touches.length) unpress(); });
    addEventListener('blur', unpress);
    $('shopBody').addEventListener('scroll', () => { this.scrollT = performance.now(); }, { passive: true });
    $('tabs').addEventListener('scroll', () => this.tabHints(), { passive: true });
    // phone tab strip: the arrows page it along (a swipe works too)
    for (const [id, d] of [['tabL', -1], ['tabR', 1]]) $(id)?.addEventListener('click', () => { const t = $('tabs'); t.scrollBy?.({ left: d * t.clientWidth * 0.7, behavior: 'smooth' }); this.G.sfx?.ui?.(); });
    $('shopBody').addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) this.act(b.dataset.act, b.dataset.id); });
    $('wallet').addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) this.act(b.dataset.act, b.dataset.id); });
    $('shopBody').addEventListener('change', e => { const c = e.target.closest('input[data-act]'); if (c) this.act(c.dataset.act, c.dataset.id); });
    // terse cards: tapping the card (not a button) shows its details; sections remember open/closed
    this.openCards = new Set(); this.secOpen = {};
    $('shopBody').addEventListener('click', e => {
      if (e.target.closest('button,input,summary,a,label')) return;
      const c = e.target.closest('.up.tcard[data-k]'); if (!c) return;
      const k = c.dataset.k; if (this.openCards.has(k)) this.openCards.delete(k); else this.openCards.add(k);
      c.classList.toggle('open', this.openCards.has(k)); G.sfx.ui?.();
    });
    $('shopBody').addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.sec) this.secOpen[d.dataset.sec] = d.open; }, true);
    // HUD drawers: the order, the layer readout and the stock open on tap (desktop: click, or [I])
    for (const id of ['quest', 'depthP', 'purse']) $(id).addEventListener('click', () => this.toggleDD(id));
    addEventListener('keydown', e => {
      if (e.code !== 'KeyI' || G.manual || !G.started || G.menuOpen || e.repeat) return;
      const any = ['quest', 'depthP', 'purse'].some(id => $(id).classList.contains('open'));
      for (const id of ['quest', 'depthP', 'purse']) this.toggleDD(id, !any);
    });
  }
  // open/close one HUD drawer; drawers close by themselves after a while so the view stays clean
  toggleDD(id, on, auto) {
    const el = $(id); if (!el) return; on = on ?? !el.classList.contains('open');
    el.classList.toggle('open', on); if (id === 'purse') $('stockD').classList.toggle('open', on);
    if (!auto) this.G.sfx?.ui?.(); this.ddT = this.ddT || {}; clearTimeout(this.ddT[id]);
    if (on) this.ddT[id] = setTimeout(() => this.toggleDD(id, false, true), id === 'quest' ? 14000 : 9000);
  }
  // On touch devices, keyboard hints name the on-screen buttons instead
  tt(s) {
    if (!this.G.touch || typeof s !== 'string') return s;
    return s.replace(/Press <span>\[T\]<\/span>/g, 'Tap the <span>XP bar</span>').replace(/\[E\]/g, '[USE]').replace(/\[Tab\]/g, '[SHOP]').replace(/\[C\]/g, '[CACHE]').replace(/press C\b/gi, 'tap CACHE')
      .replace(/Press T\b/g, 'Tap the XP bar').replace(/\[T\]/g, '[tap XP bar]').replace(/Hold <span>left click<\/span> to fire/g, 'Aim at the wall: <span>auto-fire</span> shoots for you')
      .replace(/hold right mouse \(LT\)/gi, 'hold CHARGE').replace(/hold right mouse/gi, 'hold CHARGE').replace(/Hold right mouse \(LT\)/g, 'Hold CHARGE').replace(/Press F \(LB\)/g, 'Tap BARRAGE').replace(/Press R \(RB\)/g, 'Tap SHOCK').replace(/press E\b/gi, 'tap USE');
  }
  set(id, v, prop = 'textContent') { if (this.cache[id + prop] === v) return; this.cache[id + prop] = v; $(id)[prop] = v; }
  show(id, on) { const k = id + 'disp'; if (this.cache[k] === on) return; this.cache[k] = on; $(id).style.display = on ? '' : 'none'; }

  // Big callouts (the LAYER CLEARED stamp, reveal cards, banners) take turns: each starts ~0.75 s after the
  // one before so a layer collapse does not drop them all at once. Gameplay never waits on this.
  // kgap keeps two of the same kind (two banners share one element) far enough apart to both be read.
  callout(fn, gap = 750, kind = '', kgap = 0) {
    const now = performance.now(), K = this.coK || (this.coK = {});
    const at = Math.max(now, this.coAt || 0, K[kind] || 0);
    if (kind === 'stamp' && at - now > 2500) return;   // layers clearing faster than the stamps play: skip, don't queue minutes of stale callouts
    this.coAt = at + gap; if (kind) K[kind] = at + kgap;
    if (at - now < 16) fn(); else setTimeout(fn, at - now);
  }
  banner(title, sub, color) {
    if (this.G.manual) return;
    this.callout(() => this.bannerNow(title, sub, color), 800, 'ban', 2000);
  }
  bannerNow(title, sub, color) {
    const el = $('banner'); $('banT').textContent = title; $('banS').textContent = sub; $('banT').style.color = color || '';
    $('banS').textContent = this.G.touch ? this.terse(this.tt(sub || '')) : this.tt(sub);
    // a reveal card is still up: slide the banner just under it instead of printing over it
    const rv = $('reveal'); el.style.top = rv.classList.contains('on') && rv.offsetHeight ? (rv.offsetTop + rv.offsetHeight + 6) + 'px' : '';
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }
  // Toasts queue up and show one or two at a time; repeats merge into a counter instead of stacking.
  // keep toasts short: drop asides in brackets and everything after the first sentence (up to two lines)
  terse(t) {
    if (typeof t !== 'string') return t;
    let s = t.replace(/\s*\([^)]*\)/g, '').replace(/\.\s.*$/, '.').replace(/\.$/, '');
    const cap = this.G.touch ? 84 : 112; if (s.length > cap) s = s.slice(0, cap - 1).replace(/\s+\S*$/, '') + '…';
    return s;
  }
  toast(text) {
    if (this.G.manual && this.G.noRender) return;
    const t = this.terse(this.tt(text));
    for (const d of this.toastEls()) if (d._t === t) { d._n = (d._n || 1) + 1; d.innerHTML = ''; d.textContent = t; const b = document.createElement('b'); b.textContent = 'x' + d._n; d.appendChild(b); d.classList.add('x'); clearTimeout(d._k); d._k = setTimeout(() => this.toastDone(d), 2200); return; }
    const Q = this.tq || (this.tq = []);
    const i = Q.findIndex(x => x.t === t); if (i >= 0) { Q[i].n++; return; }
    Q.push({ t, n: 1 }); if (Q.length > 3) Q.shift();
    this.toastPump();
  }
  // drop queued toasts that match (e.g. a stale SACK FULL after unloading)
  toastDrop(re) { if (this.tq) this.tq = this.tq.filter(x => !re.test(x.t)); for (const d of this.toastEls()) if (re.test(d._t)) { clearTimeout(d._k); this.toastDone(d); } }
  // the HUD sits under overlays: while the shop is open toasts go to a box above it, so ORDER DONE and
  // friends are still seen
  toastBox() {
    if (!this.G.shopOpen) return $('toasts');
    let b = $('toastsTop'); if (!b) { b = document.createElement('div'); b.id = 'toastsTop'; document.body.appendChild(b); }
    return b;
  }
  toastEls() { const top = $('toastsTop'); return [...$('toasts').children, ...(top ? top.children : [])]; }
  busyCard() { return !this.G.shopOpen && ($('reveal').classList.contains('on') || !!document.querySelector('#findCard.on')); }
  toastPump() {
    const box = this.toastBox(), max = this.G.touch ? 1 : 2, Q = this.tq || [];
    // phones: one message at a time, and none while a reward card is up
    if (this.G.touch && this.busyCard() && Q.length) { clearTimeout(this.tpk); this.tpk = setTimeout(() => this.toastPump(), 600); return; }
    while (box.children.length < max && Q.length) {
      const { t, n } = Q.shift(), d = document.createElement('div'); d.className = 'toast p' + (t.length > (this.G.touch ? 40 : 56) ? ' long' : ''); d._t = t; d.textContent = t;
      if (n > 1) { const b = document.createElement('b'); b.textContent = 'x' + n; d.appendChild(b); d.classList.add('x'); }
      box.appendChild(d); d._k = setTimeout(() => this.toastDone(d), Q.length > 1 ? 1300 : 2000);
    }
  }
  toastDone(d) { d.remove(); this.toastPump(); }
  // A system just opened: a short reveal card with its icon (queued so two never overlap)
  reveal(u) {
    (this.rq || (this.rq = [])).push(u); if (this.rq.length === 1) this.revealNext();
  }
  revealNext() {
    const u = this.rq && this.rq[0]; if (!u) return;
    // hold cards while paused, in a menu, or face to face with a Warden; they wait their turn
    const G = this.G; if (G.paused || G.menuOpen || G.shopOpen || (G.layers && G.layers.boss && G.layers.boss() && G.player.pos.z < -0.5)) { clearTimeout(this.rvk); this.rvk = setTimeout(() => this.revealNext(), 700); return; }
    if (this.rvBusy) return; this.rvBusy = true;
    this.callout(() => this.revealShow(u), 850, 'rv');
  }
  revealShow(u) {
    const el = $('reveal'); el.querySelector('img').src = iconURL(u.icon) || ''; el.querySelector('b').textContent = u.name;
    const where = u.kind === 'station' ? 'New station in camp' : u.kind === 'tab' ? `Workshop > ${u.name}` : '';
    const desc = this.G.touch ? String(u.desc || '').replace(/\.\s.*$/, '.') : u.desc;   // phones: one sentence
    el.querySelector('p').textContent = where && !/Workshop|camp/.test(u.desc) ? `${desc} (${where})` : desc;
    el.querySelector('.rk').textContent = u.label || 'UNLOCKED';
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); this.G.sfx.levelup?.();
    setTimeout(() => { this.rq.shift(); this.rvBusy = false; el.classList.remove('on'); this.revealNext(); }, 4300);
  }

  goal() {
    const G = this.G, S = G.S, q = G.quest(), inCamp = G.player.pos.z > 0.5;
    // the hint always follows the active order, so tip and objective never disagree
    // stalled with a good reset available: say so before anything else
    const sgN = G.shardGain();
    if (!S.trial && G.stalled(240) && sgN >= Math.max(3, Math.ceil(S.shards * 0.4))) return `Progress is slowing. A <span>Depth Reset</span> now pays <span>${fmt(sgN)} Core shards</span>: Workshop [Tab] > Deep Core`;
    const full = S.carryN >= G.m.carry ? `<span>SACK FULL</span>: ${inCamp ? 'unload at the <span>REFINERY [E]</span>' : 'ride the <span>cart [E]</span> back to camp'}<br>` : '';
    const hints = {
      dig: S.stats.blocks + (S.stats.filler || 0) < 20 ? (inCamp ? 'Ride the <span>CART [E]</span> in front of THE BORE down to the wall' : 'Hold <span>left click</span> to fire. Your magazine holds one ball: it reloads by itself') : null,
      unloads: S.carryN > 0 ? (inCamp ? 'Unload at the <span>REFINERY [E]</span>: follow the beacon' : 'Ride the <span>cart [E]</span> back to camp to unload') : 'Walk over the glowing drops to <span>collect</span> them',
      sold: S.ware.bar + S.ware.lens + S.ware.ingot + S.ware.scrap >= 1 ? 'Sell refined goods at the <span>EXCHANGE [E]</span>: follow the beacon' : 'The refinery is working. Goods appear in the warehouse (top right)',
      ups: 'Open the <span>WORKSHOP [Tab]</span> and buy upgrades. Accuracy tightens your aim',
      reload: 'Open the <span>WORKSHOP [Tab] > Launcher</span>: Reload speed brings each ball back faster',
      magazine: '<span>WORKSHOP [Tab] > Launcher</span>: a bigger Magazine fires balls in a burst',
      drill: '<span>WORKSHOP [Tab] > Ballistics</span>: a Drill tip chews through soft dirt',
      rubber: '<span>WORKSHOP [Tab] > Ballistics</span>: a Rubber core lets every ball bounce',
      bank: 'Aim at a <span>side wall</span>: a ball that bounces into a block deals <span>Ricochet</span> damage',
      mods: '<span>Workshop [Tab] > Ball Lab</span>: unlock mods and load them. Mods cost bars from the refinery',
      research: 'Walk to the <span>RESEARCH LAB [E]</span> at the back left of camp',
      contracts: '<span>EXCHANGE [E] > Contracts</span>: finish one and claim it',
      talents: 'Press <span>[T]</span> to spend talent points',
      layer: 'Break enough of the wall to collapse it (integrity bar, top left). The <span>cart</span> follows the new wall',
      runLayer: 'Break enough of the wall to collapse it (integrity bar, top left)',
      combo: 'Keep breaking blocks quickly: the combo drops if you stop. Hold fire on a dense part of the wall',
      comboQ: 'Keep breaking blocks quickly: the combo drops if you stop',
      fusions: 'Load two mods at <span>Lv ' + G.m.fusionLvl + '</span> into slots A and B to fuse them (Ball Lab)',
      drones: '<span>Workshop [Tab] > Automation</span>: build a collector drone',
      turrets: '<span>Workshop [Tab] > Automation</span>: mount a Crawler turret',
      comp1: G.m.companions.length ? '<span>RESEARCH LAB [E] > Companions</span>: adopt or train one' : '<span>RESEARCH LAB [E] > Research</span>: research a companion in the tree first',
      resets: '<span>Workshop [Tab] > Deep Core</span>: Depth Reset for Core shards',
    };
    const h = hints[q.v], n = S.layer;
    if (isBossLayer(n)) { const W = wardenOf(n); return full + `<span>${W.name.toUpperCase()}</span>: ${W.tip}` + (h && q.v !== 'layer' ? '<br>' + h : ''); }
    if (h) return full && q.v === 'unloads' ? full.slice(0, -4) : full + h;
    if (full) return full.slice(0, -4);
    const next = Math.ceil(n / 10) * 10;
    if (S.trial) { const t = trialById(S.trial.id); const left = this.G.m.timeLimit ? ` · ${fmtTime(Math.max(0, this.G.m.timeLimit - (S.stats.time - S.trial.start)))} left` : ''; return `<span>TRIAL: ${t.name}</span> · ${t.rule}. Reach <span>layer ${S.trial.goal}</span>${left}`; }
    let g = `Break <span>layer ${n}</span>. Warden at layer ${next}`;
    const sg = this.G.shardGain(); if (sg >= 3 && sg >= 0.6 * Math.min(...PERKS.filter(p => S.perks[p.id] < p.max).map(p => perkCost(p, S.perks[p.id])), 1e9)) g += `<br>Depth Reset ready: <span>${fmt(sg)} shards</span> (Workshop, Deep Core)`;
    const eg = this.G.essenceGain(); if (eg > 0) g += `<br><span>ASCEND</span> ready: ${fmt(eg)} Void Essence (Workshop, Ascension)`;
    return g;
  }

  // A few words for the screen; the full how-to sits in the order's drawer (tap it, or [I]).
  shortHint() {
    const G = this.G, S = G.S, q = G.quest(), inCamp = G.player.pos.z > 0.5, T = G.touch;
    const sg = G.shardGain();
    if (!S.trial && G.stalled(240) && sg >= Math.max(3, Math.ceil(S.shards * 0.4))) return `Depth Reset pays <span>${fmt(sg)} shards</span>`;
    if (S.carryN >= G.m.carry) return inCamp ? '<span>Sack full</span>: unload at REFINERY' : '<span>Sack full</span>: ride the cart [E]';
    if (isBossLayer(S.layer) && G.player.pos.z < 0.5) return `<span>WARDEN</span>: ${wardenOf(S.layer).name}`;
    if (S.trial) return `<span>TRIAL</span>: reach layer ${S.trial.goal}`;
    if (inCamp && !S.carryN && S.stats.blocks > 200) { const wh = worksHint(G); if (wh) return `<span>GARDEN</span>: ${wh}`; }
    const goods = S.ware.bar + S.ware.lens + S.ware.ingot + S.ware.scrap;
    const chainIn = S.recipe[1] === 'chain' || S.recipe[0] === 'chain';
    const H = {
      dig: S.stats.blocks + (S.stats.filler || 0) < 20 ? (inCamp ? 'Ride the <span>CART</span> [E] to the wall' : T ? 'Aim at the wall: <span>auto-fire</span>' : '<span>Hold click</span> to fire') : null,
      unloads: S.carryN > 0 ? (inCamp ? 'Unload at the <span>REFINERY</span> [E]' : 'Ride the <span>cart</span> back [E]') : 'Collect the glowing drops',
      sold: goods >= 1 ? 'Sell at the <span>EXCHANGE</span> [E]' : 'The refinery is working',
      ups: 'Buy upgrades: <span>WORKSHOP</span> [Tab]',
      reload: 'Upgrade <span>Reload speed</span> [Tab]',
      magazine: 'Upgrade the <span>Magazine</span> [Tab]',
      drill: 'Fit a <span>Drill tip</span> [Tab]',
      rubber: 'Fit a <span>Rubber core</span> [Tab]',
      bank: 'Bank a shot off a <span>side wall</span>',
      mods: S.mods.chain > 0 && !chainIn ? (T ? 'Tap <span>slot B</span> to load Chain' : 'Press <span>Q</span>: Chain into slot B') : S.ware.bar < MODS.chain.unlock[1] ? (S.carryC.ore > 0 || S.queue.ore > 0 ? 'Refine ore into <span>bars</span> at camp' : 'Mine <span>ore</span>, refine it into bars') : S.credits < MODS.chain.unlock[0] ? `Earn <span>${MODS.chain.unlock[0]} credits</span>` : '<span>Ball Lab</span>: unlock Chain',
      research: 'Visit the <span>RESEARCH LAB</span> [E]',
      contracts: '<span>EXCHANGE</span> [E] › Contracts',
      talents: 'Spend talent points [T]',
      layer: 'Break the wall to <span>20%</span>',
      runLayer: 'Break the wall to <span>20%</span>',
      combo: 'Chain breaks fast: <span>combo</span>',
      comboQ: 'Chain breaks fast: <span>combo</span>',
      fusions: `Two Lv ${G.m.fusionLvl} mods <span>fuse</span>`,
      drones: 'Build a <span>drone</span>: Automation',
      turrets: 'Mount a <span>turret</span>: Automation',
      comp1: 'Lab: adopt a <span>companion</span>',
      resets: '<span>Deep Core</span>: Depth Reset',
    };
    if (H[q.v]) return H[q.v];
    { const r = readyLine(this.G); if (r && r.tier >= 2) return `<span style="color:${r.color}">${r.text}</span>`; }
    if (sg >= 3 && sg >= 0.6 * Math.min(...PERKS.filter(p => S.perks[p.id] < p.max).map(p => perkCost(p, S.perks[p.id])), 1e9)) return `Depth Reset ready: <span>${fmt(sg)} shards</span>`;
    return '';
  }
  // the hint shows when it changes, fades after a few seconds, and nudges again if you stay stuck
  hint() {
    const now = performance.now(), h = this.tt(this.shortHint()), H = this.hs || (this.hs = { t: null, at: 0 });
    if (h !== H.t) { H.t = h; H.at = now; $('hint').innerHTML = h; }
    const age = now - H.at, on = !!h && (age < 7000 || (age > 60000 && age % 60000 < 6000));
    if (this.cache.hintOn !== on) { this.cache.hintOn = on; $('hint').classList.toggle('on', on); }
  }

  update() {
    const G = this.G, S = G.S;
    // keep an open panel honest: re-render when the wallet or research moved. Never under a finger or a
    // scroll, at most ~1.4x a second (the Works tab, whose timers tick every second, every 1.5 s), and
    // renderShop only touches the DOM when the markup really changed
    if (G.shopOpen && !this.press) {
      const now = performance.now();
      if (now - (this.scrollT || 0) > 400 && now - (this.lastRender || 0) > (this.tab === 'Works' ? 1500 : 700) && (this.dirty || this.wallet() !== this.walletSig)) this.renderShop();
    }
    // HUD noise (combo chip, FRENZY, callouts, damage numbers, the station prompt) stays out of menus
    const inCamp = G.player.pos.z > 0.5, modal = G.menuOpen || !!(G.boonOpen && G.boonOpen()) || !!(G.cacheOpen && G.cacheOpen()) || $('report').classList.contains('on');
    if (this.cache.modal !== modal) { this.cache.modal = modal; document.body.classList.toggle('modal', modal); }
    if (this.cache.camp !== inCamp) { this.cache.camp = inCamp; document.body.classList.toggle('camp', inCamp); }
    const st = stratumOf(S.layer); const F = G.layers.front();
    this.set('stratum', st.name.toUpperCase());
    const sc = '#' + (st.lamp ?? 0xffb347).toString(16).padStart(6, '0'); if (this.cache.sc !== sc) { this.cache.sc = sc; $('depthP').style.setProperty('--sc', sc); }
    this.set('layer', 'L' + S.layer);
    this.set('depth', `${-layerZ(S.layer)} m deep · you: ${Math.max(0, Math.round(-G.player.pos.z))} m`);
    const boss = G.layers.boss();
    const integ = boss ? Math.round(boss.hp / boss.max * 100) : F ? Math.round(F.alive / F.total * 100) : 0;
    if (this.cache.integW !== integ) { this.cache.integW = integ; $('integ').style.width = integ + '%'; }
    this.set('integP', integ + '%');
    this.set('integT', boss ? `${wardenOf(S.layer).name.toUpperCase()}${boss.shield > 0 ? ' · SHIELDED' : ''} ${fmt(boss.hp)} / ${fmt(boss.max)}` : `Wall ${integ}% · collapses at 20%`);
    if (this.cache.boss !== !!boss) { this.cache.boss = !!boss; $('integ').classList.toggle('boss', !!boss); }
    countTo($('cr'), S.credits, fmt);   // counts up/down and pulses (anim.js)
    const full = S.carryN >= G.m.carry;
    countTo($('sack'), S.carryN, n => n >= G.m.carry ? `FULL ${n}/${G.m.carry}` : `${n}/${G.m.carry}`);
    if (this.cache.full !== full) { this.cache.full = full; $('sack').parentElement.classList.toggle('full', full); }
    // the stock drawer (tap the purse): carried goods, warehouse, relics, boons
    const C = S.carryC; this.show('carryRow', S.carryN > 0);
    if (S.carryN > 0) for (const [id, k] of [['cScrap', 'scrap'], ['cOre', 'ore'], ['cCrys', 'crystal'], ['cGold', 'gold']]) { const v = C[k] || 0; this.set(id, fmt(v)); const on = v > 0; if (this.cache[id + 'on'] !== on) { this.cache[id + 'on'] = on; $(id).style.display = $(id).previousElementSibling.style.display = on ? '' : 'none'; } }
    const q = S.queue.ore + S.queue.crystal + S.queue.gold;
    const hasW = S.ware.scrap + S.ware.bar + S.ware.lens + S.ware.ingot + q >= 1; this.show('wareRow', hasW);
    if (hasW) this.set('ware', `${ico('scrap')}${fmt(S.ware.scrap)} ${ico('bar')}${fmt(S.ware.bar)} ${ico('lens')}${fmt(S.ware.lens)} ${ico('ingot')}${fmt(S.ware.ingot)}${q >= 1 ? ` · ${fmt(q)} refining` : ''}`, 'innerHTML');
    // the full how-to lives in the order's drawer; on screen only a short hint that fades away
    this.set('goal', this.tt(this.goal()), 'innerHTML');
    this.hint();
    this.tags();
    const rec = G.balls.recipe();
    for (let i = 0; i < 3; i++) {
      const id = S.recipe[i], el = 'slot' + SLOTS[i];
      if (i === 2 && !S.slotC) { this.show(el, false); continue; }
      if (i < 2 && !id && !isUnlocked(S, 'Ball Lab')) { this.show(el, false); continue; }
      this.show(el, true);
      this.set(el, id ? `${ico(id, 32, 'big')}<br>${MODS[id].name} ${S.mods[id]}` : `empty<br><span class="small">Ball Lab</span>`, 'innerHTML');
    }
    const bk = Object.keys(S.boons || {}); this.show('boonT', bk.length > 0);
    if (bk.length) this.set('boonT', `BOONS x${Object.values(S.boons).reduce((a, b) => a + b, 0)}`);
    this.show('stockE', !(S.carryN > 0 || hasW || S.relics > 0 || bk.length));
    const cn = (S.caches.iron || 0) + (S.caches.silver || 0) + (S.caches.core || 0); this.show('cacheT', cn > 0); if (cn) this.set('cacheT', `CACHES x${cn} [C]`);
    const fl = Object.values(rec.fus);
    this.show('fusion', fl.length > 0);
    this.set('fusion', fl.length ? fl.map(f => f.name).join(' + ') : '');
    const c = G.comboN;
    this.show('combo', c >= 5 && !modal && !inCamp); this.set('comboN', 'x' + c + (c >= 10 ? `  +${Math.round((G.comboMul() - 1) * 100)}% dmg` + (c >= 100 ? ' MAX' : '') : ''));
    const pw = G.power; const act = [];
    if (pw.multi > 0) act.push(`MULTIBALL ${Math.ceil(pw.multi)}s`); if (pw.over > 0) act.push(`OVERCHARGE ${Math.ceil(pw.over)}s`);
    if (pw.rapid > 0) act.push(`RAPID ${Math.ceil(pw.rapid)}s`); if (pw.vacuum > 0) act.push('VACUUM');
    if (pw.laser > 0) act.push(`LASER SIGHT ${Math.ceil(pw.laser)}s`); if (pw.gold > 0) act.push(`GOLD FEVER ${Math.ceil(pw.gold)}s`);
    this.show('power', act.length > 0); this.set('power', act.join(' · '));
    const pr = (G.input.fire || (G.touch && G.aimBlock && G.S.settings.autofire)) && G.player.pos.z < 0 && G.S.carryN < G.m.carry ? '' : G.player.prompt;  // don't cover the wall while shooting (unless the sack is full: then the way home is the point)
    this.show('prompt', !!pr && !modal); if (pr) this.set('prompt', this.tt(pr), 'innerHTML');
    // target readout: what the crosshair is on (name, HP; a one-line explainer while the type is new)
    this.tgtT = (this.tgtT || 0) - 1;
    if (this.tgtT <= 0) {
      this.tgtT = 6; let txt = ''; G.aimKind = null;
      if (!G.menuOpen && G.player.pos.z < 0.5 && !(G.S.settings && G.S.settings.noTarget)) {
        const cam = G.camera, dir = this.tgtDir || (this.tgtDir = new Vector3()); cam.getWorldDirection(dir);
        const fz = G.fieldZ; G.fieldZ = undefined;   // look through the containment field
        const h = G.balls.sweep(cam.position, dir.multiplyScalar(60), 1, 0.03, null), blk = h && h.blk;   // a hair of radius so the ray cannot slip between blocks
        G.fieldZ = fz;
        // auto-fire (touch) wants any live block under the crosshair, or at least a look down the tunnel at the wall
        // ...but not a block of a deeper layer seen through a hole: the containment field stops every ball before it
        const reach = !!(blk && !blk.dead && (!blk.layer || blk.layer.n <= S.layer));
        G.aimHit = reach || (!blk && G.player.pos.z < -0.5 && dir.z < -0.55 * dir.length() && !!G.layers.front());
        G.aimKind = richKind(blk);   // touch aim assist slows the look over loot and Wardens
        if (reach && BLOCKS[blk.type] && (blk.type !== 'stone' || blk.hp < blk.max)) {   // plain stone needs no label until it is hurt
          const def = BLOCKS[blk.type], nm = blk.boss ? wardenOf(blk.layer.n).name : def.name, pct = Math.max(0, Math.min(100, Math.ceil(100 * blk.hp / blk.max)));
          const fresh = (S.stats.kinds[blk.type] || 0) < 15 && blk.type !== 'stone';
          txt = `<b>${nm}</b> <i style="--p:${pct}%"></i> ${pct}%${fresh && BLOCK_INFO[blk.type] ? `<br><span>${BLOCK_INFO[blk.type]}</span>` : ''}`;
        }
      }
      G.aimBlock = !!G.aimHit; G.aimHit = false;
      // auto-fire holds while the crosshair sits on a hole: say why once, so a stalled launcher never looks broken
      if (G.touch && S.settings.autofire && G.player.pos.z < -0.5 && !G.menuOpen && !G.aimBlock && G.layers.front()) { this.holeT = (this.holeT || 0) + 0.1; if (this.holeT > 2.5 && !this.holeHint) { this.holeHint = true; this.toast('Auto-fire only shoots at blocks: aim at what is left of the wall (shots into holes are lost)'); } } else this.holeT = 0;
      if (this.cache.tgt !== txt) { this.cache.tgt = txt; $('tgt').innerHTML = txt; $('tgt').style.display = txt ? '' : 'none'; }
    }
    // crosshair opens with the real spread cone
    const fov = G.camera.fov * Math.PI / 360;
    const px = Math.round(Math.tan(G.player.spreadNow() * Math.PI / 180) / Math.tan(fov) * innerHeight / 2);
    const ch = G.player.charge || 0;
    const sz = (ch > 0 ? Math.round(56 - 40 * ch) : Math.max(14, 2 * px + 10)) + 'px';
    if (this.cache.cross !== sz) { this.cache.cross = sz; $('cross').style.width = $('cross').style.height = sz; }
    const cst = (ch >= 1 ? 2 : ch > 0 ? 1 : 0) + (G.touch && S.settings.assist && G.aimKind && !ch ? 3 : 0); const idle = G.touch && S.settings.autofire && G.player.pos.z < -0.5 && !G.aimBlock && !ch && !G.input.fire;   // auto-fire is holding: a dim, dashed sight
    if (this.cache.crossC !== cst + idle * 10) { this.cache.crossC = cst + idle * 10; $('cross').className = ['', 'chg', 'chg full', 'hi'][cst] + (idle ? ' idle' : ''); }
    // magazine readout under the crosshair: one pip per ball, the reloading pip fills up
    { const P = G.player, cap = G.m.magCap || 1, a = Math.max(0, Math.min(cap, P.ammo ?? cap)), hide = modal || inCamp;
      const pips = Math.min(cap, 12), full = Math.floor(a), part = a - full;
      const key = hide ? 'h' : `${cap}|${full}|${Math.round(part * (full < 1 ? 50 : 8))}|${P.jam ? 1 : 0}`;
      if (this.cache.ammo !== key) { this.cache.ammo = key; const el = $('ammo');
        if (hide) el.style.display = 'none';
        else { el.style.display = ''; el.className = full < 1 ? 'dry' : '';
          let h = ''; for (let i = 0; i < pips; i++) { const f = cap > 12 ? Math.min(1, Math.max(0, a / cap * 12 - i)) : i < full ? 1 : i === full ? part : 0; h += `<i style="--f:${Math.round(f * 100)}%"></i>`; }
          if (cap > 12) h += `<b>${full}/${cap}</b>`;
          if (full < 1) h += `<s class="rl"${P.jam ? ' style="opacity:.35"' : ''}><u style="left:${RELOAD_SWEET[0] * 100}%;width:${(RELOAD_SWEET[1] - RELOAD_SWEET[0]) * 100}%"></u><em style="left:${part * 100}%"></em></s>`;
          el.innerHTML = h; } }
      // teach the active reload once, the first few times the bar shows up at the wall
      if (!hide && a < 1 && !S.stats.arTaught && (S.stats.shots || 0) >= 3) { S.stats.arTaught = 1; this.toast(G.touch ? 'Reloading: when the white mark on the ring hits gold, tap anywhere with either thumb. Keep aiming with the other' : 'Reloading: click again when the white mark on the ring hits gold'); }
      this.reloadRing(P, a, part, full, hide); }
    this.set('relics', S.relics ? `RELICS ${S.relics} · ${Object.keys(S.relicN).length} kinds` : '');
    this.show('relicRow', S.relics > 0);
    // XP bar, talent points, research
    const need = xpNeed(S.level), pct = Math.min(100, Math.floor(S.xp / need * 100));
    if (this.cache.xpW !== pct) { this.cache.xpW = pct; $('xpFill').style.width = pct + '%'; }
    const tp = G.talentPoints();
    const nm = (Math.floor(S.level / 5) + 1) * 5, nmT = nm % 20 === 0 ? 'core' : nm % 10 === 0 ? 'silver' : 'iron';
    this.set('xpT', `LV ${S.level}${tp > 0 ? ` · ${tp} talent pt${tp > 1 ? 's' : ''} ${G.touch ? '▸' : '[T]'}` : G.touch ? '' : ` · ${nmT} cache at ${nm}`}`);
    $('xpT').classList.toggle('hot', tp > 0);
    const R = S.research; let rs = '';
    if (R.cur) { const n = RESEARCH.find(r => r.id === R.cur); rs = `LAB ${Math.floor(100 * R.prog / n.time)}% · ${fmtTime((n.time - R.prog) / G.m.labSpeed)}`; }
    this.set('resT', rs); this.show('resT', !!rs);
    this.show('frenzy', G.frenzy > 0 && !modal && !inCamp); if (G.frenzy > 0) this.set('frenzy', `FRENZY ${G.frenzy.toFixed(1)}s`);
    const rich = F && (F.rich || F.ax); this.show('richT', !!rich);
    if (this.cache.richD !== !!rich) { this.cache.richD = !!rich; $('richDot').classList.toggle('on', !!rich); }
    if (rich) { this.set('richT', F.ax ? `ELITE · ${F.ax.name.toUpperCase()}: ${F.ax.desc}` : 'RICH VEIN: this wall is loaded'); const col = F.ax ? '#' + F.ax.color.toString(16).padStart(6, '0') : '#ffd700'; if (this.cache.richC !== col) { this.cache.richC = col; $('richT').style.color = col; $('richDot').style.background = col; } }
    const ev = G.events.cur; this.show('evT', !!ev);
    if (ev) {
      const gr = ev.id === 'gremlin' && G.events.gr;
      this.set('evN', `${EVENTS[ev.id].name} ${Math.ceil(ev.t)}s${gr ? ` · hits ${gr.hits}/8` : ''}`);
      const ew = Math.floor(100 * ev.t / ev.dur); if (this.cache.evW !== ew) { this.cache.evW = ew; $('evFill').style.width = ew + '%'; }
    }
    const oq = G.quest(), qp = questProgress(oq, S);
    this.set('qN', `ORDER ${S.quest.i + 1}`);
    // "break through to layer N" one layer away: count the wall's way to collapse, not "1/2" (a layer number reads like progress)
    const wallQ = (oq.v === 'layer' || oq.v === 'runLayer') && qp === oq.need - 1 && S.layer === qp && F && !F.boss && F.total > 0;
    const wf = wallQ ? Math.max(0, Math.min(1, (F.total - F.alive) / (F.total * (1 - G.m.collapseAt)))) : 0;
    const qn = wallQ ? `wall ${Math.floor(wf * 100)}%` : `${fmt(qp)}/${fmt(oq.need)}`;
    this.set('qS', `${oq.text.replace(/\s*\[[A-Z]\]/g, '').replace(/:.*$/, '')}${oq.need > 1 ? `<em>${qn}</em>` : ''}`, 'innerHTML');
    this.set('qR', rewardText(oq.reward, G.questCredits(oq), fmt));
    this.set('qT', oq.need > 1 ? `${oq.text} <span class="small">${qn}</span>` : oq.text, 'innerHTML');
    const qw = wallQ ? Math.floor(100 * wf) : Math.floor(100 * qp / oq.need); if (this.cache.qW !== qw) { this.cache.qW = qw; $('qFill').style.width = qw + '%'; }
    const P = G.player;
    for (const [id, key, name, lvl, cd] of [['abF', 'F', 'BARRAGE', 5, P.cdF], ['abR', 'R', 'SHOCKWAVE', 15, P.cdR]]) {
      const on = S.level >= lvl; this.show(id, on); if (!on) continue;
      const ready = !(cd > 0);
      this.set(id, `<b>[${key}]</b>${ready ? name : Math.ceil(cd) + 's'}`, 'innerHTML');
      if (this.cache[id + 'r'] !== ready) { this.cache[id + 'r'] = ready; $(id).classList.toggle('ready', ready); }
    }
    const D = S.daily;
    if (D.goal) {
      const dm = dailyMod(D.day);
      this.set('dayT', D.done ? `DAILY DONE · streak ${D.streak} · ${dm.name}: ${dm.desc}` : `DAILY · ${D.goal.text}: ${D.goal.need < 1e6 ? Math.floor(dailyProgress(S)).toLocaleString('en') + ' / ' + D.goal.need.toLocaleString('en') : fmt(dailyProgress(S)) + ' / ' + fmt(D.goal.need)} · ${dm.name}`);
      const P = S.pass; if (P && P.week) this.set('passT', P.tier >= PASS_TIERS ? `DIG PASS BONUS · ${Math.floor(P.xp)}/${PASS_XP * 3} XP` : `DIG PASS T${P.tier} · ${Math.floor(P.xp)}/${PASS_XP} XP`);
      if (this.cache.dayDone !== D.done) { this.cache.dayDone = D.done; $('dayT').classList.toggle('done', D.done); }
    }
    if (this.questFlash > 0) { $('quest').classList.remove('flash'); void $('quest').offsetWidth; $('quest').classList.add('flash'); this.questFlash = 0; }
  }

  // ---------- shared ----------
  // Floating station labels in camp: the 3D signs are unreadable at 240p, so the HUD names each
  // station and shows its live state (refinery queue + ETA, affordable upgrades, research).
  // Active reload ring around the crosshair (the bar under it is too small to read mid-fight on a
  // phone): it fills as the ball reloads, lights up and buzzes as the gold window opens, says TAP!
  // until the player has landed a handful, flashes on a perfect pull and shakes red on a jam.
  reloadRing(P, a, part, full, hide) {
    const G = this.G, S = G.S, el = $('arRing'), c = this.ring || (this.ring = { perf: P.perfects || 0, jam: false, zone: false, cls: '' });
    const now = performance.now(), pad = G.touch ? RELOAD_PAD : 0;
    if ((P.perfects || 0) !== c.perf) { c.perf = P.perfects || 0; c.perfT = now + 350; el.style.setProperty('--p', 1); }
    if (P.jam && !c.jam) { G.buzz?.([25, 40, 25]); c.jamT = now + 300; }
    c.jam = !!P.jam;
    const dry = !hide && full < 1 && a < 1;
    const zone = dry && !P.jam && part >= RELOAD_SWEET[0] - pad && part <= RELOAD_SWEET[1] + pad;
    if (zone && !c.zone) G.buzz?.(8);   // a haptic tick as the window opens
    c.zone = zone;
    let cls = '';
    if (!hide && c.perfT > now) cls = 'perf';
    else if (dry) cls = 'on' + (zone ? ' zone' : '') + (P.jam ? ' jam' : '') + ((S.stats.perfectReloads || 0) < 6 ? ' teach' : '');
    if (cls !== c.cls) { c.cls = cls; el.className = cls; if (dry && !c.zoneSet) { c.zoneSet = 1; el.style.setProperty('--a', (RELOAD_SWEET[0] - pad) + 'turn'); el.style.setProperty('--b', (RELOAD_SWEET[1] + pad) + 'turn'); } }
    if (dry) { const k = Math.round(part * 200); if (c.pk !== k) { c.pk = k; el.style.setProperty('--p', part.toFixed(3)); } }
  }
  tags() {
    const G = this.G, S = G.S, st = G.world.stations;
    if (!this.tagEls) {
      this.tagV = new Vector3(); this.tagEls = {};
      for (const k of ['workshop', 'refinery', 'exchange', 'lab', 'campCart', 'frontCart', 'supply']) { const d = document.createElement('div'); d.className = 'tag'; $('tags').appendChild(d); this.tagEls[k] = d; }
    }
    const inCamp = G.player.pos.z > 0.5, full = S.carryN >= G.m.carry, on = !G.menuOpen && (inCamp || full);
    if (this.cache.tagsOn !== on) { this.cache.tagsOn = on; $('tags').style.display = on ? '' : 'none'; }
    if (!on) return;
    this.edgeArrow(inCamp ? G.world.beaconTarget : full ? G.frontCart.position : null, inCamp);
    const now = performance.now();
    if (now - (this.tagT || 0) > 400) {
      this.tagT = now;
      const q = S.queue.ore + S.queue.crystal + S.queue.gold, rate = G.m.refine * valueScale(Math.max(1, S.maxLayer));
      const eta = q >= 1 ? Math.ceil(q / Math.max(1e-9, rate)) : 0;
      const cheap = UPGRADES.filter(u => (!u.req || u.req(S)) && S.up[u.id] < this.maxFor(u) && this.canPay([upgradeCost(u, S.up[u.id], G.m.discount)])).length;
      const goods = S.ware.bar + S.ware.lens + S.ware.ingot + S.ware.scrap;
      const r = S.research.cur && RESEARCH.find(x => x.id === S.research.cur);
      this.tagTxt = {
        workshop: ['WORKSHOP', cheap ? `${cheap} upgrade${cheap > 1 ? 's' : ''} affordable` : 'upgrades · ball lab'],
        refinery: ['REFINERY', S.carryN ? `unload ${S.carryN} items here` : q >= 1 ? `${fmt(q)} refining · ${eta >= 60 ? Math.ceil(eta / 60) + 'm' : eta + 's'}` : 'idle'],
        exchange: ['EXCHANGE', goods >= 1 ? `${fmt(goods)} goods to sell` : 'market · contracts'],
        lab: ['LAB', !G.isUnlocked('lab') ? 'locked · opens soon' : r ? `${r.name} ${Math.floor(100 * S.research.prog / r.time)}%` : 'research · companions'],
        campCart: ['CART', `ride to layer ${S.layer}`],
        frontCart: ['CART', G.touch ? 'ride back to camp [USE]' : 'ride back to camp [E]'],
        supply: ['SUPPLY DROP', 'walk up and open it'],
      };
    }
    const cam = G.camera, w = innerWidth, h = innerHeight, hot = G.world.beaconTarget;
    for (const k in this.tagEls) {
      const el = this.tagEls[k], p = k === 'frontCart' ? G.frontCart.position : k === 'supply' ? G.supply.pos : st[k];
      if (k === 'supply' && !(S.supply && S.supply.ready && G.supply.fall === 0)) { if (el.style.display !== 'none') el.style.display = 'none'; continue; }
      if ((k === 'frontCart') === inCamp) { if (el.style.display !== 'none') el.style.display = 'none'; continue; }
      const v = this.tagV.set(p.x, p.y + (k === 'campCart' || k === 'frontCart' || k === 'supply' ? 1.6 : k === 'refinery' ? 3.4 : 2.3), p.z);
      const dist = v.distanceTo(G.player.pos);
      v.project(cam);
      const vis = v.z < 1 && v.x > -0.55 && v.x < 0.62 && Math.abs(v.y) < 0.9 && dist > 1.5;   // keep clear of the HUD columns
      if (!vis) { if (el.style.display !== 'none') el.style.display = 'none'; continue; }
      if (el.style.display === 'none') el.style.display = '';
      const [t, sub] = this.tagTxt[k], html = `${t}<i>${sub}</i>`;
      if (el._h !== html) { el._h = html; el.innerHTML = html; }
      el.classList.toggle('hot', hot === p);
      el.style.left = Math.max(70, Math.min(w - 70, (v.x + 1) / 2 * w)).toFixed(0) + 'px'; el.style.top = Math.max(48, Math.min(h - 40, (1 - v.y) / 2 * h)).toFixed(0) + 'px';
      el.style.opacity = Math.max(0.6, Math.min(1, 1.5 - dist / 24)).toFixed(2);
    }
  }
  // When the place the player needs next (the beaconed station, or the cart with a full sack) is off
  // screen, an arrow on the screen edge points the way to turn, with its name.
  edgeArrow(p, inCamp) {
    const G = this.G, st = G.world.stations;
    let el = this.edgeEl; if (!el) { el = this.edgeEl = document.createElement('div'); el.id = 'edgeArrow'; $('tags').appendChild(el); }
    let side = '';
    if (p && !G.shopOpen) {
      const q = this.tagV.set(p.x, p.y + 1.2, p.z).project(G.camera);
      if (!(q.z < 1 && Math.abs(q.x) < 0.8 && Math.abs(q.y) < 1)) {
        const v = this.tagV.set(p.x, p.y + 1.2, p.z).applyMatrix4(G.camera.matrixWorldInverse);
        side = v.x > 0 ? 'r' : 'l';   // turn the short way round
      }
    }
    if (!side) { if (el.className) el.className = ''; return; }
    const name = !inCamp ? 'CART' : p === st.refinery ? 'REFINERY' : p === st.exchange ? 'EXCHANGE' : p === st.workshop ? 'WORKSHOP' : p === st.lab ? 'LAB' : 'CART';
    const html = side === 'l' ? `<b>◀</b>${name}` : `${name}<b>▶</b>`;
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    if (el.className !== 'on ' + side) el.className = 'on ' + side;
  }
  // how many Workshop upgrades the player can buy right now, in tabs they can see (the SHOP button badge)
  affordN() {
    const G = this.G, S = G.S, now = performance.now();
    if (now - (this.affT || 0) < 500) return this.affV || 0; this.affT = now;
    const open = u => u.cat === 'Launcher' || isUnlocked(S, u.cat);
    this.affV = UPGRADES.filter(u => open(u) && (!u.req || u.req(S)) && upgradeOpen(S, u.id) && S.up[u.id] < this.maxFor(u) && this.canPay([upgradeCost(u, S.up[u.id], G.m.discount)])).length;
    return this.affV;
  }
  canPay(c) { const S = this.G.S; return S.credits >= c[0] && S.ware.bar >= (c[1] || 0) && S.ware.lens >= (c[2] || 0); }
  pay(c) { const S = this.G.S; S.credits -= c[0]; S.ware.bar -= c[1] || 0; S.ware.lens -= c[2] || 0; }
  costHtml(c) {
    const S = this.G.S; const parts = [];
    parts.push(`<span class="cost ${S.credits >= c[0] ? '' : 'no'}">${ico('cr')}${fmt(c[0])}</span>`);
    if (c[1]) parts.push(`<span class="cost ${S.ware.bar >= c[1] ? '' : 'no'}">${ico('bar')}${c[1]}</span>`);
    if (c[2]) parts.push(`<span class="cost ${S.ware.lens >= c[2] ? '' : 'no'}">${ico('lens')}${c[2]}</span>`);
    return parts.join(' ');
  }
  maxFor(u) { const m = this.G.m; return u.max + (u.id === 'drone' ? m.droneMaxAdd : u.id === 'turret' ? m.turretMaxAdd : 0); }
  tabs() {
    const S = this.G.S;
    if (this.mode === 'exchange') return ['Market', ...(isUnlocked(S, 'Contracts') ? ['Contracts'] : [])];
    if (this.mode === 'lab') return ['Research', ...(isUnlocked(S, 'Companions') ? ['Companions'] : [])];
    // new players see a short tab row; the rest open as the Foreman's orders introduce them (unlocks.js)
    const vet = S.resets > 0 || S.asc.n > 0;
    const t = ['Launcher', ...['Ballistics', 'Ball Lab', 'Suit', 'Automation', 'Talents'].filter(x => isUnlocked(S, x))];
    if (isUnlocked(S, 'Works')) t.push('Works');
    t.push(...lootTabs(S));   // Gear, Collection, Boosts open as each is first met (items.js)
    if (S.relics > 0) t.push('Relics');
    if (vet || S.ach.length > 0) t.push('Milestones');
    if (S.deepest >= PRESTIGE_MIN_LAYER || S.resets > 0) t.push('Deep Core');
    if (S.deepest >= 40 || S.asc.n > 0) t.push('Ascension');
    if (S.asc.n > 0 || S.breach.n > 0) t.push('Core Breach');
    if (S.legacy.total > 0) t.push('Monument');
    if (vet || S.deepest >= 3) t.push('Dig Pass');
    if (vet || S.stats.blocks >= 150) t.push('Codex');
    return t;
  }
  open(mode) {
    this.mode = mode; const tabs = this.tabs();
    if (!tabs.includes(this.tab)) this.tab = tabs[0];
    this.set('shopTitle', mode === 'exchange' ? 'EXCHANGE' : mode === 'lab' ? 'RESEARCH LAB' : 'WORKSHOP');
    this.set('bClose', this.G.touch ? 'Close' : mode === 'workshop' ? 'Close (Tab)' : 'Close (E)');
    this.renderShop();
    $('shopBody').scrollTop = 0;
  }

  renderShop() {
    const S = this.G.S;
    let wh = `<span title="Credits">${ico('cr', 16)}<b>${fmt(S.credits)}</b></span><span title="Iron bars">${ico('bar', 16)}<b>${fmt(S.ware.bar)}</b></span><span title="Lenses">${ico('lens', 16)}<b>${fmt(S.ware.lens)}</b></span><span title="Gold ingots">${ico('ingot', 16)}<b>${fmt(S.ware.ingot)}</b></span>${S.ware.scrap >= 1 ? `<span title="Scrap">${ico('scrap', 16)}<b>${fmt(S.ware.scrap)}</b></span>` : ''}${S.shards || S.resets ? `<span title="Core shards">${ico('shards', 16)}<b>${fmt(S.shards)}</b></span>` : ''}`;
    // goods waiting: sell them right here instead of walking to the Exchange
    const goods = S.ware.bar + S.ware.lens + S.ware.ingot + S.ware.scrap;
    if (goods >= 1 && S.up.autosell <= 0) wh += `<button class="wsell" data-act="sellall">Sell goods</button>`;
    // only touch the DOM where something changed: a live refresh must not reset scroll or swap nodes
    if (this.walletH !== wh || !$('wallet').firstChild) { this.walletH = wh; $('wallet').innerHTML = wh; }
    seen(S, this.tab);
    const th = this.tabs().map(t => `<button data-tab="${t}" class="${t === this.tab ? 'on' : ''}">${t}${isNew(S, t) ? '<em class="new">NEW</em>' : ''}</button>`).join('');
    if (this.tabsH !== th || !$('tabs').firstChild) { this.tabsH = th; $('tabs').innerHTML = th; }
    // (after layout: on open the panel is still hidden while this runs)
    const into = this.tabShown !== this.tab + this.mode; this.tabShown = this.tab + this.mode;
    requestAnimationFrame(() => { if (into) this.tabIntoView(); this.tabHints(); });
    const fn = { 'Ball Lab': this.lab, 'Deep Core': this.core, Codex: this.codex, Market: this.market, Contracts: this.contracts, Talents: this.talents, Relics: this.relics, Milestones: this.milestones, Research: this.research, Companions: this.companions, Ascension: this.ascension, 'Core Breach': () => breachTab(this.G, this), Works: () => worksTab(this.G, this), Monument: () => legacyTab(this.G), 'Dig Pass': this.passTab, Gear: () => lootTab(this.G, 'Gear'), Collection: () => lootTab(this.G, 'Collection'), Boosts: () => lootTab(this.G, 'Boosts') }[this.tab] || this.upgrades;
    const body = $('shopBody'), html = fn.call(this);
    if (html !== this.bodyH || !body.firstChild) { this.bodyH = html; const sc = body.scrollTop; body.innerHTML = html; if (this.G.touch) this.fold(body); body.scrollTop = this.toTop ? 0 : sc; this.renders = (this.renders || 0) + 1; }
    this.dirty = false; this.toTop = false; this.walletSig = this.wallet(); this.lastRender = performance.now();
    // a prestige button just asked for confirmation: bring its card (buttons on top) into view
    if (this.wantConfirm) { this.wantConfirm = false; const c = body.querySelector('.pconfirm'); if (c) { let y = 0, e = c; while (e && e !== body) { y += e.offsetTop; e = e.offsetParent; } if (e === body && (y < body.scrollTop || y + Math.min(c.offsetHeight, body.clientHeight - 16) > body.scrollTop + body.clientHeight)) body.scrollTop = Math.max(0, y - 8); } }
  }
  // the tab strip scrolls sideways on phones: fade + arrow on the side that has more tabs
  tabHints() {
    const t = $('tabs'), w = $('tabw'); if (!t || !w) return;
    const l = t.scrollLeft > 4, r = t.scrollLeft + t.clientWidth < t.scrollWidth - 4;
    if (w.classList.contains('l') !== l) w.classList.toggle('l', l);
    if (w.classList.contains('r') !== r) w.classList.toggle('r', r);
  }
  tabIntoView() {
    const t = $('tabs'), b = t && t.querySelector('button.on'); if (!b || t.scrollWidth <= t.clientWidth) return;
    const x = b.offsetLeft - t.offsetLeft, want = x - (t.clientWidth - b.offsetWidth) / 2;
    t.scrollLeft = Math.max(0, Math.min(t.scrollWidth - t.clientWidth, want));
  }
  // phones: each headed section folds away, long explanations hide behind an (i) chip,
  // and terse cards remember which ones were opened for details
  fold(body) {
    let cur = null, n = 0;
    for (const el of [...body.children]) {
      if (el.matches('h2,h3.sech')) {
        const key = this.tab + ':' + el.textContent.replace(/[^A-Za-z' ]+/g, ' ').trim().slice(0, 28);
        cur = document.createElement('details'); cur.className = 'sec'; cur.dataset.sec = key; cur.open = key in this.secOpen ? !!this.secOpen[key] : el.dataset.open === '1' || !body.querySelector('details.sec');   // the first section starts open
        const sm = document.createElement('summary'); el.replaceWith(cur); el.removeAttribute('style'); sm.appendChild(el); cur.appendChild(sm);
        continue;
      }
      if (el.matches('p.small') && el.textContent.length > 50) {
        const key = 'i:' + this.tab + ':' + (n++), d = document.createElement('details'); d.className = 'inf'; d.dataset.sec = key; d.open = !!this.secOpen[key];
        d.innerHTML = '<summary><b>i</b>About this</summary>'; el.replaceWith(d); d.appendChild(el); if (cur) cur.appendChild(d);
        continue;
      }
      if (cur) cur.appendChild(el);
    }
    for (const c of body.querySelectorAll('.up.tcard[data-k]')) if (this.openCards.has(c.dataset.k)) c.classList.add('open');
  }
  wallet() { const S = this.G.S; return [Math.floor(S.credits), Math.floor(S.ware.bar), Math.floor(S.ware.lens), Math.floor(S.ware.ingot), S.shards, S.research.cur, Math.floor(S.research.prog), lootWallet(S), this.tab === 'Works' ? Math.floor(performance.now() / 1000) : 0].join('|'); }

  upgrades() {
    const S = this.G.S; const disc = this.G.m.discount;
    let pre = '';
    if (this.tab === 'Automation' && this.G.m.foreman) {
      pre = `<div class="up" style="margin-bottom:10px"><div class="t"><span>FOREMAN</span><span class="small">${S.foreman.on ? 'working' : 'idle'}</span></div><div class="d">Every 3 seconds, buys the cheapest upgrades in the chosen tab (up to 25 at a time).</div><div class="c"><button data-act="foreman">${S.foreman.on ? 'Stop' : 'Start'}</button>${['Launcher', 'Ballistics', 'Suit', 'Automation', 'All'].map(t => `<button data-act="ftab" data-id="${t}" ${S.foreman.tab === t ? 'disabled' : ''}>${t}</button>`).join('')}</div></div>`;
    }
    if (this.tab === 'Automation') pre += chipsHtml(this.G, this);
    const inTab = UPGRADES.filter(u => u.cat === this.tab && (!u.req || u.req(S))), hidden = inTab.filter(u => !upgradeOpen(S, u.id)).length;
    // the card the current Foreman order asks for wears the order's colour, so a new player buys the right thing
    const q = this.G.quest(), goal = { reload: 'rate', magazine: 'balls', drill: 'drill', rubber: 'rubber' }[q.v], goalOn = goal && (S.up[goal] || 0) < q.need;
    return pre + '<div class="grid">' + inTab.filter(u => upgradeOpen(S, u.id)).sort((a, b) => (S.up[a.id] >= this.maxFor(a)) - (S.up[b.id] >= this.maxFor(b))).map(u => {
      const l = S.up[u.id];
      const max = l >= this.maxFor(u); const c = [upgradeCost(u, l, disc)];
      const can = !max && this.canPay(c), mx = this.maxFor(u), pct = Math.round(100 * l / mx);
      const btn = max ? '<span class="small">MAX LEVEL</span>' : `<button class="buy" data-act="up" data-id="${u.id}" ${can ? '' : 'disabled'}>${this.costHtml(c)}</button><button class="mx" data-act="upmax" data-id="${u.id}" ${can ? '' : 'disabled'} title="Buy as many levels as you can afford">MAX</button>`;
      const now = this.tt(u.desc(l)), nxt = max ? '' : this.tt(u.desc(l + 1));
      return `<div class="up uc tcard ${can ? 'can' : ''} ${max ? 'maxd' : ''}${goalOn && u.id === goal ? ' goal' : ''}" data-k="u:${u.id}"><div class="t"><span>${u.name}${goalOn && u.id === goal ? '<em class="ord">ORDER</em>' : ''}</span><span class="lv">${l}/${mx}</span></div><div class="pip"><i style="width:${pct}%"></i></div><div class="d">${now}${nxt ? `<span class="nx">next: ${nxt}</span>` : ''}${u.id === 'dmg' && S.deepest >= 5 ? `<span class="nx">real hit with every bonus: <b>${fmt(this.G.m.dmg)}</b></span>` : ''}</div><div class="c">${btn}</div></div>`;
    }).join('') + (hidden ? `<div class="up uc lockd"><div class="t"><span>${hidden} more</span><span class="lv">locked</span></div><div class="d">New upgrades arrive as you dig deeper.</div></div>` : '') + '</div>';
  }

  lab() {
    const S = this.G.S;
    const slots = S.slotC ? 3 : 2;
    let html = `<p class="small" style="margin:0 0 8px">Load mods into slots. Two matching mods at Lv ${this.G.m.fusionLvl}+ fuse into a named ball.${S.slotC ? ' Three slots can run up to three fusions at once.' : ''}</p>`;
    const fusNow = fusionsOf(S.slotC ? S.recipe : S.recipe.slice(0, 2), S.mods, this.G.m.fusionLvl);
    html += `<div class="loadout">${SLOTS.slice(0, slots).map((sl, i) => { const id = S.recipe[i]; return `<div class="ls ${id ? 'on' : ''}"><b>SLOT ${sl}</b>${id ? `<i class="sw" style="background:#${MODS[id].color.toString(16).padStart(6, '0')}"></i>${MODS[id].name} Lv ${S.mods[id]}${S.mods[id] < this.G.m.fusionLvl ? ` <span class="small">(fuses at ${this.G.m.fusionLvl})</span>` : ''}` : '<span class="small">empty: pick a mod below</span>'}</div>`; }).join('')}<div class="ls fz"><b>FUSION</b>${fusNow.length ? fusNow.map(f => f.name).join(' + ') : '<span class="small">none yet</span>'}</div></div>`;
    html += `<div class="presets"><span class="small">LOADOUTS</span>${[0, 1, 2].map(i => { const p = S.presets[i]; const nm = p ? p.filter(Boolean).map(id => MODS[id].name).join('+') || 'empty' : 'empty'; return `<span class="pr"><button data-act="pload" data-id="${i}" ${p ? '' : 'disabled'} title="${nm}">${i + 1}: ${nm}</button><button data-act="psave" data-id="${i}" title="Save the current slots here">save</button></span>`; }).join('')}</div>`;
    if (!S.slotC && Object.values(S.mods).filter(v => v > 0).length >= 3) html += `<div class="up" style="margin-bottom:10px"><div class="t"><span>Slot C</span><span class="small">locked</span></div><div class="d">A third mod slot. Three mods can make up to three fusions.</div><div class="c"><button data-act="slotC" ${this.canPay(SLOT_C_COST) ? '' : 'disabled'}>Unlock</button> ${this.costHtml(SLOT_C_COST)}</div></div>`;
    html += '<div class="grid">' + Object.keys(MODS).map(id => {
      const m = MODS[id], l = S.mods[id];
      let btn;
      if (l === 0) { const c = m.unlock; btn = `<button data-act="unlock" data-id="${id}" ${this.canPay(c) ? '' : 'disabled'}>Unlock</button><div class="cl">${this.costHtml(c)}</div>`; }
      else if (l >= MOD_MAX + this.G.m.modMaxAdd) btn = '<span class="small">MAX LEVEL</span>';
      else { const c = modCost(id, l); btn = `<button data-act="mod" data-id="${id}" ${this.canPay(c) ? '' : 'disabled'}>Upgrade</button><div class="cl">${this.costHtml(c)}</div>`; }
      const eq = l > 0 ? '<span class="small">Slot</span>' + SLOTS.slice(0, slots).map((s, i) => `<button data-act="slot${i}" data-id="${id}" ${S.recipe[i] === id ? 'disabled class="in"' : ''}>${S.recipe[i] === id ? 'in ' + s : s}</button>`).join('') : '';
      const sw = `<i class="sw" style="background:#${m.color.toString(16).padStart(6, '0')}"></i>`;
      return `<div class="up tcard ${S.recipe.slice(0, slots).includes(id) ? 'act' : ''}" data-k="m:${id}"><div class="t"><span>${ico(id, 32) || sw}${m.name}</span><span class="small">${l ? 'Lv ' + l + '/' + (MOD_MAX + this.G.m.modMaxAdd) : 'locked'}</span></div><div class="d">${m.desc(Math.max(1, l))}</div><div class="c">${btn}</div><div class="c">${eq}</div></div>`;
    }).join('') + '</div>';
    const FL = this.G.m.fusionLvl; const active = fusionsOf(S.slotC ? S.recipe : S.recipe.slice(0, 2), S.mods, FL).map(f => f.id);
    html += `<h2 style="font-size:26px;margin:16px 0 6px">FUSIONS ${S.fusionsSeen.length}/${FUSIONS.length}</h2><div class="grid">` + FUSIONS.map(f => {
      const seen = S.fusionsSeen.includes(f.id), on = active.includes(f.id);
      const req = `${MODS[f.a].name} ${Math.min(S.mods[f.a], FL)}/${FL} + ${seen ? MODS[f.b].name + ' ' + Math.min(S.mods[f.b], FL) + '/' + FL : '???'}`;
      return `<div class="up ${on ? 'act' : ''}"><div class="t"><span>${seen ? f.name : '???'}</span><span class="small">${on ? 'ACTIVE' : ''}</span></div><div class="d">${req}${seen ? '<br>' + f.desc : ''}</div></div>`;
    }).join('') + '</div>';
    html += this.trailsHtml();
    return html;
  }

  trailsHtml() {
    const S = this.G.S, C = new Color(), fake = { col: new Color(this.G.balls.colorFor(Object.fromEntries(S.recipe.filter(Boolean).map(x => [x, 1])), {})) };
    const hex = c => '#' + c.getHexString();
    const own = trailsOwned(S);
    return `<h2 style="font-size:26px;margin:16px 0 6px">BALL TRAILS ${own.length}/${TRAILS.length}</h2><p class="small" style="margin:0 0 8px">Cosmetic only. Unlock trails through long-term milestones.</p><div class="trails">` + TRAILS.map(t => {
      const has = own.includes(t.id), on = S.trail === t.id;
      const stops = [0, 0.25, 0.5, 0.75, 1].map(k => { t.col(C, 1, Math.round(k * (t.len - 1)), fake, k * 0.7); return hex(C); }).join(',');
      return `<button class="trl ${on ? 'in' : ''}" data-act="trail" data-id="${t.id}" ${has && !on ? '' : 'disabled'} title="${has ? t.name : 'Locked: ' + t.desc}"><i style="background:${has ? `linear-gradient(90deg,${stops})` : '#2a241c'}"></i><b>${has ? t.name : '???'}</b><span class="small">${on ? 'EQUIPPED' : has ? t.desc : t.desc}</span></button>`;
    }).join('') + '</div>';
  }

  // what a shard haul would buy if all of it went into Core Might
  shardPreview(n) {
    const S = this.G.S, p = PERKS[0]; let l = S.perks[p.id], left = n + S.shards;
    while (l < p.max && perkCost(p, l) <= left) { left -= perkCost(p, l); l++; }
    return l > S.perks[p.id] ? `enough for ${p.name} ${S.perks[p.id]}→${l}: ${p.desc(l)}` : `${p.name} next costs ${perkCost(p, l)}`;
  }
  core() {
    const S = this.G.S; const gain = this.G.shardGain();
    const conf = this.confirmReset && gain > 0;
    let html = ladder(this.G) + autoControls(this.G, 1) + `<div class="up" style="margin-bottom:12px"><div class="t"><span>DEPTH RESET</span><span class="small">deepest this run: layer ${S.maxLayer}</span></div>
      <div class="d">Seal the Bore and start again from layer 1, stronger.<br>
      ${conf ? '' : keepLose(1) + '<br>'}
      Reset now for <b style="color:var(--acc)">${fmt(gain)}</b> shard${gain === 1 ? '' : 's'}${gain > 0 ? ` (${this.shardPreview(gain)})` : ''}. <span class="small kb">Shards = ((deepest - 10) / 2)^1.3 + 2 per Warden this run.</span></div>
      ${conf ? confirmCard(this.G, 1, gain, confirmBtns(this.G, 1, 'reset', 'Depth Reset')) : `<div class="c"><button class="go" data-act="reset" ${gain > 0 ? '' : 'disabled'}>${gain > 0 ? 'Depth Reset' : `Reach layer ${PRESTIGE_MIN_LAYER}`}</button></div>`}</div>`;
    if (S.resets >= PRESSURE_UNLOCK) {
      const nx = S.pressureNext, b = pressureBonus(nx), cur = pressureBonus(S.pressure);
      html += `<h2 style="font-size:26px;margin:4px 0 6px">PRESSURE <span class="small">next run: +${Math.round(b * 100)}% shards${cur ? ` · this run: +${Math.round(cur * 100)}%` : ''}</span></h2><p class="small" style="margin:0 0 8px">Make your next run harder to earn more Core shards from it. Applies from the next Depth Reset (not during Trials).</p><div class="grid" style="margin-bottom:14px">` + PRESSURES.map(p => {
        const r = nx[p.id] || 0, now = (S.pressure || {})[p.id] || 0;
        return `<div class="up ${r ? 'act' : ''}"><div class="t"><span>${p.name}</span><span class="small">${r}/${p.max} · +${Math.round(p.bonus * 100)}% each</span></div><div class="d">${p.desc(Math.max(1, r))}${now ? ` <span class="small">(active: rank ${now})</span>` : ''}</div><div class="c"><button data-act="pdn" data-id="${p.id}" ${r ? '' : 'disabled'}>-</button><button data-act="pup" data-id="${p.id}" ${r < p.max ? '' : 'disabled'}>+</button></div></div>`;
      }).join('') + '</div>';
    }
    if (S.resets > 0 || S.trial) {
      html += `<h2 style="font-size:26px;margin:4px 0 6px">TRIALS ${S.trialsDone.length}/${TRIALS.length}</h2><p class="small" style="margin:0 0 8px">A Trial starts a new run under a rule (this also Depth Resets for any shards you've earned). Reach the goal layer to win its reward forever.</p><div class="grid" style="margin-bottom:14px">` + TRIALS.map(t => {
        const done = S.trialsDone.includes(t.id), on = S.trial && S.trial.id === t.id;
        const btn = on ? '<span class="small">ACTIVE</span>' : S.trial ? '' : `<button data-act="trial" data-id="${t.id}">${this.confirmTrial === t.id ? (this.G.touch ? 'Tap' : 'Click') + ' again to start' : done ? 'Replay' : 'Start'}</button>`;
        return `<div class="up ${done ? 'act' : ''}"><div class="t"><span>${t.name}</span><span class="small">${done ? 'WON' : 'layer ' + t.goal}</span></div><div class="d">${t.rule}<br>Reward: ${t.reward}</div><div class="c">${btn}</div></div>`;
      }).join('') + '</div>';
    }
    html += `<h2 style="font-size:26px;margin:4px 0 6px">CORE PERKS <span class="small">${fmt(S.shards)} shards</span></h2><div class="grid">` + PERKS.map(p => {
      const l = S.perks[p.id], max = l >= p.max, c = perkCost(p, l);
      const btn = max ? '<span class="small">MAX LEVEL</span>' : `<button data-act="perk" data-id="${p.id}" ${S.shards >= c ? '' : 'disabled'}>Buy</button> <span class="cost ${S.shards >= c ? '' : 'no'}">${fmt(c)} shard${c === 1 ? '' : 's'}</span>`;
      return `<div class="up tcard" data-k="p:${p.id}"><div class="t"><span>${p.name}</span><span class="small">Lv ${l}/${p.max}</span></div><div class="d">Now: ${p.desc(l)}${max ? '' : `<br>Next: ${p.desc(l + 1)}`}</div><div class="c">${btn}</div></div>`;
    }).join('') + '</div>';
    return html;
  }

  passTab() {
    const G = this.G, S = G.S, P = S.pass, now = Math.min(PASS_TIERS, P.tier + 1);
    const left = weekEndsIn(), d = Math.floor(left / 86400), h = Math.floor(left % 86400 / 3600);
    let html = `<p class="small" style="margin:0 0 8px">A new 30-tier pass every Monday. Every tier pays Iron, Silver or Core Caches (every 5th tier a Core), and tier 30 adds shards: ${G.touch ? 'tap <b>CACHE</b>' : 'press <b>C</b>'} to open caches. Resets in ${d}d ${h}h.</p>`;
    html += `<div class="pbar"><b>TIER ${P.tier}/${PASS_TIERS}</b><i><u style="width:${P.tier >= PASS_TIERS ? P.xp / 4.5 : P.xp / 1.5}%"></u></i><span>${P.tier >= PASS_TIERS ? `bonus ${P.bonus || 0} · ${Math.floor(P.xp)}/${PASS_XP * 3} XP to the next Silver Cache` : Math.floor(P.xp) + '/150 XP'}</span></div>`;
    html += `<p class="small" style="margin:6px 0 10px">Pass XP: ${PASS_SRC_TEXT.map(([t, k]) => `${t} +${PASS_GAIN[k]}`).join(' · ')}</p><div class="ptrack">`;
    for (let t = 1; t <= PASS_TIERS; t++) { const r = passReward(t), got = t <= P.tier, big = r.core; html += `<div class="pt ${got ? 'got' : ''} ${t === now && !got ? 'now' : ''} ${big ? 'big' : ''}"><b>${t}</b><span>${ico(r.core ? 'cache_core' : r.silver ? 'cache_silver' : 'cache_iron', 16)} ${r.text}</span>${got ? '<em>✓</em>' : ''}</div>`; }
    return html + '</div>';
  }

  codex() {
    const S = this.G.S, st = S.stats;
    const rows = [['Blocks broken', fmt(st.blocks)], ['Credits earned', fmt(st.earned)], ['Shots fired', fmt(st.shots)], ['Best combo', 'x' + st.bestCombo],
      ['Deepest layer ever', S.deepest], ['Depth resets', S.resets], ['Relics', S.relics], ['Time played', Math.floor(st.time / 60) + ' min'], ['Caroms', fmt(st.caroms || 0)], ['Slugs fired', fmt(st.slugs || 0)], ['Caches opened', fmt(st.caches || 0)], ['Expeditions', fmt(st.expeditions || 0)]];
    let html = '';
    if (S.journal && S.journal.length) html += `<h2 style="font-size:26px;margin:0 0 6px">FOREMAN'S JOURNAL <span class="small">${S.journal.length}/${JOURNAL.length} pages</span></h2><div class="grid" style="margin-bottom:14px">` + JOURNAL.map(j => S.journal.includes(j.id) ? `<div class="up"><div class="t"><span>${j.title}</span></div><div class="d">${j.text}</div></div>` : `<div class="up"><div class="t"><span>???</span></div><div class="d small">${j.at === 'warden' ? `Kill the Warden at layer ${j.n}` : j.at === 'ascend' ? 'Ascend' : `Reach layer ${j.n}`}</div></div>`).join('') + '</div>';
    const src = Object.entries(this.G.dmgSrc).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]); const tot = src.reduce((a, e) => a + e[1], 0);
    if (tot > 0) html += `<h2 style="font-size:24px;margin:0 0 6px">DAMAGE SOURCES <span class="small">last minute or so</span></h2><div class="dmeter">` + src.map(([k, v]) => `<span>${k}</span><i><b style="width:${(100 * v / src[0][1]).toFixed(1)}%"></b></i><span>${Math.round(100 * v / tot)}%</span>`).join('') + '</div>';
    html += '<div class="grid">' + rows.map(([a, b]) => `<div class="up"><div class="t"><span>${a}</span><span>${b}</span></div></div>`).join('') + '</div>';
    html += `<h2 style="font-size:26px;margin:16px 0 6px">BLOCKS <span class="small">mastery ${this.G.m.mastery} ranks: +${this.G.m.mastery}% damage and value</span></h2><div class="grid">` + Object.keys(BLOCKS).map(k => {
      const n = st.kinds[k] || 0; const known = n > 0, mr = k === 'warden' ? 0 : masteryOf(n), nx = MASTERY_AT[mr];
      return `<div class="up"><div class="t"><span>${known ? BLOCKS[k].name : '???'} <span style="color:#ffd25a">${'★'.repeat(mr)}<span style="color:#4a3f30">${k === 'warden' ? '' : '★'.repeat(4 - mr)}</span></span></span><span class="small">${fmt(n)}${nx && k !== 'warden' ? ' / ' + fmt(nx) : ''}</span></div><div class="d">${known ? (BLOCK_INFO[k] || 'Plain rock. Drops scrap.') : 'Not found yet'}</div></div>`;
    }).join('') + '</div>';
    if (S.wardens > 0 || (st.elites || 0) > 0) {
      html += `<h2 style="font-size:26px;margin:16px 0 6px">ELITE WALLS <span class="small">${st.elites || 0} broken</span></h2><div class="grid">` + Object.values(AFFIXES).map(a => `<div class="up"><div class="t"><span style="color:#${a.color.toString(16).padStart(6, '0')}">${a.name}</span></div><div class="d">${a.desc}</div></div>`).join('') + '</div>';
      html += `<h2 style="font-size:26px;margin:16px 0 6px">WARDEN BOONS <span class="small">this run: ${Object.values(S.boons || {}).reduce((a, b) => a + b, 0)} stacks</span></h2><div class="grid">` + BOONS.map(b => { const s = (S.boons || {})[b.id] || 0, R = BOON_RARITY[b.rarity]; return `<div class="up ${s ? 'act' : ''}"><div class="t"><span style="color:${R.color}">${b.name}</span><span class="small">${s ? s + '/' + b.max : R.label.toLowerCase()}</span></div><div class="d">${b.desc(Math.max(1, s))}</div></div>`; }).join('') + '</div>';
    }
    return html;
  }

  market() {
    const S = this.G.S;
    let html = '<p class="small" style="margin:0 0 8px">Prices drift. Dumping a lot at once dents the price; it recovers over time.</p><div class="grid">';
    html += GOODS.map(g => {
      const n = Math.floor(S.ware[g]), p = priceOf(this.G, g), m = S.market[g], tr = S.trend[g];
      const arrow = tr > 0.01 ? 'rising' : tr < -0.01 ? 'falling' : 'steady';
      return `<div class="up"><div class="t"><span>${GOOD_NAME[g]}</span><span class="${tr > 0.01 ? 'up1' : tr < -0.01 ? 'dn1' : 'st1'}">${arrow} x${m.toFixed(2)}</span></div><div class="d">${fmt(n)} in stock · ${p.toFixed(1)} cr each<br>Worth ${fmt(n * p)} cr now</div><div class="c"><button data-act="sell" data-id="${g}" ${n > 0 ? '' : 'disabled'}>Sell all</button></div></div>`;
    }).join('') + '</div>';
    html += `<div class="c" style="margin-top:12px"><button class="go" data-act="sellall">Sell everything</button>  <label class="small rsv"><input type="checkbox" data-act="reserve" ${S.keepReserve !== false ? 'checked' : ''}> keep a crafting reserve (bars, lenses${this.G.works.unlocked() ? ", plus the Fabricator's next parts" : ""})</label></div>`;
    // one flat section (open by default): the kinds are plain sub-headings, not nested folds
    if (this.G.works.unlocked() && Object.keys(S.works.seen).length) html += `<h3 class="sech" data-open="1">Works goods</h3>` + worksStores(this.G, this).replace(/<h3 class="sech">/g, '<h4 class="wk-sub">').replace(/<\/h3>/g, '</h4>');
    return html;
  }

  contracts() {
    const S = this.G.S;
    return '<p class="small" style="margin:0 0 8px">Contracts pay on top of normal sales. A new one arrives when you claim.</p><div class="grid">' + S.contracts.map((c, i) => {
      const have = c.k === 'deliver' ? Math.min(Math.floor(S.ware[c.t]), c.need) : Math.min(c.have, c.need);
      const ready = c.k === 'deliver' ? S.ware[c.t] >= c.need : c.done;
      return `<div class="up ${ready ? 'act' : ''}"><div class="t"><span>${c.text}</span></div><div class="d">${have}/${c.need}<br>Reward: ${fmt(c.reward)} cr${c.lens ? ` + ${c.lens} lenses` : ''}</div><div class="c"><button data-act="claim" data-id="${i}" ${ready ? '' : 'disabled'}>${c.k === 'deliver' ? 'Deliver' : 'Claim'}</button></div></div>`;
    }).join('') + '</div>';
  }

  // costs as [credits, bars, lenses, ingots]
  canPay4(c) { const S = this.G.S; return S.credits >= c[0] && S.ware.bar >= c[1] && S.ware.lens >= c[2] && S.ware.ingot >= (c[3] || 0); }
  pay4(c) { const S = this.G.S; S.credits -= c[0]; S.ware.bar -= c[1]; S.ware.lens -= c[2]; S.ware.ingot -= c[3] || 0; }
  // compact cost for small tree nodes: credits, bars, lenses, ingots, each part red when you can't cover it
  miniCost(c) {
    const S = this.G.S, have = [S.credits, S.ware.bar, S.ware.lens, S.ware.ingot], sym = ['cr', 'bar', 'lens', 'ingot'];
    return c.map((v, i) => v ? `<span style="color:${have[i] >= v ? '#8fe07a' : '#d06a5a'}">${ico(sym[i], 16)}${fmt(v)}</span>` : '').filter(Boolean).join('');
  }
  costHtml4(c) {
    const S = this.G.S, have = [S.credits, S.ware.bar, S.ware.lens, S.ware.ingot], name = ['cr', 'bar', 'lens', 'ingot'];
    return c.map((v, i) => v ? `<span class="cost ${have[i] >= v ? '' : 'no'}">${ico(name[i])}${fmt(v)}</span>` : '').filter(Boolean).join(' ');
  }

  talents() {
    const G = this.G, S = G.S, tp = G.talentPoints();
    let html = `<div class="top" style="margin-bottom:8px"><span><b style="color:var(--acc);font-size:26px">${tp}</b> talent point${tp === 1 ? '' : 's'} · level ${S.level} · 1 point per level${G.m.talentBonus ? ', +1 every 5 levels' : ''}. Talents reset with a Depth Reset.</span><span><button data-act="respec" ${S.credits >= respecCost(S) ? '' : 'disabled'}>Respec</button> <span class="cost">${fmt(respecCost(S))} cr</span></span></div>`;
    html += '<div class="trees">' + TREES.map(tr => {
      const spent = treeSpent(S, tr.id);
      const rows = [0, 1, 2, 3, 4].map(tier => {
        const open = spent >= tierNeed(tier);
        const cells = TALENTS.filter(t => t.tree === tr.id && t.tier === tier).map(t => {
          const r = S.talents[t.id] || 0, can = open && r < t.max && tp > 0;
          return `<button class="tal ${r ? 'on' : ''} ${tier === 4 ? 'cap' : ''}" data-act="tal" data-id="${t.id}" ${can ? '' : 'disabled'} title="${t.desc(Math.max(1, r))}"><b>${t.name}</b><span class="small">${r}/${t.max}</span><span class="td">${t.desc(Math.max(1, r))}</span></button>`;
        }).join('');
        return `<div class="trow ${open ? '' : 'lock'}">${tier ? `<span class="tn">${tierNeed(tier)} pts</span>` : ''}${cells}</div>`;
      }).join('');
      return `<div class="tree" style="--tc:${tr.color}"><div class="th"><b>${tr.name}</b><span class="small">${spent} pts · ${tr.blurb}</span></div>${rows}</div>`;
    }).join('') + '</div>';
    return html;
  }

  ascension() {
    const G = this.G, S = G.S, A = S.asc, gain = G.essenceGain();
    const conf = this.confirmAsc && gain > 0;
    let html = ladder(G) + autoControls(G, 2) + `<div class="up" style="margin-bottom:10px;border-color:#b98aff"><div class="t"><span style="color:#d6b8ff">ASCENSION ${A.n ? '· ' + A.n + ' done' : ''}</span><span class="small">${fmt(A.essence)} Void Essence</span></div>
      <div class="d">Do ${ascResetsNeed(S)} Depth Reset${ascResetsNeed(S) > 1 ? 's' : ''}, then break layer ${ASC_MIN_LAYER} in one run, and reforge the Bore.${ascResetsLeft(S) ? ` <b style="color:var(--acc)">${ascResetsLeft(S)} more Depth Reset${ascResetsLeft(S) > 1 ? 's' : ''} needed.</b>` : ''} Ascending wipes Core shards and perks on top of a Depth Reset. Research, companions, relics, milestones and orders stay.<br>
      Deepest this run: layer ${S.maxLayer}. Ascend now for <b style="color:#d6b8ff">${fmt(gain)}</b>.</div>
      ${conf ? confirmCard(G, 2, gain, confirmBtns(G, 2, 'ascend', 'Ascend (wipes shards and perks)')) : `<div class="c"><button class="go" data-act="ascend" ${gain > 0 ? '' : 'disabled'}>${gain > 0 ? 'Ascend' : ascResetsLeft(S) ? `${ascResetsLeft(S)} more Depth Reset${ascResetsLeft(S) > 1 ? 's' : ''}` : `Reach layer ${ASC_MIN_LAYER}`}</button></div>`}</div>
      <p class="small" style="margin:0 0 8px">How Essence is counted: 5 x ((deepest - 50) / 10)^1.5 + sqrt(shards earned since your last Ascension) / 2, x1.3 for every Ascension already done.</p>`;
    const W = 205, H = 84, SX = 112, SY = 100;
    const w = 6 * SX + W, h = Math.max(...ASC_UPS.map(u => u.y)) * SY + H + 4;
    const lines = ASC_UPS.flatMap(u => u.req.map(q => { const a = ASC_UPS.find(x => x.id === q); const on = (A.up[q] || 0) > 0; return `<line x1="${a.x * SX + W / 2}" y1="${a.y * SY + H}" x2="${u.x * SX + W / 2}" y2="${u.y * SY}" stroke="${on ? '#b98aff' : '#3a3048'}" stroke-width="3"/>`; })).join('');
    const nodes = ASC_UPS.map(u => {
      const l = A.up[u.id] || 0, av = ascAvailable(S, u), max = l >= u.max, c = ascCost(u, l);
      const st = l ? 'done' : av ? 'av' : 'lock', dsc = u.desc(Math.max(1, l)).replace(/x(\d{4,})/g, (m, n) => 'x' + fmt(+n));   // big multipliers (Void Core) read like every other number
      return `<button class="rn asc ${st}" data-act="asc" data-id="${u.id}" ${!av || max || A.essence < c ? 'disabled' : ''} title="${dsc}" style="left:${u.x * SX}px;top:${u.y * SY}px;width:${W}px;height:${H}px"><b>${u.name} ${l}/${u.max}</b><span class="small">${dsc}</span><span class="small">${max ? 'MAX' : fmt(c) + ' essence'}</span></button>`;
    }).join('');
    return html + `<div class="rtree" style="width:${w}px;height:${h}px;transform-origin:0 0;transform:scale(${Math.min(1, 824 / w).toFixed(3)});margin-bottom:${-Math.round(h * (1 - Math.min(1, 824 / w)))}px"><svg width="${w}" height="${h}">${lines}</svg>${nodes}</div>`;
  }

  research() {
    const G = this.G, S = G.S, R = S.research;
    const sel = RESEARCH.find(r => r.id === (this.sel || R.cur)) || RESEARCH.find(r => researchAvailable(S, r)) || RESEARCH[0];
    const W = 112, H = 80, SX = 118, SY = 98;
    const maxX = Math.max(...RESEARCH.map(r => r.x)), maxY = Math.max(...RESEARCH.map(r => r.y));
    const w = (maxX + 1) * SX, h = (maxY + 1) * SY;
    const lines = RESEARCH.flatMap(r => r.req.map(q => { const a = RESEARCH.find(x => x.id === q); const done = R.done.includes(q); return `<line x1="${a.x * SX + W / 2}" y1="${a.y * SY + H}" x2="${r.x * SX + W / 2}" y2="${r.y * SY}" stroke="${done ? '#ffb347' : '#4a3f30'}" stroke-width="3"/>`; })).join('');
    const nodes = RESEARCH.map(r => {
      const done = R.done.includes(r.id), cur = R.cur === r.id, av = researchAvailable(S, r);
      const st = done ? 'done' : cur ? 'cur' : av ? 'av' : 'lock';
      const pct = cur ? Math.min(100, 100 * R.prog / r.time) : done ? 100 : 0;
      return `<button class="rn ${st} ${sel.id === r.id ? 'sel' : ''}" data-act="sel" data-id="${r.id}" title="${av || done ? r.desc : 'Needs ' + r.req.map(q => RESEARCH.find(x => x.id === q).name).join(', ')}" style="left:${r.x * SX}px;top:${r.y * SY}px;width:${W}px;height:${H}px"><b>${r.name}</b><span class="small">${done ? 'done' : cur ? Math.floor(pct) + '%' : fmtTime(r.time / G.m.labSpeed)}</span>${!done && !cur ? `<span class="small rc">${this.miniCost(r.cost)}</span>` : ''}<i style="width:${pct}%"></i></button>`;
    }).join('');
    const done = R.done.includes(sel.id), av = researchAvailable(S, sel);
    let btn;
    if (done) btn = '<span class="small">RESEARCHED</span>';
    else if (R.cur === sel.id) btn = `<button data-act="rcancel">Cancel (progress lost)</button>`;
    else if (R.cur) btn = '<span class="small">The lab is busy. One project at a time.</span>';
    else if (!av) btn = `<span class="small">Needs ${sel.req.map(q => RESEARCH.find(x => x.id === q).name).join(', ')}</span>`;
    else btn = `<button class="go" data-act="research" data-id="${sel.id}" ${this.canPay4(sel.cost) ? '' : 'disabled'}>Research</button> ${this.costHtml4(sel.cost)} · ${fmtTime(sel.time / G.m.labSpeed)}`;
    return `<div class="up" style="margin-bottom:10px"><div class="t"><span>${sel.name}</span><span class="small">${R.done.length}/${RESEARCH.length} researched · ${ico('bar')} bar ${ico('lens')} lens ${ico('ingot')} ingot · runs while you're away</span></div><div class="d">${sel.desc}</div><div class="c">${btn}</div></div>
      <div class="scroll"><div class="rtree" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}">${lines}</svg>${nodes}</div></div>`;
  }

  companions() {
    const G = this.G, S = G.S;
    return `<p class="small" style="margin:0 0 8px">Companions stay with you through Depth Resets. ${S.comp.active.length}/${G.m.compSlots} following you. Send idle ones on <b>expeditions</b>: they keep going while the game is closed and come back with caches (Scout 15m: 2 Iron · Survey 1h: 2 Iron + Silver · Delve 4h: 2 Silver + Core).</p><div class="grid">` + Object.keys(COMPANIONS).map(id => {
      const c = COMPANIONS[id], l = S.comp.lv[id] || 0, unlocked = G.m.companions.includes(id), on = S.comp.active.includes(id);
      if (!unlocked) return `<div class="up lockd"><div class="t"><span>???</span><span class="small">locked</span></div><div class="d">Unlock it in the Research tree.</div></div>`;
      const cost = companionCost(l);
      const CAP = this.G.works.compCap(id, COMP_MAX); const btn = l >= CAP ? '<span class="small">MAX LEVEL</span>' : `<button data-act="comp" data-id="${id}" ${this.canPay4(cost) ? '' : 'disabled'}>${l ? 'Train' : 'Adopt'}</button> ${this.costHtml4(cost)}`;
      const sw = `<i class="sw" style="background:#${c.color.toString(16).padStart(6, '0')}"></i>`;
      const ex = (S.comp.exp || {})[id];
      let exh = '';
      if (l && ex) { const left = Math.max(0, ex.end - Date.now()) / 1000; exh = `<div class="c exp">On a ${expById(ex.id).name} expedition · back in ${left > 3600 ? Math.floor(left / 3600) + 'h ' : ''}${Math.ceil(left % 3600 / 60)}m</div>`; }
      else if (l && on) exh = `<div class="c exp"><span class="small">Following you. Send it home to go on an expedition</span></div>`;
      else if (l) exh = `<div class="c exp"><span class="small">Expedition</span>${EXPEDITIONS.map(e => `<button data-act="exp" data-id="${id}:${e.id}" title="${e.mins} min: ${lootText(e.loot)} cache(s), +${6 * l}% bonus ${e.bonus}">${e.mins >= 60 ? e.mins / 60 + 'h' : e.mins + 'm'}</button>`).join('')}</div>`;
      return `<div class="up ${on ? 'act' : ''}"><div class="t"><span>${sw}${c.name}</span><span class="small">${c.role} · Lv ${l}/${CAP}</span></div><div class="d">${c.desc(Math.max(1, l))}${l < CAP && l ? `<br>Next: ${c.desc(l + 1)}` : ''}</div><div class="c">${btn}</div>${l ? awakenHtml(G, id, l, CAP) : ''}${G.S.works.fed > 0 && on ? '<div class="c"><span class="small">Fed: working 2 levels higher</span></div>' : ''}${l && !ex ? `<div class="c"><button data-act="bring" data-id="${id}">${on ? 'Send home' : 'Bring along'}</button></div>` : ''}${exh}</div>`;
    }).join('') + '</div>';
  }

  relics() {
    const S = this.G.S;
    const found = RELICS.filter(r => S.relicN[r.id]).length;
    return `<p class="small" style="margin:0 0 8px">${found}/${RELICS.length} relics discovered · ${S.relics} found in total. Fossil blocks drop relics; Wardens drop epic or better. Duplicates level a relic up (1, 3, 6, 10... copies).</p>` + this.relicSets() + `<div class="grid">` + RELICS.map(r => {
      const n = S.relicN[r.id] || 0, l = relicLevel(n), col = RARITY[r.rarity].color;
      if (!n) return `<div class="up lockd"><div class="t"><span style="color:${col}">???</span><span class="small">${r.rarity}</span></div><div class="d">Not found yet</div></div>`;
      return `<div class="up" style="border-color:${col}55"><div class="t"><span style="color:${col}">${r.name}</span><span class="small">${r.rarity} · Lv ${l} · x${n}</span></div><div class="d">${r.desc(l)}</div></div>`;
    }).join('') + '</div>';
  }

  relicSets() {
    const S = this.G.S, own = setsOwned(S).map(z => z.id);
    return `<h2 style="font-size:22px;margin:0 0 6px">SETS ${own.length}/${RELIC_SETS.length}</h2><div class="grid" style="margin-bottom:12px">` + RELIC_SETS.map(z => {
      const on = own.includes(z.id);
      const parts = z.of.map(id => { const r = RELICS.find(x => x.id === id); const has = (S.relicN[id] || 0) > 0; return `<span style="color:${has ? RARITY[r.rarity].color : '#5a5048'}">${has ? r.name : '???'}</span>`; }).join(' + ');
      return `<div class="up ${on ? 'act' : ''}"><div class="t"><span>${z.name}</span><span class="small">${on ? 'ACTIVE' : z.of.filter(id => S.relicN[id]).length + '/' + z.of.length}</span></div><div class="d">${parts}<br>${z.desc}</div></div>`;
    }).join('') + '</div>';
  }

  milestones() {
    const G = this.G, S = G.S, pts = achPoints(S);
    const q = G.quest(), wait = Math.max(0, 600 - (S.stats.time - (S.quest.since || 0)));
    const order = `<div class="up" style="margin-bottom:10px;border-color:#c9b0ff88"><div class="t"><span style="color:#c9b0ff">FOREMAN'S ORDER ${S.quest.i + 1}</span><span class="small">${fmt(questProgress(q, S))}/${fmt(q.need)}</span></div><div class="d">${q.text}<br>Reward: ${rewardText(q.reward, G.questCredits(q), fmt)}</div><div class="c"><button data-act="qskip" ${wait > 0 ? 'disabled' : ''}>${wait > 0 ? `Skip in ${fmtTime(wait)}` : 'Skip this order (no reward)'}</button></div></div>`;
    return order + `<p class="small" style="margin:0 0 8px">${S.ach.length}/${ACHIEVEMENTS.length} milestones · ${pts} points = <b style="color:var(--acc)">+${pts * 2}% damage and value</b>, forever.</p><div class="grid">` + ACHIEVEMENTS.map(a => {
      const done = S.ach.includes(a.id);
      return `<div class="up ${done ? 'act' : 'lockd'}"><div class="t"><span>${a.name}</span><span class="small">${done ? 'DONE' : ''} +${a.pts} pt${a.pts > 1 ? 's' : ''}</span></div><div class="d">${a.desc}</div></div>`;
    }).join('') + '</div>';
  }

  act(a, id) {
    if ((a === 'chipB' || a === 'chipT') && chipsAct(this.G, this, a, id)) { this.dirty = true; this.renderShop(); return; }
    const G = this.G, S = G.S;
    if (prestigeAct(G, this, a, id)) { this.renderShop(); G.save(); return; }
    if (worksAct(G, this, a, id)) { this.renderShop(); return; }
    if (lootAct(G, a, id)) { this.renderShop(); G.save(); return; }
    if (a === 'psave') { S.presets[+id] = S.recipe.slice(); G.sfx.buy(); this.toast(`Loadout ${+id + 1} saved`); this.renderShop(); return; }
    if (a === 'pload') { const p = S.presets[+id]; if (!p) return; for (let i = 0; i < 3; i++) S.recipe[i] = p[i] && S.mods[p[i]] > 0 && (i < 2 || S.slotC) ? p[i] : null; G.sfx.ui(); G.refresh(); this.renderShop(); return; }
    if (a === 'trail') { if (trailsOwned(S).includes(id)) { S.trail = id; G.sfx.buy(); G.save(); this.renderShop(); } return; }
    if (a === 'pup' || a === 'pdn') { const p = PRESSURES.find(x => x.id === id), r = S.pressureNext[id] || 0; S.pressureNext[id] = Math.max(0, Math.min(p.max, r + (a === 'pup' ? 1 : -1))); G.sfx.ui(); this.renderShop(); return; }
    if (a === 'upmax') { const u = UPGRADES.find(x => x.id === id); let n = 0; const cr0 = S.credits; while (n < 1000 && S.up[id] < this.maxFor(u)) { const c = [upgradeCost(u, S.up[id], G.m.discount)]; if (!this.canPay(c)) break; this.pay(c); S.up[id]++; n++; G.onUpgrade(id); } if (!n) return G.sfx.deny(); G.sfx.buy((G.juice?.buyStreak() || 0) + 2); this.toast(`${u.name} +${n} level${n > 1 ? 's' : ''}`); this.renderShop(); G.juice?.bought('u:' + id, `+${n} LV`, cr0); return; }
    if (a === 'up') { const u = UPGRADES.find(x => x.id === id); const c = [upgradeCost(u, S.up[id], G.m.discount)]; if (S.up[id] >= this.maxFor(u) || !this.canPay(c)) return G.sfx.deny(); const cr0 = S.credits; this.pay(c); S.up[id]++; G.sfx.buy(G.juice?.buyStreak()); G.onUpgrade(id); this.punch = ['u:' + id, `LV ${S.up[id]}`, cr0]; }
    if (a === 'unlock') { const c = MODS[id].unlock; if (!this.canPay(c)) return G.sfx.deny(); this.pay(c); S.mods[id] = 1; G.sfx.buy(); const free = S.recipe.findIndex((x, i) => !x && (i < 2 || S.slotC)); if (free >= 0) S.recipe[free] = id; this.toast(`${MODS[id].name} unlocked`); }
    if (a === 'mod') { const c = modCost(id, S.mods[id]); if (!this.canPay(c) || S.mods[id] >= MOD_MAX + G.m.modMaxAdd) return G.sfx.deny(); const cr0 = S.credits; this.pay(c); S.mods[id]++; G.sfx.buy(G.juice?.buyStreak()); this.punch = ['m:' + id, `LV ${S.mods[id]}`, cr0]; }
    if (a === 'slotC') { if (!this.canPay(SLOT_C_COST)) return G.sfx.deny(); this.pay(SLOT_C_COST); S.slotC = true; G.sfx.power(); this.toast('SLOT C ONLINE'); }
    if (/^slot\d$/.test(a)) {
      const i = +a[4]; const o = S.recipe.indexOf(id);
      if (o >= 0) S.recipe[o] = S.recipe[i];
      S.recipe[i] = id; G.sfx.ui();
    }
    if (a === 'perk') { const p = PERKS.find(x => x.id === id); const c = perkCost(p, S.perks[id]); if (S.shards < c || S.perks[id] >= p.max) return G.sfx.deny(); S.shards -= c; S.perks[id]++; G.sfx.buy(); G.onUpgrade(id); }
    if (a === 'qskip') { if (S.stats.time - (S.quest.since || 0) < 600) return G.sfx.deny(); G.skipQuest(); }
    if (a === 'trial') { if (S.trial) return G.sfx.deny(); if (this.confirmTrial !== id) { this.confirmTrial = id; G.sfx.ui(); } else { this.confirmTrial = null; G.depthReset(id); return; } }
    if (a === 'asc') { const u = ASC_UPS.find(x => x.id === id), l = S.asc.up[id] || 0, c = ascCost(u, l); if (!ascAvailable(S, u) || l >= u.max || S.asc.essence < c) return G.sfx.deny(); S.asc.essence -= c; S.asc.up[id] = l + 1; G.sfx.levelup(); G.refresh(); }
    if (a === 'ascend') { if (!this.confirmAsc) { this.confirmAsc = true; this.wantConfirm = true; G.sfx.ui(); } else { this.confirmAsc = false; G.ascend(); return; } }
    if (a === 'reset') { if (!this.confirmReset) { this.confirmReset = true; this.wantConfirm = true; G.sfx.ui(); } else { this.confirmReset = false; G.depthReset(); return; } }
    if (a === 'reserve') { S.keepReserve = S.keepReserve === false; }
    if (a === 'sell' || a === 'sellall') { const keep = a === 'sellall' && S.keepReserve !== false ? { bar: 20, lens: 10 } : {}; const held = {}; for (const k in keep) { held[k] = Math.min(S.ware[k], keep[k]); S.ware[k] -= held[k]; } const got = sell(G, a === 'sell' ? id : null); for (const k in held) S.ware[k] += held[k]; if (got > 0) { const now = performance.now(), sn = this.sellN = now - (this.sellT || 0) < 2500 ? (this.sellN || 0) + 1 : 0; this.sellT = now; G.sfx.cash(sn); if (G.juice) G.juice.sell(got, $('shop').querySelector(`button[data-act="${a}"]${a === 'sell' ? `[data-id="${id}"]` : ''}`), sn); else this.toast(`Sold for ${fmt(got)} cr`); if (S.tutorial === 3) S.tutorial = 4; } else G.sfx.deny(); }
    if (a === 'claim') G.claimContract(+id);
    if (a === 'tal') {
      const t = TALENTS.find(x => x.id === id); const r = S.talents[id] || 0;
      if (r >= t.max || G.talentPoints() <= 0 || treeSpent(S, t.tree) < tierNeed(t.tier)) return G.sfx.deny();
      S.talents[id] = r + 1; G.sfx.buy(); G.refresh();
      if (t.tier === 4) this.toast(`CAPSTONE: ${t.name}`);
    }
    if (a === 'respec') { const c = respecCost(S); if (S.credits < c) return G.sfx.deny(); S.credits -= c; S.talents = {}; G.sfx.ui(); G.refresh(); }
    if (a === 'sel') { this.sel = id; G.sfx.ui(); }
    if (a === 'research') {
      const r = RESEARCH.find(x => x.id === id);
      if (S.research.cur || !researchAvailable(S, r) || !this.canPay4(r.cost)) return G.sfx.deny();
      this.pay4(r.cost); S.research.cur = id; S.research.prog = 0; G.sfx.buy(); this.toast(`Research started: ${r.name}`);
    }
    if (a === 'rcancel') { S.research.cur = null; S.research.prog = 0; G.sfx.ui(); }
    if (a === 'comp') {
      const l = S.comp.lv[id] || 0; const c = companionCost(l);
      if (l >= G.works.compCap(id, COMP_MAX) || !G.m.companions.includes(id) || !this.canPay4(c)) return G.sfx.deny();
      this.pay4(c); S.comp.lv[id] = l + 1; G.sfx.buy();
      if (l === 0 && S.comp.active.length < G.m.compSlots) S.comp.active.push(id);
      G.refresh();
    }
    if (a === 'exp') { const [cid, eid] = id.split(':'); G.sendExpedition(cid, eid); this.renderShop(); return; }
    if (a === 'bring') {
      if ((S.comp.exp || {})[id]) return G.sfx.deny();
      const i = S.comp.active.indexOf(id);
      if (i >= 0) S.comp.active.splice(i, 1);
      else { if (S.comp.active.length >= G.m.compSlots) S.comp.active.shift(); S.comp.active.push(id); }
      G.sfx.ui(); G.refresh();
    }
    if (a === 'foreman') { S.foreman.on = !S.foreman.on; G.sfx.ui(); }
    if (a === 'ftab') { S.foreman.tab = id; G.sfx.ui(); }
    const rec = S.slotC ? S.recipe : S.recipe.slice(0, 2);
    for (const f of fusionsOf(rec, S.mods, G.m.fusionLvl)) if (!S.fusionsSeen.includes(f.id)) { S.fusionsSeen.push(f.id); this.toast(`FUSION DISCOVERED: ${f.name}`); G.sfx.power(); }
    if (S.tutorial === 4 && this.mode === 'workshop' && (a === 'up' || a === 'mod' || a === 'unlock')) S.tutorial = 5;
    this.renderShop(); G.save();
    if (this.punch) { G.juice?.bought(...this.punch); this.punch = null; }
  }
}
