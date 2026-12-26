/* Tap-to-explain (12/22): one shared panel and one set of explanations for every number on the Chart Tracker pages.
   A number becomes tappable with Explain.attr(key, data) in its markup. Tapping (or Enter/Space) opens a panel with:
   the value now, what it is compared with, what it means, what would flip it, the kind of number (quoted, calculated
   from quotes, or a model estimate), how it is worked out with today's actual inputs, the source with its time and a
   public page, and the matching lesson. The working uses the same stored inputs as the number on the page; a test
   checks they match. Works in the browser (window.Explain) and in Node for the math (module.exports). */
(function () {
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f2(x) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(2); }
  function pct(x, d) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(d == null ? 1 : d) + '%'; }
  function money(n) { if (n == null || !isFinite(n)) return '—'; var a = Math.abs(n); return (n < 0 ? '−$' : '$') + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'K' : a.toFixed(2)); }
  function int(n) { return n == null || !isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'); }
  function when(ms) { if (!ms) return ''; try { return new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return ''; } }
  function dayStr(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  // A mid can have three decimals (bid and ask in cents, halved); show them so the sum in the working adds up exactly.
  function fm(x) { if (x == null || !isFinite(x)) return '—'; var t = Number(x).toFixed(3); return /0$/.test(t) ? Number(x).toFixed(2) : t; }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }

  // ---------- public pages for the same data ----------
  function sy(s) { return encodeURIComponent(String(s || '').toUpperCase()); }
  var SRC = {
    bars: function (s) { return { name: 'Yahoo Finance daily prices (via yfinance), read after each close', url: 'https://finance.yahoo.com/quote/' + sy(s) + '/history/', label: 'Yahoo Finance price history for ' + s }; },
    quote: function (s) { return { name: 'Yahoo Finance quote through the desk\u2019s price service, about 15 minutes delayed', url: 'https://finance.yahoo.com/quote/' + sy(s) + '/', label: 'Yahoo Finance quote for ' + s }; },
    chain: function (s, exp) {
      var u = 'https://finance.yahoo.com/quote/' + sy(s) + '/options/';
      if (exp) u += '?date=' + Math.round(Date.parse(exp + 'T00:00:00Z') / 1000);
      return { name: 'Yahoo Finance option chain (via yfinance), saved by the desk every 15 minutes in market hours', url: u, label: 'Yahoo Finance options for ' + s + (exp ? ', ' + dayStr(exp) : '') };
    },
    desk: function (file) { return { name: 'Worked out by the desk from the files above and stored in ' + file + ' (public on GitHub)', url: 'https://github.com/Keyvaniath/bpleone-options-desk/blob/main/' + file, label: file }; }
  };
  var KIND = { quote: 'Quoted value', calc: 'Calculated from quotes', model: 'Model estimate' };

  // ---------- the math behind Pro numbers, from the stored inputs (same as the snapshot) ----------
  var W = {
    expMove: function (w, spot) { if (!w || w.callMid == null || w.putMid == null) return null; var d = w.callMid + w.putMid; return { dollars: r2(d), pct: spot > 0 ? r2(d / spot * 100) : null }; },
    frontIV: function (w) { if (!w) return null; var a = [w.callIV, w.putIV].filter(function (x) { return x > 0; }); return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length * 1000) / 1000 : null; },
    iv30: function (w) { if (!w || !w.ivs || !w.ivs.length) return null; return Math.round(w.ivs.reduce(function (x, y) { return x + y; }, 0) / w.ivs.length * 1000) / 1000; },
    pcOI: function (w) { return w && w.callOI > 0 ? r2(w.putOI / w.callOI) : null; },
    pcVol: function (fl) { return fl && fl.callVol > 0 ? r2(fl.putVol / fl.callVol) : null; },
    net: function (fl) { var t = fl ? fl.callDollar + fl.putDollar : 0; return t > 0 ? Math.round((fl.callDollar - fl.putDollar) / t * 1000) / 1000 : null; },
    flip: function (fw) { if (!fw) return null; var s0 = fw.below[0], g0 = fw.below[1], s1 = fw.above[0], g1 = fw.above[1]; return g1 === g0 ? s0 : r2(s0 + (0 - g0) * (s1 - s0) / (g1 - g0)); },
    walls: function (byStrike) { var cw = null, pw = null, c = 0, p = 0; (byStrike || []).forEach(function (r) { if (r[1] > c) { c = r[1]; cw = r[0]; } if (r[1] < p) { p = r[1]; pw = r[0]; } }); return { callWall: cw, putWall: pw, callG: c, putG: p }; },
    ivRv: function (iv30, rv) { return iv30 > 0 && rv > 0 ? Math.round(iv30 / rv * 100) / 100 : null; }   // both as fractions, as the tile (pro-options volRead)
  };

  // ---------- explanations ----------
  // Each returns { title, value, kind, compare, meaning, flip, work: [lines], formula, chart, sources: [], lesson }.
  var DEF = {
    // Today: the four checks (values are the last daily bar, the same row the check was read from)
    chk200: function (d) {
      var gap = (d.close / d.s200 - 1) * 100;
      return { title: 'Big trend up? (' + d.sym + ' vs its 200-day average)', value: (d.yes ? 'Yes' : 'No') + ': close ' + f2(d.close) + ' vs ' + f2(d.s200), kind: 'calc',
        compare: 'The 200-day average, ' + f2(d.s200) + '. The close is ' + pct(Math.abs(gap), 2) + ' ' + (gap >= 0 ? 'above' : 'below') + ' it.',
        meaning: d.yes ? 'Price is above its long-term average: the big trend leans up.' : 'Price is below its long-term average: the big trend is not up right now.',
        flip: d.yes ? 'A close below ' + f2(d.s200) + ' would turn this to No.' : 'A close above ' + f2(d.s200) + ' would turn this to Yes.',
        formula: '200-day average = the sum of the last 200 daily closes ÷ 200. The check is Yes when the close is above it.',
        work: ['Close ' + f2(d.close) + (d.close > d.s200 ? ' > ' : ' ≤ ') + f2(d.s200) + ' → ' + (d.yes ? 'Yes' : 'No')],
        chart: spark(d.closes, [{ y: d.s200, label: '200-day ' + f2(d.s200) }], 'Close, last ' + (d.closes || []).length + ' sessions'),
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta/' + d.sym + '.json')], asOf: d.day, lesson: ['learn.html#l2', 'Lesson 2 · Trend and moving averages'] };
    },
    chk20: function (d) {
      var gap = (d.close / d.e20 - 1) * 100;
      return { title: 'Short term up? (' + d.sym + ' vs its 20-day average)', value: (d.yes ? 'Yes' : 'No') + ': close ' + f2(d.close) + ' vs ' + f2(d.e20), kind: 'calc',
        compare: 'The 20-day exponential average, ' + f2(d.e20) + '. The close is ' + pct(Math.abs(gap), 2) + ' ' + (gap >= 0 ? 'above' : 'below') + ' it.',
        meaning: d.yes ? 'Price is above its short-term average: recent buyers are in control.' : 'Price is below its short-term average: recent sellers are in control.',
        flip: d.yes ? 'A close below ' + f2(d.e20) + ' would turn this to No.' : 'A close above ' + f2(d.e20) + ' would turn this to Yes.',
        formula: '20-day exponential average: each day it moves 2 ÷ 21 (about 9.5%) of the way from yesterday\u2019s average to today\u2019s close, so recent days count more. Yes when the close is above it.',
        work: ['Close ' + f2(d.close) + (d.close > d.e20 ? ' > ' : ' ≤ ') + f2(d.e20) + ' → ' + (d.yes ? 'Yes' : 'No')],
        chart: spark(d.closes ? d.closes.slice(-40) : null, [{ y: d.e20, label: '20-day ' + f2(d.e20) }], 'Close, last 40 sessions'),
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta/' + d.sym + '.json')], asOf: d.day, lesson: ['learn.html#l2', 'Lesson 2 · Trend and moving averages'] };
    },
    chkRsi: function (d) {
      var zone = d.rsi > 70 ? 'above 70 (stretched)' : d.rsi >= 50 ? 'between 50 and 70' : d.rsi >= 30 ? 'between 30 and 50' : 'below 30 (washed out)';
      return { title: 'Healthy momentum? (RSI 14)', value: 'RSI ' + f2(d.rsi) + ' → ' + (d.yes ? 'Yes' : 'No'), kind: 'calc',
        compare: 'The 50 and 70 marks. RSI is ' + zone + '.',
        meaning: d.yes ? 'Up days have outweighed down days without being overdone.' : d.rsi > 70 ? 'Momentum is strong but stretched: moves this far often pause.' : 'Down days have outweighed up days lately.',
        flip: d.yes ? 'RSI falling below 50 or rising above 70 would turn this to No.' : d.rsi > 70 ? 'RSI easing back under 70 (and staying above 50) would turn this to Yes.' : 'RSI rising back above 50 would turn this to Yes.',
        formula: 'RSI = 100 − 100 ÷ (1 + average gain ÷ average loss) over 14 sessions (Wilder smoothing). Yes when it is from 50 to 70.',
        work: ['RSI ' + f2(d.rsi) + (d.yes ? ' is from 50 to 70' : ' is outside 50 to 70') + ' → ' + (d.yes ? 'Yes' : 'No')],
        chart: spark(d.hist, [{ y: 70, label: '70' }, { y: 50, label: '50' }], 'RSI, last ' + (d.hist || []).length + ' sessions', 0, 100),
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta/' + d.sym + '.json')], asOf: d.day, lesson: ['learn.html#l3', 'Lesson 3 · RSI: momentum'] };
    },
    chkMacd: function (d) {
      return { title: 'Momentum turning up? (MACD)', value: 'MACD ' + f2(d.macd) + ' vs signal ' + f2(d.sig) + ' → ' + (d.yes ? 'Yes' : 'No'), kind: 'calc',
        compare: 'The signal line, ' + f2(d.sig) + '. The gap (histogram) is ' + f2(d.macd - d.sig) + '.',
        meaning: d.yes ? 'Short-term momentum is rising faster than its recent pace.' : 'Short-term momentum is fading against its recent pace.',
        flip: d.yes ? 'MACD dropping below its signal line would turn this to No.' : 'MACD rising above its signal line would turn this to Yes.',
        formula: 'MACD = 12-day exponential average − 26-day exponential average of the close. Signal = 9-day exponential average of MACD. Yes when MACD is above the signal.',
        work: ['MACD ' + f2(d.macd) + (d.macd > d.sig ? ' > ' : ' ≤ ') + 'signal ' + f2(d.sig) + ' → ' + (d.yes ? 'Yes' : 'No')],
        chart: lines2(d.series, 'MACD (solid) and signal (dashed), last ' + (d.series || []).length + ' sessions'),
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta/' + d.sym + '.json')], asOf: d.day, lesson: ['learn.html#l4', 'Lesson 4 · MACD: momentum turning'] };
    },
    watch: function (d) {
      var names = { s200: 'the 200-day average', s50: 'the 50-day average', e20: 'the 20-day average', hi20: 'the 20-day high', lo20: 'the 20-day low', hi52: 'the 52-week high', lo52: 'the 52-week low' };
      var how = { s200: 'the average of the last 200 daily closes', s50: 'the average of the last 50 daily closes', e20: 'the 20-day exponential average of the close', hi20: 'the highest high of the last 20 sessions', lo20: 'the lowest low of the last 20 sessions', hi52: 'the highest high of the last 52 weeks', lo52: 'the lowest low of the last 52 weeks' };
      var up = d.price > d.close;
      return { title: 'Price to watch: ' + (names[d.kind] || 'a key level'), value: '$' + f2(d.price) + ', ' + pct(d.distPct) + ' ' + (up ? 'above' : 'below') + ' the close', kind: 'calc',
        compare: 'The last close, ' + f2(d.close) + '.', meaning: d.text, flip: 'This is the flip point itself: a daily close past $' + f2(d.price) + ' changes the read.',
        formula: 'The level is ' + (how[d.kind] || 'a level from the daily bars') + '. Distance = level ÷ close − 1.',
        work: [f2(d.price) + ' ÷ ' + f2(d.close) + ' − 1 = ' + pct((d.price / d.close - 1) * 100, 2)],
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta/' + d.sym + '.json')], asOf: d.day, lesson: ['learn.html#l6', 'Lesson 6 · Support and resistance'] };
    },
    line: function (d) {
      var t = { price: ['Price, last 6 months', 'The daily close.'], s50: ['50-day average', 'The average of the last 50 daily closes.'], s200: ['200-day average', 'The average of the last 200 daily closes.'] }[d.which];
      var gap = d.which === 'price' ? null : (d.close / d.value - 1) * 100;
      return { title: t[0], value: '$' + f2(d.value) + (d.which === 'price' ? ' at the ' + dayStr(d.day) + ' close' : ''), kind: d.which === 'price' ? 'quote' : 'calc',
        compare: gap == null ? 'The 50-day average ' + f2(d.s50) + ' and the 200-day average ' + f2(d.s200) + '.' : 'The close ' + f2(d.close) + ' is ' + pct(Math.abs(gap), 2) + ' ' + (gap >= 0 ? 'above' : 'below') + ' this line.',
        meaning: d.which === 'price' ? 'The line the averages are measured against.' : d.which === 's50' ? 'The medium-term trend. Price above it leans up.' : 'The long-term trend. Price above it leans up.',
        flip: d.which === 'price' ? 'Crossing either average changes the trend read.' : 'A close ' + (gap >= 0 ? 'below ' : 'above ') + f2(d.value) + ' flips which side of this line price is on.',
        formula: t[1], work: d.which === 'price' ? [] : ['Gap = ' + f2(d.close) + ' ÷ ' + f2(d.value) + ' − 1 = ' + pct(gap, 2)],
        sources: [SRC.bars(d.sym)], asOf: d.day, lesson: ['learn.html#l2', 'Lesson 2 · Trend and moving averages'] };
    },
    atr: function (d) {
      return { title: 'A normal day (ATR 14)', value: '±' + pct(d.atr / d.close * 100) + ' (±$' + f2(d.atr) + ')', kind: 'calc',
        compare: 'The close, ' + f2(d.close) + '. A normal day ends between ' + f2(d.close - d.atr) + ' and ' + f2(d.close + d.atr) + '.',
        meaning: 'Moves smaller than this are ordinary noise; bigger ones are news.', flip: 'It rises when days get wilder and falls when they calm down.',
        formula: 'ATR = the average of the true range (high − low, stretched to include a gap from the prior close) over 14 sessions.',
        work: [f2(d.atr) + ' ÷ ' + f2(d.close) + ' = ' + pct(d.atr / d.close * 100, 2)],
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta/' + d.sym + '.json')], asOf: d.day, lesson: ['learn.html#l5', 'Lesson 5 · How much it swings'] };
    },
    quote: function (d) {
      return { title: d.sym + ' price now', value: '$' + f2(d.last) + ' (' + (d.chg >= 0 ? '+' : '') + pct(d.chg, 2) + ' since the last close)', kind: 'quote',
        compare: 'The ' + dayStr(d.day) + ' close, ' + f2(d.close) + '.', meaning: 'The latest delayed trade price.', flip: '',
        formula: 'Change = latest price ÷ last close − 1.', work: [f2(d.last) + ' ÷ ' + f2(d.close) + ' − 1 = ' + pct(d.chg, 2)],
        sources: [SRC.quote(d.sym)], asOfMs: d.at, lesson: ['learn.html#l1', 'Lesson 1 · Reading a price bar'] };
    },
    pick: function (d) {
      return { title: 'Daily practice pick for ' + d.sym, value: d.headline, kind: 'calc',
        compare: 'The rule\u2019s own conditions at the ' + dayStr(d.day) + ' close.', meaning: (d.reasons || []).join(' · ') || 'No setup.',
        flip: 'A new pick comes only from a close. While a pick is open, a new signal is not a new trade.',
        formula: d.ruleText || '', work: (d.reasons || []).concat(d.side ? ['Result at the ' + dayStr(d.day) + ' close: ' + (d.side === 'none' ? 'no setup' : d.side + ' signal') + (d.openPick && d.side !== 'none' ? ' (not a new trade: a pick is already open)' : '')] : []),
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta-pick.json')], asOf: d.day, lesson: ['ta-pick.html', 'Pick & Record: the steps, levels and record'] };
    },
    // Pro options (det = options-flow detail for the name; fl = its flow row)
    pxMove: function (d) {
      var w = d.det.work && d.det.work.expMove, x = W.expMove(w, d.det.spot);
      return { title: 'Expected move by ' + dayStr(d.det.front), value: '±' + pct(d.det.expMovePct, 2) + ' (±$' + f2(d.det.expMove) + ')', kind: 'calc',
        compare: 'The price, ' + f2(d.det.spot) + ': a range of ' + f2(d.det.spot - d.det.expMove) + ' to ' + f2(d.det.spot + d.det.expMove) + '.',
        meaning: 'What the at-the-money straddle costs: the size of move options are priced for by that expiry. About two times in three the close lands inside it, if the pricing is right.',
        flip: 'It grows when options get more expensive (more fear) and shrinks as the expiry nears.',
        formula: 'Expected move = at-the-money call mid + at-the-money put mid, for the front expiry. Mid = (bid + ask) ÷ 2.',
        work: x ? ['$' + w.k + ' call mid ' + fm(w.callMid) + ' (bid ' + f2(w.callBid) + ', ask ' + f2(w.callAsk) + ') + $' + w.k + ' put mid ' + fm(w.putMid) + ' (bid ' + f2(w.putBid) + ', ask ' + f2(w.putAsk) + ') = $' + fm(w.callMid + w.putMid) + (fm(w.callMid + w.putMid) !== f2(x.dollars) ? ', rounded to $' + f2(x.dollars) : ''), '$' + f2(x.dollars) + ' ÷ ' + f2(d.det.spot) + ' = ' + pct(x.pct, 2)] : null,
        sources: [SRC.chain(d.sym, d.det.front), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l5', 'Lesson 5 · How much it swings'] };
    },
    pxIv30: function (d) {
      var w = d.det.work && d.det.work.iv30, x = W.iv30(w);
      return { title: '30-day implied volatility', value: pct(d.det.iv30 * 100), kind: 'calc',
        compare: 'The front expiry\u2019s IV, ' + pct(d.det.frontIV * 100) + '.', meaning: 'The yearly swing option prices imply. ' + pct(d.det.iv30 * 100) + ' a year is about ±' + pct(d.det.iv30 * 100 / Math.sqrt(252), 2) + ' on a normal day.',
        flip: 'Rises when traders pay up for protection, falls when they relax.',
        formula: 'IV 30 = the average implied volatility of the at-the-money call and put on the expiry closest to 30 days out. The desk works out each strike\u2019s IV from the middle of its bid and ask, at the stock price the option prices imply, so the call and the put agree.',
        work: x != null ? ['Expiry ' + dayStr(w.exp) + ' (' + w.dte + ' days), $' + w.k + ' strike: (' + w.ivs.map(function (v) { return pct(v * 100, 2); }).join(' + ') + ') ÷ ' + w.ivs.length + ' = ' + pct(x * 100)] : null,
        sources: [SRC.chain(d.sym, w ? w.exp : null), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l5', 'Lesson 5 · How much it swings'] };
    },
    pxIvRv: function (d) {
      var x = W.ivRv(d.det.iv30, d.rv);
      return { title: 'IV vs real moves', value: x == null ? '—' : x.toFixed(2) + '×', kind: 'calc',
        compare: 'IV ' + pct(d.det.iv30 * 100) + ' against the last 20 days\u2019 actual swings, ' + pct(d.rv * 100) + '.',
        meaning: x == null ? 'Needs the daily chart read.' : x >= 1.25 ? 'Options price bigger swings than the last 20 days had: options look expensive.' : x <= 0.85 ? 'Options price smaller swings than the last 20 days had: options look cheap.' : 'Options price about the swings the last 20 days had.',
        flip: 'Above 1.25 reads expensive, below 0.85 reads cheap.', formula: 'IV ÷ real = 30-day IV ÷ the 20-day realized volatility (the standard deviation of 20 daily log returns × √252).',
        work: x == null ? null : [pct(d.det.iv30 * 100) + ' ÷ ' + pct(d.rv * 100) + ' = ' + x.toFixed(2) + '×'],
        sources: [SRC.chain(d.sym), SRC.bars(d.sym)], asOfMs: d.updatedAt, lesson: ['learn.html#l5', 'Lesson 5 · How much it swings'] };
    },
    pxIvRank: function (d) {
      var r = d.rank;
      return { title: 'IV rank', value: r && r.ready ? Math.round(r.rank) + ' (percentile ' + Math.round(r.pct) + ')' : 'building: ' + (r ? r.days || 0 : 0) + ' of 20 days', kind: 'calc',
        compare: 'This name\u2019s own 30-day IV over the days the desk has saved (up to a year).', meaning: 'Where today\u2019s IV sits in its own range: 0 is the lowest seen, 100 the highest.',
        flip: 'Shows once 20 days of IV are saved.', formula: 'IV rank = (IV today − lowest IV) ÷ (highest IV − lowest IV) × 100, over the saved days. Percentile = the share of saved days with lower IV.',
        work: r && r.lo != null ? (r.ready ? ['(' + pct(r.iv * 100) + ' − ' + pct(r.lo * 100) + ') ÷ (' + pct(r.hi * 100) + ' − ' + pct(r.lo * 100) + ') × 100 = ' + Math.round(r.rank)] : ['So far: ' + r.days + ' saved days, IV from ' + pct(r.lo * 100) + ' to ' + pct(r.hi * 100) + ', today ' + pct(r.iv * 100) + '. The rank shows at 20 days.']) : null,
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/iv-history.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l5', 'Lesson 5 · How much it swings'] };
    },
    pxMaxPain: function (d) {
      var w = d.det.work && d.det.work.maxPain;
      return { title: 'Max pain, ' + dayStr(d.det.front), value: '$' + d.det.maxPain + ' (' + pct((d.det.maxPain / d.det.spot - 1) * 100, 1) + ' from here)', kind: 'calc',
        compare: 'The price, ' + f2(d.det.spot) + '.', meaning: 'The expiry price at which option holders, all together, would be owed the least. Some traders watch for prices to drift toward it into expiry; that is a belief, not a rule.',
        flip: 'It moves as open interest changes during the day.',
        formula: 'For each strike S on the front expiry: owed = Σ calls\u2019 open interest × max(0, S − strike) + Σ puts\u2019 open interest × max(0, strike − S), × 100. Max pain is the S with the smallest total.',
        work: w ? ['At $' + w.strike + ' holders would be owed ' + money(w.owedAtMaxPain) + ' in total (the smallest of any strike).', 'At the at-the-money strike $' + w.atmStrike + ' they would be owed ' + money(w.owedAtAtm) + '.', w.contracts + ' contracts with open interest on ' + dayStr(w.front) + ' went in.'] : null,
        sources: [SRC.chain(d.sym, d.det.front), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l6', 'Lesson 6 · Support and resistance'] };
    },
    pxPcOI: function (d) {
      var w = d.det.work && d.det.work.pcOI ? d.det.work.pcOI : d.fl ? { callOI: d.fl.callOI, putOI: d.fl.putOI } : null, x = W.pcOI(w);
      return { title: 'Put/call open interest', value: f2(d.det.pcOI), kind: 'calc', compare: '1.00 means as many puts as calls are open.',
        meaning: d.det.pcOI > 1 ? 'More puts than calls are open: more hedging or bets on a fall.' : 'More calls than puts are open.', flip: 'Crossing 1.00 flips which side holds more contracts.',
        formula: 'Put/call OI = total put open interest ÷ total call open interest, all expiries within 60 days, leaving out contracts more than 10% in the money.',
        work: x != null ? [int(w.putOI) + ' puts ÷ ' + int(w.callOI) + ' calls = ' + f2(x)] : null,
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l7', 'Lesson 7 · Putting it together'] };
    },
    pxPcVol: function (d) {
      var x = W.pcVol(d.fl);
      return { title: 'Put/call volume today', value: d.fl ? f2(d.fl.pcVol) : '—', kind: 'calc', compare: '1.00 means as many puts as calls traded.',
        meaning: d.fl && d.fl.pcVol > 1 ? 'More puts than calls traded today.' : 'More calls than puts traded today.', flip: 'Crossing 1.00 flips the lean.',
        formula: 'Put/call volume = puts traded today ÷ calls traded today (same contract filter as open interest).',
        work: x != null ? [int(d.fl.putVol) + ' ÷ ' + int(d.fl.callVol) + ' = ' + f2(x)] : null,
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l7', 'Lesson 7 · Putting it together'] };
    },
    pxNet: function (d) {
      var x = W.net(d.fl);
      return { title: 'Net premium today', value: d.fl ? (d.fl.netDollarPct >= 0 ? '+' : '') + Math.round(d.fl.netDollarPct * 100) + '%' : '—', kind: 'calc',
        compare: '±15% is the line for a lean; inside it reads balanced.', meaning: 'Which side more money went into today, by premium. A daily total from the chain: it cannot tell buyers from sellers.',
        flip: 'Crossing +15% or −15% changes the lean.', formula: 'Premium = volume × mid × 100 per contract. Net = (call premium − put premium) ÷ (call premium + put premium).',
        work: x != null ? ['(' + money(d.fl.callDollar) + ' − ' + money(d.fl.putDollar) + ') ÷ (' + money(d.fl.callDollar) + ' + ' + money(d.fl.putDollar) + ') = ' + (x >= 0 ? '+' : '') + Math.round(x * 100) + '%'] : null,
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l7', 'Lesson 7 · Putting it together'] };
    },
    pxGamma: function (d) {
      var g = d.det.gex || {};
      return { title: 'Dealer gamma', value: money(g.total) + ' per 1% move', kind: 'model',
        compare: 'Zero. Positive tends to damp moves; negative tends to add to them.', meaning: (g.total >= 0 ? 'Positive: dealers who hedge would sell into rises and buy dips, which tends to damp moves.' : 'Negative: dealers who hedge would chase moves, which tends to add to them.'),
        flip: 'It turns negative if price moves past the gamma flip near $' + f2(g.flip) + '.',
        formula: 'Model estimate. For every contract within ±25% of the price and 60 days: Black-Scholes gamma × open interest × 100 × price² × 1%, counted plus for calls and minus for puts. Assumption: dealers own the calls and are short the puts, and a 4% rate.',
        work: g.contracts ? [g.contracts + ' contracts went in (strikes within ±' + Math.round((g.band || 0.25) * 100) + '% of ' + f2(d.det.spot) + ').', 'Total ' + money(g.total) + '.'] : null,
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l7', 'Lesson 7 · Putting it together'] };
    },
    pxCallWall: function (d) { return wall(d, 'call'); },
    pxPutWall: function (d) { return wall(d, 'put'); },
    pxFlip: function (d) {
      var g = d.det.gex || {}, x = W.flip(g.flipWork);
      return { title: 'Gamma flip', value: '$' + f2(g.flip), kind: 'model', compare: 'The price, ' + f2(d.det.spot) + ' (' + pct((g.flip / d.det.spot - 1) * 100, 2) + ' away).',
        meaning: 'The price where estimated dealer gamma changes sign. Above it, hedging tends to damp moves; below it, to add to them.',
        flip: 'Recomputed with each snapshot as open interest and prices change.',
        formula: 'Model estimate, assuming dealers own the calls and are short the puts (as for dealer gamma). Total dealer gamma is recomputed at prices from −12% to +12% in 0.5% steps; the flip is where it crosses zero (straight line between the two steps either side).',
        work: x != null ? ['At $' + f2(g.flipWork.below[0]) + ' gamma is ' + money(g.flipWork.below[1]) + '; at $' + f2(g.flipWork.above[0]) + ' it is ' + money(g.flipWork.above[1]) + '.', 'Zero crossing: ' + f2(g.flipWork.below[0]) + ' + (0 − ' + money(g.flipWork.below[1]) + ') × (' + f2(g.flipWork.above[0]) + ' − ' + f2(g.flipWork.below[0]) + ') ÷ (' + money(g.flipWork.above[1]) + ' − ' + money(g.flipWork.below[1]) + ') = $' + f2(x)] : null,
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l7', 'Lesson 7 · Putting it together'] };
    },
    pxUnusual: function (d) {
      var rule = (d.det.work && d.det.work.rule) || { unusualMinVol: 100, unusualMinPrem: 50000, itmMax: 0.1 };
      var rows = d.unusual || [];
      var big = d.fl ? (d.fl.unusualBig != null ? d.fl.unusualBig : d.fl.unusual) : null;
      return { title: 'Unusual contracts today', value: int(big) + ' flagged', kind: 'calc',
        compare: 'Each contract\u2019s own open interest.', meaning: 'Contracts that traded more today than were open coming in: new positions, or the same contracts turning over. It cannot tell buyers from sellers.',
        flip: 'The count resets each day.', formula: 'Flagged when today\u2019s volume > open interest, volume ≥ ' + rule.unusualMinVol + ' and premium ≥ ' + money(rule.unusualMinPrem) + ', leaving out contracts more than ' + Math.round(rule.itmMax * 100) + '% in the money. The list shows the biggest by premium.' + (d.fl && d.fl.unusualBig != null && d.fl.unusual > d.fl.unusualBig ? ' Another ' + int(d.fl.unusual - d.fl.unusualBig) + ' traded above their open interest with less premium and are not counted.' : ''),
        list: rows.map(function (u) { return (u.t === 'C' ? 'Call ' : 'Put ') + '$' + u.k + ' ' + dayStr(u.exp) + ': volume ' + int(u.vol) + ' vs open interest ' + int(u.oi) + ' (' + (u.volOi != null ? u.volOi + '×' : '—') + '), ' + money(u.prem) + ' premium at mid ' + f2(u.mid); }),
        sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l7', 'Lesson 7 · Putting it together'] };
    },
    // Pick page and Practice
    pkLevel: function (d) {
      return { title: (d.which === 'stop' ? 'Stop' : 'Target') + ' for the ' + d.sym + ' ' + d.side, value: '$' + f2(d.level), kind: 'calc',
        compare: 'The starting price, ' + (d.basis || 'the actual open') + ', ' + f2(d.base) + (d.price ? ', and the latest price ' + f2(d.price) : '') + '.',
        meaning: d.which === 'stop' ? 'Where the rule sells at a loss.' : 'Where the rule takes the win.', flip: 'Touched once during a session, it stays touched for that pick.',
        formula: (d.which === 'stop' ? 'Stop' : 'Target') + ' = ' + (d.basis || 'the actual open') + ' ' + (d.side === 'call' ? (d.which === 'stop' ? '−' : '+') : (d.which === 'stop' ? '+' : '−')) + ' ' + d.mult + ' × ATR (14 days, from the signal day). Until the open is in, the levels use ' + 'the last close or the premarket price and move to the actual open once it is. These are ' + d.sym + '\u2019s own prices, not the option\u2019s.',
        work: [f2(d.base) + ' ' + (d.side === 'call' ? (d.which === 'stop' ? '−' : '+') : (d.which === 'stop' ? '+' : '−')) + ' ' + d.mult + ' × ' + f2(d.atr) + ' = ' + f2(d.level)],
        sources: [SRC.bars(d.sym), SRC.desk('data/snap/ta-pick.json')], lesson: ['learn.html#l8', 'Lesson 8 · Risk: stops and size'] };
    },
    pkScore: function (d) {
      return { title: 'How a pick is scored', value: d.value, kind: 'model', compare: 'Zero: a pick that loses after costs counts as a loss.',
        meaning: 'Each graded pick\u2019s option result, estimated. The verdict waits for 30 graded picks.', flip: '',
        formula: 'Model estimate: the option is priced with Black-Scholes at the open and at the exit, using VIX (SPY) or VXN (QQQ) as the volatility, less a 3% trading cost. Dollars are for one contract (100 shares).',
        work: d.work || null, sources: [SRC.desk('data/snap/ta-pick.json')], lesson: ['ta-pick.html#scoreboard', 'Pick & Record scoreboard'] };
    },
    prStat: function (d) {
      return { title: d.label, value: d.value, kind: 'calc', compare: d.compare || '', meaning: d.meaning || '', flip: '', formula: d.formula, work: d.work || null,
        sources: [{ name: 'Stored only in this browser (practice account); prices from the desk\u2019s delayed quotes', url: null, label: '' }], lesson: ['learn.html#l8', 'Lesson 8 · Risk: stops and size'] };
    },
    col: function (d) { return { title: d.title, value: d.value || '', kind: d.kind || 'calc', compare: d.compare || '', meaning: d.meaning || '', flip: d.flip || '', formula: d.formula, work: d.work || null, sources: d.sources || [], asOf: d.asOf, asOfMs: d.asOfMs, lesson: d.lesson }; }
  };
  function wall(d, side) {
    var g = d.det.gex || {}, k = side === 'call' ? g.callWall : g.putWall, x = W.walls(g.byStrike);
    var inList = (g.byStrike || []).filter(function (r) { return r[0] === k; })[0];
    return { title: (side === 'call' ? 'Call' : 'Put') + ' wall', value: '$' + k, kind: 'model', compare: 'The price, ' + f2(d.det.spot) + ' (' + pct((k / d.det.spot - 1) * 100, 1) + ' away).',
      meaning: side === 'call' ? 'The strike with the most positive estimated dealer gamma: hedging there tends to slow rises.' : 'The strike with the most negative estimated dealer gamma: hedging there tends to speed up falls.',
      flip: 'Moves as open interest shifts between strikes.', formula: 'Model estimate. Dealer gamma is added up strike by strike (same method as the dealer gamma tile, assuming dealers own the calls and are short the puts); the ' + side + ' wall is the strike with the ' + (side === 'call' ? 'largest positive' : 'most negative') + ' total.',
      work: inList ? ['$' + k + ': ' + money(inList[1]) + ' per 1% move, the ' + (side === 'call' ? 'largest' : 'most negative') + ' of ' + (g.byStrike || []).length + ' strikes shown near the price.'] : ['$' + k + ' is outside the strikes stored near the price, so its total is not shown here.'],
      sources: [SRC.chain(d.sym), SRC.desk('data/snap/options-flow.json')], asOfMs: d.updatedAt, lesson: ['learn.html#l6', 'Lesson 6 · Support and resistance'] };
  }

  // ---------- tiny charts ----------
  function spark(vals, marks, caption, lo, hi) {
    if (!vals || vals.length < 2) return '';
    var W0 = 300, H0 = 90, all = vals.concat((marks || []).map(function (m) { return m.y; }));
    var mn = lo != null ? lo : Math.min.apply(null, all), mx = hi != null ? hi : Math.max.apply(null, all); if (mx === mn) mx = mn + 1;
    var X = function (i) { return 4 + i / (vals.length - 1) * (W0 - 8); }, Y = function (v) { return 6 + (mx - v) / (mx - mn) * (H0 - 12); };
    var h = '<svg viewBox="0 0 ' + W0 + ' ' + H0 + '" class="xp-svg" role="img" aria-label="' + esc(caption) + '">';
    (marks || []).forEach(function (m) { h += '<line x1="0" x2="' + W0 + '" y1="' + Y(m.y) + '" y2="' + Y(m.y) + '" stroke="#b45309" stroke-dasharray="4 3"/><text x="' + (W0 - 4) + '" y="' + (Y(m.y) - 3) + '" text-anchor="end" class="xp-ax">' + esc(m.label) + '</text>'; });
    h += '<path d="' + vals.map(function (v, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(' ') + '" fill="none" stroke="var(--accent, #6d5efc)" stroke-width="2"/>';
    return h + '</svg><div class="xp-cap">' + esc(caption) + '</div>';
  }
  function lines2(series, caption) {
    if (!series || series.length < 2) return '';
    var W0 = 300, H0 = 90, all = []; series.forEach(function (p) { all.push(p[0], p[1]); });
    var mn = Math.min.apply(null, all), mx = Math.max.apply(null, all); if (mx === mn) mx = mn + 1;
    var X = function (i) { return 4 + i / (series.length - 1) * (W0 - 8); }, Y = function (v) { return 6 + (mx - v) / (mx - mn) * (H0 - 12); };
    var path = function (j) { return series.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[j]).toFixed(1); }).join(' '); };
    return '<svg viewBox="0 0 ' + W0 + ' ' + H0 + '" class="xp-svg" role="img" aria-label="' + esc(caption) + '">' + (mn < 0 && mx > 0 ? '<line x1="0" x2="' + W0 + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--border, #ddd)"/>' : '')
      + '<path d="' + path(0) + '" fill="none" stroke="var(--accent, #6d5efc)" stroke-width="2"/><path d="' + path(1) + '" fill="none" stroke="#b45309" stroke-width="1.5" stroke-dasharray="4 3"/></svg><div class="xp-cap">' + esc(caption) + '</div>';
  }

  // ---------- panel ----------
  // REG holds what each tappable number opens. A page that repaints often passes a stable id (e.g. 'pick-stop') so the
  // entry is replaced instead of piling up; without one, numbered ids are used.
  var REG = {}, SEQ = 0, panel = null, lastFocus = null;
  function attr(key, data, id) {
    var k = id ? 'k-' + String(id).replace(/[^\w-]/g, '') : 'n' + (++SEQ);
    REG[k] = { key: key, data: data };
    return ' data-xp="' + k + '" tabindex="0" role="button" aria-haspopup="dialog"';
  }
  function build(key, data) {
    var x = DEF[key] ? DEF[key](data) : null;
    if (!x) return '';
    var asOf = x.asOfMs ? when(x.asOfMs) : x.asOf ? 'the ' + dayStr(x.asOf) + ' close' : '';
    var h = '<div class="xp-top"><div><div class="xp-kind">' + esc(KIND[x.kind] || '') + '</div><h2 class="xp-title" id="xpTitle">' + esc(x.title) + '</h2></div><button class="xp-close" aria-label="Close">×</button></div>'
      + '<div class="xp-value">' + esc(x.value) + '</div>'
      + (x.compare ? '<div class="xp-row"><b>Compared with</b><span>' + esc(x.compare) + '</span></div>' : '')
      + (x.meaning ? '<div class="xp-row"><b>What it means</b><span>' + esc(x.meaning) + '</span></div>' : '')
      + (x.flip ? '<div class="xp-row"><b>What would change it</b><span>' + esc(x.flip) + '</span></div>' : '')
      + (x.chart || '')
      + (x.list && x.list.length ? '<details class="xp-more" open><summary>The contracts (' + x.list.length + ')</summary><ul class="xp-list">' + x.list.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></details>' : '')
      + '<div class="xp-how"><b>How it\u2019s worked out</b>'
      + (x.work && x.work.length ? '<div class="xp-work"><div>' + esc(x.work[x.work.length - 1]) + '</div></div>' : '')
      + '<details class="xp-more"><summary>' + (x.work && x.work.length ? 'Full working' : 'The formula') + '</summary>' + (x.formula ? '<p>' + esc(x.formula) + '</p>' : '')
      + (x.work && x.work.length ? '<div class="xp-work">' + x.work.map(function (w) { return '<div>' + esc(w) + '</div>'; }).join('') + '</div>' : '<p class="xp-dim">The exact inputs for this number are saved from the next options snapshot (market hours); the formula above is what it uses.</p>') + '</details></div>'
      + '<div class="xp-src"><b>Source</b>' + (x.sources || []).map(function (s) { return '<div>' + esc(s.name) + (s.url ? ' · <a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + ' ↗</a>' : '') + '</div>'; }).join('') + (asOf ? '<div class="xp-dim">Data as of ' + esc(asOf) + '.</div>' : '') + '</div>'
      + (x.lesson ? '<div class="xp-lesson"><a href="' + esc(x.lesson[0]) + '">' + esc(x.lesson[1]) + ' →</a></div>' : '')
      + '<div class="xp-dim xp-foot">Information only, not advice.</div>';
    return h;
  }
  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.className = 'xp-wrap'; panel.hidden = true;
    panel.innerHTML = '<div class="xp-back"></div><div class="xp-panel" role="dialog" aria-modal="true" aria-labelledby="xpTitle" tabindex="-1"></div>';
    document.body.appendChild(panel);
    panel.querySelector('.xp-back').onclick = close;
    panel.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {   // keep focus inside the panel
        var f = panel.querySelectorAll('button, a, summary'); if (!f.length) return;
        var a = f[0], b = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
      }
    });
    return panel;
  }
  function open(key, data) {
    var p = ensurePanel(), box = p.querySelector('.xp-panel');
    box.innerHTML = build(key, data);
    lastFocus = document.activeElement; p.hidden = false; document.documentElement.classList.add('xp-open');
    box.querySelector('.xp-close').onclick = close;
    setTimeout(function () { var c = box.querySelector('.xp-close'); if (c) c.focus(); }, 0);
  }
  function close() { if (!panel) return; panel.hidden = true; document.documentElement.classList.remove('xp-open'); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-xp]') : null;
      if (!t || (e.target.closest('a') && e.target.closest('a') !== t)) return;
      var r = REG[t.getAttribute('data-xp')]; if (!r) return;
      e.preventDefault(); open(r.key, r.data);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target && e.target.getAttribute && e.target.getAttribute('data-xp') != null ? e.target : null; if (!t) return;
      var r = REG[t.getAttribute('data-xp')]; if (!r) return;
      e.preventDefault(); open(r.key, r.data);
    });
  }

  // ---------- data builders shared by pages ----------
  function taData(sym, bars, read) {
    var b = bars && bars.length ? bars[bars.length - 1] : {};
    var boxes = (read && read.checklist && read.checklist.boxes) || [];
    var closes = (bars || []).slice(-126).map(function (x) { return x.c; });
    return {
      chk200: { sym: sym, close: b.c, s200: b.s200, yes: boxes[0] ? boxes[0].yes : b.c > b.s200, closes: closes, day: b.d },
      chk20: { sym: sym, close: b.c, e20: b.e20, yes: boxes[1] ? boxes[1].yes : b.c > b.e20, closes: closes, day: b.d },
      chkRsi: { sym: sym, rsi: b.rsi, yes: boxes[2] ? boxes[2].yes : (b.rsi >= 50 && b.rsi <= 70), hist: (bars || []).slice(-30).map(function (x) { return x.rsi; }).filter(function (v) { return v != null; }), day: b.d },
      chkMacd: { sym: sym, macd: b.macd, sig: b.sig, yes: boxes[3] ? boxes[3].yes : b.macd > b.sig, series: (bars || []).slice(-40).filter(function (x) { return x.macd != null && x.sig != null; }).map(function (x) { return [x.macd, x.sig]; }), day: b.d },
      last: b
    };
  }
  function proData(sym, flow, ivh, rv) {
    var det = flow && flow.detail ? flow.detail[sym] : null; if (!det) return null;
    var fl = (flow.flows || []).filter(function (f) { return f.sym === sym; })[0] || null;
    var rk = ivh && ivh.ranks ? ivh.ranks[sym] : null;
    var top = det && Array.isArray(det.unusualTop) ? det.unusualTop : null;
    var un = (top || (flow.unusualContracts || []).filter(function (u) { return u.sym === sym; })).slice().sort(function (a, b) { return (b.prem || 0) - (a.prem || 0); });
    return { sym: sym, det: det, fl: fl, rank: rk, rv: rv, unusual: un, updatedAt: flow.updatedAt };
  }

  // The pick's stop and target, from the same trade object the plan shows (js/pick-plan.js out.trade).
  function pkData(sym, t, price) {
    if (!t || t.stop == null || t.base == null) return null;
    var o = { sym: sym, side: t.side, base: t.base, basis: t.basis, atr: t.atr, price: price || null };
    return { stop: Object.assign({ which: 'stop', level: t.stop, mult: t.stopAtr }, o), target: Object.assign({ which: 'target', level: t.target, mult: t.targetAtr }, o) };
  }
  var RULE_TEXT = {
    rsi2_pullback: 'SPY rule (RSI 2 pullback): a put when the close is below the 200-day average and the 2-day RSI is above 90; a call when the close is above the 200-day average and the 2-day RSI is below 10. Otherwise no trade.',
    macd_cross: 'QQQ rule (MACD cross): a call when the MACD histogram turns from zero or below to above zero with the close above the 50-day average; a put when it turns from zero or above to below zero with the close below the 50-day. Otherwise no trade.',
    trend_stack: 'Trend stack rule: a call when the close is above the 20-day average, the 20-day is above the 50-day, the MACD histogram is positive and RSI 14 is from 50 to 70; a put when all of that points down and RSI 14 is from 30 to 50.'
  };
  function pickData(sym, latest, headline, rule) {
    if (!latest) return null;
    return { sym: sym, headline: headline || latest.side, reasons: latest.reasons || [], ruleText: RULE_TEXT[rule] || '', day: latest.day, side: latest.side, openPick: !!latest.openPick };
  }

  var api = { fm: fm, attr: attr, pkData: pkData, pickData: pickData, RULE_TEXT: RULE_TEXT, open: open, close: close, build: build, DEF: DEF, W: W, SRC: SRC, taData: taData, proData: proData, _reg: REG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Explain = api;
})();
