const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitemw/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    await pg.goto(U + 'my-watchlist.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.mw-card', { timeout: 30000 });
    const info = async () => pg.evaluate(() => ({ cards: [...document.querySelectorAll('.mw-card b')].map(x => x.textContent).join(','), note: (document.querySelector('.mw-note') || {}).textContent, over: document.documentElement.scrollWidth - innerWidth, sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|') }));
    console.log(`WL ${tag} start ` + JSON.stringify(await info()));
    await pg.selectOption('#mwAddSel', 'AAPL'); await pg.waitForSelector('#mw-AAPL', { timeout: 20000 });
    await pg.selectOption('#mwAddSel', 'CVX'); await pg.waitForSelector('#mw-CVX', { timeout: 20000 });
    await pg.selectOption('#mwAddSel', 'MSTR'); await pg.waitForSelector('#mw-MSTR', { timeout: 20000 });
    console.log(`WL ${tag} added ` + JSON.stringify(await info()));
    for (const s of ['SPY', 'CVX']) console.log(`  CARD ${s} ` + await pg.$eval('#mw-' + s + ' .mw-lines', e => e.innerText.replace(/\n+/g, ' | ')));
    await pg.$eval('#mw-CVX .mw-pro', d => d.open = true); await pg.waitForTimeout(200);
    console.log(`  PRO CVX ` + await pg.$eval('#mw-CVX .mw-pro', e => e.innerText.replace(/\n+/g, ' | ').slice(0, 400)));
    console.log(`  over=${await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)} saved=${await pg.evaluate(() => localStorage.getItem('tk_watch'))}`);
    await pg.screenshot({ path: `/tmp/shots/${tag}-watch.jpg`, type: 'jpeg', quality: 45, fullPage: true });
    await pg.click('#mw-MSTR .mw-rm'); await pg.waitForTimeout(800);
    console.log(`WL ${tag} removed ` + JSON.stringify(await info()) + ' saved=' + await pg.evaluate(() => localStorage.getItem('tk_watch')));
    await pg.reload({ waitUntil: 'networkidle' }); await pg.waitForSelector('#mw-CVX'); console.log(`WL ${tag} after reload ` + (await info()).cards);
    // Today page shows the same list and the new link
    const t = await ctx.newPage(); t.on('pageerror', e => errs.push('today: ' + String(e.message).slice(0, 120)));
    await t.goto(U + 'index.html', { waitUntil: 'networkidle' }); await t.waitForTimeout(1500);
    console.log(`  TODAY picker=${await t.$$eval('#sym option', o => o.map(x => x.textContent).join(','))} link=${await t.$$eval('.cb-wl-all', a => a.length)}`);
    await t.click('.cb-wl-all'); await t.waitForSelector('.mw-card'); console.log('  TODAY link -> ' + t.url().split('/').pop());
    console.log(`  errs=${JSON.stringify(errs)}`);
    await ctx.close();
  }
  await b.close();
})();
