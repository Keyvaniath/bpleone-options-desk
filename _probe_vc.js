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
      await pg.goto(U + s + '-options.html', { waitUntil: 'networkidle' }); await pg.waitForTimeout(1500);
      const o = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, lines: [...document.querySelectorAll('.tp-line')].map(x => x.innerText.replace(/\s+/g, ' ').slice(0, 330)), detail: document.querySelectorAll('.tp-more tr').length, title: document.title }));
      console.log('PAGE ' + tag + ' ' + s + ' ' + JSON.stringify({ over: o.over, detail: o.detail, title: o.title }));
      if (tag === 'p') o.lines.forEach(l => console.log('LINE ' + s + ' ' + l));
      if (tag !== 's' && s === 'aapl') await pg.screenshot({ path: `/tmp/shots/tp-${tag}.png`, fullPage: true });
    }
    console.log('ERRS ' + tag + ' ' + JSON.stringify(errs)); await ctx.close();
  }
  await b.close();
})();
