// node _test_flow_grade.js - grading the daily options $-flow lean.
const G = require('./_flow_grade.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const NAMES = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF'];
// day i: prices; AAA call-heavy, BBB put-heavy, others even
const mk = (day, prices, lean) => ({ ok: true, day, updatedAt: Date.parse(day + 'T21:00:00Z'),
  flows: NAMES.map(s => ({ sym: s, netDollarPct: lean[s] == null ? 0.02 : lean[s] })),
  detail: Object.fromEntries(NAMES.map(s => [s, { spot: prices[s] }])) });
let g = null;
const days = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12'];
const price = (s, i) => ({ AAA: 100 + i, BBB: 100 - i, CCC: 100 + i * 0.5, DDD: 100 - i * 0.5, EEE: 100 + i * 0.2, FFF: 100 })[s];
let r = G.capture(g, mk(days[0], Object.fromEntries(NAMES.map(s => [s, price(s, 0)])), { AAA: 0.4, BBB: -0.5 }), false);
ok(!r.changed, 'nothing captured before 3:45 PM ET');
days.forEach((d, i) => {
  r = G.capture(g, mk(d, Object.fromEntries(NAMES.map(s => [s, price(s, i)])), { AAA: 0.4, BBB: -0.5 }), true);
  ok(r.changed, 'captures ' + d); g = r.grade;
});
ok(!G.capture(g, mk(days[6], Object.fromEntries(NAMES.map(s => [s, 1])), {}), true).changed, 'one capture per day');
ok(g.calls.length === 14 && g.calls.every(c => c.sym === 'AAA' || c.sym === 'BBB'), 'only lopsided names are called');
const done = g.calls.filter(c => c.ret != null);
ok(done.length === 4, 'calls grade after 5 saved sessions');
const a0 = done.find(c => c.sym === 'AAA' && c.day === days[0]);
ok(a0 && a0.hit && a0.exitDay === days[5] && a0.ret === 5 && Math.abs(a0.base - 0.4) < 1e-9, 'up call graded against the others (2 of 5 rose)');
const b0 = done.find(c => c.sym === 'BBB' && c.day === days[0]);
ok(b0 && b0.hit && b0.dir === -1 && Math.abs(b0.base - 0.2) < 1e-9, 'down call graded the same way (1 of 5 fell)');
const s = g.summary;
ok(s.n === 4 && s.hitRate === 1 && s.bar === 0.3 && s.edge === 0.7 && s.status === 'ACCRUING', 'too few calls stays accruing');
ok(s.avgCallRet > 0, 'average move in the called direction');
// verdict thresholds
const fake = (n, hitEvery, base) => { const calls = []; for (let i = 0; i < n; i++) calls.push({ day: 'd' + (i % 20), sym: 'X', dir: 1, ret: 1, hit: i % hitEvery !== 0, base }); return G.summarize({ calls }); };
ok(fake(200, 2, 0.5).status === 'NO_EDGE_YET', 'a coin flip against a 50% bar is no edge');
ok(fake(400, 10, 0.5).status === 'EDGE', '90% against a 50% bar is an edge');
ok(fake(60, 10, 0.5).status === 'ACCRUING', 'under 100 graded calls stays accruing');
{
  const sp = mk('2027-02-01', Object.fromEntries(NAMES.map(x => [x, 100]).concat([['SPY', 600]])), { AAA: 0.4 });
  sp.flows.push({ sym: 'SPY', netDollarPct: -0.7 }); sp.detail.SPY = { spot: 600 };
  const rs = G.capture(null, sp, true);
  ok(rs.grade.calls.length === 1 && rs.grade.calls[0].sym === 'AAA' && rs.grade.px['2027-02-01'].SPY === 600, 'index ETFs are priced but never called (hedging)');
}
ok(G.capture(null, null, true).changed === false, 'no snapshot, nothing captured');
ok(G.nearCloseET(Date.parse('2026-12-15T20:46:00Z')) && !G.nearCloseET(Date.parse('2026-12-15T20:44:00Z')), '3:45 PM ET cut-off');
const fsx = require('fs');
ok(/node _flow_grade\.js data\/snap\/options-flow\.json data\/snap\/flow-grade\.json/.test(fsx.readFileSync(__dirname + '/.github/workflows/snapshots.yml', 'utf8')), 'snapshot job runs the grade');
ok(/data\/snap\/flow-grade\.json/.test(fsx.readFileSync(__dirname + '/options-flow.html', 'utf8')) && !/brain\/flow-score/.test(fsx.readFileSync(__dirname + '/options-flow.html', 'utf8')), 'Options Flow reads the new grade, not the frozen worker one');
console.log('flow grade: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
