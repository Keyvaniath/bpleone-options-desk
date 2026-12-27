/* Replay a month (12/27). A practice game on a real past stretch of one of the site's names, with the name and the
   dates hidden until the end. The page starts with the chart up to day 1 and loads one more day only when the player
   steps forward (data/replay/, built by _replay_build.js), so future prices are never in the page early.
   Each day, at the close: buy a call, buy a put, sell what you hold, or wait. Pretend money, $10,000 to start.
   Option prices use the Practice page's estimate: Black-Scholes, at the money, about a week out (or two), with the
   stock's own swing as the volatility (ATR% / 1.6 x sqrt(252)). Real fills would cost more. At the end: the name and
   dates, the result, what holding the stock would have done, one plain lesson, and the day-by-day numbers.
   Results stay in this browser (replay_v1). One replay proves nothing. */
(function () {
  'use strict';
  var START = 10000, KEY = 'replay_v1';
  function ncdf(x) { var t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2); var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2); return 0.5 * (1 + (x >= 0 ? y : -y)); }
  function pdf(x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); }
  function bs(S, K, T, iv, call) { if (T <= 1e-6 || !(iv > 0)) return Math.max(0, call ? S - K : K - S); var v = iv * Math.sqrt(T), d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / v, d2 = d1 - v; return call ? S * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - S * ncdf(-d1); }
  function greeks(S, K, T, iv, call) { if (T <= 1e-6 || !(iv > 0)) return { delta: call ? (S > K ? 1 : 0) : (S < K ? -1 : 0), theta: 0 }; var v = iv * Math.sqrt(T), d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / v; return { delta: call ? ncdf(d1) : ncdf(d1) - 1, theta: -S * pdf(d1) * iv / (2 * Math.sqrt(T)) / 365 }; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function strikeFor(p) { var step = p >= 200 ? 5 : p >= 50 ? 1 : 0.5; return Math.round(p / step) * step; }

  // ---- game state (plain object, so it can be tested and saved)
  function start(first) {
    return { hist: first.hist || [], days: [first.day], of: first.of, next: first.next, end: first.end || null, cash: START, pos: null, trades: [], log: [], done: false, reveal: null };
  }
  function today(g) { return g.days[g.days.length - 1]; }
  function calSince(g, fromN) { var c = 0; g.days.forEach(function (d) { if (d.n > fromN) c += d.cal; }); return c; }
  function value(g, pos) {   // per share, at today's close
    var d = today(g), left = pos.expDays - calSince(g, pos.boughtN);
    return { v: bs(d.c, pos.K, Math.max(0, left) / 365, d.iv, pos.side === 'call'), left: left };
  }
  function cost(g, side, weeks) { var d = today(g), K = strikeFor(d.c); return { K: K, per: r2(bs(d.c, K, 7 * weeks / 365, d.iv, side === 'call')) }; }
  function buy(g, side, qty, weeks) {
    if (g.done || g.pos) return 'Sell what you hold first.';
    weeks = weeks === 2 ? 2 : 1; qty = Math.max(1, Math.min(10, qty | 0));
    var d = today(g), c = cost(g, side, weeks), total = r2(c.per * 100 * qty);
    if (!(c.per > 0)) return 'That option is worth almost nothing; try the other side or wait.';
    if (total > g.cash) return 'Not enough pretend cash: this needs $' + total.toFixed(2) + '.';
    var prev = g.days.length > 1 ? g.days[g.days.length - 2] : g.hist[g.hist.length - 1];
    var moveAtr = prev && d.atr ? (d.c - prev.c) / d.atr : 0;
    g.cash = r2(g.cash - total);
    g.pos = { side: side, qty: qty, K: c.K, per: c.per, paid: total, boughtN: d.n, expDays: 7 * weeks, S0: d.c, iv0: d.iv, stop: r2(side === 'call' ? d.c - d.atr : d.c + d.atr), target: r2(side === 'call' ? d.c + 1.5 * d.atr : d.c - 1.5 * d.atr),
      chased: side === 'call' ? moveAtr >= 1.2 : moveAtr <= -1.2, against20: d.e20 != null ? (side === 'call' ? d.c < d.e20 : d.c > d.e20) : false, pastStop: false };
    g.log.push({ n: d.n, act: 'buy ' + side, qty: qty });
    return null;
  }
  function sell(g, why) {
    if (!g.pos) return 'Nothing to sell.';
    var p = g.pos, d = today(g), v = value(g, p), got = r2(v.v * 100 * p.qty);
    var T0 = p.expDays / 365, T1 = Math.max(0, v.left) / 365, call = p.side === 'call';
    var a = bs(d.c, p.K, T0, p.iv0, call), b = bs(d.c, p.K, T1, p.iv0, call), p0 = bs(p.S0, p.K, T0, p.iv0, call);
    var parts = { price: Math.round((a - p0) * 100 * p.qty), time: Math.round((b - a) * 100 * p.qty), vol: Math.round((v.v - b) * 100 * p.qty) };
    g.cash = r2(g.cash + got);
    g.trades.push({ side: p.side, qty: p.qty, K: p.K, boughtN: p.boughtN, soldN: d.n, paid: p.paid, got: got, pnl: r2(got - p.paid), S0: p.S0, S1: d.c, why: why || 'you sold',
      parts: parts, expDays: p.expDays, chased: p.chased, against20: p.against20, pastStop: p.pastStop, stopVal: p.stopVal == null ? null : p.stopVal, stockRight: call ? d.c > p.S0 : d.c < p.S0, stop: p.stop });
    g.log.push({ n: d.n, act: why === 'expired' ? 'expired' : 'sell' });
    g.pos = null; return null;
  }
  // Add the next day (the file the page just fetched). Marks a stop crossed while still holding; settles an expired option.
  function advance(g, file) {
    if (g.done || !file || !file.day) return;
    var held = g.pos;
    g.days.push(file.day); g.next = file.next || null; if (file.end) g.end = file.end;
    var d = file.day;
    if (held) { var hit = held.side === 'call' ? d.l <= held.stop : d.h >= held.stop; if (hit && !held.pastStop) { held.pastStop = true; held.stopVal = r2(value(g, held).v); } if (value(g, held).left <= 0) sell(g, 'expired'); }
  }
  function finish(g, reveal) {
    if (g.pos) sell(g, 'sold at the end');
    g.done = true; g.reveal = reveal || null;
    var first = g.days[0].c, last = today(g).c;
    g.result = { pnl: r2(g.cash - START), holdPct: r2((last / first - 1) * 100), hold: Math.round(START * (last / first - 1)), trades: g.trades.length };
    g.lesson = lesson(g); return g.result;
  }

  // One plain lesson, tied to what happened in this replay.
  function lesson(g) {
    var T = g.trades, R = g.result;
    if (!T.length) return { key: 'wait', title: 'You stayed out', text: 'You made no trade, so you kept your $10,000. Holding the stock would have ' + (R.hold >= 0 ? 'made $' + R.hold.toLocaleString('en-US') : 'lost $' + Math.abs(R.hold).toLocaleString('en-US')) + '. Sitting out is a real choice, and it costs nothing; the point of a plan is knowing when a setup is good enough to act.', href: 'learn.html#l7', link: 'Lesson 7: putting it together' };
    var worst = T.slice().sort(function (a, b) { return a.pnl - b.pnl; })[0];
    if (worst.pnl < 0 && worst.pastStop) return { key: 'stop', title: 'Holding past the stop', text: 'Your ' + worst.side + ' crossed the stop the site\u2019s rule would use (one ATR, at $' + worst.stop.toFixed(2) + ') and you kept holding. It ended ' + usd(worst.pnl) + '. A stop set before the trade, and kept, is what turns a bad trade into a small loss.', href: 'learn.html#l8', link: 'Lesson 8: stops and size' };
    if (worst.pnl < 0 && worst.chased) return { key: 'chase', title: 'Chasing a move', text: 'You bought the ' + worst.side + ' right after a big day the same way (more than an ATR). Big days often give some back the next day, and the option had priced in the move. It ended ' + usd(worst.pnl) + '.', href: 'learn.html#l5', link: 'Lesson 5: how much it swings' };
    if (worst.pnl < 0 && worst.parts.time < 0 && (worst.stockRight || -worst.parts.time >= Math.abs(worst.parts.price))) return { key: 'time', title: 'Time decay', text: 'Your ' + worst.side + ' lost about $' + Math.abs(worst.parts.time).toLocaleString('en-US') + ' to time alone' + (worst.stockRight ? ', even though the stock moved your way' : '') + '. A short-dated option needs a move that is big and quick; waiting costs money every day.', href: 'options-basics.html#o4', link: 'Options lesson 4: why time costs you' };
    if (worst.pnl < 0 && worst.against20) return { key: 'trend', title: 'Against the trend', text: 'You bought the ' + worst.side + ' against the 20-day average (the blue line). Trades against the short-term trend need more luck. It ended ' + usd(worst.pnl) + '.', href: 'learn.html#l2', link: 'Lesson 2: trend and moving averages' };
    if (R.pnl < 0) return { key: 'loss', title: 'A losing month', text: 'You ended ' + usd(R.pnl) + '. An option buyer needs the stock to move far enough, soon enough, to beat what the option cost.', href: 'learn.html#l8', link: 'Lesson 8: stops and size' };
    return { key: 'won', title: 'It worked this time', text: 'You ended ' + usd(R.pnl) + ', against ' + (R.hold >= 0 ? '+' : '\u2212') + '$' + Math.abs(R.hold).toLocaleString('en-US') + ' for holding the stock. One good replay is luck as often as skill; what counts is doing it the same way many times.', href: 'learn.html#l7', link: 'Lesson 7: putting it together' };
  }
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(Math.round(x)).toLocaleString('en-US'); }

  // Day-by-day numbers for traders: close, option value per share, account value, delta and time cost.
  function rows(g) {
    return g.days.map(function (d) {
      var row = { n: d.n, c: d.c, iv: d.iv, act: g.log.filter(function (l) { return l.n === d.n; }).map(function (l) { return l.act + (l.qty ? ' \u00d7' + l.qty : ''); }).join(', ') };
      var t = g.trades.filter(function (x) { return x.boughtN <= d.n && x.soldN >= d.n; }).pop();
      if (t) {
        var left = 0; g.days.forEach(function (x) { if (x.n > t.boughtN && x.n <= d.n) left += x.cal; });
        var T = Math.max(0, t.expDays - left) / 365, call = t.side === 'call', gk = greeks(d.c, t.K, T, d.iv, call), v = bs(d.c, t.K, T, d.iv, call);
        row.pos = t.side + ' $' + t.K + ' \u00d7' + t.qty; row.v = r2(v); row.pl = Math.round(v * 100 * t.qty - t.paid); row.delta = r2(gk.delta); row.theta = Math.round(gk.theta * 100 * t.qty); row.daysLeft = Math.max(0, t.expDays - left);
      }
      return row;
    });
  }

  // ---- drawing
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function m(x) { return (x < 0 ? '\u2212$' : '$') + Math.abs(Number(x)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // Candles for everything already seen (never more). Replay days sit on a light band; the 20-day average is the blue line.
  function chart(g) {
    var bars = g.hist.concat(g.days), W = 640, H = 320, padR = 74, n = Math.max(bars.length, g.hist.length + g.of), cw = (W - padR) / n;
    var lo = Infinity, hi = -Infinity; bars.forEach(function (b) { lo = Math.min(lo, b.l, b.e20 || b.l); hi = Math.max(hi, b.h, b.e20 || b.h); });
    if (g.pos) { lo = Math.min(lo, g.pos.stop); hi = Math.max(hi, g.pos.stop); }
    var pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    var y = function (v) { return 8 + (hi - v) / (hi - lo) * (H - 24); }, x = function (i) { return i * cw + cw / 2; };
    var h = '<svg class="rp-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Price chart up to day ' + today(g).n + '" xmlns="http://www.w3.org/2000/svg" font-family="Inter, system-ui, sans-serif" font-size="15">';
    h += '<rect x="' + (g.hist.length * cw) + '" y="0" width="' + (g.of * cw) + '" height="' + (H - 20) + '" fill="#5b52f0" opacity=".06"/>';
    h += '<text x="' + (g.hist.length * cw + 4) + '" y="' + (H - 3) + '" fill="#5f6587">Day 1</text><text x="4" y="' + (H - 3) + '" fill="#9aa0c0">Before</text>';
    bars.forEach(function (b, i) { var up = b.c >= b.o, col = up ? '#0e7a55' : '#d64545', top = y(Math.max(b.o, b.c)), bh = Math.max(1, Math.abs(y(b.o) - y(b.c)));
      h += '<line x1="' + x(i) + '" y1="' + y(b.h) + '" x2="' + x(i) + '" y2="' + y(b.l) + '" stroke="' + col + '"/><rect x="' + (x(i) - cw * 0.32) + '" y="' + top + '" width="' + (cw * 0.64) + '" height="' + bh + '" fill="' + col + '"/>'; });
    var pts = bars.map(function (b, i) { return b.e20 != null ? x(i).toFixed(1) + ',' + y(b.e20).toFixed(1) : null; }).filter(Boolean);
    if (pts.length > 1) h += '<polyline fill="none" stroke="#3b82f6" stroke-width="1.6" points="' + pts.join(' ') + '"/>';
    if (g.pos) h += '<line x1="0" x2="' + (W - padR) + '" y1="' + y(g.pos.stop) + '" y2="' + y(g.pos.stop) + '" stroke="#d64545" stroke-dasharray="4 3"/><text x="' + (W - padR + 3) + '" y="' + (y(g.pos.stop) + 4) + '" fill="#d64545">stop</text>';
    g.log.forEach(function (l) { var i = g.hist.length + l.n - 1, b = bars[i]; if (!b) return; var buy = /^buy/.test(l.act);
      h += '<text x="' + x(i) + '" y="' + (buy ? y(b.l) + 13 : y(b.h) - 5) + '" text-anchor="middle" fill="' + (buy ? '#5b52f0' : '#222844') + '" font-weight="700">' + (buy ? (/call/.test(l.act) ? 'C' : 'P') : (l.act === 'expired' ? 'x' : 'S')) + '</text>'; });
    h += '<text x="' + (W - padR + 3) + '" y="18" fill="#5f6587">' + m(hi) + '</text><text x="' + (W - padR + 3) + '" y="' + (H - 18) + '" fill="#5f6587">' + m(lo) + '</text>';
    return h + '</svg>';
  }
  function status(g) {
    var d = today(g), pv = g.pos ? value(g, g.pos) : null, worth = g.cash + (pv ? pv.v * 100 * g.pos.qty : 0);
    var h = '<div class="rp-stats"><div><b>Day ' + d.n + ' of ' + g.of + '</b><span>Close ' + m(d.c) + '</span></div><div><b>' + m(worth) + '</b><span>Account (started ' + m(START) + ')</span></div><div><b>' + m(g.cash) + '</b><span>Cash</span></div></div>';
    if (g.pos) { var p = g.pos, pl = Math.round(pv.v * 100 * p.qty - p.paid);
      h += '<p class="rp-pos">You hold <b>' + p.qty + ' ' + p.side + (p.qty > 1 ? 's' : '') + '</b> at the $' + p.K + ' strike, worth about <b>' + m(pv.v) + '</b> a share now (paid ' + m(p.per) + '): <b class="' + (pl >= 0 ? 'g' : 'r') + '">' + usd(pl) + '</b>. ' + Math.max(0, pv.left) + ' calendar day' + (pv.left === 1 ? '' : 's') + ' to expiry. The site\u2019s rule would get out if the stock goes ' + (p.side === 'call' ? 'below ' : 'above ') + m(p.stop) + ' (the dashed line) and take profit at ' + m(p.target) + '.</p>'; }
    return h;
  }
  // opt.hide (Replay of the day, today's month): the name and dates stay hidden until tomorrow.
  function end(g, opt) {
    var R = g.result, rv = opt && opt.hide ? null : g.reveal, L = g.lesson;
    var h = '<div class="rp-end"><p class="rp-big">' + (opt && opt.hide ? 'Done. The name and dates of today\u2019s month open tomorrow, after midnight Eastern (9 PM Pacific).' : rv ? 'It was <b>' + esc(rv.name) + ' (' + esc(rv.sym) + ')</b>, ' + esc(dt(rv.from)) + ' to ' + esc(dt(rv.to)) + '.' : 'The replay is over.') + '</p>'
      + '<div class="rp-stats"><div><b class="' + (R.pnl >= 0 ? 'g' : 'r') + '">' + usd(R.pnl) + '</b><span>Your result with options</span></div><div><b class="' + (R.hold >= 0 ? 'g' : 'r') + '">' + usd(R.hold) + '</b><span>Holding $10,000 of the stock (' + (R.holdPct >= 0 ? '+' : '\u2212') + Math.abs(R.holdPct).toFixed(1) + '%)</span></div></div>'
      + (rv ? '<p class="rp-sub">Real prices: ' + m(rv.realFirst) + ' on day 1 and ' + m(rv.realLast) + ' on day ' + g.of + '. The chart was rescaled so day 1 closed at $100.</p>' : '')
      + '<div class="rp-lesson"><b>' + esc(L.title) + '.</b> ' + esc(L.text) + ' <a href="' + esc(L.href) + '">' + esc(L.link) + ' \u203a</a></div>'
      + '<p class="rp-sub">Option prices here are estimates (Black-Scholes with the stock\u2019s own swing as the volatility); real fills would cost more. One replay proves nothing: a month of luck can look like skill.</p>';
    var rs = rows(g);
    h += '<details class="rp-d"><summary>Day by day: option value, delta and time cost</summary><div class="rp-scroll"><table><thead><tr><th>Day</th><th>Close</th><th>You did</th><th>Holding</th><th>Option</th><th>P/L</th><th>Delta</th><th>Time cost a day</th><th>Vol</th></tr></thead><tbody>'
      + rs.map(function (r) { return '<tr><td>' + r.n + '</td><td>' + m(r.c) + '</td><td>' + esc(r.act || '') + '</td><td>' + esc(r.pos || '') + '</td><td>' + (r.v != null ? m(r.v) : '') + '</td><td class="' + (r.pl >= 0 ? 'g' : 'r') + '">' + (r.pl != null ? usd(r.pl) : '') + '</td><td>' + (r.delta != null ? r.delta.toFixed(2) : '') + '</td><td>' + (r.theta != null ? usd(r.theta) : '') + '</td><td>' + Math.round(r.iv * 100) + '%</td></tr>'; }).join('')
      + '</tbody></table></div><p class="rp-sub">Option value is per share at each close (one contract is 100 shares). Delta: how much the option moves for a $1 move in the stock. Time cost: what one more calendar day takes from the position. Vol: the volatility used, from the stock\u2019s average daily range up to that day.</p></details>';
    if (g.trades.length) h += '<details class="rp-d"><summary>Your trades</summary><div class="rp-scroll"><table><thead><tr><th>Trade</th><th>Days</th><th>Paid</th><th>Got</th><th>Result</th><th>Stock part</th><th>Time part</th></tr></thead><tbody>'
      + g.trades.map(function (t) { return '<tr><td>' + t.qty + ' ' + t.side + ' $' + t.K + '</td><td>' + t.boughtN + '\u2192' + t.soldN + ' (' + esc(t.why) + ')</td><td>' + m(t.paid) + '</td><td>' + m(t.got) + '</td><td class="' + (t.pnl >= 0 ? 'g' : 'r') + '">' + usd(t.pnl) + '</td><td>' + usd(t.parts.price) + '</td><td>' + usd(t.parts.time) + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    return h + '</div>';
  }
  function dt(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }

  // ---- saved results (this browser only)
  function load(store) { try { var s = JSON.parse((store || localStorage).getItem(KEY) || 'null'); return s && s.v === 1 ? s : { v: 1, played: [] }; } catch (e) { return { v: 1, played: [] }; } }
  function save(s, store) { try { (store || localStorage).setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  // 12/27 (What your replays say): each trade in a few numbers, kept with the result. b/x: days bought and sold;
  // atStop: what selling at the close of the first day through the stop would have brought; later: the best the same
  // option was worth at a later close before its expiry, when you sold it yourself (to spot winners sold early).
  function detail(g) {
    return g.trades.map(function (t) {
      var later = null;
      if (t.why === 'you sold') {
        var cal = 0; g.days.forEach(function (d) { if (d.n > t.boughtN) cal += d.cal; if (d.n <= t.soldN) return; var left = t.expDays - cal; if (left <= 0) return;
          var v = bs(d.c, t.K, left / 365, d.iv, t.side === 'call'); if (later == null || v > later) later = v; });
        if (later != null) later = r2(later * 100 * t.qty);
      }
      return { s: t.side === 'call' ? 'c' : 'p', q: t.qty, b: t.boughtN, x: t.soldN, paid: t.paid, got: t.got, pnl: t.pnl, why: t.why === 'you sold' ? 'sold' : t.why === 'expired' ? 'exp' : 'end',
        time: t.parts.time, price: t.parts.price, right: t.stockRight ? 1 : 0, chase: t.chased ? 1 : 0, ag: t.against20 ? 1 : 0, stop: t.pastStop ? 1 : 0,
        atStop: t.pastStop && t.stopVal != null ? r2(t.stopVal * 100 * t.qty) : null, later: later };
    });
  }
  function record(saved, id, g) { saved.played.push({ id: id, pnl: g.result.pnl, hold: g.result.hold, trades: g.result.trades, lesson: g.lesson.key, at: new Date().toISOString().slice(0, 10), tr: detail(g) }); return saved; }
  function pickStart(index, saved, rnd) { var seen = {}; (saved.played || []).forEach(function (p) { seen[p.id] = 1; }); var fresh = index.start.filter(function (s) { return !seen[s]; }); var pool = fresh.length ? fresh : index.start; return pool[Math.floor((rnd == null ? Math.random() : rnd) * pool.length)]; }
  function summary(saved) { var p = saved.played || []; return { n: p.length, beatHold: p.filter(function (x) { return x.pnl > x.hold; }).length, total: p.reduce(function (a, x) { return a + x.pnl; }, 0) }; }

  var api = { START: START, KEY: KEY, bs: bs, greeks: greeks, strikeFor: strikeFor, start: start, today: today, detail: detail, value: value, cost: cost, buy: buy, sell: sell, advance: advance, finish: finish, lesson: lesson, rows: rows, load: load, save: save, record: record, pickStart: pickStart, summary: summary, chart: chart, status: status, end: end };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Replay = api;
})();
