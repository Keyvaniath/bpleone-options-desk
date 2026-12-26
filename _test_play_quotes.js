// node _test_play_quotes.js — real delayed quotes kept beside the play card's paper record (_play_quotes.js).
'use strict';
const Q = require('./_play_quotes.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const at = (iso) => Date.parse(iso);
const row = (t, k, exp, bid, ask, oi, vol) => [t, k, exp, bid, ask, ask, 0.3, oi, vol, null, null, null];
const COLS = ['t', 'k', 'exp', 'bid', 'ask', 'last', 'iv', 'oi', 'vol', 'delta', 'gamma', 'theta'];
const chainAt = (ms, spot, bid, ask) => Q.expand({ ok: true, sym: 'XOM', spot, updatedAt: ms, cols: COLS, rows: [row('P', 157.5, '2026-12-31', bid - 0.9, ask - 0.9, 900, 400), row('P', 160, '2026-12-31', bid, ask, 900, 400), row('C', 160, '2026-12-31', 1, 1.05, 900, 400)] });
const rec = { plays: [{ sym: 'XOM', side: 'put', signalDay: '2026-12-21', status: 'waiting' }] };
// Before 9:45 ET on the entry day: nothing yet.
let t = at('2026-12-22T14:35:00Z');   // 9:35 ET
let f = Q.step(null, rec, { XOM: chainAt(t - 60e3, 159.2, 2.4, 2.5) }, t);
ok(!f.plays['XOM|2026-12-21'].contract, 'no entry quote before 10:00 AM ET');
t = at('2026-12-22T14:50:00Z');   // 9:50 ET: still the opening rush in a ~15-min delayed quote
f = Q.step(f, rec, { XOM: chainAt(t - 60e3, 159.2, 2.4, 2.5) }, t);
ok(!f.plays['XOM|2026-12-21'].contract, 'no entry quote at 9:50 AM ET either');
t = at('2026-12-22T15:00:00Z');       // 10:00 ET
f = Q.step(f, rec, { XOM: chainAt(t - 60e3, 159.4, 2.4, 2.5) }, t);
let q = f.plays['XOM|2026-12-21'];
ok(q.contract && q.contract.strike === 160 && q.contract.exp === '2026-12-31' && q.entryAsk === 2.5, 'entry at the ask of the contract the card picks, got ' + JSON.stringify(q.contract) + ' ' + q.entryAsk);
ok(q.last.bid === 2.4 && q.closes['2026-12-22'] === 2.4, 'latest bid and the day\u2019s bid recorded');
t = at('2026-12-22T20:55:00Z');       // 3:55 ET
const rec2 = { plays: [{ sym: 'XOM', side: 'put', signalDay: '2026-12-21', status: 'open', entryDay: '2026-12-22' }] };
f = Q.step(f, rec2, { XOM: chainAt(t - 60e3, 158, 3.0, 3.1) }, t);
q = f.plays['XOM|2026-12-21'];
ok(q.contract.strike === 160 && q.entryAsk === 2.5 && q.closes['2026-12-22'] === 3, 'contract kept once chosen; day\u2019s last bid updates');
t = at('2026-12-22T21:30:00Z');       // 4:30 ET: after the close nothing changes
f = Q.step(f, rec2, { XOM: chainAt(t - 60e3, 157, 9, 9.1) }, t);
ok(f.plays['XOM|2026-12-21'].closes['2026-12-22'] === 3, 'after-close quotes do not count');
// Exit on Dec 23 (target): settles on Dec 23's last bid once that day closes.
t = at('2026-12-23T20:50:00Z');
const done = { plays: [{ sym: 'XOM', side: 'put', signalDay: '2026-12-21', status: 'done', entryDay: '2026-12-22', exitDay: '2026-12-23', how: 'target' }] };
f = Q.step(f, rec2, { XOM: chainAt(t - 60e3, 154, 5.0, 5.1) }, t);
t = at('2026-12-23T21:40:00Z');
f = Q.step(f, done, {}, t);
q = f.plays['XOM|2026-12-21'];
ok(q.final && q.final.bid === 5 && q.final.pct === 100 && q.final.usd === 250 && q.final.how === 'target', 'settled on the exit day\u2019s last bid: ' + JSON.stringify(q.final));
f = Q.step(f, done, { XOM: chainAt(t + 864e5, 150, 9, 9.1) }, t + 864e5);
ok(f.plays['XOM|2026-12-21'].final.bid === 5, 'a settled play never changes');
// A stale chain is ignored.
const s = Q.step(null, rec, { XOM: chainAt(at('2026-12-22T13:00:00Z'), 159, 2, 2.1) }, at('2026-12-22T15:00:00Z'));
ok(!s.plays['XOM|2026-12-21'].contract, 'a chain older than 45 minutes is not used');

// Half day (Dec 24, 1:00 PM close) and a missing bid: quotes after 1:00 PM and a 0 bid never count.
{
  const r = { plays: [{ sym: 'XOM', side: 'put', signalDay: '2026-12-21', status: 'open', entryDay: '2026-12-22' }] };
  let g = Q.step(null, r, { XOM: chainAt(at('2026-12-22T15:05:00Z'), 159.4, 2.4, 2.5) }, at('2026-12-22T15:06:00Z'));
  g = Q.step(g, r, { XOM: chainAt(at('2026-12-24T17:50:00Z'), 158, 3.0, 3.1) }, at('2026-12-24T17:51:00Z'));   // 12:50 ET
  g = Q.step(g, r, { XOM: chainAt(at('2026-12-24T19:30:00Z'), 158, 0, 0.05) }, at('2026-12-24T19:31:00Z'));   // 2:30 ET, after the half-day close, bid 0
  const h = g.plays['XOM|2026-12-21'];
  ok(h.closes['2026-12-24'] === 3 && h.last.bid === 3, 'half day: the 12:50 bid stands; a 0 bid after the 1:00 PM close is ignored');
  const d = { plays: [Object.assign({}, r.plays[0], { status: 'done', exitDay: '2026-12-24', how: 'time' })] };
  g = Q.step(g, d, {}, at('2026-12-24T19:40:00Z'));
  ok(g.plays['XOM|2026-12-21'].final && g.plays['XOM|2026-12-21'].final.bid === 3, 'settles at the half-day close bid, not -100%');
}
console.log('play quotes: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
