/* ===========================================
   Ticker Focus: the options read for one name, from the desk's own snapshots.
   Everything here comes from files the snapshot run publishes (data/snap/options-flow.json,
   iv-history.json, earnings-flow.json); nothing is estimated in the browser beyond
   arithmetic on those numbers. Names outside the 30-name basket get no options card numbers.
   =========================================== */
(function () {
  var LEAN = 0.15;   // same +/-15% net-premium line Options Today and the flow page use
  function leanOf(net) { return net == null || !isFinite(net) ? null : net >= LEAN ? 'calls' : net <= -LEAN ? 'puts' : 'balanced'; }
  function netOf(c, p) { var t = (c || 0) + (p || 0); return t > 0 ? ((c || 0) - (p || 0)) / t : null; }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : null; }

  // flow = options-flow.json, ivh = iv-history.json (or null), ef = earnings-flow.json (or null)
  function build(sym, flow, ivh, ef) {
    sym = String(sym || '').toUpperCase();
    var basket = flow && Array.isArray(flow.basket) ? flow.basket : [];
    var det = flow && flow.detail ? flow.detail[sym] : null;
    var fl = flow && Array.isArray(flow.flows) ? flow.flows.filter(function (f) { return f.sym === sym; })[0] : null;
    if (!flow || !det) return { sym: sym, ok: false, basket: basket, reason: flow ? 'not-in-basket' : 'no-data' };

    var v = { sym: sym, ok: true, updatedAt: flow.updatedAt, source: det.source, oiSource: det.oiSource, spot: num(det.spot) };

    // Expected move by the front expiry (ATM straddle mid, from the snapshot).
    v.move = det.expMove != null ? { front: det.front, dte: det.frontDte, dollars: num(det.expMove), pct: num(det.expMovePct),
      lo: v.spot != null ? v.spot - det.expMove : null, hi: v.spot != null ? v.spot + det.expMove : null } : null;

    // IV: 30-day and front, plus rank once the history is long enough.
    var r = ivh && ivh.ranks ? ivh.ranks[sym] : null;
    v.iv = { iv30: num(det.iv30), front: num(det.frontIV),
      rank: r && r.ready ? num(r.rank) : null, pct: r && r.ready ? num(r.pct) : null,
      days: r ? r.days || 0 : 0, minDays: ivh && ivh.minDays ? ivh.minDays : null };

    // Today's premium split.
    if (fl) {
      var net = netOf(fl.callDollar, fl.putDollar);
      v.flow = { callDollar: fl.callDollar, putDollar: fl.putDollar, total: (fl.callDollar || 0) + (fl.putDollar || 0), net: net, lean: leanOf(net),
        callVol: fl.callVol, putVol: fl.putVol, pcVol: num(fl.pcVol), pcOI: num(det.pcOI), unusual: fl.unusual || 0 };
    } else v.flow = null;

    // Dealer positioning (estimate) from the same chain.
    var g = det.gex || null;
    v.levels = { maxPain: num(det.maxPain), callWall: g ? num(g.callWall) : null, putWall: g ? num(g.putWall) : null,
      flip: g ? num(g.flip) : null, gex: g ? num(g.total) : null,
      regime: g && g.total != null ? (g.total >= 0 ? 'long' : 'short') : null };

    // Biggest contracts traded today in this name (the snapshot keeps the top 100 across the basket).
    v.top = (Array.isArray(flow.unusualContracts) ? flow.unusualContracts : [])
      .filter(function (u) { return u && u.sym === sym && u.prem > 0; })
      .sort(function (a, b) { return b.prem - a.prem; }).slice(0, 5);

    // Upcoming earnings, when the earnings-flow file lists the name.
    var e = ef && ef.ok && Array.isArray(ef.names) ? ef.names.filter(function (x) { return x && x.sym === sym; })[0] : null;
    v.earnings = e ? { date: e.date, timing: e.timing || null, impliedPct: num(e.impliedPct), ratio: num(e.ratio), lean: e.lean === 'mixed' ? 'balanced' : (e.lean || null) } : null;
    return v;
  }

  var api = { LEAN: LEAN, leanOf: leanOf, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.TickerOptions = api;
})();
