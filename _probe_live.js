const { chromium } = require('playwright'); const fs = require('fs');
const LIVE = 'https://options.bpleone.com/';
const pages = [
  //['live-today', LIVE + 'index.html?sym=SPY', ['Here', 'checks']],
  //['live-pro-aapl', LIVE + 'index.html?sym=AAPL&view=pro', ['The play', 'How you\u2019d place this']],
  //['live-pick', LIVE + 'ta-pick.html', ['paper record']],
  //['live-screener', LIVE + 'chart-screener.html', ['Screener']],
  //['live-practice', LIVE + 'practice.html', ['Practice']],
  //['live-learn', LIVE + 'learn.html', ['lesson']],
  //['live-disclosures', LIVE + 'disclosures.html', ['Today', 'Pick']],
  //['live-about', LIVE + 'about.html', []],
  ['vs', 'http://localhost:8080/vol-sheet.html', ['options expect the biggest swings', 'Put skew']],
  ['vs-preview', 'http://localhost:8080/_probe_vs_preview.html', ['options expect the biggest swings', 'Dec 24']],
  ['screener-pro', 'http://localhost:8080/chart-screener.html?view=pro', []],
];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (const [name, url, must] of pages) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
      pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
      const t0 = Date.now(); let st = 0;
      try { const r = await pg.goto(url + (url.includes('?') ? '&' : '?') + 'probe=' + Date.now(), { waitUntil: 'networkidle', timeout: 45000 }); st = r && r.status(); } catch (e) { errs.push('goto: ' + e.message.slice(0, 120)); }
      await pg.waitForTimeout(2500);
      const info = await pg.evaluate((must) => ({ over: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight,
        nav: !!document.querySelector('.coach-nav'), missing: must.filter(s => !document.body.innerText.includes(s)), loading: (document.body.innerText.match(/Loading/g) || []).length }), must);
      console.log('PAGE ' + tag + ' ' + name + ' status=' + st + ' ms=' + (Date.now() - t0) + ' over=' + info.over + ' h=' + info.height + ' coachnav=' + info.nav + ' loading=' + info.loading + ' missing=' + JSON.stringify(info.missing) + ' errs=' + JSON.stringify(errs.slice(0, 4)));
      if (['vs', 'vs-preview'].includes(name)) await pg.screenshot({ path: '/tmp/shots/' + tag + '-' + name + '.jpg', type: 'jpeg', quality: 45, fullPage: name !== 'live-pro-aapl' && name !== 'live-pick' });
      if (name === 'live-pro-aapl') { const el = await pg.$('.pc-how'); if (el) { await el.evaluate(e => e.open = true); await el.screenshot({ path: '/tmp/shots/' + tag + '-placebox.jpg', type: 'jpeg', quality: 50 }); } console.log('TEXT placebox=' + !!el); }
      await pg.close();
    }
    await ctx.close();
  }
  await b.close();
})();
