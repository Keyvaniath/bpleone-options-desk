// node _test_earnings_flow.js - option flow into each report on the earnings scanner.
const fs = require('fs');
const E = require('./_earnings_flow.js');
const S = require('./_options_snapshot.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

const now = Date.parse('2026-12-15T19:00:00Z');          // Tue Dec 15, 2 PM ET
const k = (type, strike, exp, volume, oi, bid, ask) => ({ type, strike, exp, volume, oi, bid, ask, last: (bid + ask) / 2, iv: 0.6 });
const mu = { sym: 'MU', spot: 100, contracts: [
  k('C', 105, '2026-12-18', 5000, 1000, 2.0, 2.2),        // in window, unusual, $1.05M
  k('P', 95, '2026-12-18', 1000, 4000, 1.0, 1.2),         // in window, not unusual (vol < OI), $110K
  k('C', 110, '2026-12-16', 9000, 10, 0.5, 0.6),          // expires before the report: left out
  k('C', 120, '2027-02-19', 9000, 10, 1.0, 1.1),          // past the window: left out
  k('C', 104, '2026-12-24', 120, 100, 3.0, 3.2)           // in window, unusual but under $50K premium
] };
const crush = { fetchedAt: now - 3600e3, rows: [
  { sym: 'MU', date: '2026-12-17', timing: 'amc', days: 2, expiry: '2026-12-18', impliedPct: 9.25, read: 'rich' },
  { sym: 'NKE', date: '2026-12-17', timing: 'amc', days: 2, expiry: '2026-12-18' },
  { sym: 'OLD', date: '2026-12-14', timing: 'bmo', days: -1, expiry: '2026-12-18' }
] };
const out = E.build({ fetchedAt: now, chains: [mu] }, crush, now);
const m = out.names.find(n => n.sym === 'MU');
ok(out.ok && out.names.length === 2 && !out.names.find(n => n.sym === 'OLD'), 'past reports are dropped');
ok(m.status === 'ok' && m.window.from === '2026-12-18' && m.window.to === '2026-12-24', 'window starts at the first expiry after the report');
ok(m.callDollar === Math.round(5000 * 2.1 * 100 + 120 * 3.1 * 100) && m.putDollar === Math.round(1000 * 1.1 * 100), 'premium counts only contracts that live through the report');
ok(m.lean === 'calls' && m.netDollarPct > 0.15, 'calls heavy lean');
ok(m.unusualRows.length === 1 && m.unusualRows[0].k === 105 && m.unusualRows[0].prem === 1050000, 'only $50K+ contracts above open interest are listed');
ok(m.unusual === 2, 'unusual count matches the Options Flow rule (volume above OI, 100+)');
ok(m.shareOfDay > 0 && m.shareOfDay < 100, 'share of the whole chain is reported');
ok(m.impliedPct === 9.25 && m.read === 'rich', 'scanner fields carried over');
ok(out.names.find(n => n.sym === 'NKE').status === 'no-chain', 'a name with no chain says so, with no numbers');
ok(!('callDollar' in out.names.find(n => n.sym === 'NKE')), 'no made-up totals for a missing chain');
ok(E.windowStart({ date: '2026-12-17', timing: 'amc' }) === '2026-12-18' && E.windowStart({ date: '2026-12-17', timing: 'bmo' }) === '2026-12-17', 'after-close reports start the next day');
ok(E.leanOf(0.1) === 'mixed' && E.leanOf(-0.3) === 'puts' && E.leanOf(null) === null, 'lean labels');
const early = E.buildName({ sym: 'MU', date: '2027-03-01', expiry: '2027-06-18' }, mu, now);
ok(early.status === 'no-window', 'no contracts after the report: no numbers');

// The basket snapshot leaves earnings-only names out
const kept = S.basketOnly([{ sym: 'NVDA' }, { sym: 'ACN', earningsOnly: true }, { sym: 'XYZ' }, null]);
ok(kept.length === 1 && kept[0].sym === 'NVDA', 'earnings-only names stay out of the 30-name snapshot');

// Fetch adds the scanner's names after the basket
const py = fs.readFileSync(__dirname + '/_options_fetch.py', 'utf8');
ok(/def earnings_names\(/.test(py) && /for sym in BASKET \+ extra:/.test(py) && /MAX_EARNINGS_EXTRA = 8/.test(py), 'fetch adds up to 8 reporting names after the basket');
ok(/"earningsOnly": sym not in BASKET/.test(py), 'fetched extras are marked');
ok(/node _earnings_flow\.js \/tmp\/chains\.json data\/iv-crush\.json data\/snap\/earnings-flow\.json/.test(fs.readFileSync(__dirname + '/.github/workflows/snapshots.yml', 'utf8')), 'snapshot job publishes the earnings flow');

const page = fs.readFileSync(__dirname + '/earnings-iv-scanner.html', 'utf8');
ok(/data\/snap\/earnings-flow\.json/.test(page) && /FLOW INTO REPORT/.test(page) && /Earnings week flow/.test(page), 'scanner page shows the flow');
ok(/not advice/.test(page) && /cannot tell a buyer from a seller/.test(page), 'page says what the numbers are not');
ok(!/Math\.random/.test(page) && !/Math\.random/.test(fs.readFileSync(__dirname + '/_earnings_flow.js', 'utf8')), 'no made-up numbers');
console.log('earnings flow: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
