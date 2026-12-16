// Phone layout pass: the busiest options pages must fit a 390px phone.
// Checks that the shared phone stylesheet is linked and that the two feed
// pages turn their rows into cards on small screens.
const fs = require('fs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const read = f => fs.readFileSync(f, 'utf8');

const css = read('css/phone.css');
ok(/@media \(max-width: 600px\)/.test(css), 'phone.css has a phone media query');
ok(/position: sticky; left: 0/.test(css), 'wide tables keep their first column in view');
ok(/\.ivs-ef \{ grid-template-columns: minmax\(0, 1fr\) !important; \}/.test(css), 'scanner cards stack one per row');
ok(/\.ivs-ef \.ivs-ef-card td, \.ivs-ef \.ivs-ef-card th \{ white-space: normal; \}/.test(css), 'scanner card cells wrap');

for (const f of ['options-flow.html', 'smart-money.html', 'earnings-iv-scanner.html', 'iv-skew.html']) {
  const h = read(f);
  const i = h.indexOf('css/phone.css?v=v248'), j = h.indexOf('css/style.css');
  ok(i > 0, f + ' links phone.css');
  ok(j >= 0 && i > j, f + ' loads phone.css after style.css');
}

for (const [f, row] of [['big-bets.html', '.bet-row'], ['strike-chaser.html', '#flowList .row']]) {
  const h = read(f);
  const m = h.match(/@media \(max-width: ?600px\) \{[\s\S]*?\n\}/);
  ok(!!m, f + ' has a phone block');
  const b = m ? m[0] : '';
  ok(b.includes(row) && /grid-template-columns/.test(b), f + ' rows become a card grid');
  ok(/\.hdr\s*\{[^}]*display:\s*none/.test(b), f + ' hides the header row on phones');
  ok(/::before\s*\{[^}]*content:/.test(b), f + ' labels the numbers on phones');
  ok(/class="[^"]*\bhdr\b/.test(h) || /classList\.add\('hdr'\)|className\s*=\s*'[^']*hdr/.test(h), f + ' marks its header row');
}

// No new schedule and no version bump came with this.
ok(!fs.existsSync('.github/workflows/probe-phone.yml'), 'temporary probe workflow removed');
console.log(`phone layout: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
