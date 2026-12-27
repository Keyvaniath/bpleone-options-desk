// Compare two names (12/27): plain sentence describes differences, table rows line up, never says which to trade.
const assert = require('assert'); const C = require('./js/compare.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const row = (sym, o) => Object.assign({ sym, name: sym, day: '2026-12-24', close: 100, chgPct: 0.5, headline: 'Uptrend, pushing higher', tone: 'up', ticks: 4, rsi: 56, atr: 2, levels: { e20: 98, s50: 95, s200: 90, lo20: 92, hi20: 104 }, rv20: 0.2 }, o || {});
const screen = { day: '2026-12-24', rows: [row('SPY', { close: 740.23 }), row('NVDA', { tone: 'down', headline: 'Downtrend, bouncing', ticks: 2, close: 141.83, atr: 8.59 }), row('QQQ'), row('IWM')] };
const vol = { rows: [{ sym: 'SPY', movePct: 1.0, weekExp: '2026-12-31', lo: 732.5, hi: 747.9, ivRv: 0.57, spreadPct: 2.1, straddle: 7.4, strike: 740, ivWeek: 12, iv30: 14, term: -2, skew: 5 },
  { sym: 'NVDA', movePct: 6.1, weekExp: '2026-12-31', lo: 133.2, hi: 150.5, ivRv: 0.9, spreadPct: 18, straddle: 8.6, strike: 142, ivWeek: 60, iv30: 62, term: -2 },
  { sym: 'QQQ', movePct: 1.1, weekExp: '2026-12-31', lo: 670, hi: 691, ivRv: 0.6, spreadPct: 7, straddle: 7.5, strike: 680 }] };
const rec = { plays: [{ sym: 'NVDA', side: 'put', status: 'open', stop: 150, target: 130 }] }, board = { plays: [{ sym: 'NVDA', movePct: -0.8, dayN: 3 }] };
const M = C.model({ a: 'SPY', b: 'NVDA', screen, vol, rec, board, crush: { rows: [{ sym: 'NVDA', date: '2027-01-05' }] } });
ok(M.ok && !M.same && M.names.length === 4, 'model builds both sides');
ok(/options price NVDA to move about 6\.1 times as much as SPY \(\u00b16\.1% against \u00b11\.0%\)/.test(M.sentence), 'sentence: how much bigger the priced move is');
ok(/SPY\u2019s chart shows an uptrend while NVDA\u2019s shows a downtrend/.test(M.sentence) && /SPY\u2019s options look cheap and NVDA\u2019s look fairly priced/.test(M.sentence), 'sentence: trend and option price differences');
const P = C.model({ a: 'SPY', b: 'QQQ', screen, vol, rec, board }); ok(/about the same/.test(P.sentence) && /both charts show an uptrend/.test(P.sentence) && /options on both look cheap/.test(P.sentence), 'sentence when the pair is alike');
const T = C.rows(M); ok(T.map(r => r[0]).join('|') === 'Trend|This week\u2019s priced move|Options price|Bid-ask gap|Paper play|Next earnings', 'side-by-side rows');
ok(/Tight \(2\.1%/.test(T[3][1]) && /Wide \(18\.0%/.test(T[3][2]), 'bid-ask gap in plain words');
ok(T[4][1] === 'None' && /Paper put, \u22120\.8% the play\u2019s way, day 3 of 5/.test(T[4][2]), 'paper play column');
ok(/Tue, Jan 5/.test(T[5][2]) && /None in the next two weeks/.test(T[5][1]), 'earnings');
const N = C.numbers(M); ok(N.length === 13 && /\$8\.59 \(6\.1%\)/.test(N[2][2]) && N[12][1] === '2.1%', 'full numbers');
const all = JSON.stringify([M.sentence, T, N]); ok(!/\b(buy|sell|better|best|should|prefer)\b/i.test(all), 'describes, never says which to trade');
const el = { innerHTML: '' }; C.render(el, M); ok(/not which to trade/.test(el.innerHTML) && /not advice/.test(el.innerHTML) && /All the numbers/.test(el.innerHTML), 'page wording');
const S = C.model({ a: 'SPY', b: 'SPY', screen, vol }); C.render(el, S); ok(S.same && /two different names/.test(el.innerHTML), 'same name twice');
const X = C.model({ a: 'SPY', b: 'ZZZ', screen, vol }); ok(!X.ok, 'unknown name');
const W = C.model({ a: 'SPY', b: 'IWM', screen, vol, rec, board }); ok(!/times as much/.test(W.sentence) && C.rows(W)[1][2] === 'No quotes', 'a name without quotes');
global.window = {}; const sp = C.shareSpec(M); ok(sp.url === 'https://options.bpleone.com/compare.html#SPY-NVDA' && sp.lines.length === 4 && /not advice/.test(sp.text), 'share card');
const Wm = C.model({ a: 'SPY', b: 'NVDA', screen, vol, rec, board, watch: [] }); const e3 = { innerHTML: '' }; C.render(e3, Wm);
ok(/Add NVDA to my watchlist/.test(e3.innerHTML) && !/Add SPY to my watchlist/.test(e3.innerHTML) && /my-watchlist\.html/.test(e3.innerHTML), 'add-to-watchlist for names not on the list');
console.log('compare: ' + n + ' checks passed');
