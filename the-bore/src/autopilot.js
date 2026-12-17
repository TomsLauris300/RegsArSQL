// Control chips: the late automation layer. Each chip is bought once (credits + refined goods) in the
// Automation tab and can be switched on or off. Chips survive Depth Resets. They take the chores off
// the player one at a time: the cart run, casting abilities, keeping the lab busy, cracking caches.
import { RESEARCH, researchAvailable } from './meta.js';
import { nextCache } from './caches.js';
import { ico } from './art/ui-icons.js';

export const CHIPS = [
  { id: 'cart',   name: 'Cart Autopilot', icon: 'expedition', cost: [1500, 20, 0],  show: S => S.deepest >= 6,
    desc: 'When your sack fills at the wall, the cart takes you to camp, unloads at the refinery and brings you straight back.' },
  { id: 'relay',  name: 'Ability Relay',  icon: 'barrage',    cost: [4000, 10, 15], show: S => S.level >= 8,
    desc: 'Fires Barrage (and Shockwave once you have it) the moment they are ready while you shoot the wall.' },
  { id: 'rqueue', name: 'Research Queue', icon: 'research',   cost: [6000, 30, 10], show: S => S.research.done.length >= 2,
    desc: 'When the lab goes idle, starts the cheapest research project you can afford.' },
  { id: 'crack',  name: 'Cache Cracker',  icon: 'cache_iron', cost: [3000, 0, 12],  show: S => (S.stats.caches || 0) >= 3,
    desc: 'Opens new caches for you without the reels and reports the haul. Switch it off to spin them yourself.' },
];
export const chipById = id => CHIPS.find(c => c.id === id);
export const hasChip = (S, id) => !!(S.chips && S.chips[id]) && !(S.chipOff && S.chipOff[id]);

// Called from the main loop with game time; only acts while the run is live (no menus, not paused).
export function tickChips(G, dt) {
  const S = G.S; if (!S.chips || G.paused || G.menuOpen || G.shopOpen || !G.started) return;
  const A = G.auto || (G.auto = { t: 0, busy: 0 });
  A.t += dt; if (A.busy > 0) { A.busy -= dt; return; }
  const inTunnel = G.player.pos.z < -0.5;
  // cart run: ride back, unload, ride back out (spaced so the fades play)
  if (hasChip(S, 'cart') && inTunnel && S.carryN >= G.m.carry) {
    A.busy = 2.4; G.ui.toast('Cart Autopilot: hauling the sack to camp');
    G.api.ride(false);
    setTimeout(() => { if (S.carryN > 0) G.api.unload(); }, 900);
    setTimeout(() => { if (G.player.pos.z > 0.5) G.api.ride(true); }, 1700);
    return;
  }
  if (A.t < 0.5) return; A.t = 0;
  const P = G.player;
  if (hasChip(S, 'relay') && inTunnel && G.aimBlock && (G.input.fire || G.touch)) {
    if (S.level >= 5 && !(P.cdF > 0) && !G.m.loneBall) P.barrage();
    else if (S.level >= 15 && !(P.cdR > 0)) { const F = G.layers.front(); if (F && P.pos.z <= F.z + 14) P.shockwave(); }
  }
  if (hasChip(S, 'rqueue') && !S.research.cur) {
    const opts = RESEARCH.filter(r => !S.research.done.includes(r.id) && researchAvailable(S, r) && canPay4(S, r.cost)).sort((a, b) => a.cost[0] - b.cost[0]);
    if (opts.length) { const r = opts[0]; pay4(S, r.cost); S.research.cur = r.id; S.research.prog = 0; G.ui.toast(`Research Queue: started ${r.name}`); }
  }
  if (hasChip(S, 'crack') && nextCache(S) && !G.cacheOpen?.() && G.openAllCaches) G.openAllCaches();
}
const canPay4 = (S, c) => S.credits >= c[0] && S.ware.bar >= c[1] && S.ware.lens >= c[2] && S.ware.ingot >= (c[3] || 0);
const pay4 = (S, c) => { S.credits -= c[0]; S.ware.bar -= c[1]; S.ware.lens -= c[2]; S.ware.ingot -= c[3] || 0; };

// Automation tab section
export function chipsHtml(G, ui) {
  const S = G.S, vis = CHIPS.filter(c => (S.chips && S.chips[c.id]) || c.show(S));
  if (!vis.length) return '';
  return `<h3 class="sech">CONTROL CHIPS</h3><div class="grid chips3">` + vis.map(c => {
    const own = S.chips && S.chips[c.id], on = own && !(S.chipOff && S.chipOff[c.id]);
    const btn = own ? `<button data-act="chipT" data-id="${c.id}" class="${on ? 'in' : ''}">${on ? 'ON' : 'OFF'}</button>`
      : `<button class="buy" data-act="chipB" data-id="${c.id}" ${ui.canPay(c.cost) ? '' : 'disabled'}>${ui.costHtml(c.cost)}</button>`;
    return `<div class="up uc ${on ? 'can' : ''}"><div class="t"><span>${ico(c.icon, 16)}${c.name}</span><span class="lv">${own ? (on ? 'running' : 'off') : 'chip'}</span></div><div class="d">${c.desc}</div><div class="c">${btn}</div></div>`;
  }).join('') + '</div>';
}
export function chipsAct(G, ui, a, id) {
  const S = G.S, c = chipById(id); if (!c) return false;
  if (a === 'chipB') { if (S.chips?.[id] || !ui.canPay(c.cost)) { G.sfx.deny(); return true; } ui.pay(c.cost); S.chips = S.chips || {}; S.chips[id] = true; G.sfx.buy(); ui.toast(`CONTROL CHIP: ${c.name} online`); G.save(); return true; }
  if (a === 'chipT') { S.chipOff = S.chipOff || {}; S.chipOff[id] = !S.chipOff[id]; G.sfx.ui(); return true; }
  return false;
}
