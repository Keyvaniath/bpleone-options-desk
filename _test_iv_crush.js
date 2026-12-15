// Tests for the earnings IV crush scanner analytics (_iv_crush.js). Run: node _test_iv_crush.js
const m = require('./_iv_crush.js');
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('FAIL: ' + msg); } };
const near = (a, b, e = 0.01) => a != null && Math.abs(a - b) <= e;

// timing
ok(m.timingOf('06:30') === 'bmo', 'before 9:30 is before the open');
ok(m.timingOf('16:05') === 'amc', '16:05 is after the close');
ok(m.timingOf('00:00') === 'unknown', 'midnight means no time given');
ok(m.timingOf('11:00') === 'unknown', 'mid-session stamp is unknown');
ok(m.timingOf(null) === 'unknown', 'missing hour is unknown');

// reaction moves on real report timing
const closes = [
  ['2026-07-28', 100], ['2026-07-29', 102], ['2026-07-30', 110], ['2026-07-31', 109],
  ['2026-10-20', 200], ['2026-10-21', 190], ['2026-10-22', 191],
].map(([d, c]) => ({ d, c }));
ok(near(m.reactionMove(closes, '2026-07-29', 'amc'), (110 / 102 - 1) * 100), 'after-close report uses report-day close to next close');
ok(near(m.reactionMove(closes, '2026-10-21', 'bmo'), (190 / 200 - 1) * 100), 'before-open report uses prior close to report-day close');
ok(near(m.reactionMove(closes, '2026-07-29', 'unknown'), (110 / 100 - 1) * 100), 'unknown timing spans prior close to next close');
ok(m.reactionMove(closes, '2026-12-01', 'amc') === null, 'no close on or after the date gives null');
ok(m.reactionMove(closes, '2026-07-28', 'bmo') === null, 'no prior close gives null');

// mids and ATM straddle
ok(m.mid({ bid: 1, ask: 1.2 }).px === 1.1 && m.mid({ bid: 1, ask: 1.2 }).quoted, 'mid of a two-sided quote');
ok(m.mid({ bid: 0, ask: 0, last: 2 }).px === 2 && !m.mid({ bid: 0, ask: 0, last: 2 }).quoted, 'falls back to last, marked unquoted');
ok(m.mid({ bid: 0, ask: 0, last: 0 }) === null, 'no price gives null');
const chain = {
  exp: '2027-01-30',
  calls: [{ strike: 95, bid: 7, ask: 7.4, iv: 0.8 }, { strike: 100, bid: 4, ask: 4.2, iv: 0.7 }, { strike: 105, bid: 2, ask: 2.2, iv: 0.65 }],
  puts: [{ strike: 95, bid: 2.1, ask: 2.3, iv: 0.75 }, { strike: 100, bid: 3.8, ask: 4.0, iv: 0.72 }, { strike: 105, bid: 6.9, ask: 7.1, iv: 0.66 }],
};
const a = m.atm(chain, 101);
ok(a.strike === 100 && near(a.straddle, 4.1 + 3.9) && near(a.iv, 0.71), 'ATM straddle at the strike nearest spot');
ok(m.atm({ calls: [{ strike: 100, bid: 1, ask: 1.1 }], puts: [] }, 100) === null, 'needs both legs');

// verdicts
ok(m.verdict(null, [1, 2, 3, 4]).read === 'no-quote', 'no quote');
ok(m.verdict(5, [1, 2, 3]).read === 'thin', 'under 4 past reports is thin');
ok(m.verdict(10, [3, 4, 5, 6, 7, 2, 4, 5]).read === 'rich', 'implied well above every past move reads rich');
ok(m.verdict(3, [5, 6, 7, 2, 8, 9, 4, 6]).read === 'cheap', 'implied below most past moves reads cheap');
ok(m.verdict(5, [4, 6, 5, 3, 7, 5, 4, 6]).read === 'inline', 'implied near the median reads in line');

// full name
const name = {
  sym: 'XYZ', spot: 101, next: { date: '2027-01-29', hour: '16:05' },
  past: [{ date: '2026-07-29', hour: '16:05' }, { date: '2026-10-21', hour: '07:00' }],
  closes, chains: [chain, { exp: '2027-03-19', calls: [{ strike: 100, bid: 6, ask: 6.2, iv: 0.45 }], puts: [{ strike: 100, bid: 5.8, ask: 6, iv: 0.45 }] }],
};
const r = m.analyzeName(name, '2027-01-26');
ok(r.days === 3 && r.timing === 'amc', 'days to report and timing');
ok(near(r.impliedPct, 8 / 101 * 100), 'implied move % of spot');
ok(r.pastMoves.length === 2 && r.read === 'thin', 'two past reports read thin');
ok(near(r.crushPct, (1 - 0.45 / 0.71) * 100, 0.1) && r.ivNow === 71 && r.ivAfter === 45, 'crush estimate from term structure');
const out = m.build({ fetchedAt: 0, names: [name, { sym: 'BAD' }] }, '2027-01-26');
ok(out.rows.length === 1 && out.ok, 'build skips names without a report date');

// ---- grading ----
const row = (sym, date, timing, impliedPct, read) => ({ sym, date, timing, impliedPct, read, readLabel: read, ratio: 1, spot: 100 });
ok(m.preReport(row('A', '2027-01-29', 'amc', 5), '2027-01-29'), 'after-close report: report-day snapshot is still before it');
ok(!m.preReport(row('A', '2027-01-29', 'bmo', 5), '2027-01-29'), 'before-open report: report-day snapshot is after it');
let h = m.updateHistory({}, [row('A', '2027-01-29', 'amc', 5, 'rich'), row('B', '2027-01-28', 'bmo', 6, 'cheap')], [], '2027-01-27', 't1');
ok(h.pending.length === 2 && h.graded.length === 0, 'upcoming reports go to pending');
h = m.updateHistory(h, [row('A', '2027-01-29', 'amc', 5.5, 'rich')], [], '2027-01-28', 't2');
ok(h.pending.find(p => p.sym === 'A').impliedPct === 5.5, 'later pre-report snapshot replaces the earlier one');
const grading = [
  { sym: 'A', closes: [{ d: '2027-01-28', c: 100 }, { d: '2027-01-29', c: 100 }, { d: '2027-02-01', c: 103 }, { d: '2027-02-02', c: 999 }] },
  { sym: 'B', closes: [{ d: '2027-01-27', c: 50 }, { d: '2027-01-28', c: 46 }] },
];
// on Feb 1 the Feb 1 bar is still trading: A (after close Jan 29) waits, B (before open Jan 28) grades
h = m.updateHistory(h, [], grading, '2027-02-01', 't3');
ok(h.graded.length === 1 && h.graded[0].sym === 'B' && h.graded[0].actualPct === -8 && !h.graded[0].inside, 'B graded: fell 8% vs 6% implied');
ok(h.pending.length === 1 && h.pending[0].sym === 'A', 'A waits for a finished next-session close');
h = m.updateHistory(h, [], grading, '2027-02-02', 't4');
ok(h.graded.length === 2 && h.graded.find(g => g.sym === 'A').actualPct === 3 && h.graded.find(g => g.sym === 'A').inside, 'A graded on the finished Feb 1 close: +3% inside 5.5%');
ok(h.pending.length === 0, 'nothing left pending');
h = m.updateHistory(h, [row('A', '2027-01-29', 'amc', 9, 'rich')], [], '2027-01-28', 't5');
ok(!h.pending.length, 'a graded report is not re-opened');
let stale = m.updateHistory({ pending: [{ sym: 'C', date: '2027-01-01', timing: 'bmo', impliedPct: 4 }] }, [], [], '2027-01-12', 't');
ok(!stale.pending.length && !stale.graded.length, 'no data 10+ days after the report: dropped, not guessed');
const tr = m.trackRecord(h.graded);
ok(tr.all.n === 2 && tr.all.insidePct === 50 && tr.byRead.rich.n === 1 && tr.byRead.rich.insidePct === 100 && tr.byRead.cheap.insidePct === 0, 'track record by read');

if (fails) { console.log(fails + ' failing'); process.exit(1); }
console.log('iv crush: all checks pass');
