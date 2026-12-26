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
    for (const s of ['AMD', 'SPY', 'CVX', 'HD', 'AAPL']) {
      await p.goto('http://localhost:8080/index.html?sym=' + s + '&view=pro&focus=play'); await p.waitForTimeout(6000);
      console.log('PRO', w, s, await p.evaluate(() => { const c = document.getElementById('pvPlay'); return c ? c.innerText.replace(/\s+/g, ' ').slice(0, 260) : 'no card'; }));
      console.log('UNUSUAL', w, s, await p.evaluate(() => { const t = [...document.querySelectorAll('.pv-tile')].find(x => /Unusual contracts/.test(x.innerText)); const l = [...document.querySelectorAll('.card-title')].find(x => /Unusual contracts today/.test(x.innerText)); return (t ? t.innerText.replace(/\s+/g, ' ') : 'no tile') + ' || ' + (l ? l.closest('.card').innerText.replace(/\s+/g, ' ').slice(0, 160) : 'no list'); }));
      console.log('BT', w, s, await p.evaluate(() => { const b = document.querySelector('.pc-bt'); return b ? b.innerText.replace(/\s+/g, ' ').slice(0, 520) : 'no bt'; }));
      console.log('LINE', w, s, await p.evaluate(() => (document.querySelector('.cb-playline') || {}).innerText || 'none'));
      const hasBox = await p.evaluate(() => { const d = document.querySelector('.pc-how'); if (!d) return false; d.open = true; return true; });
      if (hasBox) {
        await p.waitForTimeout(300);
        console.log('BOX', w, s, await p.evaluate(() => document.querySelector('.pc-how').innerText.replace(/\s+/g, ' ').slice(0, 900)));
        if (s === 'AAPL' || s === 'HD') { const f = '/tmp/shots/box-' + w + '-' + s + '.jpg'; await (await p.$('#pvPlay')).screenshot({ path: f, type: 'jpeg', quality: 70 }); console.log('=====FILE ' + f); console.log(require('zlib').gzipSync(require('fs').readFileSync(f)).toString('base64')); }
      } else console.log('BOX', w, s, 'none');
      await ov('pro-' + s);
    }
    for (const pg of ['practice.html', 'learn.html', 'disclosures.html', 'about.html']) { await p.goto('http://localhost:8080/' + pg); await p.waitForTimeout(2500); await ov(pg); }
    console.log('ABOUT', w, await p.evaluate(() => document.getElementById('record').innerText.replace(/\s+/g, ' ').slice(0, 700)));
    if (w === 390) { const f = '/tmp/shots/about-390.jpg'; await p.screenshot({ path: f, type: 'jpeg', quality: 60, fullPage: true }); console.log('=====FILE ' + f); console.log(require('zlib').gzipSync(require('fs').readFileSync(f)).toString('base64')); }
    await p.goto('http://localhost:8080/ta-pick.html'); await p.waitForTimeout(4000);
    console.log('PICK', w, await p.evaluate(() => { const c = document.getElementById('playRecord'); return c ? c.innerText.replace(/\s+/g, ' ').slice(0, 400) : 'none'; }));
    await ov('pick');
    console.log('ERRORS', w, errs.length, errs.slice(0, 5).join(' | '));
    await p.close();
  }
  await b.close();
})();
