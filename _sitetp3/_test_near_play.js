// node _test_near_play.js — the Screener's "Close to a play" list (js/near-play.js).
'use strict';
const N = require('./js/near-play.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const rows = [
  { sym: 'SPY', close: 700, play: null, next: { call: { lo: 701, hi: null }, put: null } },
  { sym: 'MSFT', close: 458.76, play: null, next: { call: { lo: 468.49, hi: null }, put: { lo: 393.57, hi: 418.93 } } },
  { sym: 'AMZN', close: 269.62, play: 'call', next: null },
  { sym: 'XOM', close: 100, play: null, next: { call: null, put: { lo: 95, hi: 99.5 } } },
  { sym: 'FAR', close: 100, play: null, next: { call: { lo: 120, hi: null }, put: null } },
  { sym: 'OLD', close: 50, play: null }
];
const r = N.rank(rows, 5);
ok(r.now.length === 1 && r.now[0].sym === 'AMZN' && r.now[0].side === 'call', 'names already a play listed apart');
ok(r.near.map(x => x.sym).join() === 'XOM,MSFT', 'nearest first, far and SPY/QQQ left out, got ' + r.near.map(x => x.sym).join());
ok(Math.abs(r.near[0].pct + 0.5) < 1e-9 && r.near[0].px === 99.5 && r.near[0].edge === 'below', 'put needs a close down to the top of its range');
ok(r.near[1].side === 'call' && Math.abs(r.near[1].pct - (468.49 / 458.76 - 1) * 100) < 1e-9, 'MSFT call is nearer than its put');
ok(r.missing === 1, 'rows without triggers are counted, not guessed');
ok(N.sentence(r.near[1]) === 'A call needs a close above $468.49 (+2.1% from $458.76).', 'call sentence: ' + N.sentence(r.near[1]));
ok(N.sentence(r.near[0]) === 'A put needs a close between $95.00 and $99.50 (−0.5% from $100.00).', 'put sentence: ' + N.sentence(r.near[0]));
ok(N.need(100, { lo: 90, hi: 110 }).edge === 'in', 'a close already inside the range needs no move');
const h = N.rank(rows, 5, { plays: [{ sym: 'XOM', side: 'put', status: 'open', entryDay: '2026-12-22' }, { sym: 'AMZN', side: 'call', status: 'open', entryDay: '2026-12-22' }, { sym: 'MSFT', side: 'call', status: 'done' }] });
ok(h.held.map(x => x.sym + x.side).join() === 'AMZNcall,XOMput', 'open paper plays are listed as held');
ok(h.now.length === 0 && h.near.map(x => x.sym).join() === 'MSFT', 'held names leave the play-now and near lists; done ones do not count');
console.log('near play: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
