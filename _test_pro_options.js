// 12/21: Pro options view math (js/pro-options.js). Plain arithmetic on the desk's snapshots, checked on a small
// hand-built chain and on the real options-flow.json in the repo.
const P = require('./js/pro-options.js');
const fs = require('fs');
let pass = 0, fail = 0;
const t = (n, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', n); } };
const now = Date.parse('2026-12-21T15:00:00Z');
const C = (type, strike, expiration, o) => Object.assign({ type, strike, expiration, bid: 1, ask: 1.2, mid: 1.1, iv: 0.2, delta: 0.5, gamma: 0.05, theta: -0.1, oi: 0, volume: 0 }, o || {});
const E1 = '2026-12-24', E2 = '2027-01-15';
const ch = { expirations: ['2026-12-18', E1, E2], contracts: [
  C('call', 95, E1, { oi: 100, volume: 10, mid: 5.5, iv: 0.22 }), C('put', 95, E1, { oi: 500, volume: 50, mid: 0.6, iv: 0.30 }),
  C('call', 100, E1, { oi: 300, volume: 80, mid: 2.0, iv: 0.20 }), C('put', 100, E1, { oi: 300, volume: 70, mid: 1.8, iv: 0.21 }),
  C('call', 105, E1, { oi: 800, volume: 40, mid: 0.5, iv: 0.19 }), C('put', 105, E1, { oi: 50, volume: 5, mid: 5.4, iv: 0.25 }),
  C('call', 100, E2, { oi: 40, mid: 4, iv: 0.26 }), C('put', 100, E2, { oi: 40, mid: 3.9, iv: 0.27 }),
  C('call', 130, E1, { oi: 999, volume: 999 })
] };
t('expired expiries are dropped', JSON.stringify(P.expiries(ch, now)) === JSON.stringify([E1, E2]));
t('dte counts calendar days to the close', P.dteOf(E1, now) === 3);
const oi = P.oiByStrike(ch, E1, 100, 0.08);
t('OI by strike keeps strikes within the band only', oi.map(r => r.k).join() === '95,100,105');
t('OI by strike splits calls and puts', oi[0].callOI === 100 && oi[0].putOI === 500 && oi[2].callOI === 800 && oi[2].callVol === 40);
t('all-expiry OI adds expiries together', P.oiByStrike(ch, null, 100, 0.08).filter(r => r.k === 100)[0].callOI === 340);
// payout at 95: calls 0; puts (100-95)*300 + (105-95)*50 = 2000. at 100: calls 5*100=500, puts 5*50=250 -> 750. at 105: calls 10*100+5*300=2500, puts 0 -> 2500. at 130: calls big.
t('max pain is the strike with the smallest holder payout', P.maxPain(ch, E1) === 100);
t('max pain is null for an expiry with no open interest', P.maxPain({ contracts: [C('call', 100, E1)] }, E1) === null);
const sk = P.skew(ch, E1, 100, 0.1);
t('skew uses puts below the price and calls at or above it', sk.map(p => p.type + p.k).join() === 'put95,call100,call105');
const tm = P.term(ch, 100, now);
t('term structure gives at-the-money IV per expiry', tm.length === 2 && Math.abs(tm[0].iv - 0.205) < 1e-9 && Math.abs(tm[1].iv - 0.265) < 1e-9);
t('same-day expiries are left out of the term structure', P.term({ expirations: ['2026-12-21', E1], contracts: [C('call', 100, '2026-12-21'), C('call', 100, E1)] }, 100, now).length === 1);
const rows = P.chainRows(ch, E1, 101, 1);
t('chain rows centre on the strike nearest the price', rows.map(r => r.k).join() === '95,100,105' && rows[1].atm && !rows[0].atm);
t('chain rows put calls and puts side by side', rows[1].call.oi === 300 && rows[1].put.oi === 300 && rows[1].call.vol === 80);
t('n = 0 gives just the at-the-money row', P.chainRows(ch, E1, 101, 0).length === 1);
const st = P.straddle(ch, E1, 100);
t('expected move is the at-the-money straddle', st && st.k === 100 && st.dollars === 3.8 && st.pct === 3.8 && st.lo === 96.2 && st.hi === 103.8);
t('lean uses the +/-15% line', P.leanOf(0.2) === 'calls' && P.leanOf(-0.2) === 'puts' && P.leanOf(0.1) === 'balanced' && P.leanOf(null) === null);
t('money formats B, M and K', P.money(5.96e9) === '$5.96B' && P.money(-1.23e6) === '-$1.2M' && P.money(45000) === '$45K');

// Real snapshot in the repo
const flow = JSON.parse(fs.readFileSync(__dirname + '/data/snap/options-flow.json', 'utf8'));
const ivh = JSON.parse(fs.readFileSync(__dirname + '/data/snap/iv-history.json', 'utf8'));
const sym = Object.keys(flow.detail)[0];
const v = P.snapshot(sym, flow, ivh);
t('snapshot reads a covered name', v.ok && v.spot > 0 && v.lines.length >= 3);
t('snapshot carries walls, flip and gamma from the file', !v.gex || (v.gex.callWall === flow.detail[sym].gex.callWall && v.gex.total === flow.detail[sym].gex.total));
t('IV rank stays empty until the history is ready', (ivh.ranks[sym] && ivh.ranks[sym].ready) || v.ivRank === null);
t('expected move range matches spot +/- the move', !v.move || Math.abs(v.move.hi - v.move.lo - 2 * v.move.dollars) < 0.02);
const miss = P.snapshot('ZZZZ', flow, ivh);
t('an uncovered name says so and lists the covered ones', !miss.ok && miss.covered.length === Object.keys(flow.detail).length);
t('unusual contracts are this name only, biggest premium first', (() => { const u = P.unusualFor(flow, sym, 50); return u.every(x => x.sym === sym) && u.every((x, i) => !i || u[i - 1].prem >= x.prem); })());
// Honesty: the page says delayed and estimated
const view = fs.readFileSync(__dirname + '/js/pro-view.js', 'utf8');
t('the Pro view says the data is delayed and greeks are estimates', /~15 min delayed/.test(view) && /Black-Scholes estimates/.test(view) && /cannot tell buyers from sellers/.test(view));
const idx = fs.readFileSync(__dirname + '/index.html', 'utf8');
t('Today has a Simple / Pro switch that remembers the choice', /data-m="simple"/.test(idx) && /data-m="pro"/.test(idx) && /tk_mode/.test(idx));
t('Today loads the Pro scripts', ['js/options-snap.js', 'js/pro-options.js', 'js/pro-view.js'].every(f => idx.indexOf(f) >= 0));
console.log(`pro options: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
