const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitegr/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = [], bad = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140))); pg.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(-50)); });
    for (const p of ['index.html', 'share.html']) {
      await pg.goto(U + p, { waitUntil: 'networkidle' });
      const o = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, imgs: [...document.images].filter(i => !i.naturalWidth).length }));
      console.log('PAGE ' + tag + ' ' + p + ' ' + JSON.stringify(o));
      if (tag === 'p' && p === 'share.html') await pg.screenshot({ path: '/tmp/shots/sh-p.png', fullPage: false });
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs) + ' bad=' + JSON.stringify(bad)); await ctx.close();
  }
  await b.close();
})();
