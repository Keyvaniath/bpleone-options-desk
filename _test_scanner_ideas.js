// node _test_scanner_ideas.js - capped-risk trade ideas for names priced for a bigger move than usual.
const fs = require('fs');
const E = require('./_earnings_flow.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const q = (type, strike, bid, ask, exp) => ({ type, strike, exp: exp || '2026-12-18', bid, ask, last: (bid + ask) / 2, iv: 0.8, oi: 100, volume: 10 });
const chain = { sym: 'XYZ', spot: 100, contracts: [
  q('C', 105, 4.0, 4.2), q('C', 110, 2.0, 2.2), q('C', 115, 0.9, 1.1), q('C', 120, 0.3, 0.5),
  q('P', 95, 3.8, 4.0), q('P', 90, 1.8, 2.0), q('P', 85, 0.7, 0.9), q('P', 80, 0.2, 0.4),
  q('C', 110, 5.0, 5.4, '2027-01-15')   // other expiry: ignored
] };
const row = { sym: 'XYZ', date: '2026-12-17', timing: 'amc', expiry: '2026-12-18', impliedPct: 10, ratio: 1.6, read: 'inline',
  pastMoves: [{ move: 3 }, { move: -5 }, { move: 12 }, { move: -20 }] };
const i = E.condorIdea(row, chain);
ok(i && i.status === 'ok' && i.kind === 'iron-condor' && i.expiry === '2026-12-18', 'an iron condor at the first expiry after the report');
ok(i.shortCall === 110 && i.shortPut === 90 && i.longCall === 115 && i.longPut === 85, 'shorts at the implied move, wings at 1.5x');
ok(near(i.credit, 2.2) && near(i.width, 5) && near(i.maxLoss, 2.8), 'credit from mid quotes, max loss = width - credit');
ok(near(i.breakevenLow, 87.8) && near(i.breakevenHigh, 112.2), 'breakevens');
ok(i.past.n === 4 && i.past.wins === 3 && near(i.past.avg, 0.45) && near(i.past.worst, -2.8) && i.past.maxLossHits === 1, 'past record from the last report moves');
ok(near(E.condorPayoff(i, 100, 0), 2.2) && near(E.condorPayoff(i, 100, 50), -2.8) && near(E.condorPayoff(i, 100, -50), -2.8), 'loss is capped on both sides');
ok(E.condorIdea(Object.assign({}, row, { ratio: 1.1 }), chain) === null, 'no idea when the implied move is not above history');
ok(E.condorIdea(Object.assign({}, row, { ratio: null }), chain) === null, 'no idea without a ratio');
const noBid = { sym: 'XYZ', spot: 100, contracts: chain.contracts.map(c => c.type === 'C' && c.strike === 110 ? Object.assign({}, c, { bid: 0 }) : c) };
ok(E.condorIdea(row, noBid).status === 'no-quotes', 'a short leg with no bid gives no idea, not a made-up credit');
const oneSided = { sym: 'XYZ', spot: 100, contracts: chain.contracts.map(c => Object.assign({}, c, { bid: null, ask: null })) };
ok(E.condorIdea(row, oneSided).status === 'no-quotes', 'stale last trades are never used for a credit');
const noPast = E.condorIdea(Object.assign({}, row, { pastMoves: [] }), chain);
ok(noPast.status === 'ok' && !noPast.past, 'no past record without past moves');
// A half-cent credit must not make a max-loss report look slightly better than the max loss
const halfCent = { sym: 'XYZ', spot: 100, contracts: chain.contracts.map(c => c.type === 'C' && c.strike === 110 ? Object.assign({}, c, { bid: 2.0, ask: 2.21 }) : c) };
const h = E.condorIdea(row, halfCent);
ok(h.status === 'ok' && h.past.maxLossHits === 1 && near(h.past.worst, -h.maxLoss), 'a max-loss report shows the same figure as the max loss');
// Flows through build()
const out = E.build({ fetchedAt: 0, chains: [chain] }, { rows: [row] }, Date.parse('2026-12-15T19:00:00Z'));
ok(out.names[0].idea && out.names[0].idea.status === 'ok' && out.names[0].ratio === 1.6, 'build() carries the idea and ratio');
const page = fs.readFileSync(__dirname + '/earnings-iv-scanner.html', 'utf8');
ok(/Trade ideas/.test(page) && /not advice/i.test(page) && /today\\?'s strikes and credit/.test(page), 'page shows the ideas with what the past record is and is not');
ok(!/Math\.random/.test(page) && !/Math\.random/.test(fs.readFileSync(__dirname + '/_earnings_flow.js', 'utf8')), 'no made-up numbers');
console.log('scanner ideas: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
