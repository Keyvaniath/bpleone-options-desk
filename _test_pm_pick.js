// Premarket check record (_pm_pick.js): keep/skip before the open, last check stands, results copied after grading.
const M = require('./_pm_pick.js');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const at = s => Date.parse(s);
const st = { picks: [{ day: '2026-12-21', sym: 'SPY', side: 'put', status: 'open', atr: 13.11, closeAtSignal: 731.48 }] };
const q = (px, ts) => ({ SPY: { session: 'pre', ext: px, extTs: at(ts) } });

let r = M.step(st, null, q(733, '2026-12-22T12:59:00Z'), at('2026-12-22T13:00:00Z'));
t('first morning check: keep', r.records.length === 1 && r.records[0].action === 'keep' && r.records[0].entryDay === '2026-12-22' && r.label === 'not back-tested');
r = M.step(st, r, q(722, '2026-12-22T14:20:00Z'), at('2026-12-22T14:21:00Z'));
t('a later check before 9:30 overwrites: skip', r.records.length === 1 && r.records[0].action === 'skip' && r.records[0].gapAtr === -0.72);
const kept = r;
r = M.step(st, kept, q(722, '2026-12-22T13:00:00Z'), at('2026-12-22T14:25:00Z'));
t('a stale price does not overwrite a good check', r.records[0].action === 'skip' && r.records[0].pmPrice === 722 && r.records[0].checkedAt === kept.records[0].checkedAt);
r = M.step(st, kept, q(700, '2026-12-22T14:40:00Z'), at('2026-12-22T14:41:00Z'));
t('after 9:30 nothing changes', JSON.stringify(r.records) === JSON.stringify(kept.records));
r = M.step(st, null, q(733, '2026-12-23T12:59:00Z'), at('2026-12-23T13:00:00Z'));
t('not an entry day: no record', r.records.length === 0);
r = M.step(st, null, null, at('2026-12-22T13:00:00Z'));
t('no premarket price: logged as no call', r.records[0].action === null && /No premarket call/.test(r.records[0].why));
r = M.step(st, null, q(733, '2026-12-22T08:30:00Z'), at('2026-12-22T08:31:00Z'));
t('before 4:00 AM ET: nothing', r.records.length === 0);

const graded = { picks: [{ day: '2026-12-21', sym: 'SPY', side: 'put', status: 'done', optPct: -38.4, underPct: 1.1, how: 'stop' }] };
r = M.step(graded, kept, null, at('2026-12-28T22:00:00Z'));
t('result copied once graded', r.records[0].optPct === -38.4 && r.records[0].how === 'stop');
t('summary: skipped pick shows what it would have made', r.summary.skipped === 1 && r.summary.skippedGraded === 1 && r.summary.skippedUnits === -0.38 && r.summary.keptGraded === 0);
const s = M.summarize([{ action: 'keep', optPct: 50 }, { action: 'keep', optPct: -20 }, { action: 'skip' }, { action: null }]);
t('summary counts', s.n === 4 && s.kept === 2 && s.skipped === 1 && s.noCall === 1 && s.keptUnits === 0.3 && s.graded === 2);

console.log('pm pick: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
