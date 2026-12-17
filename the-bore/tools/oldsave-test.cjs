// Old saves must still load: loads every fixture in tools/fixtures into the current build, plays 20 s,
// and checks for page errors, NaN state and a sane player position.
//   NODE_PATH=$(npm root -g) node tools/oldsave-test.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const FILE = 'file://' + path.resolve(__dirname, '../dist/index.html');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  let fail = 0;
  for (const f of fs.readdirSync(path.join(__dirname, 'fixtures')).filter(f => f.endsWith('.json'))) {
    const raw = fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript(r => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('the-bore-save-v2', r); sessionStorage.setItem('seeded', '1'); } }, raw);
    await page.goto(FILE); await page.waitForTimeout(600); await page.click('#bPlay');
    const r = await page.evaluate(() => { const G = window.__bore, S = G.S; G.input.fire = true; for (let i = 0; i < 600; i++) G.tick(1 / 30);
      const F = G.layers.front(); return { ok: Number.isFinite(S.credits) && Number.isFinite(G.player.pos.z) && (!F || G.player.pos.z > F.z), layer: S.layer, z: G.player.pos.z }; });
    const bad = errs.length || !r.ok; fail += bad ? 1 : 0;
    console.log(`${bad ? 'FAIL' : 'ok  '} ${f} ${JSON.stringify(r)} ${errs.slice(0, 3).join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); process.exit(fail ? 1 : 0);
})();
