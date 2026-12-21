const { chromium } = require('playwright');
const PAGES = [['pro-spy', 'index.html?sym=SPY', 'pro'], ['pro-aapl', 'index.html?sym=AAPL', 'pro'], ['pro-xom', 'index.html?sym=XOM', 'pro'], ['simple', 'index.html', 'simple']];
(async () => {
  const b = await chromium.launch();
  for (const [name, url, mode] of PAGES) for (const [w, h] of [[1280, 900], [390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(m => { try { localStorage.setItem('tk_mode', m); } catch (e) {} }, mode);
    await p.goto('http://localhost:8080/' + url); await p.waitForTimeout(6000);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const pro = await p.evaluate(() => { const e = document.getElementById('pro'); return e && !e.hidden ? (e.innerText || '').slice(0, 300).replace(/\s+/g, ' ') : 'hidden'; });
    await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, fullPage: true, type: 'jpeg', quality: 55 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx, 'PRO', pro);
  }
  await b.close();
})();
