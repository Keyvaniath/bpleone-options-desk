#!/usr/bin/env node
// Writes one page per name the site reads (aapl-options.html and so on) from ta-screen.json's list. The pages are
// static shells: their titles and summaries never change, and the figures load in the browser from files the existing
// data runs already refresh, so nothing here runs on a schedule and the pages are written once. Run again only when
// the list of names changes (_test_ticker_pages.js fails until then). Usage: node _ticker_pages.js
const fs = require('fs');
const screen = JSON.parse(fs.readFileSync('data/snap/ta-screen.json', 'utf8'));
const rows = screen.rows.map(r => ({ sym: r.sym, name: r.name || r.sym }));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const file = s => s.toLowerCase() + '-options.html';
const links = rows.map(r => '<a href="' + file(r.sym) + '">' + r.sym + '</a>').join(' ');
for (const r of rows) {
  const t = r.sym + ' options today: expected move, earnings and IV | bpleone';
  const d = r.name + ' (' + r.sym + ') options in plain words: this week\u2019s expected move, the next earnings date, whether options look cheap or pricey, and any paper play. Delayed, not advice.';
  const url = 'https://options.bpleone.com/' + file(r.sym);
  const html = `<!DOCTYPE html>
<html lang="en" class="coach">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(t)}</title>
<meta name="description" content="${esc(d)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="bpleone / trade">
<meta property="og:title" content="${esc(t)}">
<meta property="og:description" content="${esc(d)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://options.bpleone.com/assets/og-card.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" media="print" onload="this.media='all'">
<link rel="stylesheet" href="css/style.css?v=v249">
<link rel="stylesheet" href="css/coach.css?v=10">
<link rel="stylesheet" href="css/tracker.css?v=v249">
<link rel="stylesheet" href="css/ticker-page.css?v=4">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="manifest" href="manifest.json"><meta name="theme-color" content="#f3f5ff">
<link rel="canonical" href="${url}">
</head>
<body>
<div id="site-nav"></div>
<!-- Written by _ticker_pages.js (12/27). Figures load from the published data files; see js/ticker-page.js. -->
<div class="container" id="main-content">
  <div class="page-header"><div>
    <h1 class="page-title">${esc(r.sym)} options today</h1>
    <div class="page-subtitle">${esc(r.name)}: this week's expected move, the next earnings date, whether options look cheap or pricey, and any paper play</div>
  </div></div>
  <div id="tp" data-sym="${esc(r.sym)}"><p class="tp-note">Reading ${esc(r.sym)}'s latest delayed data…</p></div>
  <p class="tp-names">Other names: ${links}</p>
</div>
<div id="site-footer"></div>
<script src="js/data-provider.js?v=v249"></script>
<script src="js/ai-client.js?v=v249"></script>
<script src="js/app.js?v=v249"></script>
<script src="js/options-snap.js?v=v249"></script>
<script src="js/trade-plan.js?v=2"></script>
<script src="js/pick-plan.js?v=6"></script>
<script src="js/vol-sheet.js?v=3"></script>
<script src="js/open-board.js?v=4"></script>
<script src="js/ticker-page.js?v=4"></script>
<script src="js/ticker-load.js?v=3"></script>
<script src="js/analytics.js?v=v249" defer></script>
</body>
</html>
`;
  fs.writeFileSync(file(r.sym), html);
}
console.log('wrote ' + rows.length + ' pages: ' + rows.map(r => file(r.sym)).join(' '));

// The A to Z list of every name's page (stocks.html), written with the pages.
const sorted = rows.slice().sort((a, b) => a.sym.localeCompare(b.sym));
const groups = {};
sorted.forEach(r => { (groups[r.sym[0]] = groups[r.sym[0]] || []).push(r); });
const letters = Object.keys(groups).sort();
const az = `<!DOCTYPE html>
<html lang="en" class="coach">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Options pages for ${rows.length} stocks and funds, A to Z | bpleone</title>
<meta name="description" content="One page for each of the ${rows.length} stocks and funds this site reads, from AAPL to XOM: this week's expected move, the next earnings date, cheap or pricey options and any paper play.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" media="print" onload="this.media='all'">
<link rel="stylesheet" href="css/style.css?v=v249">
<link rel="stylesheet" href="css/coach.css?v=10">
<link rel="stylesheet" href="css/tracker.css?v=v249">
<link rel="stylesheet" href="css/ticker-page.css?v=4">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="manifest" href="manifest.json"><meta name="theme-color" content="#f3f5ff">
<link rel="canonical" href="https://options.bpleone.com/stocks.html">
</head>
<body>
<div id="site-nav"></div>
<!-- Written by _ticker_pages.js (12/27) with the one-page-per-name pages. -->
<div class="container" id="main-content">
  <div class="page-header"><div>
    <h1 class="page-title">Every name, A to Z</h1>
    <div class="page-subtitle">One page per stock or fund: this week's expected move, the next earnings date, whether options look cheap or pricey, and any paper play. Prices about 15 minutes delayed; not advice.</div>
  </div></div>
  <p class="tp-az-jump">${letters.map(l => '<a href="#az-' + l + '">' + l + '</a>').join(' ')}</p>
${letters.map(l => '  <section class="tp-az" id="az-' + l + '"><h2>' + l + '</h2><ul>' + groups[l].map(r => '<li><a href="' + file(r.sym) + '"><b>' + esc(r.sym) + '</b> ' + esc(r.name) + '</a></li>').join('') + '</ul></section>').join('\n')}
</div>
<div id="site-footer"></div>
<script src="js/data-provider.js?v=v249"></script>
<script src="js/ai-client.js?v=v249"></script>
<script src="js/app.js?v=v249"></script>
<script>try { buildNav('chart-screener'); } catch (e) {}</script>
<script src="js/analytics.js?v=v249" defer></script>
</body>
</html>
`;
fs.writeFileSync('stocks.html', az);
console.log('wrote stocks.html (' + letters.length + ' letters)');
