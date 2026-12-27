const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitewy/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    await pg.goto(U + 'working.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.wy-rule');
    const i = await pg.evaluate(() => ({ rules: [...document.querySelectorAll('.wy-rule')].map(r => r.querySelector('h2').textContent + '=' + r.querySelector('.wy-pill').textContent + '/' + r.querySelector('.wy-count').textContent).join(' | '),
      head: document.querySelector('.wy-h').textContent, over: document.documentElement.scrollWidth - innerWidth,
      subFit: (() => { const s = document.querySelector('.coach-sub-in') || document.querySelector('.coach-sub'); return s ? s.scrollWidth - s.clientWidth : 'none'; })(),
      sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'),
      pick: document.querySelector('#rule-pick').innerText.slice(0, 700), plays: document.querySelector('#rule-plays .wy-sub') && document.querySelector('#rule-plays .wy-sub').textContent }));
    console.log(`WY ${tag} ` + JSON.stringify(i));
    await pg.click('.wy-method summary'); await pg.click('#rule-pick .wy-d summary');
    await pg.screenshot({ path: `/tmp/shots/${tag}-working.png`, fullPage: true });
    await pg.goto(U + 'ta-pick.html', { waitUntil: 'networkidle' }); console.log(`TP ${tag} link=` + await pg.$$eval('a[href="working.html"]', a => a.length) + ' sub=' + await pg.$$eval('.coach-sub a', a => a.map(x => x.textContent).join('|')) + ' subFit=' + await pg.evaluate(() => { const s = document.querySelector('.coach-sub-in') || document.querySelector('.coach-sub'); return s ? s.scrollWidth - s.clientWidth : 'none'; }));
    console.log(`ERRS ${tag} ` + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
