// "Share this" (12/26): every shared view carries the data date, a link to that exact view, and practice-only wording; nothing about the person.
const assert = require('assert'); const S = require('./js/share.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const bars = Array.from({ length: 120 }, (_, i) => ({ d: '2026-08-' + i, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i, e20: 98 + i, s50: 95 + i, rsi: 55 }));
const r = S.chartRead({ sym: 'SPY', bars, read: { headline: 'Uptrend, pushing higher', tone: 'up', day: '2026-12-24', close: 740.23, checklist: { ticks: 4 } } });
ok(r.url === 'https://options.bpleone.com/index.html?sym=SPY', 'chart read links the Today page for that name');
ok(/Thu, Dec 24, 2026 close/.test(r.asOf) && r.bars.length === 90, 'dated; last 90 days drawn');
ok(/practice only, not advice/i.test(r.text) && /4 of 4 chart checks/.test(r.lines[0]), 'text says practice only');
const p = S.play({ sym: 'DIA', call: false, side: 'put', movePct: -1.33, entry: 497.93, px: 504.53, dayN: 3, lastDay: '2026-12-29', toTgt: 3.6, toStop: 0.2, stop: 505.64, target: 486.37, pos: 0.06, posEntry: 0.4, pxDay: '2026-12-24' }, '2026-12-24');
ok(p.url === 'https://options.bpleone.com/open-plays.html#play-DIA', 'play links its card on the board');
ok(/DIA put \(paper play\): −1.3%/.test(p.title) && /stop \$505.64/.test(p.text) && /practice only/.test(p.text), 'play title and text');
const v = S.volRow({ sym: 'MSTR', movePct: 8.66, weekExp: '2026-12-31', lo: 60.19, hi: 71.61, straddle: 5.71, iv30: 87.6, term: -2.2, skew: 1.5, ivRv: 0.83, spot: 65.9, day: '2026-12-24' });
ok(v.url === 'https://options.bpleone.com/vol-sheet.html#MSTR' && /±8.66% by Thu, Dec 31/.test(v.title) && /Dec 24, 2026 session/.test(v.asOf), 'sheet row links its row, dated');
const all = JSON.stringify([r, p, v]);
ok(!/@|brandon/i.test(all.replace(/options\.bpleone\.com/g, "")), 'nothing about the person sharing');
ok(/Share/.test(S.button('Share x')) && /aria-label="Share x"/.test(S.button('Share x')), 'button is labelled');
console.log('share: ' + n + ' checks passed');
