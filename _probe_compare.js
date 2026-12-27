const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitecp/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    const read = () => pg.evaluate(() => ({ say: (document.querySelector('.cp-say p') || {}).textContent, rows: [...document.querySelectorAll('.cp-t:not(.cp-n) tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ')).join(' || '), over: document.documentElement.scrollWidth - innerWidth, hash: location.hash, sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|') }));
    await pg.goto(U + 'compare.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.cp-say', { timeout: 30000 });
    console.log(`CP ${tag} default ` + JSON.stringify(await read()));
    await pg.selectOption('#cpB', 'NVDA'); await pg.waitForFunction(() => /NVDA/.test((document.querySelector('.cp-say p') || {}).textContent || ''), null, { timeout: 20000 });
    console.log(`CP ${tag} SPY-NVDA ` + JSON.stringify(await read()));
    await pg.$eval('.cp-more', d => d.open = true); await pg.waitForTimeout(200);
    console.log(`  over-open=${await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)}`);
    await pg.screenshot({ path: `/tmp/shots/${tag}-compare.jpg`, type: 'jpeg', quality: 45, fullPage: true });
    await pg.click('.cp-say .sh-open'); await pg.waitForTimeout(1500);
    console.log('  SHARE ' + JSON.stringify(await pg.evaluate(() => ({ panel: !!document.querySelector('.sh-link'), link: (document.querySelector('.sh-link') || {}).textContent }))));
    if (tag === 'd') await pg.screenshot({ path: `/tmp/shots/${tag}-compare-share.jpg`, type: 'jpeg', quality: 50 });
    await pg.keyboard.press('Escape');
    await pg.selectOption('#cpA', 'NVDA'); await pg.waitForTimeout(800); console.log(`  SAME ` + await pg.$eval('.cp-note', e => e.textContent));
    const p2 = await ctx.newPage(); p2.on('pageerror', e => errs.push('hash: ' + String(e.message).slice(0, 120)));
    await p2.goto(U + 'compare.html#MSTR-COIN', { waitUntil: 'networkidle' }); await p2.waitForSelector('.cp-say', { timeout: 30000 });
    console.log(`  HASH ` + await p2.$eval('.cp-say p', e => e.textContent));
    console.log(`  errs=${JSON.stringify(errs)}`);
    await ctx.close();
  }
  await b.close();
})();
