// Pro play card (12/22): the four-check rule, next-close triggers, the paper record and the card's contract choice.
const P = require('./_ta_pick.js');
const Y = require('./_play.js');
const R = require('./_play_record.js');
global.window = undefined;
const TP = require('./js/trade-plan.js');
const PP = require('./js/pick-plan.js');
globalThis.TradePlan = TP; globalThis.PickPlan = PP;
const C = require('./js/play-card.js');
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } }

// Synthetic bars ending on a session before Tue Dec 22 2026.
function makeBars(n, drift, wig) {
  const out = []; let c = 100, d = new Date('2025-03-03T12:00:00Z');
  for (let i = 0; i < n; i++) {
    while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
    const prev = c; c = c * (1 + drift + Math.sin(i / 6) * wig);
    out.push({ d: d.toISOString().slice(0, 10), o: prev, h: Math.max(prev, c) * 1.004, l: Math.min(prev, c) * 0.996, c });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

// 1. One more close gives exactly what a full recompute gives.
{
  const bars = makeBars(400, 0.0004, 0.012), X = bars[bars.length - 1].c * 0.985;
  const q = Y.rowAt(Y.state(bars), X), full = P.indicators(bars.concat([{ d: '2099-01-01', o: X, h: X, l: X, c: X }]));
  const r = full[full.length - 1];
  ['ema20', 'sma50', 'sma200', 'rsi14', 'rsi2', 'macd', 'macdSig'].forEach(k => ok(Math.abs(q.r[k] - r[k]) < 1e-9, 'next-close ' + k + ' matches a full recompute'));
}
// 2. The four checks.
{
  const up = { c: 110, sma200: 100, ema20: 105, rsi14: 60, macd: 1, macdSig: 0.5 };
  ok(Y.fourChecks(up).side === 'call', 'all four up is a call');
  ok(Y.fourChecks(Object.assign({}, up, { rsi14: 75 })).side === null, 'RSI above 70 is not a call');
  ok(Y.fourChecks({ c: 90, sma200: 100, ema20: 95, rsi14: 40, macd: -1, macdSig: -0.5 }).side === 'put', 'all four down is a put');
  ok(Y.fourChecks({ c: 90, sma200: 100, ema20: 95, rsi14: 25, macd: -1, macdSig: -0.5 }).side === null, 'RSI under 30 is not a put');
}
// 3. Next-close ranges: just inside the edge gives the side, just outside does not.
{
  const bars = makeBars(400, 0.0003, 0.01);
  const pl = Y.playFor('MSFT', bars);
  ok(pl && pl.rule === 'four_checks' && pl.tested === false, 'other names use the untested four checks');
  ok(Y.playFor('SPY', bars).rule === 'rsi2_pullback' && Y.playFor('QQQ', bars).rule === 'macd_cross', 'SPY and QQQ keep the Pick rules');
  const S = Y.state(bars), side = X => { const q = Y.rowAt(S, X); return Y.sideOf('four_checks', q.r, q.p); };
  ['call', 'put'].forEach(w => {
    const r = pl.next[w];
    if (!r) { ok(true, 'no range'); return; }
    if (r.lo != null) { ok(side(r.lo + 0.02) === w || side(r.lo) === w, w + ' at its low edge'); ok(side(r.lo - 0.02) !== w, w + ' below its low edge'); }
    if (r.hi != null) { ok(side(r.hi - 0.02) === w || side(r.hi) === w, w + ' at its high edge'); ok(side(r.hi + 0.02) !== w, w + ' above its high edge'); }
  });
  ok(pl.next.call || pl.next.put, 'at least one side is in reach on a wavy chart');
  ok(Y.playFor('X', bars.slice(0, 150)) === null, 'not enough bars gives no play');
}
// 4. Paper record: opens at the next open, stop first when both touch, out on day 5.
{
  const bars = [{ d: '2026-12-21', o: 100, h: 101, l: 99, c: 100 }, { d: '2026-12-22', o: 100, h: 101, l: 99.5, c: 100.5 },
    { d: '2026-12-23', o: 100.5, h: 104, l: 100, c: 103 }];
  let rec = R.step(null, { MSFT: { bars: bars.slice(0, 1), play: { day: '2026-12-21', side: 'call', close: 100, atr: 2 } } }, { MSFT: 0.3 }, 1);
  ok(rec.plays.length === 1 && rec.plays[0].status === 'waiting' && rec.plays[0].iv === 0.3, 'a call signal opens a waiting play with the IV of the day');
  rec = R.step(rec, { MSFT: { bars, play: { day: '2026-12-23', side: 'call', close: 103, atr: 2 } } }, {}, 2);
  const p = rec.plays.find(x => x.signalDay === '2026-12-21');
  ok(p.status === 'done' && p.how === 'target' && p.exitDay === '2026-12-23' && p.entry === 100 && p.target === 103, 'target at 1.5 ATR from the actual open');
  ok(p.win === true && p.paper > 0, 'a target hit is a paper win');
  ok(rec.plays.filter(x => x.sym === 'MSFT').length === 2, 'a new signal after the play ends opens the next one');
  const both = R.grade({ sym: 'X', side: 'put', signalDay: '2026-12-21', atr: 1, iv: 0.3 }, [{ d: '2026-12-21', o: 50, h: 50, l: 50, c: 50 }, { d: '2026-12-22', o: 50, h: 51.2, l: 48.3, c: 50 }]);
  ok(both.how === 'stop', 'a day that touches both counts as the stop');
  const five = [{ d: 'a0', o: 10, h: 10, l: 10, c: 10 }].concat([1, 2, 3, 4, 5, 6].map(i => ({ d: 'a' + i, o: 10, h: 10.1, l: 9.9, c: 10 + i * 0.01 })));
  const t = R.grade({ sym: 'X', side: 'call', signalDay: 'a0', atr: 1, iv: 0.3 }, five);
  ok(t.how === 'time' && t.exitDay === 'a5', 'out at the 5th session close');
  ok(R.step(rec, { SPY: { bars, play: { day: '2026-12-23', side: 'call', close: 1, atr: 1 } } }, {}, 3).plays.every(x => x.sym !== 'SPY'), 'SPY is left to the Pick record');
  ok(rec.summary.all.graded === 1 && rec.summary.all.wins === 1, 'summary counts graded plays');
}
// 5. Card: contract choice and wording.
{
  const now = Date.parse('2026-12-22T15:00:00Z');   // Tue 10 AM ET
  const mk = (exp, strike, type, bid, ask, oi, vol) => ({ type, strike, expiration: exp, bid, ask, mid: (bid + ask) / 2, last: ask, iv: 0.3, oi, volume: vol });
  const ch = { updatedAt: now, spot: 458, expirations: ['2026-12-24', '2026-12-31', '2027-01-08', '2027-01-15'], contracts: [
    mk('2026-12-31', 457.5, 'call', 5, 5.2, 900, 400), mk('2027-01-08', 457.5, 'call', 7, 9, 20, 5), mk('2027-01-08', 460, 'call', 6.1, 6.3, 800, 300),
    mk('2027-01-08', 455, 'call', 7.5, 7.7, 50, 10), mk('2027-01-15', 457.5, 'call', 9, 9.2, 2000, 900), mk('2027-01-08', 457.5, 'put', 6, 6.2, 900, 400)] };
  const r = C.pickContract(ch, 'call', 458, '2026-12-30', now);   // Dec 31 leaves only 1 spare session
  ok(r.contract && r.contract.exp === '2027-01-08' && r.contract.strike === 460, 'skips the expiry with no spare days and the thin nearest strike, got ' + JSON.stringify(r.contract));
  ok(r.contract.nearest === false, 'says when the nearest strike was too thin');
  const thin = C.pickContract({ updatedAt: now, expirations: ['2027-01-08'], contracts: [mk('2027-01-08', 457.5, 'call', 4, 9, 10, 2)] }, 'call', 458, '2026-12-29', now);
  ok(!thin.contract && thin.why.length, 'a thin chain gives no contract');
  const ta = { read: { day: '2026-12-21', play: { rule: 'four_checks', tested: false, day: '2026-12-21', close: 458.76, atr: 9.1, side: 'call',
    checks: { up: [true, true, true, true], down: [false, false, false, false], rsi: 55, e20: 450, s200: 440, macd: 1, sig: 0.5 }, next: { call: null, put: null } } } };
  const m = C.model('MSFT', ta, ch, null, null, 458, now);
  ok(m.kind === 'play' && m.contract.strike === 457.5 && m.contract.exp === '2026-12-31' && m.lastDay === '2026-12-29', 'a call signal gives a play with a 5-session hold, got ' + m.kind + ' ' + m.lastDay);
  ok(m.stop === 449.66 && m.target === 472.41, 'levels 1 and 1.5 ATR from the signal close before the open is known');
  ok(Math.round(m.cost) === 520 && Math.round(m.maxLoss) === 520, 'cost and most you can lose at the ask');
  ok(/started at the open today/.test(m.getIn), 'during the entry day it says the play already started');
  ok(m.planner && m.planner.strike === 457.5 && m.planner.label && m.planner.holdDays >= 1, 'planner gets the same contract');
  const h = C.html(m);
  ok(/Untested rule/.test(h) && /has not been back-tested/.test(h) && /Open this play in the planner/.test(h), 'card says untested and offers the planner');
  const w = C.model('MSFT', { read: { day: '2026-12-21', play: Object.assign({}, ta.read.play, { side: null, checks: { up: [true, false, false, true], down: [false, true, true, false], rsi: 46, e20: 460.52, s200: 449.64, macd: -17.4, sig: -18.6 }, next: { call: { lo: 461.2, hi: 488 }, put: { lo: 420.1, hi: 449.5 } } }) } }, ch, null, null, 458, now);
  ok(w.kind === 'wait' && /2 of 4 lean up and 2 of 4 lean down/.test(w.why[0]), 'split checks give a wait');
  const nl = C.nextLines(w);
  ok(nl.length === 2 && /between \$461\.20 and \$488\.00 at the Tue, Dec 22 close/.test(nl[0]) && /put play/.test(nl[1]), 'wait says the exact closes that change it');
  ok(/no trade, wait/.test(C.oneLine('MSFT', { read: { play: { side: null } } }, null)), 'one line for the Simple read');
  const thinM = C.model('MSFT', ta, { updatedAt: now, expirations: ['2027-01-08'], contracts: [mk('2027-01-08', 457.5, 'call', 4, 9, 10, 2)] }, null, null, 458, now);
  ok(thinM.kind === 'thin' && !thinM.planner, 'thin contracts are never the play');
}

// 6. Back-test: the card says what it found; the back-test grades like the record.
{
  const BT = require('./_play_backtest.js');
  const now = Date.parse('2026-12-22T15:00:00Z');
  const bt = { split: '2019-01-01', pooled: { late: { plays: 10344, dirRight: 45.98, avgOpt: -4.12 }, early: { plays: 1, avgOpt: -3.18 } }, random: { late: { plays: 23974, avgOpt: -3.56 } }, names: { MSFT: { late: { plays: 262, avgOpt: -3.36 } }, AAPL: {}, SPY: {} } };
  const ta = { read: { day: '2026-12-21', play: { rule: 'four_checks', day: '2026-12-21', close: 100, atr: 2, side: null, checks: null, next: {} } } };
  const m = C.model('MSFT', ta, null, null, null, 100, now, bt);
  const h = C.html(m);
  ok(/Back-tested: no edge/.test(h) && /10,344 plays across 2 names/.test(h) && /lost 4\.1% of what it cost/.test(h) && /MSFT alone: 262 plays, −3\.4%/.test(h), 'card shows the back-test');
  ok(/2004 to 2018: −3\.2%/.test(h) && /at random on the same names, graded the same way, lost 3\.6% a play over the same years, so the four checks did no better than chance/.test(h), 'card says the early figure and that the signal matched random picks');
  const h0 = C.html(C.model('MSFT', ta, null, null, null, 100, now, Object.assign({}, bt, { random: null })));
  ok(!/at random/.test(h0), 'no random sentence when the back-test file has no baseline');
  const hb = C.html(C.model('MSFT', ta, null, null, null, 100, now, Object.assign({}, bt, { random: { late: { plays: 5, avgOpt: -9 } } })));
  ok(/did 4\.9 points better, which a back-test can still show by luck/.test(hb) && !/no better than chance/.test(hb), 'the sentence follows the numbers when the rule beats random picks');
  const bars = makeBars(500, 0.0005, 0.012);
  const t = BT.run('X', bars);
  const R0 = require('./_play_record.js'), bb = makeBars(30, 0, 0.01);
  ok(R0.grade({ sym: 'X', side: 'call', exactStrike: true, signalDay: bb[0].d, signalClose: bb[0].c, atr: 1, iv: 0.3 }, bb.slice(0, 8)).strike === bb[1].o, 'back-test grades at the exact entry open as the strike');
  ok(t.length > 5 && t.every(x => ['stop', 'target', 'time'].includes(x.how) && isFinite(x.opt)), 'back-test plays are graded like the record');
  for (let i = 1; i < t.length; i++) if (t[i].d < t[i - 1].d) { ok(false, 'plays in order'); break; }
  const st = BT.stats([{ opt: 10, move: 1, side: 'call', how: 'target' }, { opt: -20, move: -1, side: 'put', how: 'stop' }, { opt: 5, move: 1, side: 'call', how: 'time' }]);
  ok(st.plays === 3 && st.total === -0.05 && st.worstRun === -0.2 && Math.round(st.dirRight) === 67, 'stats: total, worst run, direction right');
}
// 6. A paper play still open is held: no "wait" and no second buy while it runs (12/22 fix).
{
  const now = Date.parse('2026-12-23T15:00:00Z');   // Wed 10 AM ET
  const mk = (exp, strike, type, bid, ask, oi, vol) => ({ type, strike, expiration: exp, bid, ask, mid: (bid + ask) / 2, last: ask, iv: 0.3, oi, volume: vol });
  const ch = { updatedAt: now, spot: 158, expirations: ['2026-12-31', '2027-01-08'], contracts: [mk('2026-12-31', 159, 'put', 2, 2.1, 900, 400), mk('2026-12-31', 157.5, 'put', 1.4, 1.5, 900, 400)] };
  const rec = { plays: [{ sym: 'XOM', side: 'put', signalDay: '2026-12-21', signalClose: 155.9, atr: 3.6, status: 'open', entryDay: '2026-12-22', entry: 158.69, stop: 162.29, target: 153.29, strike: 159, daysDone: 1 }] };
  const split = { read: { day: '2026-12-22', play: { rule: 'four_checks', tested: false, day: '2026-12-22', close: 158.7, atr: 3.6, side: null, checks: { up: [true, true, false, true], down: [false, false, true, false], rsi: 48, e20: 156, s200: 150, macd: 1, sig: 0.5 }, next: { call: null, put: null } } } };
  const m = C.model('XOM', split, ch, null, rec, 158, now);
  ok(m.kind === 'hold' && /^Holding: XOM \$159 put \(paper\), expiring/.test(m.headline), 'an open paper play is held, got ' + m.kind + ' ' + m.headline);
  ok(m.stop === 162.29 && m.target === 153.29 && m.lastDay === '2026-12-29', 'held play keeps the record\'s levels and last day, got ' + m.lastDay);
  ok(m.contract.strike === 159 && m.contract.exp === '2026-12-31' && m.planner && m.planner.inTrade, 'held play shows its strike and today\'s quote');
  ok(/no longer all agree \(3 up, 1 down\)/.test(m.note) && /does not exit early/.test(m.note), 'says a split close does not end it');
  const again = C.model('XOM', { read: { day: '2026-12-22', play: Object.assign({}, split.read.play, { side: 'put' }) } }, ch, null, rec, 158, now);
  ok(again.kind === 'hold' && /NOT a new trade/.test(again.note), 'a repeat signal is not a second buy');
  ok(/holding an XOM put \(paper\) since/.test(C.oneLine('XOM', split, null, rec)), 'Simple read line says holding');
  const off = C.model('XOM', split, { updatedAt: now, spot: 158, expirations: ['2026-12-31'], contracts: [mk('2026-12-31', 160, 'put', 2.5, 2.6, 900, 400)] }, null, rec, 158, now);
  ok(off.contract.strike === 160 && /listed strike nearest the paper record.s \$159/.test(off.whyContract) && off.planner && off.planner.strike === 160, 'an unlisted record strike uses the nearest listed one, got ' + off.contract.strike);
  const done = { plays: [Object.assign({}, rec.plays[0], { status: 'done' })] };
  ok(C.model('XOM', split, ch, null, done, 158, now).kind === 'wait', 'a finished play no longer holds the card');
}

// 7. Earnings before expiry are flagged on the card (12/22).
{
  const now = Date.parse('2026-12-22T15:00:00Z');
  const mk = (exp, strike, type, bid, ask, oi, vol) => ({ type, strike, expiration: exp, bid, ask, mid: (bid + ask) / 2, last: ask, iv: 0.3, oi, volume: vol });
  const ch = { updatedAt: now, spot: 458, expirations: ['2026-12-31'], contracts: [mk('2026-12-31', 457.5, 'call', 5, 5.2, 900, 400)] };
  const ta = { read: { day: '2026-12-21', play: { rule: 'four_checks', tested: false, day: '2026-12-21', close: 458.76, atr: 9.1, side: 'call',
    checks: { up: [true, true, true, true], down: [false, false, false, false], rsi: 55, e20: 450, s200: 440, macd: 1, sig: 0.5 }, next: {} } } };
  const er = { windowDays: 14, rows: [{ sym: 'MSFT', date: '2026-12-28', timing: 'amc', impliedPct: 4.2, crushPct: 38.4 }] };
  const m = C.model('MSFT', ta, ch, null, null, 458, now, null, er);
  ok(m.earn && m.earn.inHold && m.earn.date === '2026-12-28', 'a report inside the hold is flagged');
  const txt = C.earnText(m);
  ok(/reports earnings on Mon, Dec 28 after the close, inside this play.s hold/.test(txt) && /about 38%/.test(txt) && /4\.2% move/.test(txt), 'earnings line in plain words: ' + txt);
  ok(/Earnings:/.test(C.html(m)), 'card shows the earnings line');
  const none = C.model('MSFT', ta, ch, null, null, 458, now, null, { windowDays: 14, rows: [] });
  ok(!none.earn && /checked 14 days ahead/.test(none.earnNote) && !('_er' in none), 'no report in the window says how far it looked');
  const lastAmc = C.model('MSFT', ta, ch, null, null, 458, now, null, { windowDays: 14, rows: [{ sym: 'MSFT', date: '2026-12-29', timing: 'amc' }] });
  const lastBmo = C.model('MSFT', ta, ch, null, null, 458, now, null, { windowDays: 14, rows: [{ sym: 'MSFT', date: '2026-12-29', timing: 'bmo' }] });
  ok(lastAmc.earn && !lastAmc.earn.inHold && lastBmo.earn && lastBmo.earn.inHold, 'a report after the close on the last hold day comes after the play is sold; before the open it is inside');
  const late = C.model('MSFT', ta, ch, null, null, 458, now, null, { windowDays: 14, rows: [{ sym: 'MSFT', date: '2027-01-05', timing: 'bmo' }] });
  ok(!late.earn, 'a report after expiry is not flagged');
}

// 8. Real delayed quotes on the card (12/22).
{
  const now = Date.parse('2026-12-23T18:00:00Z');
  const mk = (exp, strike, type, bid, ask, oi, vol) => ({ type, strike, expiration: exp, bid, ask, mid: (bid + ask) / 2, last: ask, iv: 0.3, oi, volume: vol });
  const ch = { updatedAt: now, spot: 158, expirations: ['2026-12-31'], contracts: [mk('2026-12-31', 160, 'put', 2.5, 2.6, 900, 400)] };
  const rec = { plays: [{ sym: 'XOM', side: 'put', signalDay: '2026-12-21', atr: 3.6, status: 'open', entryDay: '2026-12-22', entry: 158.69, stop: 162.29, target: 153.29, strike: 159 }] };
  const split = { read: { day: '2026-12-22', play: { rule: 'four_checks', day: '2026-12-22', close: 158.7, atr: 3.6, side: null, checks: { up: [true, true, false, true], down: [false, false, true, false], rsi: 48, e20: 156, s200: 150, macd: 1, sig: 0.5 }, next: {} } } };
  const pq = { plays: { 'XOM|2026-12-21': { contract: { strike: 160, exp: '2026-12-31' }, entryAsk: 2.0, entryAt: now - 864e5, last: { bid: 2.5, ask: 2.6, at: now } } } };
  const m = C.model('XOM', split, ch, null, rec, 158, now, null, null, pq);
  ok(m.real && m.real.usd === 50 && m.real.pct === 25, 'held card gets the real quote gain, got ' + JSON.stringify(m.real));
  ok(/in at \$2\.00 .*now \$2\.50 bid, \+\$50 a contract \(\+25\.0%\)/.test(C.realText(m)) && /Where it stands/.test(C.html(m)), 'real quote line: ' + C.realText(m));
  ok(!('_pq' in m) && !('_held' in m), 'helper fields removed');
  ok(!C.model('XOM', split, ch, null, rec, 158, now, null, null, { plays: {} }).real, 'no quotes yet, no line');
}

// 9. "How you'd place this" box (12/26): order steps from the card's own numbers, practice only.
{
  const m = { kind: 'play', sym: 'AAPL', stop: 339.04, target: 354.6, lastDay: '2026-12-31', contract: { side: 'call', strike: 345, exp: '2027-01-08', bid: 5.55, ask: 5.85, spreadPct: 5.3 } };
  const st = C.placeSteps(m), txt = st.map(x => x.b + ': ' + x.t).join(' | ');
  ok(/Buy to open, 1 contract, the AAPL .*\$345 call/.test(txt) && /about \$5\.70 \(bid \$5\.55, ask \$5\.85\)/.test(txt), 'order line and a limit near the mid');
  ok(/rises to \$354\.60 or falls to \$339\.04/.test(txt) && /price alerts on AAPL/.test(txt) && /Sell to close/.test(txt), 'exit plan on the share price, alerts if no conditional order, sell to close');
  ok(st[0].href === 'practice.html?sym=AAPL' && /expire worth nothing/.test(txt), 'paper first with a Practice link; size warning');
  const h = C.html(Object.assign({ headline: 'Buy AAPL $345 call', why: ['x'], getIn: 'At the open', levelsBasis: 'from the open', cost: 585, maxLoss: 585 }, m));
  ok(/<details class="pc-how">/.test(h) && /does not suggest trading real money/.test(h), 'box sits in the card, closed by default, practice-only footer');
  const hs = C.placeSteps(Object.assign({}, m, { kind: 'hold' })).map(x => x.t).join(' ');
  ok(!/Buy to open/.test(hs) && /exit/.test(hs), 'a held play shows only the exit steps');
  ok(C.placeSteps({ kind: 'play', sym: 'X', contract: {} }).length === 0, 'no contract, no box');
}
console.log('play: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
