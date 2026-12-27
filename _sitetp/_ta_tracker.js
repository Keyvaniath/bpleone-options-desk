/* Chart Tracker (12/21): the daily chart read for SPY and QQQ in plain words, for someone learning to read charts.
   Reads the same daily bars as the Daily Chart Pick (_ta_bars_fetch.py) and writes data/snap/ta-tracker.json:
   for each name, the last ~260 sessions with their averages, RSI and MACD (for the chart), and a "read":
   a one-line headline, six cards (trend, short-term, RSI, MACD, daily swing, key levels) and a four-box checklist.
   Every sentence comes from fixed rules on that day's numbers, so it never invents anything; the rules are the
   same ones the Learn page teaches. Information only, not advice.
   Usage: node _ta_tracker.js [bars=/tmp/ta-bars.json] [out=data/snap/ta-tracker.json] */
const fs = require('fs');
const P = require('./_ta_pick.js');
const Play = require('./_play.js');

const NAMES = {
  SPY: { name: 'SPDR S&P 500 ETF', tracks: 'the 500 largest US companies', vol: 'VIX' },
  QQQ: { name: 'Invesco QQQ', tracks: 'the 100 largest Nasdaq companies, heavy in tech', vol: 'VXN' },
};
// Screener + watchlist names (12/21). Keep in step with SCREEN in _ta_bars_fetch.py.
const SCREEN = {
  IWM: ['iShares Russell 2000 ETF', 'about 2,000 small US companies'], DIA: ['SPDR Dow Jones ETF', 'the 30 Dow Jones stocks'],
  AAPL: ['Apple', 'iPhone, Mac and services'], MSFT: ['Microsoft', 'software and cloud'], NVDA: ['Nvidia', 'AI and graphics chips'],
  AMZN: ['Amazon', 'online retail and cloud'], GOOGL: ['Alphabet (Google)', 'search, ads and cloud'], META: ['Meta Platforms', 'Facebook, Instagram, WhatsApp'],
  TSLA: ['Tesla', 'electric cars and energy'], AVGO: ['Broadcom', 'chips and software'], AMD: ['AMD', 'computer and AI chips'],
  NFLX: ['Netflix', 'streaming'], ORCL: ['Oracle', 'databases and cloud'], CRM: ['Salesforce', 'business software'],
  MU: ['Micron', 'memory chips'], PLTR: ['Palantir', 'data software'], COIN: ['Coinbase', 'crypto exchange'],
  JPM: ['JPMorgan Chase', 'the largest US bank'], BAC: ['Bank of America', 'a large US bank'], GS: ['Goldman Sachs', 'investment banking'],
  XOM: ['ExxonMobil', 'oil and gas'], CVX: ['Chevron', 'oil and gas'], UNH: ['UnitedHealth', 'health insurance'],
  LLY: ['Eli Lilly', 'drugs, incl. weight-loss'], COST: ['Costco', 'warehouse stores'], WMT: ['Walmart', 'discount stores'],
  HD: ['Home Depot', 'home improvement stores'], DIS: ['Disney', 'parks, films and streaming'], BA: ['Boeing', 'aircraft'],
  SMH: ['VanEck Semiconductor ETF', 'about 25 chip makers'],
  // 12/22 audit: the rest of the Pro options names, so every name with an option chain also has a chart read.
  VST: ['Vistra', 'power plants and electricity'], BE: ['Bloom Energy', 'fuel-cell power'], ASML: ['ASML', 'chip-making machines'],
  SMCI: ['Super Micro Computer', 'AI servers'], MSTR: ['Strategy (MicroStrategy)', 'software and a large bitcoin holding'],
  HOOD: ['Robinhood', 'a trading app'], SOFI: ['SoFi', 'online banking and loans'], TSM: ['Taiwan Semiconductor', 'makes chips for other companies'],
  ARM: ['Arm Holdings', 'chip designs'], INTC: ['Intel', 'computer chips'], UBER: ['Uber', 'rides and food delivery'],
  BABA: ['Alibaba', 'Chinese online shopping and cloud'],
};
Object.keys(SCREEN).forEach(k => { NAMES[k] = { name: SCREEN[k][0], tracks: SCREEN[k][1], vol: 'VIX' }; });
const ALL = ['SPY', 'QQQ'].concat(Object.keys(SCREEN));
const SETUPS = {
  pullback: 'Pullback in an uptrend', breakout: 'Breakout', breakdown: 'Breakdown', overbought: 'Stretched up', oversold: 'Stretched down',
  macd_up: 'Momentum turned up', macd_down: 'Momentum turned down', golden: 'Golden cross', death: 'Death cross', big_move: 'Big move',
};
const KEEP_BARS = 260;

const r2 = x => (x == null || !isFinite(x) ? null : Math.round(x * 100) / 100);
const pctOf = (a, b) => (a / b - 1) * 100;
const money = x => '$' + Number(x).toFixed(2);
const pc = x => (Math.abs(x) < 0.05 ? '0.0%' : (x > 0 ? '+' : '') + x.toFixed(1) + '%');
const abs1 = x => Math.abs(x).toFixed(1) + '%';

function lastCross(rows, a, b, from) { // index of the latest session where series a crossed series b
  for (let i = rows.length - 1; i > Math.max(from || 1, 1); i--) {
    const x = rows[i], y = rows[i - 1];
    if (x[a] == null || x[b] == null || y[a] == null || y[b] == null) return -1;
    if ((x[a] > x[b]) !== (y[a] > y[b])) return i;
  }
  return -1;
}
// "The lines crossed at this close" / "...one session ago" / "...N sessions ago (date)".
function crossWhen(ago, d, up) {
  const what = 'The MACD line crossed ' + (up ? 'above' : 'below') + ' its signal line ';
  if (ago === 0) return what + 'at this close, a fresh signal.';
  if (ago === 1) return what + 'one session ago (' + d + ').';
  return what + ago + ' sessions ago (' + d + ').';
}
// Screener setups (12/21): fixed chart patterns, each with a plain-English "why". Descriptions, not predictions.
function findSetups(rows, x) {
  const n = rows.length, r = rows[n - 1], p = rows[n - 2], out = [];
  const prior = rows.slice(-21, -1), hi = Math.max(...prior.map(b => b.h)), lo = Math.min(...prior.map(b => b.l));
  const m = v => '$' + v.toFixed(2);
  if (r.c > r.sma200 && r.sma50 > r.sma200 && r.c < r.ema20 && x.rsi >= 35 && x.rsi <= 50)
    out.push({ key: 'pullback', why: 'The big trend is up (above the 200-day, 50-day above the 200-day), but price dipped under its 20-day average (' + m(r.ema20) + ') and RSI cooled to ' + x.rsi.toFixed(0) + '. Chart readers watch dips like this in an uptrend (lessons 2 and 3).' });
  if (r.c > hi) out.push({ key: 'breakout', why: 'Closed at ' + m(r.c) + ', above the highest price of the previous 20 sessions (' + m(hi) + '). A close above a ceiling can start a new leg up, but many breakouts fail (lesson 6).' });
  if (r.c < lo) out.push({ key: 'breakdown', why: 'Closed at ' + m(r.c) + ', below the lowest price of the previous 20 sessions (' + m(lo) + '). A close below a floor can start a new leg down (lesson 6).' });
  if (x.rsi >= 70) out.push({ key: 'overbought', why: 'RSI(14) is ' + x.rsi.toFixed(0) + ', above 70: it has risen fast. Not a sell signal by itself; strong trends stay stretched (lesson 3).' });
  if (x.rsi <= 30) out.push({ key: 'oversold', why: 'RSI(14) is ' + x.rsi.toFixed(0) + ', below 30: it has fallen fast. Not a buy signal by itself; weak names stay stretched (lesson 3).' });
  if (x.mi >= n - 2) out.push({ key: x.mUp ? 'macd_up' : 'macd_down', why: 'The MACD line crossed ' + (x.mUp ? 'above' : 'below') + ' its signal line ' + (x.mi === n - 1 ? 'at this close' : 'one session ago') + '. Momentum turned ' + (x.mUp ? 'up' : 'down') + '; ' + ((r.c > r.sma200) === x.mUp ? 'it agrees with the 200-day trend.' : 'it fights the 200-day trend, so it is weaker (lesson 4).') });
  for (let i = n - 1; i >= n - 5; i--) {
    const a = rows[i], b = rows[i - 1];
    if (a.sma50 != null && b.sma50 != null && (a.sma50 > a.sma200) !== (b.sma50 > b.sma200)) {
      const up = a.sma50 > a.sma200;
      out.push({ key: up ? 'golden' : 'death', why: 'The 50-day average crossed ' + (up ? 'above' : 'below') + ' the 200-day on ' + a.d + '. It confirms a trend change late, never early (lesson 2).' });
      break;
    }
  }
  const mv = Math.abs(r.c / p.c - 1) * 100;
  if (x.atrPct && mv > 2 * x.atrPct) out.push({ key: 'big_move', why: 'Moved ' + (r.c > p.c ? '+' : '-') + mv.toFixed(1) + '% at this close, more than two normal days (' + x.atrPct.toFixed(1) + '% each). Big days often come with news (lesson 5).' });
  return out.map(o => Object.assign({ label: SETUPS[o.key] }, o));
}

// "What to watch next session": the prices that would change the read, nearest first, plus a normal day's range.
// Each item: { kind, price, text }. Plain rules only; nothing here predicts which way it goes.
function watchList(x) {
  const out = [], c = x.c;
  const lv = [
    { k: 'hi20', p: x.hi20, above: 'A close above $P (the 20-day high) would be a breakout to a new one-month high.' },
    { k: 'lo20', p: x.lo20, below: 'A close below $P (the 20-day low) would be a breakdown to a new one-month low.' },
    { k: 'e20', p: x.ema20, above: 'A close back above $P (the 20-day average) would turn the short-term read to buyers.', below: 'A close below $P (the 20-day average) would turn the short-term read to sellers.' },
    { k: 's50', p: x.sma50, above: 'A close above $P (the 50-day average) would put the medium-term trend back with buyers.', below: 'A close below $P (the 50-day average) would hand the medium-term trend to sellers.' },
    { k: 's200', p: x.sma200, above: 'A close back above $P (the 200-day average) would put the big trend back with buyers.', below: 'A close below $P (the 200-day average) would put the big trend in doubt.' },
    { k: 'hi52', p: x.hi52, above: 'A close above $P would be a new 52-week high.' },
  ];
  lv.forEach(l => {
    if (!(l.p > 0)) return;
    const dir = l.p > c ? 'above' : 'below', t = l[dir];
    if (!t) return;
    const distPct = Math.abs(l.p / c - 1) * 100;
    if (distPct > 6) return;                       // only levels a normal few days could reach
    out.push({ kind: l.k, price: Math.round(l.p * 100) / 100, distPct: Math.round(distPct * 10) / 10, text: t.replace('$P', '$' + l.p.toFixed(2)) + ' It is ' + distPct.toFixed(1) + '% ' + (dir === 'above' ? 'above' : 'below') + ' the close.' });
  });
  out.sort((a, b) => a.distPct - b.distPct);
  const keep = out.slice(0, 4);
  if (x.rsi >= 64 && x.rsi < 70) keep.push({ kind: 'rsi', text: 'RSI is ' + x.rsi.toFixed(1) + ', close to 70: a strong day would make it "stretched" (lesson 3).' });
  if (x.rsi > 30 && x.rsi <= 36) keep.push({ kind: 'rsi', text: 'RSI is ' + x.rsi.toFixed(1) + ', close to 30: a weak day would make it "stretched" to the downside (lesson 3).' });
  if (x.macdFresh) keep.push({ kind: 'macd', text: 'MACD just crossed ' + (x.mUp ? 'up' : 'down') + ' at this close. Fresh crosses often reverse in choppy markets, so watch whether it holds for a few days (lesson 4).' });
  keep.push({ kind: 'range', lo: Math.round((c - x.atr) * 100) / 100, hi: Math.round((c + x.atr) * 100) / 100,
    text: 'A normal day (one ATR) would end between $' + (c - x.atr).toFixed(2) + ' and $' + (c + x.atr).toFixed(2) + '. Moves inside that range are ordinary noise (lesson 5).' });
  return keep;
}

function median(xs) { const s = xs.filter(v => v != null && isFinite(v)).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }

function analyze(rows, volBars, sym) {
  const n = rows.length, r = rows[n - 1], p = rows[n - 2], w = rows[Math.max(0, n - 6)];
  if (n < 210 || r.sma200 == null) return null;
  const c = r.c, up200 = c > r.sma200, s50up = r.sma50 > r.sma200, above20 = c > r.ema20;
  const s200slope = pctOf(r.sma200, rows[n - 21].sma200), e20slope = pctOf(r.ema20, rows[n - 6].ema20);
  const slopeWord = s => (s > 0.3 ? 'rising' : s < -0.3 ? 'falling' : 'flat');

  // 1. Big-picture trend
  let trend;
  if (up200 && s50up) trend = { label: 'Uptrend', tone: 'up', text: 'Price is ' + abs1(pctOf(c, r.sma200)) + ' above its 200-day average, and the 50-day average is above the 200-day. Over the last several months buyers have been in control.' };
  else if (!up200 && !s50up) trend = { label: 'Downtrend', tone: 'down', text: 'Price is ' + abs1(pctOf(c, r.sma200)) + ' below its 200-day average, and the 50-day average is below the 200-day. Over the last several months sellers have been in control.' };
  else trend = { label: 'Mixed', tone: 'mixed', text: up200
    ? 'Price is above its 200-day average, but the 50-day average is still below the 200-day. The long trend may be turning up, but it has not confirmed yet.'
    : 'Price has slipped ' + abs1(pctOf(c, r.sma200)) + ' below its 200-day average, while the 50-day is still above the 200-day. The uptrend is being tested.' };
  trend.value = 'Price ' + money(c) + ' vs 200-day ' + money(r.sma200);
  trend.detail = 'The 200-day average is ' + slopeWord(s200slope) + ' (' + pc(s200slope) + ' over the last month).';
  trend.lesson = 2;

  // 2. Short term: price vs the 20-day, and the 50/200 cross
  const short = { label: above20 ? 'Above the 20-day' : 'Below the 20-day', tone: above20 ? 'up' : 'down', lesson: 2,
    value: 'Price ' + pc(pctOf(c, r.ema20)) + ' from the 20-day (' + money(r.ema20) + ')' };
  short.text = above20
    ? 'Price closed above its 20-day average, which is ' + slopeWord(e20slope * 4) + '. In the last few weeks buyers have had the upper hand.'
    : 'Price closed below its 20-day average, which is ' + slopeWord(e20slope * 4) + '. In the last few weeks sellers have had the upper hand.';
  const xi = lastCross(rows, 'sma50', 'sma200', n - 260);
  short.detail = xi > 0
    ? 'The 50-day last crossed ' + (rows[xi].sma50 > rows[xi].sma200 ? 'above' : 'below') + ' the 200-day on ' + rows[xi].d + ' (a "' + (rows[xi].sma50 > rows[xi].sma200 ? 'golden' : 'death') + ' cross").'
    : 'The 50-day has stayed ' + (s50up ? 'above' : 'below') + ' the 200-day for the past year.';

  // 3. RSI(14)
  const rsi = r.rsi14, rsiWas = w.rsi14;
  const zone = rsi >= 70 ? ['Overbought', 'warn', 'RSI is above 70: the price has risen fast and is stretched. It can keep going, but pullbacks get more likely.']
    : rsi <= 30 ? ['Oversold', 'warn', 'RSI is below 30: the price has fallen fast and is stretched. It can keep falling, but bounces get more likely.']
    : rsi >= 55 ? ['Strong', 'up', 'RSI between 55 and 70 means buyers are pushing, without being stretched yet.']
    : rsi <= 45 ? ['Weak', 'down', 'RSI between 30 and 45 means sellers are pushing, without being stretched yet.']
    : ['Neutral', 'mixed', 'RSI between 45 and 55 means neither side has momentum right now.'];
  const rsiCard = { label: zone[0], tone: zone[1], value: 'RSI(14) ' + rsi.toFixed(1), text: zone[2], lesson: 3,
    detail: 'A week ago it was ' + rsiWas.toFixed(1) + ', so momentum is ' + (rsi - rsiWas > 3 ? 'picking up.' : rsi - rsiWas < -3 ? 'fading.' : 'about the same.') };

  // 4. MACD
  const mUp = r.macd > r.macdSig, histUp = r.macdh > p.macdh;
  const mi = lastCross(rows, 'macd', 'macdSig', n - 120);
  const macdCard = { label: mUp ? 'Bullish' : 'Bearish', tone: mUp ? 'up' : 'down', lesson: 4,
    value: 'MACD ' + r.macd.toFixed(2) + ' vs signal ' + r.macdSig.toFixed(2),
    text: (mUp ? 'The MACD line is above its signal line: short-term momentum is pointing up' : 'The MACD line is below its signal line: short-term momentum is pointing down')
      + '. The MACD line is ' + (r.macd > 0 ? 'above' : 'below') + ' zero, which means the 12-day average is ' + (r.macd > 0 ? 'above' : 'below') + ' the 26-day.',
    detail: 'The gap (histogram) is ' + (histUp ? 'growing' : 'shrinking') + '.' + (mi > 0 ? ' ' + crossWhen(n - 1 - mi, rows[mi].d, mUp) : '') };

  // 5. Daily swing (ATR and the volatility index)
  const atrPct = r.atr14 / c * 100;
  const med = median(rows.slice(-252).map(x => x.atr14 / x.c * 100));
  const ratio = med ? atrPct / med : 1;
  const vix = (volBars && volBars.length) ? volBars[volBars.length - 1].c : null;
  const vixWord = vix == null ? null : vix < 15 ? 'calm' : vix < 20 ? 'normal' : vix < 30 ? 'nervous' : 'fearful';
  const swing = { label: ratio < 0.8 ? 'Calm' : ratio > 1.25 ? 'Wild' : 'Normal', tone: ratio > 1.25 ? 'warn' : 'mixed', lesson: 5,
    value: 'ATR(14) ' + money(r.atr14) + ' (' + atrPct.toFixed(1) + '% a day)',
    text: 'Lately a normal day moves ' + sym + ' about ' + money(r.atr14) + ', or ' + atrPct.toFixed(1) + '%. That is ' + (ratio < 0.8 ? 'quieter than' : ratio > 1.25 ? 'wilder than' : 'about the same as') + ' its usual over the past year (' + (med ? med.toFixed(1) : '—') + '%).',
    detail: vix == null ? '' : 'The ' + NAMES[sym].vol + ', the market\'s fear gauge ' + (sym === 'SPY' || sym === 'QQQ' ? 'for ' + sym : '(it measures the whole market, not ' + sym + ' alone)') + ', is ' + vix.toFixed(1) + ': ' + vixWord + '. Under 15 is calm, 15 to 20 normal, 20 to 30 nervous, above 30 fearful.' };

  // 6. Key levels
  const last20 = rows.slice(-20), last252 = rows.slice(-252);
  const hi20 = Math.max(...last20.map(x => x.h)), lo20 = Math.min(...last20.map(x => x.l));
  const hi52 = Math.max(...last252.map(x => x.h)), lo52 = Math.min(...last252.map(x => x.l));
  const levels = { label: pctOf(c, hi52) > -3 ? 'Near the 52-week high' : pctOf(c, lo52) < 3 ? 'Near the 52-week low' : 'Between the walls', tone: 'mixed', lesson: 6,
    value: '20-day range ' + money(lo20) + ' to ' + money(hi20),
    text: 'The nearest floor (support) is the 20-day low at ' + money(lo20) + ', ' + abs1(pctOf(c, lo20)) + ' below. The nearest ceiling (resistance) is the 20-day high at ' + money(hi20) + ', ' + abs1(pctOf(hi20, c)) + ' above.',
    detail: '52-week range ' + money(lo52) + ' to ' + money(hi52) + '; price is ' + abs1(pctOf(c, hi52)) + ' below the 52-week high.',
    lines: { lo20: r2(lo20), hi20: r2(hi20), lo52: r2(lo52), hi52: r2(hi52) } };

  // Headline
  const head = trend.tone === 'up' ? (above20 ? 'Uptrend, pushing higher' : 'Uptrend, taking a short dip')
    : trend.tone === 'down' ? (above20 ? 'Downtrend, bouncing' : 'Downtrend, still falling')
    : (above20 ? 'No clear trend, short-term buyers ahead' : 'No clear trend, short-term sellers ahead');

  // Learning checklist: four boxes a call buyer would want ticked
  const boxes = [
    { q: 'Is the big trend up? (price above the 200-day)', yes: up200 },
    { q: 'Is the short term up? (price above the 20-day)', yes: above20 },
    { q: 'Is momentum positive but not stretched? (RSI 50 to 70)', yes: rsi >= 50 && rsi <= 70 },
    { q: 'Is MACD above its signal line?', yes: mUp },
  ];
  const ticks = boxes.filter(b => b.yes).length;

  const setups = findSetups(rows, { rsi, mUp, mi, atrPct });
  const watch = watchList({ c, ema20: r.ema20, sma50: r.sma50, sma200: r.sma200, atr: r.atr14, rsi, hi20, lo20, hi52, lo52, macdFresh: mi === n - 1, mUp });

  return { day: r.d, close: r2(c), prevClose: r2(p.c), chgPct: r2(pctOf(c, p.c)), vix: r2(vix), watch, setups,
    atr: r2(r.atr14), levels: { e20: r2(r.ema20), s50: r2(r.sma50), s200: r2(r.sma200), hi20: r2(hi20), lo20: r2(lo20), hi52: r2(hi52), lo52: r2(lo52) },
    headline: head, tone: trend.tone,
    summary: sym + ' closed at ' + money(c) + ' on ' + r.d + ' (' + pc(pctOf(c, p.c)) + '). ' + head + '. ' + ticks + ' of 4 boxes lean up.',
    cards: { trend, short, rsi: rsiCard, macd: macdCard, swing, levels },
    checklist: { boxes, ticks, verdict: ticks === 4 ? 'All four lean up: the chart favors buyers.' : ticks === 0 ? 'None lean up: the chart favors sellers.' : ticks >= 3 ? 'Mostly leaning up, with one warning.' : ticks <= 1 ? 'Mostly leaning down.' : 'Split two and two: the chart is undecided.' } };
}

function entry(sym, rows, read, keep) {
  return Object.assign({ sym }, NAMES[sym], { read,
    bars: rows.slice(-keep).map(x => ({ d: x.d, o: r2(x.o), h: r2(x.h), l: r2(x.l), c: r2(x.c), e20: r2(x.ema20), s50: r2(x.sma50), s200: r2(x.sma200),
      rsi: r2(x.rsi14), macd: r2(x.macd), sig: r2(x.macdSig), hist: r2(x.macdh) })) });
}

// SPY and QQQ for the Tracker (260 sessions each).
function build(file, nowMs) {
  return buildAll(file, nowMs).tracker;
}

// 20-day realized volatility (annualized), for the Screener's implied-vs-realized column.
function rv20(rows) {
  if (!rows || rows.length < 21) return null;
  const r = [];
  for (let i = rows.length - 20; i < rows.length; i++) r.push(Math.log(rows[i].c / rows[i - 1].c));
  const m = r.reduce((a, x) => a + x, 0) / r.length;
  const v = r.reduce((a, x) => a + (x - m) * (x - m), 0) / (r.length - 1);
  return Math.round(Math.sqrt(v * 252) * 10000) / 10000;
}

// Everything: { tracker (SPY, QQQ), names: { SYM: entry with 130 sessions }, screen: one small row per name }.
function buildAll(file, nowMs) {
  const tracker = { updatedAt: nowMs, source: (file && file.source) || 'yahoo', names: {} };
  const names = {}, rowsOut = [];
  if (!file || !file.bars) return { tracker, names, screen: { updatedAt: nowMs, day: null, rows: [] } };
  let day = null;
  ALL.forEach(sym => {
    const bars = P.finished(file.bars[sym] || [], nowMs), vol = P.finished(file.bars[NAMES[sym].vol] || [], nowMs);
    if (bars.length < 210) return;
    const rows = P.indicators(bars);
    const read = analyze(rows, vol, sym);
    if (!read) return;
    read.play = Play.playFor(sym, bars);   // 12/22: the Pro play card's rule, side and next-close triggers
    if (sym === 'SPY' || sym === 'QQQ') tracker.names[sym] = entry(sym, rows, read, KEEP_BARS);
    names[sym] = entry(sym, rows, read, 130);
    if (!day || read.day > day) day = read.day;
    rowsOut.push({ sym, name: NAMES[sym].name, day: read.day, close: read.close, chgPct: read.chgPct, headline: read.headline, tone: read.tone,
      ticks: read.checklist.ticks, play: read.play ? read.play.side : null, next: read.play ? read.play.next : null, rsi: r2(rows[rows.length - 1].rsi14), atr: read.atr, levels: read.levels, rv20: rv20(rows),
      setups: read.setups.map(x => ({ key: x.key, label: x.label, why: x.why })) });
  });
  return { tracker, names, screen: { updatedAt: nowMs, day, setupNames: SETUPS, rows: rowsOut } };
}

module.exports = { rv20, analyze, build, buildAll, findSetups, NAMES, SCREEN, SETUPS, crossWhen, watchList };

if (require.main === module) {
  const barsPath = process.argv[2] || '/tmp/ta-bars.json', outPath = process.argv[3] || 'data/snap/ta-tracker.json';
  const dir = require('path').dirname(outPath);
  let file = null;
  try { file = JSON.parse(fs.readFileSync(barsPath, 'utf8')); } catch (e) { console.log('no bars: ' + e.message); process.exit(0); }
  const all = buildAll(file, Date.now()), out = all.tracker;
  if (!Object.keys(out.names).length) { console.log('no name had enough bars: ' + outPath + ' left as is'); process.exit(0); }
  let prev = null; try { prev = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch (e) { prev = null; }
  let prevScreen = null; try { prevScreen = JSON.parse(fs.readFileSync(dir + '/ta-screen.json', 'utf8')); } catch (e) { prevScreen = null; }
  const same = prev && prevScreen && prevScreen.day === all.screen.day && prevScreen.rows.length === all.screen.rows.length
    && Object.keys(out.names).every(s => prev.names && prev.names[s] && prev.names[s].read.day === out.names[s].read.day);
  if (same) { console.log('same session: ' + outPath + ' left as is'); process.exit(0); }
  fs.writeFileSync(outPath, JSON.stringify(out));
  fs.mkdirSync(dir + '/ta', { recursive: true });
  Object.keys(all.names).forEach(s => fs.writeFileSync(dir + '/ta/' + s + '.json', JSON.stringify(all.names[s])));
  fs.writeFileSync(dir + '/ta-screen.json', JSON.stringify(all.screen));
  console.log('wrote ' + outPath + ', ' + Object.keys(all.names).length + ' name files, ta-screen.json (' + all.screen.rows.reduce((a, r) => a + r.setups.length, 0) + ' setups): '
    + Object.keys(out.names).map(s => s + ' ' + out.names[s].read.day + ' ' + out.names[s].read.headline).join('; '));
}
