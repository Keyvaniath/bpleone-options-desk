// _test_closed_days.js — market-holiday sessions come back out of the options history files (12/26).
const C = require('./_closed_days.js');
const G = require('./_flow_grade.js');
const fs = require('fs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

ok(!C.isOpen('2026-12-25') && C.isOpen('2026-12-24') && !C.isOpen('2026-12-26') && !C.isOpen('2027-01-01') && C.isOpen('2026-12-28'), 'NYSE calendar: Christmas, Saturday and New Year closed; Dec 24 and Dec 28 open');
const h = { lastDay: '2026-12-25', final: true, names: { SPY: [['2026-12-23', 0.126], ['2026-12-24', 0.118], ['2026-12-25', 0.12]], AMD: [['2026-12-24', 0.5], ['2026-12-25', 0.5]] } };
const r = C.cleanHist(h);
ok(r.removed === 2 && h.lastDay === '2026-12-24' && h.names.SPY.length === 2 && h.names.AMD.length === 1, 'history rows on a closed day are removed and lastDay moves back');
ok(C.cleanHist(h).removed === 0, 'running it again changes nothing');
// flow grade: 6 sessions, a call graded at the fake Dec 25 session is graded again later, calls logged on Dec 25 go
const px = v => ({ A: v, B: v, C: v, D: v, E: v });
const days = ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'];
const g = { days: days.slice(), px: {}, lastDay: '2026-12-25', calls: [
  { day: '2026-12-18', sym: 'A', dir: 1, net: 0.3, entry: 100, exitDay: '2026-12-25', exit: 103, ret: 3, hit: true, base: 0.5 },
  { day: '2026-12-17', sym: 'B', dir: 1, net: 0.3, entry: 100, exitDay: '2026-12-24', exit: 103, ret: 3, hit: true, base: 0.5 },
  { day: '2026-12-25', sym: 'C', dir: -1, net: -0.3, entry: 103 }] };
days.forEach((d, i) => { g.px[d] = px(100 + i); });
const q = C.cleanGrade(g, G);
ok(q.removed === 1 && q.calls === 1 && q.regrade === 1, 'one closed day, its calls dropped, one call to grade again');
ok(g.days.indexOf('2026-12-25') < 0 && !g.px['2026-12-25'] && g.lastDay === '2026-12-24', 'closed day gone from days, prices and lastDay');
const a = g.calls.find(c => c.sym === 'A'), b = g.calls.find(c => c.sym === 'B');
ok(a.ret == null && !a.exitDay, 'the Dec 18 call waits for its real 5th session');
ok(b.exitDay === '2026-12-24' && b.ret === 3, 'a call graded on a real session keeps its grade');
ok(g.summary && typeof g.summary.n === 'number', 'summary recomputed');
const wf = fs.readFileSync(__dirname + '/.github/workflows/snapshots.yml', 'utf8');
ok(/_closed_days\.js --today/.test(wf) && /"\$mkt" = open/.test(wf), 'options step skips NYSE closed days');
ok(/node _closed_days\.js data\/snap \|\| true/.test(wf), 'options step cleans closed days before the history updates');
ok(/market holiday/.test(wf), 'the 15-minute chain stops on a market holiday');
console.log('closed-days: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
