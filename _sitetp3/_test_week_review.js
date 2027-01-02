// Week in review (12/27): picks the latest finished week, leaves out holiday rows, adds up the week right.
const assert = require('assert'); const PP = require('./js/pick-plan.js'); const W = require('./js/week-review.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const bar = (d, c) => ({ d, o: c, h: c + 1, l: c - 1, c, s50: 100 });
const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'];
const ta = { SPY: days.map((d, i) => bar(d, 100 + i)), QQQ: days.map((d, i) => bar(d, 200 - i)) };
ta.SPY[9].c = 999; ta.SPY[9].h = 1000;   // a Christmas Day snapshot row must not count
// week choice
ok(W.pickWeek('2026-12-24', PP).mon === '2026-12-21', 'Thursday before Christmas ends the week (next session is Monday)');
ok(W.pickWeek('2026-12-23', PP).mon === '2026-12-14', 'mid-week: the last finished week is shown');
ok(W.pickWeek('2026-12-18', PP).mon === '2026-12-14', 'Friday close finishes its own week');
ok(W.pickWeek('2026-12-24', PP, '2026-12-16').mon === '2026-12-14', 'a picked day opens its week');
ok(W.pickWeek('2026-12-24', PP).days.length === 4, 'Christmas week has 4 trading days');
const pick = { plan: { SPY: { dteCal: 7, ivMult: 0.9, cost: 0.03 } }, summary: { all: { n: 1, wins: 0, losses: 1, totalUsd: -340 } },
  picks: [{ day: '2026-12-18', sym: 'SPY', side: 'put', status: 'done', atr: 13.66, vol: 17.39, reasons: [], entryDay: '2026-12-21', entry: 731.34, stop: 745, target: 710.85, strike: 731, exitDay: '2026-12-23', exit: 734.44, how: 'time', optPct: -55.2, estPremIn: 6.15, estPremOut: 2.94, usdPerContract: -340 }] };
const rec = { plays: [{ sym: 'AMD', side: 'call', entryDay: '2026-12-22', entry: 479.3, stop: 443.83, target: 532.51, atr: 35.47, iv: 0.582, strike: 480, status: 'done', exitDay: '2026-12-24', exitPx: 532.51, how: 'target', optIn: 21, optOut: 56.5, optPct: 166, paper: 3487 },
  { sym: 'DIA', side: 'put', entryDay: '2026-12-23', status: 'open' }, { sym: 'OLD', side: 'call', entryDay: '2026-12-15', status: 'done', exitDay: '2026-12-17', optIn: 2, optOut: 1, exitPx: 1, entry: 2, how: 'stop', optPct: -50, paper: -100, iv: 0.3, strike: 2, atr: 0.1, stop: 1, target: 3 }] };
const em = { startedOn: '2026-12-21', minN: 20, done: { SPY: [
  { sym: 'SPY', day: '2026-12-21', exp: '2026-12-22', inside: false, used: 1.4 }, { sym: 'SPY', day: '2026-12-22', exp: '2026-12-23', inside: true, used: 0.6 },
  { sym: 'SPY', day: '2026-12-25', exp: '2026-12-24', inside: true, used: 0.1 }] } };
const M = W.model({ ta, names: { SPY: 'S&P' }, pick, rec, em, lastDay: '2026-12-24', PP });
ok(M.spy && M.spy.from === 104 && M.spy.to === 108 && M.spy.pct === 3.85, 'SPY week: Friday Dec 18 close to the Dec 24 close, Christmas row left out');
ok(M.spy.hi === 109, 'week range stops at the last session');
ok(M.qqq.pct < 0 && M.up === 1, 'QQQ fell; one name up');
ok(M.closed.length === 2 && M.closedUsd === -340 + M.closed.filter(x => x.sym === 'AMD')[0].usd, 'SPY pick and AMD play closed this week; last week\u2019s play left out');
ok(M.opened.join() === 'AMD,DIA' && M.stillOpen.join() === 'DIA', 'started and still-running plays');
ok(M.em.n === 2 && M.em.inside === 1 && M.em.used === 1, 'the Christmas Day priced move is left out of the grading');
ok(/^AMD/.test(M.lesson), 'the lesson comes from the biggest paper result');
const P = W.plain(M).map(x => x.k + ': ' + x.t).join('\n');
ok(/SPY rose 3\.[89]%/.test(P) && /QQQ fell/.test(P), 'market in plain words');
ok(/far too few to judge/.test(P) && /waits for 30/.test(P), 'says plainly the pick record is too short');
ok(/1 of 2 daily moves/.test(P) && /only a few days graded/.test(P), 'priced-move line warns about small samples');
// an older week before the record started
const O = W.model({ ta, names: {}, pick, rec, em, lastDay: '2026-12-24', PP, ask: '2026-12-14' });
ok(O.closed.length === 1 && O.em.n === 0 && O.recordStart === '2026-12-21', 'older week: only its own play, no grading');
const el = { innerHTML: '' }; W.render(el, O); ok(/started on/.test(el.innerHTML) && /Week after/.test(el.innerHTML), 'older week notes the record start and links forward');
W.render(el, M); const h = el.innerHTML;
ok(/Week of Dec 21 to Dec 24 \(4 trading days\)/.test(h) && /Lesson of the week/.test(h), 'header and lesson');
ok(!/Week after/.test(h) && /Week before/.test(h), 'latest week links back only');
ok(/Paper practice only/.test(h) && /Not advice/.test(h) && /never places a trade/.test(h), 'practice wording');
ok(/Every name/.test(h) && /Paper plays closed \(2\)/.test(h) && /Moves vs priced, by name/.test(h), 'full tables underneath');
const S = W.shareSpec(M); ok(S.url === 'https://options.bpleone.com/week.html#2026-12-21' && /not advice/.test(S.text) && S.bars.every(b => b.d !== '2026-12-25'), 'share card: week link, no holiday bar');
const P2 = W.plain(O).map(x => x.t).join('\n'); ok(/signal on Fri, Dec 18, played out the week after/.test(P2), 'a Friday signal is told as playing out the next week');
ok(/still running/.test(W.plain(M)[1].t), 'still-running count');
console.log('week review: ' + n + ' checks passed');
