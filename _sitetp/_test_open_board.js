// Open plays board (12/26): position on the bar, ordering, day count, closed-market price, option estimate, render text.
const assert = require('assert');
const PP = require('./js/pick-plan.js'), TP = require('./js/trade-plan.js'), B = require('./js/open-board.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const rec = { plays: [
  { sym: 'AAA', side: 'call', signalDay: '2026-12-21', entryDay: '2026-12-22', entry: 100, stop: 90, target: 115, atr: 10, iv: 0.3, strike: 100, status: 'open' },
  { sym: 'BBB', side: 'put', signalDay: '2026-12-21', entryDay: '2026-12-22', entry: 50, stop: 55, target: 42.5, atr: 5, iv: 0.4, strike: 50, status: 'open' },
  { sym: 'CCC', side: 'call', signalDay: '2026-12-15', entryDay: '2026-12-16', entry: 10, stop: 9, target: 11.5, atr: 1, status: 'win' },
  { sym: 'DDD', side: 'call', signalDay: '2026-12-24', status: 'waiting' } ] };
const scr = { day: '2026-12-24', rows: [ { sym: 'AAA', close: 110, day: '2026-12-24' }, { sym: 'BBB', close: 54, day: '2026-12-24' }, { sym: 'CCC', close: 11 } ] };
const sat = Date.parse('2026-12-26T18:00:00Z');
const M = B.model(rec, scr, { quotes: { AAA: { last: 120, ts: sat } } }, null, sat, { PP, TP });
ok(M.plays.length === 2, 'only open plays with a close');
ok(M.counts.ahead === 1 && M.counts.behind === 1, 'ahead/behind');
ok(M.counts.waiting.join() === 'DDD', 'waiting listed');
ok(M.plays[0].sym === 'BBB', 'closest to a level first (BBB 0.2 ATR from stop)');
const a = M.plays.find(x => x.sym === 'AAA'), b = M.plays.find(x => x.sym === 'BBB');
ok(Math.abs(a.pos - 20 / 25) < 1e-9 && Math.abs(a.posEntry - 10 / 25) < 1e-9, 'call bar runs stop to target');
ok(Math.abs(b.pos - 1 / 12.5) < 1e-9 && Math.abs(b.posEntry - 5 / 12.5) < 1e-9, 'put bar flipped: stop left, target right');
ok(a.px === 110 && !a.live, 'market closed: the last close, not the quote');
ok(a.movePct === 10 && b.movePct === -8, 'move the play\u2019s way');
ok(b.nearWhat === 'stop' && Math.abs(b.atrStop - 0.2) < 1e-9, 'distance in ATRs');
ok(a.dayN === 3 && a.lastDay === '2026-12-29', 'day 3 of 5 (Christmas skipped), last day Tue Dec 29');
ok(a.est && a.est.v1 > a.est.v0 && a.est.usd > 0, 'call estimate gains when price rises');
ok(b.est && b.est.v1 < b.est.v0, 'put estimate loses when price rises');
const big = B.model(rec, { day: '2026-12-24', rows: [{ sym: 'AAA', close: 200 }] }, null, null, sat, { PP, TP });
ok(big.plays[0].pos === 1, 'clamped to the bar');
// live session: a same-day delayed quote wins
const mon = Date.parse('2026-12-28T16:00:00Z');
const L = B.model(rec, scr, { quotes: { AAA: { last: 112, ts: mon - 9e5 } } }, null, mon, { PP, TP });
const la = L.plays.find(x => x.sym === 'AAA');
ok(la.live && la.px === 112 && la.pxDay === '2026-12-28', 'open market: today\u2019s delayed quote');
ok(la.dayN === 4, 'Mon Dec 28 is day 4');
// real quotes
const R = B.model(rec, scr, null, { plays: { 'AAA|2026-12-21': { entryAsk: 3, last: { bid: 4.5 }, contract: { strike: 100, exp: '2027-01-08' } } } }, sat, { PP, TP });
ok(R.plays.find(x => x.sym === 'AAA').real.usd === 150, 'real quote gain per contract');
// render
const el = { innerHTML: '' }; B.render(el, M);
ok(/2<\/b> paper plays open/.test(el.innerHTML), 'summary count');
ok(/Get out/.test(el.innerHTML) && /Take the win/.test(el.innerHTML), 'bar ends labelled in plain words');
ok(/BBB needs to fall 21\.3% to \$42\.50/.test(el.innerHTML), 'plain sentence for a put');
ok(/Paper practice only/.test(el.innerHTML) && !/\bbuy now\b/i.test(el.innerHTML), 'practice wording');
ok(/market is closed/.test(el.innerHTML), 'says prices are the close');
const e2 = { innerHTML: '' }; B.render(e2, { plays: [], counts: {} }); ok(/No paper play is open/.test(e2.innerHTML), 'empty state');
console.log('open board: ' + n + ' checks passed');
