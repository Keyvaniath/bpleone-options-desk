const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitesw2/';
const PAGES = ['ta-pick.html', 'open-plays.html', 'week.html', 'working.html', 'play-lessons.html', 'learn.html', 'index.html', 'chart-screener.html'];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const w of [360, 375, 390, 414, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(() => localStorage.setItem('bpl_tour', 'skip'));
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
    const out = [];
    for (const p of PAGES) {
      await pg.goto(U + p, { waitUntil: 'networkidle' });
      out.push(p + ':' + await pg.evaluate(() => { const r = document.querySelector('.coach-sub-in'); if (!r) return 'none'; return (r.scrollWidth - r.clientWidth) + '/' + [...r.querySelectorAll('a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|') + '/pageOver=' + (document.documentElement.scrollWidth - innerWidth); }));
      if (w === 390 && (p === 'working.html' || p === 'play-lessons.html')) await pg.screenshot({ path: `/tmp/shots/t-${p}.png` });
    }
    console.log('TABS ' + w + ' ' + out.join(' ; ') + ' errs=' + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
