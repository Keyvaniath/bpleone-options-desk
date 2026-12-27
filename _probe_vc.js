const { chromium } = require('playwright'); const fs = require('fs');
const U = 'http://localhost:8080/_sitetp/';
(async () => {
  const b = await chromium.launch(); fs.mkdirSync('/tmp/shots', { recursive: true });
  for (const [w, tag] of [[360, 's'], [390, 'p'], [1280, 'd']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.route('**/*', r => { const u = r.request().url();
      if (u.startsWith('http://localhost') || u.startsWith('https://raw.githubusercontent.com/Keyvaniath/bpleone-options-desk/')) return r.continue();
      if (/\/track$/.test(u)) return r.fulfill({ status: 200, body: '{}' });
      return r.abort(); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
    for (const s of ['aapl', 'nvda', 'spy']) {
      await pg.goto(U + s + '-options.html', { waitUntil: 'networkidle' }); await pg.waitForFunction(() => !/Loading/.test((document.querySelector(".tp-move")||{}).innerText||"Loading"), null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(800);
      try { await pg.getByText('Skip the tour').click({ timeout: 1500 }); } catch (e) {}
      const o = await pg.evaluate(() => ({ tbl: [...document.querySelectorAll('.tp-more')].map(c => { const t = c.querySelector('table'); return t ? Math.round(t.getBoundingClientRect().right - c.getBoundingClientRect().right) : 0; }).join(','), over: document.documentElement.scrollWidth - innerWidth, lines: [...document.querySelectorAll('.tp-line')].map(x => x.innerText.replace(/\s+/g, ' ').slice(0, 330)), detail: document.querySelectorAll('.tp-more tr').length, title: document.title }));
      console.log('PAGE ' + tag + ' ' + s + ' ' + JSON.stringify({ tbl: o.tbl, over: o.over, detail: o.detail, title: o.title }));
      
      if (tag !== 's') await pg.screenshot({ path: `/tmp/shots/tp-${tag}-${s}.png`, fullPage: true });
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs)); await ctx.close();
  }
  await b.close();
})();
