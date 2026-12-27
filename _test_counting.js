// Visitor counting: every public page counts, nothing personal, the privacy wording matches, the owner page stays hidden.
const fs = require('fs'); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
const skip = new Set(['_story-preview.html', 'owner-checklist.html', 'visitors.html']);
const pages = fs.readdirSync('.').filter(f => f.endsWith('.html') && !skip.has(f));
const missing = pages.filter(f => !/js\/live\.js|js\/analytics\.js/.test(fs.readFileSync(f, 'utf8')));
ok(missing.length === 0, 'every public page loads the counter: missing ' + missing.join(', '));
const live = fs.readFileSync('js/live.js', 'utf8');
ok(/analytics\.js/.test(live), 'live.js still loads the counter');
const a = fs.readFileSync('js/analytics.js', 'utf8');
ok(!/document\.cookie/.test(a), 'counter sets no cookies');
ok(!/email|name\s*:|navigator\.userAgent|geolocation/i.test(a.replace(/\/\/.*$/gm, '')), 'counter sends nothing personal');
ok(/bpleone_no_track/.test(a), 'counter honours the opt-out');
const v = fs.readFileSync('visitors.html', 'utf8');
ok(/name="robots" content="noindex, nofollow"/.test(v), 'owner page is hidden from search');
ok(!/analytics\.js|js\/live\.js/.test(v), 'owner page does not count itself');
ok(/function esc\(/.test(v) && /esc\(r\[0\]\)/.test(v) && (v.match(/return esc\(|\? esc\(k\)/g) || []).length >= 2, 'owner page escapes stored strings');
ok(!fs.readFileSync('sitemap.xml', 'utf8').includes('visitors.html'), 'owner page not in the sitemap');
const linked = pages.filter(f => /href="(\/|\.\/)?visitors\.html/.test(fs.readFileSync(f, 'utf8')));
ok(linked.length === 0, 'owner page not linked: ' + linked.join(', '));
const ab = fs.readFileSync('about.html', 'utf8');
ok(/id="counting"/.test(ab) && /No cookies/.test(ab) && /bpleone_no_track/.test(ab), 'About explains what is counted and how to turn it off');
for (const f of pages) {
  const h = fs.readFileSync(f, 'utf8');
  ok(!/nothing (is )?sent anywhere|we don.t track you|no tracking/i.test(h), f + ' makes no "nothing is sent" claim');
}
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
