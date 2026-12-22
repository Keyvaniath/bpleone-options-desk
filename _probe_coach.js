const { chromium } = require('playwright');
const T = Date.parse('2026-12-22T17:00:00Z');
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date(T) });
    await p.addInitScript(() => { try { localStorage.setItem('tk_seen_intro', '1'); if (!sessionStorage.getItem('pv')) { localStorage.setItem('tk_mode', 'simple'); sessionStorage.setItem('pv', '1'); } } catch (e) {} });
    await p.route('**/brain/quotes**', r => r.fulfill({ json: { quotes: { SPY: { last: 734, ts: T - 6 * 60000, dayHigh: 736, dayLow: 730, prevClose: 731.48 }, QQQ: { last: 680, ts: T - 6 * 60000, dayHigh: 682, dayLow: 676 } } } }));
    await p.route('**/brain/bars**', r => r.fulfill({ json: { bars: { SPY: [{ ts: T - 9000000, o: 731.34, h: 736, l: 730, c: 734, v: 1, fin: false }], QQQ: [] } } }));
    await p.route('**/brain/signals**', r => r.fulfill({ json: { signals: [] } }));
    await p.route('**/brain/premarket**', r => r.fulfill({ json: {} }));
    const panel = async () => p.evaluate(() => { const x = document.querySelector('.xp-wrap'); if (!x || x.hidden) return null; const pn = x.querySelector('.xp-panel'); const r = pn.getBoundingClientRect(); return { text: pn.innerText.replace(/\s+/g, ' ').slice(0, 700), top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, links: [...pn.querySelectorAll('.xp-src a')].map(a => a.href) }; });
    const overflow = async () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    // Today
    await p.goto('http://localhost:8080/index.html'); await p.clock.runFor(3000); await p.waitForTimeout(2500);
    const n = await p.evaluate(() => document.querySelectorAll('[data-xp]').length);
    console.log('TODAY', w, 'tappables', n, 'overflow', await overflow());
    await p.click('#checks .cb-q >> nth=2'); await p.waitForTimeout(400);
    console.log('RSI', JSON.stringify(await panel()));
    await p.screenshot({ path: `/tmp/shots/rsi-${w}.jpg`, type: 'jpeg', quality: 55 });
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    console.log('ESC closed', (await panel()) === null);
    // keyboard: focus the MACD check and press Enter
    await p.focus('#checks .cb-q >> nth=3'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    const kb = await panel(); console.log('KEY MACD', kb ? kb.text.slice(0, 200) : null);
    await p.click('.xp-close'); await p.waitForTimeout(200);
    console.log('focus back on check', await p.evaluate(() => document.activeElement && document.activeElement.classList.contains('cb-q')));
    await p.evaluate(() => document.querySelectorAll('details.cb-more').forEach(d => d.open = true));
    for (const sel of ['#watch .cb-chip >> nth=0', '#priceCard .cb-price .v', '#pick .cb-pickside span', '#cards .tk-value span >> nth=4']) {
      try { await p.click(sel, { timeout: 3000 }); await p.waitForTimeout(300); const x = await panel(); console.log('OPEN', sel, x ? x.text.slice(0, 260) : null); await p.keyboard.press('Escape'); } catch (e) { console.log('MISS', sel, e.message.slice(0, 80)); }
    }
    // Pro
    await p.evaluate(() => { localStorage.setItem('tk_mode', 'pro'); }); await p.goto('http://localhost:8080/index.html'); await p.clock.runFor(3000); await p.waitForTimeout(4000);
    const tiles = await p.evaluate(() => document.querySelectorAll('.pv-tile[data-xp]').length);
    console.log('PRO tiles tappable', tiles, 'overflow', await overflow());
    for (const i of [0, 7, 11, 12]) {
      try { await p.click('.pv-tile >> nth=' + i, { timeout: 3000 }); await p.waitForTimeout(300); const x = await panel(); console.log('TILE', i, JSON.stringify(x)); if (i === 12) await p.screenshot({ path: `/tmp/shots/unusual-${w}.jpg`, type: 'jpeg', quality: 55 }); if (i === 0) { await p.click('.xp-how summary'); await p.waitForTimeout(200); await p.screenshot({ path: `/tmp/shots/move-${w}.jpg`, type: 'jpeg', quality: 55 }); } await p.keyboard.press('Escape'); } catch (e) { console.log('MISSTILE', i, e.message.slice(0, 80)); }
    }
    try { await p.click('.pv-chain th[data-xp] >> nth=2', { timeout: 3000 }); await p.waitForTimeout(300); console.log('TH', JSON.stringify(await panel())); await p.keyboard.press('Escape'); } catch (e) { console.log('MISSTH', e.message.slice(0, 80)); }
    const fit = await p.evaluate(() => [...document.querySelectorAll('.tp2-er td:last-child')].map(td => td.innerText).slice(0, 6));
    console.log('FIT', JSON.stringify(fit));
    // Screener
    await p.goto('http://localhost:8080/chart-screener.html'); await p.clock.runFor(2000); await p.waitForTimeout(2500);
    console.log('SCREEN tappables', await p.evaluate(() => document.querySelectorAll('[data-xp]').length), 'overflow', await overflow());
    try { await p.click('#table td[data-xp] >> nth=3', { timeout: 3000 }); await p.waitForTimeout(300); console.log('SCREEN BOXES', JSON.stringify(await panel())); await p.keyboard.press('Escape'); } catch (e) { console.log('MISSSC', e.message.slice(0, 80)); }
    // Pick
    await p.goto('http://localhost:8080/ta-pick.html'); await p.clock.runFor(3000); await p.waitForTimeout(3000);
    console.log('PICK tappables', await p.evaluate(() => document.querySelectorAll('[data-xp]').length), 'overflow', await overflow());
    for (const sel of ['#pickSPY .tp-live-grid .xp-b >> nth=1', '#pickSPY .tp-head span']) {
      try { await p.click(sel, { timeout: 3000 }); await p.waitForTimeout(300); console.log('PICKOPEN', sel, JSON.stringify(await panel())); await p.keyboard.press('Escape'); } catch (e) { console.log('MISSPK', sel, e.message.slice(0, 80)); }
    }
    await p.screenshot({ path: `/tmp/shots/pick-${w}.jpg`, type: 'jpeg', quality: 55 });
    // Practice
    await p.goto('http://localhost:8080/practice.html'); await p.waitForTimeout(2500);
    try { await p.click('#stats .pr-stat >> nth=0', { timeout: 3000 }); await p.waitForTimeout(300); console.log('PRACTICE', JSON.stringify(await panel())); } catch (e) { console.log('MISSPR', e.message.slice(0, 80)); }
    console.log('ERRORS', w, errs.length, errs.slice(0, 3).join(' | '));
    await p.close();
  }
  await b.close();
})();
