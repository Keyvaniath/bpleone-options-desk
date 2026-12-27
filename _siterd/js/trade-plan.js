/* Trade planner math for the Pro options view (12/22). Bought calls and puts only, so the most you can lose is what
   you pay. Prices come from the delayed chain snapshot; values before expiry are Black-Scholes estimates (no rate,
   no dividend) from the contract's own implied volatility. Paper planning only: nothing here places a trade.
   Works in the browser (window.TradePlan) and in Node for tests. */
(function () {
  var HOLIDAYS = ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26',
    '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25',
    '2027-12-24', '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25'];   // NYSE full closures 2026-2028 (checked against the site calendar by _test_closed_days.js)
  var HALF_DAYS = ['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24'];   // NYSE closes at 1:00 PM ET
  var YEAR_MS = 365 * 864e5;

  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function ncdf(x) {
    var t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
    return 0.5 * (1 + (x >= 0 ? y : -y));
  }
  // Black-Scholes value per share, no rate or dividend. At or past expiry it is the intrinsic value.
  function bs(S, K, T, iv, call) {
    if (!(T > 1e-7) || !(iv > 0)) return Math.max(0, call ? S - K : K - S);
    var v = iv * Math.sqrt(T), d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / v, d2 = d1 - v;
    return call ? S * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - S * ncdf(-d1);
  }

  // ---- dates (US/Eastern) ----
  function etParts(ms) {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
    var g = function (t) { return (p.filter(function (x) { return x.type === t; })[0] || {}).value; };
    return { date: g('year') + '-' + g('month') + '-' + g('day'), hm: (Number(g('hour')) % 24) * 100 + Number(g('minute')) };
  }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function isSession(d) { var w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6 && HOLIDAYS.indexOf(d) < 0; }
  function closeHm(d) { return HALF_DAYS.indexOf(d) >= 0 ? 1300 : 1600; }
  // The UTC time of an ET wall-clock time on a date (handles daylight time).
  function etToMs(d, hm) {
    var y = +d.slice(0, 4), m = +d.slice(5, 7) - 1, day = +d.slice(8, 10);
    var off = 17 - Math.floor(etParts(Date.UTC(y, m, day, 17, 0)).hm / 100);   // 5 in standard time, 4 in daylight time
    return Date.UTC(y, m, day, Math.floor(hm / 100) + off, hm % 100);
  }
  function closeMs(d) { return etToMs(d, closeHm(d)); }
  // Trading sessions you can still trade in, from now through the expiry day (today counts until its close).
  function sessionsLeft(exp, nowMs) {
    var e = etParts(nowMs), d = e.date, n = 0;
    if (!(isSession(d) && e.hm < closeHm(d))) d = addDays(d, 1);
    while (d <= exp) { if (isSession(d)) n++; d = addDays(d, 1); }
    return n;
  }
  function calDays(exp, nowMs) { return Math.max(0, Math.round((Date.parse(exp + 'T12:00:00Z') - Date.parse(etParts(nowMs).date + 'T12:00:00Z')) / 864e5)); }
  function yearsTo(exp, fromMs) { return Math.max(0, (closeMs(exp) - fromMs) / YEAR_MS); }
  // Sessions from today (or the next one) through the expiry, for the "check on" date picker.
  function sessionsUntil(exp, nowMs) {
    var e = etParts(nowMs), d = e.date, out = [];
    if (!(isSession(d) && e.hm < closeHm(d))) d = addDays(d, 1);
    while (d <= exp) { if (isSession(d)) out.push(d); d = addDays(d, 1); }
    return out;
  }
  function stillOpen(exp, nowMs) { return closeMs(exp) > nowMs; }

  // ---- quotes ----
  // The price you would pay: the ask when there is one, else the mid, else the last trade, and say which.
  function quoteFor(ch, exp, strike, type, nowMs) {
    var c = ((ch && ch.contracts) || []).filter(function (x) { return x.expiration === exp && x.strike === strike && x.type === type; })[0];
    if (!c) return null;
    var q = { bid: c.bid, ask: c.ask, last: c.last, mid: c.mid, iv: c.iv, oi: c.oi || 0, volume: c.volume || 0, flags: [] };
    if (c.ask > 0) { q.price = c.ask; q.basis = 'ask'; }
    else if (c.bid > 0 && c.mid > 0) { q.price = c.mid; q.basis = 'mid'; q.flags.push('No ask in the snapshot, so this uses the mid. You would likely pay more.'); }
    else if (c.last > 0) { q.price = c.last; q.basis = 'last'; q.flags.push('No bid or ask in the snapshot, so this uses the last trade, which may be old.'); }
    else { q.price = null; q.basis = null; q.flags.push('No price for this contract in the snapshot. Nothing is estimated in its place.'); }
    if (c.bid > 0 && c.ask > 0) {
      q.spread = c.ask - c.bid; q.spreadPct = q.spread / ((c.ask + c.bid) / 2) * 100;
      if (q.spreadPct > 10 && q.spread > 0.05) q.flags.push('Wide spread: $' + q.spread.toFixed(2) + ' between bid and ask (' + Math.round(q.spreadPct) + '% of the mid), so selling back costs extra.');
    }
    if (q.oi < 100 || q.volume < 10) q.flags.push('Thin contract: ' + q.oi + ' open interest and ' + q.volume + ' traded today, so fills can be poor.');
    var age = ch && ch.updatedAt ? (nowMs - ch.updatedAt) / 60000 : null;
    var e = etParts(nowMs);
    if (age != null && isSession(e.date) && e.hm >= 945 && e.hm < closeHm(e.date) && age > 30) q.flags.push('The chain snapshot is ' + Math.round(age) + ' minutes old, so these prices may have moved.');
    if (!(q.iv > 0)) q.flags.push('No implied volatility for this contract, so values before expiry cannot be estimated.');
    return q;
  }

  // At-the-money row for one expiry: priced move (straddle mid) and daily time decay per contract.
  function atm(ch, exp, spot) {
    var ks = {};
    ((ch && ch.contracts) || []).forEach(function (c) { if (c.expiration === exp) (ks[c.strike] = ks[c.strike] || {})[c.type] = c; });
    var best = null;
    Object.keys(ks).forEach(function (k) { k = +k; if (ks[k].call && ks[k].put && (best == null || Math.abs(k - spot) < Math.abs(best - spot))) best = k; });
    if (best == null) return null;
    var c = ks[best].call, p = ks[best].put;
    return { k: best, call: c, put: p, move: c.mid > 0 && p.mid > 0 ? c.mid + p.mid : null, iv: c.iv > 0 && p.iv > 0 ? (c.iv + p.iv) / 2 : (c.iv || p.iv || null) };
  }
  function decayPerDay(S, K, iv, exp, nowMs, call) {
    var T = yearsTo(exp, nowMs); if (!(iv > 0) || !(T > 0)) return null;
    var T1 = Math.max(0, T - 1 / 365);
    return (bs(S, K, T, iv, call) - bs(S, K, T1, iv, call)) * 100;
  }

  // Expiry table: days left, priced move, decay, and whether it leaves room for the planned hold.
  function expiryRows(ch, spot, holdDays, nowMs, maxDays) {
    var out = [];
    ((ch && ch.expirations) || []).forEach(function (exp) {
      if (!stillOpen(exp, nowMs)) return;
      var cd = calDays(exp, nowMs); if (cd > (maxDays || 70)) return;
      var a = atm(ch, exp, spot), td = sessionsLeft(exp, nowMs);
      var dec = a && a.iv ? decayPerDay(spot, a.k, a.iv, exp, nowMs, true) : null;
      var spare = td - (holdDays || 0);
      out.push({ exp: exp, calDays: cd, tradingDays: td, halfDay: HALF_DAYS.indexOf(exp) >= 0, today: exp === etParts(nowMs).date,
        movePct: a && a.move ? r2(a.move / spot * 100) : null, moveDollars: a && a.move ? r2(a.move) : null,
        decayUsd: dec == null ? null : Math.round(dec), atmCallAsk: a && a.call ? (a.call.ask || a.call.mid) : null, atmPutAsk: a && a.put ? (a.put.ask || a.put.mid) : null,
        fit: holdDays ? (spare >= 3 ? 'room' : spare >= 1 ? 'tight' : spare === 0 ? 'exact' : 'short') : null, spare: spare });
    });
    return out;
  }
  function fitWords(row, holdDays) {
    if (!holdDays) return '';
    if (row.fit === 'short') return 'Ends before your ' + holdDays + '-day hold is over';
    if (row.fit === 'exact') return 'Ends on the last day of your ' + holdDays + '-day hold: no days to spare, and time decay is fastest at the end';
    if (row.fit === 'tight') return 'Only ' + row.spare + ' trading day' + (row.spare === 1 ? '' : 's') + ' to spare: time decay is fastest at the end';
    return row.spare + ' trading days to spare';
  }

  // One planned trade. q = quoteFor(...). evalMs = when to value it before expiry.
  function evaluate(o) {
    var call = o.type === 'call', n = Math.max(1, Math.round(o.contracts || 1)), prem = o.premium, K = o.strike;
    if (!(prem > 0)) return null;
    var cost = prem * 100 * n, be = call ? K + prem : K - prem;
    var res = { cost: Math.round(cost), maxLoss: Math.round(cost), breakeven: r2(be), bePct: r2((be / o.spot - 1) * 100), contracts: n };
    var iv = o.iv > 0 ? o.iv * (1 - (o.ivDrop || 0)) : null;
    var Tev = o.evalMs != null ? yearsTo(o.exp, o.evalMs) : 0;
    res.atExpiry = function (S) { return Math.round((Math.max(0, call ? S - K : K - S) - prem) * 100 * n); };
    res.atDate = iv ? function (S) { return Math.round((bs(S, K, Tev, iv, call) - prem) * 100 * n); } : null;
    // Chance of finishing past break-even, as the option's own implied volatility prices it (lognormal, no drift).
    var T = yearsTo(o.exp, o.nowMs);
    if (o.iv > 0 && T > 0) {
      var v = o.iv * Math.sqrt(T), d2 = (Math.log(o.spot / be) - 0.5 * o.iv * o.iv * T) / v;
      res.chanceBE = Math.round((call ? ncdf(d2) : ncdf(-d2)) * 100);
    } else res.chanceBE = null;
    return res;
  }
  // Price grid around the spot for the chart and table.
  function grid(spot, movePct, n) {
    var span = Math.max(3, Math.min(25, (movePct || 4) * 2.5)) / 100, pts = [], m = n || 41;
    for (var i = 0; i < m; i++) pts.push(r2(spot * (1 - span + 2 * span * i / (m - 1))));
    return pts;
  }

  var api = { bs: bs, ncdf: ncdf, quoteFor: quoteFor, atm: atm, expiryRows: expiryRows, fitWords: fitWords, evaluate: evaluate, grid: grid,
    decayPerDay: decayPerDay, sessionsLeft: sessionsLeft, sessionsUntil: sessionsUntil, calDays: calDays, closeMs: closeMs, etToMs: etToMs, stillOpen: stillOpen, isSession: isSession, HALF_DAYS: HALF_DAYS, yearsTo: yearsTo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.TradePlan = api;
})();
