// Dec 21: quotes must not sit 15-35 min old during the session, and Live Status must judge
// delayed feeds against their label, not against a real-time 5-minute bar.
const fs = require('fs');
let pass = 0, fail = 0;
function t(name, ok) { if (ok) { pass++; } else { fail++; console.log('FAIL', name); } }
const wq = fs.readFileSync('js/worker-quotes.js', 'utf8');
const ls = fs.readFileSync('live-status.html', 'utf8');
t('open-session snapshot gate is 4 minutes', /SNAP_MAX_AGE_OPEN_MS = 4 \* 60 \* 1000/.test(wq));
t('snapshot gate uses snapMaxAge()', /> snapMaxAge\(\)\) return null/.test(wq));
t('snapMaxAge only tightens while open', /if \(s === 'open'\) return SNAP_MAX_AGE_OPEN_MS;[\s\S]*return SNAP_MAX_AGE_MS;/.test(wq));
t('worker fallback still present', /\/brain\/quotes\?syms=/.test(wq));
t('delayed sources stale only past 20 min', /cls === 'realtime' \? 5 \* 60 \* 1000 : 20 \* 60 \* 1000/.test(ls));
t('old 5-min-for-everything rule gone', !/const isStale = ageMs > 5 \* 60 \* 1000 && session === 'open';/.test(ls));
// Simulate the gate.
const sandbox = { window: { detectSession: () => 'open' } };
const m = wq.match(/const SNAP_MAX_AGE_MS[\s\S]*?\n  }\n/);
const fn = new Function('window', m[0] + '; return snapMaxAge;')(sandbox.window);
t('open -> 4 min', fn() === 240000);
sandbox.window.detectSession = () => 'closed';
t('closed -> 30 min', fn() === 1800000);
t('quotes poll never replaces a newer quote', /v\.ts < cur\.liveAt\) continue;/.test(wq));
t('signals poll never replaces a newer quote', /s\.ts < q\.liveAt\) continue;/.test(wq));
console.log(`fresh quotes: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
