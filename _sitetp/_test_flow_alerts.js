// node _test_flow_alerts.js - options flow alert picking and wording.
const A = require('./_flow_alerts.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const row = (o) => Object.assign({ sym: 'NVDA', t: 'C', k: 130, exp: '2026-12-18', dte: 3, vol: 20000, oi: 4000, volOi: 5, prem: 2.5e6, otm: 7.4 }, o);
const snap = { ok: true, day: '2026-12-15', updatedAt: Date.parse('2026-12-15T19:30:00Z'), provider: 'Yahoo', unusualContracts: [
  row({}), row({ sym: 'SPY', t: 'P', k: 690, exp: '2026-12-15', dte: 0, prem: 9e7 }), row({ sym: 'AMD', k: 250, prem: 9e5 }), row({ sym: 'TSLA', t: 'P', k: 350, prem: 4e6, otm: -1.2 })
] };
const r1 = A.pickAlerts(snap, null);
ok(r1.alerts.length === 2, 'keeps $1M+ with 1+ days to expiry only');
ok(r1.alerts[0].sym === 'TSLA', 'biggest premium first');
const r2 = A.pickAlerts(snap, r1.state);
ok(r2.alerts.length === 0, 'nothing repeats the same day');
const r3 = A.pickAlerts(Object.assign({}, snap, { day: '2026-12-16' }), r1.state);
ok(r3.alerts.length === 2, 'a new day starts fresh');
const md = A.formatAlert(snap, r1.alerts);
ok(/TSLA 350 put\*\* exp 2026-12-18 \(3d\): \$4\.00M premium, 20,000 contracts vs 4,000 open interest \(5x\), 1\.2% in the money/.test(md), 'put line reads right');
ok(/NVDA 130 call\*\* .*7\.4% out of the money/.test(md), 'call line reads right');
ok(/cannot tell buyers from sellers/.test(md) && /Not investment advice/.test(md), 'honest footer');
ok(A.formatAlert(snap, []) === '', 'no alert, no note');
ok(/^\*\*Flow digest: 2 new \$1M\+ unusual trades\*\*/.test(md) && /Calls \$2\.50M · puts \$4\.00M in premium across these 2\./.test(md), 'one digest with count and call/put premium');
const many = Array.from({ length: 45 }, (_, i) => row({ k: 100 + i, prem: 2e6 + i }));
const mdMany = A.formatAlert(snap, many);
ok((mdMany.match(/^- \*\*/gm) || []).length === 40 && /…and 5 more on the Options Flow page\./.test(mdMany), 'digest lists 40 and counts the rest');
ok(A.pickAlerts(null, null).alerts.length === 0, 'no snapshot, no alerts');
console.log('flow alerts: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
