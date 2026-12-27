/* Morning volatility sheet (12/26). One table a daily options trader can scan before the open, for every name with a
   published chain: what this week's at-the-money straddle prices (the move and the range by the week's last expiry),
   whether the front week is priced richer than the month (often an event), how steep the put skew is, and how implied
   compares with the last 20 days' real moves. One plain line on top for a beginner.
   Built from the ~15-minute delayed Yahoo chain snapshot (snap-data branch) and ta-screen.json (rv20). Pure model() for
   the tests; render() draws it. Practice and reading only, never advice. */
(function () {
  'use strict';
  function r1(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10) / 10; }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function days(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function weekKey(d) { var t = Date.parse(d + 'T12:00:00Z'); var wd = new Date(t).getUTCDay(); return new Date(t - ((wd + 6) % 7) * 864e5).toISOString().slice(0, 10); }
  function mid(c) { return c && c.bid > 0 && c.ask > 0 ? (c.bid + c.ask) / 2 : null; }

  // ch: expanded chain { spot, day, expirations, contracts:[{type,strike,expiration,bid,ask,iv,delta,oi,volume}] }
  // The day the quotes stand for: the snapshot's New York date, or, if that was no trading day (a weekend or holiday
  // snapshot repeats the last close's quotes), the last session before it.
  function quoteDay(ch, PP) {
    var d = ch.day || (ch.updatedAt ? new Date(ch.updatedAt).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : null);
    if (d && PP && PP.isSession) { var n = 0; while (!PP.isSession(d) && n++ < 10) d = new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10); }
    return d;
  }
  function one(sym, ch, rv20, PP) {
    if (!ch || !(ch.spot > 0) || !ch.contracts || !ch.contracts.length) return null;
    var day = quoteDay(ch, PP), spot = ch.spot, exps = (ch.expirations || []).slice().sort();
    // This week: the last listed expiry of the first week that is at least 3 days out.
    var wk = null;
    for (var i = 0; i < exps.length; i++) {
      if (days(day, exps[i]) < 3) continue;
      var k = weekKey(exps[i]), j = i; while (j + 1 < exps.length && weekKey(exps[j + 1]) === k) j++;
      wk = exps[j]; break;
    }
    var m30 = null, best = 1e9;
    exps.forEach(function (e) { var d = days(day, e); if (d >= 14 && d <= 60 && Math.abs(d - 30) < best) { best = Math.abs(d - 30); m30 = e; } });
    if (!wk) return null;
    function atm(exp) {
      var ks = ch.contracts.filter(function (c) { return c.expiration === exp; }).map(function (c) { return c.strike; });
      ks = ks.filter(function (k, i) { return ks.indexOf(k) === i; }).sort(function (a, b) { return Math.abs(a - spot) - Math.abs(b - spot); });
      for (var i = 0; i < Math.min(3, ks.length); i++) {
        var c = ch.contracts.filter(function (x) { return x.expiration === exp && x.strike === ks[i] && x.type === 'call'; })[0];
        var p = ch.contracts.filter(function (x) { return x.expiration === exp && x.strike === ks[i] && x.type === 'put'; })[0];
        if (mid(c) && mid(p)) return { strike: ks[i], call: c, put: p, straddle: mid(c) + mid(p), spread: (c.ask - c.bid) + (p.ask - p.bid), iv: c.iv || p.iv };
      }
      return null;
    }
    var w = atm(wk); if (!w) return null;
    var out = { sym: sym, spot: spot, day: day, takenAt: ch.updatedAt || null, weekExp: wk, weekDays: days(day, wk), strike: w.strike,
      straddle: r2(w.straddle), movePct: r2(w.straddle / spot * 100), lo: r2(spot - w.straddle), hi: r2(spot + w.straddle),
      spreadPct: r1(w.spread / w.straddle * 100), ivWeek: r1(w.iv * 100) };
    if (m30) {
      var mo = atm(m30);
      if (mo) {
        out.m30Exp = m30; out.iv30 = r1(mo.iv * 100); out.term = r1((w.iv - mo.iv) * 100);
        // 25-delta skew on the month: put IV minus call IV, in vol points
        var cs = ch.contracts.filter(function (x) { return x.expiration === m30 && x.iv > 0 && x.delta != null && x.bid > 0; });
        var pk = cs.filter(function (x) { return x.type === 'put'; }).sort(function (a, b) { return Math.abs(a.delta + 0.25) - Math.abs(b.delta + 0.25); })[0];
        var ck = cs.filter(function (x) { return x.type === 'call'; }).sort(function (a, b) { return Math.abs(a.delta - 0.25) - Math.abs(b.delta - 0.25); })[0];
        if (pk && ck && Math.abs(pk.delta + 0.25) < 0.12 && Math.abs(ck.delta - 0.25) < 0.12) { out.skew = r1((pk.iv - ck.iv) * 100); out.skewPut = pk.strike; out.skewCall = ck.strike; }
      }
    }
    if (rv20 > 0 && out.iv30 != null) out.ivRv = r2(out.iv30 / 100 / rv20);
    if (rv20 > 0) out.rv20 = r1(rv20 * 100);
    // a straddle is "thin" when its two spreads are more than 15% of its price
    out.thin = out.spreadPct > 15;
    out.flags = [];
    if (out.term != null && out.term >= 3) out.flags.push('front');
    if (out.skew != null && out.skew >= 6) out.flags.push('skew');
    if (out.ivRv != null && out.ivRv >= 1.25) out.flags.push('rich');
    if (out.ivRv != null && out.ivRv <= 0.8) out.flags.push('cheap');
    return out;
  }

  // chains: { SYM: expanded chain }, screen: ta-screen.json, crush: data/iv-crush.json (optional)
  function model(chains, screen, crush, PP) {
    var rv = {}; ((screen && screen.rows) || []).forEach(function (r) { if (r.rv20 > 0) rv[r.sym] = r.rv20; });
    var er = {}; ((crush && crush.rows) || []).forEach(function (r) { if (r.sym && r.date) er[r.sym] = r; });
    var rows = [];
    Object.keys(chains || {}).forEach(function (s) { var x = one(s, chains[s], rv[s], PP); if (x) { if (er[s] && er[s].date <= x.weekExp) x.earnings = er[s].date; rows.push(x); } });
    rows.sort(function (a, b) { return b.movePct - a.movePct; });
    var days = rows.map(function (r) { return r.day; }).sort(); var day = days[days.length - 1] || null;
    var idx = rows.filter(function (r) { return r.sym === 'SPY'; })[0];
    return { day: day, weekExp: modeOf(rows.map(function (r) { return r.weekExp; })), rows: rows, spy: idx || null,
      front: rows.filter(function (r) { return r.flags.indexOf('front') >= 0; }).sort(function (a, b) { return b.term - a.term; }),
      skew: rows.filter(function (r) { return r.skew != null; }).sort(function (a, b) { return b.skew - a.skew; }),
      rich: rows.filter(function (r) { return r.ivRv != null; }).sort(function (a, b) { return b.ivRv - a.ivRv; }) };
  }
  function modeOf(a) { var c = {}, b = null; a.forEach(function (x) { c[x] = (c[x] || 0) + 1; if (b == null || c[x] > c[b]) b = x; }); return b; }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dd(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function pts(x) { return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1); }
  function m(x) { return '$' + Number(x).toFixed(2); }

  function summary(M) {
    var r = M.rows; if (!r.length) return '';
    var top = r.slice(0, 3).map(function (x) { return x.sym + ' ±' + x.movePct.toFixed(1) + '%'; }).join(', ');
    var spy = M.spy ? ' SPY is priced for about ±' + M.spy.movePct.toFixed(1) + '% (' + m(M.spy.lo) + ' to ' + m(M.spy.hi) + ').' : '';
    return 'By ' + dd(M.weekExp) + ', options expect the biggest swings in ' + top + '.' + spy;
  }

  var COLS = [
    ['sym', 'Name'], ['movePct', 'Move priced'], ['range', 'Range by expiry'], ['ivWeek', 'Week IV'], ['iv30', '30-day IV'],
    ['term', 'Week vs month'], ['skew', 'Put skew'], ['ivRv', 'IV ÷ real'], ['spreadPct', 'Spread']
  ];
  function cell(x, k) {
    switch (k) {
      case 'sym': return '<a href="index.html?sym=' + encodeURIComponent(x.sym) + '&view=pro">' + esc(x.sym) + '</a> <a class="vs-pg" href="' + esc(String(x.sym).toLowerCase()) + '-options.html" aria-label="' + esc(x.sym) + ' options page" title="' + esc(x.sym) + ' options page">page</a>' + (x.earnings ? ' <span class="vs-tag e" title="Earnings ' + esc(x.earnings) + '">ER</span>' : '')
        + (typeof window !== 'undefined' && window.Share ? ' <button class="vs-sh" type="button" data-sym="' + esc(x.sym) + '" aria-label="Share the ' + esc(x.sym) + ' row">\u2197</button>' : '');
      case 'movePct': return '±' + x.movePct.toFixed(2) + '%<div class="vs-sub">' + m(x.straddle) + ' straddle</div>';
      case 'range': return m(x.lo) + ' to ' + m(x.hi) + '<div class="vs-sub">$' + esc(x.strike) + ' · ' + dd(x.weekExp) + '</div>';
      case 'ivWeek': return x.ivWeek != null ? x.ivWeek.toFixed(1) + '%' : '—';
      case 'iv30': return x.iv30 != null ? x.iv30.toFixed(1) + '%' : '—';
      case 'term': return x.term == null ? '—' : '<span class="' + (x.term >= 3 ? 'vs-hot' : '') + '">' + pts(x.term) + ' pts</span>';
      case 'skew': return x.skew == null ? '—' : '<span class="' + (x.skew >= 6 ? 'vs-hot' : '') + '">' + pts(x.skew) + ' pts</span>';
      case 'ivRv': return x.ivRv == null ? '—' : '<span class="' + (x.ivRv >= 1.25 ? 'vs-hot' : x.ivRv <= 0.8 ? 'vs-cool' : '') + '">' + x.ivRv.toFixed(2) + '×</span>';
      case 'spreadPct': return '<span class="' + (x.thin ? 'vs-hot' : '') + '">' + x.spreadPct.toFixed(1) + '%</span>';
    }
    return '';
  }
  function table(rows, sortKey, dir) {
    return '<div class="vs-scroll"><table class="vs-table"><thead><tr>' + COLS.map(function (c) {
      return '<th><button data-k="' + c[0] + '" aria-label="Sort by ' + esc(c[1]) + '">' + esc(c[1]) + (sortKey === c[0] ? (dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
    }).join('') + '</tr></thead><tbody>' + rows.map(function (x) {
      return '<tr id="' + esc(x.sym) + '"' + (x.thin ? ' class="vs-thin"' : '') + '>' + COLS.map(function (c, i) { return '<td' + (i === 0 ? ' class="vs-name"' : '') + '>' + cell(x, c[0]) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function tile(title, list, fmt, empty) {
    return '<div class="vs-tile"><div class="vs-tt">' + esc(title) + '</div>' + (list.length ? '<ol>' + list.slice(0, 3).map(function (x) { return '<li><b>' + esc(x.sym) + '</b> ' + fmt(x) + '</li>'; }).join('') + '</ol>' : '<p class="vs-sub">' + esc(empty) + '</p>') + '</div>';
  }

  function render(el, M, opts) {
    opts = opts || {};
    if (!M.rows.length) { el.innerHTML = '<p class="vs-empty">No option chains could be read right now.</p>'; return; }
    var state = { k: 'movePct', dir: -1 };
    function draw() {
      var rows = M.rows.slice().sort(function (a, b) {
        var av = state.k === 'sym' ? a.sym : state.k === 'range' ? a.movePct : a[state.k], bv = state.k === 'sym' ? b.sym : state.k === 'range' ? b.movePct : b[state.k];
        if (av == null) return 1; if (bv == null) return -1;
        return (av < bv ? -1 : av > bv ? 1 : 0) * state.dir;
      });
      el.innerHTML = '<p class="vs-lead">' + esc(summary(M)) + '</p>'
        + '<div class="vs-tiles">'
        + tile('Biggest moves priced', M.rows, function (x) { return '±' + x.movePct.toFixed(1) + '% by ' + dd(x.weekExp); }, '')
        + tile('Week priced richer than the month', M.front, function (x) { return pts(x.term) + ' pts (' + x.ivWeek.toFixed(0) + '% vs ' + x.iv30.toFixed(0) + '%)'; }, 'None: every front week is priced at or below its month, so no event stands out.')
        + tile('Steepest put skew', M.skew, function (x) { return pts(x.skew) + ' pts ($' + x.skewPut + ' put vs $' + x.skewCall + ' call)'; }, '')
        + tile('Richest vs real moves', M.rich, function (x) { return x.ivRv.toFixed(2) + '× (' + x.iv30.toFixed(0) + '% vs ' + x.rv20.toFixed(0) + '% real)'; }, '')
        + '</div>'
        + table(rows, state.k, state.dir)
        + '<details class="vs-how"><summary>How to read this sheet</summary><ul>'
        + '<li><b>Move priced:</b> the at-the-money straddle (one call plus one put at the strike nearest the price, at the middle of each quote) for the last expiry of the week. Its price is roughly how far options expect the stock to move, either way, by then. The range is the price plus or minus that amount.</li>'
        + '<li><b>Week vs month:</b> the week\u2019s at-the-money implied volatility minus the 30-day one, in points. Usually it is negative. When the week is priced higher (marked), options are paying up for something soon, often earnings or news.</li>'
        + '<li><b>Put skew:</b> the implied volatility of the put about 25 delta below the price minus the call about 25 delta above, on the 30-day expiry. Higher means downside protection costs more than upside bets.</li>'
        + '<li><b>IV ÷ real:</b> 30-day implied volatility divided by the last 20 days\u2019 real moves. Above about 1.25 options are priced rich to recent moves; below about 0.8, cheap. Neither says what comes next.</li>'
        + '<li><b>Spread:</b> both quote spreads as a share of the straddle\u2019s price. Above 15% (marked, row faded) the price is rough and fills would be poor.</li>'
        + '<li>Free Yahoo quotes, about 15 minutes delayed when taken. Implied volatility is solved from each quote\u2019s midpoint. Reading only: nothing here is advice or places a trade.</li></ul></details>'
        + (opts.foot ? '<p class="vs-foot">' + opts.foot + '</p>' : '');
      Array.prototype.forEach.call(el.querySelectorAll('.vs-sh'), function (b) {
        b.addEventListener('click', function () { var x = M.rows.filter(function (r) { return r.sym === b.getAttribute('data-sym'); })[0]; if (x) window.Share.open(window.Share.volRow(x)); });
      });
      Array.prototype.forEach.call(el.querySelectorAll('th button'), function (b) {
        b.addEventListener('click', function () { var k = b.getAttribute('data-k'); state.dir = state.k === k ? -state.dir : (k === 'sym' ? 1 : -1); state.k = k; draw(); });
      });
    }
    draw();
    // A shared link (vol-sheet.html#SYM) lands on that row and marks it.
    if (typeof location !== 'undefined' && /^#[A-Z]{1,6}$/.test(location.hash) && el.querySelector) { var tr = el.querySelector(location.hash); if (tr) { tr.classList.add('sh-hit'); if (tr.scrollIntoView) tr.scrollIntoView({ block: 'center' }); } }
  }

  var api = { model: model, one: one, quoteDay: quoteDay, render: render, summary: summary, weekKey: weekKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.VolSheet = api;
})();
