// node _test_ta_live.js - the live read: today's delayed price against the last close's levels, plus the watch list.
const L = require('./js/ta-live.js');
const T = require('./_ta_tracker.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
// session (ET): Mon 2026-12-21
ok(L.session(Date.parse('2026-12-21T15:00:00Z')) === 'open', '10:00 ET Monday is open');
ok(L.session(Date.parse('2026-12-21T13:00:00Z')) === 'pre', '8:00 ET is before the open');
ok(L.session(Date.parse('2026-12-21T21:30:00Z')) === 'after', '16:30 ET is after the close');
ok(L.session(Date.parse('2026-12-19T16:00:00Z')) === 'closed', 'Saturday is closed');
const r = { close: 100, atr: 2, levels: { e20: 99, s50: 98, s200: 101, hi20: 102, lo20: 95, hi52: 110, lo52: 80 } };
let x = L.read(r, { last: 100.5, prevClose: 100 }, Date.parse('2026-12-21T15:00:00Z'));
ok(x && x.inNormalRange === true && x.flips.length === 0, 'small move: normal range, nothing crossed');
ok(/below the 200-day average \(\$101\.00\) and above the 20-day average \(\$99\.00\)/.test(x.lines[0]), 'says where it sits vs the 200-day and 20-day');
x = L.read(r, { last: 103, prevClose: 100 }, Date.parse('2026-12-21T15:00:00Z'));
ok(x.inNormalRange === false && /real push up/.test(x.lines[1]), 'a 3% move is bigger than a normal 2% day');
ok(x.flips.length === 2 && x.flips.some(f => f.kind === 's200' && f.up) && x.flips.some(f => f.kind === 'hi20' && /breakout/.test(f.text)), 'crossing the 200-day and the 20-day high both show');
x = L.read(r, { last: 94, prevClose: 100 }, Date.parse('2026-12-21T15:00:00Z'));
ok(x.flips.some(f => f.kind === 'lo20' && !f.up && /breakdown/.test(f.text)) && x.flips.some(f => f.kind === 'e20'), 'falling through the 20-day low and average shows');
ok(L.read({ close: 100 }, { last: 101 }, Date.now()) === null, 'an older read without levels shows nothing rather than guessing');
// watch list
const w = T.watchList({ c: 100, ema20: 99, sma50: 97, sma200: 101.5, atr: 1.5, rsi: 66, hi20: 102, lo20: 95, hi52: 130, lo52: 80, macdFresh: true, mUp: true });
ok(w[0].kind === 'e20' && /turn the short-term read to sellers/.test(w[0].text), 'nearest level first (20-day average, 1% below)');
ok(w.some(i => i.kind === 's200' && /back with buyers/.test(i.text)) && !w.some(i => i.kind === 'hi52'), '200-day listed; a 52-week high 30% away is not');
ok(w.some(i => i.kind === 'rsi' && /close to 70/.test(i.text)) && w.some(i => i.kind === 'macd'), 'RSI near 70 and a fresh MACD cross are flagged');
const rng = w.find(i => i.kind === 'range');
ok(rng && rng.lo === 98.5 && rng.hi === 101.5, 'a normal day = close plus or minus one ATR');
console.log('ta live: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
