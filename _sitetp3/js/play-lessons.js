/* Paper play lessons (12/27). One card for every finished paper play: what the idea was, what the stock did, what
   the option did, why it won or lost, and one takeaway, in plain words; the numbers sit underneath for traders.
   "Why" splits the option's estimated result into four parts, each a Black-Scholes reprice using the same model the
   record grades with: the stock's move (new price, same time and volatility), time passing (new time), the
   volatility change (new volatility, SPY/QQQ only; the four-check record holds volatility fixed) and the cost.
   Reads data/snap/ta-pick.json (SPY and QQQ) and data/snap/play-record.json (the other names). Fills in by itself
   as plays finish. Paper practice only, never advice. */
(function () {
  'use strict';
  var TP = (typeof module !== 'undefined' && module.exports) ? require('./trade-plan.js') : (typeof window !== 'undefined' ? window.TradePlan : null);
  function bs() { return TP.bs.apply(null, arguments); }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function cal(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function solveIv(S, K, T, price, call) { if (!(price > 0) || !(T > 0)) return null; var lo = 0.005, hi = 3; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (bs(S, K, T, m, call) > price) hi = m; else lo = m; } return (lo + hi) / 2; }
  function delta(S, K, T, iv, call) { if (!(T > 0) || !(iv > 0)) return null; var d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / (iv * Math.sqrt(T)); var n = TP.ncdf(d1); return call ? n : n - 1; }

  // One finished play in a common shape, with the four-part split.
  function fromPick(p, cfg) {
    var call = p.side === 'call', c = cfg || { dteCal: 7, ivMult: 0.9, cost: 0.03 };
    var T0d = c.dteCal, used = cal(p.entryDay, p.exitDay) + (p.how === 'time' ? 0.75 : 0.5), T1d = Math.max(T0d - used, 0.5);
    var iv0 = p.vol / 100 * c.ivMult, S0 = p.entry, S1 = p.exit, K = p.strike;
    var iv1 = solveIv(S1, K, T1d / 365, p.estPremOut, call) || iv0;
    return finish({ src: 'pick', sym: p.sym, side: p.side, call: call, rule: p.sym === 'SPY' ? 'SPY\u2019s Pick rule' : p.sym + '\u2019s Pick rule', reasons: p.reasons || [],
      signalDay: p.day, entryDay: p.entryDay, exitDay: p.exitDay, entry: S0, exit: S1, how: p.how, stop: p.stop, target: p.target, atr: p.atr, strike: K,
      T0d: T0d, T1d: r2(T1d), iv0: iv0, iv1: iv1, cost: c.cost, optIn: p.estPremIn, optOut: p.estPremOut, optPct: p.optPct, usd: p.usdPerContract });
  }
  function fromPlay(p) {
    var call = p.side === 'call', T0d = 14, T1d = Math.max(0, 14 - cal(p.entryDay, p.exitDay));
    return finish({ src: 'play', sym: p.sym, side: p.side, call: call, rule: 'the four-check rule', reasons: [call ? 'All four checks leaned up at the close' : 'All four checks leaned down at the close'],
      signalDay: p.signalDay, entryDay: p.entryDay, exitDay: p.exitDay, entry: p.entry, exit: p.exitPx, how: p.how, stop: p.stop, target: p.target, atr: p.atr, strike: p.strike,
      T0d: T0d, T1d: T1d, iv0: p.iv, iv1: p.iv, cost: 0.03, optIn: p.optIn, optOut: p.optOut, optPct: p.optPct, usd: p.paper });
  }
  function finish(x) {
    var K = x.strike, c = x.call, T0 = x.T0d / 365, T1 = x.T1d / 365;
    var p0 = bs(x.entry, K, T0, x.iv0, c), a = bs(x.exit, K, T0, x.iv0, c), b = bs(x.exit, K, T1, x.iv0, c), p1 = bs(x.exit, K, T1, x.iv1, c);
    x.parts = { price: Math.round((a - p0) * 100), time: Math.round((b - a) * 100), vol: Math.round((p1 - b) * 100), cost: -Math.round(x.cost * p0 * 100) };
    x.movePct = r2((x.exit / x.entry - 1) * 100 * (c ? 1 : -1));
    x.moveAtr = x.atr > 0 ? r2((x.exit - x.entry) / x.atr * (c ? 1 : -1)) : null;
    x.delta0 = r2(delta(x.entry, K, T0, x.iv0, c));
    x.win = x.usd > 0;
    var big = ['price', 'time', 'vol'].sort(function (m, n) { return Math.abs(x.parts[n]) - Math.abs(x.parts[m]); })[0];
    x.main = big;
    x.takeaway = takeaway(x);
    return x;
  }
  function takeaway(x) {
    if (x.win) {
      if (x.how === 'target') return 'The move came quickly enough. Taking the win at the target locked it in before time passing could eat into it.';
      if (x.main === 'price') return 'The stock moved the right way and the option followed. Ending on the last day kept the plan simple, though a target hit would have paid more.';
      return 'A win this time, but most of it did not come from the stock\u2019s move, so do not read too much into it.';
    }
    if (x.how === 'stop') return 'The stock went the wrong way and the stop did its job: it kept the loss to about one normal day\u2019s move on the stock.';
    if (x.main === 'time') return 'A short-dated option needs the move to come fast. When the stock goes nowhere, time passing alone turns it into a loss.';
    if (x.main === 'vol') return 'Volatility fell after the option was bought, so the option lost value even apart from the stock\u2019s move.';
    return 'The stock drifted the wrong way without reaching the stop, and time passing added to the loss.';
  }

  // in: { pick: ta-pick.json, rec: play-record.json }
  function model(inp) {
    var plan = (inp.pick && inp.pick.plan) || {}, out = [];
    ((inp.pick && inp.pick.picks) || []).forEach(function (p) { if (p.status === 'done' && p.exit != null && p.estPremIn > 0) out.push(fromPick(p, plan[p.sym])); });
    ((inp.rec && inp.rec.plays) || []).forEach(function (p) { if (p.status === 'done' && p.exitPx != null && p.optIn > 0) out.push(fromPlay(p)); });
    out.sort(function (a, b) { return a.exitDay < b.exitDay ? 1 : a.exitDay > b.exitDay ? -1 : a.sym < b.sym ? -1 : 1; });
    var tot = { price: 0, time: 0, vol: 0, cost: 0 }; out.forEach(function (x) { for (var k in tot) tot[k] += x.parts[k]; });
    var open = []
      .concat(((inp.pick && inp.pick.picks) || []).filter(function (p) { return p.status !== 'done'; }).map(function (p) { return { sym: p.sym, side: p.side, src: 'pick' }; }))
      .concat(((inp.rec && inp.rec.plays) || []).filter(function (p) { return p.status === 'open' || p.status === 'waiting'; }).map(function (p) { return { sym: p.sym, side: p.side, waiting: p.status === 'waiting', entryDay: p.entryDay, src: 'play' }; }));
    return { done: out, wins: out.filter(function (x) { return x.win; }).length, losses: out.filter(function (x) { return !x.win; }).length,
      usd: out.reduce(function (a, x) { return a + (x.usd || 0); }, 0), parts: tot, open: open };
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return '$' + Number(x).toFixed(2); }
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(x).toLocaleString('en-US'); }
  function pct(x) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(1) + '%'; }
  var PART = { price: 'The stock\u2019s move', time: 'Time passing', vol: 'Volatility change', cost: 'Trading cost' };

  // Plain words for the SPY and QQQ rules' reasons, so a beginner knows what the signal meant.
  function plain(x) {
    if (x.src !== 'pick') return '';
    var rs = x.reasons.join(' ');
    if (/RSI\(2\)/.test(rs)) return x.call ? ' In plain words: the price had just dropped sharply for a couple of days while still above its 200-day average, which this rule reads as a dip likely to bounce.' : ' In plain words: the price had just run up sharply for a couple of days while still below its 200-day average, which this rule reads as a bounce likely to fade.';
    if (/MACD/.test(rs)) return ' In plain words: momentum had just turned (the MACD line crossed its signal line), and the rule bets that the turn carries on for a day.';
    return '';
  }
  function idea(x) {
    var why = x.reasons.length ? x.reasons.join('; ') : '';
    return (x.src === 'pick' ? x.rule + ' gave a ' + x.side + ' signal at the ' + day(x.signalDay) + ' close (' + why + ').' : why + ' on ' + day(x.signalDay) + ', so ' + x.rule + ' bet on a ' + (x.call ? 'rise' : 'fall') + '.')
      + plain(x) + ' On paper it bought a $' + x.strike + ' ' + x.side + ' at the ' + day(x.entryDay) + ' open.';
  }
  function stock(x) {
    var dir = x.exit >= x.entry ? 'up ' : 'down ', right = x.movePct > 0;
    var end = x.how === 'stop' ? 'That hit the stop (' + m(x.stop) + '), so the play ended there.' : x.how === 'target' ? 'That reached the target (' + m(x.target) + '), so the play took the win.' : 'Neither the stop (' + m(x.stop) + ') nor the target (' + m(x.target) + ') was hit, so the rule sold on its last day.';
    return x.sym + ' went from ' + m(x.entry) + ' to ' + m(x.exit) + ' by ' + day(x.exitDay) + ', ' + dir + Math.abs((x.exit / x.entry - 1) * 100).toFixed(1) + '%, ' + (right ? 'the right way' : 'the wrong way') + ' for a ' + x.side + '. ' + end;
  }
  function option(x) { return 'The option cost about ' + m(x.optIn) + ' and was worth about ' + m(x.optOut) + ' at the end: ' + pct(x.optPct) + ' after costs, ' + usd(x.usd) + ' for one contract.'; }
  function why(x) {
    var p = x.parts, order = ['price', 'time', 'vol'].filter(function (k) { return p[k] !== 0; }).sort(function (a, b) { return Math.abs(p[b]) - Math.abs(p[a]); });
    var lead = order[0], words = { price: 'the stock\u2019s move', time: 'time passing', vol: 'the change in volatility' };
    return 'Most of the ' + (x.win ? 'gain' : 'loss') + ' came from ' + words[lead] + '. ' + order.map(function (k, i) { var t = PART[k] + ' ' + usd(p[k]); return i ? t.charAt(0).toLowerCase() + t.slice(1) : t; }).join(', ') + ', and the trading cost ' + usd(p.cost) + '.';
  }
  function bars(x) {
    var p = x.parts, mx = Math.max.apply(null, ['price', 'time', 'vol', 'cost'].map(function (k) { return Math.abs(p[k]); }).concat([1]));
    return '<div class="pl-parts" role="img" aria-label="Where the result came from">' + ['price', 'time', 'vol', 'cost'].map(function (k) {
      var v = p[k], w = Math.abs(v) / mx * 50;
      return '<div class="pl-pr"><span class="pl-pk">' + PART[k] + '</span><span class="pl-track"><i class="' + (v >= 0 ? 'g' : 'r') + '" style="' + (v >= 0 ? 'left:50%' : 'right:50%') + ';width:' + w.toFixed(1) + '%"></i></span><span class="pl-pv ' + (v >= 0 ? 'g' : 'r') + '">' + usd(v) + '</span></div>';
    }).join('') + '</div>';
  }
  function card(x) {
    return '<article class="pl-card" id="lesson-' + esc(x.sym) + '-' + esc(x.exitDay) + '"><div class="pl-top"><div><b>' + esc(x.sym) + '</b> <span class="pl-side ' + (x.call ? 'c' : 'p') + '">' + (x.call ? 'Call' : 'Put') + '</span> <span class="pl-when">' + esc(day(x.entryDay)) + ' to ' + esc(day(x.exitDay)) + '</span></div>'
      + '<span class="pl-res ' + (x.win ? 'g' : 'r') + '">' + (x.win ? 'Win ' : 'Loss ') + usd(x.usd) + '</span></div>'
      + '<dl class="pl-story"><dt>The idea</dt><dd>' + esc(idea(x)) + '</dd><dt>What the stock did</dt><dd>' + esc(stock(x)) + '</dd><dt>What the option did</dt><dd>' + esc(option(x)) + '</dd><dt>Why</dt><dd>' + esc(why(x)) + '</dd></dl>'
      + bars(x)
      + '<p class="pl-take"><b>Takeaway:</b> ' + esc(x.takeaway) + '</p>'
      + '<details class="pl-num"><summary>The numbers</summary><table><tbody>'
      + row('Stock', m(x.entry) + ' \u2192 ' + m(x.exit) + ' (' + pct(x.movePct) + ' the play\u2019s way' + (x.moveAtr != null ? ', ' + (x.moveAtr < 0 ? '\u2212' : '') + Math.abs(x.moveAtr).toFixed(2) + ' ATR' : '') + ')')
      + row('Stop / target', m(x.stop) + ' / ' + m(x.target) + (x.atr ? ' (ATR ' + m(x.atr) + ')' : ''))
      + row('Contract', '$' + x.strike + ' ' + x.side + ', ' + x.T0d + ' days to expiry at entry, about ' + x.T1d + ' days at exit')
      + row('Volatility', (x.iv0 * 100).toFixed(1) + '% at entry' + (x.src === 'pick' ? ', ' + (x.iv1 * 100).toFixed(1) + '% at exit (from VIX)' : ', held fixed in this estimate'))
      + row('Delta at entry', x.delta0 != null ? (x.delta0 < 0 ? '\u2212' : '') + Math.abs(x.delta0).toFixed(2) : '\u2014')
      + row('Option', m(x.optIn) + ' \u2192 ' + m(x.optOut) + ', ' + pct(x.optPct) + ' after ' + Math.round(x.cost * 100) + '% cost')
      + '</tbody></table><p class="pl-sub">Black-Scholes estimates, not fills. The four parts are reprices in order (price, then time, then volatility), so they add up to the result give or take rounding.</p></details>'
      + '</article>';
  }
  function row(k, v) { return '<tr><th>' + esc(k) + '</th><td>' + esc(v) + '</td></tr>'; }

  function render(el, M) {
    var n = M.done.length;
    var nPick = M.done.filter(function (x) { return x.src === 'pick'; }).length, nPlay = n - nPick;
    // 1/2/27: the other pages count the two rules apart (18 paper plays, 1 daily pick), so this total says what it adds up.
    var head = '<div class="pl-sum"><div class="pl-big"><b>' + n + '</b> finished paper trade' + (n === 1 ? '' : 's') + (nPick && nPlay ? ': ' + nPlay + ' paper play' + (nPlay === 1 ? '' : 's') + ' and ' + nPick + ' daily pick' + (nPick === 1 ? '' : 's') : '') + '</div>'
      + (n ? '<div class="pl-split"><span class="g">' + M.wins + ' won</span> \u00b7 <span class="r">' + M.losses + ' lost</span> \u00b7 ' + usd(M.usd) + ' on paper</div>' : '') + '</div>';
    var src = n ? '<div class="pl-all"><div class="pl-tt">Where all the results came from</div>' + bars({ parts: M.parts }) + '</div>' : '';
    var open = M.open.length ? '<p class="pl-note">' + M.open.length + ' more ' + (M.open.length === 1 ? 'play is' : 'plays are') + ' still running (' + M.open.map(function (o) { return esc(o.sym); }).join(', ') + '). Each gets its lesson here the evening it finishes.</p>' : '';
    el.innerHTML = head + src + open + (n ? '<div class="pl-list">' + M.done.map(card).join('') + '</div>' : '<p class="pl-note">No paper play has finished yet.</p>')
      + '<p class="pl-foot">Paper practice only. These plays come from rules that lost money in their back-tests; a lesson explains one result, it does not predict the next. Not advice; this site never places a trade.</p>';
  }

  var api = { model: model, render: render, fromPick: fromPick, fromPlay: fromPlay, card: card };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PlayLessons = api;
})();
