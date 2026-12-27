// My watchlist (12/27): same list as the Today page, one plain card per name, full numbers underneath.
const assert = require('assert'); const W = require('./js/watch-cards.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const row = (sym, o) => Object.assign({ sym, name: sym + ' Inc', day: '2026-12-24', close: 100, chgPct: 0.5, headline: 'Uptrend, pushing higher', tone: 'up', ticks: 4, rsi: 56, atr: 2, levels: { e20: 98, s50: 95, s200: 90, lo20: 92, hi20: 104 }, rv20: 0.2, setups: [] }, o || {});
const screen = { day: '2026-12-24', rows: [row('SPY', { close: 740.23 }), row('QQQ', { tone: 'down', headline: 'Downtrend, bouncing', ticks: 2 }), row('AAPL'), row('CVX'), row('NVDA')] };
ok(W.names(['AAPL', 'SPY', 'ZZZZ', 'AAPL'], screen).join() === 'SPY,QQQ,AAPL', 'SPY and QQQ first, own names after, unknown and repeated names dropped');
const store = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
W.save(['AAPL', 'CVX'], store); ok(W.load(store).join() === 'AAPL,CVX' && W.KEY === 'tk_watch', 'saved in the same browser key as the Today page');
store.v = 'not json'; ok(W.load(store).length === 0, 'a broken saved list reads as empty');
const vol = { rows: [{ sym: 'AAPL', movePct: 2.4, weekExp: '2026-12-31', lo: 337.4, hi: 353.9, ivRv: 1.4, straddle: 8.3, strike: 345, ivWeek: 24, iv30: 26, term: -2, skew: 4.1, thin: false },
  { sym: 'SPY', movePct: 1.0, weekExp: '2026-12-31', lo: 732.5, hi: 747.9, ivRv: 0.7, straddle: 7.4, strike: 740, ivWeek: 12, iv30: 14, term: -2, thin: false },
  { sym: 'CVX', movePct: 2.1, weekExp: '2026-12-31', lo: 205, hi: 214, ivRv: 1.0, straddle: 4.4, strike: 210, ivWeek: 22, iv30: 23, term: -1, thin: true }] };
const rec = { plays: [{ sym: 'CVX', side: 'call', status: 'open', entry: 206.79, stop: 202.26, target: 213.58, entryDay: '2026-12-23' }, { sym: 'AAPL', side: 'call', status: 'waiting' }, { sym: 'SPY', side: 'put', status: 'done' }] };
const board = { plays: [{ sym: 'CVX', movePct: 1.4, dayN: 2 }] };
const crush = { windowDays: 14, rows: [{ sym: 'AAPL', date: '2027-01-29' }, { sym: 'AAPL', date: '2027-01-05' }] };
const M = W.model({ watch: ['AAPL', 'CVX', 'NVDA'], screen, vol, rec, board, crush });
ok(M.cards.map(c => c.sym).join() === 'SPY,QQQ,AAPL,CVX,NVDA' && M.mine.length === 3, 'cards in order');
ok(M.addable.length === 0, 'nothing left to add from this screen');
const by = s => M.cards.find(c => c.sym === s), L = s => W.lines(by(s), M).map(x => x.k + ': ' + x.t).join('\n');
ok(by('AAPL').pricey === 'rich' && /Look pricey: implied volatility is 1\.40/.test(L('AAPL')), 'pricey options in plain words');
ok(by('SPY').pricey === 'cheap' && /Look cheap/.test(L('SPY')) && by('CVX').pricey === 'fair', 'cheap and fair');
ok(/about \u00b12\.4% by Thu, Dec 31: \$337\.40 to \$353\.90/.test(L('AAPL')), 'this week\u2019s priced move and range');
ok(/Open paper call, \+1\.4% the play\u2019s way, day 2 of 5\. Stop \$202\.26, target \$213\.58/.test(L('CVX')), 'open paper play with its progress');
ok(/A paper call starts at the next open/.test(L('AAPL')) && !/Paper play/.test(L('SPY')), 'waiting play shown; finished plays left out');
ok(/Reports on Tue, Jan 5/.test(L('AAPL')) && /No report in the next 14 days/.test(L('CVX')), 'nearest earnings date, or a plain none');
ok(/No priced move/.test(L('NVDA')) && !/Options:/.test(L('NVDA')), 'a name without quotes says so and skips the pricey line');
ok(/2 of 4 chart checks say up/.test(L('QQQ')), 'trend line');
const el = { innerHTML: '' }; W.render(el, M); const h = el.innerHTML;
ok((h.match(/class="mw-card"/g) || []).length === 5 && (h.match(/mw-rm/g) || []).length === 3, 'five cards; only your own names can be removed');
ok(/All the numbers/.test(h) && /Week straddle/.test(h) && /25-delta put skew/.test(h) && /\(wide spreads\)/.test(h), 'full numbers one tap away');
ok(/Saved only in this browser/.test(h) && /not advice/.test(h), 'privacy and practice wording');
ok(/open-plays\.html#whatif-CVX/.test(h) && /compare\.html#AAPL-SPY/.test(h) && /compare\.html#SPY-QQQ/.test(h) && /index\.html\?sym=AAPL/.test(h), 'links to the paper play and the full read');
const E = W.model({ watch: [], screen, vol, rec, board, crush }); const e2 = { innerHTML: '' }; W.render(e2, E);
ok(E.cards.length === 2 && /SPY and QQQ to start/.test(e2.innerHTML) && /Add a name/.test(e2.innerHTML), 'empty list starts with SPY and QQQ and an add box');
console.log('watch cards: ' + n + ' checks passed');
