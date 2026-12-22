const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 500, timezoneId: 'America/Los_Angeles' });
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 120)); });
    await p.addInitScript(() => { try { localStorage.setItem('tk_seen_intro', '1'); } catch (e) {} });
    const ov = async (tag) => console.log('OVERFLOW', w, tag, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    await p.goto('http://localhost:8080/chart-screener.html'); await p.waitForTimeout(3500);
    console.log('SCREENER', w, await p.evaluate(() => document.getElementById('nearCard').innerText.replace(/\s+/g, ' ').slice(0, 600)));
    await ov('screener');
    for (const s of ['AMD', 'MSFT', 'SPY', 'CVX']) {
      await p.goto('http://localhost:8080/index.html?sym=' + s + '&view=pro&focus=play'); await p.waitForTimeout(6000);
      console.log('PRO', w, s, await p.evaluate(() => { const c = document.getElementById('pvPlay'); return c ? c.innerText.replace(/\s+/g, ' ').slice(0, 260) : 'no card'; }));
      console.log('LINE', w, s, await p.evaluate(() => (document.querySelector('.cb-playline') || {}).innerText || 'none'));
      await ov('pro-' + s);
    }
    await p.goto('http://localhost:8080/ta-pick.html'); await p.waitForTimeout(4000);
    console.log('PICK', w, await p.evaluate(() => { const c = document.getElementById('playRecord'); return c ? c.innerText.replace(/\s+/g, ' ').slice(0, 400) : 'none'; }));
    await ov('pick');
    console.log('ERRORS', w, errs.length, errs.slice(0, 5).join(' | '));
    await p.close();
  }
  await b.close();
})();
