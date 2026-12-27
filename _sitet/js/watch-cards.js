/* My watchlist (12/27). Extends the Today page's watchlist (the same tk_watch list in this browser, no account): one
   short card per name with the trend, this week's priced move, whether options look pricey next to the stock's real
   moves, any open paper play and the next earnings date when the site's earnings scanner lists one. The full numbers
   sit one tap away. Reads only files the site already publishes. Pure model() for the tests; render() draws it.
   Practice and reading only, never advice. */
(function () {
  'use strict';
  var KEY = 'tk_watch', BASE = ['SPY', 'QQQ'];
  function r1(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10) / 10; }

  // The names to show: SPY and QQQ always, then the visitor's own list, only names the site covers.
  function names(watch, screen) {
    var known = {}; ((screen && screen.rows) || []).forEach(function (r) { known[r.sym] = 1; });
    return BASE.concat((watch || []).filter(function (s) { return BASE.indexOf(s) < 0; })).filter(function (s, i, a) { return a.indexOf(s) === i && known[s]; });
  }
  function load(store) { try { var a = JSON.parse((store || localStorage).getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(function (s) { return /^[A-Z]{1,6}$/.test(s); }) : []; } catch (e) { return []; } }
  function save(list, store) { try { (store || localStorage).setItem(KEY, JSON.stringify(list)); } catch (e) {} }

  // inp: { watch, screen, vol (VolSheet.model), rec (play-record), board (OpenBoard.model, optional), crush (iv-crush) }
  function model(inp) {
    var rows = {}; ((inp.screen && inp.screen.rows) || []).forEach(function (r) { rows[r.sym] = r; });
    var vol = {}; ((inp.vol && inp.vol.rows) || []).forEach(function (v) { vol[v.sym] = v; });
    var bd = {}; ((inp.board && inp.board.plays) || []).forEach(function (b) { bd[b.sym] = b; });
    var er = {}; ((inp.crush && inp.crush.rows) || []).forEach(function (r) { if (r.sym && r.date && (!er[r.sym] || r.date < er[r.sym])) er[r.sym] = r.date; });
    var list = names(inp.watch, inp.screen);
    var cards = list.map(function (s) {
      var r = rows[s], v = vol[s] || null;
      var plays = ((inp.rec && inp.rec.plays) || []).filter(function (p) { return p.sym === s && (p.status === 'open' || p.status === 'waiting'); });
      var p = plays[0] || null;
      var pricey = v && v.ivRv != null ? (v.ivRv >= 1.25 ? 'rich' : v.ivRv <= 0.8 ? 'cheap' : 'fair') : null;
      return { sym: s, name: r.name, close: r.close, chgPct: r.chgPct, day: r.day, headline: r.headline, tone: r.tone, ticks: r.ticks, rsi: r.rsi, atr: r.atr, levels: r.levels || {}, rv20: r.rv20 != null ? r1(r.rv20 * 100) : null,
        setups: (r.setups || []).map(function (x) { return x.label; }), vol: v, pricey: pricey,
        play: p ? { side: p.side, status: p.status, entry: p.entry, stop: p.stop, target: p.target, entryDay: p.entryDay, board: bd[s] || null } : null,
        earnings: er[s] || null, crushChecked: !!(inp.crush && inp.crush.rows) };
    });
    return { day: inp.screen && inp.screen.day, cards: cards, base: BASE.slice(), mine: list.filter(function (s) { return BASE.indexOf(s) < 0; }),
      addable: ((inp.screen && inp.screen.rows) || []).map(function (r) { return r.sym; }).filter(function (s) { return list.indexOf(s) < 0; }),
      windowDays: (inp.crush && inp.crush.windowDays) || 14 };
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return x == null ? '\u2014' : '$' + Number(x).toFixed(2); }
  function sgn(x, d) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(d == null ? 1 : d); }

  // The plain lines on a card, in the order a beginner reads them.
  function lines(c, M) {
    var out = [];
    out.push({ k: 'Trend', t: c.ticks + ' of 4 chart checks say up' + (c.setups.length ? '. New on the chart: ' + c.setups.join(', ').toLowerCase() + '.' : '.') });
    if (c.vol) out.push({ k: 'This week', t: 'Options price a move of about \u00b1' + c.vol.movePct.toFixed(1) + '% by ' + day(c.vol.weekExp) + ': ' + m(c.vol.lo) + ' to ' + m(c.vol.hi) + '.' });
    else out.push({ k: 'This week', t: 'No priced move: the option quotes for ' + c.sym + ' did not load.' });
    if (c.pricey) out.push({ k: 'Options', t: c.pricey === 'rich' ? 'Look pricey: implied volatility is ' + c.vol.ivRv.toFixed(2) + '\u00d7 the last 20 days\u2019 real moves, so buyers pay up.'
      : c.pricey === 'cheap' ? 'Look cheap: implied volatility is only ' + c.vol.ivRv.toFixed(2) + '\u00d7 the last 20 days\u2019 real moves.'
      : 'Look fairly priced: implied volatility is ' + c.vol.ivRv.toFixed(2) + '\u00d7 the last 20 days\u2019 real moves.' });
    if (c.play) {
      var b = c.play.board;
      out.push({ k: 'Paper play', t: c.play.status === 'waiting' ? 'A paper ' + c.play.side + ' starts at the next open.'
        : 'Open paper ' + c.play.side + (b ? ', ' + sgn(b.movePct) + '% the play\u2019s way, day ' + b.dayN + ' of 5' : '') + '. Stop ' + m(c.play.stop) + ', target ' + m(c.play.target) + '.' });
    }
    out.push({ k: 'Earnings', t: c.earnings ? 'Reports on ' + day(c.earnings) + '. Option prices often drop right after a report.' : c.crushChecked ? 'No report in the next ' + M.windowDays + ' days on the site\u2019s earnings list.' : 'The earnings list did not load.' });
    return out;
  }

  function card(c, M) {
    var tone = c.tone === 'up' ? 'up' : c.tone === 'down' ? 'down' : 'mixed', v = c.vol;
    var pro = '<table><tbody>'
      + '<tr><th>Close</th><td>' + m(c.close) + ' (' + sgn(c.chgPct) + '% on ' + esc(day(c.day)) + ')</td></tr>'
      + '<tr><th>RSI(14) \u00b7 ATR</th><td>' + (c.rsi != null ? c.rsi.toFixed(1) : '\u2014') + ' \u00b7 ' + m(c.atr) + '</td></tr>'
      + '<tr><th>20 \u00b7 50 \u00b7 200-day</th><td>' + m(c.levels.e20) + ' \u00b7 ' + m(c.levels.s50) + ' \u00b7 ' + m(c.levels.s200) + '</td></tr>'
      + '<tr><th>20-day range</th><td>' + m(c.levels.lo20) + ' to ' + m(c.levels.hi20) + '</td></tr>'
      + (v ? '<tr><th>Week straddle</th><td>' + m(v.straddle) + ' at the $' + esc(v.strike) + ' strike, ' + esc(day(v.weekExp)) + (v.thin ? ' (wide spreads)' : '') + '</td></tr>'
        + '<tr><th>IV week \u00b7 30-day</th><td>' + (v.ivWeek != null ? v.ivWeek.toFixed(1) + '%' : '\u2014') + ' \u00b7 ' + (v.iv30 != null ? v.iv30.toFixed(1) + '%' : '\u2014') + (v.term != null ? ' (' + sgn(v.term) + ' pts)' : '') + '</td></tr>'
        + '<tr><th>Real 20-day \u00b7 IV \u00f7 real</th><td>' + (c.rv20 != null ? c.rv20.toFixed(1) + '%' : '\u2014') + ' \u00b7 ' + (v.ivRv != null ? v.ivRv.toFixed(2) + '\u00d7' : '\u2014') + '</td></tr>'
        + '<tr><th>25-delta put skew</th><td>' + (v.skew != null ? sgn(v.skew) + ' pts' : '\u2014') + '</td></tr>' : '')
      + (c.setups.length ? '<tr><th>Setups</th><td>' + esc(c.setups.join(', ')) + '</td></tr>' : '')
      + '</tbody></table>';
    return '<article class="mw-card" id="mw-' + esc(c.sym) + '"><div class="mw-top"><div><b>' + esc(c.sym) + '</b> <span class="mw-name">' + esc(c.name) + '</span></div>'
      + '<div class="mw-px">' + m(c.close) + ' <span class="' + (c.chgPct >= 0 ? 'up' : 'down') + '">' + sgn(c.chgPct) + '%</span></div></div>'
      + '<div class="mw-tone ' + tone + '">' + esc(c.headline) + '</div>'
      + '<dl class="mw-lines">' + lines(c, M).map(function (x) { return '<dt>' + esc(x.k) + '</dt><dd>' + esc(x.t) + '</dd>'; }).join('') + '</dl>'
      + '<details class="mw-pro"><summary>All the numbers</summary>' + pro + '</details>'
      + '<div class="mw-acts"><a href="index.html?sym=' + encodeURIComponent(c.sym) + '">Open the full read</a>'
      + (c.play && c.play.status === 'open' ? '<a href="open-plays.html#whatif-' + encodeURIComponent(c.sym) + '">What if? on the paper play</a>' : '')
      + '<a href="compare.html#' + encodeURIComponent(c.sym) + '-' + (c.sym === 'SPY' ? 'QQQ' : 'SPY') + '">Compare</a>'
      + (M.base.indexOf(c.sym) < 0 ? '<button type="button" class="mw-rm" data-sym="' + esc(c.sym) + '">Remove</button>' : '') + '</div></article>';
  }

  function render(el, M, opts) {
    opts = opts || {};
    var add = M.addable.length ? '<label class="mw-add">Add a name <select id="mwAddSel"><option value="">Pick one</option>' + M.addable.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('') + '</select></label>' : '';
    el.innerHTML = '<div class="mw-head"><p class="mw-note">' + (M.mine.length ? 'Your ' + M.mine.length + ' name' + (M.mine.length === 1 ? '' : 's') + ' plus SPY and QQQ.' : 'SPY and QQQ to start. Add the names you follow.') + ' Saved only in this browser: no account, and nobody else sees it. The same list as the Today page.</p>' + add + '</div>'
      + '<div class="mw-grid">' + M.cards.map(function (c) { return card(c, M); }).join('') + '</div>'
      + '<p class="mw-foot">Chart data from the ' + esc(day(M.day)) + ' close; option prices about 15 minutes delayed. Paper practice and reading only, not advice.</p>';
    if (!el.querySelector) return;
    var sel = el.querySelector('#mwAddSel'); if (sel) sel.onchange = function () { if (sel.value && opts.onAdd) opts.onAdd(sel.value); };
    Array.prototype.forEach.call(el.querySelectorAll('.mw-rm'), function (b) { b.onclick = function () { if (opts.onRemove) opts.onRemove(b.getAttribute('data-sym')); }; });
  }

  var api = { model: model, render: render, lines: lines, names: names, load: load, save: save, KEY: KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WatchCards = api;
})();
