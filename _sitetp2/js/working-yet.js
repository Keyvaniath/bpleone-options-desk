/* Is it working yet? (12/27). One page that answers, for each of the site's three paper rules on its own (the daily
   SPY/QQQ pick, the four-check paper plays, the share rule): how many results are graded out of the 30 the site waits
   for, wins and losses so far, what coin-flip picks on the same days would have made, and one honest line: too early
   to tell, could be luck, losing, or holding up. It also repeats each rule's back-test finding.

   Coin flip, option rules: for every graded play the coin picks the side the rule picked or the other side, 50/50.
   The other side is graded exactly like the record: same entry open, same strike, same stop and target distances
   (mirrored), same days, same Black-Scholes pricing and 3% cost. With both outcomes known for each play, the coin's
   total is worked out over every combination (up to 16 plays, then a normal approximation).
   Coin flip, share rule: each finished trade's holding period, bought at a random open over the prior 100 sessions.

   Reaching 30 only means the record starts to say something. It is never a signal to use real money. Paper only. */
(function () {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  function TP() { return node ? require('./trade-plan.js') : window.TradePlan; }
  var NEED = 30, PLAY_HOLD = 5, PLAY_STOP = 1, PLAY_TGT = 1.5, PLAY_DTE = 14, PLAY_COST = 0.03, SHARE_COST = 0.02, SHARE_WINDOW = 100;

  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function cal(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function solveIv(S, K, T, price, call) { if (!(price > 0) || !(T > 0)) return null; var lo = 0.005, hi = 3; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (TP().bs(S, K, T, m, call) > price) hi = m; else lo = m; } return (lo + hi) / 2; }
  function idx(bars, d) { for (var i = 0; i < bars.length; i++) if (bars[i].d === d) return i; return -1; }

  // Walk the bars like the graders: a day that touches both levels counts as the stop.
  function walk(bars, ei, call, stop, tgt, hold) {
    var exit = null, how = 'time', j = ei;
    for (var k = 0; k < hold; k++) {
      j = ei + k; if (j >= bars.length) return null;
      var b = bars[j];
      if (stop != null && (call ? b.l <= stop : b.h >= stop)) { exit = stop; how = 'stop'; break; }
      if (tgt != null && (call ? b.h >= tgt : b.l <= tgt)) { exit = tgt; how = 'target'; break; }
      exit = b.c;
    }
    return { exit: exit, how: how, day: bars[j].d };
  }

  // Daily pick (same as _ta_pick.js grade). side: 'call' or 'put'. Returns paper dollars for one contract.
  function gradePick(p, cfg, bars, side) {
    var ei = idx(bars, p.entryDay); if (ei < 0 || !cfg) return null;
    var call = side === 'call', S0 = p.entry, K = p.strike, atr = p.atr;
    var stop = cfg.stopAtr == null ? null : call ? S0 - cfg.stopAtr * atr : S0 + cfg.stopAtr * atr;
    var tgt = cfg.targetAtr == null ? null : call ? S0 + cfg.targetAtr * atr : S0 - cfg.targetAtr * atr;
    var w = walk(bars, ei, call, stop, tgt, cfg.maxHold || 1); if (!w) return null;
    var iv0 = p.vol / 100 * cfg.ivMult, T0 = cfg.dteCal / 365;
    var T1 = function (day, how) { return Math.max(T0 - (cal(p.entryDay, day) + (how === 'time' ? 0.75 : 0.5)) / 365, 0.5 / 365); };
    // the exit volatility the record used, read back from its own exit price
    var iv1 = solveIv(p.exit, K, T1(p.exitDay, p.how), p.estPremOut, p.side === 'call') || iv0;
    var bs = TP().bs, p0 = bs(S0, K, T0, iv0, call), p1 = bs(w.exit, K, T1(w.day, w.how), iv1, call);
    return { usd: p0 > 0.05 ? Math.round(((p1 - p0) - cfg.cost * p0) * 100) : 0, how: w.how, day: w.day, exit: r2(w.exit) };
  }

  // Four-check paper play (same as _play_record.js grade).
  function gradePlay(p, bars, side) {
    var ei = idx(bars, p.entryDay); if (ei < 0) return null;
    var call = side === 'call', S0 = p.entry, atr = p.atr;
    var stop = call ? S0 - PLAY_STOP * atr : S0 + PLAY_STOP * atr, tgt = call ? S0 + PLAY_TGT * atr : S0 - PLAY_TGT * atr;
    var w = walk(bars, ei, call, stop, tgt, PLAY_HOLD); if (!w) return null;
    var iv = p.iv > 0 ? p.iv : 0.3, bs = TP().bs, T1 = Math.max(0, PLAY_DTE - cal(p.entryDay, w.day)) / 365;
    var v0 = bs(S0, p.strike, PLAY_DTE / 365, iv, call), v1 = bs(w.exit, p.strike, T1, iv, call);
    return { usd: v0 > 0 ? Math.round((v1 - v0 - PLAY_COST * v0) * 100) : 0, how: w.how, day: w.day, exit: r2(w.exit) };
  }

  // Coin-flip totals from pairs [ruleSide, otherSide]: mean, 5th and 95th percentile, and how often the coin did at
  // least as well as the rule's real total.
  function coin(pairs, actual) {
    var n = pairs.length; if (!n) return null;
    var mean = pairs.reduce(function (a, x) { return a + (x[0] + x[1]) / 2; }, 0);
    if (n <= 16) {
      var sums = [0];
      pairs.forEach(function (x) { var nx = []; sums.forEach(function (s) { nx.push(s + x[0], s + x[1]); }); sums = nx; });
      sums.sort(function (a, b) { return a - b; });
      var q = function (f) { return sums[Math.min(sums.length - 1, Math.max(0, Math.round(f * (sums.length - 1))))]; };
      return { mean: Math.round(mean), lo: Math.round(q(0.05)), hi: Math.round(q(0.95)), atLeast: r2(sums.filter(function (s) { return s >= actual - 1e-9; }).length / sums.length), exact: true, n: n };
    }
    var sd = Math.sqrt(pairs.reduce(function (a, x) { var h = (x[0] - x[1]) / 2; return a + h * h; }, 0));
    return { mean: Math.round(mean), lo: Math.round(mean - 1.645 * sd), hi: Math.round(mean + 1.645 * sd), atLeast: sd > 0 ? r2(1 - TP().ncdf((actual - mean) / sd)) : (actual <= mean ? 1 : 0), exact: false, n: n };
  }

  // Share rule coin: returns for the same holding length bought at a random open over the prior window.
  function shareCoin(trades, barsBy) {
    var mu = 0, v = 0, used = 0;
    trades.forEach(function (t) {
      var b = barsBy[t.sym] || [], ei = idx(b, t.entryDay), xi = idx(b, t.exitDay); if (ei < 0 || xi < 0) return;
      var h = xi - ei, rs = [];
      for (var i = Math.max(0, ei - SHARE_WINDOW); i < ei && i + h < b.length; i++) rs.push((b[i + h].o / b[i].o - 1) * 100 - SHARE_COST);
      if (rs.length < 20) return;
      var m = rs.reduce(function (a, x) { return a + x; }, 0) / rs.length, s2 = rs.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / (rs.length - 1);
      mu += m; v += s2; used++;
    });
    if (!used) return null;
    var actual = trades.reduce(function (a, t) { return a + (t.retPct || 0); }, 0), sd = Math.sqrt(v);
    return { mean: r2(mu), lo: r2(mu - 1.645 * sd), hi: r2(mu + 1.645 * sd), atLeast: sd > 0 ? r2(1 - TP().ncdf((actual - mu) / sd)) : null, n: used, unit: 'pct' };
  }

  // One honest line.
  function verdict(n, total, c) {
    if (!n) return { key: 'early', label: 'Too early to tell', line: 'Nothing has been graded yet, so there is nothing to judge.' };
    var luck = c && c.atLeast != null ? Math.round(c.atLeast * 100) : null;
    if (n < NEED) {
      var cmp = c ? (total < c.lo ? ' So far it is behind most coin flips, but ' + n + ' result' + (n === 1 ? ' is' : 's are') + ' far too few to judge.'
        : total > c.hi ? ' So far it is ahead of most coin flips, but ' + n + ' result' + (n === 1 ? ' is' : 's are') + ' far too few to judge.'
        : ' So far that is well inside what a coin flip does, so it could be luck either way.') : '';
      return { key: 'early', label: 'Too early to tell', line: n + ' of ' + NEED + ' graded.' + cmp };
    }
    if (total < 0) return { key: 'losing', label: 'Losing', line: 'After ' + n + ' graded results it is down on paper.' + (luck != null ? ' A coin flip on the same days did at least as well ' + luck + '% of the time.' : '') };
    if (luck == null || luck > 5) return { key: 'luck', label: 'Could be luck', line: 'It is up on paper after ' + n + ', but a coin flip on the same days did at least as well ' + (luck == null ? 'often' : luck + '% of the time') + ', so luck explains it.' };
    return { key: 'holding', label: 'Holding up so far', line: 'It is up on paper after ' + n + ' and ahead of ' + (100 - luck) + '% of coin flips on the same days. It still has to keep doing it, and its back-test found no edge.' };
  }

  // in: { pick, rec, share, bars: {SYM: bars[]}, bt: { ta, play, share }, PP }
  function model(inp) {
    var bars = inp.bars || {}, PP = inp.PP, rules = [];
    // ---- daily pick
    var pk = (inp.pick && inp.pick.picks) || [], plan = (inp.pick && inp.pick.plan) || {};
    var pDone = pk.filter(function (p) { return p.status === 'done'; });
    var pPairs = [], pRows = [];
    pDone.forEach(function (p) {
      var other = gradePick(p, plan[p.sym], bars[p.sym] || [], p.side === 'call' ? 'put' : 'call');
      pRows.push({ sym: p.sym, side: p.side, entryDay: p.entryDay, exitDay: p.exitDay, how: p.how, usd: p.usdPerContract, other: other });
      if (other) pPairs.push([p.usdPerContract, other.usd]);
    });
    var pUsd = pDone.reduce(function (a, p) { return a + (p.usdPerContract || 0); }, 0), pC = coin(pPairs, pUsd);
    var pOpen = pk.filter(function (p) { return p.status !== 'done'; });
    var tb = inp.bt && inp.bt.ta, tbS = tb && tb.daily && tb.daily.SPY && tb.daily.SPY['wide/rsi2_pullback'], tbQ = tb && tb.daily && tb.daily.QQQ && tb.daily.QQQ['hold1/macd_cross'];
    var tbB = tb && tb.daily && tb.daily.SPY && tb.daily.SPY['wide/baseline_call_every_day'];
    rules.push({ key: 'pick', name: 'Daily SPY and QQQ pick', what: 'One call or put on SPY or QQQ when its chart rule fires, in at the next open, out within a few days.',
      n: pDone.length, wins: pDone.filter(function (p) { return p.usdPerContract > 0; }).length, losses: pDone.filter(function (p) { return !(p.usdPerContract > 0); }).length,
      total: pUsd, unit: 'usd', coin: pC, rows: pRows, open: pOpen.length, nextEnd: pOpen.length && PP ? pOpen.map(function (p) { return p.entryDay ? PP.nthSession(p.entryDay, (plan[p.sym] || {}).maxHold || 1) : null; }).filter(Boolean).sort()[0] || null : null,
      verdict: verdict(pDone.length, pUsd, pC),
      bt: tbS && tbQ ? 'In its back-test on 2019 onward, years the rule never saw when it was chosen, SPY\u2019s rule was right about direction ' + Math.round(tbS.test.dir_hit_pct) + '% of the time, the same as a coin flip, and over ' + tbS.test.n + ' picks lost ' + Math.abs(tbS.test.total_units).toFixed(1) + ' times what one option cost. QQQ\u2019s made ' + tbQ.test.total_units.toFixed(1) + ' times the cost of one option over ' + tbQ.test.n + ' picks, about break-even.' + (tbB ? ' Buying a SPY call every day lost ' + Math.abs(tbB.test.total_units).toFixed(1) + ' times the cost of one option.' : '') : null });
    // ---- four-check paper plays
    var pl = (inp.rec && inp.rec.plays) || [], lDone = pl.filter(function (p) { return p.status === 'done'; }), lPairs = [], lRows = [];
    lDone.forEach(function (p) {
      var other = gradePlay(p, bars[p.sym] || [], p.side === 'call' ? 'put' : 'call');
      lRows.push({ sym: p.sym, side: p.side, entryDay: p.entryDay, exitDay: p.exitDay, how: p.how, usd: p.paper, other: other });
      if (other && p.paper != null) lPairs.push([p.paper, other.usd]);
    });
    var lUsd = lDone.reduce(function (a, p) { return a + (p.paper || 0); }, 0), lC = coin(lPairs, lUsd);
    var lOpen = pl.filter(function (p) { return p.status === 'open'; }), lWait = pl.filter(function (p) { return p.status === 'waiting'; });
    var ends = lOpen.map(function (p) { return PP ? PP.nthSession(p.entryDay, PLAY_HOLD) : null; }).filter(Boolean).sort();
    var pb = inp.bt && inp.bt.play, pbR = pb && pb.pooled && pb.pooled.late, pbX = pb && pb.random && pb.random.late;
    rules.push({ key: 'plays', name: 'Paper plays (four checks)', what: 'A call or put on any of the site\u2019s other names when all four chart checks agree, with a stop, a target and five days at most.',
      n: lDone.length, wins: lDone.filter(function (p) { return p.paper > 0; }).length, losses: lDone.filter(function (p) { return !(p.paper > 0); }).length,
      total: lUsd, unit: 'usd', coin: lC, rows: lRows, open: lOpen.length, waiting: lWait.length, nextEnd: ends[0] || null, lastEnd: ends[ends.length - 1] || null,
      verdict: verdict(lDone.length, lUsd, lC),
      bt: pbR && pbX ? 'In its back-test from 2019 on, ' + pbR.plays.toLocaleString('en-US') + ' plays were right about direction ' + pbR.dirRight.toFixed(0) + '% of the time and the option lost ' + Math.abs(pbR.avgOpt).toFixed(1) + '% a play on average. Picking call or put at random on the same names lost ' + Math.abs(pbX.avgOpt).toFixed(1) + '% a play and was right ' + pbX.dirRight.toFixed(0) + '% of the time: the rule did no better than random.' : null });
    // ---- share rule
    var tr = (inp.share && inp.share.trades) || [], sDone = tr.filter(function (t) { return t.status === 'done'; });
    var sPct = r2(sDone.reduce(function (a, t) { return a + (t.retPct || 0); }, 0)), sC = shareCoin(sDone, bars);
    var sb = inp.bt && inp.bt.share && inp.bt.share.names, sbS = sb && sb.SPY && sb.SPY.since2019, sbQ = sb && sb.QQQ && sb.QQQ.since2019;
    var sv = verdict(sDone.length, sPct, sC ? { lo: sC.lo, hi: sC.hi, atLeast: sC.atLeast } : null);
    rules.push({ key: 'share', name: 'Share rule (SPY and QQQ shares)', what: 'Buy shares after a weak close, sell after a strong close. Shares only, no options.',
      n: sDone.length, wins: sDone.filter(function (t) { return t.retPct > 0; }).length, losses: sDone.filter(function (t) { return !(t.retPct > 0); }).length,
      total: sPct, unit: 'pct', coin: sC, rows: sDone.map(function (t) { return { sym: t.sym, side: 'shares', entryDay: t.entryDay, exitDay: t.exitDay, pct: t.retPct }; }),
      open: tr.filter(function (t) { return t.status !== 'done'; }).length, verdict: sv,
      bt: sbS && sbQ ? 'In its back-test from 2019 on, it won ' + Math.round(sbS.win_pct) + '% of SPY trades but turned $10,000 into $' + sbS.rule.grew_10k_to.toLocaleString('en-US') + ', against $' + sbS.hold.grew_10k_to.toLocaleString('en-US') + ' for simply holding SPY. On QQQ: $' + sbQ.rule.grew_10k_to.toLocaleString('en-US') + ' against $' + sbQ.hold.grew_10k_to.toLocaleString('en-US') + '. Winning often is not the same as making more.' : null });
    var most = rules.reduce(function (a, r) { return Math.max(a, r.n); }, 0);
    return { rules: rules, need: NEED, most: most, allEarly: rules.every(function (r) { return r.n < NEED; }) };
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(Math.round(x)).toLocaleString('en-US'); }
  function pct(x) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(2) + '%'; }
  function amt(r, x) { return r.unit === 'pct' ? pct(x) : usd(x); }

  function card(r, need) {
    var V = r.verdict, h = '<section class="card mb-16 wy-rule wy-' + V.key + '" id="rule-' + r.key + '"><div class="wy-top"><h2>' + esc(r.name) + '</h2><span class="wy-pill">' + esc(V.label) + '</span></div>'
      + '<p class="wy-what">' + esc(r.what) + '</p>'
      + '<div class="wy-bar" role="img" aria-label="' + r.n + ' of ' + need + ' graded"><span style="width:' + Math.min(100, r.n / need * 100).toFixed(1) + '%"></span></div>'
      + '<div class="wy-count"><b>' + r.n + ' of ' + need + '</b> graded</div>';
    if (r.n) {
      h += '<p class="wy-big">Won ' + r.wins + ', lost ' + r.losses + ': <b class="' + (r.total >= 0 ? 'g' : 'r') + '">' + amt(r, r.total) + '</b> ' + (r.unit === 'pct' ? 'added up across trades' : 'on paper, one contract each') + '.</p>';
      if (r.coin && r.coin.n === 1 && r.rows[0] && r.rows[0].other) h += '<p>Picking the other side on the same days, with the same stop, target and pricing, would have made <b>' + amt(r, r.rows[0].other.usd) + '</b>. A coin flip between the two averages ' + amt(r, r.coin.mean) + '.</p>';
      else if (r.coin) h += '<p>A coin flip on the same days' + (r.unit === 'pct' ? ', holding as long,' : ', with the same stops, targets and pricing,') + ' would average <b>' + amt(r, r.coin.mean) + '</b>, and 9 times in 10 land between ' + amt(r, r.coin.lo) + ' and ' + amt(r, r.coin.hi) + '.</p>';
    }
    h += '<p class="wy-line"><b>' + esc(V.label) + ':</b> ' + esc(V.line) + '</p>';
    if (r.key === 'plays' && (r.open || r.waiting)) h += '<p class="wy-sub">Running now: ' + r.open + (r.waiting ? ', plus ' + r.waiting + ' waiting for the next open' : '') + '.' + (r.nextEnd ? ' They reach their last day ' + (r.lastEnd && r.lastEnd !== r.nextEnd ? 'between ' + day(r.nextEnd) + ' and ' + day(r.lastEnd) : 'on ' + day(r.nextEnd)) + ', and any can end sooner at its stop or target. This page fills in by itself as they finish.' : '') + '</p>';
    else if (r.key === 'pick' && r.open) h += '<p class="wy-sub">Running now: ' + r.open + (r.nextEnd ? ', last day ' + day(r.nextEnd) : '') + '.</p>';
    else if (r.key === 'pick') h += '<p class="wy-sub">No pick running. A new one starts only when the rule fires at a close.</p>';
    else if (r.key === 'share' && !r.n) h += '<p class="wy-sub">' + (r.open ? 'One trade is under way.' : 'No trade yet: it waits for a weak close.') + '</p>';
    if (r.n && r.unit === 'usd') h += '<p class="wy-sub">Why each finished one won or lost: <a href="play-lessons.html">Play lessons</a>.</p>';
    if (r.bt) h += '<p class="wy-bt"><b>Back-test:</b> ' + esc(r.bt) + '</p>';
    if (r.rows.length) h += '<details class="wy-d"><summary>Each graded result, and its coin-flip twin</summary><div class="wy-scroll"><table><thead><tr><th>Name</th><th>Dates</th><th>Rule</th><th>Other side</th></tr></thead><tbody>'
      + r.rows.map(function (x) { return '<tr><td>' + esc(x.sym) + ' ' + esc(x.side) + '</td><td>' + esc(day(x.entryDay)) + ' \u2192 ' + esc(day(x.exitDay)) + '</td><td class="' + ((x.usd != null ? x.usd : x.pct) >= 0 ? 'g' : 'r') + '">' + (x.usd != null ? usd(x.usd) : pct(x.pct)) + (x.how ? ' (' + esc(x.how) + ')' : '') + '</td><td>' + (x.other ? usd(x.other.usd) + ' (' + esc(x.other.how) + ')' : '\u2014') + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    return h + '</section>';
  }

  function render(el, M) {
    var head = M.allEarly ? 'Too early to tell, for all three rules. The most graded so far is ' + M.most + ' of ' + M.need + '.' : 'Each rule below has its own verdict.';
    el.innerHTML = '<div class="card mb-16 wy-head"><p class="wy-h">' + esc(head) + '</p>'
      + '<p>The site waits for ' + M.need + ' graded results per rule before reading anything into a record. <b>Reaching ' + M.need + ' is not a sign to use real money.</b> It is only the point where a record starts to mean something, and a rule can still look good over ' + M.need + ' plays by luck. All three back-tests below found no proven edge.</p></div>'
      + M.rules.map(function (r) { return card(r, M.need); }).join('')
      + '<details class="card mb-16 wy-method" id="method"><summary>How this is worked out (method and ranges)</summary>'
      + '<ul><li><b>Graded</b> means the result is final: the stop, the target or the time limit was reached, checked against each day\u2019s high and low (a day that touches both counts as the stop).</li>'
      + '<li><b>Option rules:</b> paper dollars for one contract, from the record\u2019s own Black-Scholes estimates, less a 3% cost. They are estimates, not real fills.</li>'
      + '<li><b>Coin flip, option rules:</b> each graded play is replayed on the other side (a put instead of a call, or the reverse) with the same entry open, strike, stop and target distances, days, pricing and cost. A coin picks one of the two for every play. The range is the 5th to 95th percentile of the coin\u2019s total over every combination of picks (exact up to 16 plays, then a normal approximation). \u201cDid at least as well\u201d is the share of combinations with a total at or above the rule\u2019s.</li>'
      + '<li><b>Coin flip, share rule:</b> each finished trade\u2019s holding period is bought at every open over the prior ' + SHARE_WINDOW + ' sessions instead; the range is the mean plus or minus 1.645 standard deviations of the summed returns, after a ' + SHARE_COST + '% cost.</li>'
      + '<li><b>The verdict:</b> under ' + M.need + ' graded it always says too early to tell. From ' + M.need + ' on: losing if the total is below zero; could be luck if a coin flip did at least as well more than 5% of the time; holding up so far otherwise. None of these is advice.</li>'
      + '<li><b>Back-tests:</b> the same rules run over past prices, with 2019 onward kept out when each rule was chosen. Daily pick: SPY RSI(2) pullback with the wide plan, QQQ MACD cross held one day. Paper plays: the four-check rule against a random side on the same names (2 calls in 3). Share rule: buy under 20% of the day\u2019s range, sell over 80%, against holding.</li></ul></details>';
  }


  // ---- "Does a trading rule beat a coin flip?" guide (12/27): the plain answer from the site's own back-tests and
  // records, then a small calculator for how often pure luck matches a record. Figures come from the files passed in.
  function lgamma(x) { var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); var s = 1.000000000190015; for (var j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  // Chance that a fair coin gets at least k heads in n flips (exact up to 5,000 flips).
  function luck(n, k) {
    n = Math.floor(n); k = Math.floor(k);
    if (!(n > 0) || k < 0) return null; if (k <= 0) return 1; if (k > n) return 0;
    if (n > 5000) { var z = (k - 0.5 - n / 2) / Math.sqrt(n / 4); return 0.5 * erfc(z / Math.SQRT2); }
    var tot = 0, ln2 = n * Math.log(2), base = lgamma(n + 1);
    for (var i = k; i <= n; i++) tot += Math.exp(base - lgamma(i + 1) - lgamma(n - i + 1) - ln2);
    return Math.min(1, tot);
  }
  function erfc(x) { var t = 1 / (1 + 0.5 * Math.abs(x)), r = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? r : 2 - r; }
  function pctTxt(p) { return p == null ? '\u2014' : p >= 0.995 ? 'almost always' : p < 0.001 ? 'less than 1 time in 1,000' : (p * 100 < 1 ? (p * 100).toFixed(1) : Math.round(p * 100)) + '% of the time'; }

  function guide(bt, M) {
    var tb = bt && bt.ta, S = tb && tb.daily && tb.daily.SPY && tb.daily.SPY['wide/rsi2_pullback'], Q = tb && tb.daily && tb.daily.QQQ && tb.daily.QQQ['hold1/macd_cross'];
    var pb = bt && bt.play, P = pb && pb.pooled && pb.pooled.late, X = pb && pb.random && pb.random.late;
    var sb = bt && bt.share && bt.share.names, SS = sb && sb.SPY && sb.SPY.since2019, SQ = sb && sb.QQQ && sb.QQQ.since2019;
    var dated = [];
    if (tb && tb.ranAt) dated.push('daily pick back-test run ' + day(String(tb.ranAt).slice(0, 10)));
    if (pb && pb.updatedAt) dated.push('play back-test run ' + day(new Date(pb.updatedAt).toISOString().slice(0, 10)));
    var pts = [];
    if (S && Q) pts.push({ t: 'Daily SPY and QQQ pick', s: 'On 2019 onward, years kept out when the rules were chosen, SPY\u2019s rule called the direction right ' + Math.round(S.test.dir_hit_pct) + '% of ' + S.test.n + ' times, the same as a coin, and lost ' + Math.abs(S.test.total_units).toFixed(1) + ' times what one option cost. QQQ\u2019s was right ' + Math.round(Q.test.dir_hit_pct) + '% of ' + Q.test.n + ' times and made ' + Q.test.total_units.toFixed(1) + ' times one option\u2019s cost: about break-even, on few picks.' });
    if (P && X) pts.push({ t: 'Paper plays (four chart checks)', s: P.plays.toLocaleString('en-US') + ' back-tested plays were right about direction ' + P.dirRight.toFixed(0) + '% of the time and lost ' + Math.abs(P.avgOpt).toFixed(1) + '% of each option\u2019s cost on average. Picking call or put at random on the same names (' + X.plays.toLocaleString('en-US') + ' plays) lost ' + Math.abs(X.avgOpt).toFixed(1) + '%. The rule did no better than random.' });
    if (SS && SQ) pts.push({ t: 'Share rule (shares, no options)', s: 'It won ' + Math.round(SS.win_pct) + '% of ' + SS.trades + ' SPY trades since 2019, yet turned $10,000 into $' + SS.rule.grew_10k_to.toLocaleString('en-US') + ' against $' + SS.hold.grew_10k_to.toLocaleString('en-US') + ' for simply holding SPY (QQQ: $' + SQ.rule.grew_10k_to.toLocaleString('en-US') + ' against $' + SQ.hold.grew_10k_to.toLocaleString('en-US') + '). Winning often is not the same as beating a coin flip, or beating holding.' });
    if (M) pts.push({ t: 'The live paper record', s: 'The most graded so far is ' + M.most + ' of ' + M.need + ' for any rule, far too few to tell skill from luck. Each card below compares the record with coin flips on the same days.' });
    return { pts: pts, dated: dated };
  }

  function renderGuide(el, bt, M) {
    var G = guide(bt, M);
    el.innerHTML = '<section class="card mb-16 wy-guide" id="coin-flip"><h2>Does a trading rule beat a coin flip?</h2>'
      + '<p class="wy-h">The short answer for this site\u2019s rules: not so far, and in their back-tests, no.</p>'
      + '<p>A coin flip is the fair test because it has no skill at all. If a rule cannot do better than picking call or put at random on the same days, with the same stops, targets and costs, its record is luck, however good it looks.</p>'
      + G.pts.map(function (p) { return '<p><b>' + esc(p.t) + ':</b> ' + esc(p.s) + '</p>'; }).join('')
      + '<div class="wy-try"><h3>Try it: how often does pure luck look this good?</h3>'
      + '<p class="wy-row"><label>Trades <input id="wyN" type="number" inputmode="numeric" min="1" max="100000" value="10"></label> <label>Wins <input id="wyK" type="number" inputmode="numeric" min="0" max="100000" value="7"></label></p>'
      + '<p class="wy-out" id="wyOut" aria-live="polite"></p>'
      + '<p class="wy-sub">This counts wins only. A real record also has to beat costs and the size of its losses, which the cards below check.</p></div>'
      + '<p class="wy-sub">From the site\u2019s own files' + (G.dated.length ? ' (' + esc(G.dated.join('; ')) + ')' : '') + '. Back-tests replay past prices and are not a promise about the future. Paper practice only, never advice.</p></section>';
    var n = el.querySelector('#wyN'), k = el.querySelector('#wyK'), out = el.querySelector('#wyOut');
    function upd() {
      var N = Math.max(1, Math.min(100000, Math.floor(+n.value || 0))), K = Math.max(0, Math.min(N, Math.floor(+k.value || 0)));
      var p = luck(N, K);
      out.textContent = 'A coin flip gets at least ' + K.toLocaleString('en-US') + ' of ' + N.toLocaleString('en-US') + ' right ' + pctTxt(p) + '.'
        + (p != null && p > 0.05 ? ' So a record like that could easily be luck.' : p != null ? ' Luck rarely does that well, but it still has to beat costs and keep doing it.' : '');
    }
    n.addEventListener('input', upd); k.addEventListener('input', upd); upd();
  }

  var api = { model: model, render: render, renderGuide: renderGuide, guide: guide, luck: luck, coin: coin, gradePick: gradePick, gradePlay: gradePlay, shareCoin: shareCoin, verdict: verdict, NEED: NEED };
  if (node) module.exports = api;
  if (typeof window !== 'undefined') window.WorkingYet = api;
})();
