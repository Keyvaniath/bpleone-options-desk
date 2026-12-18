/* Ticker Focus options card: flow by day chart (12/16). */
'use strict';
const assert = require('assert');
const fs = require('fs');
const FH = require('./js/flow-history.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const page = fs.readFileSync('ticker.html', 'utf8');

ok(/<script src="js\/ticker-options\.js\?v=v248"><\/script>\n<script src="js\/flow-history\.js\?v=v248"><\/script>/.test(page), 'reader loads after the options card script');
ok(/typeof FlowHistory !== 'undefined' \? FlowHistory\.load\(\) : null/.test(page), 'history loads with the other snapshots and is optional');
ok(page.includes("h += flowByDayHtml(fh);") && page.includes('drawFlowByDay(fh);'), 'card renders the section and draws the chart after the HTML is in place');
ok(/function flowByDayHtml\(fh\)[\s\S]*?if \(!s\.days\) return [\s\S]*?Nothing is back-filled/.test(page), 'a name with no history says so instead of drawing');
ok(/if \(!cv \|\| typeof Chart === 'undefined' \|\| typeof FlowHistory === 'undefined'\) return;/.test(page), 'no chart when the canvas, Chart.js or reader is missing');
ok(/if \(optFlowChart\) \{ optFlowChart\.destroy\(\)/.test(page), 'old chart is cleared before redrawing');
ok(page.includes('href="options-flow.html#fh-card"') && fs.readFileSync('options-flow.html', 'utf8').includes('id="fh-card"'), 'links to the day-by-day table on Options Flow');
ok(!/Math\.random/.test(page), 'no random numbers');

// The seeded history file feeds the card for a basket name.
const hist = JSON.parse(fs.readFileSync('data/snap/flow-history.json', 'utf8'));
const s = FH.summarize(hist, 'NVDA', 5);
ok(s.days >= 1 && s.series.length === s.days && s.series[0].call > 0 && s.series[0].put > 0, 'NVDA has a chartable first day');
ok(FH.summarize(hist, 'F', 5).days === 0, 'a name outside the basket has no rows');
console.log('ticker flow chart: ' + n + ' checks passed');
