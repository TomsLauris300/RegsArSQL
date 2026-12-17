// DOM HUD, toasts, goals, the workshop and the exchange.
import {
  UPGRADES, UPGRADE_TABS, MODS, MOD_MAX, FUSIONS, FUSION_LVL, modCost, upgradeCost, carryCap, stratumOf, layerZ, fusionsOf,
  GOODS, GOOD_NAME, PERKS, perkCost, shardsFor, PRESTIGE_MIN_LAYER, SLOT_C_COST, BLOCKS, BLOCK_INFO, isBossLayer,
} from './config.js';
import { priceOf, sell } from './automation.js';

const $ = id => document.getElementById(id);
export const fmt = n => n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.floor(n).toString();
const SLOTS = ['A', 'B', 'C'];

export class UI {
  constructor(G) {
    this.G = G; this.cache = {}; this.tab = 'Launcher'; this.mode = 'workshop'; this.confirmReset = false;
    $('tabs').addEventListener('click', e => { const t = e.target.closest('button'); if (t) { this.tab = t.dataset.tab; this.confirmReset = false; G.sfx.ui(); this.renderShop(); } });
    $('shopBody').addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) this.act(b.dataset.act, b.dataset.id); });
  }
  set(id, v, prop = 'textContent') { if (this.cache[id + prop] === v) return; this.cache[id + prop] = v; $(id)[prop] = v; }
  show(id, on) { const k = id + 'disp'; if (this.cache[k] === on) return; this.cache[k] = on; $(id).style.display = on ? '' : 'none'; }

  toast(text) {
    const box = $('toasts'); const d = document.createElement('div'); d.className = 'toast p'; d.textContent = text; box.appendChild(d);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => d.remove(), 3400);
  }

  goal() {
    const S = this.G.S, t = S.tutorial;
    const steps = [
      'Walk into <span>THE BORE</span> and hold <span>left click</span> to fire. Balls bounce at a perfect mirror angle: bank them off walls for <span>Ricochet</span> damage',
      'Walk over the glowing drops to <span>collect</span> them',
      'Ride the <span>cart [E]</span> back to camp, then unload at the <span>REFINERY [E]</span>',
      'Refined goods wait in the warehouse. Sell them at the <span>EXCHANGE [E]</span> when prices are good',
      'Spend credits in the <span>WORKSHOP [Tab]</span>. Accuracy tightens your aim',
    ];
    if (t < steps.length) return steps[t];
    const n = S.layer;
    if (isBossLayer(n)) return `<span>WARDEN</span> guards layer ${n}. Its armored core halves plain hits: <span>Blast, Pierce and Acid</span> hit in full`;
    const next = Math.ceil(n / 10) * 10;
    let g = `Break <span>layer ${n}</span>. Warden at layer ${next}`;
    if (shardsFor(S.maxLayer, S.wardens) > 0) g += `<br>Depth Reset ready: <span>${shardsFor(S.maxLayer, S.wardens)} shards</span> (Workshop, Deep Core)`;
    return g;
  }

  update() {
    const G = this.G, S = G.S;
    const st = stratumOf(S.layer); const F = G.layers.front();
    this.set('stratum', st.name.toUpperCase());
    this.set('layer', 'LAYER ' + S.layer);
    this.set('depth', `${-layerZ(S.layer)} m deep · you: ${Math.max(0, Math.round(-G.player.pos.z))} m`);
    const boss = G.layers.boss();
    const integ = boss ? Math.round(boss.hp / boss.max * 100) : F ? Math.round(F.alive / F.total * 100) : 0;
    if (this.cache.integW !== integ) { this.cache.integW = integ; $('integ').style.width = integ + '%'; }
    this.set('integT', boss ? `WARDEN core ${fmt(boss.hp)} / ${fmt(boss.max)}` : `Integrity ${integ}% · breaks at 20%`);
    if (this.cache.boss !== !!boss) { this.cache.boss = !!boss; $('integ').classList.toggle('boss', !!boss); }
    this.set('cr', fmt(S.credits));
    this.set('sack', `${S.carryN}/${carryCap(S.up.carry)}`);
    this.set('cScrap', fmt(S.carry.scrap)); this.set('cOre', fmt(S.carry.ore)); this.set('cCrys', fmt(S.carry.crystal)); this.set('cGold', fmt(S.carry.gold));
    const q = S.queue.ore + S.queue.crystal + S.queue.gold;
    this.set('ware', `${fmt(S.ware.bar)} bar · ${fmt(S.ware.lens)} lens · ${fmt(S.ware.ingot)} ingot${q >= 1 ? ` · ${fmt(q)} refining` : ''}`);
    this.set('goal', this.goal(), 'innerHTML');
    const rec = G.balls.recipe();
    for (let i = 0; i < 3; i++) {
      const id = S.recipe[i], el = 'slot' + SLOTS[i];
      if (i === 2 && !S.slotC) { this.show(el, false); continue; }
      this.show(el, true);
      this.set(el, id ? `${MODS[id].name}<br>Lv ${S.mods[id]}` : `empty<br><span class="small">Ball Lab</span>`, 'innerHTML');
    }
    const fl = Object.values(rec.fus);
    this.set('fusion', fl.length ? 'FUSION: ' + fl.map(f => f.name).join(' + ') : `No fusion · two mods at Lv ${FUSION_LVL}`);
    const c = G.comboN;
    this.show('combo', c >= 3); this.set('comboN', 'x' + c + (c >= 10 ? `  +${Math.round((G.comboMul() - 1) * 100)}% dmg` : ''));
    const pw = G.power; const act = [];
    if (pw.multi > 0) act.push(`MULTIBALL ${pw.multi.toFixed(0)}s`); if (pw.over > 0) act.push(`OVERCHARGE ${pw.over.toFixed(0)}s`);
    if (pw.rapid > 0) act.push(`RAPID ${pw.rapid.toFixed(0)}s`); if (pw.vacuum > 0) act.push('VACUUM');
    if (pw.laser > 0) act.push(`LASER SIGHT ${pw.laser.toFixed(0)}s`); if (pw.gold > 0) act.push(`GOLD FEVER ${pw.gold.toFixed(0)}s`);
    this.show('power', act.length > 0); this.set('power', act.join(' · '));
    const pr = G.player.prompt;
    this.show('prompt', !!pr); if (pr) this.set('prompt', pr, 'innerHTML');
    // crosshair opens with the real spread cone
    const fov = G.camera.fov * Math.PI / 360;
    const px = Math.round(Math.tan(G.player.spreadNow() * Math.PI / 180) / Math.tan(fov) * innerHeight / 2);
    const sz = Math.max(14, 2 * px + 10) + 'px';
    if (this.cache.cross !== sz) { this.cache.cross = sz; $('cross').style.width = $('cross').style.height = sz; }
    this.set('relics', S.relics ? `${S.relics} relic${S.relics > 1 ? 's' : ''} · +${S.relics * 3}% value` : '');
    this.show('relicRow', S.relics > 0);
  }

  // ---------- shared ----------
  canPay(c) { const S = this.G.S; return S.credits >= c[0] && S.ware.bar >= (c[1] || 0) && S.ware.lens >= (c[2] || 0); }
  pay(c) { const S = this.G.S; S.credits -= c[0]; S.ware.bar -= c[1] || 0; S.ware.lens -= c[2] || 0; }
  costHtml(c) {
    const S = this.G.S; const parts = [];
    parts.push(`<span class="cost ${S.credits >= c[0] ? '' : 'no'}">${fmt(c[0])} cr</span>`);
    if (c[1]) parts.push(`<span class="cost ${S.ware.bar >= c[1] ? '' : 'no'}">${c[1]} bar</span>`);
    if (c[2]) parts.push(`<span class="cost ${S.ware.lens >= c[2] ? '' : 'no'}">${c[2]} lens</span>`);
    return parts.join(' + ');
  }
  tabs() {
    const S = this.G.S;
    if (this.mode === 'exchange') return ['Market', 'Contracts'];
    const t = [...UPGRADE_TABS.slice(0, 2), 'Ball Lab', ...UPGRADE_TABS.slice(2)];
    if (S.deepest >= PRESTIGE_MIN_LAYER || S.resets > 0) t.push('Deep Core');
    t.push('Codex');
    return t;
  }
  open(mode) {
    this.mode = mode; const tabs = this.tabs();
    if (!tabs.includes(this.tab)) this.tab = tabs[0];
    this.set('shopTitle', mode === 'exchange' ? 'EXCHANGE' : 'WORKSHOP');
    this.set('bClose', mode === 'exchange' ? 'Close (E)' : 'Close (Tab)');
    this.renderShop();
  }

  renderShop() {
    const S = this.G.S;
    $('wallet').innerHTML = `<span>Credits <b>${fmt(S.credits)}</b></span><span>Bars <b>${fmt(S.ware.bar)}</b></span><span>Lenses <b>${fmt(S.ware.lens)}</b></span><span>Ingots <b>${fmt(S.ware.ingot)}</b></span>${S.shards || S.resets ? `<span>Core shards <b>${S.shards}</b></span>` : ''}`;
    $('tabs').innerHTML = this.tabs().map(t => `<button data-tab="${t}" class="${t === this.tab ? 'on' : ''}">${t}</button>`).join('');
    const fn = { 'Ball Lab': this.lab, 'Deep Core': this.core, Codex: this.codex, Market: this.market, Contracts: this.contracts }[this.tab] || this.upgrades;
    $('shopBody').innerHTML = fn.call(this);
  }

  upgrades() {
    const S = this.G.S; const disc = 0.04 * S.perks.thrift;
    return '<div class="grid">' + UPGRADES.filter(u => u.cat === this.tab).map(u => {
      const l = S.up[u.id];
      const max = l >= u.max; const c = [upgradeCost(u, l, disc)];
      const btn = max ? '<span class="small">MAX LEVEL</span>' : `<button data-act="up" data-id="${u.id}" ${this.canPay(c) ? '' : 'disabled'}>Buy</button> ${this.costHtml(c)}`;
      return `<div class="up"><div class="t"><span>${u.name}</span><span class="small">Lv ${l}/${u.max}</span></div><div class="d">Now: ${u.desc(l)}${max ? '' : `<br>Next: ${u.desc(l + 1)}`}</div><div class="c">${btn}</div></div>`;
    }).join('') + '</div>';
  }

  lab() {
    const S = this.G.S;
    const slots = S.slotC ? 3 : 2;
    let html = `<p class="small" style="margin:0 0 8px">Load mods into slots. Two matching mods at Lv ${FUSION_LVL}+ fuse into a named ball.${S.slotC ? ' Three slots can run up to three fusions at once.' : ''}</p>`;
    if (!S.slotC) html += `<div class="up" style="margin-bottom:10px"><div class="t"><span>Slot C</span><span class="small">locked</span></div><div class="d">A third mod slot. Three mods can make up to three fusions.</div><div class="c"><button data-act="slotC" ${this.canPay(SLOT_C_COST) ? '' : 'disabled'}>Unlock</button> ${this.costHtml(SLOT_C_COST)}</div></div>`;
    html += '<div class="grid">' + Object.keys(MODS).map(id => {
      const m = MODS[id], l = S.mods[id];
      let btn;
      if (l === 0) { const c = m.unlock; btn = `<button data-act="unlock" data-id="${id}" ${this.canPay(c) ? '' : 'disabled'}>Unlock</button> ${this.costHtml(c)}`; }
      else if (l >= MOD_MAX) btn = '<span class="small">MAX LEVEL</span>';
      else { const c = modCost(id, l); btn = `<button data-act="mod" data-id="${id}" ${this.canPay(c) ? '' : 'disabled'}>Upgrade</button> ${this.costHtml(c)}`; }
      const eq = l > 0 ? '<span class="small">Slot</span>' + SLOTS.slice(0, slots).map((s, i) => `<button data-act="slot${i}" data-id="${id}" ${S.recipe[i] === id ? 'disabled' : ''}>${s}</button>`).join('') : '';
      const sw = `<i class="sw" style="background:#${m.color.toString(16).padStart(6, '0')}"></i>`;
      return `<div class="up"><div class="t"><span>${sw}${m.name}</span><span class="small">${l ? 'Lv ' + l + '/' + MOD_MAX : 'locked'}</span></div><div class="d">${m.desc(Math.max(1, l))}</div><div class="c">${btn}</div><div class="c">${eq}</div></div>`;
    }).join('') + '</div>';
    const active = fusionsOf(S.slotC ? S.recipe : S.recipe.slice(0, 2), S.mods).map(f => f.id);
    html += `<h2 style="font-size:26px;margin:16px 0 6px">FUSIONS ${S.fusionsSeen.length}/${FUSIONS.length}</h2><div class="grid">` + FUSIONS.map(f => {
      const seen = S.fusionsSeen.includes(f.id), on = active.includes(f.id);
      const req = `${MODS[f.a].name} ${Math.min(S.mods[f.a], FUSION_LVL)}/${FUSION_LVL} + ${seen ? MODS[f.b].name + ' ' + Math.min(S.mods[f.b], FUSION_LVL) + '/' + FUSION_LVL : '???'}`;
      return `<div class="up ${on ? 'act' : ''}"><div class="t"><span>${seen ? f.name : '???'}</span><span class="small">${on ? 'ACTIVE' : ''}</span></div><div class="d">${req}${seen ? '<br>' + f.desc : ''}</div></div>`;
    }).join('') + '</div>';
    return html;
  }

  core() {
    const S = this.G.S; const gain = shardsFor(S.maxLayer, S.wardens);
    let html = `<div class="up" style="margin-bottom:12px"><div class="t"><span>DEPTH RESET</span><span class="small">deepest this run: layer ${S.maxLayer}</span></div>
      <div class="d">Seal the Bore and start again from the top. You keep Core shards, perks, relics and discovered fusions. Credits, goods, workshop upgrades and mods reset.<br>
      Shards = ((deepest - 10) / 2)^1.3 + 2 per Warden this run. Reset now for <b style="color:var(--acc)">${gain}</b> shard${gain === 1 ? '' : 's'}.</div>
      <div class="c"><button class="go" data-act="reset" ${gain > 0 ? '' : 'disabled'}>${this.confirmReset ? 'Click again to confirm' : gain > 0 ? 'Depth Reset' : `Reach layer ${PRESTIGE_MIN_LAYER}`}</button></div></div>`;
    html += '<div class="grid">' + PERKS.map(p => {
      const l = S.perks[p.id], max = l >= p.max, c = perkCost(p, l);
      const btn = max ? '<span class="small">MAX LEVEL</span>' : `<button data-act="perk" data-id="${p.id}" ${S.shards >= c ? '' : 'disabled'}>Buy</button> <span class="cost ${S.shards >= c ? '' : 'no'}">${c} shard${c === 1 ? '' : 's'}</span>`;
      return `<div class="up"><div class="t"><span>${p.name}</span><span class="small">Lv ${l}/${p.max}</span></div><div class="d">Now: ${p.desc(l)}${max ? '' : `<br>Next: ${p.desc(l + 1)}`}</div><div class="c">${btn}</div></div>`;
    }).join('') + '</div>';
    return html;
  }

  codex() {
    const S = this.G.S, st = S.stats;
    const rows = [['Blocks broken', fmt(st.blocks)], ['Credits earned', fmt(st.earned)], ['Shots fired', fmt(st.shots)], ['Best combo', 'x' + st.bestCombo],
      ['Deepest layer ever', S.deepest], ['Depth resets', S.resets], ['Relics', S.relics], ['Time played', Math.floor(st.time / 60) + ' min']];
    let html = '<div class="grid">' + rows.map(([a, b]) => `<div class="up"><div class="t"><span>${a}</span><span>${b}</span></div></div>`).join('') + '</div>';
    html += '<h2 style="font-size:26px;margin:16px 0 6px">BLOCKS</h2><div class="grid">' + Object.keys(BLOCKS).map(k => {
      const n = st.kinds[k] || 0; const known = n > 0;
      return `<div class="up"><div class="t"><span>${known ? BLOCKS[k].name : '???'}</span><span class="small">${n} broken</span></div><div class="d">${known ? (BLOCK_INFO[k] || 'Plain rock. Drops scrap.') : 'Not found yet'}</div></div>`;
    }).join('') + '</div>';
    return html;
  }

  market() {
    const S = this.G.S;
    let html = '<p class="small" style="margin:0 0 8px">Prices drift. Dumping a lot at once dents the price; it recovers over time.</p><div class="grid">';
    html += GOODS.map(g => {
      const n = Math.floor(S.ware[g]), p = priceOf(this.G, g), m = S.market[g], tr = S.trend[g];
      const arrow = tr > 0.01 ? 'rising' : tr < -0.01 ? 'falling' : 'steady';
      return `<div class="up"><div class="t"><span>${GOOD_NAME[g]}</span><span class="${m >= 1 ? 'up1' : 'dn1'}">${arrow} x${m.toFixed(2)}</span></div><div class="d">${fmt(n)} in stock · ${p.toFixed(1)} cr each<br>Worth ${fmt(n * p)} cr now</div><div class="c"><button data-act="sell" data-id="${g}" ${n > 0 ? '' : 'disabled'}>Sell all</button></div></div>`;
    }).join('') + '</div>';
    html += `<div class="c" style="margin-top:12px"><button class="go" data-act="sellall">Sell everything</button></div>`;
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

  act(a, id) {
    const G = this.G, S = G.S;
    if (a === 'up') { const u = UPGRADES.find(x => x.id === id); const c = [upgradeCost(u, S.up[id], 0.04 * S.perks.thrift)]; if (S.up[id] >= u.max || !this.canPay(c)) return G.sfx.deny(); this.pay(c); S.up[id]++; G.sfx.buy(); G.onUpgrade(id); }
    if (a === 'unlock') { const c = MODS[id].unlock; if (!this.canPay(c)) return G.sfx.deny(); this.pay(c); S.mods[id] = 1; G.sfx.buy(); const free = S.recipe.findIndex((x, i) => !x && (i < 2 || S.slotC)); if (free >= 0) S.recipe[free] = id; this.toast(`${MODS[id].name} unlocked`); }
    if (a === 'mod') { const c = modCost(id, S.mods[id]); if (!this.canPay(c)) return G.sfx.deny(); this.pay(c); S.mods[id]++; G.sfx.buy(); }
    if (a === 'slotC') { if (!this.canPay(SLOT_C_COST)) return G.sfx.deny(); this.pay(SLOT_C_COST); S.slotC = true; G.sfx.power(); this.toast('SLOT C ONLINE'); }
    if (/^slot\d$/.test(a)) {
      const i = +a[4]; const o = S.recipe.indexOf(id);
      if (o >= 0) S.recipe[o] = S.recipe[i];
      S.recipe[i] = id; G.sfx.ui();
    }
    if (a === 'perk') { const p = PERKS.find(x => x.id === id); const c = perkCost(p, S.perks[id]); if (S.shards < c || S.perks[id] >= p.max) return G.sfx.deny(); S.shards -= c; S.perks[id]++; G.sfx.buy(); G.onUpgrade(id); }
    if (a === 'reset') { if (!this.confirmReset) { this.confirmReset = true; G.sfx.ui(); } else { this.confirmReset = false; G.depthReset(); return; } }
    if (a === 'sell' || a === 'sellall') { const got = sell(G, a === 'sell' ? id : null); if (got > 0) { G.sfx.cash(); this.toast(`Sold for ${fmt(got)} cr`); if (S.tutorial === 3) S.tutorial = 4; } else G.sfx.deny(); }
    if (a === 'claim') G.claimContract(+id);
    const rec = S.slotC ? S.recipe : S.recipe.slice(0, 2);
    for (const f of fusionsOf(rec, S.mods)) if (!S.fusionsSeen.includes(f.id)) { S.fusionsSeen.push(f.id); this.toast(`FUSION DISCOVERED: ${f.name}`); G.sfx.power(); }
    if (S.tutorial === 4 && this.mode === 'workshop' && (a === 'up' || a === 'mod' || a === 'unlock')) S.tutorial = 5;
    this.renderShop(); G.save();
  }
}
