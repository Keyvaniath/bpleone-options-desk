// Search titles and the page list for search engines.
const fs = require('fs'); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
const pages = ['index', 'ta-pick', 'working', 'options-basics', 'learn', 'practice', 'month-replay', 'vol-sheet'];
for (const p of pages) {
  const h = fs.readFileSync(p + '.html', 'utf8');
  const t = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const d = (h.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
  ok(t && t.replace(/&amp;/g, '&').length <= 70, p + ' title length ' + t.length);
  ok(d && d.length <= 160, p + ' description length ' + d.length);
  ok(!/guarantee|beat the market|winning|profitable|edge|make money|sure thing/i.test(t + ' ' + d), p + ' claims no edge');
}
const sm = fs.readFileSync('sitemap.xml', 'utf8');
const locs = [...sm.matchAll(/<loc>https:\/\/options\.bpleone\.com\/([^<]*)<\/loc>/g)].map(m => m[1] || 'index.html');
for (const p of ['open-plays', 'working', 'options-basics', 'month-replay', 'compare', 'vol-sheet', 'path', 'week', 'my-watchlist', 'drill', 'play-lessons'])
  ok(locs.includes(p + '.html'), 'sitemap lists ' + p);
ok(locs.every(l => fs.existsSync(l)), 'every sitemap page exists');
ok(new Set(locs).size === locs.length, 'no repeated sitemap pages');
ok(!locs.some(l => /^(analytics|visitors|owner-checklist|_|404|old-home)/.test(l)), 'no owner or scrap pages listed');
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
