/* Close to a play (12/22): which names the Pro play card's four-check rule would turn into a call or a put at the next
   close, and the exact close it needs. Reads the screen rows the tracker writes after each close (row.next comes from
   _play.js nextClose: the ranges of next closes that make all four checks agree). SPY and QQQ use the Pick page's rules,
   so they are left to that page. Paper practice only; the rule lost money in its back-test. */
(function (root) {
  'use strict';
  var SKIP = { SPY: 1, QQQ: 1 };
  function need(close, rg) {   // the nearest close inside the range, or null
    if (!rg || !(close > 0)) return null;
    var lo = rg.lo, hi = rg.hi;
    if ((lo == null || close >= lo) && (hi == null || close <= hi)) return { px: close, pct: 0, edge: 'in' };
    if (lo != null && close < lo) return { px: lo, pct: (lo / close - 1) * 100, edge: 'above' };
    if (hi != null && close > hi) return { px: hi, pct: (hi / close - 1) * 100, edge: 'below' };
    return null;
  }
  // rows -> { now: [{sym, side, close}], near: [{sym, side, px, pct, edge, range, close}] } sorted by how far the close must move.
  // rec (data/snap/play-record.json, optional): names with an open paper play are listed as held, since the rule holds
  // one play per name and a new close neither adds a second one nor ends it early.
  function rank(rows, maxPct, rec) {
    maxPct = maxPct == null ? 5 : maxPct;
    var now = [], near = [], held = [], missing = 0;
    var open = {};
    ((rec && rec.plays) || []).forEach(function (p) { if (p && p.status === 'open') open[p.sym] = p; });
    (rows || []).forEach(function (r) {
      if (!r || SKIP[r.sym]) return;
      if (open[r.sym]) { held.push({ sym: r.sym, side: open[r.sym].side, entryDay: open[r.sym].entryDay }); return; }
      if (r.play === 'call' || r.play === 'put') { now.push({ sym: r.sym, side: r.play, close: r.close }); return; }
      if (!r.next) { missing++; return; }
      var best = null;
      ['call', 'put'].forEach(function (side) {
        var n = need(r.close, r.next[side]);
        if (n && n.edge !== 'in' && (best === null || Math.abs(n.pct) < Math.abs(best.pct))) best = { sym: r.sym, side: side, px: n.px, pct: n.pct, edge: n.edge, range: r.next[side], close: r.close };
      });
      if (best && Math.abs(best.pct) <= maxPct) near.push(best);
    });
    near.sort(function (a, b) { return Math.abs(a.pct) - Math.abs(b.pct); });
    now.sort(function (a, b) { return a.sym < b.sym ? -1 : 1; });
    held.sort(function (a, b) { return a.sym < b.sym ? -1 : 1; });
    return { now: now, near: near, held: held, missing: missing };
  }
  function money(x) { return '$' + Number(x).toFixed(2); }
  // One plain sentence for a near row.
  function sentence(n) {
    var rg = n.range || {}, mv = (n.pct > 0 ? '+' : '−') + Math.abs(n.pct).toFixed(1) + '%';
    var where = n.edge === 'above'
      ? (rg.hi != null ? 'a close between ' + money(rg.lo) + ' and ' + money(rg.hi) : 'a close above ' + money(rg.lo))
      : (rg.lo != null ? 'a close between ' + money(rg.lo) + ' and ' + money(rg.hi) : 'a close below ' + money(rg.hi));
    return 'A ' + n.side + ' needs ' + where + ' (' + mv + ' from ' + money(n.close) + ').';
  }
  var api = { rank: rank, need: need, sentence: sentence };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NearPlay = api;
})(typeof window !== 'undefined' ? window : this);
