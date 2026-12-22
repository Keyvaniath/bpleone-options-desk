// Scoreboard on Pick & Record (js/pick-score.js), with sample graded picks kept out of the real record.
global.PickPlan = require('./js/pick-plan.js');
const S = require('./js/pick-score.js');
const fs = require('fs');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const plan = { SPY: { stopAtr: 1, targetAtr: 1.5, maxHold: 3 }, QQQ: { stopAtr: null, targetAtr: null, maxHold: 1 } };
const sample = { plan, picks: [
  { day: '2026-12-01', sym: 'SPY', side: 'put', status: 'done', optPct: 62.4, usdPerContract: 371, how: 'target' },
  { day: '2026-12-04', sym: 'SPY', side: 'call', status: 'done', optPct: -48.1, usdPerContract: -290, how: 'stop' },
  { day: '2026-12-08', sym: 'QQQ', side: 'call', status: 'done', optPct: 0, usdPerContract: 0, how: 'time' },
  { day: '2026-12-18', sym: 'SPY', side: 'put', status: 'open' },
  { day: '2026-12-21', sym: 'QQQ', side: 'call', status: 'open' }] };
const sc = S.score(sample);
t('wins and losses (zero counts as a loss after costs)', sc.all.wins === 1 && sc.all.losses === 2 && sc.all.graded === 3 && sc.all.open === 2);
t('win rate', sc.all.winRate === 33 && sc.SPY.winRate === 50 && sc.QQQ.winRate === 0);
t('paper dollars per contract add up', sc.all.usd === 81 && sc.SPY.usd === 81 && sc.QQQ.usd === 0);
t('next grade is the earliest last day of an open pick', sc.next.day === '2026-12-22' && sc.next.sym === 'QQQ' && sc.next.canEndSooner === false);
t('still counting under 30 graded', sc.counting === true && sc.minGraded === 30);
const noUsd = S.score({ plan, picks: [{ day: '2026-12-01', sym: 'SPY', side: 'put', status: 'done', optPct: 10 }] });
t('a pick without dollars shows no total rather than a wrong one', noUsd.all.usd === null && noUsd.all.wins === 1);
const empty = S.score({ plan, picks: [] });
t('empty record', empty.all.graded === 0 && empty.all.usd === 0 && empty.next === null);
// The real record: today the Dec 18 SPY put is open and its last day is Wed Dec 23.
const st = JSON.parse(fs.readFileSync(__dirname + '/data/snap/ta-pick.json', 'utf8'));
const real = S.score(st);
t('real record reads and counts', real.all.graded + real.all.open === (st.picks || []).length);
t('the sample never touched the real file', !(st.picks || []).some(p => p.day === '2026-12-01' || p.day === '2026-12-04'));
console.log('pick score: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
