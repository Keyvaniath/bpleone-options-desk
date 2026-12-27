// Daily chart drill (12/26): same rounds for everyone each day, fair questions, rules match the lessons, progress and streak.
const assert = require('assert'); const D = require('./js/drill.js'), fs = require('fs');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
// synthetic bars: 140 days, a steady uptrend then a dip
function bars(sym, drift) { const out = []; let c = 100; for (let i = 0; i < 140; i++) { c *= 1 + drift + 0.01 * Math.sin(i / 3); const o = c * 0.995; out.push({ d: new Date(Date.UTC(2026, 5, 1) + i * 864e5).toISOString().slice(0, 10), o, h: Math.max(o, c) * 1.01, l: Math.min(o, c) * 0.99, c, e20: c * (drift > 0 ? 0.97 : 1.03), s50: c * (drift > 0 ? 0.94 : 1.06), s200: c * (drift > 0 ? 0.9 : 1.1), rsi: 50 + 30 * Math.sin(i / 5), macd: Math.sin(i / 4), sig: Math.sin((i - 3) / 4) }); } return out; }
const data = { UP: bars('UP', 0.003), DN: bars('DN', -0.003), FL: bars('FL', 0.0005).map((b, i) => Object.assign(b, { s50: b.c * (i % 2 ? 1.02 : 0.98) })) };
const a = D.rounds('2026-12-26', data), b = D.rounds('2026-12-26', data), c = D.rounds('2026-12-27', data);
ok(a.length === 5 && JSON.stringify(a.map(q => q.sym + q.i)) === JSON.stringify(b.map(q => q.sym + q.i)), 'same five charts for everyone on one day');
ok(JSON.stringify(a.map(q => q.sym + q.i)) !== JSON.stringify(c.map(q => q.sym + q.i)), 'a new set the next day');
ok(new Set(a.map(q => q.type)).size === 5, 'one of each skill a day');
ok(a.every(q => q.bars.length === 60 && q.after.length === 10), '60 days shown, next 10 held back');
ok(a.every(q => q.answer >= 0 && q.answer < q.choices.length), 'every round has an answer among its choices');
const up = data.UP, i = 100;
ok(D.question('trend', up, i, Math.random).answer === 0, 'stacked price>20>50>200 is an uptrend (lesson 2)');
ok(D.question('trend', data.DN, i, Math.random).answer === 1, 'reverse stack is a downtrend');
const rq = D.question('rsi', [Object.assign({}, up[i], { rsi: 50.5 })].concat([]), 0, Math.random);
ok(rq === null, 'RSI within 2 of a line is skipped as too close to call');
const st = D.question('stop', up, i, () => 0.3); const A = st.atr;
ok(Math.abs(parseFloat(st.choices[st.answer].slice(1)) - (up[i].c - A)) < 0.01, 'the right stop is one ATR below the close (lesson 8)');
// progress
const mem = { m: {}, getItem(k) { return this.m[k] || null; }, setItem(k, v) { this.m[k] = v; } };
let P = D.loadP(mem); ok(P.v === 1 && !Object.keys(P.days).length, 'fresh progress');
['2026-12-24', '2026-12-25', '2026-12-26'].forEach((d, k) => { for (let r = 0; r < 5; r++) P = D.record(P, d, D.TYPES[r], r < 3 + (k === 2 ? 2 : 0), true); });
D.saveP(P, mem); P = D.loadP(mem);
const S = D.stats(P, '2026-12-26');
ok(S.streak === 3, 'three days in a row');
ok(S.today.score === 5 && Math.round(S.week * 100) === 73, 'today 5 of 5; 11 of 15 this week');
ok(S.skills.find(s => s.type === 'stop').acc === 1 / 3, 'accuracy by skill');
ok(D.stats(P, '2026-12-27').streak === 3, 'streak holds until today is played');
ok(D.stats(P, '2026-12-28').streak === 0, 'a missed day resets the streak');
P = D.record(P, '2026-12-26', 'trend', false, false); ok(D.loadP(mem).days['2026-12-26'].done === 5 && P.days['2026-12-26'].done === 5, 'extra practice counts toward skills, not the daily score');
// real data, if present
if (fs.existsSync('data/snap/ta/SPY.json')) { const real = {}; fs.readdirSync('data/snap/ta').forEach(f => { const j = JSON.parse(fs.readFileSync('data/snap/ta/' + f)); real[j.sym] = j.bars; }); ok(D.rounds('2026-12-26', real).length === 5, 'five rounds from the real files'); }
// chart svg
ok(/<svg/.test(D.chart(a[0], 360, true)) && /dr-next/.test(D.chart(a[0], 360, true)), 'chart draws, with the next days shaded on reveal');
console.log('drill: ' + n + ' checks passed');
