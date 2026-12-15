// GEX Pro and the options chain page must never show live.js's placeholder seed quotes as today's numbers.
'use strict';
const fs = require('fs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const g = fs.readFileSync('gex-pro.html', 'utf8');
const src = g.match(/function dayChange\(live, snap, sym\) \{[\s\S]*?\n\}/);
ok(!!src, 'gex-pro has dayChange');
const dayChange = new Function('return ' + src[0])();

const seed = { symbol: 'SPY', last: 619.40, prevClose: 615.12, change: 4.28, changePct: 0.6958, priceSource: 'stale-seed' };
const snap = { quotes: { SPY: { last: 688.57, prevClose: 697.43, changePct: -1.2703773523975763 } } };
ok(dayChange(seed, snap, 'SPY') === snap.quotes.SPY, 'seed quote is skipped for the snapshot quote');
ok(dayChange(seed, snap, 'SPY').changePct.toFixed(2) === '-1.27', 'shows -1.27%, the 12/15 close');
ok(dayChange(seed, null, 'SPY') === null, 'seed and no snapshot: no change shown');
ok(dayChange(undefined, snap, 'VST') === null, 'name missing from both: no change shown');
const live = { last: 690, prevClose: 697.43, changePct: -1.065, priceSource: 'finnhub' };
ok(dayChange(live, snap, 'SPY') === live, 'a real live quote wins');
ok(dayChange({ last: 690, changePct: -1 }, snap, 'SPY') === snap.quotes.SPY, 'a quote with no source is not trusted');
ok(/QSNAP\] = await Promise\.all\(\[OptionsSnap\.flow\(\),\s*fetch\('data\/snap\/quotes\.json/.test(g), 'gex-pro loads the quote snapshot with the chain');

const c = fs.readFileSync('options-chain.html', 'utf8');
ok(/function getSpot\(\) \{[\s\S]*?q\.priceSource !== 'stale-seed'/.test(c), 'options chain getSpot skips the seed');

// The seed itself is still flagged in live.js, which is what both checks rely on.
ok(/q\.priceSource = 'stale-seed';/.test(fs.readFileSync('js/live.js', 'utf8')), 'live.js marks every seed quote stale-seed');
console.log(`seed quotes: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
