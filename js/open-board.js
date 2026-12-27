/* Open plays board (12/26). One look at where every open paper play stands right now.
   Simple on top: each play is a bar from "get out" (the stop) to "take the win" (the target), with a dot where the price
   is now, so moving right is always good, for a call or a put. Detail underneath for traders: distances in ATRs, the
   day count, and an estimated option value (Black-Scholes, the same estimate the paper record grades with).
   Pure model() for the tests; render() draws it. Reads the paper record, the screen rows (last close) and the delayed
   quotes. Paper practice only; never advice. */
(function () {
  'use strict';
  var HOLD = 5, DAYS_TO_EXP = 14;
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function calDays(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function sessionsBetween(PP, a, b) { if (!a || !b || b < a) return 0; var n = 1, x = a; while (x < b) { x = PP.nextSession(x); n++; } return x === b ? n : n - 1; }
  function etDay(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }

  // rec: play-record.json; screen: ta-screen.json; quotes: quotes.json; pq: play-quotes.json (optional)
  // deps: { PP: PickPlan, TP: TradePlan }. Returns { day, priceNote, plays: [...], counts }.
  function model(rec, screen, quotes, pq, nowMs, deps) {
    var PP = deps.PP, TP = deps.TP;
    var rows = {}; ((screen && screen.rows) || []).forEach(function (r) { rows[r.sym] = r; });
    var closeDay = screen && screen.day;
    var ph = PP.phase ? PP.phase(nowMs) : { phase: 'closed' };
    var live = ph.phase === 'open' || ph.phase === 'after';
    var qs = (quotes && quotes.quotes) || {};
    var out = [];
    ((rec && rec.plays) || []).forEach(function (p) {
      if (p.status !== 'open' || !(p.entry > 0) || !(p.atr > 0)) return;
      var row = rows[p.sym]; if (!row || !(row.close > 0)) return;
      var call = p.side === 'call', q = qs[p.sym];
      // Price: the delayed quote while today's session runs, else the last close (the quote file repeats it).
      var useQ = live && q && q.last > 0 && q.ts && etDay(q.ts) === ph.today && Math.abs(q.last - row.close) > 0.004;
      var px = useQ ? q.last : row.close, pxDay = useQ ? ph.today : row.day || closeDay;
      var span = Math.abs(p.target - p.stop);
      var pos = function (x) { return Math.max(0, Math.min(1, (call ? x - p.stop : p.stop - x) / span)); };
      var movePct = (px / p.entry - 1) * 100 * (call ? 1 : -1);
      var toTgt = Math.abs(p.target / px - 1) * 100, toStop = Math.abs(p.stop / px - 1) * 100;
      var atrStop = Math.abs(px - p.stop) / p.atr, atrTgt = Math.abs(p.target - px) / p.atr;
      var lastDay = PP.nthSession(p.entryDay, HOLD);
      var dayN = Math.max(1, Math.min(HOLD, sessionsBetween(PP, p.entryDay, pxDay)));
      var est = null;
      if (p.strike > 0 && p.iv > 0 && TP && TP.bs) {
        var v0 = TP.bs(p.entry, p.strike, DAYS_TO_EXP / 365, p.iv, call);
        var v1 = TP.bs(px, p.strike, Math.max(0, DAYS_TO_EXP - calDays(p.entryDay, pxDay)) / 365, p.iv, call);
        if (v0 > 0) est = { v0: r2(v0), v1: r2(v1), pct: r2((v1 / v0 - 1) * 100), usd: Math.round((v1 - v0) * 100) };
      }
      var real = null, rq = pq && pq.plays && pq.plays[p.sym + '|' + p.signalDay];
      if (rq && rq.entryAsk > 0 && rq.last && rq.last.bid > 0) real = { ask: rq.entryAsk, bid: rq.last.bid, strike: rq.contract && rq.contract.strike, exp: rq.contract && rq.contract.exp, pct: r2((rq.last.bid / rq.entryAsk - 1) * 100), usd: Math.round((rq.last.bid - rq.entryAsk) * 100) };
      out.push({ sym: p.sym, side: p.side, call: call, entry: p.entry, entryDay: p.entryDay, stop: p.stop, target: p.target, atr: p.atr, strike: p.strike, iv: p.iv,
        px: r2(px), pxDay: pxDay, live: !!useQ, pos: pos(px), posEntry: pos(p.entry), movePct: r2(movePct), toTgt: r2(toTgt), toStop: r2(toStop),
        atrStop: r2(atrStop), atrTgt: r2(atrTgt), near: Math.min(atrStop, atrTgt), nearWhat: atrStop <= atrTgt ? 'stop' : 'target',
        dayN: dayN, lastDay: lastDay, lastToday: pxDay === lastDay, est: est, real: real });
    });
    out.sort(function (a, b) { return a.near - b.near; });
    var ahead = out.filter(function (x) { return x.movePct > 0; }).length;
    return { day: closeDay, live: out.some(function (x) { return x.live; }), plays: out,
      counts: { open: out.length, ahead: ahead, behind: out.length - ahead, waiting: ((rec && rec.plays) || []).filter(function (p) { return p.status === 'waiting'; }).map(function (p) { return p.sym; }) } };
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return '$' + Number(x).toFixed(2); }
  function sgn(x, d) { return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d == null ? 1 : d); }
  function usd(x) { return (x >= 0 ? '+$' : '−$') + Math.abs(x).toLocaleString('en-US'); }

  function card(x, base) {
    var up = x.movePct >= 0;
    var chip = x.near < 0.35 ? (x.nearWhat === 'stop' ? 'Near the stop' : 'Near the target') : up ? 'Ahead' : 'Behind';
    var cls = x.near < 0.35 ? (x.nearWhat === 'stop' ? 'bad' : 'good') : up ? 'good' : 'bad';
    var who = x.sym + (x.call ? ' call' : ' put');
    var plain = (x.call ? x.sym + ' needs to rise ' : x.sym + ' needs to fall ') + x.toTgt.toFixed(1) + '% to ' + m(x.target) + ' to take the win. '
      + (x.call ? 'A fall of ' : 'A rise of ') + x.toStop.toFixed(1) + '% to ' + m(x.stop) + ' would hit the stop.';
    var ends = x.lastToday ? 'Today is the last day: out at the close if neither level is hit.' : 'Day ' + x.dayN + ' of 5. Out by the close on ' + day(x.lastDay) + ' at the latest.';
    var detail = '<li><b>In:</b> ' + m(x.entry) + ' at the ' + day(x.entryDay) + ' open. Now ' + m(x.px) + (x.live ? ' (delayed, today)' : ' (' + day(x.pxDay) + ' close)') + ', ' + sgn(x.movePct) + '% the play\u2019s way.</li>'
      + '<li><b>Distance in ATRs</b> (one ATR is ' + m(x.atr) + ', a normal day\u2019s move): ' + x.atrStop.toFixed(2) + ' to the stop, ' + x.atrTgt.toFixed(2) + ' to the target.</li>'
      + (x.est ? '<li><b>Option estimate</b> ($' + esc(x.strike) + ' ' + esc(x.side) + ', ' + Math.round(x.iv * 100) + '% volatility, about two weeks out at entry): ' + m(x.est.v0) + ' in, about ' + m(x.est.v1) + ' now, ' + sgn(x.est.pct) + '% (' + usd(x.est.usd) + ' a contract). A Black-Scholes estimate, not a quote.</li>' : '')
      + (x.real ? '<li><b>Real delayed quotes</b> ($' + esc(x.real.strike) + ' expiring ' + day(x.real.exp) + '): ' + m(x.real.ask) + ' ask at entry, ' + m(x.real.bid) + ' bid now, ' + sgn(x.real.pct) + '% (' + usd(x.real.usd) + ' a contract).</li>' : '');
    return '<article class="opb-card" id="play-' + esc(x.sym) + '" aria-label="' + esc(who) + ', ' + esc(chip) + '">'
      + '<div class="opb-top"><div class="opb-name"><b>' + esc(x.sym) + '</b> <span class="opb-side ' + (x.call ? 'c' : 'p') + '">' + (x.call ? 'Call' : 'Put') + '</span></div>'
      + '<span class="opb-chip ' + cls + '">' + chip + ' ' + sgn(x.movePct) + '%</span></div>'
      + '<div class="opb-bar" role="img" aria-label="Price ' + m(x.px) + ' between the stop ' + m(x.stop) + ' and the target ' + m(x.target) + '">'
      + '<div class="opb-fill ' + cls + '" style="left:' + (Math.min(x.pos, x.posEntry) * 100).toFixed(1) + '%;width:' + (Math.abs(x.pos - x.posEntry) * 100).toFixed(1) + '%"></div>'
      + '<div class="opb-entry" style="left:' + (x.posEntry * 100).toFixed(1) + '%"></div>'
      + '<div class="opb-dot ' + cls + '" style="left:' + (x.pos * 100).toFixed(1) + '%"></div></div>'
      + '<div class="opb-ends"><span>Get out<br><b>' + m(x.stop) + '</b></span><span class="opb-mid">In ' + m(x.entry) + '<br>Now <b>' + m(x.px) + '</b></span><span class="opb-r">Take the win<br><b>' + m(x.target) + '</b></span></div>'
      + '<p class="opb-plain">' + esc(plain) + ' ' + esc(ends) + '</p>'
      + (x.strike > 0 && x.iv > 0 && typeof window !== 'undefined' && window.WhatIf ? '<details class="opb-whatif"><summary>What if? Move the price and the day</summary><div class="wf"></div></details>' : '')
      + '<details class="opb-more"><summary>Trader detail</summary><ul>' + detail + '</ul></details>'
      + '<div class="opb-acts"><a class="opb-link" href="' + (base || '') + 'index.html?sym=' + encodeURIComponent(x.sym) + '&view=pro&focus=play">Open the ' + esc(x.sym) + ' play card</a> <a class="opb-link" href="' + (base || '') + esc(String(x.sym).toLowerCase()) + '-options.html">' + esc(x.sym) + ' options page</a>'
      + (typeof window !== 'undefined' && window.Share ? window.Share.button('Share the ' + esc(x.sym) + ' play') : '') + '</div>'
      + '</article>';
  }

  function render(el, M, opts) {
    opts = opts || {};
    if (!M.plays.length) { el.innerHTML = '<p class="opb-empty">No paper play is open right now. New plays start at the open after a signal; the Pick page lists every one.</p>'; return; }
    var c = M.counts, first = M.plays[0];
    var head = '<div class="opb-summary"><div class="opb-big"><b>' + c.open + '</b> paper plays open</div>'
      + '<div class="opb-split"><span class="good">' + c.ahead + ' ahead</span> · <span class="bad">' + c.behind + ' behind</span></div>'
      + '<p class="opb-note">Closest to a level: <b>' + esc(first.sym) + '</b>, ' + first.near.toFixed(2) + ' ATR from its ' + first.nearWhat + '. '
      + (M.live ? 'Prices are about 15 minutes delayed.' : 'Prices are the ' + day(M.day) + ' close; the market is closed now.')
      + (c.waiting.length ? ' Waiting for the next open: ' + esc(c.waiting.join(', ')) + '.' : '') + '</p></div>';
    var key = '<p class="opb-key">Each bar runs from <b>get out</b> (the stop) on the left to <b>take the win</b> (the target) on the right, so moving right is good for a call or a put. The thin line is where the play went in; the dot is the price now.</p>';
    el.innerHTML = head + key + '<div class="opb-grid">' + M.plays.map(function (x) { return card(x, opts.base); }).join('') + '</div>'
      + '<p class="opb-foot">Paper practice only: these plays come from a rule that lost money in its back-test, and nothing here is advice or places a trade. Option values are estimates.' + (opts.foot ? ' ' + opts.foot : '') + '</p>';
    if (el.querySelectorAll && typeof window !== 'undefined' && window.Share) Array.prototype.forEach.call(el.querySelectorAll('.opb-card'), function (c, i) { var b = c.querySelector('.sh-open'); if (b) b.onclick = function () { window.Share.open(window.Share.play(M.plays[i], M.day)); }; });
    if (el.querySelectorAll && typeof window !== 'undefined' && window.WhatIf) Array.prototype.forEach.call(el.querySelectorAll('.opb-card'), function (c, i) {
      var d = c.querySelector('.opb-whatif'); if (!d) return;
      d.addEventListener('toggle', function () { if (d.open && !d.dataset.on) { d.dataset.on = '1'; window.WhatIf.mount(d.querySelector('.wf'), M.plays[i], { PP: window.PickPlan }); } });
    });
    hit(el);
  }
  // A shared link (open-plays.html#play-SYM) lands on that card and marks it.
  function hit(el) {
    if (typeof location === 'undefined' || !el.querySelector) return;
    var mm = /^#(play|whatif)-([A-Z]{1,6})$/.exec(location.hash); if (!mm) return;
    var c = el.querySelector('#play-' + mm[2]); if (!c) return;
    c.classList.add('sh-hit');
    // #whatif-SYM (from a watchlist card) opens that play's What if? section too
    var d = mm[1] === 'whatif' && c.querySelector('.opb-whatif'); if (d) d.open = true;
    var go = function () { if (c.scrollIntoView) c.scrollIntoView({ block: mm[1] === 'whatif' ? 'start' : 'center' }); };
    go(); if (typeof setTimeout !== 'undefined') { setTimeout(go, 400); setTimeout(go, 1200); }   // again once fonts and the What if? panel have laid out
  }

  var api = { model: model, render: render, card: card, HOLD: HOLD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.OpenBoard = api;
})();
