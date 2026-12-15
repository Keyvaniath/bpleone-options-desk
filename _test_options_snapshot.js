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

console.log('options snapshot: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
