const { chromium } = require('playwright');
const T = Date.parse('2026-12-22T17:00:00Z');
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 500 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date(T) });
    await p.addInitScript(() => { try { localStorage.setItem('tk_seen_intro', '1'); } catch (e) {} });
    await p.route('**/brain/**', r => r.fulfill({ json: {} }));
    const overflow = async () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    // Screener Pro table
    await p.goto('http://localhost:8080/chart-screener.html'); await p.waitForTimeout(1500);
    await p.click('.cb-mode button[data-m="pro"], button:has-text("Pro options")').catch(() => {});
    await p.waitForTimeout(2500);
    const heads = await p.evaluate(() => [...document.querySelectorAll('.ps-table .tt-h')].map(x => x.innerText));
    console.log('HEADS', w, JSON.stringify(heads), 'overflow', await overflow());
    await p.hover('.ps-table .tt-h >> nth=3').catch(() => {});
    await p.waitForTimeout(200);
    console.log('TIP visible', await p.evaluate(() => { const t = document.querySelectorAll('.ps-table .tt-tip')[3]; return t && getComputedStyle(t).display !== 'none' ? t.innerText : null; }));
    await p.click('.ps-table .tt-h >> nth=3'); await p.waitForTimeout(400);
    const col = async i => p.evaluate(i => [...document.querySelectorAll('.ps-table tbody tr')].map(tr => tr.children[i].innerText.replace(/\s+/g, '')).slice(0, 5), i);
    console.log('SORT desc IV', JSON.stringify(await col(3)), await p.evaluate(() => document.querySelector('#pst-bar').innerText.replace(/\s+/g, ' ')));
    await p.click('.ps-table .tt-h >> nth=3'); await p.waitForTimeout(400);
    console.log('SORT asc IV', JSON.stringify(await col(3)));
    await p.click('#pst-bar summary'); await p.selectOption('[data-tt-fcol]', 'iv30'); await p.fill('[data-tt-min]', '40'); await p.click('[data-tt-add]'); await p.waitForTimeout(400);
    console.log('FILTER', JSON.stringify(await col(0)), await p.evaluate(() => document.querySelector('#pst-bar').innerText.replace(/\s+/g, ' ')));
    await p.screenshot({ path: `/tmp/shots/screen-${w}.jpg`, type: 'jpeg', quality: 55 });
    await p.click('[data-tt-clear="all"]'); await p.waitForTimeout(400);
    console.log('CLEARED rows', await p.evaluate(() => document.querySelectorAll('.ps-table tbody tr').length));
    const href = await p.getAttribute('.pv-rowlink >> nth=0', 'href');
    console.log('ROW href', href);
    // Open the expired SPY 730 call from the list
    await p.click('.pv-rowlink >> nth=0'); await p.waitForLoadState(); await p.waitForTimeout(4500);
    const card = await p.evaluate(() => { const c = document.getElementById('pvContract'); return c ? { text: c.innerText.replace(/\s+/g, ' ').slice(0, 900), top: Math.round(c.getBoundingClientRect().top) } : null; });
    console.log('CARD', JSON.stringify(card));
    await p.screenshot({ path: `/tmp/shots/card-${w}.jpg`, type: 'jpeg', quality: 55 });
    // A live contract: SPY 730 call Dec 22 from Today's own list (if present) - open with URL
    await p.goto('http://localhost:8080/index.html?sym=SPY&view=pro&c=C%7C735%7C2026-12-28#pvContract'); await p.waitForTimeout(4500);
    console.log('LIVE row', await p.evaluate(() => { const r = document.getElementById('pvFocusRow'); const on = document.querySelector('.pv-exp.on'); return { row: r ? r.innerText.replace(/\s+/g, ' ').slice(0, 120) : null, exp: on ? on.innerText : null, card: (document.getElementById('pvContract') || {}).innerText ? document.getElementById('pvContract').innerText.slice(0, 160) : null }; }));
    // What-if from a price to watch
    await p.goto('http://localhost:8080/index.html?sym=SPY'); await p.waitForTimeout(3500);
    await p.evaluate(() => { localStorage.setItem('tk_mode', 'simple'); });
    await p.goto('http://localhost:8080/index.html?sym=SPY'); await p.waitForTimeout(3500);
    console.log('WATCH', await p.evaluate(() => document.getElementById('watch').innerText.replace(/\s+/g, ' ').slice(0, 500)));
    await p.click('.cb-whatif >> nth=0'); await p.waitForTimeout(4500);
    console.log('WHATIF', await p.evaluate(() => { const x = document.querySelector('.tp2-what'); const tiles = [...document.querySelectorAll('.tp2-tiles .pv-tile')].map(t => t.innerText.replace(/\s+/g, ' ')); return { what: x ? x.innerText.replace(/\s+/g, ' ') : null, tiles, type: (document.querySelector('.tp2-seg .on') || {}).innerText }; }));
    await p.screenshot({ path: `/tmp/shots/whatif-${w}.jpg`, type: 'jpeg', quality: 55 });
    console.log('ERRORS', w, errs.length, errs.slice(0, 3).join(' | '));
    await p.close();
  }
  await b.close();
})();
