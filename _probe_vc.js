const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); } catch (e) {} });
    await ctx.route('**/*', r => { const u = r.request().url();
      if (u.startsWith('http://localhost')) return r.continue();
      if (/\/track$/.test(u)) return r.fulfill({ status: 200, body: '{}' });
      return r.abort(); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    for (const [p, sel, shot] of [['_sitetp2/working.html', '#coin-flip', 'cf'], ['_sitees2/skill.html', '#guide', 'sk']]) {
      await pg.goto('http://localhost:8080/' + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      const o = await pg.evaluate(s => { const e = document.querySelector(s); return { over: document.documentElement.scrollWidth - innerWidth, has: !!(e && e.textContent.length > 200), text: e ? e.innerText.slice(0, 1400) : '' }; }, sel);
      console.log('PAGE ' + tag + ' ' + p + ' over=' + o.over + ' has=' + o.has);
      if (tag === 'p') console.log('TEXT ' + JSON.stringify(o.text));
      const inp = shot === 'cf' ? ['#wyN', '#wyK', '#wyOut', '124', '62'] : ['#gHit', '#gBe', '#gOut', '65.5', '66.6'];
      await pg.fill(inp[0], inp[3]); await pg.fill(inp[1], inp[4]); console.log('TEXT ' + tag + ' calc ' + await pg.textContent(inp[2]));
      if (tag !== 's') { const e = await pg.$(sel); if (e) await e.screenshot({ path: '/tmp/shots/' + shot + '-' + tag + '.jpg', quality: 60, type: 'jpeg' }); }
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs)); await ctx.close();
  }
  await b.close();
})();
