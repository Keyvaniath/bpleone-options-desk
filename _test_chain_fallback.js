// When the worker's chain feed (/brain/options-chain) answers ok:false, the options pages fall back to the
// published snapshot chain through OptionsSnap.chainOr. Loads js/options-snap.js with a stubbed fetch.
'use strict';
const fs = require('fs'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const NOW = Date.now();
const snap = { ok: true, sym: 'SPY', spot: 688.57, updatedAt: NOW - 10 * 60000, provider: 'Yahoo', oiSource: 'nasdaq',
  cols: ['t', 'k', 'exp', 'bid', 'ask', 'last', 'iv', 'oi', 'vol', 'delta', 'gamma', 'theta'],
  rows: [
    ['C', 690, '2026-12-18', 6.10, 6.30, 6.2, 0.20, 1000, 500, 0.48, 0.02, -0.5],
    ['P', 690, '2026-12-18', 7.40, 7.60, 7.5, 0.22, 900, 700, -0.52, 0.02, -0.5],
    ['C', 690, '2026-12-16', 2.00, 2.10, 2.0, 0.18, 300, 4000, 0.45, 0.05, -1.1],
    ['P', 690, '2026-12-16', 3.30, 3.50, 3.4, 0.21, 400, 5000, -0.55, 0.05, -1.1]
  ] };
let served = snap, calls = [];
const win = {};
const ctx = { window: win, AbortController, setTimeout, clearTimeout, console, Date,
  fetch: async url => { calls.push(url); return { ok: !!served, json: async () => JSON.parse(JSON.stringify(served)) }; } };
ctx.self = win; vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/options-snap.js', 'utf8'), ctx);
const S = win.OptionsSnap;

(async () => {
  ok(S && typeof S.chainOr === 'function' && typeof S.sourceText === 'function', 'chainOr and sourceText exported');

  const e = S.expandChain(snap);
  ok(JSON.stringify(e.expirations) === '["2026-12-16","2026-12-18"]', 'expanded chain lists sorted expirations');
  ok(Math.abs(e.contracts[0].mid - 6.2) < 1e-9 && e.contracts[1].type === 'put', 'mid from bid/ask, type mapped');

  // Working worker chain is kept untouched and no snapshot is fetched.
  calls = [];
  const live = { ok: true, provider: 'CBOE', delayedMin: 15, expirations: ['2026-12-18'], contracts: [{ type: 'call', strike: 1 }] };
  ok((await S.chainOr(live, 'SPY')) === live && calls.length === 0, 'a working worker chain wins');

  // The broken worker answer seen on 12/15 falls back to the snapshot.
  const dead = { ok: false, symbol: 'SPY', provider: 'CBOE', expirations: [], contracts: [] };
  const fb = await S.chainOr(dead, 'spy');
  ok(fb && fb.ok && fb.via === 'snapshot' && fb.contracts.length === 4, 'dead worker chain falls back to the snapshot');
  ok(calls.some(u => /snap-data\/chain\/SPY\.json(\?|$)/.test(u)), 'reads the published SPY chain');
  ok(fb.expirations.length === 2, 'fallback carries expirations for the pages that loop over them');
  ok((await S.chainOr(null, 'SPY')).via === 'snapshot', 'a failed worker fetch (null) falls back too');

  // Expiration filter (Options Lab asks for one expiry).
  const one = await S.chainOr(dead, 'SPY', '2026-12-18');
  ok(one.contracts.length === 2 && one.contracts.every(c => c.expiration === '2026-12-18'), 'expiration filter keeps that expiry only');
  ok((await S.chainOr(dead, 'SPY', '2027-03-19')) === dead, 'an expiry the snapshot lacks returns the worker answer, nothing made up');

  // Stale or missing snapshot: nothing stands in.
  served = Object.assign({}, snap, { updatedAt: NOW - 5 * 864e5 });
  ok((await S.chainOr(dead, 'SPY')) === dead, 'a snapshot older than 4 days is not used');
  served = null;
  ok((await S.chainOr(null, 'SPY')) === null, 'no snapshot and no worker gives null');
  ok((await S.chainOr(dead, 'bad sym!')) === dead, 'bad symbol is refused');

  ok(/Yahoo chain snapshot \+ Nasdaq OI · as of /.test(S.sourceText(fb)), 'snapshot source line names Yahoo, Nasdaq OI and time');
  ok(S.sourceText(live) === 'CBOE ~15-min delayed', 'worker source line');

  // SPY Radar implied move from the fallback: 12/16 ATM straddle 2.05 + 3.40 = 5.45 → ±0.79% of 688.57.
  served = snap;
  const ch = await S.chainOr(dead, 'SPY');
  const inE = ch.contracts.filter(c => c.expiration === '2026-12-16' && c.bid > 0);
  const strad = inE.find(c => c.type === 'call').mid + inE.find(c => c.type === 'put').mid;
  ok(Math.abs(strad - 5.45) < 1e-9 && (strad / 688.57 * 100).toFixed(1) === '0.8', 'straddle math on the fallback chain');

  // Every page that reads the worker chain routes it through chainOr and loads options-snap.js after app.js.
  for (const f of ['spy-radar.html', 'options-board.html', 'options-tranches.html', 'play-journal.html', 'options-lab.html']) {
    const h = fs.readFileSync(f, 'utf8');
    const raw = (h.match(/options-chain\?sym=/g) || []).length;
    const wrapped = (h.match(/OptionsSnap\.chainOr\(/g) || []).length;
    ok(raw > 0 && wrapped === raw, f + ': every chain call has the fallback (' + wrapped + '/' + raw + ')');
    const a = h.indexOf('js/app.js?v=v248'), s = h.indexOf('js/options-snap.js?v=v248');
    ok(a > 0 && s > a, f + ' loads options-snap.js after app.js');
    ok(!/CBOE CHAIN · ~15M DELAYED/.test(h), f + ' no longer promises a CBOE-only chain');
  }
  console.log(`chain fallback: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
