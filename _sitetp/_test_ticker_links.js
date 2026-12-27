// Ticker names on the main options pages open Ticker Focus (ticker.html?sym=), the per-name hub.
'use strict';
const fs = require('fs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const want = { 'options-today.html': 4, 'options-flow.html': 3, 'big-bets.html': 1 };
for (const [f, n] of Object.entries(want)) {
  const h = fs.readFileSync(f, 'utf8');
  const links = (h.match(/ticker\.html\?sym=' ?\+ ?esc\([a-z]\.sym\)/g) || []).length;
  ok(links === n, f + ': ' + links + ' of ' + n + ' name links go to Ticker Focus');
  ok(!/symbol-deep-dive\.html\?sym=/.test(h), f + ': no links to the unlisted deep-dive page');
}
ok(fs.existsSync('ticker.html'), 'Ticker Focus exists');
console.log(`ticker links: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
