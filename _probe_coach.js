const { chromium } = require('playwright');
const PAGES = [['spy-pro', 'index.html?sym=SPY', 'pro'], ['qqq-pro', 'index.html?sym=QQQ', 'pro'], ['nvda-pro', 'index.html?sym=NVDA', 'pro'], ['spy-simple', 'index.html?sym=SPY', 'simple']];
(async () => {
  const b = await chromium.launch();
  for (const [name, url, mode] of PAGES) for (const [w, h] of [[1280, 900], [390, 844]]) {
    if ((name === 'nvda-pro' || name === 'spy-simple' || name === 'qqq-pro') && w === 1280) continue;
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(m => { try { localStorage.setItem('tk_mode', m); localStorage.setItem('tk_seen_intro', '1'); } catch (e) {} }, mode);
    await p.goto('http://localhost:8080/' + url); await p.waitForTimeout(9000);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const txt = await p.evaluate(() => { const e = document.getElementById('pvPlanner'); return e ? (e.innerText || '').slice(0, 900).replace(/\s+/g, ' ') : 'no planner'; });
    if (name === 'spy-pro') {
      // change a control: switch to a call and a later expiry
      try { await p.click('#pvPlanner button[data-v="call"]'); await p.waitForTimeout(500); } catch (e) { errs.push('click ' + e.message); }
      const after = await p.evaluate(() => { const e = document.querySelector('#pvPlanner .tp2-tiles'); return e ? e.innerText.replace(/\s+/g, ' ').slice(0, 300) : 'none'; });
      console.log('AFTER call click', after);
    }
    const el = await p.$('#pvPlanner');
    if (el) await el.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, type: 'jpeg', quality: 55 }); else await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, type: 'jpeg', quality: 55 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx, 'TEXT', txt);
  }
  await b.close();
})();
