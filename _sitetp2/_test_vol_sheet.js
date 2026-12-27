// Morning volatility sheet (12/26): expiry choice, straddle move and range, term, skew, IV vs real, thin flag, holiday quote day.
const assert = require('assert'); const V = require('./js/vol-sheet.js'), PP = require('./js/pick-plan.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
function C(type, strike, exp, bid, ask, iv, delta) { return { type, strike, expiration: exp, bid, ask, iv, delta, oi: 100, volume: 50 }; }
const exps = ['2026-12-28', '2026-12-30', '2026-12-31', '2027-01-08', '2027-01-22', '2027-02-19'];
const cs = [];
exps.forEach(e => { [95, 100, 105].forEach(k => { const iv = e === '2027-01-22' ? (k === 95 ? 0.30 : k === 105 ? 0.22 : 0.25) : 0.20;
  cs.push(C('call', k, e, k === 100 ? 1.9 : 0.5, k === 100 ? 2.1 : 0.6, iv, k === 95 ? 0.75 : k === 100 ? 0.5 : 0.25));
  cs.push(C('put', k, e, k === 100 ? 1.9 : 0.5, k === 100 ? 2.1 : 0.6, iv, k === 95 ? -0.25 : k === 100 ? -0.5 : -0.75)); }); });
const ch = { spot: 100.4, updatedAt: Date.parse('2026-12-25T21:44:00Z'), expirations: exps, contracts: cs };
ok(V.quoteDay(ch, PP) === '2026-12-24', 'Christmas snapshot stands for the Dec 24 session');
const x = V.one('AAA', ch, 0.16, PP);
ok(x.weekExp === '2026-12-31', 'last expiry of the first week at least 3 days out (not Mon Dec 28)');
ok(x.strike === 100 && x.straddle === 4 && x.movePct === 3.98, 'ATM straddle at the mids: $4.00, ±3.98%');
ok(x.lo === 96.4 && x.hi === 104.4, 'range is price ± straddle');
ok(x.m30Exp === '2027-01-22', 'month expiry nearest 30 days');
ok(x.ivWeek === 20 && x.iv30 === 25 && x.term === -5, 'week vs month in vol points');
ok(x.skew === 8 && x.skewPut === 95 && x.skewCall === 105, '25-delta put minus call');
ok(x.flags.includes('skew') && x.flags.includes('rich') && !x.flags.includes('front'), 'flags: steep skew, IV rich vs 16% real');
ok(x.spreadPct === 10 && !x.thin, 'spread as share of the straddle');
const y = V.one('BBB', Object.assign({}, ch, { day: '2026-12-28' }), null, PP);
ok(y.weekExp === '2026-12-31', 'Monday quotes: this week\u2019s last expiry (3 days)');
const M = V.model({ AAA: ch, BBB: Object.assign({}, ch, { spot: 50, contracts: cs.map(c => Object.assign({}, c, { strike: c.strike / 2, bid: c.bid * 2, ask: c.ask * 2 })) }) }, { rows: [{ sym: 'AAA', rv20: 0.16 }] }, { rows: [{ sym: 'BBB', date: '2026-12-29' }] }, PP);
ok(M.rows[0].sym === 'BBB' && M.rows[1].sym === 'AAA', 'sorted by move priced, biggest first');
ok(M.rows[0].earnings === '2026-12-29', 'earnings inside the week marked');
ok(/By Thu, Dec 31, options expect the biggest swings in BBB/.test(V.summary(M)), 'plain summary line');
ok(V.one('ZZZ', { spot: 10, contracts: [] }) === null, 'no chain, no row');
// render (minimal DOM)
const el = { innerHTML: '', querySelectorAll: () => [] }; V.render(el, M);
ok(/Week priced richer than the month/.test(el.innerHTML) && /None: every front week/.test(el.innerHTML), 'tiles, with an honest empty tile');
ok(/How to read this sheet/.test(el.innerHTML) && /nothing here is advice/.test(el.innerHTML), 'explains each column, reading only');
console.log('vol sheet: ' + n + ' checks passed');
