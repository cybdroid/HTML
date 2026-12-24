/* Browser-Rauchtest ueber file:// (wie im APK-WebView).
 * node tools/smoke.js --query "auto=gemgrab&bot=1" --shots 4,10 --out /pfad --w 960 --h 432 [--file dist/index.html] [--touch] [--eval "js"] */
'use strict';
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] || '').startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1]; };
(async () => {
  const w = +arg('w', 960), h = +arg('h', 432), out = arg('out', '/tmp/ka-smoke');
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + (e.stack || e)));
  p.on('requestfailed', r => errs.push('fehlt: ' + r.url().slice(0, 160)));
  p.on('request', r => { if (/^https?:/.test(r.url())) errs.push('NETZZUGRIFF: ' + r.url()); });
  const q = arg('query', '');
  await p.goto('file://' + path.resolve(__dirname, '..', arg('file', 'index.html')) + (q && q !== true ? '?' + q : ''));
  const t0 = Date.now();
  // Bricht sofort ab, sobald der Start fehlschlaegt - nicht erst nach dem Zeitlimit
  try {
    await p.waitForFunction(() => window.__KA_READY === true || (window.KA && KA.App && KA.App.errors.some(e => e.startsWith('Boot:'))), null, { timeout: +arg('timeout', 45) * 1000 });
    if (!await p.evaluate(() => window.__KA_READY === true)) throw new Error('Boot-Fehler');
    console.log('bereit nach ' + (Date.now() - t0) + 'ms');
  }
  catch (e) { console.log('NICHT BEREIT nach ' + (Date.now() - t0) + 'ms: ' + await p.evaluate(() => (document.getElementById('boot-text') || {}).textContent)); }
  const ev = arg('eval'); if (ev && ev !== true) console.log('eval:', JSON.stringify(await p.evaluate(ev)));
  let t = 0;
  for (const s of String(arg('shots', '1')).split(',').map(Number)) {
    await p.waitForTimeout(Math.max(0, (s - t) * 1000)); t = s;
    const f = path.join(out, 'shot-' + s + '.png'); await p.screenshot({ path: f }); console.log('Bild ' + f);
  }
  const app = await p.evaluate(() => window.KA && KA.App ? { state: KA.App.state, fps: +KA.App.fps.toFixed(1), errors: KA.App.errors, simT: KA.App.sim && KA.App.sim.time } : null);
  console.log('App:', JSON.stringify(app, null, 1));
  const uniq = [...new Set(errs)];
  console.log(uniq.length ? 'PROBLEME:\n' + uniq.slice(0, 25).join('\n') : 'keine Konsolenfehler');
  await b.close();
  process.exit(uniq.length || !app || app.errors.length ? 1 : 0);
})();
