// Ticker Focus options card: every number comes from the desk's published snapshot files.
'use strict';
const fs = require('fs');
const T = require('./js/ticker-options.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, t) => Math.abs(a - b) <= (t || 1e-9);

const flow = {
  updatedAt: 1797369994150, basket: ['SPY', 'NVDA', 'MU'],
  detail: {
    NVDA: { source: 'yahoo', oiSource: 'nasdaq', spot: 119.22, front: '2026-12-16', frontDte: 1, expMove: 3.69, expMovePct: 3.1, frontIV: 0.516, iv30: 0.613, maxPain: 128, pcOI: 0.4,
      gex: { total: -262706342, callWall: 129, putWall: 120, flip: 128.43 } },
    MU: { source: 'yahoo', spot: 743.26, front: '2026-12-18', frontDte: 3, expMove: 60, expMovePct: 8.1, iv30: 0.9, frontIV: 1.2, maxPain: 720, pcOI: 0.9, gex: { total: 5e7, callWall: 800, putWall: 700, flip: null } }
  },
  flows: [
    { sym: 'NVDA', callVol: 1605958, putVol: 932803, callDollar: 225293123, putDollar: 272618507, pcVol: 0.58, unusual: 214 },
    { sym: 'MU', callVol: 100, putVol: 50, callDollar: 30e6, putDollar: 10e6, pcVol: 0.5, unusual: 3 }
  ],
  unusualContracts: [
    { sym: 'SPY', t: 'P', k: 695, exp: '2026-12-15', dte: 0, vol: 519049, oi: 4973, prem: 260822123, otm: -0.9 },
    { sym: 'NVDA', t: 'P', k: 122, exp: '2026-12-16', dte: 1, vol: 61471, oi: 3729, prem: 21207495, otm: -2.3 },
    { sym: 'NVDA', t: 'P', k: 120, exp: '2026-12-16', dte: 1, vol: 111781, oi: 8500, prem: 24591820, otm: -0.7 },
    { sym: 'NVDA', t: 'C', k: 125, exp: '2026-12-18', dte: 3, vol: 10, oi: 10, prem: 0, otm: 4.8 }
  ]
};
const ivh = { minDays: 20, ranks: { NVDA: { iv: 0.607, days: 1, ready: false, rank: null, pct: null }, MU: { iv: 0.9, days: 25, ready: true, rank: 62.4, pct: 70.1 } } };
const ef = { ok: true, names: [{ sym: 'MU', date: '2026-12-17', timing: 'amc', impliedPct: 9.25, ratio: 1.57, lean: 'mixed' }] };

const v = T.build('nvda', flow, ivh, ef);
ok(v.ok && v.sym === 'NVDA', 'builds for a basket name, case-insensitive');
ok(v.move.dollars === 3.69 && near(v.move.lo, 115.53, 1e-6) && near(v.move.hi, 122.91, 1e-6), 'expected move range = spot ± straddle');
ok(v.iv.iv30 === 0.613 && v.iv.rank === null && v.iv.days === 1 && v.iv.minDays === 20, 'IV rank withheld until the history is ready');
ok(v.flow.total === 225293123 + 272618507, 'premium total is calls + puts');
ok(near(v.flow.net, -0.0950477577, 1e-9) && v.flow.lean === 'balanced', 'net -9.5% reads balanced (inside ±15%)');
ok(v.levels.regime === 'short' && v.levels.flip === 128.43 && v.levels.callWall === 129 && v.levels.putWall === 120, 'gamma levels copied from the snapshot');
ok(v.top.length === 2 && v.top[0].k === 120 && v.top[1].k === 122, 'biggest contracts: this name only, by premium, zero-premium rows dropped');
ok(v.earnings === null, 'no earnings row for NVDA');

const mu = T.build('MU', flow, ivh, ef);
ok(mu.flow.lean === 'calls', 'MU +50% net reads calls');
ok(mu.iv.rank === 62.4 && mu.iv.pct === 70.1, 'IV rank shown once ready');
ok(mu.earnings && mu.earnings.date === '2026-12-17' && mu.earnings.impliedPct === 9.25 && mu.earnings.lean === 'balanced', 'earnings row, mixed shown as balanced');
ok(mu.levels.flip === null && mu.top.length === 0, 'missing flip stays null; no contracts listed when none are in the top 100');

const f = T.build('F', flow, ivh, ef);
ok(!f.ok && f.reason === 'not-in-basket' && f.basket.length === 3, 'name outside the basket: no numbers, basket listed');
ok(T.build('NVDA', null).reason === 'no-data', 'no snapshot: no numbers');
ok(T.leanOf(0.15) === 'calls' && T.leanOf(-0.15) === 'puts' && T.leanOf(0.149) === 'balanced' && T.leanOf(null) === null, 'lean line matches Options Today');
ok(T.LEAN === require('./js/options-today.js').LEAN, 'same lean threshold as Options Today');

// Against the real published files: NVDA numbers match the snapshot exactly.
const real = JSON.parse(fs.readFileSync('data/snap/options-flow.json', 'utf8'));
for (const s of Object.keys(real.detail)) {
  const r = T.build(s, real, null, null);
  ok(r.ok && r.spot === real.detail[s].spot && (r.move ? r.move.dollars === real.detail[s].expMove : true), s + ' from the real snapshot');
}

// Wiring on Ticker Focus and the chain page.
const h = fs.readFileSync('ticker.html', 'utf8');
ok(/js\/options-snap\.js\?v=v248[\s\S]*js\/ticker-options\.js\?v=v248/.test(h), 'ticker.html loads options-snap.js then ticker-options.js');
ok(h.includes('id="optCard"') && /loadChart\(\);\nloadOptions\(\);/.test(h), 'options card is on the page and loads');
ok(/Informational, not advice/.test(h), 'card says informational, not advice');
ok(!/Math\.random/.test(h + fs.readFileSync('js/ticker-options.js', 'utf8')), 'no random numbers');
const c = fs.readFileSync('options-chain.html', 'utf8');
ok(/get\('sym'\)[\s\S]*await loadSymbol\(startSym\)/.test(c), 'options chain opens the ?sym= name');
ok(/OptionsSnap\.BASKET\.indexOf\(wantSym\) >= 0[^\n]*symSel\.add\(new Option\(wantSym, wantSym\)\)/.test(c), 'options chain adds a basket name missing from its picker');
console.log(`ticker options: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
