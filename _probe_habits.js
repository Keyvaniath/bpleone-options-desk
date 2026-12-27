const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitehb/';
const tr = (o) => Object.assign({ s: 'c', q: 1, b: 2, x: 5, paid: 300, got: 300, pnl: 0, why: 'sold', time: -40, price: 0, right: 0, chase: 0, ag: 0, stop: 0, atStop: null, later: null }, o);
const rep = (trs) => ({ pnl: trs.reduce((s, t) => s + t.pnl, 0), hold: 100, trades: trs.length, tr: trs });
const played = [
  rep([tr({ pnl: -250, got: 50, stop: 1, atStop: 180, b: 2, x: 12 }), tr({ pnl: 120, got: 420, later: 900, b: 3, x: 4 }), tr({ pnl: -80, got: 220, ag: 1 }), tr({ pnl: -60, got: 240, ag: 1, chase: 1 })]),
  rep([tr({ pnl: -300, got: 0, stop: 1, atStop: 140, why: 'exp', b: 1, x: 8 }), tr({ pnl: 90, got: 390, later: 700 }), tr({ pnl: -70, got: 230, ag: 1, right: 1, time: -120 }), tr({ pnl: -90, got: 210, chase: 1, right: 1, time: -150 })]),
  rep([tr({ pnl: -200, got: 100, stop: 1, atStop: 160, b: 4, x: 14 }), tr({ pnl: 150, got: 450, later: 800 }), tr({ pnl: -50, got: 250, right: 1, time: -90 }), tr({ pnl: -40, got: 260, chase: 1 })]),
  rep([tr({ pnl: 200, got: 500 })]), rep([tr({ pnl: 180, got: 480 }), tr({ pnl: 60, got: 360 })]), rep([tr({ pnl: 140, got: 440 })])];
const SEED = JSON.stringify({ v: 1, played });
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(() => { if (!localStorage.getItem('bpl_tour')) localStorage.setItem('bpl_tour', 'skip'); });
    const pg = await ctx.newPage(); const errs = [], fetches = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
    pg.on('request', r => { if (/replay-review/.test(pg.url()) && /\.json/.test(r.url())) fetches.push(r.url().split('/').pop()); });
    await pg.goto(U + 'replay-review.html', { waitUntil: 'networkidle' });
    const e0 = await pg.evaluate(() => ({ text: document.getElementById('rh').innerText.slice(0, 200), tabs: [...document.querySelectorAll('.coach-sub-in a')].map(a => a.textContent).join('|'), over: (() => { const r = document.querySelector('.coach-sub-in'); return r ? r.scrollWidth - r.clientWidth : null; })(), page: document.documentElement.scrollWidth - innerWidth }));
    console.log('EMPTY ' + tag + ' ' + JSON.stringify(e0));
    // play one real replay, then the page says it needs more
    await pg.goto(U + 'month-replay.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.rp-chart');
    await pg.click('#bc'); for (let i = 0; i < 3; i++) { await pg.click('#nx'); await pg.waitForTimeout(100); } if (await pg.$('#sell')) await pg.click('#sell');
    for (let i = 0; i < 25 && await pg.$('#nx'); i++) { await pg.click('#nx'); await pg.waitForTimeout(80); }
    await pg.waitForSelector('.rp-end'); const link = await pg.$$eval('a[href="replay-review.html"]', a => a.length);
    await pg.click('.rp-acts a[href="replay-review.html"]'); await pg.waitForSelector('#rh p');
    console.log('ONE ' + tag + ' links=' + link + ' ' + JSON.stringify(await pg.evaluate(() => ({ text: document.getElementById('rh').innerText.slice(0, 400), saved: (JSON.parse(localStorage.getItem('replay_v1')).played[0].tr || []).length }))));
    // seeded with enough replays
    await pg.evaluate(s => localStorage.setItem('replay_v1', s), SEED);
    await pg.goto(U + 'replay-review.html', { waitUntil: 'networkidle' }); await pg.click('.rh-d summary');
    const e1 = await pg.evaluate(() => ({ text: document.getElementById('rh').innerText.replace(/\n+/g, ' | ').slice(0, 900), page: document.documentElement.scrollWidth - innerWidth }));
    console.log('FULL ' + tag + ' ' + JSON.stringify(e1));
    if (tag !== 's') await pg.screenshot({ path: '/tmp/shots/hb-' + tag + '.png', fullPage: true });
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs) + ' jsonFetchesOnReview=' + JSON.stringify(fetches));
    await ctx.close();
  }
  await b.close();
})();
