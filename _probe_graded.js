const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitegr/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    for (const p of ['index.html', 'search.html']) {
      await pg.goto(U + p, { waitUntil: 'networkidle' });
      const o = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h: document.documentElement.scrollHeight, tables: [...document.querySelectorAll('.scroll')].map(s => s.scrollWidth - s.clientWidth).join(',') }));
      console.log('PAGE ' + tag + ' ' + p + ' ' + JSON.stringify(o));
      if (tag !== 's') await pg.screenshot({ path: `/tmp/shots/gr-${tag}-${p.replace('.html', '')}.png`, fullPage: true });
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
