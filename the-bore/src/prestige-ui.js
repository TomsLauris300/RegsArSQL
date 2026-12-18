// Workshop UI for the prestige ladder: the tier overview, the confirm card (what you gain, keep and
// lose), auto-prestige controls, the Ember Forge (tier 3) and the Monument (Legacy Marks).
import { fmtBig, PRESTIGE_MIN_LAYER } from './config.js';
import { ASC_MIN_LAYER, ascResetsLeft } from './ascend.js';
import { TIERS, KEEPS, LEGACY_COLOR, FORGE, forgeCost, forgeAvailable, LEGACY, legacyCost, BREACH_MIN_LAYER, breachAscLeft, marksFor } from './prestige.js';

const fmt = n => fmtBig(n);
const tap = G => (G.touch ? 'Tap' : 'Click');

// gain, what it needs, whether it's ready, for each tier
export function tierStatus(G) {
  const S = G.S;
  const g1 = G.shardGain(), g2 = G.essenceGain(), g3 = G.emberGain();
  return [
    { t: TIERS[0], gain: g1, have: S.shards, ready: g1 > 0, need: g1 > 0 ? '' : `reach layer ${PRESTIGE_MIN_LAYER}`, unlocked: true },
    { t: TIERS[1], gain: g2, have: S.asc.essence, ready: g2 > 0, unlocked: S.resets > 0 || S.asc.n > 0,
      need: g2 > 0 ? '' : ascResetsLeft(S) > 0 ? `${ascResetsLeft(S)} more Depth Reset${ascResetsLeft(S) > 1 ? 's' : ''}, then layer ${ASC_MIN_LAYER}` : `reach layer ${ASC_MIN_LAYER}` },
    { t: TIERS[2], gain: g3, have: S.breach.embers, ready: g3 > 0, unlocked: S.asc.n > 0 || S.breach.n > 0,
      need: g3 > 0 ? '' : breachAscLeft(S) > 0 ? `${breachAscLeft(S)} more Ascension${breachAscLeft(S) > 1 ? 's' : ''}, then layer ${BREACH_MIN_LAYER}` : `reach layer ${BREACH_MIN_LAYER}` },
  ];
}

// The ladder: one compact row per tier, live projected gain, plus Legacy
export function ladder(G) {
  const S = G.S;
  const rows = tierStatus(G).filter(r => r.unlocked).map(r => `<div class="pl-row" style="--tc:${r.t.color}"><b>${r.t.n}. ${r.t.name}</b>
    <span>${fmt(r.have)} ${r.t.short}</span><em>${r.ready ? `ready: +${fmt(r.gain)}` : r.need}</em></div>`).join('');
  const lg = S.legacy.total > 0 ? `<div class="pl-row" style="--tc:${LEGACY_COLOR}"><b>Legacy</b><span>${fmt(S.legacy.marks)} mark${S.legacy.marks === 1 ? '' : 's'}</span><em>paid by every prestige</em></div>` : '';
  return `<div class="pladder">${rows}${lg}</div>`;
}

// The confirm card: shown after the first press of a prestige button. Its buttons sit at the top of
// the card, so the second tap is right where the first one revealed it.
export function confirmCard(G, tier, gain, btns = '') {
  const t = TIERS[tier - 1], K = KEEPS[tier], marks = marksFor(tier, gain);
  return `<div class="pconfirm" style="--tc:${t.color}"><div class="pc-h">${t.name.toUpperCase()}: +${fmt(gain)} ${t.cur}${marks ? ` · +${fmt(marks)} Legacy` : ''}</div>${btns}
    <div class="pc-cols"><div><u>KEEP</u>${K.keep.map(x => `<span>✓ ${x}</span>`).join('')}</div><div><u>RESET</u>${K.wipe.map(x => `<span>✕ ${x}</span>`).join('')}</div></div></div>`;
}

// the confirm-state buttons (second tap + cancel)
export function confirmBtns(G, tier, act, label) {
  return `<div class="c"><button class="go" data-act="${act}" style="--tc:${TIERS[tier - 1].color}">${tap(G)} again: ${label}</button> <button data-act="pcancel" data-id="${tier}">Cancel</button></div>`;
}
// the same KEEP / LOSE lists the confirm card shows, as one line each
export function keepLose(tier) {
  const K = KEEPS[tier];
  return `<span style="color:#9aff9a">KEEP:</span> ${K.keep.join(', ')}.<br><span style="color:#ff8a6a">LOSE:</span> ${K.wipe.join(', ')}.`;
}
export function prestigeButton(G, ui, tier, gain, act, label, needText) {
  const key = 'confirm' + tier, on = ui[key];
  if (on && gain > 0) return confirmCard(G, tier, gain, confirmBtns(G, tier, act, label));
  return `<div class="c"><button class="go" data-act="${act}" ${gain > 0 ? '' : 'disabled'} style="--tc:${TIERS[tier - 1].color}">${gain > 0 ? `${label} +${fmt(gain)}` : needText}</button></div>`;
}

// auto-prestige controls (Echo Protocol for tier 1, Eternal Return for tier 2)
export function autoControls(G, tier) {
  const S = G.S, m = G.m;
  const has = tier === 1 ? m.autoReset : m.autoAsc; if (!has) return '';
  const on = tier === 1 ? S.auto.reset : S.auto.asc, at = tier === 1 ? S.auto.resetAt : S.auto.ascAt, cur = TIERS[tier - 1].short;
  return `<div class="up pauto"><div class="t"><span>${tier === 1 ? 'ECHO PROTOCOL' : 'ETERNAL RETURN'}</span><span class="small">${on ? 'ON' : 'OFF'}</span></div>
    <div class="d">Auto ${TIERS[tier - 1].name} when the run stalls for a minute and the gain is at least <b>${fmt(at)}</b> ${cur}.</div>
    <div class="c"><button data-act="auto" data-id="${tier}">${on ? 'Turn off' : 'Turn on'}</button> <button data-act="autodn" data-id="${tier}">-</button> <button data-act="autoup" data-id="${tier}">+</button></div></div>`;
}

function nodeCard(u, l, cost, can, avail, have, cur, act) {
  const max = l >= u.max;
  const btn = max ? '<span class="small">MAX</span>' : !avail ? `<span class="small">needs ${u.req.map(r => (FORGE.find(x => x.id === r) || { name: r }).name).join(' and ')}</span>` : `<button data-act="${act}" data-id="${u.id}" ${can ? '' : 'disabled'}>Buy</button> <span class="cost ${can ? '' : 'no'}">${fmt(cost)} ${cost === 1 ? cur.replace(/s$/, '') : cur}</span>`;
  return `<div class="up tcard ${l ? 'act' : ''} ${avail ? '' : 'lock'}" data-k="${act}:${u.id}"><div class="t"><span>${u.name}</span><span class="small">Lv ${l}/${u.max}</span></div><div class="d">${l ? 'Now: ' + u.desc(l) : u.desc(1)}${max || !l ? '' : `<br>Next: ${u.desc(l + 1)}`}</div><div class="c">${btn}</div></div>`;
}

export function breachTab(G, ui) {
  const S = G.S, gain = G.emberGain();
  const st = tierStatus(G)[2];
  let html = ladder(G);
  html += `<div class="up ptier" style="--tc:${TIERS[2].color};margin-bottom:12px"><div class="t"><span>CORE BREACH</span><span class="small">${S.breach.n} done · deepest this run ${S.maxLayer}</span></div>
    <div class="d">Tear open the core. Wipes Void Essence and the Reforge chart for <b>Embers</b>, which buy the Ember Forge: a twin launcher, magma balls, ember ore, auto-Ascend.<br><span class="small">Needs layer ${BREACH_MIN_LAYER} and 2 Ascensions since the last Breach. Embers grow with depth past 80 and with Essence earned since your last Breach.</span></div>
    ${prestigeButton(G, ui, 3, gain, 'breach', 'Breach the core', st.need ? `Needs: ${st.need}` : 'Breach')}</div>`;
  html += `<h2 class="ph" style="--tc:${TIERS[2].color}">EMBER FORGE <span class="small">${fmt(S.breach.embers)} embers</span></h2><div class="grid">`;
  html += FORGE.map(u => { const l = S.breach.up[u.id] || 0, c = forgeCost(u, l), av = forgeAvailable(S, u); return nodeCard(u, l, c, av && S.breach.embers >= c && l < u.max, av, S.breach.embers, 'embers', 'forge'); }).join('');
  return html + '</div>';
}

export function legacyTab(G) {
  const S = G.S;
  let html = ladder(G);
  html += `<h2 class="ph" style="--tc:${LEGACY_COLOR}">THE MONUMENT <span class="small">${fmt(S.legacy.marks)} Legacy Marks · ${fmt(S.legacy.total)} earned</span></h2>
    <p class="small" style="margin:0 0 8px">Every prestige carves your name deeper: Depth Reset +1 or more, Ascension +5 or more, Core Breach +25 or more. Marks and the Monument are never reset.</p><div class="grid">`;
  html += LEGACY.map(u => { const l = S.legacy.up[u.id] || 0, c = legacyCost(u, l); return nodeCard(u, l, c, S.legacy.marks >= c && l < u.max, true, S.legacy.marks, 'marks', 'legacy'); }).join('');
  return html + '</div>';
}

// data-act handler; returns true when it handled the action
export function prestigeAct(G, ui, a, id) {
  const S = G.S;
  if (a === 'forge') { const u = FORGE.find(x => x.id === id), l = S.breach.up[id] || 0, c = forgeCost(u, l); if (!forgeAvailable(S, u) || l >= u.max || S.breach.embers < c) { G.sfx.deny(); return true; } S.breach.embers -= c; S.breach.up[id] = l + 1; G.sfx.buy(); G.onUpgrade(); return true; }
  if (a === 'legacy') { const u = LEGACY.find(x => x.id === id), l = S.legacy.up[id] || 0, c = legacyCost(u, l); if (l >= u.max || S.legacy.marks < c) { G.sfx.deny(); return true; } S.legacy.marks -= c; S.legacy.up[id] = l + 1; G.sfx.buy(); G.onUpgrade(); if (id === 'hands') G.headStart(); return true; }
  if (a === 'breach') { if (!ui.confirm3) { ui.confirm3 = true; ui.wantConfirm = true; G.sfx.ui(); ui.renderShop?.(); } else { ui.confirm3 = false; G.breach(); } return true; }
  if (a === 'pcancel') { ui['confirm' + id] = false; ui.confirmReset = ui.confirmAsc = false; G.sfx.ui(); ui.renderShop?.(); return true; }
  if (a === 'auto' || a === 'autoup' || a === 'autodn') {
    const t = +id, k = t === 1 ? 'reset' : 'asc', kk = k + 'At';
    if (a === 'auto') S.auto[k] = !S.auto[k];
    else S.auto[kk] = Math.max(1, Math.round(a === 'autoup' ? S.auto[kk] * 1.5 + 1 : S.auto[kk] / 1.5));
    G.sfx.ui(); ui.renderShop?.(); return true;
  }
  return false;
}

// HUD: the highest tier that's ready, as one short line ('' when none)
export function readyLine(G) {
  const st = tierStatus(G).filter(r => r.unlocked && r.ready);
  if (!st.length) return null;
  const r = st[st.length - 1];
  return { text: `${r.t.name}: +${fmt(r.gain)} ${r.t.short}`, color: r.t.color, tier: r.t.n };
}

export const PRESTIGE_CSS = `
.pladder{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
.pl-row{display:flex;gap:10px;align-items:center;padding:6px 10px;border:2px solid var(--tc);border-left-width:6px;background:rgba(0,0,0,.35);font-size:15px}
.pl-row b{color:var(--tc);min-width:130px}.pl-row span{min-width:110px}.pl-row em{font-style:normal;opacity:.8;margin-left:auto;text-align:right}
.ptier{border-color:var(--tc)!important}.ph{font-size:24px;margin:6px 0;color:var(--tc)}
button.go[style*="--tc"]{border-color:var(--tc)}
.pconfirm{border:2px solid var(--tc);background:rgba(0,0,0,.5);padding:8px 10px;margin:6px 0}
.pc-h{color:var(--tc);font-weight:bold;margin-bottom:6px}.pc-cols{display:flex;gap:16px;flex-wrap:wrap}.pc-cols>div{flex:1;min-width:160px;display:flex;flex-direction:column;gap:3px;font-size:15px}
.pc-cols u{text-decoration:none;font-weight:bold;color:#9aff9a}.pc-cols>div+div u{color:#ff8a6a}
.tcard.lock{opacity:.55}
@media (max-width:900px){.pl-row{font-size:14px;gap:6px}.pl-row b{min-width:96px}.pl-row span{min-width:70px}}
`;
