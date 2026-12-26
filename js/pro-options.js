/* Pro options view (12/21): the numbers an options trader looks at for one name, worked out from the desk's own
   free snapshots. Inputs are data/snap/options-flow.json (per-name detail: spot, expected move, IV, max pain,
   put/call OI, GEX and walls; flows; unusual contracts), data/snap/iv-history.json (IV rank once 20 days exist)
   and the per-name chain (OptionsSnap.chain: ~15-min delayed Yahoo chain with Black-Scholes greeks).
   Nothing here is fetched or guessed: every function is plain arithmetic on those files, and returns null
   when the file does not have what it needs. Works in the browser (window.ProOptions) and in Node for tests. */
(function () {
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : null; }
  function r2(x) { return x == null ? null : Math.round(x * 100) / 100; }
  var LEAN = 0.15;   // same +/-15% net-premium line the flow pages use
  function leanOf(net) { return net == null ? null : net >= LEAN ? 'calls' : net <= -LEAN ? 'puts' : 'balanced'; }
  function dayMs(d) { var p = String(d).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2], 21); }   // 4 PM ET close, roughly
  function dteOf(exp, nowMs) { return Math.max(0, Math.round((dayMs(exp) - (nowMs || Date.now())) / 864e5)); }

  // One name's headline options numbers.
  function snapshot(sym, flow, ivh) {
    sym = String(sym || '').toUpperCase();
    var det = flow && flow.detail ? flow.detail[sym] : null;
    if (!det) return { sym: sym, ok: false, covered: flow && flow.detail ? Object.keys(flow.detail).sort() : [] };
    var fl = (flow.flows || []).filter(function (f) { return f.sym === sym; })[0] || null;
    var rk = ivh && ivh.ranks ? ivh.ranks[sym] : null;
    var spot = num(det.spot);
    var v = { sym: sym, ok: true, updatedAt: flow.updatedAt, source: det.source, oiSource: det.oiSource, spot: spot,
      iv30: num(det.iv30), frontIV: num(det.frontIV),
      ivRank: rk && rk.ready ? num(rk.rank) : null, ivPct: rk && rk.ready ? num(rk.pct) : null, ivDays: rk ? rk.days || 0 : 0,
      maxPain: num(det.maxPain), pcOI: num(det.pcOI), contracts: det.contracts || 0 };
    v.move = det.expMove != null ? { front: det.front, dte: det.frontDte, dollars: num(det.expMove), pct: num(det.expMovePct),
      lo: spot != null ? r2(spot - det.expMove) : null, hi: spot != null ? r2(spot + det.expMove) : null } : null;
    if (fl) {
      v.flow = { callVol: fl.callVol, putVol: fl.putVol, pcVol: num(fl.pcVol), callDollar: fl.callDollar, putDollar: fl.putDollar,
        net: num(fl.netDollarPct), lean: leanOf(num(fl.netDollarPct)), coreNet: num(fl.coreNetDollarPct), coreLean: leanOf(num(fl.coreNetDollarPct)),
        unusual: fl.unusualBig != null ? fl.unusualBig : (fl.unusual || 0), unusualAll: fl.unusual || 0, unusualBigRule: fl.unusualBig != null, callOI: fl.callOI, putOI: fl.putOI };
    }
    var g = det.gex;
    if (g) v.gex = { total: num(g.total), vanna: num(g.vanna), charm: num(g.charm), callWall: num(g.callWall), putWall: num(g.putWall),
      flip: num(g.flip), byStrike: Array.isArray(g.byStrike) ? g.byStrike : [] };
    v.lines = lines(v);
    return v;
  }

  function money(n) { var a = Math.abs(n); return (n < 0 ? '-$' : '$') + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'K' : a.toFixed(0)); }

  function niceDay(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  // Plain-English one-liners for the read at the top of the Pro view.
  function lines(v) {
    var out = [];
    if (v.move && v.move.dollars != null) out.push('Options price a move of about ±$' + v.move.dollars.toFixed(2) + ' (±' + v.move.pct.toFixed(2) + '%) by ' + niceDay(v.move.front) + ', so roughly $' + v.move.lo.toFixed(2) + ' to $' + v.move.hi.toFixed(2) + '.');
    if (v.iv30 != null) out.push('30-day implied volatility is ' + (v.iv30 * 100).toFixed(1) + '%' + (v.ivRank != null ? ', IV rank ' + Math.round(v.ivRank) + ' (where 0 is the lowest and 100 the highest of the past year).' : '. IV rank starts once 20 days of history exist (' + v.ivDays + ' so far).'));
    if (v.gex && v.gex.total != null) {
      out.push(v.gex.total >= 0
        ? 'Dealer gamma is positive (' + money(v.gex.total) + ' per 1% move, estimated): hedging tends to damp moves.'
        : 'Dealer gamma is negative (' + money(v.gex.total) + ' per 1% move, estimated): hedging tends to add to moves.');
      if (v.gex.callWall != null && v.gex.putWall != null) out.push('Biggest call gamma at $' + v.gex.callWall + ', biggest put gamma at $' + v.gex.putWall + (v.gex.flip != null ? ', gamma flips sign near $' + v.gex.flip.toFixed(2) : '') + '.');
    }
    if (v.flow && v.flow.net != null) out.push('Today ' + money(v.flow.callDollar) + ' traded in calls and ' + money(v.flow.putDollar) + ' in puts: ' + (v.flow.lean === 'balanced' ? 'balanced' : 'leaning ' + v.flow.lean) + ' (' + (v.flow.net >= 0 ? '+' : '') + Math.round(v.flow.net * 100) + '% net).');
    if (v.maxPain != null) out.push('Max pain for the front expiry is $' + v.maxPain + (v.spot != null ? ' (' + ((v.maxPain / v.spot - 1) * 100).toFixed(1) + '% from here)' : '') + '.');
    return out;
  }

  function unusualFor(flow, sym, n) {
    sym = String(sym || '').toUpperCase();
    var top = flow && flow.detail && flow.detail[sym] && flow.detail[sym].unusualTop;
    if (Array.isArray(top)) {   // 12/22: the name's own list; take the desk list's "new since" where it has the same row
      var g = {}; ((flow.unusualContracts) || []).forEach(function (u) { if (u.sym === sym) g[u.t + u.k + u.exp] = u; });
      return top.map(function (u) { var x = g[u.t + u.k + u.exp]; return x ? Object.assign({}, u, { newVol: x.newVol }) : u; }).slice(0, n || 8);
    }
    return ((flow && flow.unusualContracts) || []).filter(function (u) { return u.sym === sym; })
      .sort(function (a, b) { return (b.prem || 0) - (a.prem || 0); }).slice(0, n || 8);
  }

  function expiries(ch, nowMs) {
    if (!ch || !Array.isArray(ch.contracts)) return [];
    var now = nowMs || Date.now();
    return (ch.expirations || []).filter(function (e) { return dayMs(e) > now; });
  }

  // Open interest and volume by strike within band of spot, for one expiry or (exp null) all expiries.
  function oiByStrike(ch, exp, spot, band) {
    if (!ch || !Array.isArray(ch.contracts) || !(spot > 0)) return [];
    band = band || 0.08;
    var m = {};
    ch.contracts.forEach(function (c) {
      if (exp && c.expiration !== exp) return;
      if (Math.abs(c.strike - spot) > band * spot) return;
      var r = m[c.strike] || (m[c.strike] = { k: c.strike, callOI: 0, putOI: 0, callVol: 0, putVol: 0 });
      if (c.type === 'call') { r.callOI += c.oi || 0; r.callVol += c.volume || 0; } else { r.putOI += c.oi || 0; r.putVol += c.volume || 0; }
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.k - b.k; });
  }

  // Max pain for one expiry: the strike where option holders' total payout at expiry is smallest.
  function maxPain(ch, exp) {
    if (!ch || !Array.isArray(ch.contracts)) return null;
    var cs = ch.contracts.filter(function (c) { return c.expiration === exp && (c.oi || 0) > 0; });
    if (!cs.length) return null;
    var ks = cs.map(function (c) { return c.strike; }).filter(function (k, i, a) { return a.indexOf(k) === i; });
    var best = null, bestPay = Infinity;
    ks.forEach(function (s) {
      var pay = 0;
      cs.forEach(function (c) { pay += (c.type === 'call' ? Math.max(0, s - c.strike) : Math.max(0, c.strike - s)) * c.oi; });
      if (pay < bestPay) { bestPay = pay; best = s; }
    });
    return best;
  }

  function ivOk(x) { return typeof x === 'number' && x > 0.01 && x < 3; }

  // Skew for one expiry: out-of-the-money IV by strike (puts below spot, calls at or above). 12/22: an option with
  // no bid has no price to read an IV from (the desk fills its IV from the nearest priced strike), so it is left out.
  function skew(ch, exp, spot, band) {
    if (!ch || !Array.isArray(ch.contracts) || !(spot > 0)) return [];
    band = band || 0.1;
    return ch.contracts.filter(function (c) {
      return c.expiration === exp && Math.abs(c.strike - spot) <= band * spot && ivOk(c.iv) && !(c.bid != null && c.bid <= 0)
        && ((c.type === 'put' && c.strike < spot) || (c.type === 'call' && c.strike >= spot));
    }).map(function (c) { return { k: c.strike, iv: c.iv, type: c.type }; }).sort(function (a, b) { return a.k - b.k; });
  }

  // Term structure: at-the-money IV (average of the call and put nearest spot) per expiry.
  function term(ch, spot, nowMs) {
    if (!ch || !Array.isArray(ch.contracts) || !(spot > 0)) return [];
    return expiries(ch, nowMs).filter(function (e) { return dteOf(e, nowMs) >= 1; }).map(function (e) {   // same-day IV is noise
      var cs = ch.contracts.filter(function (c) { return c.expiration === e && ivOk(c.iv); });
      if (!cs.length) return null;
      var k = cs.reduce(function (b, c) { return Math.abs(c.strike - spot) < Math.abs(b - spot) ? c.strike : b; }, cs[0].strike);
      var at = cs.filter(function (c) { return c.strike === k; });
      return { exp: e, dte: dteOf(e, nowMs), iv: at.reduce(function (s, c) { return s + c.iv; }, 0) / at.length };
    }).filter(Boolean);
  }

  // Chain rows for one expiry: n strikes either side of spot, calls and puts side by side.
  function chainRows(ch, exp, spot, n) {
    if (!ch || !Array.isArray(ch.contracts) || !(spot > 0)) return [];
    n = n == null ? 8 : n;
    var by = {};
    ch.contracts.forEach(function (c) {
      if (c.expiration !== exp) return;
      var r = by[c.strike] || (by[c.strike] = { k: c.strike });
      r[c.type] = { bid: c.bid, ask: c.ask, mid: c.mid, iv: c.iv, delta: c.delta, gamma: c.gamma, theta: c.theta, oi: c.oi || 0, vol: c.volume || 0 };
    });
    var ks = Object.keys(by).map(Number).sort(function (a, b) { return a - b; });
    if (!ks.length) return [];
    var i0 = 0; ks.forEach(function (k, i) { if (Math.abs(k - spot) < Math.abs(ks[i0] - spot)) i0 = i; });
    return ks.slice(Math.max(0, i0 - n), i0 + n + 1).map(function (k) { var r = by[k]; r.atm = k === ks[i0]; r.itmCall = k < spot; return r; });
  }

  // Expected move for any expiry: the at-the-money straddle mid.
  function straddle(ch, exp, spot) {
    var rows = chainRows(ch, exp, spot, 0);
    var r = rows[0];
    if (!r || !r.call || !r.put || r.call.mid == null || r.put.mid == null) return null;
    var d = r.call.mid + r.put.mid;
    return { k: r.k, dollars: r2(d), pct: r2(d / spot * 100), lo: r2(spot - d), hi: r2(spot + d) };
  }

  // Realized (historical) volatility: standard deviation of daily log returns over the last n closes, annualized.
  function realizedVol(closes, n) {
    n = n || 20;
    var c = (closes || []).filter(function (x) { return typeof x === 'number' && x > 0; });
    if (c.length < n + 1) return null;
    var r = [];
    for (var i = c.length - n; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
    var m = r.reduce(function (a, x) { return a + x; }, 0) / r.length;
    var v = r.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / (r.length - 1);
    return Math.round(Math.sqrt(v * 252) * 10000) / 10000;
  }
  // Implied vs realized: how big a move options price compared with the moves the stock actually made.
  function volRead(iv, rv) {
    if (iv == null || rv == null || !(rv > 0)) return null;
    var ratio = Math.round(iv / rv * 100) / 100;
    var word = ratio >= 1.25 ? 'rich' : ratio <= 0.85 ? 'cheap' : 'in line';
    var text = word === 'rich' ? 'options price bigger swings than the last 20 days had'
      : word === 'cheap' ? 'options price smaller swings than the last 20 days had' : 'options price about the swings of the last 20 days';
    return { ratio: ratio, word: word, text: text };
  }

  // One row per covered name for the Screener's Pro table. rvMap (optional) = { SYM: 20-day realized vol }.
  function board(flow, ivh, rvMap, emMap) {
    if (!flow || !flow.detail) return [];
    return Object.keys(flow.detail).sort().map(function (s) {
      var v = snapshot(s, flow, ivh);
      return { sym: s, spot: v.spot, movePct: v.move ? v.move.pct : null, moveExp: v.move ? v.move.front : null,
        iv30: v.iv30, ivRank: v.ivRank, ivDays: v.ivDays, pcOI: v.pcOI, maxPain: v.maxPain,
        prem: v.flow ? (v.flow.callDollar || 0) + (v.flow.putDollar || 0) : null,
        net: v.flow ? v.flow.net : null, lean: v.flow ? v.flow.lean : null, unusual: v.flow ? v.flow.unusual : 0,
        gex: v.gex ? v.gex.total : null, flip: v.gex ? v.gex.flip : null,
        rv20: rvMap && rvMap[s] != null ? rvMap[s] : null,
        ivRv: rvMap && rvMap[s] && v.iv30 != null ? Math.round(v.iv30 / rvMap[s] * 100) / 100 : null,
        em: emMap && emMap[s] ? emMap[s] : null };
    });
  }

  var SORTS = {
    prem: function (r) { return r.prem; }, calls: function (r) { return r.net; }, puts: function (r) { return r.net == null ? null : -r.net; },
    move: function (r) { return r.movePct; }, iv: function (r) { return r.iv30; }, unusual: function (r) { return r.unusual; },
    gamma: function (r) { return r.gex == null || r.spot == null ? null : -r.gex; },
    rich: function (r) { return r.ivRv; }, cheap: function (r) { return r.ivRv == null ? null : -r.ivRv; }
  };
  // Biggest first; rows missing the value sink to the bottom.
  function sortBoard(rows, key) {
    var f = SORTS[key] || SORTS.prem;
    return rows.slice().sort(function (a, b) {
      var x = f(a), y = f(b);
      if (x == null && y == null) return a.sym < b.sym ? -1 : 1;
      if (x == null) return 1; if (y == null) return -1;
      return y - x;
    });
  }

  // Unusual contracts across every name, biggest premium first.
  function topUnusual(flow, n) {
    return ((flow && flow.unusualContracts) || []).slice().sort(function (a, b) { return (b.prem || 0) - (a.prem || 0); }).slice(0, n || 15);
  }

  // Reports from today on, soonest first, with the average size of past report-day moves.
  function earningsAhead(crush, nowMs, n) {
    var rows = crush && Array.isArray(crush.rows) ? crush.rows : [];
    var now = nowMs || Date.now();
    var today = new Date(now - 5 * 3600e3).toISOString().slice(0, 10);   // US Eastern date, roughly
    return rows.filter(function (r) { return r.date && r.date >= today; }).map(function (r) {
      var pm = (r.pastMoves || []).map(function (m) { return Math.abs(m.move); }).filter(function (x) { return isFinite(x); });
      return { sym: r.sym, date: r.date, timing: r.timing || '', impliedPct: num(r.impliedPct),
        avgPastPct: pm.length ? r2(pm.reduce(function (s, x) { return s + x; }, 0) / pm.length) : null, pastN: pm.length };
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.sym < b.sym ? -1 : 1; }).slice(0, n || 12);
  }

  // Expected-move record for one name from data/snap/em-grade.json: the open range(s), the summary and the newest graded rows.
  function emFor(em, sym, n) {
    if (!em) return null;
    var done = (em.done && em.done[sym]) || [];
    var sum = (em.summary && em.summary[sym]) || { n: 0, inside: 0, rate: null, avgUsed: null, ready: false };
    return { sym: sym, open: (em.pending || []).filter(function (p) { return p.sym === sym; }), summary: sum, minN: em.minN || 20,
      startedOn: em.startedOn || null, recent: done.slice(-(n || 5)).reverse() };
  }
  // "7 of 12" while the count is small, "64% of 30" once it is not.
  function emText(sum, minN) {
    if (!sum || !sum.n) return 'none graded yet';
    return sum.ready && sum.rate != null ? Math.round(sum.rate * 100) + '% of ' + sum.n : sum.inside + ' of ' + sum.n;
  }

  var api = { snapshot: snapshot, lines: lines, unusualFor: unusualFor, expiries: expiries, oiByStrike: oiByStrike, maxPain: maxPain,
    skew: skew, term: term, chainRows: chainRows, straddle: straddle, money: money, dteOf: dteOf, leanOf: leanOf,
    emFor: emFor, emText: emText, board: board, sortBoard: sortBoard, realizedVol: realizedVol, volRead: volRead, topUnusual: topUnusual, earningsAhead: earningsAhead };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ProOptions = api;
})();
