const { chromium } = require('playwright'); const fs = require('fs');
const pages = ['index.html', 'open-plays.html', 'vol-sheet.html', 'drill.html', 'play-lessons.html', 'about.html', 'chart-screener.html', 'learn.html', 'ta-pick.html', 'practice.html', 'disclosures.html'];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());   // like the artifact: nothing from other hosts
    for (const p of pages) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
      const t0 = Date.now(); await pg.goto('http://localhost:8080/_site/' + p, { waitUntil: 'networkidle' }).catch(e => errs.push('goto')); await pg.waitForTimeout(1800);
      const i = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, top: [...document.querySelectorAll('.coach-links a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'), sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'), loading: (document.body.innerText.match(/Loading|Reading the option/g) || []).length, mm: document.querySelectorAll('.mm-row').length, share: document.querySelectorAll('.sh-open,.vs-sh').length }));
      console.log(`PAGE ${tag} ${p} ms=${Date.now() - t0} over=${i.over} top=${i.top} sub=${i.sub} loading=${i.loading} mm=${i.mm} share=${i.share} errs=${JSON.stringify(errs.slice(0, 3))}`);
      if (['index.html', 'vol-sheet.html', 'ta-pick.html'].includes(p)) await pg.screenshot({ path: `/tmp/shots/${tag}-${p.replace('.html', '')}.jpg`, type: 'jpeg', quality: 45 });
      await pg.close();
    }
    // click-through: Today card -> Open plays -> sub tab Play lessons
    const pg = await ctx.newPage(); await pg.goto('http://localhost:8080/_site/index.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.mm-row');
    await pg.click('a.mm-row[href="open-plays.html"]'); await pg.waitForSelector('.opb-card'); const a = pg.url();
    await pg.click('.coach-sub a[href="play-lessons.html"]'); await pg.waitForSelector('.pl-card'); const bU = pg.url();
    await pg.click(tag === 'p' ? '.mobile-tab-bar a[href="chart-screener.html"]' : '.coach-links a[href="chart-screener.html"]'); await pg.waitForSelector('.coach-sub'); await pg.click('.coach-sub a[href="vol-sheet.html"]'); await pg.waitForSelector('.vs-table'); const c = pg.url();
    console.log(`CLICK ${tag} ${[a, bU, c].map(u => u.split('/').pop()).join(' -> ')}`);
    await ctx.close();
  }
  await b.close();
})();
