const { chromium } = require('playwright'); const fs = require('fs');
const BASE = 'https://options.bpleone.com/';
const pages = ['index.html', 'open-plays.html', 'vol-sheet.html', 'drill.html', 'play-lessons.html', 'about.html', 'chart-screener.html', 'learn.html', 'ta-pick.html', 'practice.html', 'disclosures.html', 'all-tools.html'];
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'p'], [1280, 900, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    for (const p of pages) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e.message).slice(0, 140)));
      const r = await pg.goto(BASE + p + '?v=' + Date.now(), { waitUntil: 'networkidle', timeout: 45000 }).catch(e => { errs.push('goto ' + e.message.slice(0, 60)); return null; }); await pg.waitForTimeout(2500);
      const i = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, top: [...document.querySelectorAll('.coach-links a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'), tabs: [...document.querySelectorAll('.mobile-tab-bar a')].map(a => a.textContent.trim().replace(/\s+/g, ' ')).join('|'), sub: [...document.querySelectorAll('.coach-sub a')].map(a => a.textContent + (a.classList.contains('on') ? '*' : '')).join('|'), mm: document.querySelectorAll('.mm-row').length, share: document.querySelectorAll('.sh-open,.vs-sh').length, cards: document.querySelectorAll('.opb-card,.pl-card,.vs-table tr,.dr-q, .dr-card').length, foot: [...document.querySelectorAll('#site-footer a')].map(a => a.textContent).join('|'), loading: (document.body.innerText.match(/Loading|could not be loaded/g) || []).length }));
      console.log(`PAGE ${tag} ${p} status=${r && r.status()} over=${i.over} top=${i.top} sub=${i.sub} mm=${i.mm} share=${i.share} cards=${i.cards} loading=${i.loading} errs=${JSON.stringify(errs.slice(0, 3))}`);
      if (tag === 'p' && p === 'index.html') console.log('  TABS ' + i.tabs + '  FOOT ' + i.foot);
      if (['index.html', 'open-plays.html', 'vol-sheet.html', 'ta-pick.html'].includes(p)) await pg.screenshot({ path: `/tmp/shots/${tag}-${p.replace('.html', '')}.jpg`, type: 'jpeg', quality: 45 });
      if (p === 'index.html') {
        const btn = await pg.$('.sh-open'); if (btn) { await btn.click(); await pg.waitForTimeout(1500); console.log('  SHARE ' + JSON.stringify(await pg.evaluate(() => ({ panel: !!document.querySelector('.sh-link'), link: (document.querySelector('.sh-link') || {}).textContent })))); await pg.screenshot({ path: `/tmp/shots/${tag}-share.jpg`, type: 'jpeg', quality: 45 }); }
      }
      await pg.close();
    }
    // click-through
    const pg = await ctx.newPage(); await pg.goto(BASE + 'index.html', { waitUntil: 'networkidle' }); await pg.waitForSelector('.mm-row', { timeout: 30000 }).catch(() => {});
    try {
      await pg.click(tag === 'p' ? '.mobile-tab-bar a[href="ta-pick.html"]' : '.coach-links a[href="ta-pick.html"]'); await pg.waitForSelector('.coach-sub'); const a = pg.url();
      await pg.click('.coach-sub a[href="open-plays.html"]'); await pg.waitForSelector('.opb-card', { timeout: 20000 }); const b2 = pg.url();
      await pg.click('#site-footer a[href="all-tools.html"]'); await pg.waitForLoadState('networkidle'); const c = pg.url();
      console.log(`CLICK ${tag} ${[a, b2, c].map(u => u.split('/').pop()).join(' -> ')}`);
    } catch (e) { console.log(`CLICK ${tag} FAIL ${e.message.slice(0, 120)}`); }
    await ctx.close();
  }
  // older desk pages: every page linked from all-tools answers, and a sample opens without script errors
  const list = fs.readFileSync('_desk_pages.txt', 'utf8').trim().split('\n'); const bad = [];
  await Promise.all(list.map(async (p, k) => { await new Promise(r => setTimeout(r, k * 60)); try { const r = await fetch(BASE + p, { redirect: 'manual' }); if (r.status !== 200) bad.push(p + ' ' + r.status); } catch (e) { bad.push(p + ' ERR'); } }));
  console.log(`DESK ${list.length} pages, not 200: ${bad.length} ${JSON.stringify(bad.slice(0, 20))}`);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  for (const p of ['old-home.html', 'options-flow.html', 'earnings-iv-scanner.html', 'congress-trades.html', 'economic-events.html', 'iv-crush-tracker.html', 'screener.html', 'heatmap.html']) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 100)));
    const r = await pg.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null); await pg.waitForTimeout(2500);
    console.log(`OLD ${p} status=${r && r.status()} errs=${JSON.stringify(errs.slice(0, 2))}`); await pg.close();
  }
  await b.close();
})();
