// node _test_options_today.js - the Options Today page boils the published snapshot down to one screen without inventing anything.
const fs = require('fs');
const T = require('./js/options-today.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

const flow = { ok: true, updatedAt: Date.now(), flows: [
  { sym: 'SPY', callDollar: 300e6, putDollar: 1900e6, unusual: 500 },
  { sym: 'QQQ', callDollar: 100e6, putDollar: 200e6, unusual: 100 },
  { sym: 'NVDA', callDollar: 80e6, putDollar: 20e6, unusual: 40 },    // net +0.6, calls
  { sym: 'TSLA', callDollar: 50e6, putDollar: 45e6, unusual: 30 },    // net +0.05, balanced
  { sym: 'MU', callDollar: 10e6, putDollar: 30e6, unusual: 20 },      // net -0.5, puts
  { sym: 'SOFI', callDollar: 3e6, putDollar: 0.1e6, unusual: 5 }      // under $5M: left out of the lean list
], unusualContracts: [
  { sym: 'SPY', t: 'P', k: 695, exp: '2026-12-15', dte: 0, vol: 515717, oi: 4973, prem: 152652232, otm: -0.6 },
  { sym: 'NVDA', t: 'C', k: 200, exp: '2026-12-19', dte: 4, vol: 90000, oi: 1000, prem: 9e6, otm: 3.1 },
  { sym: 'MU', t: 'P', k: 700, exp: '2026-12-18', dte: 3, vol: 20000, oi: 900, prem: 40e6, otm: 5.8 },
  { sym: 'X', t: 'C', k: 1, exp: '2026-12-18', dte: 3, vol: 1, oi: 0, prem: 0 }   // no premium: never shown
] };

// Tide
const t = T.tide(flow);
ok(near(t.all.callDollar, 543e6) && near(t.all.putDollar, 2195.1e6), 'basket totals add every name');
ok(near(t.stocks.callDollar, 143e6) && near(t.stocks.putDollar, 95.1e6) && t.stocks.lean === 'calls', 'single stocks are summed apart from the index funds');
ok(t.index.callDollar === 400e6 && t.index.putDollar === 2100e6 && t.index.lean === 'puts', 'index funds alone');
ok(near(t.all.net, -0.603) && t.all.lean === 'puts' && t.names === 6, 'net is (calls - puts) / total, rounded to 0.1%');
ok(T.tide(null) === null && T.tide({ flows: [] }) === null, 'no flow file gives null, not zeros');

// Top trades
const top = T.topTrades(flow, 2);
ok(top.length === 2 && top[0].sym === 'SPY' && top[1].sym === 'MU', 'biggest premium first');
ok(T.topTrades(flow, 10).every(u => u.prem > 0) && T.topTrades(flow, 10).length === 3, 'contracts without premium are dropped');
ok(T.topTrades(flow, 5, true).map(u => u.sym).join() === 'MU,NVDA', 'single stocks only leaves out the index funds');
ok(T.topTrades(null).length === 0, 'no file gives an empty list');

ok(/l === 'mixed'/.test(fs.readFileSync(__dirname + '/options-today.html', 'utf8')), 'the earnings file\'s mixed lean shows as balanced');
// Lopsided
const l = T.lopsided(flow, 3);
ok(l.calls.length === 1 && l.calls[0].sym === 'NVDA' && near(l.calls[0].net, 0.6), 'call-heavy single stock');
ok(l.puts.length === 1 && l.puts[0].sym === 'MU' && near(l.puts[0].net, -0.5), 'put-heavy single stock');
ok(l.counted === 3 && !l.calls.concat(l.puts).some(r => ['SPY', 'QQQ', 'SOFI', 'TSLA'].indexOf(r.sym) >= 0), 'index funds, small names and balanced names stay out');

// Earnings this week
const ef = { ok: true, updatedAt: Date.now(), day: '2026-12-15', names: [
  { sym: 'MU', date: '2026-12-17', timing: 'amc', impliedPct: 9.3, ratio: 1.57, status: 'ok', callDollar: 158.5e6, putDollar: 125.2e6, lean: 'balanced', unusual: 76, idea: { status: 'ok' } },
  { sym: 'NKE', date: '2026-12-18', timing: 'amc', impliedPct: 8.1, ratio: 1.36, status: 'ok', callDollar: 2e6, putDollar: 0.5e6, lean: 'calls', unusual: 3, idea: { status: 'no-quotes' } },
  { sym: 'FDX', date: '2026-12-22', impliedPct: 6, status: 'no-chain' },
  { sym: 'LATE', date: '2026-12-29', impliedPct: 5, status: 'ok', callDollar: 1, putDollar: 1 }
] };
const w = T.earningsWeek(ef);
ok(w.length === 3 && w.map(x => x.sym).join() === 'MU,NKE,FDX', 'reports in the next 7 days only');
ok(w[0].idea === true && w[1].idea === false && w[2].idea === false, 'a trade idea is flagged only when one was priced');
ok(w[2].status === 'no-chain' && w[2].ratio === null, 'a name with no chain is listed, not given made-up flow');
ok(T.earningsWeek(null) === null && T.earningsWeek({ ok: true, names: [] }) === null, 'no file or no day gives null');

// IV
const ivEarly = { updatedAt: Date.now(), startedOn: '2026-12-15', minDays: 20, ranks: {
  SPY: { iv: 0.21, days: 1, ready: false, rank: null }, MSTR: { iv: 0.9, days: 1, ready: false, rank: null },
  SMCI: { iv: 0.8, days: 1, ready: false, rank: null }, JPM: { iv: 0.18, days: 1, ready: false, rank: null }, BAD: { iv: null, days: 0 } } };
const v1 = T.ivView(ivEarly, 2);
ok(v1.ready === false && v1.days === 1 && v1.need === 20, 'until 20 days of history, says how many have built up');
ok(v1.highIv.map(r => r.sym).join() === 'MSTR,SMCI' && v1.lowIv.map(r => r.sym).join() === 'JPM,SPY', 'shows raw IV highs and lows meanwhile, not a rank');
const ivReady = { updatedAt: Date.now(), minDays: 20, ranks: {
  A: { iv: 0.5, days: 25, ready: true, rank: 92 }, B: { iv: 0.3, days: 25, ready: true, rank: 8 }, C: { iv: 0.4, days: 25, ready: true, rank: 50 }, D: { iv: 0.6, days: 3, ready: false, rank: null } } };
const v2 = T.ivView(ivReady, 1);
ok(v2.ready === true && v2.high[0].sym === 'A' && v2.low[0].sym === 'B', 'ranks once ready, highest and lowest');
ok(T.ivView(null) === null, 'no file gives null');

// Grade
ok(/none graded yet/.test(T.gradeLine({ summary: { n: 0, open: 16, status: 'ACCRUING' } }).text), 'grade line while counting');
const gl = T.gradeLine({ summary: { n: 120, days: 12, open: 30, status: 'NO_EDGE_YET', hitRate: 0.53, bar: 0.5 } });
ok(gl.status === 'NO_EDGE_YET' && /53% right vs 50% by chance/.test(gl.text) && /30 still open/.test(gl.text), 'grade line with a record');
ok(T.gradeLine(null) === null, 'no file gives null');

// Page
const page = fs.readFileSync(__dirname + '/options-today.html', 'utf8');
ok(/buildNav\('options-today'\)/.test(page) && /js\/options-today\.js\?v=v249/.test(page) && /js\/options-snap\.js\?v=v249/.test(page), 'page loads the helpers and lights the Options menu');
ok(/nothing on this page is advice/i.test(page) && /not a forecast/.test(page) && /Nothing is shown rather than something made up/.test(page), 'page says what it is and is not');
ok(['options-flow.html', 'big-bets.html', 'smart-money.html', 'earnings-iv-scanner.html', 'iv-skew.html'].every(f => page.indexOf('href="' + f + '"') >= 0), 'each card links to its full page');
ok(!/Math\.random/.test(page) && !/Math\.random/.test(fs.readFileSync(__dirname + '/js/options-today.js', 'utf8')), 'no made-up numbers');
console.log('options today: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
