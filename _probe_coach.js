const { chromium } = require('playwright');
const T = Date.parse('2026-12-22T17:00:00Z');
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date(T) });
    await p.addInitScript(() => { try { localStorage.setItem('tk_live_key', 'test-key'); } catch (e) {} });
    let calls = 0, fail = false, sawAuth = '';
    await p.route('**/brain/live-private', r => {
      calls++; sawAuth = r.request().headers()['authorization'] || '';
      if (fail) return r.fulfill({ status: 500, json: { ok: false } });
      const now = Date.now ? T + calls * 2000 : T;
      return r.fulfill({ json: { ok: true, feed: 'iex', quotes: { SPY: { last: 735 + calls * 0.5, ts: T + calls * 2000 - 1000, dayHigh: 737 + calls, dayLow: 730, open: 731.34 }, QQQ: { last: 680, ts: T + calls * 2000 - 1000, dayHigh: 682, dayLow: 676, open: 678 } } } });
    });
    await p.route('**/brain/quotes**', r => r.fulfill({ json: { quotes: { SPY: { last: 734, ts: T - 6 * 60000, dayHigh: 736, dayLow: 730 }, QQQ: { last: 680, ts: T - 6 * 60000, dayHigh: 682, dayLow: 676 } } } }));
    await p.route('**/brain/bars**', r => r.fulfill({ json: { bars: { SPY: [], QQQ: [] } } }));
    await p.goto('http://localhost:8080/ta-pick.html');
    await p.clock.runFor(4000); await p.waitForTimeout(1500);
    const read = async () => p.evaluate(() => ({ feed: (document.getElementById('feedLine') || {}).innerText, box: ((document.querySelector('#pickSPY .tp-live') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 260) }));
    const a = await read();
    await p.clock.runFor(6000); await p.waitForTimeout(1500);
    const b2 = await read();
    console.log('PAGE', w, 'errors', errs.length, errs[0] || '', 'calls', calls, 'auth', sawAuth === 'Bearer test-key');
    console.log('LIVE1', JSON.stringify(a)); console.log('LIVE2', JSON.stringify(b2));
    await p.screenshot({ path: `/tmp/shots/live-${w}.jpg`, type: 'jpeg', quality: 55 });
    // push the price past the stop through dayHigh (calls grow) is already happening; now drop the feed
    fail = true; await p.clock.runFor(8000); await p.waitForTimeout(2500);
    console.log('DROP', JSON.stringify(await read()));
  }
  await b.close();
})();
