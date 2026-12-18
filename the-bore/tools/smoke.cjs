// Rendered smoke test: the bots run headless (G.noRender), so bugs that only live in the render
// path slip past them. This plays the real rendered game on a phone and a desktop viewport:
// ride, fire, ride back, unload, open every shop tab and Works view, visit the camp stations,
// trigger each prestige cinematic, and fails on any page or console error.
//   NODE_PATH=$(npm root -g) node tools/smoke.cjs [--shots dir]
const { chromium } = require('playwright');
const path = require('path');
const FILE = 'file://' + path.resolve(process.env.BORE_FILE || path.resolve(__dirname, '../dist/index.html'));
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;

async function run(browser, name, opt) {
  const page = await browser.newPage(opt);
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const step = async (label, fn, wait = 600, arg) => {
    try { await page.evaluate(fn, arg); } catch (e) { errs.push(`${label}: ${e.message}`); }
    await page.waitForTimeout(wait);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${label}.png`) });
  };
  await page.goto(FILE); await page.waitForTimeout(900);
  await page.click('#bPlay'); await page.waitForTimeout(700);
  await step('ride-front', () => window.__bore.api.ride(true), 3500);
  await step('fire', () => { const G = window.__bore; G.player.pitch = 0; G.input.fire = true; }, 5000);
  await step('fire-stop', () => { window.__bore.input.fire = false; }, 300);
  await step('ride-back', () => { const G = window.__bore, S = G.S; S.carry = { scrap: 4, ore: 8, crystal: 3, gold: 1 }; S.carryC = { ...S.carry }; S.carryN = 16; G.api.ride(false); }, 3500);
  await step('unload', () => window.__bore.api.unload(), 2500);
  await step('ride-again', () => window.__bore.api.ride(true), 3500);
  await step('back-to-camp', () => window.__bore.api.ride(false), 3500);
  // mid-game state so every tab and system is open
  await step('setup', () => {
    const G = window.__bore, S = G.S;
    Object.assign(S, { deepest: 120, maxLayer: 70, credits: 1e9, resets: 3, shards: 500 });
    S.asc.n = 2; S.breach.n = 1; S.legacy.total = 5; S.legacy.marks = 5;
    Object.assign(S.ware, { bar: 5000, lens: 2000, ingot: 800, scrap: 5000 });
    const W = S.works; Object.assign(W.st, { soil: 60, compost: 8, fossil: 4, geode: 3, stariron: 4, amber: 2, voidpearl: 1, rootseed: 3, sporeseed: 2, emberseed: 1, glowseed: 1, rootmoss: 12, glowcap: 6, firepetal: 3, fernglass: 2, plate: 9, coil: 3, ration: 2, fuelcell: 2, flux: 1, drillbit: 1, catalyst: 1 });
    for (const k in W.st) W.seen[k] = 1; W.found = 10; Object.assign(W.up, { beds: 2, lamps: 2, harvester: 1, loader: 1, brokers: 1, irrig: 1 });
    G.works.ensurePlots(); W.plots.forEach((P, i) => { const c = ['rootmoss', 'glowcap', 'firepetal', 'fernglass'][i % 4]; Object.assign(P, { crop: c, t: i % 2 ? 9999 : 30, need: 300, fert: i % 3 ? 1 : 0 }); });
    G.works.craft('plate'); G.works.craft('coil');
    G.refresh();
  }, 300);
  const tabs = await page.evaluate(() => { const G = window.__bore; G.ui.mode = 'workshop'; return G.ui.tabs(); });
  for (const t of tabs) await step('tab-' + t.replace(/\W/g, ''), t => window.__bore.api.openShop('workshop', t), 400, t);
  for (const sub of ['Garden', 'Fabricator', 'Stores', 'Upgrades']) await step('works-' + sub, sub => window.__bore.api.openShop('workshop', 'Works', sub), 400, sub);
  // tap every enabled Works button once (actions must never throw)
  await step('works-buttons', () => { const G = window.__bore; for (const sub of ['Garden', 'Fabricator', 'Stores', 'Upgrades']) { G.api.openShop('workshop', 'Works', sub); for (const b of [...document.querySelectorAll('#shopBody button[data-act]')].slice(0, 40)) if (!b.disabled && b.dataset.act[0] === 'w') G.ui.act(b.dataset.act, b.dataset.id); } }, 400);
  await step('exchange', () => { const G = window.__bore; G.api.closeShop(true); G.api.openShop('exchange'); }, 500);
  await step('lab', () => { const G = window.__bore; G.api.closeShop(true); G.api.openShop('lab'); }, 500);
  await step('close', () => window.__bore.api.closeShop(true), 300);
  for (const [st, look] of [['garden', [0, 11.8, Math.PI]], ['fabricator', [10.3, 11.0, -0.09]]]) {
    await step('station-' + st, ([x, z, yaw]) => { const G = window.__bore; G.player.pos.set(x, 0, z); G.player.yaw = yaw; G.player.pitch = -0.15; }, 1200, look);
  }
  // prestige cinematics (each tier), with the report card
  await step('reset', () => { const G = window.__bore; G.S.maxLayer = 60; G.depthReset(); }, 4500);
  await step('report-close', () => document.querySelector('#bReport')?.click(), 600);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-end.png`) });
  const calls = await page.evaluate(() => window.__bore.pipeline?.calls ?? -1);
  await page.close();
  return { errs, calls };
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  let bad = 0;
  for (const [name, opt] of [['phone', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }], ['desktop', { viewport: { width: 1280, height: 720 } }]]) {
    const r = await run(browser, name, opt);
    console.log(`[${name}] draw calls ${r.calls} · errors: ${r.errs.length ? '\n  ' + r.errs.slice(0, 8).join('\n  ') : 'none'}`);
    bad += r.errs.length;
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
