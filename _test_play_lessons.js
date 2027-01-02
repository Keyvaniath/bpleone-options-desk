// Paper play lessons (12/27): the four parts add up to the result, the story and takeaway fit how the play ended.
const assert = require('assert'); const L = require('./js/play-lessons.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const spy = { day: '2026-12-18', sym: 'SPY', side: 'put', status: 'done', atr: 13.657796539778296, vol: 17.39, reasons: ['Close 727.39 below the 200-day average 735.88', 'RSI(2) 91.74'], entryDay: '2026-12-21', entry: 731.34, stop: 745, target: 710.85, strike: 731, exitDay: '2026-12-23', exit: 734.44, how: 'time', optPct: -55.2, estPremIn: 6.15, estPremOut: 2.94, usdPerContract: -340 };
const plan = { SPY: { dteCal: 7, ivMult: 0.9, cost: 0.03 } };
const x = L.fromPick(spy, plan.SPY), sum = x.parts.price + x.parts.time + x.parts.vol + x.parts.cost;
ok(Math.abs(sum - x.usd) <= 2, 'price + time + volatility + cost add up to the result (' + sum + ' vs ' + x.usd + ')');
ok(x.parts.price < 0 && x.parts.time < 0 && x.parts.vol < 0, 'SPY put: the move, time and the volatility drop all cost money');
ok(!x.win && x.movePct < 0 && /drifted the wrong way/.test(x.takeaway), 'a time exit after a small wrong-way move');
// a four-check play that hit its target
const play = { sym: 'AMD', side: 'call', signalDay: '2026-12-21', entryDay: '2026-12-22', entry: 479.3, stop: 443.83, target: 532.51, atr: 35.47, iv: 0.582, strike: 480, status: 'done', exitDay: '2026-12-24', exitPx: 532.51, how: 'target', optIn: 21.0, optOut: 56.5, optPct: 166, paper: 3487 };
const y = L.fromPlay(play);
ok(y.win && y.parts.price > 0 && y.parts.vol === 0 && /Taking the win at the target/.test(y.takeaway), 'target win: the move paid, volatility held fixed');
ok(y.T1d === 12, 'days to expiry at exit counts calendar days');
const stopped = L.fromPlay(Object.assign({}, play, { exitPx: 443.83, how: 'stop', optOut: 4, optPct: -84, paper: -1763 }));
ok(!stopped.win && /stop did its job/.test(stopped.takeaway), 'stop loss takeaway');
// model and render
const M = L.model({ pick: { plan, picks: [spy] }, rec: { plays: [play, { sym: 'DIA', side: 'put', status: 'open' }, { sym: 'AAPL', side: 'call', status: 'waiting' }] } });
ok(M.done.length === 2 && M.wins === 1 && M.losses === 1 && M.usd === 3147, 'counts and paper total');
ok(M.done[0].sym === 'AMD', 'newest finish first');
ok(M.open.map(o => o.sym).join() === 'DIA,AAPL', 'still-running plays listed');
const el = { innerHTML: '' }; L.render(el, M); const h = el.innerHTML;
ok(/2<\/b> finished paper trades: 1 paper play and 1 daily pick/.test(h) && /1 won/.test(h) && /Where all the results came from/.test(h), 'summary');
ok(/The idea/.test(h) && /What the stock did/.test(h) && /What the option did/.test(h) && /Why/.test(h) && /Takeaway:/.test(h), 'every card tells the story in order');
ok(/bounce likely to fade/.test(h), 'SPY signal explained in plain words');
ok(/Paper practice only/.test(h) && /not advice/i.test(h), 'practice wording');
const e2 = { innerHTML: '' }; L.render(e2, L.model({ pick: { picks: [] }, rec: { plays: [] } })); ok(/No paper play has finished yet/.test(e2.innerHTML), 'empty state');
console.log('play lessons: ' + n + ' checks passed');
