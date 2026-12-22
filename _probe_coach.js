const { chromium } = require('playwright');
const T = Date.parse('2026-12-22T17:00:00Z');
const quotes = (last, hi, lo) => ({ quotes: { SPY: { last, ts: T - 6 * 60000, dayHigh: hi, dayLow: lo }, QQQ: { last: 680, ts: T - 6 * 60000, dayHigh: 682, dayLow: 676 } } });
const barsF = { bars: { SPY: [], QQQ: [] } };
const PAGES = [
  ['hold', 'ta-pick.html', quotes(735, 737, 730)],
  ['stop', 'ta-pick.html', quotes(740, 745.4, 730)],
  ['stale', 'ta-pick.html', { quotes: {} }],
  ['today-hold', 'index.html?sym=SPY', quotes(735, 737, 730)]];
(async () => {
  const b = await chromium.launch();
  for (const [name, url, q] of PAGES) for (const [w, h] of [[1280, 900], [390, 844]]) {
    if (name !== 'hold' && w === 1280) continue;
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date(T));
    await p.route('**/brain/quotes**', r => r.fulfill({ json: q }));
    await p.route('**/brain/bars**', r => r.fulfill({ json: barsF }));
    await p.goto('http://localhost:8080/' + url); await p.waitForTimeout(7000);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const txt = await p.evaluate(() => { const e = document.getElementById('pickSPY') || document.getElementById('pick'); return e ? (e.innerText || '').slice(0, 500).replace(/\s+/g, ' ') : 'none'; });
    await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, fullPage: false, type: 'jpeg', quality: 60 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx, 'TEXT', txt);
  }
  await b.close();
})();
