const { chromium } = require('playwright');
const fs = require('fs');
const st = JSON.parse(fs.readFileSync('data/snap/ta-pick.json', 'utf8'));
const sample = JSON.parse(JSON.stringify(st));
sample.picks = [
  { day: '2026-12-01', sym: 'SPY', side: 'put', status: 'done', entryDay: '2026-12-02', entry: 742.1, exitDay: '2026-12-03', exit: 721.6, how: 'target', underPct: -2.76, optPct: 62.4, usdPerContract: 371 },
  { day: '2026-12-04', sym: 'SPY', side: 'call', status: 'done', entryDay: '2026-12-07', entry: 730.2, exitDay: '2026-12-07', exit: 716.5, how: 'stop', underPct: -1.88, optPct: -48.1, usdPerContract: -290 },
  { day: '2026-12-08', sym: 'QQQ', side: 'call', status: 'done', entryDay: '2026-12-09', entry: 660.1, exitDay: '2026-12-09', exit: 661.3, how: 'time', underPct: 0.18, optPct: -2.3, usdPerContract: -12 }].concat(st.picks);
const pm = { startedOn: '2026-12-01', label: 'not back-tested', records: [
  { sym: 'SPY', signalDay: '2026-12-01', entryDay: '2026-12-02', side: 'put', pmPrice: 741.2, pmTs: Date.parse('2026-12-02T14:28:00Z'), gapAtr: -0.07, action: 'keep', optPct: 62.4, usdPerContract: 371 },
  { sym: 'SPY', signalDay: '2026-12-04', entryDay: '2026-12-07', side: 'call', pmPrice: 722.0, pmTs: Date.parse('2026-12-07T14:29:00Z'), gapAtr: -0.6, action: 'skip', source: 'last premarket minute, read after the open', optPct: -48.1, usdPerContract: -290 }],
  summary: { n: 2, kept: 1, skipped: 1, noCall: 0, graded: 2, keptGraded: 1, skippedGraded: 1, followUsd: 371, ignoreUsd: 81, verdict: 'following premarket helped: the skipped picks would have lost money' } };
const PAGES = [['score-real', null], ['score-sample', 1]];
(async () => {
  const b = await chromium.launch();
  for (const [name, fake] of PAGES) for (const [w, h] of [[1280, 900], [390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    if (fake) { await p.route('**/data/snap/ta-pick.json**', r => r.fulfill({ json: sample })); await p.route('**/data/snap/pm-pick.json**', r => r.fulfill({ json: pm })); }
    await p.goto('http://localhost:8080/ta-pick.html'); await p.waitForTimeout(7000);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const txt = await p.evaluate(() => ['scoreStrip', 'scoreBody', 'pmRecord'].map(i => (document.getElementById(i).innerText || '').slice(0, 400).replace(/\s+/g, ' ')).join(' || '));
    await p.screenshot({ path: `/tmp/shots/${name}-${w}.jpg`, fullPage: true, type: 'jpeg', quality: 55 });
    console.log('PAGE', name, w, 'errors', errs.length, errs[0] || '', 'sideways', sx, 'TEXT', txt);
  }
  await b.close();
})();
