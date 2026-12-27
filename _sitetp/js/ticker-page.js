/* One page per name (12/27), e.g. aapl-options.html: what search visitors want first, in plain words, then the trader
   detail. Top: this week's expected move, the next earnings date, whether options look cheap or pricey next to real
   moves and to their own recent range, and any paper play with its result so far. Every figure carries its date, prices
   are ~15 min delayed, and nothing here says buy or sell. Reads only files the existing runs already publish
   (ta-screen, the snap-data chain through VolSheet, iv-history, iv-crush, play-record through OpenBoard, options-flow).
   Pure model() for the tests; render() draws it. */
(function () {
  'use strict';
  function r1(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10) / 10; }
  function day(d) { try { return new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return x == null ? '\u2014' : '$' + Number(x).toFixed(2); }
  function sgn(x, d) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(d == null ? 1 : d); }
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(Math.round(x)).toLocaleString('en-US'); }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // A snapshot taken on a market holiday stands for the session before it (same rule as the volatility sheet).
  function lastSession(d, PP) { var n = 0; while (d && PP && PP.isSession && !PP.isSession(d) && n++ < 10) d = new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10); return d; }

  // inp: { sym, screen, vol (VolSheet.one row or null), rec, board (OpenBoard.model or null), crush, ivh, flow, PP (skips non-trading days) }
  function model(inp) {
    var sym = inp.sym, row = ((inp.screen && inp.screen.rows) || []).filter(function (r) { return r.sym === sym; })[0];
    if (!row) return null;
    var M = { sym: sym, name: row.name || sym, closeDay: row.day, close: row.close, chgPct: row.chgPct, headline: row.headline, tone: row.tone };

    var v = inp.vol;
    M.move = v === undefined ? undefined : v ? { pm: v.straddle, pct: v.movePct, lo: v.lo, hi: v.hi, exp: v.weekExp, quoteDay: v.day, strike: v.strike } : null;

    var crush = inp.crush || {}, er = ((crush.rows) || []).filter(function (x) { return x.sym === sym && x.date; }).map(function (x) { return x.date; }).sort()[0] || null;
    M.earnings = { date: er, checked: crush.fetchedAt ? String(crush.fetchedAt).slice(0, 10) : null, windowDays: crush.windowDays || 14,
      inWeek: !!(er && M.move && er <= M.move.exp) };

    // Cheap or pricey: 30-day implied volatility against the last 20 days of real moves (same cut-offs as Compare
    // and the volatility sheet), plus where IV30 sits in its own short history.
    M.price = v === undefined ? undefined : v && v.ivRv != null ? { word: v.ivRv >= 1.25 ? 'pricey' : v.ivRv <= 0.8 ? 'cheap' : 'fairly priced', iv30: v.iv30, rv20: v.rv20, ratio: v.ivRv, quoteDay: v.day } : null;
    var hist = (inp.ivh && inp.ivh.names && inp.ivh.names[sym]) || [], seen = {}, pts = [];
    var PPm = inp.PP;
    hist.forEach(function (p) { if (p && p[0] && p[1] > 0 && !seen[p[0]] && !(PPm && PPm.isSession && !PPm.isSession(p[0]))) { seen[p[0]] = 1; pts.push({ d: p[0], iv: p[1] * 100 }); } });
    if (pts.length >= 5) {
      var ivs = pts.map(function (p) { return p.iv; }), lo = Math.min.apply(null, ivs), hi = Math.max.apply(null, ivs), now = pts[pts.length - 1];
      var at = hi > lo ? (now.iv - lo) / (hi - lo) : 0.5;
      M.hist = { n: pts.length, first: pts[0].d, last: now.d, now: r1(now.iv), lo: r1(lo), hi: r1(hi), where: at >= 0.75 ? 'near the high end' : at <= 0.25 ? 'near the low end' : 'in the middle' };
    } else M.hist = null;

    // Paper plays on this name: the open one (from the open-plays board), one waiting for the next open, and the record.
    var plays = ((inp.rec && inp.rec.plays) || []).filter(function (p) { return p.sym === sym; });
    var open = ((inp.board && inp.board.plays) || []).filter(function (x) { return x.sym === sym; })[0] || null;
    var waiting = plays.filter(function (p) { return p.status === 'waiting'; })[0] || null;
    var done = plays.filter(function (p) { return p.status === 'done'; });
    M.play = { open: open ? { side: open.side, entry: open.entry, entryDay: open.entryDay, stop: open.stop, target: open.target, px: open.px, pxDay: open.pxDay,
      movePct: open.movePct, dayN: open.dayN, lastDay: open.lastDay, est: open.est, real: open.real } : null,
      waiting: waiting ? { side: waiting.side, signalDay: waiting.signalDay } : null,
      graded: done.length, wins: done.filter(function (p) { return p.paper > 0; }).length, losses: done.filter(function (p) { return !(p.paper > 0); }).length,
      total: done.reduce(function (a, p) { return a + (p.paper || 0); }, 0),
      list: done.slice(-5).map(function (p) { return { side: p.side, entryDay: p.entryDay, exitDay: p.exitDay, how: p.how, paper: p.paper }; }) };

    var f = inp.flow && inp.flow.detail && inp.flow.detail[sym], fl = ((inp.flow && inp.flow.flows) || []).filter(function (x) { return x.sym === sym; })[0];
    M.detail = { rsi: row.rsi, atr: row.atr, atrPct: row.close > 0 && row.atr > 0 ? r1(row.atr / row.close * 100) : null, levels: row.levels || {},
      ivWeek: v && v.ivWeek, iv30: v && v.iv30, term: v && v.term, skew: v && v.skew, spreadPct: v && v.spreadPct, thin: v && v.thin, m30Exp: v && v.m30Exp,
      maxPain: f && f.maxPain, callWall: f && f.gex && f.gex.callWall, putWall: f && f.gex && f.gex.putWall, pcOI: f && f.pcOI,
      flowDay: lastSession(inp.flow && inp.flow.day, inp.PP), netPct: fl ? r1(fl.netDollarPct * 100) : null, callDollar: fl && fl.callDollar, putDollar: fl && fl.putDollar };
    return M;
  }

  // The plain-words block: one line per question a search visitor has. Each line names the day its figures are from.
  function lines(M) {
    var L = [];
    if (M.move) L.push({ k: 'move', t: 'Expected move this week', s: 'Options price ' + M.sym + ' to move about \u00b1' + m(M.move.pm) + ' (\u00b1' + M.move.pct.toFixed(1) + '%) by ' + day(M.move.exp) + ', so roughly between ' + m(M.move.lo) + ' and ' + m(M.move.hi) + '.',
      d: 'From the at-the-money straddle in the ' + day(M.move.quoteDay) + ' quotes. The real move can be bigger or smaller.' });
    else L.push({ k: 'move', t: 'Expected move this week', s: M.move === undefined ? 'Loading this week\u2019s option quotes for ' + M.sym + '\u2026' : 'Not available right now: the option quotes for ' + M.sym + ' did not load.', d: '' });
    var e = M.earnings;
    L.push({ k: 'earn', t: 'Next earnings', s: e.date ? M.sym + ' reports on ' + day(e.date) + '.' + (e.inWeek ? ' That is before this week\u2019s expiry, so the move above includes the report.' : '')
      : 'No report in the next ' + (e.windowDays === 14 ? 'two weeks' : e.windowDays + ' days') + '.', d: e.checked ? 'Earnings calendar checked ' + day(e.checked) + '.' : '' });
    if (M.price) L.push({ k: 'price', t: 'Cheap or pricey?', s: M.sym + '\u2019s options look ' + M.price.word + ' next to how much it has really moved: 30-day implied volatility is ' + M.price.iv30.toFixed(0) + '%, against ' + M.price.rv20.toFixed(0) + '% over the last 20 trading days.'
      + (M.hist ? ' Implied volatility is ' + M.hist.where + ' of its range since ' + day(M.hist.first) + ' (' + M.hist.lo.toFixed(0) + '% to ' + M.hist.hi.toFixed(0) + '%, ' + M.hist.n + ' days, a short history).' : ''),
      d: 'Quotes from ' + day(M.price.quoteDay) + '. Options that look ' + M.price.word + ' can stay that way; this describes, it does not predict.' });
    else L.push({ k: 'price', t: 'Cheap or pricey?', s: M.price === undefined ? 'Loading the option quotes\u2026' : 'Not available right now: the option quotes for ' + M.sym + ' did not load.', d: '' });
    var P = M.play, pl;
    if (P.open) pl = 'A paper ' + P.open.side + ' is open, in at ' + m(P.open.entry) + ' on ' + day(P.open.entryDay) + ', day ' + P.open.dayN + ' of 5. ' + M.sym + ' is ' + sgn(P.open.movePct) + '% in its favour (' + day(P.open.pxDay) + ' price ' + m(P.open.px) + ')'
      + (P.open.est ? ' and the option is about ' + usd(P.open.est.usd) + ' a contract on paper' : '') + '. Target ' + m(P.open.target) + ', stop ' + m(P.open.stop) + '.';
    else if (P.waiting) pl = 'A paper ' + P.waiting.side + ' starts at the next open, from the signal at the ' + day(P.waiting.signalDay) + ' close.';
    else pl = 'No paper play open on ' + M.sym + ' right now.';
    pl += P.graded ? ' Past paper plays on ' + M.sym + ': won ' + P.wins + ', lost ' + P.losses + ', ' + usd(P.total) + ' on paper.' : ' None graded on ' + M.sym + ' yet.';
    L.push({ k: 'play', t: 'Paper play', s: pl, d: 'Paper practice from fixed chart rules, whose back-test found no edge.' });
    L.push({ k: 'chart', t: 'The chart', s: (M.headline || 'No read') + '. Closed at ' + m(M.close) + ' (' + sgn(M.chgPct || 0) + '%) on ' + day(M.closeDay) + '.', d: '' });
    return L;
  }

  function detailRows(M) {
    var d = M.detail, lv = d.levels, R = [];
    R.push(['RSI (14)', d.rsi != null ? d.rsi.toFixed(0) : '\u2014']);
    R.push(['Average daily range (ATR 14)', d.atr != null ? m(d.atr) + (d.atrPct != null ? ' (' + d.atrPct.toFixed(1) + '%)' : '') : '\u2014']);
    R.push(['20-day / 50-day / 200-day average', [lv.e20, lv.s50, lv.s200].map(m).join(' / ')]);
    R.push(['20-day high / low', m(lv.hi20) + ' / ' + m(lv.lo20)]);
    R.push(['52-week high / low', m(lv.hi52) + ' / ' + m(lv.lo52)]);
    if (M.move) R.push(['This week\u2019s straddle', m(M.move.pm) + ' at the ' + m(M.move.strike) + ' strike, expiring ' + day(M.move.exp)]);
    if (d.ivWeek != null) R.push(['IV this week / 30-day', d.ivWeek.toFixed(1) + '% / ' + (d.iv30 != null ? d.iv30.toFixed(1) + '%' : '\u2014') + (d.term != null ? ' (' + sgn(d.term) + ' pts)' : '')]);
    if (d.skew != null) R.push(['25-delta put skew (' + day(d.m30Exp) + ')', sgn(d.skew) + ' vol pts']);
    if (d.spreadPct != null) R.push(['Bid-ask gap on the straddle', d.spreadPct.toFixed(1) + '%' + (d.thin ? ' (wide)' : '')]);
    if (d.maxPain != null) R.push(['Max pain (front expiry)', m(d.maxPain)]);
    if (d.callWall != null) R.push(['Call wall / put wall', m(d.callWall) + ' / ' + m(d.putWall)]);
    if (d.pcOI != null) R.push(['Put/call open interest', d.pcOI.toFixed(2)]);
    if (d.netPct != null) R.push(['Option flow, ' + day(d.flowDay), (d.netPct >= 0 ? 'calls ' : 'puts ') + Math.abs(d.netPct).toFixed(0) + '% ahead by premium']);
    return R;
  }

  function render(el, M) {
    if (!M) { el.innerHTML = '<p class="tp-note">This name is not one the site reads.</p>'; return; }
    var L = lines(M), h = '<div class="tp-plain">' + L.map(function (x) {
      return '<div class="tp-line tp-' + x.k + '"><h2>' + esc(x.t) + '</h2><p>' + esc(x.s) + '</p>' + (x.d ? '<p class="tp-d">' + esc(x.d) + '</p>' : '') + '</div>'; }).join('') + '</div>';
    if (M.play.list.length) h += '<details class="tp-more"><summary>Past paper plays on ' + esc(M.sym) + '</summary><table><tbody>' + M.play.list.map(function (p) {
      return '<tr><td>' + esc(p.side) + '</td><td>' + esc(day(p.entryDay)) + ' \u2192 ' + esc(day(p.exitDay)) + '</td><td class="' + (p.paper > 0 ? 'g' : 'r') + '">' + usd(p.paper || 0) + (p.how ? ' (' + esc(p.how) + ')' : '') + '</td></tr>'; }).join('') + '</tbody></table></details>';
    h += '<details class="tp-more" open><summary>Trader detail</summary><table><tbody>' + detailRows(M).map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table></details>';
    h += '<p class="tp-links"><a href="index.html?sym=' + esc(M.sym) + '">Full chart read for ' + esc(M.sym) + '</a> \u00b7 <a href="compare.html#' + esc(M.sym) + '-' + (M.sym === 'SPY' ? 'QQQ' : 'SPY') + '">Compare with ' + (M.sym === 'SPY' ? 'QQQ' : 'SPY') + '</a> \u00b7 <a href="vol-sheet.html">All 44 names\u2019 expected moves</a> \u00b7 <a href="stocks.html">Every name A to Z</a></p>';
    h += '<p class="tp-foot">Prices about 15 minutes delayed (Yahoo); chart figures from the ' + esc(day(M.closeDay)) + ' close. This page describes ' + esc(M.sym) + '\u2019s options; it never says to buy or sell. Paper practice and reading only, not advice.</p>';
    el.innerHTML = h;
  }

  var api = { model: model, lines: lines, detailRows: detailRows, render: render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.TickerPage = api;
})();
