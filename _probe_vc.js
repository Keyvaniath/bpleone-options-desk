const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const pages = ['https://options.bpleone.com/index.html', 'https://options.bpleone.com/ta-pick.html', 'https://options.bpleone.com/week.html', 'https://options.bpleone.com/options-today.html', 'https://options.bpleone.com/open-plays.html', 'https://options.bpleone.com/working.html', 'https://betting.bpleone.com/index.html'];
  for (const u of pages) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); localStorage.setItem('bpleone_no_track', '1'); } catch (e) {} });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
    await pg.goto(u, { waitUntil: 'networkidle' }).catch(() => null); await pg.waitForTimeout(8000);
    const t = await pg.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    const hits = (t.match(/.{0,70}(closed|holiday|New Year|Jan(uary)? 1\b|Jan 4|2027|Dec 31|Week of|This week|last week).{0,70}/gi) || []).slice(0, 8);
    console.log('PAGE ' + u + ' ERRS=' + JSON.stringify(errs) + ' HITS=' + JSON.stringify(hits));
  }
  await b.close();
})();
