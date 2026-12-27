const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_siteall/';
const PAGES = ['index.html', 'my-watchlist.html', 'chart-screener.html', 'vol-sheet.html', 'compare.html', 'practice.html', 'month-replay.html', 'month-replay.html?day', 'learn.html', 'options-basics.html', 'drill.html', 'path.html', 'ta-pick.html', 'open-plays.html', 'week.html', 'working.html', 'play-lessons.html', 'about.html', 'disclosures.html'];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const w of [360, 390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(() => { if (!localStorage.getItem('bpl_tour')) localStorage.setItem('bpl_tour', 'skip'); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(pg.url().split('/').pop() + ': ' + String(e.message).slice(0, 120)));
    const out = [];
    for (const p of PAGES) {
      await pg.goto(U + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(150);
      out.push(p + ':' + await pg.evaluate(() => { const r = document.querySelector('.coach-sub-in'); const pageOver = document.documentElement.scrollWidth - innerWidth; if (!r) return 'notabs/pg' + pageOver; return (r.scrollWidth - r.clientWidth) + '/' + [...r.querySelectorAll('a')].map(a => a.textContent + (a.classList.contains('on') || a.getAttribute('aria-current') ? '*' : '')).join('|') + '/pg' + pageOver; }));
      if (w === 390 && /practice|month-replay\.html\?day|path/.test(p)) await pg.screenshot({ path: `/tmp/shots/a-${p.replace(/[?]/g, '_')}.png` });
    }
    console.log('TABS ' + w + ' ' + out.join(' ; '));
    // Your path: the replay link under the practice stage
    await pg.goto(U + 'path.html', { waitUntil: 'networkidle' });
    console.log('PATH ' + w + ' ' + JSON.stringify(await pg.evaluate(() => { const a = document.querySelector('.yp-also'); return a ? a.innerText : null; })));
    // beginner tour: last step goes to Replay of the day, and the link works
    await pg.goto(U + 'index.html?tour=1', { waitUntil: 'networkidle' }); await pg.waitForSelector('[data-pick="new"]');
    await pg.click('[data-pick="new"]'); for (let i = 0; i < 4; i++) await pg.click('[data-act="next"]');
    const t = await pg.evaluate(() => ({ title: document.querySelector('.ft-title').textContent, go: document.querySelector('.ft-go').getAttribute('href') }));
    if (w === 390) await pg.screenshot({ path: '/tmp/shots/a-tour5.png' });
    await pg.click('.ft-go'); await pg.waitForSelector('.rp-chart');
    console.log('TOUR ' + w + ' ' + JSON.stringify(t) + ' landed=' + await pg.$eval('#rpTitle', e => e.textContent));
    console.log('ERRS ' + w + ' ' + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
