// Replay a month (12/27): chained day files never carry the future or the name; game maths; one lesson; browser-only results.
const assert = require('assert'); const fs = require('fs');
const R = require('./js/replay.js'), B = require('./_replay_build.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const D = 'data/replay/', J = f => JSON.parse(fs.readFileSync(D + f + '.json', 'utf8'));
const idx = JSON.parse(fs.readFileSync(D + 'index.json', 'utf8'));
ok(idx.start.length >= 20 && idx.days === 21 && Object.keys(idx).sort().join() === 'days,start,v', 'index lists only start files');
let chains = 0;
idx.start.forEach(t => {
  let f = J(t), k = 1, txt = JSON.stringify(f);
  ok(f.hist && f.hist.length === B.HIST && f.day.n === 1 && f.day.c === 100, 'start file: history and day 1 at $100');
  while (true) {
    txt = JSON.stringify(f);
    if (!(!/\d{4}-\d{2}-\d{2}/.test(txt) && !/"sym"|"name"|"reveal"|"d":/.test(txt))) throw new Error('day file holds a date or a name: ' + t);
    if (k > 1 && f.hist) throw new Error('history only in the first file');
    if (!f.next) break;
    const nx = J(f.next); if (nx.day.n !== k + 1) throw new Error('days chain in order'); f = nx; k++;
  }
  if (k !== 21 || !f.end) throw new Error('21 days, then a reveal file');
  const rv = J(f.end).reveal; if (!(rv && rv.sym && rv.name && /^\d{4}-\d{2}-\d{2}$/.test(rv.from) && rv.realFirst > 0)) throw new Error('reveal file has the name and dates');
  chains++;
});
ok(chains === idx.start.length, 'every chain: no dates or names before the reveal, one day per file');
// the builder's per-day numbers use that day and earlier only
const bars = Array.from({ length: 40 }, (_, i) => ({ d: '2026-01-' + String(i + 1).padStart(2, '0'), o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i }));
const a1 = B.atrAt(bars, 20), v1 = B.volAt(bars, 20); bars.slice(21).forEach(b => { b.h += 50; b.l -= 50; });
ok(B.atrAt(bars, 20) === a1 && B.volAt(bars, 20) === v1, 'ATR and volatility on a day ignore later days');
// game maths on a synthetic month
const day = (n, c, x) => Object.assign({ n, o: c, h: c + 1, l: c - 1, c, e20: 100, atr: 2, iv: 0.3, cal: 1 }, x || {});
let g = R.start({ hist: [{ o: 99, h: 100, l: 98, c: 99, e20: 99 }], day: day(1, 100), of: 21, next: 'x' });
ok(R.buy(g, 'call', 2, 1) === null && g.pos.K === 100 && Math.abs(g.pos.paid - R.bs(100, 100, 7 / 365, 0.3, true) * 200) < 1 && Math.abs(g.cash - (10000 - g.pos.paid)) < 0.01, 'buy two calls at the estimate');
ok(/Sell what you hold first/.test(R.buy(g, 'put', 1, 1)), 'one position at a time');
ok(g.pos.stop === 98 && g.pos.target === 103, 'stop one ATR, target 1.5 ATR, as the site rules');
R.advance(g, { day: day(2, 97.5, { l: 97 }), next: 'y' }); ok(g.pos.pastStop, 'a day through the stop while holding is marked');
for (let i = 3; i <= 8; i++) R.advance(g, { day: day(i, 97), next: 'z' });
ok(!g.pos && g.trades[0].why === 'expired' && g.trades[0].soldN === 8, 'option settles at expiry (7 calendar days)');
R.finish(g, { sym: 'TEST', name: 'Test', from: '2026-01-01', to: '2026-01-29', realFirst: 50, realLast: 48.5 });
ok(g.done && g.result.pnl < 0 && g.result.holdPct === -3 && g.result.hold === -300, 'result and holding the stock');
ok(g.lesson.key === 'stop' && /learn\.html#l8/.test(g.lesson.href), 'lesson: holding past the stop, linked to lesson 8');
// chasing: big up day then call, then fade
g = R.start({ hist: [{ o: 95, h: 96, l: 94, c: 95, e20: 94 }], day: day(1, 100), of: 21, next: 'x' });
R.buy(g, 'call', 1, 1); ok(g.pos.chased, 'buying right after a 2.5-ATR day is chasing'); R.advance(g, { day: day(2, 99.6, { l: 99.2 }) }); R.sell(g);
R.finish(g); ok(g.lesson.key === 'chase', 'lesson: chasing a move');
// time decay: flat stock, two weeks of holding
g = R.start({ hist: [{ o: 100, h: 101, l: 99, c: 100, e20: 99 }], day: day(1, 100), of: 21, next: 'x' });
R.buy(g, 'call', 1, 2); for (let i = 2; i <= 6; i++) R.advance(g, { day: day(i, 100.3) }); R.sell(g); R.finish(g);
ok(g.lesson.key === 'time' && g.trades[0].parts.time < 0, 'lesson: time decay when the stock barely moved');
// no trades
g = R.start({ hist: [], day: day(1, 100), of: 21 }); R.advance(g, { day: day(2, 104) }); R.finish(g); ok(g.lesson.key === 'wait' && g.result.pnl === 0 && g.result.hold === 400, 'lesson: stayed out');
// rows for traders
g = R.start({ hist: [], day: day(1, 100), of: 21 }); R.buy(g, 'put', 1, 1); R.advance(g, { day: day(2, 99) }); R.sell(g); R.finish(g);
const rows = R.rows(g); ok(rows[0].delta < 0 && rows[0].theta < 0 && rows[1].v > 0 && rows[1].pl != null, 'day-by-day value, delta and time cost');
const el = R.end(g); ok(/estimates/.test(el) && /One replay proves nothing/.test(el) && /Day by day/.test(el), 'end screen warnings and details');
// browser-only results, unseen replays first
const mem = { s: {}, getItem(k) { return this.s[k] || null; }, setItem(k, v) { this.s[k] = v; } };
let saved = R.load(mem); R.record(saved, idx.start[0], g); R.save(saved, mem); saved = R.load(mem);
ok(saved.played.length === 1 && R.summary(saved).n === 1, 'results kept in this browser');
ok(R.pickStart(idx, saved, 0) !== idx.start[0], 'an unseen month comes next');
// page: fetches only the index, the start file and the files each day names
const page = fs.readFileSync('month-replay.html', 'utf8');
const fetches = [...page.matchAll(/get\('data\/replay\/' \+ ([a-z.]+)/g)].map(m => m[1]).sort().join();
// f.end/f.next/id walk a past daily to its answer (Replay of the day, only after that day); rec.end opens a finished daily's answer
ok(fetches === 'f.end,f.next,g.end,g.next,id,id,rec.end' && /data\/replay\/index\.json/.test(page) && !/data\/snap\/ta\//.test(page), 'page loads one day at a time, never the full history');
ok(/buildNav\('practice'\)/.test(page) && /href="month-replay\.html"/.test(fs.readFileSync('practice.html', 'utf8')), 'page wiring and a card on Practice');
ok(/proves nothing/.test(page) && /estimates/.test(page), 'page says estimates and proves nothing');
console.log('replay: ' + n + ' checks passed');
