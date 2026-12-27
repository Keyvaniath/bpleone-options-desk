// What your replays say (12/27): reads saved replay results in this browser, silent until there is enough to judge,
// a count behind each statement, a lesson for each habit, a trader layer, and no real-money claim.
const assert = require('assert'); const fs = require('fs');
const H = require('./js/replay-habits.js'), R = require('./js/replay.js'), D = require('./js/replay-daily.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const tr = (o) => Object.assign({ s: 'c', q: 1, b: 2, x: 5, paid: 300, got: 300, pnl: 0, why: 'sold', time: -40, price: 0, right: 0, chase: 0, ag: 0, stop: 0, atStop: null, later: null }, o);
// nothing played
let A = H.analyze(null, null);
ok(A.played === 0 && !A.enough && /No replays in this browser yet/.test(H.render(A)), 'no replays: says so and links a replay');
// a few replays: not enough, counts shown
const few = { v: 1, played: [{ pnl: -100, hold: 50, trades: 2, tr: [tr({ pnl: -100, got: 200 }), tr({ pnl: 50, got: 350 })] }, { pnl: 0, hold: 10, trades: 0, tr: [] }, { pnl: 20, hold: 0, trades: 1 }] };
A = H.analyze(few, null);
ok(A.played === 3 && A.old === 1 && A.judged === 1 && A.trades === 2 && !A.enough && !A.habits.length, 'too few: counts only, no habit named');
const h0 = H.render(A);
ok(/Not enough replays to judge yet/.test(h0) && /1 replay<\/b> with trades/.test(h0) && /2 trades<\/b>/.test(h0) && /1 older replay saved only a total/.test(h0) && /at least 5 finished replays/.test(h0), 'too few: says how many there are and how many it needs');
ok(/Average win/.test(h0) && A.trader.avgWin === 50 && A.trader.avgLoss === -100, 'trader numbers already shown, plainly as numbers');
// enough, with clear habits
const rep = (trs) => ({ pnl: trs.reduce((s, t) => s + t.pnl, 0), hold: 100, trades: trs.length, tr: trs });
const played = [
  rep([tr({ pnl: -250, got: 50, stop: 1, atStop: 180, b: 2, x: 12 }), tr({ pnl: 120, got: 420, later: 900, b: 3, x: 4 }), tr({ pnl: -80, got: 220, ag: 1 }), tr({ pnl: -60, got: 240, ag: 1, chase: 1 })]),
  rep([tr({ pnl: -300, got: 0, stop: 1, atStop: 140, why: 'exp', b: 1, x: 8 }), tr({ pnl: 90, got: 390, later: 700 }), tr({ pnl: -70, got: 230, ag: 1, right: 1, time: -120 }), tr({ pnl: -90, got: 210, chase: 1, right: 1, time: -150 })]),
  rep([tr({ pnl: -200, got: 100, stop: 1, atStop: 160, b: 4, x: 14 }), tr({ pnl: 150, got: 450, later: 800 }), tr({ pnl: -50, got: 250, right: 1, time: -90 }), tr({ pnl: -40, got: 260, chase: 1 })]),
  rep([tr({ pnl: 200, got: 500 })]),
  rep([tr({ pnl: 180, got: 480 }), tr({ pnl: 60, got: 360 })]),
  rep([tr({ pnl: 140, got: 440 })])
];
A = H.analyze({ v: 1, played: played.slice(0, 3) }, { v: 1, days: { 4: played[3], 5: played[4], 6: played[5] } });
ok(A.enough && A.judged === 6 && A.trades === 16, 'enough: 6 replays and 16 trades from both kinds of replay');
const K = A.habits.map(h => h.key);
ok(['stop', 'early', 'often', 'trend', 'chase', 'time'].every(k => K.includes(k)), 'finds each habit present: ' + K.join(','));
ok(A.habits.every((h, i) => i === 0 || A.habits[i - 1].cost >= h.cost), 'habits ranked by what they cost');
const st = A.habits.find(h => h.key === 'stop');
ok(st.n === 3 && st.of === 9 && Math.round(st.cost) === (180 - 50) + (140 - 0) + (160 - 100) && /In 3 of your 9 losing trades/.test(st.text), 'holding past the stop: count and what selling at that close would have kept');
const ea = A.habits.find(h => h.key === 'early');
ok(ea.n === 3 && ea.of === 7 && Math.round(ea.cost) === (900 - 420) + (700 - 390) + (800 - 450), 'selling winners early: only winners later worth 1.5 times what you got');
const of = A.habits.find(h => h.key === 'often'); ok(of.n === 3 && of.of === 6 && /4 or more trades/.test(of.text), 'trading too often compares busy and calm replays');
const tn = A.habits.find(h => h.key === 'trend'); ok(tn.n === 3 && tn.title === 'Buying calls in downtrends', 'calls against the 20-day average named as buying calls in downtrends');
const links = Object.fromEntries(A.habits.map(h => [h.key, h.href]));
ok(links.stop === 'learn.html#l8' && links.early === 'learn.html#l7' && links.often === 'learn.html#l7' && links.trend === 'learn.html#l2' && links.chase === 'learn.html#l5' && links.time === 'options-basics.html#o4', 'each habit links to its lesson');
const html = H.render(A);
ok(/What costs you most: <b>/.test(html) && /From 6 replays and 16 trades/.test(html) && (html.match(/class="rh-t"/g) || []).length === A.habits.length, 'page names the top habit and lists each with its count');
ok(/does not show real-money skill/.test(html) && /pretend money/.test(html), 'no real-money claim');
ok(Math.abs(A.trader.daysLoss - (10 + 3 + 3 + 7 + 3 + 3 + 10 + 3 + 3) / 9) < 1e-9 && Math.abs(A.trader.daysWin - 19 / 7) < 1e-9, 'days held for winners and losers');
ok(A.trader.wins === 7 && A.trader.losses === 9 && /Time cost a trade/.test(html) && /Days held, losers/.test(html), 'trader layer: win rate, days held, time cost');
// no habit when results are clean
const clean = Array.from({ length: 6 }, () => rep([tr({ pnl: 100, got: 400 }), tr({ pnl: -30, got: 270 })]));
A = H.analyze({ v: 1, played: clean }, null);
ok(A.enough && !A.habits.length && /No costly habit stands out/.test(H.render(A)), 'says so when no habit stands out');
// a real game gives the details the page needs
const day = (k, c, x) => Object.assign({ n: k, o: c, h: c + 1, l: c - 1, c, e20: 100, atr: 2, iv: 0.3, cal: 1 }, x || {});
let g = R.start({ hist: [{ o: 99, h: 100, l: 98, c: 99, e20: 99 }], day: day(1, 100), of: 21, next: 'a' });
R.buy(g, 'call', 1, 2); R.advance(g, { day: day(2, 101), next: 'b' }); R.sell(g);
for (let k = 3; k <= 6; k++) R.advance(g, { day: day(k, 100 + 2 * k), next: 'c' });
R.buy(g, 'call', 1, 2); R.advance(g, { day: day(7, 108, { l: 105 }), next: 'd' });
for (let k = 8; k <= 21; k++) R.advance(g, { day: day(k, 100), next: k < 21 ? 'e' : null });
R.finish(g, null);
const dt = R.detail(g);
ok(dt.length === 2 && dt[0].why === 'sold' && dt[0].later > dt[0].got && dt[0].b === 1 && dt[0].x === 2, 'a winner sold early carries what the option was worth later');
ok(dt[1].stop === 1 && dt[1].atStop > 0 && dt[1].why === 'exp', 'a trade through its stop carries what selling at that close would have brought');
const saved = R.record({ v: 1, played: [] }, 'x', g); ok(saved.played[0].tr.length === 2, 'Replay a month saves the details');
const ds = D.record(D.load({ getItem: () => null }), 3, g, R.detail(g)); ok(ds.days[3].tr.length === 2, 'Replay of the day saves them too');
// the page reads this browser only
const P = fs.readFileSync('replay-review.html', 'utf8');
ok(!/fetch\(/.test(P) && /read\('replay_v1'\), read\('replay_daily_v1'\)/.test(P) && /buildNav\('practice'\)/.test(P), 'page reads saved results from this browser only');
ok(/replay-review\.html/.test(fs.readFileSync('month-replay.html', 'utf8')), 'replay end screens link here');
console.log('replay habits: ' + n + ' checks passed');
