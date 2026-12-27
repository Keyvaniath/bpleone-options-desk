// node _test_options_snapshot.js — pure-math checks for the options snapshot publisher.
'use strict';
const S = require('./_options_snapshot.js');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.log('FAIL: ' + msg); } }
function near(a, b, tol) { return Math.abs(a - b) <= tol; }

// OCC parsing
const p = S.parseOcc('SPY261218C00690000');
ok(p && p.exp === '2026-12-18' && p.type === 'C' && p.strike === 690, 'parseOcc SPY call');
ok(S.parseOcc('BRKB270115P00412500').strike === 412.5, 'parseOcc half strike');
ok(S.parseOcc('junk') === null, 'parseOcc junk');

// normal CDF + greeks
ok(near(S.normCdf(0), 0.5, 1e-6) && near(S.normCdf(1.96), 0.975, 1e-3), 'normCdf');
const now = Date.UTC(2026, 11, 15, 17, 0, 0); // Tue Dec 15 2026 12:00 ET
const d = S.bsDelta('C', 100, 100, 30 / 365, 0.2);
ok(d > 0.5 && d < 0.56, 'ATM call delta ~0.52, got ' + d);
ok(near(S.bsDelta('P', 100, 100, 30 / 365, 0.2), d - 1, 1e-9), 'put-call delta parity');
ok(S.bsGamma(100, 100, 30 / 365, 0.2) > S.bsGamma(100, 120, 30 / 365, 0.2), 'gamma peaks ATM');
ok(S.dte('2026-12-18', now) === 3, 'dte Fri from Tue = 3');

// synthetic chain: spot 100, expiry Jan 15 2027
const exp = '2027-01-15';
const C = (type, strike, oi, volume, bid, ask, iv) => ({ type, strike, exp, oi, volume, bid, ask, last: null, iv });
const chain = [
  C('C', 95, 100, 10, 6.0, 6.2, 0.25), C('P', 95, 2000, 50, 0.9, 1.0, 0.27),
  C('C', 100, 500, 4000, 2.4, 2.6, 0.22), C('P', 100, 800, 300, 2.3, 2.5, 0.23),
  C('C', 105, 3000, 100, 0.8, 0.9, 0.21), C('P', 105, 100, 20, 5.6, 5.9, 0.24)
];
const s = S.summarize('TEST', 100, chain.concat([C('C', 50, 10, 9000, 49.9, 50.1, 2.5)]), now); // deep ITM call must be ignored
ok(s.flow.callVol === 4110 /* deep ITM 50C excluded */ && s.flow.putVol === 370, 'volumes summed');
ok(s.flow.callDollar === Math.round(10 * 6.1 * 100 + 4000 * 2.5 * 100 + 100 * 0.85 * 100), '$-flow = vol x mid x 100');
ok(s.flow.unusual === 1, 'one contract with vol > OI');
ok(s.unusualRows.length === 1 && s.unusualRows[0].k === 100 && s.unusualRows[0].prem === 1000000, 'unusual row premium $1.0M');
ok(near(s.detail.expMove, 4.9, 1e-9), 'expected move = ATM straddle mid 2.5+2.4');
ok(s.detail.maxPain === 100, 'max pain at 100, got ' + s.detail.maxPain);
ok(s.detail.gex && s.detail.gex.callWall === 105 && s.detail.gex.putWall === 95, 'walls: call 105, put 95');
const f = s.detail.gex.flip;
ok(f === null || (f > 88 && f < 112), 'flip inside grid or null: ' + f);
// vanna/charm: finite-difference checks against delta
const h = 1e-4, dv = (S.bsDelta('C', 100, 105, 0.1, 0.25 + h) - S.bsDelta('C', 100, 105, 0.1, 0.25 - h)) / (2 * h);
ok(near(S.bsVanna(100, 105, 0.1, 0.25), dv, 1e-4), 'vanna = dDelta/dVol');
const dt = 1 / 365, dc = (S.bsDelta('C', 100, 105, 0.1 - dt, 0.25) - S.bsDelta('C', 100, 105, 0.1, 0.25));
ok(near(S.bsCharm(100, 105, 0.1, 0.25), dc, 2e-4), 'charm = delta change over one day, got ' + S.bsCharm(100, 105, 0.1, 0.25) + ' vs ' + dc);
ok(s.detail.gex.byStrike[0].length === 4, 'byStrike rows carry gamma, vanna, charm');
// GEX sign: heavy put OI only => negative
ok(S.gexAt([C('P', 100, 1000, 0, 1, 1, 0.2)], 100, now) < 0, 'put OI gives negative GEX');

// snapshot + tide
const snap = S.buildSnapshot([{ sym: 'TEST', spot: 100, contracts: chain, source: 'yahoo' }], now, null);
ok(snap && snap.ok && snap.provider === 'Yahoo' && snap.symbols_with_data === 1, 'snapshot built');
ok(snap.unusualContracts[0].newVol === null, 'newVol null with no previous snapshot');
const prev = { day: snap.day, unusualContracts: [{ sym: 'TEST', t: 'C', k: 100, exp, vol: 3500 }] };
const snap2 = S.buildSnapshot([{ sym: 'TEST', spot: 100, contracts: chain, source: 'cboe' }], now, prev);
ok(snap2.unusualContracts[0].newVol === 500, 'newVol = 4000 - 3500');
ok(S.buildSnapshot([], now, null) === null, 'no data => null (nothing written)');
// next-day OI follow-through
const yday = { day: '2026-12-14', unusualContracts: [{ sym: 'TEST', t: 'C', k: 100, exp, vol: 4000, oi: 200, prem: 1000000 }] };
const snap3 = S.buildSnapshot([{ sym: 'TEST', spot: 100, contracts: chain, source: 'yahoo' }], now, yday);
const ft = snap3.oiFollowThrough;
ok(ft && ft.fromDay === '2026-12-14' && ft.rows.length === 1, 'follow-through reads the previous session');
ok(ft.rows[0].oiNow === 500 && ft.rows[0].oiChange === 300 && ft.rows[0].kept === 0.08, 'OI 200 -> 500 kept 300 of 4000');
const snap4 = S.buildSnapshot([{ sym: 'TEST', spot: 100, contracts: chain, source: 'yahoo' }], now + 9e5, snap3);
ok(snap4.oiFollowThrough && snap4.oiFollowThrough.fromDay === '2026-12-14', 'previous session carried through the day');
const t1 = S.updateTide(null, snap), t2 = S.updateTide(t1, snap);
ok(t1.points.length === 1 && t2.points.length === 1, 'tide skips unchanged points');
ok(S.updateTide({ day: '2000-01-01', points: [[1, 2, 3]] }, snap).points.length === 1, 'tide resets on a new day');

// per-name chain file (Options Chain / IV Skew / Strike Chaser)
const tc = S.bsTheta('C', 100, 100, 30 / 365, 0.3), tp = S.bsTheta('P', 100, 100, 30 / 365, 0.3);
ok(tc < 0 && tp < 0 && Math.abs((tc - tp) - (-0.04 * 100 * Math.exp(-0.04 * 30 / 365) / 365)) < 1e-9, 'theta call - put = -rK e^-rT per day');
const cfIn = { sym: 'TEST', spot: 100, source: 'yahoo', oiSource: 'nasdaq', contracts: [
  { type: 'C', strike: 100, exp, bid: 1, ask: 1.2, last: 1.1, iv: 0.3, oi: 10, volume: 5 },
  { type: 'P', strike: 95, exp, bid: 0.5, ask: 0.6, last: 0.55, iv: 0.35, oi: 20, volume: 7 },
  { type: 'C', strike: 130, exp, bid: 0, ask: 0.01, iv: 0.9, oi: 1, volume: 0 },        // >15% from spot: dropped
  { type: 'C', strike: 100, exp: '2026-12-01', bid: 1, ask: 1, iv: 0.3, oi: 1, volume: 1 } // expired: dropped
] };
const cf = S.buildChainFile(cfIn, now);
ok(cf && cf.rows.length === 2 && cf.oiSource === 'nasdaq' && cf.provider === 'Yahoo', 'chain file keeps live strikes within 15%');
ok(cf.rows[0][0] === 'P' && cf.rows[0][1] === 95, 'chain rows sorted by expiry then strike');
const back = JSON.parse(S.chainFileText(cf));
ok(back.rows.length === 2 && back.cols.length === 12 && back.sym === 'TEST', 'chain file text round-trips');
ok(S.chainDue(null, now) && !S.chainDue({ updatedAt: now - 10 * 6e4, day: S.nyDay(now) }, now) && S.chainDue({ updatedAt: now - 30 * 6e4, day: S.nyDay(now) }, now), 'chain file rewritten at most every 25 min');
// browser reader expands rows back to the worker contract shape
const vm = require('vm'); const ctx = { window: {}, AbortController, setTimeout, clearTimeout, fetch: async () => ({ ok: false }) };
vm.runInNewContext(require('fs').readFileSync(__dirname + '/js/options-snap.js', 'utf8'), ctx);
const ex = ctx.window.OptionsSnap.expandChain(back);
ok(ex && ex.via === 'snapshot' && ex.contracts.length === 2, 'expandChain gives contracts');
const pc = ex.contracts.find(c => c.type === 'put');
ok(pc.strike === 95 && pc.expiration === exp && Math.abs(pc.mid - 0.55) < 1e-9 && pc.oi === 20 && pc.volume === 7 && pc.delta < 0, 'expanded put has mid, OI, volume, delta');

// one basket everywhere: the fetcher, the publisher and the pages' reader list the same 44 names
const pyList = (require('fs').readFileSync(__dirname + '/_options_fetch.py', 'utf8').match(/BASKET = \[([\s\S]*?)\]/) || [])[1] || '';
const pyBasket = (pyList.match(/"([A-Z.]+)"/g) || []).map(x => x.replace(/"/g, ''));
const jsBasket = Array.from(ctx.window.OptionsSnap.BASKET || []);
ok(pyBasket.length === 44 && new Set(pyBasket).size === 44, 'fetcher tracks 44 distinct names');
ok(JSON.stringify(pyBasket) === JSON.stringify(S.BASKET) && JSON.stringify(pyBasket) === JSON.stringify(jsBasket), 'fetcher, publisher and page reader list the same basket');
ok(['VST', 'MU', 'NVDA', 'BE', 'GOOGL', 'ASML'].every(x => pyBasket.includes(x)), 'basket includes the coverage names');
const scr = require('./data/snap/ta-screen.json');
ok(scr.rows.every(r => pyBasket.includes(r.sym)), 'every Chart Screener name has an options chain');
const pyTxt = require('fs').readFileSync(__dirname + '/_options_fetch.py', 'utf8');
ok(/NASDAQ_TIMEOUT = 8/.test(pyTxt) && /timeout=NASDAQ_TIMEOUT/.test(pyTxt) && /if gate\.open:/.test(pyTxt) && /gate\.miss\(\)/.test(pyTxt), 'a Nasdaq outage no longer eats the time budget');
ok(/pick = near\[:expiry_cap\(sym\)\]/.test(pyTxt) && /MAX_EXPIRIES_ADDED = 6/.test(pyTxt), 'the added Screener names take fewer expiries');

// iv30 falls back to the nearest strikes with a real IV when the at-the-money strike has none
{
  const e30 = new Date(now + 30 * 864e5).toISOString().slice(0, 10);
  const rows = [
    { type: 'C', strike: 100, exp: e30, bid: 2, ask: 2.2, iv: 0.00001, oi: 100, volume: 10 },
    { type: 'P', strike: 100, exp: e30, bid: 2, ask: 2.2, iv: 0, oi: 100, volume: 10 },
    { type: 'C', strike: 102, exp: e30, bid: 1.2, ask: 1.4, iv: 0.40, oi: 100, volume: 10 },
    { type: 'P', strike: 98, exp: e30, bid: 1.2, ask: 1.4, iv: 0.44, oi: 100, volume: 10 },
  ];
  const sm = S.summarize('FB30', 100, rows, now);
  ok(sm && sm.detail && Math.abs(sm.detail.iv30 - 0.42) < 1e-9, 'iv30 uses the nearest real IVs when the ATM strike has none');
}


// 12/22 audit: an expiry that lists only calls near the money must not be the front (META, Dec 23)
{
  const P2 = (type, strike, e, bid, ask) => ({ type, strike, exp: e, oi: 100, volume: 10, bid, ask, last: null, iv: 0.3 });
  const rows = [P2('C', 100, '2026-12-16', 1.0, 1.1), P2('C', 105, '2026-12-16', 0.2, 0.3),
    P2('C', 100, '2026-12-18', 2.0, 2.2), P2('P', 100, '2026-12-18', 1.9, 2.1), P2('C', 95, '2026-12-18', 5.5, 5.7), P2('P', 95, '2026-12-18', 0.4, 0.5)];
  const sm = S.summarize('PART', 100, rows, now);
  ok(sm && sm.detail && sm.detail.front === '2026-12-18', 'front skips an expiry with no put at the money, got ' + (sm && sm.detail && sm.detail.front));
  ok(sm && sm.detail && Math.abs(sm.detail.expMove - 4.1) < 1e-9, 'expected move from the full straddle, got ' + (sm && sm.detail && sm.detail.expMove));
}

// 12/22: IV re-solved from option prices at the stock price the quotes imply (Yahoo's call/put IVs disagreed)
{
  ok(near(S.solveIV('C', 100, 105, 30 / 365, S.bsPrice('C', 100, 105, 30 / 365, 0.31)), 0.31, 1e-6), 'solveIV inverts bsPrice (call)');
  ok(near(S.solveIV('P', 100, 92, 30 / 365, S.bsPrice('P', 100, 92, 30 / 365, 0.42)), 0.42, 1e-6), 'solveIV inverts bsPrice (put)');
  ok(S.solveIV('C', 100, 100, 30 / 365, 0) === null && S.solveIV('C', 100, 100, 30 / 365, 150) === null, 'solveIV refuses impossible prices');
  const e = '2027-01-15', T = (S.expiryMs(e) - now) / (365 * 864e5), trueS = 100, ivAt = (k) => 0.20 + 0.004 * Math.abs(100 - k);
  const mk = () => {
    const rows = [];
    for (let k = 80; k <= 120; k += 5) for (const t of ['C', 'P']) {
      const px = S.bsPrice(t, trueS, k, T, ivAt(k));
      // Yahoo-style junk: IVs worked out from a stale stock price, so calls and puts disagree
      rows.push({ type: t, strike: k, exp: e, bid: Math.max(0, px - 0.02), ask: px + 0.02, last: null, iv: t === 'C' ? ivAt(k) + 0.06 : ivAt(k) - 0.04, oi: 100, volume: 10 });
    }
    return rows;
  };
  const r = { sym: 'FIX', spot: 99.4, source: 'yahoo', contracts: mk() };
  S.fixIVs(r, now);
  const at = (t, k) => r.contracts.find(c => c.type === t && c.strike === k);
  ok(near(at('C', 100).sx, trueS, 0.02), 'implied stock price read from parity, got ' + at('C', 100).sx);
  ok(near(at('C', 100).iv, at('P', 100).iv, 1e-9) && near(at('C', 90).iv, at('P', 90).iv, 1e-9), 'call and put at one strike share one IV');
  ok(near(at('P', 90).iv, ivAt(90), 0.01) && near(at('C', 110).iv, ivAt(110), 0.01), 'IV recovered from the out-of-the-money side');
  ok(near(at('C', 80).iv, ivAt(80), 0.02), 'deep in-the-money call gets a sensible IV, got ' + at('C', 80).iv);
  ok(at('C', 100).ivQuoted === ivAt(100) + 0.06, 'Yahoo IV kept as ivQuoted');
  const cf = S.buildChainFile(r, now), row = cf.rows.find(x => x[0] === 'C' && x[1] === 100), prow = cf.rows.find(x => x[0] === 'P' && x[1] === 100);
  ok(near(row[9] - prow[9], 1, 0.002), 'chain deltas obey put-call parity');
  const cb = { sym: 'CB', spot: 99.4, source: 'cboe', contracts: mk() };
  S.fixIVs(cb, now);
  ok(cb.contracts.every(c => c.ivQuoted === undefined && c.sx === undefined), 'CBOE chains left as they are');
  const wild = { sym: 'W', spot: 80, source: 'yahoo', contracts: mk() };
  S.fixIVs(wild, now);
  ok(wild.contracts.every(c => c.sx === undefined), 'implied price far from the stock quote is ignored');
}

// 12/22: the unusual count uses the list's own rule ($50K+), and each name keeps its own top rows
{
  const U = (k, vol, oi, bid, ask) => ({ type: 'C', strike: k, exp: '2027-01-15', oi, volume: vol, bid, ask, last: null, iv: 0.3 });
  const rows = [U(100, 500, 10, 2.0, 2.2), U(105, 300, 20, 0.5, 0.6), U(110, 200, 5, 0.1, 0.12), U(95, 900, 100, 6.0, 6.2)];
  const sm = S.summarize('UNU', 100, rows, now);
  ok(sm.flow.unusual === 4 && sm.flow.unusualBig === 2, 'count of all flagged vs $50K+ flagged, got ' + sm.flow.unusual + '/' + sm.flow.unusualBig);
  ok(sm.detail.unusualTop.length === 2 && sm.detail.unusualTop[0].k === 95, 'name keeps its own $50K+ rows, biggest first');
}

console.log('options snapshot: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
