// node _test_nav_menu.js - the menu leads with the options pages that run on real data and leaves out the ones that don't.
const fs = require('fs');
const app = fs.readFileSync(__dirname + '/js/app.js', 'utf8');
const nav = app.slice(app.indexOf('function buildNav'), app.indexOf("+ '</ul>'", app.indexOf('function buildNav')));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const hrefs = [...nav.matchAll(/href="([^"#]+\.html)"/g)].map(m => m[1]);
const OPTIONS = ['options-today.html', 'options-flow.html', 'big-bets.html', 'smart-money.html', 'earnings-iv-scanner.html', 'iv-skew.html', 'gex-pro.html', 'options-chain.html', 'strike-chaser.html'];
const optStart = nav.indexOf('📡 Options ▾'), dailyStart = nav.indexOf('Daily ▾');
ok(optStart > 0 && optStart < dailyStart, 'Options menu comes before the Daily menu');
const optBlock = nav.slice(optStart, nav.indexOf("'</div></li>'", optStart));
OPTIONS.forEach(f => ok(optBlock.indexOf('href="' + f + '"') >= 0, 'Options menu links ' + f));
OPTIONS.forEach(f => ok(fs.existsSync(__dirname + '/' + f), f + ' exists'));
hrefs.forEach(f => ok(fs.existsSync(__dirname + '/' + f), 'menu link points at a real page: ' + f));
// Pages still on sample or stalled data stay off the menu (kept on disk and in All Tools).
['backtester.html', 'economic-events.html', 'earnings-llm.html', 'trade-of-the-day.html'].forEach(f => {
  ok(hrefs.indexOf(f) < 0, f + ' is off the menu');
  ok(fs.existsSync(__dirname + '/' + f), f + ' is kept, not deleted');
  ok(fs.readFileSync(__dirname + '/all-tools.html', 'utf8').indexOf(f) >= 0, f + ' is still in All Tools');
});
const dup = hrefs.filter((f, i) => f !== 'all-tools.html' && hrefs.indexOf(f) !== i);
ok(!dup.length, 'no page is listed twice in the menu' + (dup.length ? ' (' + dup.join(', ') + ')' : ''));
// Each options page highlights the Options menu
const ids = (app.match(/const optionsGrp = \[([^\]]*)\]/) || [])[1] || '';
[['options-today.html', 'options-today'], ['options-flow.html', 'flow'], ['big-bets.html', 'big-bets'], ['smart-money.html', 'smart-money'], ['earnings-iv-scanner.html', 'earnings-iv-scanner'], ['iv-skew.html', 'vol-surface'], ['gex-pro.html', 'gex-pro'], ['options-chain.html', 'chain']].forEach(([f, id]) => {
  ok(new RegExp("buildNav\\('" + id + "'\\)").test(fs.readFileSync(__dirname + '/' + f, 'utf8')) && ids.indexOf("'" + id + "'") >= 0, f + ' lights the Options menu');
});
// Every Options menu page is listed in All Tools and not hidden there as a sample page
const allTools = fs.readFileSync(__dirname + '/all-tools.html', 'utf8');
const sampleBlock = allTools.slice(allTools.indexOf('const SAMPLE_FILES'), allTools.indexOf(']);', allTools.indexOf('const SAMPLE_FILES')));
OPTIONS.forEach(f => ok(allTools.indexOf("file: '" + f + "'") >= 0 && sampleBlock.indexOf("'" + f + "'") < 0, f + ' is shown in All Tools'));
console.log('nav menu: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
