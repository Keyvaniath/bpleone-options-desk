/* Cleaner lean (12/15): net $-flow without same-day and in-the-money contracts. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const S = require('./_options_snapshot.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const now = Date.UTC(2026, 11, 15, 17, 0, 0);   // Tue Dec 15 2026 12:00 ET
const C = (type, strike, exp, volume, bid, ask) => ({ type, strike, exp, oi: 1, volume, bid, ask, last: null, iv: 0.3 });
const later = '2027-01-15', today = '2026-12-15';
const chain = [
  C('C', 105, later, 100, 1.9, 2.1),    // OTM call, later: counts ($20k)
  C('P', 95, later, 100, 0.9, 1.1),     // OTM put, later: counts ($10k)
  C('P', 100.5, later, 100, 2.9, 3.1),  // put 0.5% ITM: still counts ($30k)
  C('P', 104, later, 1000, 4.9, 5.1),   // put 4% ITM: left out of the cleaner lean ($500k)
  C('C', 97, later, 100, 3.9, 4.1),     // call 3% ITM: left out ($40k)
  C('P', 99, today, 5000, 0.9, 1.1)     // same-day OTM put: left out ($500k)
];
const s = S.summarize('TEST', 100, chain, now);
const f = s.flow;
ok(f.callDollar === 20000 + 40000 && f.putDollar === 10000 + 30000 + 500000 + 500000, 'full flow keeps every contract within 10% of the money');
ok(f.coreCallDollar === 20000 && f.corePutDollar === 40000, 'cleaner lean keeps only later-dated contracts no more than 1% in the money');
ok(f.coreNetDollarPct === -0.333 && f.coreDir === -1, 'cleaner net = (20k - 40k) / 60k');
ok(f.netDollarPct === Math.round((60000 - 1040000) / 1100000 * 1000) / 1000 && f.dir === -1, 'full net is unchanged');

const only0 = S.summarize('ZERO', 100, [C('P', 99, today, 100, 1, 1)], now).flow;
ok(only0.coreNetDollarPct === null && only0.coreDir === null && only0.coreCallDollar === 0, 'a name with only same-day trades has no cleaner lean');
const mixed = S.summarize('MIX', 100, [C('C', 105, later, 100, 1, 1), C('P', 95, later, 100, 1, 1)], now).flow;
ok(mixed.coreNetDollarPct === 0 && mixed.coreDir === 0, 'balanced cleaner flow reads mixed');

const page = fs.readFileSync('options-flow.html', 'utf8');
ok(page.includes('>Cleaner lean</th>') && page.includes("'<td>'+coreCell(f)+'</td>'"), 'Options Flow shows the Cleaner lean column');
ok(/function coreCell\(f\)\{ var c=f\.coreNetDollarPct; if\(c==null\) return/.test(page), 'older snapshots without the field show a dash');
ok(page.includes('agg_core_net_dollar_pct'), 'basket strip shows the cleaner basket lean');
const src = fs.readFileSync('_options_snapshot.js', 'utf8');
ok(/const CORE_ITM = 0\.01;/.test(src) && /agg_core_net_dollar_pct:/.test(src), 'basket cleaner lean is published');
console.log('cleaner lean: ' + n + ' checks passed');
