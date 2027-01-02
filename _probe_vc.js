const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const P = [['ta-pick.html', ['#scoreStrip', '#scoreBody', '#recordSum', '#playSum']], ['about.html', ['main']], ['index.html', ['main']], ['working.html', ['#wy']], ['week.html', ['main']],
    ['play-lessons.html', ['main']], ['open-plays.html', ['main']], ['learn.html', ['main']], ['options-basics.html', ['main']], ['edge-scorecard.html', ['main']], ['proof.html', ['main']], ['today.html', ['main']]];
  for (const [p, sels] of P) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); localStorage.setItem('bpleone_no_track', '1'); } catch (e) {} });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 100)));
    const r = await pg.goto('https://options.bpleone.com/' + p, { waitUntil: 'networkidle' }).catch(() => null); await pg.waitForTimeout(7000);
    const out = await pg.evaluate(ss => ss.map(s => { const e = document.querySelector(s) || document.body; return s + ': ' + e.innerText.replace(/\s+/g, ' ').slice(0, 2500); }), sels);
    console.log('PAGE ' + p + ' status=' + (r && r.status()) + ' ERRS=' + JSON.stringify(errs));
    out.forEach(t => { const m = t.match(/.{0,110}(\bwon\b|\blost\b|wins?\b|loss|graded|record|\$[0-9,]+|win rate|coin|edge|beats?|accura|\d+%).{0,110}/gi) || []; console.log('  ' + t.slice(0, 40) + ' :: ' + JSON.stringify(m.slice(0, 14))); });
    await ctx.close();
  }
  await b.close();
})();
