// Replay of the day (12/27): same month for everyone from the Eastern date, no repeats within a run through the bank,
// today's answer hidden until tomorrow, a share card that never names the month, streak and results in this browser.
const assert = require('assert'); const fs = require('fs');
const D = require('./js/replay-daily.js'), R = require('./js/replay.js'), B = require('./_replay_build.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const idx = JSON.parse(fs.readFileSync('data/replay/index.json', 'utf8'));
// the bank: every non-overlapping month of every name
ok(JSON.stringify(B.windows(130)) === '[109,88,67,46]', 'four non-overlapping months per name from 130 sessions');
ok(idx.start.length >= 150 && new Set(idx.start).size === idx.start.length, 'bank has ' + idx.start.length + ' distinct months');
// day numbers and the Eastern date
ok(D.dayNum(D.EPOCH) === 1 && D.dayNum('2027-01-01') === 6, 'day numbers count from the first day');
for (let k = 1; k < 800; k += 37) ok(D.dayNum(D.dateOf(k)) === k, 'date and day number agree (' + k + ')');
ok(D.etDate(new Date('2026-12-28T04:30:00Z')) === '2026-12-27' && D.etDate(new Date('2026-12-28T05:30:00Z')) === '2026-12-28', 'the day turns over at midnight Eastern');
ok(D.etDate(new Date('2027-07-04T03:30:00Z')) === '2027-07-03', 'Eastern date in summer time too');
// everyone gets the same month, from the date alone
const L = idx.start.length;
ok(D.pick(idx, 12) === D.pick({ start: idx.start.slice().reverse() }, 12), 'same month whatever order the list arrives in');
const firstRun = new Set(); for (let k = 1; k <= L; k++) firstRun.add(D.pick(idx, k));
ok(firstRun.size === L, 'no month repeats until every month has been used');
const second = new Set(); for (let k = L + 1; k <= 2 * L; k++) second.add(D.pick(idx, k));
ok(second.size === L, 'the second run through is complete too, in another order');
ok(D.order(L, 0).join() !== D.order(L, 1).join(), 'each run through the bank is shuffled differently');
ok(D.pick(idx, 0) === null && D.pick({ start: [] }, 3) === null, 'no pick before day 1 or from an empty bank');
// streak and past results
const mem = () => { const m = {}; return { getItem: k => m[k] || null, setItem: (k, v) => { m[k] = v; } }; };
const st = mem(); let s = D.load(st);
ok(s.v === 1 && !Object.keys(s.days).length, 'empty to start');
[3, 5, 6, 7].forEach(k => { s.days[k] = { pnl: k === 6 ? 50 : -20, hold: 0, holdPct: 0, trades: 1 }; });
ok(D.streak(s, 7).current === 3 && D.streak(s, 8).current === 3 && D.streak(s, 9).current === 0, 'streak counts days in a row, up to today or yesterday');
ok(D.streak(s, 7).best === 3 && D.streak(s, 7).played === 4 && D.streak(s, 7).beatHold === 1, 'best streak, played, beat holding');
D.save(s, st); ok(JSON.stringify(D.load(st).days) === JSON.stringify(s.days), 'saved in this browser and read back');
const rec = D.recent(s, 7, 10); ok(rec[0].n === 7 && rec[0].answer === null && rec.length === 4 && rec[0].date === D.dateOf(7), 'past results, newest first, today without its answer');
// one game: strip of days in a trade, record, and the share card
const day = (k, c) => ({ n: k, o: c, h: c + 1, l: c - 1, c, e20: 100, atr: 2, iv: 0.3, cal: 1 });
let g = R.start({ hist: [{ o: 99, h: 100, l: 98, c: 99, e20: 99 }], day: day(1, 100), of: 21, next: 'a' });
R.advance(g, { day: day(2, 101), next: 'b' }); R.buy(g, 'call', 1, 2);
for (let k = 3; k <= 5; k++) R.advance(g, { day: day(k, 101 + k), next: 'c' });
R.sell(g);
for (let k = 6; k <= 21; k++) R.advance(g, { day: day(k, 100), next: k < 21 ? 'd' : null, end: k === 21 ? 'secretend' : null });
ok(D.strip(g) === '--ccc' + '-'.repeat(16), 'strip marks the days a call was held through');
R.finish(g, null);
s = D.load(mem()); s.live = { n: 9, id: 'x', g: {} }; D.record(s, 9, g);
ok(s.days[9].trades === 1 && s.days[9].end === 'secretend' && s.live === null && s.last.n === 9, 'record keeps the result and where the answer is, ends the game in progress');
const rv = { sym: 'ZZTOP', name: 'Zed Corp', from: '2026-07-01', to: '2026-07-30', realFirst: 50, realLast: 55 };
ok(D.remember(s, 9, rv).answers[9].holdPct === 10, 'yesterday\u2019s answer is remembered once opened');
const spec = D.shareSpec(9, s.days[9], 'https://options.bpleone.com/'), txt = JSON.stringify(spec);
ok(!/ZZTOP|Zed|2026-07|Jul/.test(txt) && !spec.bars && !spec.range && !spec.bar, 'share card: no name, dates or chart');
ok(spec.url === 'https://options.bpleone.com/month-replay.html?day=9' && spec.strip === s.days[9].strip && /\+\$|\u2212\$/.test(spec.title), 'share link opens the same daily; strip and result on the card');
ok(/Holding the stock/.test(spec.lines[0]) && /1 trade over 21/.test(spec.lines[1]) && /pretend money/.test(spec.foot) && /practice only/.test(spec.text), 'card says holding, trades, pretend money');
// today's end screen keeps the name hidden even if a reveal were present
const g2 = JSON.parse(JSON.stringify(g)); g2.reveal = rv;
ok(!/Zed|ZZTOP/.test(R.end(g2, { hide: true })) && /open tomorrow/.test(R.end(g2, { hide: true })) && /Zed/.test(R.end(g2)), 'today\u2019s end screen hides the name; other modes show it');
// the page: today's daily never fetches its answer, free play skips today's month, share and scripts wired
const P = fs.readFileSync('month-replay.html', 'utf8');
ok(/mode === 'daily'\) \{ Replay\.finish\(g, null\)/.test(P), 'today\u2019s daily finishes without loading the answer');
ok(/const skip = D\.pick\(idx, today\)/.test(P), 'any-month play never deals today\u2019s daily');
ok(/js\/replay-daily\.js/.test(P) && /js\/share\.js\?v=2/.test(P) && /css\/share\.css/.test(P) && /Share\.open\(D\.shareSpec\(N/.test(P), 'page loads the daily, the share button and its styles');
ok(/n >= 1 && n < today \? n : today/.test(P), 'a link to a later day plays today\u2019s; an older day plays that one');
const S = fs.readFileSync('js/share.js', 'utf8');
ok(/spec\.foot \|\| 'options\.bpleone\.com \\u00b7 prices about 15 minutes delayed/.test(S) && /spec\.strip/.test(S), 'share images keep their footer; the replay card draws the strip');
ok(/month-replay\.html\?day/.test(fs.readFileSync('practice.html', 'utf8')), 'Practice links to today\u2019s replay');
console.log('replay daily: ' + n + ' checks passed');
