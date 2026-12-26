/* "Your morning in a minute" (12/26): four plain lines at the top of the Today page, each one tap from the detail.
   1. The market: SPY and QQQ's chart read, and how many of the names are in an uptrend.
   2. The paper plays: how many are open, ahead and behind, and which is closest to a level (OpenBoard).
   3. This week's swings: the biggest moves options price by the week's last expiry, and SPY's range (VolSheet).
   4. Today's drill: done or not, and the streak, from this browser (Drill).
   Pure model() for the tests; render() draws it. Reading only, never advice. */
(function () {
  'use strict';
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dd(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function lower1(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

  // in: { screen, board (OpenBoard model), vol (VolSheet-style model or null), drill (Drill.stats or null), drillDone }
  function model(inp) {
    var out = { lines: [] }, rows = (inp.screen && inp.screen.rows) || [];
    var by = {}; rows.forEach(function (r) { by[r.sym] = r; });
    var spy = by.SPY, qqq = by.QQQ, ups = rows.filter(function (r) { return r.tone === 'up'; }).length;
    if (spy || qqq) {
      out.lines.push({ key: 'market', icon: '🧭', href: 'chart-screener.html',
        text: (spy ? 'SPY: ' + lower1(spy.headline) : '') + (spy && qqq ? '. ' : '') + (qqq ? 'QQQ: ' + lower1(qqq.headline) : '') + '.',
        sub: ups + ' of ' + rows.length + ' names lean up on the chart, as of the ' + dd(inp.screen.day) + ' close.', cta: 'All names' });
    }
    var b = inp.board;
    if (b) {
      var c = b.counts || {}, f = b.plays && b.plays[0];
      out.lines.push({ key: 'plays', icon: '🎯', href: 'open-plays.html',
        text: b.plays && b.plays.length ? c.open + ' paper plays open: ' + c.ahead + ' ahead, ' + c.behind + ' behind.' : 'No paper play is open.',
        sub: (f ? f.sym + ' is closest to a level, ' + f.near.toFixed(2) + ' ATR from its ' + f.nearWhat + '.' : '') + (c.waiting && c.waiting.length ? ' New at the next open: ' + c.waiting.join(', ') + '.' : ''),
        cta: 'Open plays' });
    }
    var v = inp.vol;
    if (v && v.rows && v.rows.length) {
      var top = v.rows.slice(0, 3).map(function (x) { return x.sym + ' ±' + x.movePct.toFixed(1) + '%'; }).join(', ');
      out.lines.push({ key: 'swings', icon: '☕', href: 'vol-sheet.html',
        text: 'Biggest swings priced by ' + dd(v.weekExp) + ': ' + top + '.',
        sub: v.spy ? 'SPY is priced for about ±' + v.spy.movePct.toFixed(1) + '%, $' + v.spy.lo.toFixed(2) + ' to $' + v.spy.hi.toFixed(2) + '.' : '', cta: 'Volatility sheet' });
    }
    var d = inp.drill;
    out.lines.push({ key: 'drill', icon: '🏋️', href: 'drill.html',
      text: d && d.today && d.today.done >= 5 ? 'Today\u2019s chart drill is done: ' + d.today.score + ' of 5 right.' : d && d.today && d.today.done ? 'Today\u2019s chart drill: ' + d.today.done + ' of 5 done.' : 'Today\u2019s chart drill: five real past charts, about two minutes.',
      sub: d && d.streak ? d.streak + '-day streak' + (d.week != null ? ', ' + Math.round(d.week * 100) + '% right this week.' : '.') : 'Practice reading trend, RSI, MACD, levels and stops.',
      cta: d && d.today && d.today.done >= 5 ? 'Five more' : 'Start' });
    return out;
  }

  function render(el, M) {
    el.innerHTML = '<div class="mm-card"><div class="mm-title">Your morning in a minute</div>'
      + M.lines.map(function (l) {
        return '<a class="mm-row" href="' + esc(l.href) + '"><span class="mm-ic" aria-hidden="true">' + l.icon + '</span><span class="mm-tx"><b>' + esc(l.text) + '</b>'
          + (l.sub ? '<span>' + esc(l.sub) + '</span>' : '') + '</span><span class="mm-go">' + esc(l.cta) + ' ›</span></a>';
      }).join('')
      + '<div class="mm-foot">Paper practice and reading only. Prices are about 15 minutes delayed.</div></div>';
  }

  // Lighter than the full sheet: rank names by 30-day IV, read only the top few chains plus SPY, then rank those by
  // the straddle. The top three match the full sheet whenever they sit inside the IV top eight.
  function candidates(ivh, n) {
    var names = (ivh && ivh.names) || {};
    var last = Object.keys(names).map(function (s) { var a = names[s]; return { sym: s, iv: a && a.length ? a[a.length - 1][1] : 0 }; });
    return last.sort(function (a, b) { return b.iv - a.iv; }).slice(0, n || 8).map(function (x) { return x.sym; });
  }

  var api = { model: model, render: render, candidates: candidates };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Morning = api;
})();
