const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const r = JSON.parse(fs.readFileSync('data/snap/play-record.json'));
  console.log('RECORD', JSON.stringify(r.summary.all));
  r.plays.forEach(p => console.log('PLAYREC', JSON.stringify(p)));
  const sc = JSON.parse(fs.readFileSync('data/snap/ta-screen.json'));
  console.log('SCREENDAY', sc.day, 'withNext', sc.rows.filter(x => x.next).length);
  const NP = require('./js/near-play.js'); const R = NP.rank(sc.rows, 5, r);
  console.log('NOW', JSON.stringify(R.now)); R.near.forEach(n => console.log('NEAR', n.sym, n.side, NP.sentence(n)));
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 500, timezoneId: 'America/Los_Angeles' });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('tk_seen_intro', '1'); localStorage.setItem('tk_mode', 'simple'); } catch (e) {} });
    await p.goto('http://localhost:8080/chart-screener.html'); await p.waitForTimeout(3500);
    console.log('NEARTEXT', w, await p.evaluate(() => document.getElementById('nearCard').innerText.replace(/\s+/g, ' ').slice(0, 1500)));
    const el = await p.$('#nearCard'); if (el) await el.screenshot({ path: `/tmp/shots/${w}-near.jpg`, type: 'jpeg', quality: 60 });
    const a = await p.$('#near a');
    if (a) { await a.click(); await p.waitForTimeout(6000);
      console.log('PRO', w, p.url(), await p.evaluate(() => { const c = document.getElementById('pvPlay'); return c ? Math.round(c.getBoundingClientRect().top) + ' ' + c.innerText.replace(/\s+/g, ' ').slice(0, 300) : 'no card'; }));
      await p.screenshot({ path: `/tmp/shots/${w}-pro.jpg`, type: 'jpeg', quality: 55 }); }
    await p.goto('http://localhost:8080/ta-pick.html'); await p.waitForTimeout(3500);
    const pr = await p.$('#playRecord'); if (pr) { console.log('PICKREC', w, await p.evaluate(() => document.getElementById('playRecord').innerText.replace(/\s+/g, ' ').slice(0, 1200))); await pr.screenshot({ path: `/tmp/shots/${w}-playrec.jpg`, type: 'jpeg', quality: 60 }); }
    console.log('OVERFLOW', w, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    console.log('ERRORS', w, errs.length, errs.slice(0, 3).join(' | '));
    await p.close();
  }
  await b.close();
})();
