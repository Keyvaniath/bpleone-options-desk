const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_siterp/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = [], reqs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    pg.on('request', r => { const u = r.url(); if (/data\/replay\//.test(u)) reqs.push(u.split('data/replay/')[1]); });
    await pg.goto(U + 'month-replay.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart');
    const s0 = await pg.evaluate(() => ({ text: document.getElementById('rp').innerText.slice(0, 400), over: document.documentElement.scrollWidth - innerWidth, candles: document.querySelectorAll('.rp-chart rect').length }));
    console.log(`RP0 ${tag} reqs=${reqs.length} ` + JSON.stringify(s0));
    if (tag === 'p') await pg.screenshot({ path: '/tmp/shots/rp-start.png' });
    await pg.click('#bc'); await pg.waitForTimeout(200);
    console.log(`BUY ${tag} ` + (await pg.$eval('.rp-pos', e => e.textContent)).slice(0, 300));
    for (let i = 0; i < 4; i++) { await pg.click('#nx'); await pg.waitForTimeout(250); }
    console.log(`DAY5 ${tag} reqs=${reqs.length} ` + await pg.$eval('.rp-stats', e => e.innerText.replace(/\n/g, ' ')) + ' msg=' + await pg.$eval('.rp-msg', e => e.textContent));
    if (tag === 'p') await pg.screenshot({ path: '/tmp/shots/rp-mid.png' });
    if (await pg.$('#sell')) await pg.click('#sell');
    for (let i = 0; i < 25 && await pg.$('#nx'); i++) { await pg.click('#nx'); await pg.waitForTimeout(200); }
    await pg.waitForSelector('.rp-end');
    const e = await pg.evaluate(() => ({ end: document.querySelector('.rp-end').innerText.slice(0, 900), over: document.documentElement.scrollWidth - innerWidth, saved: localStorage.getItem('replay_v1') }));
    console.log(`END ${tag} reqs=${reqs.length} ` + JSON.stringify(e));
    await pg.click('.rp-d summary');
    if (tag === 'p') await pg.screenshot({ path: '/tmp/shots/rp-end.png', fullPage: true });
    await pg.goto(U + 'practice.html', { waitUntil: 'networkidle' }); console.log(`PR ${tag} link=` + await pg.$$eval('a[href="month-replay.html"]', a => a.length));
    console.log(`ERRS ${tag} ` + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
