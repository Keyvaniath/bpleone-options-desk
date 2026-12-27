const { chromium } = require('playwright'); const fs = require('fs');
const U = 'https://options.bpleone.com/';
const PAGES = ['compare.html', 'my-watchlist.html', 'index.html?sym=SPY&view=pro', ];
const OLD = ['index.html', 'my-watchlist.html', 'chart-screener.html', 'vol-sheet.html', 'compare.html', 'practice.html', 'month-replay.html', 'learn.html', 'options-basics.html', 'drill.html', 'path.html', 'ta-pick.html', 'open-plays.html', 'week.html', 'working.html', 'play-lessons.html', 'about.html'];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const w of [390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.route(/^https?:\/\/(?!options\.bpleone\.com|raw\.githubusercontent\.com)/, r => r.abort());
    await ctx.addInitScript(() => { if (!localStorage.getItem('bpl_tour')) localStorage.setItem('bpl_tour', 'skip'); });
    const pg = await ctx.newPage(); const errs = [], bad = [];
    pg.on('pageerror', e => errs.push(pg.url().split('/').pop() + ': ' + String(e.message).slice(0, 120)));
    pg.on('response', r => { if (/options\.bpleone\.com/.test(r.url()) && r.status() >= 400) bad.push(r.status() + ' ' + r.url().split('.com/')[1]); });
    const out = [];
    for (const p of PAGES) {
      await pg.goto(U + p + '?b=' + Date.now(), { waitUntil: 'networkidle' }); await pg.waitForTimeout(200);
      out.push(p + ':' + (await pg.evaluate(() => document.getElementById('main-content') ? document.getElementById('main-content').innerText.replace(/\s+/g,' ').slice(0, 260) : '')) + ' :: ' + await pg.evaluate(() => { const r = document.querySelector('.coach-sub-in'); const po = document.documentElement.scrollWidth - innerWidth; const h = (document.querySelector('.page-title') || {}).textContent || ''; return (r ? (r.scrollWidth - r.clientWidth) + '/' + [...r.querySelectorAll('a')].map(a => a.textContent).join('|') : 'notabs') + '/pg' + po + '/' + h.trim().slice(0, 30); }));
    }
    console.log('LIVE ' + w + ' ' + out.join(' ; '));
    await pg.goto(U + 'month-replay.html?b=' + Date.now(), { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart', { timeout: 15000 });
    await pg.click('#bc'); await pg.click('#nx'); await pg.waitForTimeout(800);
    console.log('REPLAY ' + w + ' ' + await pg.$eval('#rp .rp-stats', e => e.innerText.replace(/\n/g, ' ')));
    await pg.goto(U + 'practice.html?b=' + Date.now(), { waitUntil: 'networkidle' });
    console.log('PRACTICE ' + w + ' replayLinks=' + await pg.$$eval('a[href^="month-replay.html"]', a => a.map(x => x.getAttribute('href')).join(',')));
    if (w === 390) await pg.screenshot({ path: '/tmp/shots/live-practice.png' });
    console.log('ERRS ' + w + ' ' + JSON.stringify(errs) + ' BAD ' + JSON.stringify(bad.slice(0, 10)));
    await ctx.close();
  }
  await b.close();
})();
