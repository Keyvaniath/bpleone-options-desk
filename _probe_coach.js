const { chromium } = require('playwright');
const fs = require('fs');
const st = JSON.parse(fs.readFileSync('data/snap/ta-pick.json', 'utf8'));
const fresh = JSON.parse(JSON.stringify(st));
fresh.picks = fresh.picks.filter(p => p.status !== 'open').concat([{ day: '2026-12-21', sym: 'SPY', side: 'put', status: 'open', atr: 13.11, closeAtSignal: 731.48, reasons: st.latest.SPY.reasons }]);
fresh.latest.SPY.openPick = false;
const pm = (px, ts) => ({ ok: true, quotes: { SPY: { session: 'pre', ext: px, extTs: Date.parse(ts), reference: 731.48 }, QQQ: { session: 'pre', ext: 678.5, extTs: Date.parse(ts), reference: 677.99 } } });
// [name, url, fake time or null, fake premarket or null, fake pick file or null]
const PAGES = [
  ['pick-now', 'ta-pick.html', null, null, null],
  ['pick-pre-hold', 'ta-pick.html', '2026-12-22T13:00:00Z', pm(740, '2026-12-22T12:58:00Z'), null],
  ['pick-pre-enter', 'ta-pick.html', '2026-12-22T13:00:00Z', pm(733, '2026-12-22T12:58:00Z'), fresh],
  ['pick-pre-skip', 'ta-pick.html', '2026-12-22T13:00:00Z', pm(722, '2026-12-22T12:58:00Z'), fresh],
  ['today-spy', 'index.html?sym=SPY', null, null, null]];
(async () => {
  const b = await chromium.launch();
  for (const [name, url, time, pmq, pick] of PAGES) for (const [w, h] of [[1280, 900], [390, 844]]) {
    if (name !== 'pick-now' && name !== 'pick-pre-enter' && w === 1280) continue;
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    if (time) await p.clock.setFixedTime(new Date(time));
    if (pmq) await p.route('**/brain/premarket**', r => r.fulfill({ json: pmq }));
    if (pick) await p.route('**/data/snap/ta-pick.json**', r => r.fulfill({ json: pick }));
    await p.goto('http://localhost:8080/' + url); await p.waitForTimeout(7000);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const txt = await p.evaluate(() => { const e = document.getElementById('pickSPY') || document.getElementById('pick'); return e ? (e.innerText || '').slice(0, 700).replace(/\s+/g, ' ') : 'none'; });
    await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, fullPage: true, type: 'jpeg', quality: 55 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx, 'TEXT', txt);
  }
  await b.close();
})();
