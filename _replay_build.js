/* Replay a month: builds the bank of past stretches (12/27). Run by hand: node _replay_build.js [count]
   With no count (12/27, for Replay of the day): every month that fits, with no overlap: for each name, the last 21
   sessions, the 21 before that, and so on while 45 earlier sessions are left for the chart (4 per name from ~130 bars).
   Reads the daily bars the site already publishes (data/snap/ta/SYM.json, about 130 sessions per name) and writes
   data/replay/: index.json (start files only) and one small file per day, chained: each file names the next one with a
   random token, so the page only ever holds the days already played. Names and dates appear only in the last day's file.
   Prices are rescaled so the first decision day closes at $100 (the reveal gives the real prices).
   Per day, from that day and earlier only: ATR(14) and the Practice page's volatility estimate
   (ATR% / 1.6 x sqrt(252), at least 8%), and the calendar days since the previous session (for time decay).
   No new data source, no schedule: the bank is fixed until this is run again. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const HIST = 45, DAYS = 21, OUT = path.join(__dirname, 'data', 'replay');
const tok = () => crypto.randomBytes(9).toString('hex');
const r2 = x => Math.round(x * 100) / 100;
const cal = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

function atrAt(b, i) { let s = 0, n = 0; for (let j = Math.max(1, i - 13); j <= i; j++) { s += Math.max(b[j].h - b[j].l, Math.abs(b[j].h - b[j - 1].c), Math.abs(b[j].l - b[j - 1].c)); n++; } return n ? s / n : null; }
function volAt(b, i) { const a = atrAt(b, i); return a ? Math.max(0.08, a / b[i].c / 1.6 * Math.sqrt(252)) : 0.25; }

// Every non-overlapping 21-session window of one name, newest first, each with 45 earlier sessions for the chart.
function windows(len) { const out = []; for (let s = len - DAYS; s >= HIST; s -= DAYS) out.push(s); return out; }
function build(count) {
  const files = fs.readdirSync(path.join(__dirname, 'data', 'snap', 'ta')).filter(f => f.endsWith('.json'));
  const names = files.map(f => f.replace('.json', ''));
  const read = sym => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'snap', 'ta', sym + '.json'), 'utf8'));
  let plan = [];
  if (!count) names.forEach(sym => { const b = read(sym).bars || []; windows(b.length).forEach(s => plan.push([sym, s])); });
  else {
    const used = {};
    ['SPY', 'QQQ', 'SPY', 'QQQ'].concat(names.filter(s => s !== 'SPY' && s !== 'QQQ').sort(() => crypto.randomInt(3) - 1).slice(0, Math.max(0, count - 4))).forEach(sym => {
      const b = read(sym).bars; if (!b || b.length < HIST + DAYS + 15) return;
      let s, guard = 0;
      do { s = HIST + 14 + crypto.randomInt(b.length - DAYS - HIST - 14 + 1); } while ((used[sym] || []).some(u => Math.abs(u - s) < DAYS) && ++guard < 20);
      (used[sym] = used[sym] || []).push(s); plan.push([sym, s]);
    });
  }
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const starts = [];
  plan.forEach(([sym, s]) => {
    const j = read(sym), b = j.bars;
    const k = 100 / b[s].c, P = x => r2(x * k);
    const bar = i => ({ o: P(b[i].o), h: P(b[i].h), l: P(b[i].l), c: P(b[i].c), e20: b[i].e20 != null ? P(b[i].e20) : null, s50: b[i].s50 != null ? P(b[i].s50) : null });
    const day = (i, n) => Object.assign(bar(i), { n, atr: r2(atrAt(b, i) * k), iv: Math.round(volAt(b, i) * 1000) / 1000, cal: cal(b[i - 1].d, b[i].d) });
    const toks = Array.from({ length: DAYS + 1 }, tok);   // the last token is the reveal file, read only after the last day
    for (let n = 1; n <= DAYS; n++) {
      const i = s + n - 1, f = { v: 1, day: day(i, n), next: n < DAYS ? toks[n] : null, end: n === DAYS ? toks[DAYS] : null, of: DAYS };
      if (n === 1) f.hist = Array.from({ length: HIST }, (_, h) => bar(s - HIST + h));
      fs.writeFileSync(path.join(OUT, toks[n - 1] + '.json'), JSON.stringify(f));
    }
    fs.writeFileSync(path.join(OUT, toks[DAYS] + '.json'), JSON.stringify({ v: 1, reveal: { sym, name: j.name || sym, from: b[s].d, to: b[s + DAYS - 1].d, realFirst: r2(b[s].c), realLast: r2(b[s + DAYS - 1].c), scale: Math.round(k * 1e6) / 1e6 } }));
    starts.push(toks[0]);
  });
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ v: 1, days: DAYS, start: starts.sort() }));
  return starts.length;
}
if (require.main === module) console.log('replays built: ' + build(+process.argv[2] || 0));
module.exports = { build, windows, atrAt, volAt, HIST, DAYS };
