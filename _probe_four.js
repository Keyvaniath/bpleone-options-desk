const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_site4/';
const pages = ['index.html', 'my-watchlist.html', 'compare.html', 'chart-screener.html', 'vol-sheet.html', 'ta-pick.html', 'open-plays.html', 'play-lessons.html', 'week.html', 'learn.html', 'drill.html', 'practice.html', 'about.html'];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const errs = [];
    for (const p of pages) {
      const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(p + ': ' + String(e.message).slice(0, 120)));
      await pg.goto(U + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      const i = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, top: [...document.querySelectorAll('.coach-links a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'), subw: (() => { const x = document.querySelector('.coach-sub-in'); return x ? x.scrollWidth + '/' + x.clientWidth : ''; })(), sub: [...document.querySelectorAll('.coach-sub a')].map(a => { const r = a.getBoundingClientRect(); return a.textContent + (a.classList.contains('on') ? '*' : '') + (r.right > innerWidth + 1 ? '>' : ''); }).join('|') }));
      console.log(`PAGE ${tag} ${p} over=${i.over} top=${i.top} sub=${i.sub} w=${i.subw}`);
      if (tag === 'p' && ['index.html', 'compare.html'].includes(p)) await pg.screenshot({ path: `/tmp/shots/${tag}-${p.replace('.html', '')}.jpg`, type: 'jpeg', quality: 45 });
      await pg.close();
    }
    // first-time visitor flow
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push('flow: ' + String(e.message).slice(0, 120)));
    const step = async (what, fn) => { try { await fn(); console.log(`  FLOW ${tag} ok: ${what} -> ${pg.url().split('/').pop()}`); } catch (e) { console.log(`  FLOW ${tag} FAIL: ${what}: ${e.message.slice(0, 120)}`); } };
    await pg.goto(U + 'index.html', { waitUntil: 'networkidle' });
    await step('Today sub-tab to My watchlist', async () => { await pg.click('.coach-sub a[href="my-watchlist.html"]'); await pg.waitForSelector('.mw-card'); });
    await step('add NVDA and CVX', async () => { await pg.selectOption('#mwAddSel', 'NVDA'); await pg.waitForSelector('#mw-NVDA'); await pg.selectOption('#mwAddSel', 'CVX'); await pg.waitForSelector('#mw-CVX'); });
    await step('NVDA card Compare link', async () => { await pg.click('#mw-NVDA a[href^="compare.html"]'); await pg.waitForSelector('.cp-say'); console.log('    SAY ' + await pg.$eval('.cp-say p', e => e.textContent) + ' ADD=' + await pg.$$eval('.cp-add', a => a.map(x => x.textContent).join(','))); });
    await step('Compare: pick MSTR and add it', async () => { await pg.selectOption('#cpB', 'MSTR'); await pg.waitForFunction(() => /MSTR/.test(document.querySelector('.cp-say p').textContent)); await pg.click('.cp-add'); await pg.waitForTimeout(800); console.log('    saved=' + await pg.evaluate(() => localStorage.getItem('tk_watch')) + ' addLeft=' + await pg.$$eval('.cp-add', a => a.length)); });
    await step('back to watchlist, CVX What if link', async () => { await pg.goto(U + 'my-watchlist.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('#mw-CVX'); await pg.click('#mw-CVX a[href^="open-plays.html#whatif"]'); await pg.waitForSelector('#play-CVX .opb-whatif[open] .wf-big', { timeout: 15000 }); await pg.waitForTimeout(1600); console.log('    WF ' + await pg.$eval('#play-CVX .wf-big', e => e.textContent) + ' scrollY=' + await pg.evaluate(() => scrollY) + ' inView=' + await pg.$eval('#play-CVX', e => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })); if (tag === 'p') await pg.screenshot({ path: `/tmp/shots/p-whatif-from-watch.jpg`, type: 'jpeg', quality: 45 }); });
    await step('Plays sub-tab Week in review', async () => { await pg.click('.coach-sub a[href="week.html"]'); await pg.waitForSelector('.wr-week'); console.log('    ' + await pg.$eval('.wr-week', e => e.textContent)); });
    await step('Screener tabs', async () => { await pg.click(tag === 'p' ? '.mobile-tab-bar a[href="chart-screener.html"]' : '.coach-links a[href="chart-screener.html"]'); await pg.waitForSelector('.coach-sub'); await pg.click('.coach-sub a[href="compare.html"]'); await pg.waitForSelector('.cp-say'); });
    console.log(`  errs=${JSON.stringify(errs)}`);
    await ctx.close();
  }
  await b.close();
})();
