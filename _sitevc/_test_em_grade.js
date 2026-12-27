// Expected-move grading (_em_grade.js) and its display.
const fs = require('fs');
const E = require('./_em_grade.js');
const P = require('./js/pro-options.js');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const snap = (day, at, det) => ({ day, updatedAt: at, detail: det });
const D = (spot, move, front) => ({ spot, expMove: move, front });

// before 4 PM ET nothing happens
t('nothing is recorded before the close', E.update(null, snap('2026-12-21', 1, { SPY: D(100, 2, '2026-12-22') }), 1530).changed === false);
// after the close: record
let r = E.update(null, snap('2026-12-21', 1, { SPY: D(100, 2, '2026-12-22'), QQQ: D(50, 1, '2026-12-23'), X: D(10, null, '2026-12-22') }), 1610);
t('ranges are saved after the close, one per name with a move', r.changed && r.state.pending.length === 2 && r.state.pending.find(p => p.sym === 'SPY').lo === 98 && r.state.pending.find(p => p.sym === 'SPY').hi === 102);
t('a second run the same day saves nothing new', E.update(r.state, snap('2026-12-21', 2, { SPY: D(101, 2, '2026-12-22') }), 1640).changed === false);
t('a range is never saved for an expiry that is today or earlier', E.update(null, snap('2026-12-21', 1, { SPY: D(100, 2, '2026-12-21') }), 1610).state.pending.length === 0);
// next day, during the session: nothing graded
t('nothing is graded during the session', E.update(r.state, snap('2026-12-22', 3, { SPY: D(103, 2, '2026-12-23') }), 1200).changed === false);
// next day after close: SPY graded (outside), QQQ still open, new ranges saved
let r2 = E.update(r.state, snap('2026-12-22', 4, { SPY: D(103, 2, '2026-12-23'), QQQ: D(50.5, 1, '2026-12-23') }), 1605);
const g = r2.state.done.SPY[0];
t('the close on the expiry day grades the range', g.close === 103 && g.inside === false && g.used === 1.5);
t('ranges for later expiries stay open', r2.state.pending.some(p => p.sym === 'QQQ' && p.day === '2026-12-21'));
t('the same run saves the next day ranges', r2.state.pending.some(p => p.sym === 'SPY' && p.day === '2026-12-22'));
t('a range is saved before the session it grades', r2.state.pending.every(p => p.exp > p.day) && g.exp > g.day);
// a skipped day counts as missed
let r3 = E.update(r2.state, snap('2026-12-24', 5, { SPY: D(100, 2, '2026-12-28'), QQQ: D(50, 1, '2026-12-28') }), 1610);
t('a range whose day passed unseen is missed, not graded', r3.state.missed >= 2 && !(r3.state.done.QQQ || []).length);
// summary: no rate before 20
t('no rate while the count is small', r2.state.summary.SPY.rate === null && r2.state.summary.SPY.n === 1 && !r2.state.summary._all.ready);
const many = { done: { A: Array.from({ length: 20 }, (_, i) => ({ inside: i < 13, used: 0.5 })) } };
const sm = E.summarize(many.done.A);
t('a rate shows from 20 graded', sm.ready && sm.rate === 0.65 && sm.avgUsed === 0.5);
t('display: count while small, rate once ready', P.emText({ n: 3, inside: 2, ready: false }) === '2 of 3' && P.emText(sm) === '65% of 20' && P.emText(null) === 'none graded yet');
t('emFor gives the open ranges and newest graded first', (() => { const e = P.emFor(r2.state, 'SPY'); return e.open.length === 1 && e.recent[0].exp === '2026-12-22' && e.summary.n === 1; })());
// wiring
const wf = fs.readFileSync(__dirname + '/.github/workflows/snapshots.yml', 'utf8');
t('the snapshot run grades on every pass, outside the market-hours gate', /- name: Grade the expected move\n\s+continue-on-error: true\n\s+run: node _em_grade\.js/.test(wf));
const view = fs.readFileSync(__dirname + '/js/pro-view.js', 'utf8'), ps = fs.readFileSync(__dirname + '/js/pro-screen.js', 'utf8');
t('Today and the Screener show the record', /Did the priced move hold\?/.test(view) && /em-grade\.json/.test(view) && /Move held/.test(ps) && /em-grade\.json/.test(ps));
t('the page says the range is saved before the sessions it covers and that small counts are not judged', /saved before the sessions it covers/.test(view) && /too few to judge/.test(view));
console.log(`em grade: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
