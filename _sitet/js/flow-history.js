/* ===========================================
   BPLEONE — Per-name daily flow history reader (options desk, 2026-12-15)
   ---
   Reads /data/snap/flow-history.json (written by _flow_history.js in the snapshot run) and turns one
   name's rows into what the Options Flow page shows. NEVER fabricates: a name with no rows comes back
   with days 0 and the page says the history is still building.
   Lean uses the same +/-15% net $-flow line as Options Today.
   =========================================== */
(function (root) {
  var LEAN = 0.15;

  function leanOf(net) { return net == null ? null : (net > LEAN ? 'calls' : net < -LEAN ? 'puts' : 'mixed'); }

  // One row array -> object. Dollars come back in whole dollars.
  function expand(cols, r) {
    var o = {};
    cols.forEach(function (c, i) { o[c] = r[i] == null ? null : r[i]; });
    var call = o.callK == null ? null : o.callK * 1000, put = o.putK == null ? null : o.putK * 1000;
    var tot = (call || 0) + (put || 0);
    var net = tot > 0 ? Math.round((call - put) / tot * 1000) / 1000 : null;
    return { day: o.day, call: call, put: put, net: net, lean: leanOf(net), unusual: o.unusual, spot: o.spot, ft: o.ft, ftN: o.ftN };
  }

  // Summary of one name: newest day first in rows (at most n), counts over the whole history.
  function summarize(hist, sym, n) {
    var cols = hist && hist.cols, raw = hist && hist.names && hist.names[sym];
    if (!cols || !Array.isArray(raw) || !raw.length) return { sym: sym, days: 0, rows: [] };
    var all = raw.map(function (r) { return expand(cols, r); });
    var count = { calls: 0, puts: 0, mixed: 0 };
    all.forEach(function (d) { if (d.lean) count[d.lean]++; });
    var withFt = all.filter(function (d) { return d.ft != null && d.ftN > 0; });
    var ftAvg = null;
    if (withFt.length) {
      var w = 0, s = 0;
      withFt.forEach(function (d) { s += d.ft * d.ftN; w += d.ftN; });
      ftAvg = Math.round(s / w * 100) / 100;
    }
    // Run of same-lean days ending on the latest day (mixed days break it).
    var streak = 0, last = all[all.length - 1].lean;
    if (last && last !== 'mixed') { for (var i = all.length - 1; i >= 0 && all[i].lean === last; i--) streak++; }
    return { sym: sym, days: all.length, from: all[0].day, to: all[all.length - 1].day, count: count,
      ftAvg: ftAvg, ftDays: withFt.length, streak: { lean: last, days: streak },
      rows: all.slice(-(n || 10)).reverse(), series: all };
  }

  async function load() {
    try {
      var r = await fetch('/data/snap/flow-history.json?b=' + Math.floor(Date.now() / 300000));
      if (!r.ok) return null;
      var j = await r.json();
      return j && j.names && j.cols ? j : null;
    } catch (e) { return null; }
  }

  var api = { LEAN: LEAN, leanOf: leanOf, expand: expand, summarize: summarize, load: load };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlowHistory = api;
})(typeof window !== 'undefined' ? window : this);
