// Boosts: consumable timed brews the player holds and drinks when they choose. Sources: cache reels,
// Foreman's orders, Wardens, elite walls, the daily goal, a daily login streak, completed collection
// sets, supply drops, lucky stones, and the Brewery (crafted from refined goods). Drinking a boost that
// is already running adds to its timer. Timers run on game time (they stop while the game is paused
// or the tab is hidden).
import { boostURL, img } from './art/item-icons.js';
import { fmtBig } from './config.js';

const fmt = n => fmtBig(n);
// cost: goods per brew at depth 0, scaled by 1 + deepest / 15
const B = (id, name, secs, col, desc, eff, cost, w) => ({ id, name, secs, col, desc, eff, cost, w });
export const BOOSTS = [
  B('orerush', 'Ore Rush', 60, '#ff9a2a', 'x2 resources from every block', m => { m.dropMul *= 2; }, { bar: 20 }, 14),
  B('overclock', 'Overclock', 45, '#ffe04a', '+50% fire rate', m => { m.rateMul *= 1.5; }, { bar: 15, lens: 5 }, 12),
  B('lucky', 'Lucky Charm', 90, '#4ae05a', 'x3 gear and find chance', m => { m.lootLuck *= 3; }, { lens: 12, ingot: 2 }, 8),
  B('magnet', 'Magnet Field', 120, '#ff4a6a', 'x3 pickup magnet radius', m => { m.magnetMul *= 3; }, { bar: 25 }, 12),
  B('golden', 'Golden Hour', 60, '#ffcc30', 'x2 sale value of all goods', m => { m.valueMul *= 2; }, { lens: 6, ingot: 4 }, 9),
  B('frenzy', 'Frenzy Brew', 45, '#ff3a3a', '+60% damage, x2 combo window', m => { m.dmgMul *= 1.6; m.comboTime *= 2; }, { bar: 20, lens: 8 }, 10),
  B('bane', 'Warden Bane', 90, '#b050ff', 'x3 damage to armor and Wardens, Wardens stop healing', m => { m.armorMul *= 3; m.wardenRegen = 0; }, { lens: 10, ingot: 5 }, 6),
  B('dust', 'Dust Storm', 120, '#d8c8a8', 'x2 dust from salvage and duplicates', m => { m.dustMul *= 2; }, { bar: 30, ingot: 2 }, 7),
  B('xp', 'XP Surge', 90, '#4ac8ff', 'x2 XP', m => { m.xpMul *= 2; }, { lens: 10 }, 10),
  B('eagle', 'Eagle Eye', 60, '#ff8ad8', '+25% crit chance, +1x crit damage', m => { m.critAdd += 25; m.critMulAdd += 1; }, { bar: 10, lens: 8 }, 9),
  B('keg', 'Powder Keg', 60, '#ff7a1a', 'x3 TNT damage, +50% blast radius', m => { m.tntMul *= 3; m.tntRad *= 1.3; m.blastRadMul *= 1.5; }, { bar: 25, lens: 4 }, 8),
  B('mule', 'Pack Mule', 120, '#8ad8ff', 'x2 sack size, x2 refinery speed', m => { m.carryMul *= 2; m.refineMul *= 2; }, { bar: 30 }, 10),
];
export const BOOST_BY_ID = Object.fromEntries(BOOSTS.map(b => [b.id, b]));
export const MAX_STACK = 15 * 60;   // a running boost can bank up to 15 minutes

export function rollBoost(rng = Math.random) {
  const t = BOOSTS.reduce((a, b) => a + b.w, 0); let r = rng() * t;
  for (const b of BOOSTS) { r -= b.w; if (r <= 0) return b.id; }
  return BOOSTS[0].id;
}
export function applyBoosts(S, m) { for (const id in S.loot.act) if (S.loot.act[id] > 0 && BOOST_BY_ID[id]) BOOST_BY_ID[id].eff(m); }
export function brewCost(b, S) { const k = 1 + (S.deepest || 1) / 15, o = {}; for (const g in b.cost) o[g] = Math.ceil(b.cost[g] * k); return o; }
const canPay = (S, c) => Object.entries(c).every(([g, n]) => (S.ware[g] || 0) >= n);
const GN = { bar: 'bars', lens: 'lenses', ingot: 'ingots', scrap: 'scrap' };
export const fmtT = s => s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.ceil(s)}s`;

// ---------------------------------------------------------------- HUD: active boost row
let row = null, rowSig = '';
export function hudRow(G) {
  const S = G.S, A = S.loot.act;
  if (!row) {
    const hud = document.getElementById('hud'); if (!hud) return;
    row = document.createElement('div'); row.id = 'boostRow'; hud.appendChild(row);
    row.addEventListener('click', e => { e.stopPropagation(); G.loot.openTab('Boosts'); });
    for (const ev of ['pointerdown', 'touchstart', 'mousedown']) row.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  }
  const ids = Object.keys(A).filter(id => A[id] > 0);
  const held = Object.values(S.loot.boosts).reduce((a, b) => a + b, 0);
  const hint = !ids.length && held > 0 && S.flags.boosts;
  const sig = ids.join(',') + '|' + (hint ? held : '');
  if (sig !== rowSig) {
    rowSig = sig;
    row.innerHTML = ids.map(id => `<button class="bz" data-b="${id}" style="--c:${BOOST_BY_ID[id].col};--p:100" title="${BOOST_BY_ID[id].name}"><img src="${boostURL(id)}" alt=""><span></span></button>`).join('')
      + (hint ? `<button class="bh">${img(boostURL(Object.keys(S.loot.boosts).find(k => S.loot.boosts[k] > 0)), 24)}BOOSTS x${held}</button>` : '');
    row._els = [...row.querySelectorAll('.bz')];
  }
  for (const el of row._els || []) {
    const id = el.dataset.b, t = A[id] || 0, full = Math.max(t, (S.loot.actMax || {})[id] || t, 1);
    el.style.setProperty('--p', Math.round(100 * t / full));
    const tx = fmtT(t); const sp = el.lastChild; if (sp.textContent !== tx) sp.textContent = tx;
    el.classList.toggle('low', t < 8);
  }
}

// ---------------------------------------------------------------- the Boosts tab
export function boostsTab(G) {
  const S = G.S, L = S.loot, A = L.act;
  const act = Object.keys(A).filter(id => A[id] > 0);
  let html = `<div class="lt-head"><span class="small">Timed brews. Drink one when it counts: a Warden, a rich vein, a big push. Drinking a running boost adds to its timer (up to 15 min).</span></div>`;
  if (act.length) html += `<h3 class="lt-h">ACTIVE</h3><div class="lt-act">` + act.map(id => { const b = BOOST_BY_ID[id]; return `<div class="lt-ab" style="--c:${b.col}">${img(boostURL(id), 40)}<div><b>${b.name}</b><span class="small">${b.desc}</span></div><em>${fmtT(A[id])}</em></div>`; }).join('') + '</div>';
  const own = BOOSTS.filter(b => (L.boosts[b.id] || 0) > 0);
  html += `<h3 class="lt-h">YOUR BOOSTS</h3>`;
  html += own.length ? `<div class="lt-bgrid">` + own.map(b => `<div class="lt-b" style="--c:${b.col}"><div class="lt-bi">${img(boostURL(b.id), 60)}<em>x${L.boosts[b.id]}</em></div><div class="lt-bt"><b>${b.name}</b><span class="small">${b.desc} · ${Math.round(b.secs * G.m.boostTime)}s</span></div><button class="go" data-act="buse" data-id="${b.id}">${A[b.id] > 0 ? 'Extend' : 'Drink'}</button></div>`).join('') + '</div>'
    : `<p class="small">None in your bag. Boosts come from caches, Foreman's orders, Wardens, elite walls, the daily goal and your login streak, or brew them below.</p>`;
  const lg = L.login || {};
  html += `<p class="small">Daily login streak: <b style="color:var(--acc)">${lg.streak || 0} day${lg.streak === 1 ? '' : 's'}</b>. Each new day hands you a free boost; every 7th day, three.</p>`;
  const seen = BOOSTS.filter(b => L.bseen.includes(b.id));
  html += `<h3 class="lt-h">BREWERY <span class="small">refined goods into boosts · ${seen.length}/${BOOSTS.length} recipes known (get a boost once to learn it)</span></h3><div class="lt-bgrid">` + BOOSTS.map(b => {
    if (!L.bseen.includes(b.id)) return `<div class="lt-b lockd"><div class="lt-bi">${img(boostURL(b.id), 60, 'sil')}</div><div class="lt-bt"><b>???</b><span class="small">Unknown recipe</span></div></div>`;
    const c = brewCost(b, S), ok = canPay(S, c);
    return `<div class="lt-b" style="--c:${b.col}"><div class="lt-bi">${img(boostURL(b.id), 60)}</div><div class="lt-bt"><b>${b.name}</b><span class="small">${Object.entries(c).map(([g, n]) => `<span class="cost ${(S.ware[g] || 0) >= n ? '' : 'no'}">${fmt(n)} ${GN[g]}</span>`).join(' ')}</span></div><button data-act="bbrew" data-id="${b.id}" ${ok ? '' : 'disabled'}>Brew</button></div>`;
  }).join('') + '</div>';
  return html;
}
export function boostsAct(G, a, id) {
  const S = G.S, L = S.loot;
  if (a === 'buse') { G.loot.useBoost(id); return true; }
  if (a === 'bbrew') {
    const b = BOOST_BY_ID[id]; if (!b || !L.bseen.includes(id)) return true;
    const c = brewCost(b, S); if (!canPay(S, c)) { G.sfx.deny(); return true; }
    for (const g in c) S.ware[g] -= c[g];
    L.boosts[id] = (L.boosts[id] || 0) + 1; S.stats.brewed = (S.stats.brewed || 0) + 1; G.sfx.buy(); G.ui.toast(`Brewed ${b.name}`);
    return true;
  }
  return false;
}
