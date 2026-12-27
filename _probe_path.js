const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitep/';
const seeds = {
  fresh: {},
  mid: { bpl_tour: 'skip', ln_done: JSON.stringify({ 1: 1, 2: 1, 3: 1, 4: 1 }), 'drill.v1': JSON.stringify({ v: 1, days: {}, skills: { trend: [1, 1, 1, 1, 1, 1], rsi: [1, 0, 0, 0, 0], macd: [1, 1, 0] } }) },
  done: { bpl_tour: 'skip', ln_done: JSON.stringify({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 }), 'drill.v1': JSON.stringify({ v: 1, days: {}, skills: { trend: [1,1,1,1,1], rsi: [1,1,1,1,1], macd: [1,1,1,1,1], level: [1,1,1,1,1], stop: [1,1,1,1,0] } }),
    pr_state_v1: JSON.stringify({ v: 1, start: 10000, cash: 9000, nextId: 4, open: [{ kind: 'call' }, { kind: 'shares' }], closed: [{ kind: 'shares', pnl: 5 }] }) }
};
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    for (const [name, seed] of Object.entries(seeds)) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
      await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); if (!('bpl_tour' in s)) localStorage.setItem('bpl_tour', 'skip'); sessionStorage.setItem('seeded', '1'); } }, seed);
      const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
      await pg.goto(U + 'path.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.yp-next');
      const i = await pg.evaluate(() => ({ next: document.querySelector('.yp-next p').textContent, go: [...document.querySelectorAll('.yp-go')].map(a => a.getAttribute('href')).join(','), sum: document.querySelector('.yp-sum').textContent.slice(0, 60), states: [...document.querySelectorAll('.yp-stage')].map(s => s.querySelector('.yp-st').textContent).join('|'), over: document.documentElement.scrollWidth - innerWidth, sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|') }));
      console.log(`PATH ${tag} ${name} ` + JSON.stringify(i) + ' errs=' + JSON.stringify(errs));
      if (name === 'mid') { await pg.screenshot({ path: `/tmp/shots/${tag}-path-mid.jpg`, type: 'jpeg', quality: 45, fullPage: true }); console.log('  BTN ' + await pg.$eval('.yp-go', e => getComputedStyle(e).color + ' on ' + getComputedStyle(e).backgroundColor + ' ' + e.textContent)); }
      await ctx.close();
    }
  }
  await b.close();
})();
