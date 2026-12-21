// node _test_nav_menu.js - the menu (12/21 rebuild): Tracker, Learn, Pick & Record, then Old Desk with the real-data options pages;
// every other page stays on disk and in All Tools.
const fs = require('fs');
const app = fs.readFileSync(__dirname + '/js/app.js', 'utf8');
const nav = app.slice(app.indexOf('function buildNav'), app.indexOf("+ '</ul>'", app.indexOf('function buildNav')));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const hrefs = [...nav.matchAll(/href="([^"#]+\.html)"/g)].map(m => m[1]);
const OPTIONS = ['options-today.html', 'options-flow.html', 'big-bets.html', 'smart-money.html', 'earnings-iv-scanner.html', 'iv-skew.html', 'gex-pro.html', 'options-chain.html', 'strike-chaser.html'];
const optStart = nav.indexOf('🗄 Old Desk ▾');
const top = ['index.html', 'chart-screener.html', 'practice.html', 'learn.html', 'ta-pick.html'];
ok(top.every((f, i) => nav.indexOf('href="' + f + '"') > 0 && nav.indexOf('href="' + f + '"') < optStart && (i === 0 || nav.indexOf('href="' + f + '"') > nav.indexOf('href="' + top[i - 1] + '"'))), 'Tracker, Screener, Practice, Learn, Pick & Record lead the menu in that order');
ok(optStart > 0 && (nav.match(/class="nav-dd"/g) || []).length === 1, 'one dropdown only: Old Desk');
const optBlock = nav.slice(optStart, nav.indexOf("'</div></li>'", optStart));
OPTIONS.forEach(f => ok(optBlock.indexOf('href="' + f + '"') >= 0, 'Old Desk links ' + f));
OPTIONS.forEach(f => ok(fs.existsSync(__dirname + '/' + f), f + ' exists'));
hrefs.forEach(f => ok(fs.existsSync(__dirname + '/' + f), 'menu link points at a real page: ' + f));
// Pages still on sample or stalled data stay off the menu (kept on disk and in All Tools).
['backtester.html', 'economic-events.html', 'earnings-llm.html', 'trade-of-the-day.html'].forEach(f => {
  ok(hrefs.indexOf(f) < 0, f + ' is off the menu');
  ok(fs.existsSync(__dirname + '/' + f), f + ' is kept, not deleted');
  ok(fs.readFileSync(__dirname + '/all-tools.html', 'utf8').indexOf(f) >= 0, f + ' is still in All Tools');
});
const dup = hrefs.filter((f, i) => f !== 'all-tools.html' && f !== 'index.html' && hrefs.indexOf(f) !== i);   // index.html: the logo and Tracker
ok(!dup.length && hrefs.indexOf('old-home.html') >= 0 && hrefs.indexOf('all-tools.html') >= 0, 'no page is listed twice; the old home and the full catalog are in Old Desk' + (dup.length ? ' (' + dup.join(', ') + ')' : ''));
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
