const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitetp/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); } catch (e) {} });
    await ctx.route('**/*', r => { const u = r.request().url();
      if (u.startsWith('http://localhost') || u.startsWith('https://raw.githubusercontent.com/Keyvaniath/bpleone-options-desk/')) return r.continue();
      if (/\/track$/.test(u)) return r.fulfill({ status: 200, body: '{}' });
      return r.abort(); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    for (const p of ['stocks.html', 'vol-sheet.html', 'open-plays.html', 'index.html?sym=NVDA', 'chart-screener.html', 'compare.html#AAPL-SPY', 'msft-options.html']) {
      await pg.goto(U + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      const o = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, links: [...document.querySelectorAll('a[href$="-options.html"]')].length, az: !!document.querySelector('a[href="stocks.html"]') }));
      console.log('PAGE ' + tag + ' ' + p + ' ' + JSON.stringify(o));
      if (tag === 'p' && p === 'stocks.html') await pg.screenshot({ path: '/tmp/shots/az-p.png', fullPage: false });
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs)); await ctx.close();
  }
  await b.close();
})();
