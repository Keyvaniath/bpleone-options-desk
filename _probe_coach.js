const { chromium } = require('playwright');
const PAGES = [['index', 'index.html'], ['aapl', 'index.html?sym=AAPL'], ['screener', 'chart-screener.html'], ['practice', 'practice.html'], ['learn', 'learn.html'], ['pick', 'ta-pick.html']];
(async () => {
  const b = await chromium.launch();
  for (const [name, url] of PAGES) for (const [w, h] of [[1280, 900], [390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8080/' + url); await p.waitForTimeout(3500);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const clutter = await p.evaluate(() => ['.ticker-tape', '#brain-status-bar', '.nav-actions', '#bp-auth-slot'].filter(s => { const e = document.querySelector(s); return e && e.offsetParent !== null; }));
    await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, fullPage: w > 500, type: 'jpeg', quality: 60 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx, 'clutter', clutter.join(',') || 'none');
  }
  await b.close();
})();
