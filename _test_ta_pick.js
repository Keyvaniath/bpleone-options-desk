// node _test_ta_pick.js - the Daily Chart Pick: indicators, rules, paper picks and their grading.
const P = require('./_ta_pick.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

// weekday dates from 2025-01-06
function days(n) { const out = []; let t = Date.parse('2025-01-06T12:00:00Z'); while (out.length < n) { const d = new Date(t); if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); t += 864e5; } return out; }
const D = days(260);
const flat = (px, i) => ({ d: D[i], o: px, h: px + 0.5, l: px - 0.5, c: px });

// indicators
let rows = P.indicators(D.slice(0, 60).map((d, i) => flat(100, i)));
ok(near(rows[59].ema20, 100) && near(rows[59].sma50, 100) && rows[59].sma200 === null, 'averages of a flat line');
ok(near(rows[59].atr14, 1, 1e-6), 'ATR of a 1-point daily range is 1');
rows = P.indicators(D.slice(0, 30).map((d, i) => flat(100 + i, i)));
ok(rows[29].rsi14 === 100 && rows[29].macdh > 0, 'RSI of a steady rise is 100, MACD positive');
ok(rows[0].rsi14 === null, 'no RSI on the first bar');

// a slow uptrend with a gentle wiggle -> trend stack says call
const up = D.map((d, i) => { const c = 100 + i * 0.3 + Math.sin(i / 2) * 0.6; return { d, o: c - 0.1, h: c + 0.8, l: c - 0.8, c }; });
const vol = D.map(d => ({ d, o: 15, h: 15, l: 15, c: 15 }));
rows = P.indicators(up);
const TS = Object.assign({}, P.CFG.SPY, { rule: 'trend_stack', stopAtr: 0.5, targetAtr: 1.0, maxHold: 2 });
const read = P.readFor(rows, vol, TS);
ok(read && read.day === D[259], 'reads the last finished session');
ok(read.reasons.length === 4 && /20-day average/.test(read.reasons[0]), 'reasons in plain words');
const r = rows[259];
const want = (r.c > r.ema20 && r.ema20 > r.sma50 && r.macdh > 0 && r.rsi14 >= 50 && r.rsi14 <= 70) ? 'call' : 'none';
ok(read.side === want, 'trend stack side follows the rule (' + read.side + ')');
// a steady fall -> put or none, never call
const dn = D.map((d, i) => { const c = 300 - i * 0.3 + Math.sin(i / 2) * 0.6; return { d, o: c + 0.1, h: c + 0.8, l: c - 0.8, c }; });
ok(P.readFor(P.indicators(dn), vol, TS).side !== 'call', 'no call in a downtrend');

// rule checks on hand-made rows
const base = { c: 110, ema20: 105, sma50: 100, sma200: 90, macdh: 0.5, rsi14: 60, rsi2: 50 };
ok(P.RULES.trend_stack(base).side === 1, 'stacked uptrend = call');
ok(P.RULES.trend_stack(Object.assign({}, base, { rsi14: 75 })).side === 0, 'overbought = no trade');
ok(P.RULES.trend_stack({ c: 90, ema20: 95, sma50: 100, sma200: 110, macdh: -0.5, rsi14: 40 }).side === -1, 'stacked downtrend = put');
ok(P.RULES.rsi2_pullback(Object.assign({}, base, { rsi2: 5 })).side === 1, 'RSI(2) dip above the 200-day = call');
ok(P.RULES.rsi2_pullback({ c: 80, sma200: 90, rsi2: 95 }).side === -1, 'RSI(2) pop below the 200-day = put');
ok(P.RULES.rsi2_pullback_calls_only({ c: 80, sma200: 90, rsi2: 95 }).side === 0, 'calls-only rule never puts');
ok(P.RULES.macd_cross({ c: 110, sma50: 100, macdh: 0.1 }, { macdh: -0.1 }).side === 1, 'MACD cross up above the 50-day = call');

// expiry: about a week after the next session, never a weekend
ok(P.expiryFor('2025-01-10', TS) === '2025-01-20', 'Friday signal -> Monday entry -> the Monday after');
ok(P.expiryFor('2025-01-08', TS) === '2025-01-16', 'Wednesday signal -> Thursday entry -> next Thursday');
ok(P.expiryFor('2025-01-07', TS) === '2025-01-15', 'Tuesday signal -> next Wednesday expiry');

// unfinished bar dropped before 16:15 ET
const bars3 = [{ d: '2025-03-03' }, { d: '2025-03-04' }];
ok(P.finished(bars3, Date.parse('2025-03-04T20:00:00Z')).length === 1, 'drops today at 15:00 ET');
ok(P.finished(bars3, Date.parse('2025-03-04T21:30:00Z')).length === 2, 'keeps today after 16:15 ET');

// grading: call that hits its target on the entry day
const cfg = TS;
const g = [{ d: '2025-01-06', o: 100, h: 101, l: 99, c: 100 }, { d: '2025-01-07', o: 100, h: 103, l: 99.8, c: 102 }, { d: '2025-01-08', o: 102, h: 102, l: 101, c: 101 }];
const gv = g.map(b => ({ d: b.d, c: 15 }));
let pk = { day: '2025-01-06', sym: 'SPY', side: 'call', status: 'open', atr: 2, vol: 15 };
ok(P.grade(pk, g, gv, cfg) && pk.how === 'target' && pk.exit === 102 && pk.entry === 100 && pk.right && pk.optPct > 0, 'target hit: call wins');
pk = { day: '2025-01-06', sym: 'SPY', side: 'call', status: 'open', atr: 2, vol: 15 };
const g2 = [g[0], { d: '2025-01-07', o: 100, h: 103, l: 98.5, c: 102 }, g[2]];
ok(P.grade(pk, g2, gv, cfg) && pk.how === 'stop' && pk.exit === 99 && !pk.right && pk.optPct < 0, 'stop and target same day counts as the stop');
pk = { day: '2025-01-06', sym: 'QQQ', side: 'put', status: 'open', atr: 8, vol: 15 };
ok(P.grade(pk, g, gv, cfg) && pk.how === 'time' && pk.exitDay === '2025-01-08' && pk.exit === 101 && !pk.right, 'neither hit: out at the second close');
pk = { day: '2025-01-06', sym: 'SPY', side: 'call', status: 'open', atr: 4, vol: 15 };
ok(!P.grade(pk, g.slice(0, 2), gv, cfg) && pk.status === 'open', 'stays open until enough sessions');
// QQQ's plan has no stop or target: out at the first close, however far it ran
pk = { day: '2025-01-06', sym: 'QQQ', side: 'call', status: 'open', atr: 0.5, vol: 15 };
ok(P.grade(pk, g2, gv, P.CFG.QQQ) && pk.how === 'time' && pk.exitDay === '2025-01-07' && pk.exit === 102 && pk.right, 'no-stop plan exits at the first close');
// paper dollars for one contract match the option estimate
pk = { day: '2025-01-06', sym: 'SPY', side: 'call', status: 'open', atr: 2, vol: 15 };
P.grade(pk, g, gv, cfg);
ok(pk.estPremIn > 0 && Math.abs(pk.usdPerContract - (pk.estPremOut - pk.estPremIn - cfg.cost * pk.estPremIn) * 100) <= 1.5 && Math.abs(pk.usdPerContract / (pk.estPremIn * 100) * 100 - pk.optPct) < 1, 'dollars per contract match the option estimate');
const sm = P.summarize([pk, Object.assign({}, pk, { optPct: -40, usdPerContract: -120 }), { status: 'open' }]);
ok(sm.wins === 1 && sm.losses === 1 && sm.totalUsd === pk.usdPerContract - 120 && sm.n === 2 && sm.open === 1, 'summary wins, losses and paper dollars');
ok(P.CFG.SPY.rule === 'rsi2_pullback' && P.CFG.QQQ.rule === 'macd_cross', 'rules picked from the 2004-2018 back-test');

// update: one read per day, picks logged and graded across runs
let st = null, made = 0;
for (let i = 201; i <= up.length; i++) {
  const res = P.update(st, { bars: { SPY: up.slice(0, i), VIX: vol.slice(0, i), QQQ: dn.slice(0, i), VXN: vol.slice(0, i) } }, Date.parse(up[i - 1].d + 'T22:00:00Z'));
  if (res.changed) made++;
  st = res.state;
}
ok(made === 60, 'one change per new session');
ok(st.lastDay === D[259] && st.latest.SPY && st.latest.QQQ, 'latest read for both names');
ok(!P.update(st, { bars: { SPY: up, VIX: vol, QQQ: dn, VXN: vol } }, Date.parse(D[259] + 'T22:30:00Z')).changed, 'same session again changes nothing');
const opens = {}; st.picks.forEach(p => { if (p.status === 'open') opens[p.sym] = (opens[p.sym] || 0) + 1; });
ok(Object.values(opens).every(n => n === 1), 'at most one open pick per name');
ok(st.picks.every(p => p.side === 'call' || p.sym !== 'SPY'), 'uptrend only ever gives SPY calls');
ok(st.plan.SPY.rule === 'rsi2_pullback' && st.plan.QQQ.maxHold === 1, 'each name keeps its own plan');
ok(st.summary && st.summary.all.n === st.picks.filter(p => p.status === 'done').length, 'summary counts graded picks');
ok(st.summary.all.status === (st.summary.all.n < 30 ? 'ACCRUING' : 'GRADED'), 'verdict waits for 30 graded picks');

console.log('ta pick: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
