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
t('skew leaves out options with no bid', P.skew({ contracts: ch.contracts.concat([C('put', 91, E1, { bid: 0, ask: 0.01, iv: 0.5 })]) }, E1, 100, 0.1).every(p => p.k !== 91));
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
// Screener Pro layer
const bd = P.board(flow, ivh);
t('the board has one row per covered name', bd.length === Object.keys(flow.detail).length && bd.every(r => flow.detail[r.sym]));
t('board premium is calls plus puts from the flow row', (() => { const r = bd.find(x => x.sym === sym); const f = flow.flows.find(x => x.sym === sym); return !f || r.prem === f.callDollar + f.putDollar; })());
const fake = [{ sym: 'A', prem: 5, net: 0.3, movePct: 1, iv30: 0.2, unusual: 3, gex: 10, spot: 1 }, { sym: 'B', prem: 9, net: -0.4, movePct: 3, iv30: 0.5, unusual: 1, gex: -20, spot: 1 }, { sym: 'C', prem: null, net: null, movePct: null, iv30: null, unusual: 0, gex: null, spot: 1 }];
t('sorting puts the biggest first and missing values last', P.sortBoard(fake, 'prem').map(r => r.sym).join() === 'B,A,C' && P.sortBoard(fake, 'calls').map(r => r.sym).join() === 'A,B,C');
t('the puts and gamma sorts flip the sign', P.sortBoard(fake, 'puts')[0].sym === 'B' && P.sortBoard(fake, 'gamma')[0].sym === 'B');
t('an unknown sort falls back to premium', P.sortBoard(fake, 'nope')[0].sym === 'B');
t('top unusual is every name, biggest premium first', (() => { const u = P.topUnusual(flow, 15); return u.length === Math.min(15, flow.unusualContracts.length) && u.every((x, i) => !i || u[i - 1].prem >= x.prem); })());
const crush = { rows: [{ sym: 'OLD', date: '2026-12-01', impliedPct: 5, pastMoves: [] }, { sym: 'LATE', date: '2027-01-20', timing: 'amc', impliedPct: 6, pastMoves: [{ move: 4 }, { move: -8 }] }, { sym: 'SOON', date: '2026-12-22', timing: 'bmo', impliedPct: 3.5 }] };
const ea = P.earningsAhead(crush, Date.UTC(2026, 11, 21, 18), 12);
t('earnings ahead drops past reports and sorts soonest first', ea.map(e => e.sym).join() === 'SOON,LATE');
t('earnings ahead averages the size of past report moves', ea[1].avgPastPct === 6 && ea[1].pastN === 2 && ea[0].avgPastPct === null);
const scr = fs.readFileSync(__dirname + '/chart-screener.html', 'utf8');
const ps = fs.readFileSync(__dirname + '/js/pro-screen.js', 'utf8');
t('the Screener has the same Simple / Pro switch', /data-m="pro"/.test(scr) && /tk_mode/.test(scr) && scr.indexOf('js/pro-screen.js') >= 0 && scr.indexOf('js/pro-options.js') >= 0);
t('the Screener Pro layer says delayed, estimated and no buy/sell side', /~15 min delayed/.test(ps) && /estimate/.test(ps) && /cannot tell buyers from sellers/.test(ps));
t('gamma wording matches the calc (dealers own calls, short puts)', /own the calls and are short the puts/.test(view) && !/sold the calls/.test(view));
t('a name with options but no chart read still shows its Pro view', /paintMode\(\);\s*\/\/ a name with an option chain/.test(idx));
// Implied vs realized
const flat = Array.from({ length: 21 }, () => 100);
t('realized vol is 0 for a flat line and null without enough closes', P.realizedVol(flat, 20) === 0 && P.realizedVol([1, 2, 3], 20) === null);
const alt = [100]; for (let i = 1; i <= 21; i++) alt.push(alt[i - 1] * (i % 2 ? 1.01 : 1 / 1.01));
t('realized vol matches the textbook number for +/-1% days', Math.abs(P.realizedVol(alt, 20) - 0.01 * Math.sqrt(252) * Math.sqrt(20 / 19)) < 0.002);
t('vol read calls 1.25x and up rich, 0.85x and under cheap', P.volRead(0.3, 0.2).word === 'rich' && P.volRead(0.15, 0.2).word === 'cheap' && P.volRead(0.2, 0.2).word === 'in line' && P.volRead(0.2, null) === null);
const bd2 = P.board(flow, ivh, { [sym]: 0.1 });
t('the board carries IV over realized when it has the 20-day number', (() => { const r = bd2.find(x => x.sym === sym); return r.rv20 === 0.1 && r.ivRv === Math.round(r.iv30 / 0.1 * 100) / 100; })());
t('the rich and cheap sorts use IV over realized', P.sortBoard([{ sym: 'A', ivRv: 1.5 }, { sym: 'B', ivRv: 0.7 }], 'rich')[0].sym === 'A' && P.sortBoard([{ sym: 'A', ivRv: 1.5 }, { sym: 'B', ivRv: 0.7 }], 'cheap')[0].sym === 'B');
const TT = require('./_ta_tracker.js');
t('the screen file gets the same 20-day realized vol', TT.rv20(alt.map(c => ({ c }))) === P.realizedVol(alt, 20));
t('Today and the Screener show IV against real moves', /IV vs real moves/.test(view) && /IV ÷ real/.test(ps) && /rv20/.test(ps));
t('the Pro scripts parse', ['js/pro-view.js', 'js/pro-screen.js', 'js/pro-options.js'].every(f => { try { new Function(fs.readFileSync(__dirname + '/' + f, 'utf8')); return true; } catch (e) { return false; } }));
t('the premium-by-day card carries the lean streak and overnight follow-through (from PR 27)', /FlowHistory\.summarize\(F\.fh, sym, 5\)/.test(view) && /days in a row leaned/.test(view) && /new open interest the next morning/.test(view) && idx.indexOf('js/flow-history.js') >= 0 && idx.indexOf('js/flow-history.js') < idx.indexOf('js/pro-view.js'));
{
  const fl = { unusualContracts: [{ sym: 'AAA', t: 'C', k: 1, exp: 'x', prem: 9e6, newVol: 5 }], detail: { HD: { unusualTop: [{ sym: 'HD', t: 'P', k: 330, exp: '2027-01-15', prem: 80000 }] }, AAA: { unusualTop: [{ sym: 'AAA', t: 'C', k: 1, exp: 'x', prem: 9e6 }] } } };
  t('a name cut from the desk-wide list still lists its own unusual contracts', P.unusualFor(fl, 'HD', 8).length === 1 && P.unusualFor(fl, 'HD', 8)[0].k === 330);
  t('own rows pick up the desk list newVol', P.unusualFor(fl, 'AAA', 8)[0].newVol === 5);
}

console.log(`pro options: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
