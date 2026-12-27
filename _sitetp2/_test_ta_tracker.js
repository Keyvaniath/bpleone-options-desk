// node _test_ta_tracker.js - the Chart Tracker's plain-English read (trend, short term, RSI, MACD, swing, levels, four boxes).
const P = require('./_ta_pick.js');
const T = require('./_ta_tracker.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
function days(n) { const out = []; let t = Date.parse('2024-01-02T12:00:00Z'); while (out.length < n) { const d = new Date(t); if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); t += 864e5; } return out; }
const D = days(300);
const mk = f => D.map((d, i) => { const c = f(i); return { d, o: c - 0.2, h: c + 1, l: c - 1, c }; });
const vol = v => D.map(d => ({ d, o: v, h: v, l: v, c: v }));
const at = D[D.length - 1] + 'T22:00:00Z';

// steady uptrend
let o = T.build({ bars: { SPY: mk(i => 100 + i * 0.4 + Math.sin(i / 3)), VIX: vol(14), QQQ: mk(i => 300 - i * 0.4 + Math.sin(i / 3)), VXN: vol(32) } }, Date.parse(at));
const up = o.names.SPY.read, dn = o.names.QQQ.read;
ok(up.cards.trend.label === 'Uptrend' && up.tone === 'up', 'rising prices read as an uptrend');
ok(/^Uptrend/.test(up.headline), 'headline starts with the trend');
ok(dn.cards.trend.label === 'Downtrend' && /^Downtrend/.test(dn.headline), 'falling prices read as a downtrend');
ok(up.checklist.boxes.length === 4 && up.checklist.ticks >= 2, 'four boxes, most ticked in an uptrend');
ok(dn.checklist.ticks <= 2, 'few boxes ticked in a downtrend');
ok(/calm/.test(up.cards.swing.detail) && /fearful/.test(dn.cards.swing.detail), 'VIX 14 reads calm, VXN 32 fearful');
ok(up.cards.levels.lines.lo20 < up.close && up.cards.levels.lines.hi20 >= up.close - 2, 'support below, resistance near the high');
ok(o.names.SPY.bars.length === 260 && o.names.SPY.bars[259].s200 > 0 && o.names.SPY.bars[259].rsi > 0, 'chart keeps 260 sessions with indicators');
ok(Object.values(up.cards).every(c => c.label && c.value && c.text && c.lesson >= 2 && c.lesson <= 6), 'every card has a label, value, sentence and lesson');
ok(!/NaN|undefined|null/.test(JSON.stringify(up.cards) + JSON.stringify(dn.cards)), 'no NaN or missing values in the words');

// mixed: long uptrend, then a sharp recent drop below the 200-day
const mixed = mk(i => (i < 270 ? 100 + i * 0.3 : 181 - (i - 270) * 3));
o = T.build({ bars: { SPY: mixed, VIX: vol(22) } }, Date.parse(at));
const mx = o.names.SPY.read;
ok(mx.cards.trend.label === 'Mixed' && /tested/.test(mx.cards.trend.text), 'drop under the 200-day while the 50 is above reads as mixed');
ok(mx.cards.short.label === 'Below the 20-day', 'below the 20-day after the drop');
ok(['Oversold', 'Weak'].indexOf(mx.cards.rsi.label) >= 0, 'RSI weak or oversold after a sharp drop');
ok(mx.cards.macd.label === 'Bearish', 'MACD bearish after the drop');
ok(/nervous/.test(mx.cards.swing.detail), 'VIX 22 reads nervous');

// too little history: no read
o = T.build({ bars: { SPY: mk(i => 100 + i).slice(0, 150), VIX: vol(15) } }, Date.parse(at));
ok(!o.names.SPY, 'no read without 200+ sessions');
// unfinished session dropped
o = T.build({ bars: { SPY: mk(i => 100 + i * 0.4), VIX: vol(15) } }, Date.parse(D[D.length - 1] + 'T18:00:00Z'));
ok(o.names.SPY.read.day === D[D.length - 2], 'today\'s unfinished bar is left out before 16:15 ET');

ok(T.crossWhen(0, '2026-12-18', true) === 'The MACD line crossed above its signal line at this close, a fresh signal.', 'a cross at the last close reads as fresh, not "0 sessions ago"');
ok(T.crossWhen(1, '2026-12-17', false) === 'The MACD line crossed below its signal line one session ago (2026-12-17).', 'one session ago reads in words');
ok(/ 5 sessions ago \(2026-12-11\)\.$/.test(T.crossWhen(5, '2026-12-11', true)), 'older crosses give the count and the date');
ok(!/ 0 sessions/.test(JSON.stringify(up.cards) + JSON.stringify(dn.cards) + JSON.stringify(mx.cards)), 'no card says "0 sessions"');
// screener setups
const D2 = days(300);
const mkRows = f => P.indicators(D2.map((d, i) => { const c = f(i); return { d, o: c - 0.2, h: c + 0.5, l: c - 0.5, c }; }));
let rows = mkRows(i => (i < 299 ? 100 + i * 0.2 + Math.sin(i) * 0.3 : 100 + 298 * 0.2 + 6));   // last day jumps 6 points
let last = rows[rows.length - 1];
let st = T.findSetups(rows, { rsi: last.rsi14, mUp: true, mi: -1, atrPct: last.atr14 / last.c * 100 });
ok(st.some(x => x.key === 'breakout' && /previous 20 sessions/.test(x.why)), 'a close above the prior 20-day high is a breakout');
ok(st.some(x => x.key === 'big_move'), 'a jump of several normal days is a big move');
ok(st.every(x => x.label && x.why && /lesson/.test(x.why)), 'every setup has a label and a why that points to a lesson');
rows = mkRows(i => (i < 290 ? 100 + i * 0.3 : 100 + 289 * 0.3 - (i - 289) * 0.9));      // uptrend, then a 10-day dip
last = rows[rows.length - 1];
st = T.findSetups(rows, { rsi: 42, mUp: false, mi: rows.length - 1, atrPct: 1 });
ok(st.some(x => x.key === 'pullback') && st.some(x => x.key === 'macd_down' && /fights the 200-day|agrees/.test(x.why)), 'a dip under the 20-day in an uptrend is a pullback; a fresh MACD cross shows');
ok(!T.findSetups(rows, { rsi: 55, mUp: true, mi: -1, atrPct: 1 }).some(x => x.key === 'pullback'), 'no pullback when RSI is above 50');
// buildAll: every screened name gets a file and a screen row
const all = T.buildAll({ bars: Object.assign({ SPY: mk(i => 100 + i * 0.4), QQQ: mk(i => 200 + i * 0.4), VIX: vol(16), VXN: vol(20) }, { AAPL: mk(i => 50 + i * 0.1), BA: mk(i => 300 - i * 0.3) }) }, Date.parse(at));
ok(Object.keys(all.tracker.names).join() === 'SPY,QQQ' && all.tracker.names.SPY.bars.length === 260, 'tracker keeps SPY and QQQ with 260 sessions');
ok(all.names.AAPL && all.names.BA && all.names.AAPL.bars.length === 130 && all.names.AAPL.name === 'Apple', 'each screened name gets a 130-session file with its name');
ok(all.screen.rows.length === 4 && all.screen.rows.every(r => r.headline && r.levels && Array.isArray(r.setups)), 'one screen row per name');
ok(/whole market, not BA alone/.test(all.names.BA.read.cards.swing.detail), 'single stocks say the VIX is the whole market\'s gauge');
console.log('ta tracker: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
