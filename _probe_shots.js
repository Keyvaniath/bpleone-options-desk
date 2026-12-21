// Temporary runner probe (removed before the PR): renders the new pages and reports errors and overflow.
const { chromium } = require('/tmp/pw/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  for (const w of [390, 1280]) {
    for (const p of ['index.html', 'index.html?sym=QQQ', 'learn.html', 'ta-pick.html', 'options-today.html']) {
      const pg = await b.newPage({ viewport: { width: w, height: 900 } });
      const errs = [];
      pg.on('pageerror', e => errs.push('pageerror ' + e.message));
      pg.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text().slice(0, 200)); });
      await pg.goto('http://localhost:8080/' + p, { waitUntil: 'load' }).catch(e => errs.push('goto ' + e.message));
      await pg.waitForTimeout(3000);
      if (p === 'learn.html') { const btn = await pg.$('[data-quiz="2"] button'); if (btn) await btn.click(); }
      const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const txt = await pg.evaluate(() => (document.getElementById('hero') || document.getElementById('l2') || document.body).innerText.slice(0, 300));
      console.log('PAGE ' + w + ' ' + p + ' overflow=' + ov + ' errors=' + errs.length + (errs.length ? ' :: ' + errs.slice(0, 6).join(' | ') : ''));
      console.log('TEXT ' + txt.replace(/\s+/g, ' '));
      if (p !== 'options-today.html') await pg.screenshot({ path: '/tmp/shots/' + w + '-' + p.replace(/[^a-z]/g, '') + '.jpg', fullPage: true, type: 'jpeg', quality: 50 });
      await pg.close();
    }
  }
  await b.close();
})();
