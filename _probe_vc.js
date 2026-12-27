const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message)));
    await pg.goto('http://localhost:8080/_siteplan/index.html', { waitUntil: 'networkidle' });
    const o = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h: document.documentElement.scrollHeight, words: document.body.innerText.split(/\s+/).length, top: document.querySelector('.why').innerText.split(/\s+/).length }));
    console.log('PAGE ' + tag + ' ' + JSON.stringify(o) + ' errs=' + errs.length); await ctx.close();
  }
  await b.close();
})();
