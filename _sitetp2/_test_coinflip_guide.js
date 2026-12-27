// "Does a trading rule beat a coin flip?" guide on Is it working yet? (12/27)
const fs = require('fs'), W = require('./js/working-yet.js'); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
ok(Math.abs(W.luck(10, 7) - 0.171875) < 1e-9, 'exact: 7 or more of 10 = 17.2%');
ok(Math.abs(W.luck(100, 60) - 0.028444) < 1e-5, 'exact: 60 or more of 100 = 2.8%');
ok(W.luck(10, 0) === 1 && W.luck(10, 11) === 0 && W.luck(0, 0) === null, 'edges');
ok(Math.abs(W.luck(20000, 10100) - 0.0786) < 0.003, 'large counts use the normal curve');
const rd = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const bt = { ta: rd('data/ta-backtest.json'), play: rd('data/play-backtest.json'), share: rd('data/share-pick-backtest.json') };
const G = W.guide(bt, { most: 1, need: 30 }), txt = G.pts.map(p => p.t + ' ' + p.s).join(' ');
ok(G.pts.length === 4, 'four plain points');
ok(/right 50% of 124 times/.test(txt) && /10,344 back-tested plays/.test(txt) && /24,035 plays/.test(txt) && /229 SPY trades/.test(txt), 'figures from the site\u2019s own back-test files');
ok(/1 of 30/.test(txt), 'live record count');
ok(G.dated.some(d => /daily pick back-test run/.test(d)) && G.dated.some(d => /play back-test run/.test(d)), 'figures dated');
ok(!/\b(buy|sell|should trade|recommend)\b/i.test(txt), 'no call to trade');
const h = fs.readFileSync('working.html', 'utf8');
ok(/id="wyGuide"/.test(h) && /renderGuide/.test(h) && /working-yet\.js\?v=2/.test(h), 'page draws the guide');
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
