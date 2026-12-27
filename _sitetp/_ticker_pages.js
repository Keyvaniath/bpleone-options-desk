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
<link rel="stylesheet" href="css/ticker-page.css?v=1">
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
<script src="js/vol-sheet.js?v=2"></script>
<script src="js/open-board.js?v=3"></script>
<script src="js/ticker-page.js?v=1"></script>
<script src="js/ticker-load.js?v=1"></script>
<script src="js/analytics.js?v=v249" defer></script>
</body>
</html>
`;
  fs.writeFileSync(file(r.sym), html);
}
console.log('wrote ' + rows.length + ' pages: ' + rows.map(r => file(r.sym)).join(' '));
