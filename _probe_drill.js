const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [name, url] of [['site', 'http://localhost:8080/drill.html'], ['prev', 'http://localhost:8080/_probe_drill/index.html']]) {
    for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } }); const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160))); pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
      await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForSelector('.dr-ch', { timeout: 20000 }).catch(() => errs.push('no choices'));
      const over = async () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const o1 = await over(); await pg.screenshot({ path: `/tmp/shots/${tag}-${name}-q.jpg`, type: 'jpeg', quality: 50, fullPage: true });
      const log = [];
      for (let r = 0; r < 5; r++) {
        const qtxt = await pg.$eval('.dr-q', e => e.textContent).catch(() => '?');
        await pg.click('.dr-ch'); await pg.waitForSelector('.dr-why');
        const why = await pg.$eval('.dr-why', e => e.textContent.slice(0, 90)); log.push((r + 1) + ': ' + qtxt.slice(0, 60) + ' -> ' + why);
        if (r === 0) await pg.screenshot({ path: `/tmp/shots/${tag}-${name}-a.jpg`, type: 'jpeg', quality: 50, fullPage: true });
        await pg.click('#drNext');
      }
      await pg.waitForSelector('.dr-prog'); const o2 = await over();
      await pg.screenshot({ path: `/tmp/shots/${tag}-${name}-done.jpg`, type: 'jpeg', quality: 50, fullPage: true });
      await pg.reload({ waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      const kept = await pg.evaluate(() => !!document.querySelector('.dr-done') && document.body.innerText.includes('day streak'));
      await pg.click('#drMore').catch(() => {}); const more = await pg.$('.dr-ch') != null;
      console.log(`PAGE ${tag} ${name} over=${o1}/${o2} kept_after_reload=${kept} more=${more} errs=${JSON.stringify(errs)}`); log.forEach(l => console.log('TEXT ' + l));
      await ctx.close();
    }
  }
  await b.close();
})();
