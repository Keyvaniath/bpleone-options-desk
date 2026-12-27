const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    for (const p of ['week.html', 'week.html#2026-12-14', 'ta-pick.html', 'index.html', 'play-lessons.html', 'open-plays.html', 'vol-sheet.html', 'drill.html']) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
      await pg.goto('http://localhost:8080/_site/' + p, { waitUntil: 'networkidle' }).catch(() => errs.push('goto')); await pg.waitForTimeout(1500);
      const i = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, subVis: (() => { const a = document.querySelector('.coach-sub a.on'); if (!a) return ''; const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth ? 'on-tab-visible' : 'on-tab-HIDDEN'; })(), sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'),
        week: (document.querySelector('.wr-week') || {}).textContent || '', story: [...document.querySelectorAll('.wr-story dd')].map(x => x.textContent), lesson: (document.querySelector('.wr-lesson') || {}).textContent || '', notes: [...document.querySelectorAll('.wr-note')].map(x => x.textContent), share: document.querySelectorAll('.sh-open').length }));
      console.log(`PAGE ${tag} ${p} over=${i.over} ${i.subVis} sub=${i.sub} share=${i.share} errs=${JSON.stringify(errs.slice(0, 3))}`);
      if (p.startsWith('week')) { console.log('  WEEK ' + i.week); i.story.forEach(s => console.log('  - ' + s)); console.log('  ' + i.lesson); i.notes.forEach(s => console.log('  NOTE ' + s)); }
      if (p === 'week.html') {
        await pg.screenshot({ path: `/tmp/shots/${tag}-week.jpg`, type: 'jpeg', quality: 50, fullPage: true });
        await pg.evaluate(() => document.querySelectorAll('.wr-t').forEach(d => d.open = true)); await pg.waitForTimeout(200);
        const o2 = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); console.log('  tables open over=' + o2);
        await pg.screenshot({ path: `/tmp/shots/${tag}-week-tables.jpg`, type: 'jpeg', quality: 40, fullPage: true }).catch(e => console.log('  shot fail ' + e.message.slice(0, 80)));
        await pg.click('.sh-open'); await pg.waitForTimeout(1200); const sp = await pg.evaluate(() => ({ panel: !!document.querySelector('.sh-link'), link: (document.querySelector('.sh-link') || {}).textContent }));
        console.log('  SHARE ' + JSON.stringify(sp)); await pg.screenshot({ path: `/tmp/shots/${tag}-week-share.jpg`, type: 'jpeg', quality: 50 });
        await pg.keyboard.press('Escape'); await pg.click('.wr-nav a'); await pg.waitForTimeout(400);
        console.log('  BEFORE ' + await pg.evaluate(() => document.querySelector('.wr-week').textContent + ' ' + location.hash));
      }
      await pg.close();
    }
    const pg = await ctx.newPage(); await pg.goto('http://localhost:8080/_site/ta-pick.html', { waitUntil: 'networkidle' });
    await pg.click('.coach-sub a[href="week.html"]'); await pg.waitForSelector('.wr-week'); console.log(`CLICK ${tag} ta-pick -> ${pg.url().split('/').pop()}`);
    await ctx.close();
  }
  await b.close();
})();
