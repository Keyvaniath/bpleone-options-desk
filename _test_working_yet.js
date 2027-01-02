// Is it working yet? (12/27): graded out of 30 per rule, coin flip from each play's other side, honest verdicts.
const assert = require('assert'); const fs = require('fs');
const W = require('./js/working-yet.js'), PP = require('./js/pick-plan.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const bars = {}; fs.readdirSync('data/snap/ta').forEach(f => { bars[f.replace('.json', '')] = J('data/snap/ta/' + f).bars; });
const pick = J('data/snap/ta-pick.json'), rec = J('data/snap/play-record.json'), share = J('data/snap/share-pick.json');
const bt = { ta: J('data/ta-backtest.json'), play: J('data/play-backtest.json'), share: J('data/share-pick-backtest.json') };
// the replay reproduces the record exactly on the rule's own side
pick.picks.filter(p => p.status === 'done').forEach(p => { const g = W.gradePick(p, pick.plan[p.sym], bars[p.sym], p.side); ok(g && g.usd === p.usdPerContract && g.how === p.how && g.day === p.exitDay, 'daily pick replay matches the record: ' + p.sym + ' ' + p.entryDay); });
// coin maths
const c1 = W.coin([[-340, -31]], -340); ok(c1.mean === -186 || c1.mean === -185, 'coin mean is the average of both sides'); ok(c1.atLeast === 1, 'with the worse side picked, every coin outcome did at least as well');
const c3 = W.coin([[100, -50], [100, -50], [100, -50]], 300); ok(c3.atLeast === 0.13 && c3.mean === 75, 'three wins of 100 vs other side -50: coin does as well 1 time in 8');
const many = Array.from({ length: 40 }, () => [100, -100]); const cN = W.coin(many, 4000); ok(!cN.exact && cN.mean === 0 && cN.lo < 0 && cN.hi > 0 && cN.atLeast < 0.001, 'normal approximation past 16 plays');
// verdicts
ok(W.verdict(0, 0, null).label === 'Too early to tell', 'nothing graded');
ok(W.verdict(1, -340, c1).label === 'Too early to tell' && /1 of 30/.test(W.verdict(1, -340, c1).line), 'one graded: too early');
ok(W.verdict(29, 5000, { lo: -100, hi: 100, atLeast: 0 }).label === 'Too early to tell', 'under 30 is always too early, however good');
ok(W.verdict(30, -10, { lo: -100, hi: 100, atLeast: 0.6 }).label === 'Losing', 'down after 30: losing');
ok(W.verdict(30, 50, { lo: -100, hi: 100, atLeast: 0.3 }).label === 'Could be luck', 'up but coin often as good: could be luck');
ok(W.verdict(30, 500, { lo: -100, hi: 100, atLeast: 0.01 }).label === 'Holding up so far' && /found no edge/.test(W.verdict(30, 500, { lo: -100, hi: 100, atLeast: 0.01 }).line), 'clearly ahead: holding up, still no edge claimed');
// today's data: one graded daily pick, no plays, no share trades
const M = W.model({ pick, rec, share, bars, bt, PP });
ok(M.rules.length === 3 && M.rules.map(r => r.key).join() === 'pick,plays,share', 'three rules, kept separate');
const R = Object.fromEntries(M.rules.map(r => [r.key, r]));
ok(R.pick.n === 1 && R.pick.losses === 1 && R.pick.total === -340 && R.pick.coin && R.pick.coin.n === 1, 'daily pick: 1 graded, lost $340, coin computed');
ok(R.plays.n === rec.plays.filter(p => p.status === 'done').length && (!R.plays.open || (R.plays.nextEnd && R.plays.lastEnd)), 'plays: graded count matches the record, last days known while any run');
ok(!R.plays.coin || R.plays.coin.actual === rec.plays.filter(p => p.status === 'done').reduce((a, p) => a + (R.plays.rows.find(r => r.sym === p.sym && r.exitDay === p.exitDay && r.other) ? p.paper : 0), 0), 'coin compares only the plays whose other side has finished');
ok(/no better than random/.test(R.plays.bt) && /same as a coin flip/.test(R.pick.bt) && /simply holding/.test(R.share.bt), 'back-test findings for each rule');
const el = { innerHTML: '' }; W.render(el, M); const h = el.innerHTML;
ok(/Too early to tell, for all three rules\. The most graded so far is \d+ of 30/.test(h) || M.most >= 30, 'headline reads well');
ok(/not a sign to use real money/.test(h) && !/ready for real money|time to use real money|start trading real/i.test(h), 'never suggests 30 means real money');
ok(/Picking the other side on the same days/.test(h) && /fills in by itself/.test(h), 'one-play wording and fills in as plays finish');
ok(/How this is worked out/.test(h) && /5th to 95th percentile/.test(h), 'method and ranges underneath');
// plays fill in by themselves: a synthetic finished play graded on both sides
const bars2 = [{ d: '2027-01-04', o: 100, h: 101, l: 99, c: 100.5 }, { d: '2027-01-05', o: 100.5, h: 104, l: 100, c: 103.5 }];
const play = { sym: 'X', side: 'call', status: 'done', entryDay: '2027-01-04', entry: 100, atr: 2, iv: 0.3, strike: 100, exitDay: '2027-01-05', exitPx: 103, how: 'target' };
const mine = W.gradePlay(play, bars2, 'call'), other = W.gradePlay(play, bars2, 'put');
ok(mine.how === 'target' && mine.exit === 103 && mine.usd > 0 && other.how === 'stop' && other.exit === 102 && other.usd < 0, 'play replay: target for the call, stop for the put');
play.paper = mine.usd;
const M2 = W.model({ pick: { picks: [], plan: {} }, rec: { plays: [play] }, share: { trades: [] }, bars: { X: bars2 }, bt: {}, PP });
ok(M2.rules[1].n === 1 && M2.rules[1].wins === 1 && M2.rules[1].coin && M2.rules[1].coin.mean === Math.round((mine.usd + other.usd) / 2), 'a finished play is counted and compared on its own');

// 1/1/27 fix: the coin is compared with the rule's total on the same results only
const cr = W.coin([[100, -50], [-200, 80]], 100 - 200); ok(cr.actual === -100 && cr.n === 2, 'coin carries the paired total');
const M3 = W.model({ pick: { picks: [], plan: {} }, rec: { plays: [play, Object.assign({}, play, { sym: 'Y', exitDay: '2027-01-05', paper: -999 })] }, share: { trades: [] }, bars: { X: bars2 }, bt: {}, PP });
ok(M3.rules[1].n === 2 && M3.rules[1].coin.n === 1 && M3.rules[1].coin.actual === play.paper, 'a play whose other side cannot be graded yet stays out of the coin comparison');
const el3 = { innerHTML: '' }; W.render(el3, M3); ok(/On the 1 of these 2 whose other side has also finished/.test(el3.innerHTML), 'page says when the coin covers fewer results');
// page wiring
const page = fs.readFileSync('working.html', 'utf8');
ok(/buildNav\('ta-pick'\)/.test(page) && /js\/working-yet\.js/.test(page) && /data\/play-backtest\.json/.test(page), 'page wiring');
ok(/'working\.html', 'Working yet\?'/.test(fs.readFileSync('js/app.js', 'utf8')) && /href="working\.html"/.test(fs.readFileSync('ta-pick.html', 'utf8')), 'Plays tab and a link from the Daily pick record');
console.log('working yet: ' + n + ' checks passed');
