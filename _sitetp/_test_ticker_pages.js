// One page per name (12/27): a page for every name the site reads, each findable on its own, figures dated, no call.
const fs = require('fs'); const TP = require('./js/ticker-page.js'), V = require('./js/vol-sheet.js'), PP = require('./js/pick-plan.js');
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
const rd = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const screen = rd('data/snap/ta-screen.json'), rec = rd('data/snap/play-record.json'), crush = rd('data/iv-crush.json'), ivh = rd('data/snap/iv-history.json');
// pages: one per name, own title, own canonical, in the sitemap, counted, no figures baked into the head
const sm = fs.readFileSync('sitemap.xml', 'utf8'), titles = new Set();
for (const r of screen.rows) {
  const f = r.sym.toLowerCase() + '-options.html';
  ok(fs.existsSync(f), 'page for ' + r.sym);
  if (!fs.existsSync(f)) continue;
  const h = fs.readFileSync(f, 'utf8'), t = (h.match(/<title>([^<]*)/) || [])[1];
  titles.add(t);
  ok(t.startsWith(r.sym + ' options today') && t.length <= 70, r.sym + ' title');
  ok(h.includes('<link rel="canonical" href="https://options.bpleone.com/' + f + '">'), r.sym + ' canonical is its own page');
  ok(h.includes('data-sym="' + r.sym + '"') && h.includes('js/ticker-load.js') && h.includes('js/analytics.js'), r.sym + ' loads its data and the counter');
  ok(sm.includes('/' + f + '<'), r.sym + ' in the sitemap');
  ok(!/\$\d|\d%/.test(h.slice(0, h.indexOf('</head>'))), r.sym + ' head has no figures that would go stale');
}
ok(titles.size === screen.rows.length, 'titles are unique');
ok(fs.readdirSync('.').filter(f => /-options\.html$/.test(f)).length === screen.rows.length, 'no page for a name the site no longer reads');
// model with a made-up chain: plain lines carry dates and never say buy or sell
function C(type, strike, exp, bid, ask, iv, delta) { return { type, strike, expiration: exp, bid, ask, iv, delta, oi: 100, volume: 50 }; }
const exps = ['2026-12-28', '2026-12-31', '2027-01-08', '2027-01-22'], cs = [];
exps.forEach(e => [340, 345, 350].forEach(k => { cs.push(C('call', k, e, k === 345 ? 4.9 : 1, k === 345 ? 5.1 : 1.2, 0.22, k === 340 ? 0.75 : k === 345 ? 0.5 : 0.25)); cs.push(C('put', k, e, k === 345 ? 4.9 : 1, k === 345 ? 5.1 : 1.2, 0.24, k === 340 ? -0.25 : k === 345 ? -0.5 : -0.75)); }));
const row = screen.rows.find(r => r.sym === 'AAPL');
const vol = V.one('AAPL', { spot: 345.67, updatedAt: Date.parse('2026-12-24T21:00:00Z'), expirations: exps, contracts: cs }, row.rv20, PP);
const M = TP.model({ sym: 'AAPL', screen, vol, rec, board: { plays: [] }, crush: Object.assign({}, crush, { rows: [{ sym: 'AAPL', date: '2026-12-30' }] }), ivh, flow: null, PP });
const L = TP.lines(M), all = L.map(x => x.s + ' ' + x.d).join(' ');
ok(L.map(x => x.k).join(',') === 'move,earn,price,play,chart', 'five plain lines in order');
ok(/move about ±\$10\.00 \(±2\.9%\) by Thu, Dec 31/.test(L[0].s) && /Thu, Dec 24 quotes/.test(L[0].d), 'expected move with its expiry and quote day');
ok(/reports on Wed, Dec 30\. That is before this week’s expiry/.test(L[1].s), 'earnings inside the week is flagged');
ok(/look (pricey|cheap|fairly priced)/.test(L[2].s) && /Quotes from/.test(L[2].d), 'cheap or pricey, dated');
ok(/paper call starts at the next open, from the signal at the Thu, Dec 24 close/.test(L[3].s), 'waiting paper play from the record');
ok(/Closed at \$345\.67 .* on Thu, Dec 24/.test(L[4].s), 'chart line dated');
ok(!/\b(buy|sell|should|recommend)\b/i.test(all), 'no buy or sell call in the plain lines');
const N = TP.model({ sym: 'AAPL', screen, vol: null, rec, board: null, crush: { rows: [] }, ivh: null, flow: null });
ok(/did not load/.test(TP.lines(N)[0].s) && /No report in the next two weeks/.test(TP.lines(N)[1].s), 'missing chain and no earnings said plainly');
ok(TP.model({ sym: 'AAPL', screen, vol, rec, crush, ivh, PP, flow: { day: '2026-12-25', flows: [{ sym: 'AAPL', netDollarPct: 0.37 }] } }).detail.flowDay === '2026-12-24', 'holiday flow snapshot dated to the session before');
ok(/^Loading/.test(TP.lines(TP.model({ sym: 'AAPL', screen, vol: undefined, rec, crush, ivh, PP }))[0].s), 'quotes still loading said plainly');
ok(TP.model({ sym: 'ZZZZ', screen }) === null, 'unknown name gives nothing');
ok(TP.detailRows(M).length >= 6, 'trader detail rows');
ok(!M.hist || M.hist.n === (ivh.names.AAPL || []).filter(p => PP.isSession(p[0])).length, 'IV history skips market holidays');
ok(!/right about the range|most weeks/.test(all), 'no claim about how often options are right');
// A to Z page and links from the places that already name a stock
const az = fs.readFileSync('stocks.html', 'utf8');
ok(screen.rows.every(r => az.includes('href="' + r.sym.toLowerCase() + '-options.html"')), 'A to Z page links every name');
ok(az.includes('<link rel="canonical" href="https://options.bpleone.com/stocks.html">') && sm.includes('/stocks.html<'), 'A to Z page has its own address and is in the sitemap');
ok(/-options\.html">' \+ esc\(n\.sym\) \+ ' options this week/.test(fs.readFileSync('index.html', 'utf8')), 'Today links the name page');
ok(/options this week<\/a>/.test(fs.readFileSync('chart-screener.html', 'utf8')) && /stocks\.html/.test(fs.readFileSync('chart-screener.html', 'utf8')), 'Screener links each page and the A to Z list');
ok(/vs-pg/.test(fs.readFileSync('js/vol-sheet.js', 'utf8')) && /stocks\.html/.test(fs.readFileSync('vol-sheet.html', 'utf8')), 'Volatility sheet links each page and the A to Z list');
ok(/options page<\/a>/.test(fs.readFileSync('js/compare.js', 'utf8')) && /options page<\/a>/.test(fs.readFileSync('js/open-board.js', 'utf8')), 'Compare and Open plays link each page');
ok(/stocks\.html/.test(fs.readFileSync('js/ticker-page.js', 'utf8')), 'each stock page links the A to Z list');
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
