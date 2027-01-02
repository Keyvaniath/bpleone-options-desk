const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [w, tag] of [[390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); localStorage.setItem('bpleone_no_track', '1'); } catch (e) {} });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
    const r = await pg.goto('https://options.bpleone.com/working.html?v=' + Date.now(), { waitUntil: 'networkidle' }); await pg.waitForTimeout(6000);
    const o = await pg.evaluate(() => { const s = [...document.scripts].map(x => x.getAttribute('src') || '').find(x => /working-yet/.test(x)); const c = document.querySelector('#rule-plays'); return { src: s, over: document.documentElement.scrollWidth - innerWidth, plays: c ? c.innerText.replace(/\s+/g, ' ').slice(0, 700) : 'missing' }; });
    console.log('PAGE ' + tag + ' status=' + (r && r.status()) + ' ' + JSON.stringify(o) + ' ERRS=' + JSON.stringify(errs));
    const e = await pg.$('#rule-plays'); if (e) await e.screenshot({ path: '/tmp/shots/wy-' + tag + '.jpg', type: 'jpeg', quality: 60 });
    await ctx.close();
  }
  await b.close();
})();
