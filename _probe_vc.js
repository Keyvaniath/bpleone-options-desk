const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const pages = ['https://options.bpleone.com/options-flow.html', 'https://options.bpleone.com/options-today.html', 'https://options.bpleone.com/week.html', 'https://options.bpleone.com/iv-skew.html',
    'https://options.bpleone.com/index.html?sym=SPY', 'https://options.bpleone.com/earnings-iv-scanner.html', 'https://options.bpleone.com/ta-pick.html', 'https://options.bpleone.com/working.html',
    'https://betting.bpleone.com/index.html', 'https://betting.bpleone.com/skill.html'];
  for (const u of pages) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); } catch (e) {} });
    const pg = await ctx.newPage(); const hits = []; const errs = [];
    pg.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
    pg.on('requestfinished', async r => { if (/\/track$/.test(r.url())) { let s = '?'; try { const x = await r.response(); s = x ? x.status() : 'no response'; } catch (e) {} hits.push(s); } });
    pg.on('requestfailed', r => { if (/\/track$/.test(r.url())) hits.push('FAILED ' + (r.failure() && r.failure().errorText)); });
    const resp = await pg.goto(u, { waitUntil: 'networkidle' }).catch(e => null); await pg.waitForTimeout(8000);
    const info = await pg.evaluate(() => { const t = document.body.innerText; const m = t.match(/[^\n]{0,60}(Dec(ember)?\.? 25|12\/25|2026-12-25)[^\n]{0,60}/g) || []; return { xmas: m.slice(0, 5), len: t.length }; });
    console.log('PAGE ' + u + ' status=' + (resp && resp.status()) + ' ' + JSON.stringify(info) + ' TRACK=' + JSON.stringify(hits) + ' ERRS=' + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
