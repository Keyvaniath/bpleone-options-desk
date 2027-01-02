/* What if? (12/27). On each open paper play: move the stock price and the day, and see what the play's option would be
   worth and whether the play would win or lose. Uses the same estimate the paper record grades with: Black-Scholes
   (TradePlan.bs, no rate or dividend), the play's own strike and entry volatility, an option about 14 calendar days
   from expiry at entry, and a 3% cost on the way in. Every value is an estimate, not a quote. For traders, the
   estimated Greeks and the assumptions sit underneath. Paper practice only; never advice. */
(function () {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var DAYS_TO_EXP = 14, COST = 0.03, HOLD = 5;
  function TPm() { return node ? require('./trade-plan.js') : window.TradePlan; }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function calDays(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function addDays(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function pdf(x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); }

  // The play's sessions, day 1 (entry) to day 5 (last day), and the estimated expiry.
  function sessions(play, PP) { var out = [play.entryDay]; while (out.length < HOLD) out.push(PP.nextSession(out[out.length - 1])); return out; }
  function expiry(play) { return addDays(play.entryDay, DAYS_TO_EXP); }

  // Estimated Greeks per share at price S with T years left (no rate or dividend).
  function greeks(S, K, T, iv, call) {
    var TP = TPm();
    if (!(T > 1e-7) || !(iv > 0)) return { delta: call ? (S > K ? 1 : 0) : (S < K ? -1 : 0), gamma: 0, theta: 0, vega: 0 };
    var v = iv * Math.sqrt(T), d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / v;
    return { delta: call ? TP.ncdf(d1) : TP.ncdf(d1) - 1, gamma: pdf(d1) / (S * v), theta: -S * pdf(d1) * iv / (2 * Math.sqrt(T)) / 365, vega: S * pdf(d1) * Math.sqrt(T) / 100 };
  }

  // One scenario. play: { side, entry, entryDay, stop, target, strike, iv, atr }; at: { px, day, volPts }.
  function calc(play, at, PP) {
    var TP = TPm(), call = play.side === 'call', iv = play.iv;
    var ivNow = Math.max(0.02, iv + (at.volPts || 0) / 100);
    var v0 = TP.bs(play.entry, play.strike, DAYS_TO_EXP / 365, iv, call), paid = v0 * (1 + COST);
    var left = Math.max(0, DAYS_TO_EXP - calDays(play.entryDay, at.day)), T = left / 365;
    var v1 = TP.bs(at.px, play.strike, T, ivNow, call);
    var pct = v0 > 0 ? (v1 / v0 - 1 - COST) * 100 : null, usd = v0 > 0 ? Math.round((v1 - v0 - COST * v0) * 100) : null;
    var days = sessions(play, PP), dayN = Math.max(1, days.indexOf(at.day) + 1), last = at.day === days[days.length - 1];
    var hitT = call ? at.px >= play.target : at.px <= play.target, hitS = call ? at.px <= play.stop : at.px >= play.stop;
    var state = hitS ? 'stop' : hitT ? 'target' : last ? 'time' : 'open';
    var g = greeks(at.px, play.strike, T, ivNow, call);
    var moneyness = call ? at.px - play.strike : play.strike - at.px;
    return { v0: r2(v0), paid: r2(paid), v1: r2(v1), pct: r2(pct), usd: usd, win: usd != null ? usd > 0 : null, state: state, dayN: dayN, last: last,
      daysLeft: left, intrinsic: r2(Math.max(0, moneyness)), timeValue: r2(Math.max(0, v1 - Math.max(0, moneyness))), iv: ivNow,
      delta: r2(g.delta), gamma: Math.round(g.gamma * 1e4) / 1e4, theta: r2(g.theta), vega: r2(g.vega), expiry: expiry(play), movePct: r2((at.px / play.entry - 1) * 100) };
  }

  // Price slider range: half an ATR past the stop and the target, in steps of about a twentieth of an ATR.
  function range(play) {
    var lo = Math.min(play.stop, play.target) - 0.5 * play.atr, hi = Math.max(play.stop, play.target) + 0.5 * play.atr;
    var step = Math.max(0.01, Math.round(play.atr / 20 * 100) / 100);
    return { lo: r2(Math.max(0.01, lo)), hi: r2(hi), step: step };
  }

  // The four prices a trader checks, valued on the chosen day.
  function ladder(play, at, PP) {
    var pts = [['Stop', play.stop], ['Entry', play.entry], ['Now', play.px], ['Target', play.target]];
    return pts.filter(function (p) { return p[1] > 0; }).map(function (p) { var c = calc(play, { px: p[1], day: at.day, volPts: at.volPts }, PP); return { k: p[0], px: p[1], v1: c.v1, pct: c.pct, usd: c.usd }; });
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return '$' + Number(x).toFixed(2); }
  function sgn(x, d) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(d == null ? 1 : d); }
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(x).toLocaleString('en-US'); }

  function words(play, c, at) {
    var who = play.sym, side = play.side === 'call' ? 'call' : 'put';
    var when = c.last ? 'at the close on ' + day(at.day) + ', the play\u2019s last day' : 'at the close on ' + day(at.day) + ' (day ' + c.dayN + ' of 5)';
    var head = 'If ' + who + ' is at ' + m(at.px) + ' ' + when + ', the ' + side + ' would be worth about ' + m(c.v1) + ', against ' + m(c.paid) + ' paid with costs.';
    var res = c.usd > 0 ? 'That is a paper gain of about $' + Math.abs(c.usd).toLocaleString('en-US') + ' on one contract (' + sgn(c.pct, 0) + '%).' : c.usd < 0 ? 'That is a paper loss of about ' + usd(c.usd).replace('\u2212', '') + ' on one contract (' + sgn(c.pct, 0) + '%).' : 'That is about break-even.';
    var st = c.state === 'target' ? 'The price is at or past the target, so the play would close here and count as a win.'
      : c.state === 'stop' ? 'The price is at or past the stop, so the play would close here' + (c.usd > 0 ? ', even though the option shows a small gain.' : ' with a loss.')
      : c.state === 'time' ? 'Neither level is reached, so the play would close at this price at the end of day 5 and count as a ' + (c.win ? 'win.' : 'loss.')
      : 'Neither level is reached, so the play would still be running' + (c.win ? ', ahead.' : ', behind.');
    return { head: head, res: res, st: st };
  }

  function panel(play, c, at, rg, days, L) {
    var w = words(play, c, at), tone = c.state === 'target' || (c.state !== 'stop' && c.win) ? 'good' : 'bad';
    return '<div class="wf-out ' + tone + '"><div class="wf-big">' + m(c.v1) + ' <span>' + (c.usd != null ? usd(c.usd) + ' a contract' : '') + '</span></div>'
      + '<p>' + esc(w.head) + ' ' + esc(w.res) + '</p><p class="wf-st">' + esc(w.st) + '</p></div>'
      + '<details class="wf-pro"><summary>Greeks and assumptions</summary>'
      + '<div class="wf-gk"><div><b>' + (c.delta < 0 ? '\u2212' : '') + Math.abs(c.delta).toFixed(2) + '</b>Delta</div><div><b>' + c.gamma.toFixed(4) + '</b>Gamma</div><div><b>' + sgn(c.theta, 2) + '</b>Theta a day</div><div><b>' + c.vega.toFixed(2) + '</b>Vega a vol point</div></div>'
      + '<p class="wf-sub">Per share; multiply by 100 for one contract. Delta: how much the option moves for a $1 move in the stock. Gamma: how fast delta changes. Theta: what one more calendar day costs. Vega: what one point of volatility is worth.</p>'
      + '<div class="wf-scroll"><table><thead><tr><th>Price on ' + esc(day(at.day)) + '</th><th>Option</th><th>Result</th></tr></thead><tbody>'
      + L.map(function (r) { return '<tr><td>' + esc(r.k) + ' ' + m(r.px) + '</td><td>' + m(r.v1) + '</td><td class="' + (r.usd > 0 ? 'g' : 'r') + '">' + sgn(r.pct, 0) + '% (' + usd(r.usd) + ')</td></tr>'; }).join('') + '</tbody></table></div>'
      + '<div class="wf-vol" role="group" aria-label="Volatility change">Volatility: ' + [-5, 0, 5].map(function (v) { return '<button type="button" data-vol="' + v + '" class="' + ((at.volPts || 0) === v ? 'on' : '') + '">' + (v === 0 ? 'Same as entry' : sgn(v, 0) + ' pts') + '</button>'; }).join('') + '</div>'
      + '<ul class="wf-as"><li>Strike $' + esc(play.strike) + ' ' + esc(play.side) + ', estimated expiry ' + esc(day(c.expiry)) + ' (14 calendar days after entry); ' + c.daysLeft + ' days left on the chosen day.</li>'
      + '<li>Volatility ' + Math.round(c.iv * 100) + '%' + (at.volPts ? ' (entry ' + Math.round(play.iv * 100) + '% ' + sgn(at.volPts, 0) + ' pts)' : ', the 30-day implied volatility when the play went in') + '. Black-Scholes, no interest rate or dividend.</li>'
      + '<li>Paid ' + m(c.v0) + ' plus a 3% cost (' + m(c.paid) + '), the same as the paper record. Value at the chosen close: ' + m(c.intrinsic) + ' intrinsic, ' + m(c.timeValue) + ' time value.</li>'
      + '<li>The record checks the stop and target against each day\u2019s high and low; this slider uses one closing price, so a day that touches a level and comes back is not shown.</li></ul>'
      + '</details>';
  }

  // Draw the sliders into box for one board play x (from OpenBoard.model) and keep them live.
  function mount(box, x, deps) {
    // Your path counts What if? as used once a panel opens (kept in this browser only).
    try { if (typeof localStorage !== 'undefined') { var seen = JSON.parse(localStorage.getItem('opt_seen') || '{}') || {}; if (!seen.wf) { seen.wf = new Date().toISOString().slice(0, 10); localStorage.setItem('opt_seen', JSON.stringify(seen)); } } } catch (e) {}
    var PP = deps.PP, days = sessions(x, PP), rg = range(x);
    var di = Math.max(0, days.indexOf(x.pxDay)); if (days.indexOf(x.pxDay) < 0) di = x.pxDay > days[days.length - 1] ? days.length - 1 : 0;
    var at = { px: Math.min(rg.hi, Math.max(rg.lo, x.px)), day: days[di], volPts: 0 };
    box.innerHTML = '<p class="wf-intro">Move the price and the day to see what the ' + esc(x.sym) + ' ' + esc(x.side) + ' would be worth. These are estimates for practice.</p>'
      + '<label class="wf-row"><span>Price <b class="wf-pv"></b> <i class="wf-mv"></i></span><input type="range" class="wf-px" min="' + rg.lo + '" max="' + rg.hi + '" step="' + rg.step + '" value="' + at.px + '" aria-label="' + esc(x.sym) + ' price"></label>'
      + '<div class="wf-ticks">' + (x.side === 'call' ? '<span>Stop ' + m(x.stop) + '</span><span>Target ' + m(x.target) + '</span>' : '<span>Target ' + m(x.target) + '</span><span>Stop ' + m(x.stop) + '</span>') + '</div>'
      + '<label class="wf-row"><span>Day <b class="wf-dv"></b></span><input type="range" class="wf-day" min="0" max="' + (days.length - 1) + '" step="1" value="' + di + '" aria-label="Day of the play"></label>'
      + '<div class="wf-ticks"><span>Day 1</span><span>Day 5</span></div>'
      + '<div class="wf-res" aria-live="polite"></div>'
      + '<button type="button" class="wf-reset">Back to now</button>';
    var q = function (s) { return box.querySelector(s); };
    function draw() {
      var c = calc(x, at, PP);
      q('.wf-pv').textContent = m(at.px); q('.wf-mv').textContent = sgn(c.movePct) + '% from entry';
      q('.wf-dv').textContent = day(at.day) + ' (day ' + c.dayN + ' of 5)';
      q('.wf-res').innerHTML = panel(x, c, at, rg, days, ladder(x, at, PP));
      Array.prototype.forEach.call(box.querySelectorAll('.wf-vol button'), function (b) { b.onclick = function () { at.volPts = +b.getAttribute('data-vol'); var open = q('.wf-pro').open; draw(); q('.wf-pro').open = open; }; });
    }
    q('.wf-px').oninput = function () { at.px = +this.value; var o = q('.wf-pro') && q('.wf-pro').open; draw(); if (o) q('.wf-pro').open = true; };
    q('.wf-day').oninput = function () { at.day = days[+this.value]; var o = q('.wf-pro') && q('.wf-pro').open; draw(); if (o) q('.wf-pro').open = true; };
    q('.wf-reset').onclick = function () { at = { px: Math.min(rg.hi, Math.max(rg.lo, x.px)), day: days[di], volPts: 0 }; q('.wf-px').value = at.px; q('.wf-day').value = di; draw(); };
    draw();
  }

  var api = { calc: calc, greeks: greeks, range: range, ladder: ladder, sessions: sessions, expiry: expiry, words: words, mount: mount, DAYS_TO_EXP: DAYS_TO_EXP, COST: COST };
  if (node) module.exports = api;
  if (typeof window !== 'undefined') window.WhatIf = api;
})();
