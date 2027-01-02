const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [w, tag] of [[390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); localStorage.setItem('bpleone_no_track', '1'); } catch (e) {} });
    await ctx.route('**/*', r => r.request().url().startsWith('http://localhost') ? r.continue() : r.abort());
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
    for (const [p, s] of [['play-lessons.html', '.pl-big'], ['ta-pick.html', '#scoreBody'], ['options-basics.html', 'main'], ['edge-scorecard.html', 'main']]) {
      await pg.goto('http://localhost:8080/_sitetp3/' + p, { waitUntil: 'networkidle' }).catch(() => null); await pg.waitForTimeout(2500);
      const o = await pg.evaluate(s => { const e = document.querySelector(s); const t = e ? e.innerText.replace(/\s+/g, ' ') : ''; const m = t.match(/.{0,60}(finished paper trade|No pick is open|ended on Dec 29|first grade|backtest \(not).{0,90}/g) || []; return { over: document.documentElement.scrollWidth - innerWidth, m: m.slice(0, 3), foot: (document.body.innerText.match(/© \d{4} bpleone/) || [''])[0] }; }, s);
      console.log('PAGE ' + tag + ' ' + p + ' ' + JSON.stringify(o));
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs)); await ctx.close();
  }
  await b.close();
})();
