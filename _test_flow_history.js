/* Tests for the per-name daily flow history (_flow_history.js) and its page reader (js/flow-history.js). */
const assert = require('assert');
const fs = require('fs');
const W = require('./_flow_history.js');
const R = require('./js/flow-history.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const snap = (day, at, flows, ft, det) => ({ ok: true, day, updatedAt: at, flows, detail: det || {}, oiFollowThrough: ft || null });
const F = (sym, c, p, u) => ({ sym, callDollar: c, putDollar: p, unusual: u });

// Day 1, first run: placeholder row
let r = W.recordFlow(null, snap('2026-12-15', 1, [F('AAA', 3e6, 1e6, 5), F('BBB', 0, 0, 0)], null, { AAA: { spot: 10.5 } }), false);
ok(r.changed, 'first run writes');
ok(r.hist.startedOn === '2026-12-15' && r.hist.lastDay === '2026-12-15' && !r.hist.final, 'first run is a placeholder');
ok(JSON.stringify(r.hist.names.AAA) === JSON.stringify([['2026-12-15', 3000, 1000, 5, 10.5, null, null]]), 'row shape: day, call $k, put $k, unusual, spot, ft, ftN');
ok(!r.hist.names.BBB, 'a name with no traded dollars gets no row');
// Later run, not near the close: no write
let r2 = W.recordFlow(r.hist, snap('2026-12-15', 2, [F('AAA', 9e6, 1e6, 7)]), false);
ok(!r2.changed, 'mid-day runs after the first do not write');
// Near close: overwrites the placeholder and settles the day
let r3 = W.recordFlow(r.hist, snap('2026-12-15', 3, [F('AAA', 4e6, 2e6, 9)], null, { AAA: { spot: 11 } }), true);
ok(r3.changed && r3.hist.final, 'near-close run settles the day');
ok(r3.hist.names.AAA.length === 1 && r3.hist.names.AAA[0][1] === 4000 && r3.hist.names.AAA[0][4] === 11, 'near-close row replaces the placeholder');
ok(!W.recordFlow(r3.hist, snap('2026-12-15', 4, [F('AAA', 5e6, 2e6, 9)]), true).changed, 'a settled day is not rewritten');
ok(!W.recordFlow(r3.hist, snap('2026-12-14', 5, [F('AAA', 5e6, 2e6, 9)]), true).changed, 'an older snapshot is ignored');
ok(r.hist.names.AAA[0][1] === 3000, 'input history is not mutated');

// Day 2, first run: follow-through for day 1 lands on day 1's row
const ft = { fromDay: '2026-12-15', rows: [
  { sym: 'AAA', vol: 100, oiChange: 60 }, { sym: 'AAA', vol: 100, oiChange: 20 },
  { sym: 'CCC', vol: 50, oiChange: 50 }, { sym: 'AAA', vol: 0, oiChange: 5 } ] };
let r4 = W.recordFlow(r3.hist, snap('2026-12-16', 6, [F('AAA', 1e6, 3e6, 2)], ft), false);
ok(r4.changed && r4.hist.names.AAA.length === 2, 'next day adds a row');
ok(r4.hist.names.AAA[0][5] === 0.4 && r4.hist.names.AAA[0][6] === 2, 'follow-through = OI added / volume over the name\'s contracts (80/200)');
ok(r4.hist.names.AAA[1][5] === null, 'today\'s follow-through waits for tomorrow');
ok(!r4.hist.names.CCC, 'follow-through never invents a row for a name with no history');
// Near close on day 2 keeps day-1 follow-through and day-2 row
let r5 = W.recordFlow(r4.hist, snap('2026-12-16', 7, [F('AAA', 2e6, 3e6, 4)], ft), true);
ok(r5.hist.names.AAA[0][5] === 0.4 && r5.hist.names.AAA[1][1] === 2000, 'near-close run keeps yesterday\'s follow-through');

const by = W.followThroughByName({ rows: [{ sym: 'X', vol: 10, oiChange: 50 }, { sym: 'Y', vol: 10, oiChange: -40 }, { sym: 'Z', vol: 10, oiChange: null }] });
ok(by.X.ft === 1 && by.Y.ft === -1 && !by.Z, 'follow-through is kept between -1 and 1 and skips missing readings');

// Keeps at most KEEP_DAYS rows
let h = null;
const PP = require('./js/pick-plan.js');   // trading days only (12/26: weekends and holidays are never stored)
const sess = ['2027-01-04'];
while (sess.length < W.KEEP_DAYS + 5) sess.push(PP.nextSession(sess[sess.length - 1]));
sess.forEach((d, i) => { h = W.recordFlow(h, snap(d, 100 + i, [F('AAA', 1e6, 1e6, 1)]), true).hist; });
ok(h.names.AAA.length === W.KEEP_DAYS && h.names.AAA[0][0] === sess[5], 'oldest rows drop past the limit');

// 12/26 audit: a market holiday is never stored, and one already stored is dropped with the follow-through it wrote
const hol = W.recordFlow(null, snap('2026-12-25', 1, [F('AAA', 1e6, 1e6, 1)]), true);
ok(!hol.changed && !hol.hist.names.AAA, 'a holiday snapshot records nothing');
const stored = { startedOn: '2026-12-23', lastDay: '2026-12-25', final: true, names: { AAA: [['2026-12-23', 1, 1, 1, 10, 0.2, 3], ['2026-12-24', 1, 1, 1, 10, 0, 7], ['2026-12-25', 1, 1, 1, 10, null, null]] } };
const fixed = W.recordFlow(stored, null, true);
ok(fixed.changed && fixed.hist.names.AAA.length === 2 && fixed.hist.lastDay === '2026-12-24', 'a stored holiday row is dropped');
ok(fixed.hist.names.AAA[1][5] === null && fixed.hist.names.AAA[0][5] === 0.2, 'the holiday-written follow-through is cleared, earlier ones kept');
ok(!W.recordFlow(null, { ok: false }, true).changed && !W.recordFlow(null, null, true).changed, 'a failed snapshot writes nothing');

// Reader
const s = R.summarize(r5.hist, 'AAA', 10);
ok(s.days === 2 && s.from === '2026-12-15' && s.to === '2026-12-16', 'summary covers the history');
ok(s.rows[0].day === '2026-12-16' && s.rows[1].day === '2026-12-15', 'table rows are newest first');
ok(s.rows[1].call === 4e6 && s.rows[1].put === 2e6 && s.rows[1].net === 0.333 && s.rows[1].lean === 'calls', 'day 1: $4M calls vs $2M puts leans calls');
ok(s.rows[0].net === -0.2 && s.rows[0].lean === 'puts', 'day 2: $2M vs $3M leans puts');
ok(s.count.calls === 1 && s.count.puts === 1 && s.count.mixed === 0, 'lean counts');
ok(s.ftAvg === 0.4 && s.ftDays === 1, 'average follow-through, weighted by contracts');
ok(s.streak.lean === 'puts' && s.streak.days === 1, 'streak ends on the latest day');
ok(R.summarize(r5.hist, 'ZZZ').days === 0 && R.summarize(null, 'AAA').days === 0, 'a name with no history reads as empty');
ok(R.leanOf(0.15) === 'mixed' && R.leanOf(0.151) === 'calls' && R.leanOf(-0.2) === 'puts' && R.leanOf(null) === null, 'lean line is +/-15%');
ok(s.series.length === 2 && s.series[0].day === '2026-12-15', 'chart series is oldest first');

// Seeded file and the page
const seed = JSON.parse(fs.readFileSync('data/snap/flow-history.json', 'utf8'));
ok(JSON.stringify(seed.cols) === JSON.stringify(W.COLS) && Object.keys(seed.names).length >= 20, 'seeded history has the right columns and the basket');
const page = fs.readFileSync('options-flow.html', 'utf8');
ok(page.includes('id="fhSym"') && page.includes('id="fhChart"') && page.includes('js/flow-history.js?v=v249'), 'Options Flow has the Flow by day card');
ok(/<script>[\s\S]*loadHistory[\s\S]*<\/script>\s*<script src="js\/flow-history\.js/.test(page), 'reader loads before DOMContentLoaded fires');
const wf = fs.readFileSync('.github/workflows/snapshots.yml', 'utf8');
ok(/node _flow_history\.js data\/snap\/options-flow\.json data\/snap\/flow-history\.json \|\| true/.test(wf), 'snapshot run writes the history and never fails on it');
ok(!/Math\.random/.test(fs.readFileSync('_flow_history.js', 'utf8') + fs.readFileSync('js/flow-history.js', 'utf8')), 'no random numbers');

console.log('flow history: ' + n + ' checks passed');
