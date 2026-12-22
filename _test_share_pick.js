// Share rule on the Pick page (12/22): the grader (_share_pick.js) and the page's plain instructions (js/share-pick.js).
// Sample bars only; the real record in data/snap/share-pick.json is read but never written here.
global.PickPlan = require('./js/pick-plan.js');
const S = require('./_share_pick.js'), U = require('./js/share-pick.js'), fs = require('fs');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const B = (d, o, h, l, c) => ({ d, o, h, l, c });
const et = (d, hm) => Date.parse(d + 'T' + hm + ':00-05:00');
// Dec 21 mid-range, 22 weak close, 23 entry, 24 strong close (half day), 28 exit open (25 is a holiday), 28 also closes weak.
const spy = [B('2026-12-18', 98, 101, 97, 97.1), B('2026-12-21', 100, 102, 98, 100), B('2026-12-22', 100, 101, 97, 97.4), B('2026-12-23', 98, 99.5, 97, 98), B('2026-12-24', 98, 101, 98, 100.9), B('2026-12-28', 101, 102, 99, 99.1), B('2026-12-29', 99, 100, 98, 99)];
const qqq = spy.map(b => B(b.d, 100, 102, 98, 100));
const vix = spy.map(b => ({ d: b.d, o: 16, h: 16, l: 16, c: 16 }));
const file = n => ({ bars: { SPY: spy.slice(0, n), QQQ: qqq.slice(0, n), VIX: vix.slice(0, n), VXN: vix.slice(0, n) } });

t('close position', S.closePos(B('x', 1, 110, 100, 101)) === 0.1 && S.closePos(B('x', 1, 5, 5, 5)) === 0.5);
let r = S.update(null, file(1), et('2026-12-18', '17:00')), s0 = S.update(null, file(2), et('2026-12-21', '17:00')).state;
t('the first run logs a signal only from its own day', r.state.trades.length === 1);
t('the first run never back-fills an earlier weak close', s0.trades.length === 0 && s0.startedOn === '2026-12-21' && s0.lastDay === '2026-12-21');
t('before 4:15 PM the unfinished day is not read', S.update(s0, file(3), et('2026-12-22', '15:30')).changed === false);
const s1 = S.update(s0, file(3), et('2026-12-22', '16:30')).state;
t('weak close logs a buy, not late', s1.trades.length === 1 && s1.trades[0].status === 'buying' && s1.trades[0].late === false && s1.trades[0].sym === 'SPY');
t('a second run on the same day changes nothing', S.update(s1, file(3), et('2026-12-22', '18:00')).changed === false);
const s2 = S.update(s1, file(4), et('2026-12-23', '16:30')).state;
t('entry is the next open', s2.trades[0].status === 'holding' && s2.trades[0].entry === 98 && s2.trades[0].entryDay === '2026-12-23');
t('open trade is marked at the last close', s2.summary.SPY.ruleUsd === 10000 && s2.summary.SPY.active === 1);
const s3 = S.update(s2, file(5), et('2026-12-24', '16:30')).state;
t('strong close sets the sell', s3.trades[0].status === 'selling' && s3.names.SPY.signal === 'sell' && s3.summary.SPY.holdUsd === 10296);
const s4 = S.update(s3, file(6), et('2026-12-28', '16:30')).state;
t('exit is the next open, less the cost', s4.trades[0].status === 'done' && s4.trades[0].exit === 101 && Math.abs(s4.trades[0].retPct - (101 / 98 * 100 - 100 - 0.02)) < 0.001);
t('the option side note is filled and kept apart', typeof s4.trades[0].optPct === 'number' && s4.summary.SPY.wins === 1 && s4.summary.SPY.avgPct === 3.04);
t('a weak close on the exit day starts a new trade', s4.trades.length === 2 && s4.trades[1].status === 'buying' && s4.trades[1].signalDay === '2026-12-28');
t('hold runs over the same days as the rule', s4.summary.SPY.since === '2026-12-23' && s4.summary.SPY.holdUsd === Math.round(10000 * 99.1 / 98) && s4.summary.QQQ.ruleUsd === undefined);
const jump = S.update(s0, file(6), et('2026-12-28', '16:30')).state;
t('missed runs are caught up in order, and late signals say so', jump.trades.length === 2 && jump.trades[0].retPct === s4.trades[0].retPct && jump.trades[0].late === true && jump.trades[1].late === false);
t('no bars, no change', S.update(s1, null, et('2026-12-23', '16:30')).changed === false);
const oneName = file(4); oneName.bars.QQQ = qqq.slice(0, 3);
t('lastDay waits for the slower name, so the run is tried again', S.update(s1, oneName, et('2026-12-23', '16:30')).state.lastDay === '2026-12-22');

// Page instructions
const P = (s, when) => U.plan(s, 'SPY', when);
t('no signal', P(s0, et('2026-12-21', '21:00')).kind === 'none' && /earliest possible buy is the Wed, 12\/23 open/.test(P(s0, et('2026-12-21', '21:00')).lines[1]));
t('buy tonight for the next open', P(s1, et('2026-12-22', '20:00')).head === 'Buy SPY shares at the Wed, 12/23 open');
t('buy this morning', P(s1, et('2026-12-23', '08:00')).head === 'Buy SPY shares at today\u2019s open');
t('after the open it says bought, not buy', P(s1, et('2026-12-23', '10:00')).short === 'bought, now holding');
t('hold', P(s2, et('2026-12-23', '20:00')).kind === 'hold' && /98\.00/.test(P(s2, et('2026-12-23', '20:00')).lines[0]));
t('sell skips the holiday', P(s3, et('2026-12-24', '20:00')).head === 'Sell the SPY shares at the Mon, 12/28 open');
t('after the exit open it says sold', P(s3, et('2026-12-28', '10:00')).short === 'sold, result due');
t('a close not read yet is said plainly', P(s1, et('2026-12-24', '09:00')).stale === true && P(s1, et('2026-12-23', '12:00')).stale === false);

const bt = JSON.parse(fs.readFileSync(__dirname + '/data/share-pick-backtest.json', 'utf8'));
[s0, s1, s2, s3, s4].forEach((s, i) => { const h = U.html(s, bt, et('2026-12-28', '20:00')); t('page paints cleanly ' + i, !/undefined|NaN|null/.test(h) && /Paper only, and not proven/.test(h) && /No stop/.test(h)); });
t('missing files say so', /not available/.test(U.html(null, null, Date.now())) && /not available/.test(U.strip(null, Date.now())));
const real = JSON.parse(fs.readFileSync(__dirname + '/data/snap/share-pick.json', 'utf8'));
t('real record is sane and starts Dec 21 or later', real.startedOn >= '2026-12-21' && real.trades.every(x => x.signalDay >= real.startedOn));
const page = fs.readFileSync(__dirname + '/ta-pick.html', 'utf8'), wf = fs.readFileSync(__dirname + '/.github/workflows/snapshots.yml', 'utf8');
t('page and workflow are wired', /id="shareRule"/.test(page) && /js\/share-pick\.js/.test(page) && /_share_pick\.js \/tmp\/ta-bars\.json data\/snap\/share-pick\.json/.test(wf));
t('the grader never writes the option record', !/ta-pick\.json'/.test(fs.readFileSync(__dirname + '/_share_pick.js', 'utf8')));
console.log('share pick: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
