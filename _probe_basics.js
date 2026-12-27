const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_siteob/';
const D8 = JSON.stringify({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 });
const SK = JSON.stringify({ v: 1, days: {}, skills: { trend: [1,1,1,1,1], rsi: [1,1,1,1,1], macd: [1,1,1,1,1], level: [1,1,1,1,1], stop: [1,1,1,1,0] } });
const PR = JSON.stringify({ v: 1, start: 10000, cash: 9000, nextId: 4, open: [{ kind: 'shares' }, { kind: 'shares' }], closed: [{ kind: 'shares', pnl: 5 }] });
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); sessionStorage.setItem('seeded', '1'); } }, { bpl_tour: 'skip', ln_done: D8, 'drill.v1': SK, pr_state_v1: PR });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    // path before: basics stage
    await pg.goto(U + 'path.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.yp-next');
    console.log(`PATH0 ${tag} ` + await pg.$eval('.yp-next p', e => e.textContent) + ' | ' + await pg.$$eval('.yp-st', a => a.map(e => e.textContent).join('|')));
    // lessons page
    await pg.goto(U + 'options-basics.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('#o7');
    const i = await pg.evaluate(() => ({ lessons: document.querySelectorAll('.ob-lesson').length, pics: [...document.querySelectorAll('.ob-pic')].map(s => Math.round(s.getBoundingClientRect().height)).join(','), quiz: document.querySelectorAll('[data-oquiz] button').length,
      src: document.querySelectorAll('.ob-src a').length, over: document.documentElement.scrollWidth - innerWidth, subFit: (() => { const s = document.querySelector('.coach-sub-in') || document.querySelector('.coach-sub'); return s ? s.scrollWidth - s.clientWidth : 'none'; })(),
      sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'), prog: document.getElementById('prog').textContent }));
    console.log(`OB ${tag} ` + JSON.stringify(i));
    const q3 = await pg.$$('#o3 [data-oquiz] button'); await q3[0].click(); await q3[1].click();
    console.log(`QUIZ ${tag} ` + await pg.$eval('#o3 .ln-ans', e => e.textContent.slice(0, 80)) + ' | ' + await pg.$eval('#prog', e => e.textContent) + ' | ' + await pg.evaluate(() => localStorage.getItem('ob_done')));
    if (tag === 'p') for (const id of ['o1', 'o3', 'o4', 'o6', 'o7']) await (await pg.$('#' + id)).screenshot({ path: `/tmp/shots/p-${id}.jpg`, type: 'jpeg', quality: 50 });
    // mark all lessons right, then play lessons and what if
    await pg.evaluate(() => localStorage.setItem('ob_done', JSON.stringify({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 })));
    await pg.goto(U + 'path.html', { waitUntil: 'networkidle' }); console.log(`PATH1 ${tag} ` + await pg.$eval('.yp-next p', e => e.textContent));
    await pg.goto(U + 'play-lessons.html', { waitUntil: 'networkidle' }); await pg.waitForTimeout(500); console.log(`PL ${tag} ` + await pg.evaluate(() => localStorage.getItem('opt_seen')));
    await pg.goto(U + 'open-plays.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.opb-whatif summary'); await pg.click('.opb-whatif summary'); await pg.waitForTimeout(500);
    console.log(`WF ${tag} ` + await pg.evaluate(() => localStorage.getItem('opt_seen')) + ' wfOut=' + await pg.$$eval('.wf-out', a => a.length));
    await pg.goto(U + 'path.html', { waitUntil: 'networkidle' }); console.log(`PATH2 ${tag} ` + await pg.$eval('.yp-next p', e => e.textContent) + ' | ' + await pg.$$eval('.yp-st', a => a.map(e => e.textContent).join('|')));
    await pg.goto(U + 'learn.html', { waitUntil: 'networkidle' }); console.log(`LEARN ${tag} link=` + await pg.$$eval('a[href="options-basics.html"]', a => a.length) + ' over=' + await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    console.log(`ERRS ${tag} ` + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
