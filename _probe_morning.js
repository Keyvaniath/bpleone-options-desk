const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160))); pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
    const t0 = Date.now(); await pg.goto('http://localhost:8080/index.html', { waitUntil: 'networkidle' });
    await pg.waitForFunction(() => document.querySelectorAll('.mm-row').length >= 4, null, { timeout: 25000 }).catch(() => errs.push('fewer than 4 rows'));
    const info = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, rows: [...document.querySelectorAll('.mm-row')].map(r => r.innerText.replace(/\s+/g, ' ').slice(0, 170)), answer: !!document.querySelector('#answer h2') }));
    console.log(`PAGE ${tag} ms=${Date.now() - t0} over=${info.over} mainAnswer=${info.answer} errs=${JSON.stringify(errs)}`); info.rows.forEach(r => console.log('TEXT ' + r));
    await pg.screenshot({ path: `/tmp/shots/${tag}-today.jpg`, type: 'jpeg', quality: 50 });
    await ctx.close();
  }
  await b.close();
})();
