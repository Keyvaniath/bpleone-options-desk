const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    await pg.goto('http://localhost:8080/_sitewf/open-plays.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.opb-card');
    const n = await pg.$$eval('.opb-whatif', a => a.length);
    const card = (await pg.$$('.opb-card'))[0]; const sym = await card.$eval('.opb-name b', e => e.textContent);
    await card.$eval('.opb-whatif', d => d.open = true); await pg.waitForTimeout(300);
    const read = () => card.evaluate(c => ({ big: c.querySelector('.wf-big').textContent, p: [...c.querySelectorAll('.wf-out p')].map(x => x.textContent).join(' | '), pv: c.querySelector('.wf-pv').textContent, dv: c.querySelector('.wf-dv').textContent }));
    console.log(`WF ${tag} cards-with-whatif=${n} first=${sym}`); console.log('  NOW ' + JSON.stringify(await read()));
    await card.evaluate(c => { const a = c.querySelector('.wf-px'); a.value = a.max; a.dispatchEvent(new Event('input')); const d = c.querySelector('.wf-day'); d.value = d.max; d.dispatchEvent(new Event('input')); });
    console.log('  HIGH-LAST ' + JSON.stringify(await read()));
    await card.evaluate(c => { const a = c.querySelector('.wf-px'); a.value = a.min; a.dispatchEvent(new Event('input')); });
    console.log('  LOW-LAST ' + JSON.stringify(await read()));
    await card.evaluate(c => { c.querySelector('.wf-reset').click(); c.querySelector('.wf-pro').open = true; }); await pg.waitForTimeout(200);
    await card.evaluate(c => c.querySelector('.wf-vol button[data-vol="5"]').click()); await pg.waitForTimeout(200);
    console.log('  VOL+5 ' + JSON.stringify(await card.evaluate(c => ({ big: c.querySelector('.wf-big').textContent, proOpen: c.querySelector('.wf-pro').open, gk: [...c.querySelectorAll('.wf-gk div')].map(x => x.textContent).join(' / ') }))));
    const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    console.log(`  over=${over} errs=${JSON.stringify(errs)}`);
    await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: `/tmp/shots/${tag}-whatif.png` });
    const put = await pg.$('.opb-card:has(.opb-side.p)');
    if (put) { await put.$eval('.opb-whatif', d => d.open = true); await pg.waitForTimeout(200); console.log('  PUT ' + await put.$eval('.wf-out', e => e.textContent.slice(0, 260))); }
    await ctx.close();
  }
  await b.close();
})();
