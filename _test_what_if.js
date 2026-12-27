// What if? slider (12/27): matches the paper record's estimate, finds the right outcome, Greeks behave.
const assert = require('assert'); const PP = require('./js/pick-plan.js'); const TP = require('./js/trade-plan.js'); const W = require('./js/what-if.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const cvx = { sym: 'CVX', side: 'call', entry: 206.79, entryDay: '2026-12-23', stop: 202.26, target: 213.58, strike: 207.5, iv: 0.236, atr: 4.53, px: 209.73, pxDay: '2026-12-24' };
const days = W.sessions(cvx, PP);
ok(days.join() === '2026-12-23,2026-12-24,2026-12-28,2026-12-29,2026-12-30', 'five sessions skip Christmas and the weekend');
ok(W.expiry(cvx) === '2027-01-06', 'estimated expiry is 14 calendar days after entry');
const now = W.calc(cvx, { px: 209.73, day: '2026-12-24' }, PP);
const v0 = TP.bs(206.79, 207.5, 14 / 365, 0.236, true), v1 = TP.bs(209.73, 207.5, 13 / 365, 0.236, true);
ok(Math.abs(now.v1 - v1) < 0.01 && Math.abs(now.v0 - v0) < 0.01, 'same Black-Scholes estimate as the board and the record');
ok(now.usd === Math.round((v1 - v0 - 0.03 * v0) * 100), 'result counts the 3% cost like the record');
ok(now.state === 'open' && now.dayN === 2, 'between the levels on day 2: still running');
const tgt = W.calc(cvx, { px: 214, day: '2026-12-28' }, PP); ok(tgt.state === 'target' && tgt.win, 'past the target: closes with a win');
const stp = W.calc(cvx, { px: 202, day: '2026-12-28' }, PP); ok(stp.state === 'stop' && !stp.win, 'past the stop: closes with a loss');
const tm = W.calc(cvx, { px: 207, day: '2026-12-30' }, PP); ok(tm.state === 'time' && tm.last && !tm.win, 'last day between the levels: out at the close');
const later = W.calc(cvx, { px: 209.73, day: '2026-12-30' }, PP); ok(later.v1 < now.v1, 'same price later is worth less (time decay)');
ok(now.delta > 0.5 && now.delta < 1 && now.gamma > 0 && now.theta < 0 && now.vega > 0, 'call Greeks have the right signs');
const put = Object.assign({}, cvx, { side: 'put', stop: 211.32, target: 200 }); const pg = W.calc(put, { px: 209.73, day: '2026-12-24' }, PP);
ok(pg.delta < 0 && pg.delta > -1, 'put delta is negative');
const up = W.calc(cvx, { px: 209.73, day: '2026-12-24', volPts: 5 }, PP); ok(up.v1 > now.v1 && Math.abs(up.v1 - now.v1 - now.vega * 5) < 0.1, 'five vol points add about five times vega');
const rg = W.range(cvx); ok(rg.lo < cvx.stop && rg.hi > cvx.target && rg.step > 0, 'slider reaches past both levels');
const L = W.ladder(cvx, { day: '2026-12-24' }, PP); ok(L.map(r => r.k).join() === 'Stop,Entry,Now,Target' && L[3].usd > L[0].usd, 'price ladder for traders');
const w = W.words(cvx, tgt, { px: 214, day: '2026-12-28' }); ok(/If CVX is at \$214\.00 at the close on Mon, Dec 28 \(day 3 of 5\)/.test(w.head) && /win/.test(w.st) && /gain of about \$\d/.test(w.res), 'plain words');
const w2 = W.words(cvx, stp, { px: 202, day: '2026-12-28' }); ok(/loss of about \$/.test(w2.res) && !/\u2212\$/.test(w2.res), 'a loss reads in words, without a minus before the dollar');
// board card shows the What if? section when the browser has it
global.window = { WhatIf: W }; delete require.cache[require.resolve('./js/open-board.js')]; const OB = require('./js/open-board.js');
ok(/What if\? Move the price and the day/.test(OB.card(Object.assign({ movePct: 1.4, near: 1, nearWhat: 'target', pos: 0.5, posEntry: 0.3, toTgt: 1.8, toStop: 3.6, atrStop: 1.6, atrTgt: 0.8, dayN: 2, lastDay: '2026-12-30', est: null, real: null, call: true }, cvx))), 'board card offers What if?');
console.log('what if: ' + n + ' checks passed');
{ const els = {}; const box = { innerHTML: '', querySelector: s => els[s] || (els[s] = { set textContent(v) { this.t = v; }, set innerHTML(v) { this.h = v; }, open: false }), querySelectorAll: () => [] };
  W.mount(box, Object.assign({}, cvx, { side: 'put', stop: 211.32, target: 200 }), { PP });
  assert(/<span>Target \$200\.00<\/span><span>Stop \$211\.32<\/span>/.test(box.innerHTML), 'put slider: target on the low (left) end, stop on the right'); console.log('what if: put ticks ok'); }
