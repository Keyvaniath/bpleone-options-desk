const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    for (const [name, path] of [['lessons', 'play-lessons.html'], ['prev', '_probe_lessons/index.html'], ['pick', 'ta-pick.html']]) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160))); pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
      await pg.goto('http://localhost:8080/' + path, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      const info = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, cards: document.querySelectorAll('.pl-card').length, link: !!document.querySelector('a[href="play-lessons.html"]') }));
      if (name !== 'pick') { const d = await pg.$('.pl-num'); if (d) await d.evaluate(e => e.open = true); await pg.screenshot({ path: `/tmp/shots/${tag}-${name}.jpg`, type: 'jpeg', quality: 50, fullPage: true }); }
      console.log(`PAGE ${tag} ${name} over=${info.over} cards=${info.cards} pickLink=${info.link} errs=${JSON.stringify(errs)}`);
      await pg.close();
    }
    await ctx.close();
  }
  await b.close();
})();
