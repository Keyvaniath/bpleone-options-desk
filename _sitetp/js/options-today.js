/* ===========================================
   BPLEONE — Options Today (12/15/2026)
   ---
   Pure helpers that boil the published snapshot files down to one screen:
   the day's call vs put premium, the biggest unusual contracts, the most
   one-sided names, this week's earnings names and where IV sits. Each helper
   takes the JSON exactly as published and returns null or [] when the data is
   missing, so the page says "not available" instead of showing a made-up figure.
   Works in the browser (window.OptionsToday) and in Node (module.exports) for tests.
   =========================================== */
(function (root) {
  var INDEX = ['SPY', 'QQQ', 'IWM'];
  var LEAN = 0.15;              // same +/-15% net-premium line the flow page and flow grade use
  var MIN_NAME_DOLLAR = 5e6;    // a name needs $5M of premium before its lean means much

  function leanOf(net) { return net == null ? null : net >= LEAN ? 'calls' : net <= -LEAN ? 'puts' : 'balanced'; }
  function netOf(c, p) { var t = c + p; return t > 0 ? Math.round((c - p) / t * 1000) / 1000 : null; }

  // Basket call vs put premium, plus single stocks alone (index ETF put hedges swamp the basket total).
  function tide(flow) {
    if (!flow || !Array.isArray(flow.flows) || !flow.flows.length) return null;
    var all = { c: 0, p: 0 }, stocks = { c: 0, p: 0 }, idx = { c: 0, p: 0 };
    flow.flows.forEach(function (f) {
      var c = +f.callDollar || 0, p = +f.putDollar || 0;
      all.c += c; all.p += p;
      var b = INDEX.indexOf(f.sym) >= 0 ? idx : stocks; b.c += c; b.p += p;
    });
    function pack(b) { var n = netOf(b.c, b.p); return { callDollar: b.c, putDollar: b.p, total: b.c + b.p, net: n, lean: leanOf(n) }; }
    return { all: pack(all), stocks: pack(stocks), index: pack(idx), names: flow.flows.length };
  }

  // Biggest unusual contracts by premium (volume above open interest, as published).
  // stocksOnly leaves out SPY, QQQ and IWM, whose same-day puts fill the top of the list most days.
  function topTrades(flow, n, stocksOnly) {
    var rows = (flow && Array.isArray(flow.unusualContracts)) ? flow.unusualContracts.slice() : [];
    rows = rows.filter(function (u) { return u && u.sym && u.prem > 0 && (!stocksOnly || INDEX.indexOf(u.sym) < 0); });
    rows.sort(function (a, b) { return b.prem - a.prem; });
    return rows.slice(0, n || 5);
  }

  // Single stocks with the most one-sided premium, calls and puts apart.
  function lopsided(flow, n) {
    var rows = (flow && Array.isArray(flow.flows)) ? flow.flows : [];
    var big = rows.filter(function (f) { return INDEX.indexOf(f.sym) < 0 && (f.callDollar + f.putDollar) >= MIN_NAME_DOLLAR; })
      .map(function (f) { var t = f.callDollar + f.putDollar; return { sym: f.sym, callDollar: f.callDollar, putDollar: f.putDollar, total: t, net: netOf(f.callDollar, f.putDollar), unusual: f.unusual || 0 }; });
    var calls = big.filter(function (r) { return r.net >= LEAN; }).sort(function (a, b) { return b.net - a.net || b.total - a.total; }).slice(0, n || 3);
    var puts = big.filter(function (r) { return r.net <= -LEAN; }).sort(function (a, b) { return a.net - b.net || b.total - a.total; }).slice(0, n || 3);
    return { calls: calls, puts: puts, counted: big.length };
  }

  // This week's earnings names (report date within the next 7 calendar days of the file's day).
  function earningsWeek(ef) {
    if (!ef || !ef.ok || !Array.isArray(ef.names) || !ef.day) return null;
    var end = new Date(Date.parse(ef.day + 'T12:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
    return ef.names.filter(function (x) { return x && x.date >= ef.day && x.date <= end; }).map(function (x) {
      return { sym: x.sym, date: x.date, timing: x.timing || null, impliedPct: x.impliedPct, ratio: x.ratio == null ? null : x.ratio,
        status: x.status, callDollar: x.callDollar, putDollar: x.putDollar, lean: x.lean || null, unusual: x.unusual,
        idea: !!(x.idea && x.idea.status === 'ok') };
    });
  }

  // IV rank extremes once a name has enough history; until then, how many days have built up.
  function ivView(ivh, n) {
    if (!ivh || !ivh.ranks) return null;
    var list = Object.keys(ivh.ranks).map(function (s) { var r = ivh.ranks[s]; return { sym: s, iv: r.iv, rank: r.rank, ready: !!r.ready, days: r.days || 0 }; })
      .filter(function (r) { return r.iv > 0; });
    var ready = list.filter(function (r) { return r.ready && r.rank != null; });
    var maxDays = list.reduce(function (m, r) { return Math.max(m, r.days); }, 0);
    var need = ivh.minDays || 20;
    if (!ready.length) {
      return { ready: false, days: maxDays, need: need, startedOn: ivh.startedOn || null,
        highIv: list.slice().sort(function (a, b) { return b.iv - a.iv; }).slice(0, n || 3),
        lowIv: list.slice().sort(function (a, b) { return a.iv - b.iv; }).slice(0, n || 3) };
    }
    return { ready: true, days: maxDays, need: need, startedOn: ivh.startedOn || null,
      high: ready.slice().sort(function (a, b) { return b.rank - a.rank; }).slice(0, n || 3),
      low: ready.slice().sort(function (a, b) { return a.rank - b.rank; }).slice(0, n || 3) };
  }

  // One line on the flow grade's track record.
  function gradeLine(g) {
    if (!g || !g.summary) return null;
    var s = g.summary;
    if (!(s.n > 0)) return { status: s.status || 'ACCRUING', text: 'Grading starts once calls are 5 trading days old: ' + (s.open || 0) + ' calls waiting, none graded yet.' };
    return { status: s.status, text: s.n + ' calls graded over ' + s.days + ' days' + (s.hitRate != null ? ', ' + Math.round(s.hitRate * 100) + '% right' + (s.bar != null ? ' vs ' + Math.round(s.bar * 100) + '% by chance' : '') : '') + (s.open ? ', ' + s.open + ' still open.' : '.') };
  }

  var api = { INDEX: INDEX, LEAN: LEAN, MIN_NAME_DOLLAR: MIN_NAME_DOLLAR, leanOf: leanOf, tide: tide, topTrades: topTrades, lopsided: lopsided, earningsWeek: earningsWeek, ivView: ivView, gradeLine: gradeLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OptionsToday = api;
})(this);
