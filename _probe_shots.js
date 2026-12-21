// Temporary runner probe (removed before the PR): renders the new pages and reports errors and overflow.
const { chromium } = require('/tmp/pw/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  for (const w of [390, 1280]) {
    for (const p of (process.env.PAGES || 'index.html').split(',')) {
      const pg = await b.newPage({ viewport: { width: w, height: 900 } });
      const errs = [];
      pg.on('pageerror', e => errs.push('pageerror ' + e.message));
      pg.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text().slice(0, 200)); });
      await pg.goto('http://localhost:8080/' + p, { waitUntil: 'load' }).catch(e => errs.push('goto ' + e.message));
      await pg.waitForTimeout(3000);
      if (p.startsWith('practice')) {
        await pg.click('#placeBtn'); await pg.waitForTimeout(500);
        console.log('PRACTICE ' + (await pg.innerText('#msg')) + ' || ' + (await pg.innerText('#openT')).replace(/\s+/g, ' ') + ' || ' + (await pg.innerText('#preview')).replace(/\s+/g, ' '));
        await pg.selectOption('#fKind', 'call'); await pg.waitForTimeout(300);
        console.log('PRACTICE-CALL ' + (await pg.innerText('#preview')).replace(/\s+/g, ' '));
      }
      if (p === 'learn.html') { const btn = await pg.$('[data-quiz="2"] button'); if (btn) await btn.click(); }
      const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const txt = await pg.evaluate(() => (document.getElementById('hero') || document.getElementById('l2') || document.body).innerText.slice(0, 300));
      console.log('PAGE ' + w + ' ' + p + ' overflow=' + ov + ' errors=' + errs.length + (errs.length ? ' :: ' + errs.slice(0, 6).join(' | ') : ''));
      console.log('TEXT ' + txt.replace(/\s+/g, ' '));
      await pg.screenshot({ path: '/tmp/shots/' + w + '-' + p.replace(/[^a-z]/g, '') + '.jpg', fullPage: true, type: 'jpeg', quality: 50 });
      await pg.close();
    }
  }
  await b.close();
})();
