// Link-preview cards: every main page has one, it exists at 1200x630, the summary matches the page, the record is
// dated and comes from the site's own files, no edge claim, and the replay card gives nothing away.
const fs = require('fs'), cp = require('child_process'); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
const pages = ['index', 'ta-pick', 'working', 'open-plays', 'month-replay', 'options-basics', 'learn', 'practice', 'vol-sheet'];
const size = f => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const dec = s => s == null ? s : s.replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const meta = (h, k) => dec((h.match(new RegExp('<meta (?:property|name)="' + k + '" content="([^"]*)"')) || [])[1]);
for (const p of pages) {
  const h = fs.readFileSync(p + '.html', 'utf8');
  const img = meta(h, 'og:image') || '';
  const file = img.replace('https://options.bpleone.com/', '');
  ok(img === 'https://options.bpleone.com/assets/share/' + p + '.png', p + ' og:image');
  ok(fs.existsSync(file) && size(file).join('x') === '1200x630', p + ' image is 1200x630');
  ok(meta(h, 'og:description') === meta(h, 'description'), p + ' share summary = search description');
  ok(meta(h, 'og:title') && meta(h, 'twitter:card') === 'summary_large_image' && meta(h, 'twitter:image') === img, p + ' title, card and twitter image');
  ok((h.match(/og:image"/g) || []).length === 1, p + ' one og:image');
}
ok(size('assets/og-card.png').join('x') === '1200x630', 'default card size');
const spec = JSON.parse(cp.execFileSync('node', ['-e', "require('child_process').execFileSync('node',['_share_cards.js','data/snap','/tmp/_spec_test.json']);process.stdout.write(require('fs').readFileSync('/tmp/_spec_test.json','utf8'))"]).toString());
ok(/^as of the \w{3}, \w{3} \d{1,2}, \d{4} close$/.test(spec.asOf), 'record is dated: ' + spec.asOf);
ok(spec.rules.length === 3 && spec.rules.every(r => r.need === 30 && typeof r.graded === 'number'), 'three rules with counts out of 30');
const py = fs.readFileSync('_share_cards.py', 'utf8');
ok(!/beat the market|winning|profitable|guarantee|proven edge(?! )/i.test(py.replace(/found no edge/g, '')), 'no edge claim in the card text');
ok(/losses stay|lost/i.test(py), 'losses are shown');
const replay = py.slice(py.indexOf('"Replay a month"'), py.indexOf('cards["month-replay"]'));
ok(replay && !/spec|R\[|R\.get|pick|bars|sym/.test(replay), 'replay card uses no data: no name, chart or dates');
const wf = fs.readFileSync('.github/workflows/snapshots.yml', 'utf8');
ok(/_share_cards\.js data\/snap/.test(wf) && /git add assets\/share\/\*\.png/.test(wf), 'data run redraws and commits the cards');
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
