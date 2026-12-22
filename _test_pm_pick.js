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

const graded = { picks: [{ day: '2026-12-21', sym: 'SPY', side: 'put', status: 'done', optPct: -38.4, underPct: 1.1, how: 'stop', usdPerContract: -228 }] };
r = M.step(graded, kept, null, at('2026-12-28T22:00:00Z'));
t('result copied once graded', r.records[0].optPct === -38.4 && r.records[0].how === 'stop' && r.records[0].usdPerContract === -228 && r.summary.followUsd === 0 && r.summary.ignoreUsd === -228);
t('summary: skipped pick shows what it would have made', r.summary.skipped === 1 && r.summary.skippedGraded === 1 && r.summary.skippedUnits === -0.38 && r.summary.keptGraded === 0);
const s = M.summarize([{ action: 'keep', optPct: 50 }, { action: 'keep', optPct: -20 }, { action: 'skip' }, { action: null }]);
t('summary counts', s.n === 4 && s.kept === 2 && s.skipped === 1 && s.noCall === 1 && s.keptUnits === 0.3 && s.graded === 2);

// Backstop: a late run reads the last premarket minute after the open.
const mk = (iso, px) => ({ t: Date.parse(iso) / 1000, px });
const bars = [mk('2026-12-22T13:00:00Z', 730), mk('2026-12-22T14:15:00Z', 722.5), mk('2026-12-22T14:29:00Z', 723), mk('2026-12-22T14:30:00Z', 731), mk('2026-12-21T14:29:00Z', 700)];
const chart = { chart: { result: [{ timestamp: bars.map(b => b.t), indicators: { quote: [{ close: bars.map(b => b.px) }] } }] } };
const lm = M.lastPremarketMinute(chart);
t('last premarket minute is 9:29 ET, the open is not premarket', lm['2026-12-22'].price === 723 && lm['2026-12-21'].price === 700);
const base = { startedOn: '2026-12-22', records: [] };
t('nothing to backfill before the open', M.backfillDue(st, base, at('2026-12-22T13:00:00Z')).length === 0);
t('after the open with no check: backfill due', M.backfillDue(st, base, at('2026-12-22T15:00:00Z')).length === 1);
r = M.step(st, base, null, at('2026-12-22T15:00:00Z'), { SPY: lm });
t('backfill logs the decision, marked as read after the open', r.records.length === 1 && r.records[0].action === 'skip' && r.records[0].pmPrice === 723 && /after the open/.test(r.records[0].source));
t('a good live check is not replaced', M.backfillDue(st, kept, at('2026-12-22T15:00:00Z')).length === 0);
const old = { picks: [{ day: '2026-12-18', sym: 'SPY', side: 'put', status: 'open', atr: 13.66, closeAtSignal: 727.39 }] };
t('picks from before the record started are not backfilled', M.backfillDue(old, base, at('2026-12-22T15:00:00Z')).length === 0);
const s2 = M.summarize([{ action: 'keep', optPct: 50, usdPerContract: 300 }, { action: 'skip', optPct: -40, usdPerContract: -240 }]);
t('following vs ignoring premarket', s2.followUsd === 300 && s2.ignoreUsd === 60 && /helped/.test(s2.verdict) && s2.keptWins === 1);

console.log('pm pick: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
