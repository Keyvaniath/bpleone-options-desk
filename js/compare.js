/* Compare two names (12/27). Pick two of the site's names and see them side by side: one plain sentence on how they
   differ this week, then trend, this week's priced move, whether options look pricey next to real moves, how wide the
   bid-ask gap is, and any open paper play, with the full numbers underneath. It describes differences only and never
   says which to trade. Reads only files the site already publishes. Pure model() for the tests; render() draws it.
   Practice and reading only, never advice. */
(function () {
  'use strict';
  function r1(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10) / 10; }
  function pricey(v) { return v && v.ivRv != null ? (v.ivRv >= 1.25 ? 'pricey' : v.ivRv <= 0.8 ? 'cheap' : 'fairly priced') : null; }
  function gap(v) { return v && v.spreadPct != null ? (v.spreadPct > 15 ? 'wide' : v.spreadPct > 6 ? 'medium' : 'tight') : null; }
  function trendWord(t) { return t === 'up' ? 'an uptrend' : t === 'down' ? 'a downtrend' : 'no clear trend'; }

  // inp: { a, b, screen, vol (VolSheet.model of the two chains), rec, board, crush }
  function side(sym, inp) {
    var r = ((inp.screen && inp.screen.rows) || []).filter(function (x) { return x.sym === sym; })[0];
    if (!r) return null;
    var v = ((inp.vol && inp.vol.rows) || []).filter(function (x) { return x.sym === sym; })[0] || null;
    var p = ((inp.rec && inp.rec.plays) || []).filter(function (x) { return x.sym === sym && (x.status === 'open' || x.status === 'waiting'); })[0] || null;
    var b = ((inp.board && inp.board.plays) || []).filter(function (x) { return x.sym === sym; })[0] || null;
    var er = ((inp.crush && inp.crush.rows) || []).filter(function (x) { return x.sym === sym && x.date; }).map(function (x) { return x.date; }).sort()[0] || null;
    return { sym: sym, name: r.name, day: r.day, close: r.close, chgPct: r.chgPct, headline: r.headline, tone: r.tone, ticks: r.ticks, rsi: r.rsi, atr: r.atr,
      atrPct: r.close > 0 && r.atr > 0 ? r1(r.atr / r.close * 100) : null, levels: r.levels || {}, rv20: r.rv20 != null ? r1(r.rv20 * 100) : null,
      vol: v, pricey: pricey(v), gap: gap(v), play: p ? { side: p.side, status: p.status, stop: p.stop, target: p.target, movePct: b ? b.movePct : null, dayN: b ? b.dayN : null } : null, earnings: er };
  }

  function model(inp) {
    var A = side(inp.a, inp), B = side(inp.b, inp);
    if (!A || !B) return { a: A, b: B, ok: false, names: ((inp.screen && inp.screen.rows) || []).map(function (r) { return r.sym; }) };
    var w = inp.watch || [], base = ['SPY', 'QQQ'];
    A.inList = base.indexOf(A.sym) >= 0 || w.indexOf(A.sym) >= 0; B.inList = base.indexOf(B.sym) >= 0 || w.indexOf(B.sym) >= 0;
    return { a: A, b: B, ok: true, same: inp.a === inp.b, day: inp.screen.day, names: inp.screen.rows.map(function (r) { return r.sym; }), sentence: sentence(A, B) };
  }

  // One plain sentence (or two) on how the pair differs this week. Describes, never ranks.
  function sentence(A, B) {
    var s = [];
    if (A.vol && B.vol) {
      var hi = A.vol.movePct >= B.vol.movePct ? A : B, lo = hi === A ? B : A, x = lo.vol.movePct > 0 ? hi.vol.movePct / lo.vol.movePct : null;
      s.push(x != null && x >= 1.15 ? 'This week options price ' + hi.sym + ' to move about ' + x.toFixed(1) + ' times as much as ' + lo.sym + ' (\u00b1' + hi.vol.movePct.toFixed(1) + '% against \u00b1' + lo.vol.movePct.toFixed(1) + '%)'
        : 'This week options price ' + A.sym + ' and ' + B.sym + ' to move about the same (\u00b1' + A.vol.movePct.toFixed(1) + '% and \u00b1' + B.vol.movePct.toFixed(1) + '%)');
    }
    s.push(A.tone === B.tone ? 'both charts show ' + trendWord(A.tone) : A.sym + '\u2019s chart shows ' + trendWord(A.tone) + ' while ' + B.sym + '\u2019s shows ' + trendWord(B.tone));
    if (A.pricey && B.pricey) s.push(A.pricey === B.pricey ? 'options on both look ' + A.pricey : A.sym + '\u2019s options look ' + A.pricey + ' and ' + B.sym + '\u2019s look ' + B.pricey);
    var out = s[0].charAt(0).toUpperCase() + s[0].slice(1);
    if (s.length === 2) out += '; ' + s[1] + '.';
    else if (s.length >= 3) out += '; ' + s[1] + ', and ' + s[2] + '.';
    else out += '.';
    return out;
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return x == null ? '\u2014' : '$' + Number(x).toFixed(2); }
  function sgn(x, d) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(d == null ? 1 : d); }
  function pct(x, d) { return x == null ? '\u2014' : Number(x).toFixed(d == null ? 1 : d) + '%'; }

  // Rows for the side-by-side table: [label, plain A, plain B].
  function rows(M) {
    var A = M.a, B = M.b;
    var cell = {
      trend: function (c) { return c.headline + ' (' + c.ticks + ' of 4 checks up)'; },
      move: function (c) { return c.vol ? '\u00b1' + c.vol.movePct.toFixed(1) + '%, ' + m(c.vol.lo) + ' to ' + m(c.vol.hi) + ' by ' + day(c.vol.weekExp) : 'No quotes'; },
      pricey: function (c) { return c.pricey ? c.pricey.charAt(0).toUpperCase() + c.pricey.slice(1) + ' (' + c.vol.ivRv.toFixed(2) + '\u00d7 real moves)' : '\u2014'; },
      gap: function (c) { return c.gap ? c.gap.charAt(0).toUpperCase() + c.gap.slice(1) + ' (' + c.vol.spreadPct.toFixed(1) + '% of the straddle)' : '\u2014'; },
      play: function (c) { return !c.play ? 'None' : c.play.status === 'waiting' ? 'Paper ' + c.play.side + ' starts at the next open' : 'Paper ' + c.play.side + (c.play.movePct != null ? ', ' + sgn(c.play.movePct) + '% the play\u2019s way, day ' + c.play.dayN + ' of 5' : ''); },
      earn: function (c) { return c.earnings ? day(c.earnings) : 'None in the next two weeks'; }
    };
    return [['Trend', 'trend'], ['This week\u2019s priced move', 'move'], ['Options price', 'pricey'], ['Bid-ask gap', 'gap'], ['Paper play', 'play'], ['Next earnings', 'earn']].map(function (k) { return [k[0], cell[k[1]](A), cell[k[1]](B)]; });
  }
  function numbers(M) {
    var A = M.a, B = M.b, f = function (c, k) { var v = c.vol || {}; return {
      close: m(c.close) + ' (' + sgn(c.chgPct) + '%)', rsi: c.rsi != null ? c.rsi.toFixed(1) : '\u2014', atr: m(c.atr) + (c.atrPct != null ? ' (' + c.atrPct.toFixed(1) + '%)' : ''),
      ma: m(c.levels.e20) + ' \u00b7 ' + m(c.levels.s50) + ' \u00b7 ' + m(c.levels.s200), rng: m(c.levels.lo20) + ' to ' + m(c.levels.hi20),
      str: v.straddle != null ? m(v.straddle) + ' at $' + v.strike : '\u2014', ivw: pct(v.ivWeek), iv30: pct(v.iv30), term: v.term != null ? sgn(v.term) + ' pts' : '\u2014',
      rv: pct(c.rv20), ivrv: v.ivRv != null ? v.ivRv.toFixed(2) + '\u00d7' : '\u2014', skew: v.skew != null ? sgn(v.skew) + ' pts' : '\u2014', spr: v.spreadPct != null ? v.spreadPct.toFixed(1) + '%' : '\u2014' }[k]; };
    return [['Close', 'close'], ['RSI(14)', 'rsi'], ['ATR (share of price)', 'atr'], ['20 \u00b7 50 \u00b7 200-day', 'ma'], ['20-day range', 'rng'], ['Week straddle', 'str'], ['IV this week', 'ivw'], ['IV 30-day', 'iv30'],
      ['Week vs month IV', 'term'], ['Real 20-day volatility', 'rv'], ['IV \u00f7 real', 'ivrv'], ['25-delta put skew', 'skew'], ['Straddle bid-ask', 'spr']].map(function (k) { return [k[0], f(A, k[1]), f(B, k[1])]; });
  }

  function picker(id, M, val) { return '<select id="' + id + '" aria-label="Pick a name">' + M.names.map(function (s) { return '<option' + (s === val ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>'; }

  function render(el, M, opts) {
    opts = opts || {};
    var head = '<div class="cp-pick">' + picker('cpA', M, M.a && M.a.sym) + '<span>vs</span>' + picker('cpB', M, M.b && M.b.sym) + '</div>';
    if (!M.ok) { el.innerHTML = head + '<p class="cp-note">Pick two names the site covers.</p>'; wire(el, opts); return; }
    if (M.same) { el.innerHTML = head + '<p class="cp-note">Pick two different names to compare.</p>'; wire(el, opts); return; }
    var T = rows(M), N = numbers(M);
    el.innerHTML = head
      + '<div class="cp-say"><p>' + esc(M.sentence) + '</p>' + (typeof window !== 'undefined' && window.Share ? window.Share.button('Share this comparison') : '') + '</div>'
      + '<div class="cp-scroll"><table class="cp-t"><thead><tr><th></th><th>' + esc(M.a.sym) + '</th><th>' + esc(M.b.sym) + '</th></tr></thead><tbody>'
      + T.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>'; }).join('') + '</tbody></table></div>'
      + '<details class="cp-more"><summary>All the numbers</summary><div class="cp-scroll"><table class="cp-t cp-n"><thead><tr><th></th><th>' + esc(M.a.sym) + '</th><th>' + esc(M.b.sym) + '</th></tr></thead><tbody>'
      + N.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>'; }).join('') + '</tbody></table></div>'
      + '<p class="cp-note">The bid-ask gap is the two spreads of this week\u2019s at-the-money straddle as a share of its price: the wider it is, the more a round trip costs. IV \u00f7 real compares 30-day implied volatility with the last 20 days\u2019 real moves.</p></details>'
      + '<div class="cp-acts"><a href="index.html?sym=' + encodeURIComponent(M.a.sym) + '">' + esc(M.a.sym) + ' full read</a><a href="index.html?sym=' + encodeURIComponent(M.b.sym) + '">' + esc(M.b.sym) + ' full read</a><a href="' + esc(M.a.sym.toLowerCase()) + '-options.html">' + esc(M.a.sym) + ' options page</a><a href="' + esc(M.b.sym.toLowerCase()) + '-options.html">' + esc(M.b.sym) + ' options page</a>'
      + [M.a, M.b].filter(function (c) { return c.inList === false; }).map(function (c) { return '<button type="button" class="cp-add" data-sym="' + esc(c.sym) + '">\u2606 Add ' + esc(c.sym) + ' to my watchlist</button>'; }).join('')
      + ([M.a, M.b].some(function (c) { return c.inList; }) ? '<a href="my-watchlist.html">My watchlist</a>' : '') + '</div>'
      + '<p class="cp-foot">This shows how the two differ, not which to trade. Chart data from the ' + esc(day(M.day)) + ' close; option prices about 15 minutes delayed. Paper practice and reading only, not advice.</p>';
    var sb = el.querySelector && el.querySelector('.sh-open'); if (sb && window.Share) sb.onclick = function () { window.Share.open(shareSpec(M)); };
    wire(el, opts);
  }
  function wire(el, opts) {
    if (!el.querySelector) return;
    Array.prototype.forEach.call(el.querySelectorAll('.cp-add'), function (b) { b.onclick = function () { if (opts.onAdd) opts.onAdd(b.getAttribute('data-sym')); }; });
    ['cpA', 'cpB'].forEach(function (id) { var s = el.querySelector('#' + id); if (s) s.onchange = function () { if (opts.onPick) opts.onPick(el.querySelector('#cpA').value, el.querySelector('#cpB').value); }; });
  }

  function shareSpec(M) {
    var S = (typeof window !== 'undefined' && window.Share) ? window.Share : null, base = (S && S.SITE) || 'https://options.bpleone.com/';
    var A = M.a, B = M.b;
    return { kind: 'compare', sym: A.sym + '-' + B.sym, title: A.sym + ' vs ' + B.sym + ' this week', tone: 'flat',
      lines: [(A.vol ? A.sym + ' \u00b1' + A.vol.movePct.toFixed(1) + '%' : A.sym) + '  \u00b7  ' + (B.vol ? B.sym + ' \u00b1' + B.vol.movePct.toFixed(1) + '%' : B.sym) + ' priced by ' + (A.vol ? day(A.vol.weekExp).replace(/^\w+, /, '') : 'expiry'),
        A.sym + ': ' + A.headline.toLowerCase() + '  \u00b7  ' + B.sym + ': ' + B.headline.toLowerCase(),
        'Options: ' + A.sym + ' ' + (A.pricey || 'no quotes') + '  \u00b7  ' + B.sym + ' ' + (B.pricey || 'no quotes'),
        'Bid-ask gap: ' + A.sym + ' ' + (A.gap || 'no quotes') + '  \u00b7  ' + B.sym + ' ' + (B.gap || 'no quotes')],
      bars: null, asOf: 'Data: the ' + day(M.day) + ' close', url: base + 'compare.html#' + A.sym + '-' + B.sym,
      text: A.sym + ' vs ' + B.sym + ' this week: ' + M.sentence + ' (practice only, not advice)' };
  }

  var api = { model: model, render: render, rows: rows, numbers: numbers, sentence: sentence, shareSpec: shareSpec };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Compare = api;
})();
