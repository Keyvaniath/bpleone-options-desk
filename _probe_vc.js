const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const pages = ['https://options.bpleone.com/working.html', 'https://options.bpleone.com/compare.html', 'https://options.bpleone.com/about.html', 'https://options.bpleone.com/index.html',
                 'https://betting.bpleone.com/index.html', 'https://betting.bpleone.com/skill.html', 'https://betting.bpleone.com/privacy.html'];
  for (const u of pages) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('tour_seen_v1', '1'); } catch (e) {} });
    const pg = await ctx.newPage(); const hits = []; const errs = [];
    pg.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
    pg.on('requestfinished', async r => { if (/\/track$/.test(r.url())) { let s = '?'; try { const x = await r.response(); s = x ? x.status() : 'no response'; } catch (e) {} hits.push(r.method() + ' ' + new URL(r.url()).host + ' ' + s); } });
    pg.on('requestfailed', r => { if (/\/track$/.test(r.url())) hits.push('FAILED ' + (r.failure() && r.failure().errorText)); });
    const resp = await pg.goto(u + '?probe=' + Date.now(), { waitUntil: 'networkidle' }); await pg.waitForTimeout(3000);
    const info = await pg.evaluate(() => ({ an: !!document.querySelector('script[src*="analytics.js"]'), vis: !!document.querySelector('script[src*="visits.js"]'), nav: [...document.querySelectorAll('script[src*="nav.js"]')].map(s => s.getAttribute('src')).join(','),
      priv: (document.body.innerText.match(/Last updated: [A-Za-z]+ \d+, \d+/) || [''])[0], count: (document.body.innerText.match(/Visit counts[^\n]{0,140}/) || [''])[0] }));
    console.log('PAGE ' + u + ' status=' + (resp && resp.status()) + ' ' + JSON.stringify(info) + ' TRACK=' + JSON.stringify(hits) + ' ERRS=' + JSON.stringify(errs));
    await ctx.close();
  }
  await b.close();
})();
