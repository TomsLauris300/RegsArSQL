// Workshop > Works: the Grotto Garden, the Fabricator, the Stores (sell and use), Works upgrades and
// Logistics. Pure HTML builders plus one action handler, like prestige-ui.js.
import { fmtBig, valueScale } from './config.js';
import { ico, hasIcon } from './art/ui-icons.js';
import { RES, RES_IDS, KIND_NAME, CROPS, CROP_IDS, PLOTS_MAX, RECIPES, RECIPE_IDS, WUP, WUP_BY, wupCost, GOODS_W } from './works.js';

const fmt = n => fmtBig(n);
const T = s => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s` : `${Math.ceil(s)}s`;
const I = (id, n = 16) => hasIcon(id) ? ico(id, n) : `<i class="wk-dot" style="width:${n}px;height:${n}px"></i>`;
export const WORKS_SUBS = ['Garden', 'Fabricator', 'Stores', 'Upgrades'];
const bar = (f, col = '#8aff6a') => `<span class="wk-bar"><i style="width:${Math.round(100 * Math.min(1, f))}%;background:${col}"></i></span>`;
const hex = c => '#' + c.toString(16).padStart(6, '0');

export function worksTab(G, ui) {
  const S = G.S, w = G.works, W = S.works;
  w.ensurePlots();
  const sub = WORKS_SUBS.includes(ui.worksSub) ? ui.worksSub : 'Garden';
  const ripe = w.readyCount(), timers = [];
  if (W.fed > 0) timers.push(`<span class="wk-t">${I('ration')}Crew fed ${T(W.fed)}</span>`);
  if (W.over > 0) timers.push(`<span class="wk-t">${I('fuelcell')}Overdrive ${T(W.over)}</span>`);
  if (W.fluxT > 0) timers.push(`<span class="wk-t">${I('flux')}Flux ${T(W.fluxT)}</span>`);
  const nav = `<div class="wk-nav">${WORKS_SUBS.map(s => `<button data-act="wsub" data-id="${s}" class="${s === sub ? 'on' : ''}">${s}${s === 'Garden' && ripe ? ` <em class="new">${ripe}</em>` : ''}</button>`).join('')}</div>`;
  const body = { Garden: garden, Fabricator: fabricator, Stores: stores, Upgrades: upgrades }[sub](G, ui);
  return nav + (timers.length ? `<div class="wk-timers">${timers.join('')}</div>` : '') + body;
}

function garden(G, ui) {
  const S = G.S, w = G.works, W = S.works, gm = w.growMul();
  const seeds = CROP_IDS.map(k => CROPS[k].seed).filter(s => w.n(s) > 0);
  const empty = w.emptyCount(), ripe = w.readyCount();
  let h = `<h3 class="sech">Grotto Garden</h3><p class="small">Plant seeds from the rock; crops grow in real time, even while you are away. The seed always comes back at harvest. Compost doubles a bed's growth.${W.up.harvester ? ' The harvest drone picks and replants by itself.' : ''}</p>`;
  h += `<div class="wk-row"><span>${W.plots.length}/${PLOTS_MAX} beds · growth x${gm.toFixed(2)} · ${I('compost')}${fmt(w.n('compost'))} compost</span>`
    + `<button data-act="wharvall" ${ripe ? '' : 'disabled'}>Harvest all${ripe ? ` (${ripe})` : ''}</button>`
    + `<button data-act="wplantall" ${empty && seeds.length ? '' : 'disabled'}>Plant all</button></div>`;
  if (!seeds.length && !W.plots.some(P => P.crop)) h += `<p class="wk-hint">No seeds yet. Root seeds turn up in <b>dirt</b>, spore seeds in <b>spore pods</b>, ember seeds in <b>magma</b>, glow seeds in <b>crystal</b>.</p>`;
  h += '<div class="grid wk-plots">' + W.plots.map((P, i) => {
    if (!P.crop) {
      const btns = CROP_IDS.filter(k => w.n(CROPS[k].seed) > 0).map(k => `<button data-act="wplant" data-id="${i}:${k}">${I(CROPS[k].seed)}${RES[k].name} <small>${fmt(w.n(CROPS[k].seed))}</small></button>`).join('');
      return `<div class="up wk-plot"><div class="t"><span>Bed ${i + 1}</span><span class="small">empty</span></div><div class="c">${btns || '<span class="small">no seeds</span>'}</div></div>`;
    }
    const c = CROPS[P.crop], f = P.t / P.need, left = (P.need - P.t) / (gm * (P.fert ? 2 : 1));
    return `<div class="up wk-plot ${f >= 1 ? 'act' : ''}"><div class="t"><span>${I(P.crop)}${RES[P.crop].name}</span><span class="small">${P.fert ? 'fed · ' : ''}${f >= 1 ? 'RIPE' : T(left)}</span></div>`
      + `<div class="d">${bar(f, hex(c.cap))}</div>`
      + `<div class="c">${f >= 1 ? `<button class="go" data-act="wharv" data-id="${i}">Harvest ${c.yield + (W.up.irrig || 0)}+</button>` : `<span class="small">${c.yield + (W.up.irrig || 0)} ${RES[P.crop].name} at harvest</span>`}</div></div>`;
  }).join('') + '</div>';
  h += `<h3 class="sech">Seed vault</h3><div class="wk-chips">${CROP_IDS.map(k => { const s = CROPS[k].seed; return `<span class="wk-chip ${w.n(s) ? '' : 'dim'}">${I(s)}${RES[s].name} <b>${fmt(w.n(s))}</b> <small>${T(c2(k) / gm)}</small></span>`; }).join('')}</div>`;
  return h;
}
const c2 = k => CROPS[k].grow;

function inputs(G, rid) {
  const S = G.S, w = G.works, r = RECIPES[rid], v = valueScale(Math.max(1, S.maxLayer)), out = [];
  for (const k in r.in || {}) out.push(`<span class="${w.n(k) >= r.in[k] ? 'ok' : 'no'}">${I(k)}${r.in[k]} ${RES[k].name} <small>(${fmt(w.n(k))})</small></span>`);
  for (const k in r.w || {}) out.push(`<span class="${(S.ware[k] || 0) >= r.w[k] * v ? 'ok' : 'no'}">${I(k === 'scrap' ? 'scrap' : k)}${fmt(r.w[k] * v)} ${GOODS_W[k]}</span>`);
  return out.join(' ');
}

function fabricator(G, ui) {
  const S = G.S, w = G.works, W = S.works, sp = w.speed();
  let h = `<h3 class="sech">Fabricator</h3><p class="small">Turns refined goods, crops and finds into parts. Parts buy Works upgrades; rations, fuel cells and flux are used up for boosts. Recipes that eat bars, lenses or ingots take their worth at this depth.</p>`;
  h += `<div class="wk-row"><span>${w.linesMax()} line${w.linesMax() > 1 ? 's' : ''} · queue ${W.fab.lines.length}/${w.queueMax()} · speed x${sp.toFixed(1)}${W.up.loader ? ' · autoloader ON: set stock targets' : ''}</span></div>`;
  if (W.fab.lines.length) h += '<div class="wk-lines">' + W.fab.lines.slice(0, 6).map(L => `<div class="wk-line">${I(RECIPES[L.r].out[1] ? RECIPES[L.r].out[0] : 'geode')}<b>${RECIPES[L.r].name}</b>${bar(L.t / L.need, '#ffb347')}<small>${T((L.need - L.t) / sp)}</small></div>`).join('') + '</div>';
  h += '<div class="grid">' + RECIPE_IDS.map(rid => {
    const r = RECIPES[rid], out = r.out[1] ? r.out[0] : null, can = w.canCraft(rid) && W.fab.lines.length < w.queueMax();
    const tgt = W.fab.target[rid] || 0;
    const auto = W.up.loader ? `<div class="c"><span class="small">Keep</span><button data-act="wtgt" data-id="${rid}:-">-</button><b class="wk-n">${tgt}</b><button data-act="wtgt" data-id="${rid}:+">+</button></div>` : '';
    return `<div class="up"><div class="t"><span>${I(out || 'geode')}${r.name}</span><span class="small">${out ? `have ${fmt(w.n(out))} · ` : ''}${T(r.t / sp)}</span></div>`
      + `<div class="d">${out ? RES[out].desc : 'Lenses worth 4 bars of crystal, sometimes a void pearl or a glow seed'}<br>${inputs(G, rid)}</div>`
      + `<div class="c"><button class="go" data-act="wcraft" data-id="${rid}" ${can ? '' : 'disabled'}>Craft</button><button data-act="wcraft5" data-id="${rid}" ${can ? '' : 'disabled'}>x5</button></div>${auto}</div>`;
  }).join('') + '</div>';
  return h;
}

export function stores(G, ui) {
  const S = G.S, w = G.works, W = S.works;
  let h = `<p class="small">Everything the Works hold. Sell surplus at the going price (dumping dents it for a few minutes)${W.up.brokers ? ', or let the brokers sell anything above the amount you keep' : ''}.</p>`;
  for (const kind of Object.keys(KIND_NAME)) {
    const ids = RES_IDS.filter(id => RES[id].kind === kind && (W.seen[id] || w.n(id) > 0));
    if (!ids.length) continue;
    h += `<h3 class="sech">${KIND_NAME[kind]}</h3><div class="grid">` + ids.map(id => {
      const n = w.n(id), p = w.price(id), mk = (W.mk && W.mk[id]) || 1;
      const use = RES[id].kind === 'use' ? `<button class="go" data-act="wuse" data-id="${id}" ${n >= 1 ? '' : 'disabled'}>Use</button>` : '';
      const rule = W.up.brokers ? `<div class="c wk-rule"><label class="wk-tog"><input type="checkbox" data-act="wsellrule" data-id="${id}" ${W.sell[id] ? 'checked' : ''}> Auto-sell above</label><button data-act="wkeep" data-id="${id}:-">-</button><b class="wk-n">${fmt(W.keep[id] || 0)}</b><button data-act="wkeep" data-id="${id}:+">+</button></div>` : '';
      return `<div class="up"><div class="t"><span>${I(id)}${RES[id].name}</span><span class="small"><b>${fmt(n)}</b></span></div><div class="d">${RES[id].desc}<br>${I('cr')}${fmt(p)} each${mk < 0.98 ? ` <span class="no">(dented ${Math.round(mk * 100)}%)</span>` : ''}</div>`
        + `<div class="c">${use}<button data-act="wsell" data-id="${id}:1" ${n >= 1 ? '' : 'disabled'}>Sell 1</button><button data-act="wsell" data-id="${id}:all" ${n >= 1 ? '' : 'disabled'}>Sell all ${n >= 1 ? fmt(Math.floor(n * p)) : ''}</button></div>${rule}</div>`;
    }).join('') + '</div>';
  }
  if (!RES_IDS.some(id => W.seen[id])) h += '<p class="wk-hint">Nothing yet. Break dirt for soil and seeds; crystal, gold, magma and spore blocks hide rarer finds.</p>';
  return h;
}

function costLine(G, c) {
  const S = G.S, w = G.works, parts = [`<span class="${S.credits >= c.cr ? 'ok' : 'no'}">${I('cr')}${fmt(c.cr)}</span>`];
  for (const k in c.items) if (c.items[k]) parts.push(`<span class="${w.n(k) >= c.items[k] ? 'ok' : 'no'}">${I(k)}${c.items[k]} ${RES[k].name}</span>`);
  return parts.join(' ');
}

function upgrades(G, ui) {
  const S = G.S, w = G.works, W = S.works;
  let h = '';
  for (const cat of ['Garden', 'Fabricator', 'Logistics']) {
    h += `<h3 class="sech">${cat === 'Logistics' ? 'Logistics: the camp runs itself' : cat}</h3><div class="grid">` + WUP.filter(u => u.cat === cat).map(u => {
      const l = W.up[u.id] || 0, max = l >= u.max, c = wupCost(S, u, l);
      return `<div class="up ${l ? 'act' : ''}"><div class="t"><span>${u.name}</span><span class="small">${u.max > 1 ? `Lv ${l}/${u.max}` : l ? 'ON' : ''}</span></div><div class="d">${u.desc(Math.max(l, u.max > 1 ? l : 0))}${!max && u.max > 1 ? `<br>Next: ${u.desc(l + 1)}` : ''}</div>`
        + `<div class="c">${max ? '<span class="small">MAX</span>' : `<button class="go" data-act="wup" data-id="${u.id}" ${w.wupAfford(u.id) ? '' : 'disabled'}>${l || u.max > 1 ? 'Build' : 'Install'}</button> ${costLine(G, c)}`}</div></div>`;
    }).join('') + '</div>';
  }
  return h;
}

// companion card add-on: Awakening lifts the level cap with catalysts and fossils
export function awakenHtml(G, id, lv, cap) {
  const w = G.works; if (!w.unlocked()) return '';
  const a = (G.S.works.awake[id] || 0); if (a >= 5) return `<div class="c"><span class="small">Fully awakened (+5 levels)</span></div>`;
  if (lv < cap && !a) return '';
  const c = w.awakenCost(id), parts = Object.keys(c).filter(k => c[k]).map(k => `<span class="${w.n(k) >= c[k] ? 'ok' : 'no'}">${I(k)}${c[k]} ${RES[k].name}</span>`).join(' ');
  return `<div class="c"><button data-act="wawake" data-id="${id}" ${w.canAwaken(id) ? '' : 'disabled'}>Awaken (+1 level cap)</button> ${parts}</div>`;
}

export function worksAct(G, ui, a, id) {
  const w = G.works, W = G.S.works;
  if (!a || a[0] !== 'w') return false;
  const ok = v => { (v ? G.sfx.ui : G.sfx.deny)?.(); return true; };
  switch (a) {
    case 'wsub': if (ui.worksSub !== id) ui.toTop = true; ui.worksSub = id; return ok(true);
    case 'wplant': { const [i, k] = id.split(':'); return ok(w.plant(+i, k)); }
    case 'wplantall': return ok(w.plantAll() > 0);
    case 'wharv': { const n = w.harvest(+id); if (n) G.sfx.cash?.(); return ok(!!n); }
    case 'wharvall': { const n = w.harvestAll(); if (n) G.sfx.cash?.(); return ok(n > 0); }
    case 'wcraft': return ok(w.craft(id));
    case 'wcraft5': { let n = 0; while (n < 5 && w.craft(id)) n++; return ok(n > 0); }
    case 'wtgt': { const [r, s] = id.split(':'); W.fab.target[r] = Math.max(0, (W.fab.target[r] || 0) + (s === '+' ? (W.fab.target[r] >= 10 ? 5 : 1) : -((W.fab.target[r] || 0) > 10 ? 5 : 1))); return ok(true); }
    case 'wsell': { const [r, n] = id.split(':'); const got = w.sell(r, n === 'all' ? null : 1); if (got) G.sfx.cash?.(); return ok(got > 0); }
    case 'wuse': return ok(w.use(id));
    case 'wsellrule': W.sell[id] = !W.sell[id]; return ok(true);
    case 'wkeep': { const [r, s] = id.split(':'); const cur = W.keep[r] || 0, step = cur >= 100 ? 50 : cur >= 20 ? 10 : cur >= 5 ? 5 : 1; W.keep[r] = Math.max(0, cur + (s === '+' ? step : -step)); return ok(true); }
    case 'wup': { const done = w.upgrade(id); if (done) G.ui.toast?.(`${WUP_BY[id].name} built`); return ok(done); }
    case 'wawake': { const done = w.awaken(id); if (done) G.ui.toast?.(`${id[0].toUpperCase() + id.slice(1)} awakened: level cap +1`); return ok(done); }
  }
  return false;
}

// a short status for the HUD / camp hint
export function worksHint(G) {
  const w = G.works; if (!w.unlocked()) return '';
  const r = w.readyCount(); if (r && !G.S.works.up.harvester) return `${r} crop${r > 1 ? 's' : ''} ripe in the Garden`;
  const e = w.emptyCount(); if (e && CROP_IDS.some(k => w.n(CROPS[k].seed) > 0) && !G.S.works.up.harvester) return `${e} empty garden bed${e > 1 ? 's' : ''}: plant a seed`;
  return '';
}

export const WORKS_CSS = `
.wk-nav{display:flex;gap:6px;margin:0 0 8px;flex-wrap:wrap}.wk-nav button{min-height:44px;padding:0 14px}.wk-nav button.on{border-color:#8aff6a;color:#8aff6a}
.wk-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0 8px}.wk-row span{flex:1;min-width:180px;font-size:13px;opacity:.9}
.wk-bar{display:block;height:8px;background:rgba(0,0,0,.5);border:1px solid #3a3226;margin:4px 0}.wk-bar i{display:block;height:100%}
.wk-plot .c button{display:inline-flex;align-items:center;gap:4px}
.wk-chips{display:flex;flex-wrap:wrap;gap:6px}.wk-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border:1px solid #4a3f30;background:rgba(0,0,0,.35);font-size:12px}.wk-chip.dim{opacity:.4}
.wk-hint{border-left:4px solid #8aff6a;padding:6px 10px;background:rgba(0,0,0,.3);font-size:13px}
.wk-lines{display:flex;flex-direction:column;gap:4px;margin:0 0 8px}.wk-line{display:flex;align-items:center;gap:8px;font-size:13px}.wk-line .wk-bar{flex:1}
.wk-timers{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 8px;font-size:12px}.wk-t{display:inline-flex;align-items:center;gap:4px;color:#ffd36a}
.up .d span.ok,.up .c span.ok{color:#cfe8b0}.up .d span.no,.up .c span.no{color:#ff8a6a}
.wk-n{display:inline-block;min-width:28px;text-align:center}
.up .c.wk-rule{display:flex!important;align-items:center;gap:6px;flex-wrap:nowrap}.up .c.wk-rule button{min-width:44px;min-height:44px;padding:0;flex:0 0 44px}.wk-tog{display:inline-flex;align-items:center;gap:4px;font-size:12px;min-height:44px;flex:1 1 auto;min-width:0;line-height:1.15}.wk-tog input{flex:none}
body.touch .ov .card .up .c.wk-rule button{min-width:56px;min-height:56px;flex-basis:56px}body.touch .ov .card .wk-tog input[type=checkbox]{width:56px;height:56px}
.wk-dot{display:inline-block;border-radius:50%;background:#6a5a40;vertical-align:middle}
.up .d img.ico,.up .c img.ico,.up .t img.ico,.wk-chip img.ico,.wk-line img.ico{vertical-align:middle;margin-right:3px}
`;
