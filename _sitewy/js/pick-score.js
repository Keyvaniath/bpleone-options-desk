/* Scoreboard for the Daily Chart Pick (12/22). Reads the after-close paper record (data/snap/ta-pick.json) only; it never
   changes it. A win is a pick whose estimated option result is above zero after the 3% cost; anything else is a loss.
   Dollars are for one contract (100 shares) at the Black-Scholes estimate the grader uses: paper estimates, not fills. */
(function () {
  function g() { return typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : {}); }
  function line(done, open) {
    var wins = done.filter(function (p) { return p.optPct > 0; }).length;
    var usdKnown = done.every(function (p) { return p.usdPerContract != null; });
    return {
      graded: done.length, open: open, wins: wins, losses: done.length - wins,
      winRate: done.length ? Math.round(wins / done.length * 100) : null,
      usd: done.length && usdKnown ? done.reduce(function (a, p) { return a + p.usdPerContract; }, 0) : (done.length ? null : 0),
      avgPct: done.length ? Math.round(done.reduce(function (a, p) { return a + p.optPct; }, 0) / done.length * 10) / 10 : null
    };
  }
  // When the next grade lands: the earliest last day among open picks (sooner if a stop or target is touched).
  function firstDue(st) {
    var PP = g().PickPlan; if (!PP) return null;
    var best = null;
    ((st && st.picks) || []).filter(function (p) { return p.status === 'open'; }).forEach(function (p) {
      var cfg = (st.plan && st.plan[p.sym]) || {};
      var last = PP.nthSession(PP.nextSession(p.day), cfg.maxHold || 1);
      if (!best || last < best.day) best = { day: last, sym: p.sym, side: p.side, canEndSooner: cfg.stopAtr != null };
    });
    return best;
  }
  function score(st) {
    var picks = (st && st.picks) || [];
    var out = { minGraded: 30 };
    [['all', null], ['SPY', 'SPY'], ['QQQ', 'QQQ']].forEach(function (k) {
      var mine = picks.filter(function (p) { return !k[1] || p.sym === k[1]; });
      out[k[0]] = line(mine.filter(function (p) { return p.status === 'done'; }), mine.filter(function (p) { return p.status === 'open'; }).length);
    });
    out.next = firstDue(st);
    out.counting = out.all.graded < out.minGraded;
    return out;
  }
  var HOW = { stop: 'hit the stop', target: 'hit the target', time: 'out at the last close' };
  var api = { score: score, firstDue: firstDue, HOW: HOW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PickScore = api;
})();
