/* Daily Chart Pick: one plain instruction per name (12/22).
   Turns the published pick file (data/snap/ta-pick.json), the name's daily bars (data/snap/ta/SYM.json), the
   premarket quote and today's opening price into ONE call at the top of the card, with numbered steps.
   Rules it follows (same as _ta_pick.js, the grader):
   - A pick comes from one day's close and is entered at the next session's open.
   - Stop and target are prices of the stock itself (not the option), measured in ATRs from the actual open.
   - Out at the close of the last allowed day at the latest.
   - While a pick is open, a new signal is not a new trade.
   Premarket check (not back-tested, its own paper record): before the open on an entry day, if the premarket price is
   more than PM_MAX_GAP_ATR ATRs from the signal close, the play is skipped; otherwise it is kept. Premarket never
   creates a trade. It is information on top of the rule and never changes the after-close paper record.
   Paper only; this never places a trade. */
(function () {
  var PM_MAX_GAP_ATR = 0.5;      // skip the play when premarket has already moved more than this
  var PM_FRESH_MS = 20 * 60e3;   // a premarket price older than this is stale
  var HOLIDAYS = ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26',
    '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25',
    '2027-12-24', '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25'];   // NYSE full closures 2026-2028 (checked against the site calendar by _test_closed_days.js)
  var HALF_DAYS = ['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24'];   // NYSE closes at 1:00 PM ET

  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function et(ms) {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }).formatToParts(new Date(ms));
    var g = function (t) { return (p.filter(function (x) { return x.type === t; })[0] || {}).value; };
    return { date: g('year') + '-' + g('month') + '-' + g('day'), hm: (Number(g('hour')) % 24) * 100 + Number(g('minute')), dow: g('weekday') };
  }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function isSession(d) { var w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6 && HOLIDAYS.indexOf(d) < 0; }
  function nextSession(d) { var x = addDays(d, 1); while (!isSession(x)) x = addDays(x, 1); return x; }
  function nthSession(d0, n) { var x = d0; for (var i = 1; i < n; i++) x = nextSession(x); return x; }   // n=1 -> d0
  function sessionsBetween(a, b) { if (b < a) return 0; var n = 1, x = a; while (x < b) { x = nextSession(x); n++; } return x === b ? n : n - 1; }

  // Market phase now: 'pre' (before 9:30 ET on a session day), 'open', 'after' (from 4 PM), 'closed' (no session today).
  function phase(nowMs) {
    var e = et(nowMs);
    if (!isSession(e.date)) return { phase: 'closed', today: e.date, hm: e.hm };
    var close = HALF_DAYS.indexOf(e.date) >= 0 ? 1300 : 1600;
    return { phase: e.hm < 930 ? 'pre' : e.hm < close ? 'open' : 'after', today: e.date, hm: e.hm };
  }

  // Premarket quote -> usable price or why not.
  function pmQuote(q, nowMs) {
    if (!q || !(q.ext > 0)) return { ok: false, why: 'no premarket price came back' };
    if (q.session !== 'pre') return { ok: false, why: 'it is not premarket hours (4:00 to 9:30 AM ET)', session: q.session };
    if (!q.extTs || nowMs - q.extTs > PM_FRESH_MS) return { ok: false, why: 'the last premarket trade is more than 20 minutes old', ts: q.extTs };
    return { ok: true, price: q.ext, ts: q.extTs };
  }

  // Premarket check for an entry: keep or skip.
  function pmCheck(side, close, atr, pmPrice) {
    if (!(pmPrice > 0) || !(close > 0) || !(atr > 0)) return null;
    var gap = pmPrice - close, gapAtr = gap / atr, gapPct = gap / close * 100;
    var dirWord = gap >= 0 ? 'up' : 'down';
    var favours = side === 'call' ? gap > 0 : gap < 0;
    if (Math.abs(gapAtr) > PM_MAX_GAP_ATR) {
      return { action: 'skip', gapPct: r2(gapPct), gapAtr: r2(gapAtr),
        why: 'Premarket is ' + dirWord + ' ' + Math.abs(r2(gapPct)) + '% (' + Math.abs(r2(gapAtr)) + ' ATR) from the close, more than the ' + PM_MAX_GAP_ATR + ' ATR limit. '
          + (favours ? 'A good part of the move the pick wanted already happened before the open, so the play is skipped.' : 'It already moved against the pick before the open, so the play is skipped.') };
    }
    return { action: 'keep', gapPct: r2(gapPct), gapAtr: r2(gapAtr),
      why: 'Premarket is ' + dirWord + ' ' + Math.abs(r2(gapPct)) + '% (' + Math.abs(r2(gapAtr)) + ' ATR) from the close, inside the ' + PM_MAX_GAP_ATR + ' ATR limit, so the play stands.' };
  }

  function levelsFrom(side, base, atr, cfg) {
    if (!(base > 0) || cfg.stopAtr == null) return { stop: null, target: null };
    var call = side === 'call';
    return { stop: r2(call ? base - cfg.stopAtr * atr : base + cfg.stopAtr * atr), target: r2(call ? base + cfg.targetAtr * atr : base - cfg.targetAtr * atr) };
  }

  function wordsFor(side, sym) {
    return side === 'call'
      ? { kind: 'call', gains: 'gains when ' + sym + ' rises', lossDir: 'falls to', winDir: 'rises to', bet: 'a bet that ' + sym + ' rises' }
      : { kind: 'put', gains: 'gains when ' + sym + ' falls', lossDir: 'rises to', winDir: 'falls to', bet: 'a bet that ' + sym + ' falls' };
  }

  /* The call for one name.
     st: ta-pick.json · sym · bars: daily bars from ta/SYM.json · live: { pm: premarket quote, open: today's opening price,
     last: latest price, lastTs } · nowMs. Returns { kind, headline, lines[], steps[], note, pm } where kind is one of
     'enter', 'hold', 'out', 'skip', 'none', 'wait'. */
  function plan(st, sym, bars, live, nowMs) {
    live = live || {};
    var ph = phase(nowMs);
    var cfg = (st && st.plan && st.plan[sym]) || {};
    var latest = st && st.latest ? st.latest[sym] : null;
    var open = ((st && st.picks) || []).filter(function (p) { return p.sym === sym && p.status === 'open'; })[0] || null;
    var pmq = pmQuote(live.pm, nowMs);
    var out = { sym: sym, phase: ph.phase, today: ph.today, lines: [], steps: [], note: null, pm: pmq, pmCall: null };

    if (!open) {
      out.kind = 'none';
      out.headline = 'No trade for ' + sym;
      if (latest && latest.side === 'none') out.lines.push('The ' + sym + ' rule found no setup at the ' + latest.day + ' close, so there is nothing to buy. Check again after the next close.');
      else out.lines.push('No pick is open for ' + sym + '.');
      return out;
    }

    var w = wordsFor(open.side, sym);
    var entryDay = nextSession(open.day);
    var lastDay = nthSession(entryDay, cfg.maxHold || 1);
    var same = latest && latest.day === open.day;
    var strikeEst = same ? latest.strike : null, expiry = same && latest.expiry ? latest.expiry : expiryFor(entryDay, cfg), prem = same ? latest.estPremium : null;
    var sincePos = (bars || []).filter(function (b) { return b.d >= entryDay; });
    var started = sincePos.length > 0 || (ph.today === entryDay && ph.phase !== 'pre' && ph.phase !== 'closed') || ph.today > entryDay;
    var actualOpen = sincePos.length ? sincePos[0].o : (ph.today === entryDay && live.open > 0 ? live.open : null);

    if (!started || (ph.today === entryDay && !actualOpen)) {
      // Entry day, before the open (or right after, before the opening price is in).
      var pre = ph.today === entryDay && ph.phase === 'pre';
      var check = pre && pmq.ok ? pmCheck(open.side, open.closeAtSignal, open.atr, pmq.price) : null;
      out.pmCall = check;
      if (check && check.action === 'skip') {
        out.kind = 'skip';
        out.headline = 'Skip today\u2019s ' + sym + ' ' + w.kind;
        out.lines.push(check.why);
        out.lines.push('The after-close rule still logs this pick on paper, so the record stays comparable with its back-test. The premarket check keeps its own record.');
        return out;
      }
      var base = check ? pmq.price : open.closeAtSignal;
      var lv = levelsFrom(open.side, base, open.atr, cfg);
      out.kind = 'enter';
      out.headline = 'Buy a ' + sym + ' ' + w.kind + ' at the ' + (entryDay === ph.today ? 'open' : shortDay(entryDay) + ' open');
      out.lines.push('A ' + w.kind + ' ' + w.gains + '. This is ' + w.bet + ' over the next ' + (cfg.maxHold || 1) + ' trading day' + ((cfg.maxHold || 1) === 1 ? '' : 's') + '.');
      if (check) out.lines.push(check.why);
      else if (pre) out.lines.push('Premarket check: no usable premarket price yet (' + pmq.why + '), so the plan uses the last close.');
      else if (ph.today === entryDay) out.lines.push('The opening price is not in yet. The levels below are estimates until it is.');
      else out.lines.push('Premarket is read on ' + shortDay(entryDay) + ' morning, from 4:00 AM ET. It can skip the play if ' + sym + ' moves more than ' + PM_MAX_GAP_ATR + ' ATR overnight.');
      out.steps = entrySteps(sym, w, open, cfg, strikeEst, expiry, prem, lv, base === open.closeAtSignal ? 'the last close' : 'the premarket price', lastDay, false);
      out.trade = { side: open.side, strike: strikeEst || Math.round(base), expiry: expiry, lastDay: lastDay, stop: lv.stop, target: lv.target, signalDay: open.day, inTrade: false, base: base, basis: base === open.closeAtSignal ? 'the last close' : 'the premarket price', atr: open.atr, stopAtr: cfg.stopAtr, targetAtr: cfg.targetAtr };
      return out;
    }

    // In the trade.
    var ost = window_or_global().PickOpen ? window_or_global().PickOpen.openStatus(open, bars, cfg) : null;
    var lvO = levelsFrom(open.side, actualOpen, open.atr, cfg);
    var dayRef = ph.phase === 'open' || ph.phase === 'pre' ? ph.today : nextSession(ph.today);
    var dayN = Math.max(1, Math.min(sessionsBetween(entryDay, dayRef), cfg.maxHold || 1));   // pre-open / closed: the session coming up
    var hit = ost && ost.hit;
    var last = live.last > 0 && ph.phase === 'open' ? live.last : null;
    // Today's touches count like the grader's: a stop or target touched at any point today stays touched.
    var hi = ph.phase === 'open' ? Math.max(live.high || 0, last || 0) : 0;
    var lo = ph.phase === 'open' ? Math.min(live.low > 0 ? live.low : Infinity, last != null ? last : Infinity) : Infinity;
    if (!hit && lvO.stop != null && (hi > 0 || lo < Infinity)) {
      if (open.side === 'call' ? lo <= lvO.stop : hi >= lvO.stop) hit = 'stop';
      else if (open.side === 'call' ? hi >= lvO.target : lo <= lvO.target) hit = 'target';
    }
    out.status = liveStatus(open, sym, cfg, ph, lvO, lastDay, hit, live, nowMs);
    var pastLast = ph.today > lastDay || (ph.today === lastDay && ph.phase === 'after');
    if (hit || pastLast) {
      // done: true so the planner does not start from a finished pick; the phone alerts still need its levels.
      out.trade = { side: open.side, strike: open.strike || Math.round(actualOpen), expiry: expiry, lastDay: lastDay, stop: lvO.stop, target: lvO.target, signalDay: open.day, inTrade: true, entry: actualOpen, base: actualOpen, basis: 'the actual open', atr: open.atr, stopAtr: cfg.stopAtr, targetAtr: cfg.targetAtr, done: true, hit: hit || null };
      out.kind = 'out';
      out.headline = 'The ' + sym + ' ' + w.kind + ' from the ' + shortDay(open.day) + ' signal is done';
      out.lines.push(hit === 'stop' ? sym + ' reached the stop (' + lvO.stop + '), so the plan was to sell at a loss.'
        : hit === 'target' ? sym + ' reached the target (' + lvO.target + '), so the plan was to sell for the win.'
          : 'Its last day (' + shortDay(lastDay) + ') has closed, so the plan was to sell by that close.');
      out.lines.push('The paper record grades it after the close. Nothing new to buy unless a new pick shows up after a close.');
      return out;
    }
    out.kind = 'hold';
    var boughtToday = ph.today === entryDay && ph.phase === 'open';
    out.headline = boughtToday
      ? 'The plan bought the ' + sym + ' ' + w.kind + ' at today\u2019s open. Now hold it'
      : 'Nothing new to buy. Hold the ' + sym + ' ' + w.kind + ' from the ' + shortDay(open.day) + ' signal';
    if (boughtToday) out.lines.push('If you missed the open, the plan does not chase it: the paper trade is priced at the opening price.');
    var dayWord = ph.phase === 'open' || ph.phase === 'pre' ? 'Today is day ' + dayN : 'The next session (' + shortDay(dayRef) + ') is day ' + dayN;
    out.lines.push(dayWord + ' of ' + (cfg.maxHold || 1) + '. It went in at the ' + shortDay(entryDay) + ' open, ' + n2(actualOpen) + '. Last day to be out: ' + closeWord(lastDay) + '.');
    if (last != null) out.lines.push(sym + ' is at ' + n2(last) + ' now (delayed), ' + (open.side === 'call' ? (last >= actualOpen ? 'above' : 'below') : (last <= actualOpen ? 'below' : 'above')) + ' the entry: ' + ((open.side === 'call') === (last >= actualOpen) ? 'going its way.' : 'going against it.'));
    if ((ph.phase === 'pre') && pmq.ok && lvO.stop != null) {
      var p = pmq.price;
      var pastStop = open.side === 'call' ? p <= lvO.stop : p >= lvO.stop, pastTgt = open.side === 'call' ? p >= lvO.target : p <= lvO.target;
      out.lines.push('Premarket ' + n2(p) + (pastStop ? ': already past the stop, so the plan would sell at the open.' : pastTgt ? ': already past the target, so the plan would take the win at the open.' : ': between the stop and the target, so nothing changes.'));
    }
    if (latest && latest.day > open.day && latest.side !== 'none') out.note = 'The ' + shortDay(latest.day) + ' close gave another ' + latest.side + ' signal. It is NOT a new trade: the rule holds one ' + sym + ' pick at a time, so it is shown for reading only and not added to the record.';
    out.steps = entrySteps(sym, w, open, cfg, open.strike || Math.round(actualOpen), expiry, prem, lvO, 'the actual open', lastDay, true);
    out.trade = { side: open.side, strike: open.strike || Math.round(actualOpen), expiry: expiry, lastDay: lastDay, stop: lvO.stop, target: lvO.target, signalDay: open.day, inTrade: true, entry: actualOpen, base: actualOpen, basis: 'the actual open', atr: open.atr, stopAtr: cfg.stopAtr, targetAtr: cfg.targetAtr };
    return out;
  }


  /* The live sell signal while the market is open, for a pick that is in the trade.
     hold · sell_stop · sell_target · sell_today · unknown (no fresh price) · closed (market not open). */
  var STALE_MS = 20 * 60e3;      // delayed feed: older than this is stale
  var RT_STALE_MS = 90e3;        // private live feed: no new trade for 90 seconds is a stall
  function liveStatus(open, sym, cfg, ph, lv, lastDay, hit, live, nowMs) {
    var st = { stop: lv.stop, target: lv.target, price: live.last > 0 ? live.last : null, priceTs: live.lastTs || null, side: open.side, realtime: !!live.realtime };
    st.ageMin = st.priceTs ? Math.max(0, Math.round((nowMs - st.priceTs) / 60000)) : null;
    st.ageSec = st.priceTs ? Math.max(0, Math.round((nowMs - st.priceTs) / 1000)) : null;
    var closeAt = HALF_DAYS.indexOf(ph.today) >= 0 ? '1:00 PM ET' : '4:00 PM ET';
    if (ph.phase !== 'open') { st.state = 'closed'; st.label = 'Market closed'; st.say = 'The live sell signal runs from 9:30 AM ET while the market is open.'; return st; }
    if (hit === 'stop') { st.state = 'sell_stop'; st.label = 'SELL NOW: stop hit'; st.say = sym + ' reached the stop (' + n2(lv.stop) + ') today. The rule sells at a loss here, and it stays a sell even if the price comes back.'; return st; }
    if (hit === 'target') { st.state = 'sell_target'; st.label = 'SELL NOW: target hit'; st.say = sym + ' reached the target (' + n2(lv.target) + ') today. The rule takes the win here, and it stays a sell even if the price comes back.'; return st; }
    if (st.realtime && st.priceTs && nowMs - st.priceTs > RT_STALE_MS) { st.state = 'unknown'; st.stale = true; st.label = 'CAN\u2019T TELL: live feed stalled'; st.say = 'The live ' + sym + ' price has not updated for ' + st.ageSec + ' seconds, so the page will not say hold or sell on it. Check ' + sym + ' on your broker against the levels below.'; return st; }
    if (!st.price || !st.priceTs || nowMs - st.priceTs > STALE_MS) { st.state = 'unknown'; st.label = 'CAN\u2019T TELL right now'; st.say = 'No fresh ' + sym + ' price (none newer than 20 minutes), so the page cannot say hold or sell. Check ' + sym + ' on your broker against the levels below.'; return st; }
    if (ph.today >= lastDay) { st.state = 'sell_today'; st.label = 'SELL TODAY, before ' + closeAt; st.say = 'Today is the last day for this pick. If neither level is hit, the rule sells before the ' + closeAt + ' close.'; }
    else { st.state = 'hold'; st.label = 'HOLD'; st.say = 'Neither level is hit. Keep holding and watch the two prices below.'; }
    if (lv.stop != null) {
      st.toStop = Math.abs(lv.stop - st.price); st.toTarget = Math.abs(lv.target - st.price);
      st.toStopPct = st.toStop / st.price * 100; st.toTargetPct = st.toTarget / st.price * 100;
    }
    return st;
  }

  // Owner only: one call for the real-time IEX prices (SPY and QQQ) through the worker's private route.
  // Answers { ok, quotes: { SYM: { last, ts, dayHigh, dayLow, open } }, status } or { ok: false, status }.
  function fetchPrivate(worker, key, timeoutMs) {
    var c = new AbortController(); setTimeout(function () { c.abort(); }, timeoutMs || 4000);
    return fetch(worker + '/brain/live-private', { cache: 'no-store', signal: c.signal, headers: { Authorization: 'Bearer ' + key } })
      .then(function (r) { return r.ok ? r.json().then(function (j) { j.status = r.status; return j; }) : { ok: false, status: r.status }; })
      .catch(function () { return { ok: false, status: 0 }; });
  }

  // Free live inputs for the page: premarket, today's bar (open, high, low) and the delayed last price.
  function fetchLive(worker, syms, privateKey) {
    var to = function (ms) { var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; };
    var wj = function (path) { return fetch(worker + path, { cache: 'no-store', signal: to(9000) }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    var list = syms.join(',');
    // Owner only: real-time IEX prices through the worker's private route, when its access key is saved in this browser.
    var priv = privateKey ? fetch(worker + '/brain/live-private', { cache: 'no-store', signal: to(9000), headers: { Authorization: 'Bearer ' + privateKey } })
      .then(function (r) { return r.ok ? r.json() : { ok: false, status: r.status }; }).catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([wj('/brain/premarket?syms=' + list), wj('/brain/bars?syms=' + list + '&days=2'), wj('/brain/quotes?syms=' + list), priv]).then(function (r) {
      var pm = r[0], bars = r[1], q = r[2], now = Date.now(), today = et(now).date, out = { ok: !!(pm || bars || q) };
      var pv = r[3] && r[3].ok && r[3].quotes ? r[3].quotes : null;
      out.private = r[3] ? (pv ? 'on' : 'failed') : 'off';
      syms.forEach(function (sym) {
        var L = { pm: pm && pm.quotes ? pm.quotes[sym] : null };
        var tb = ((bars && bars.bars && bars.bars[sym]) || []).filter(function (b) { return b && b.ts && et(b.ts).date === today && b.o > 0; })[0];
        if (tb) { L.open = tb.o; L.openTs = tb.ts; if (tb.h > 0) L.high = tb.h; if (tb.l > 0) L.low = tb.l; }
        var qq = q && q.quotes ? q.quotes[sym] : null;
        if (qq && qq.last > 0 && qq.ts && et(qq.ts).date === today) {
          L.last = qq.last; L.lastTs = qq.ts;
          if (qq.dayHigh > 0) L.high = Math.max(L.high || 0, qq.dayHigh);
          if (qq.dayLow > 0) L.low = L.low > 0 ? Math.min(L.low, qq.dayLow) : qq.dayLow;
        }
        var pq = pv ? pv[sym] : null;
        if (pq && pq.last > 0 && pq.ts && et(pq.ts).date === today) {
          L.last = pq.last; L.lastTs = pq.ts; L.realtime = true;
          if (pq.dayHigh > 0) L.high = Math.max(L.high || 0, pq.dayHigh);
          if (pq.dayLow > 0) L.low = L.low > 0 ? Math.min(L.low, pq.dayLow) : pq.dayLow;
          if (!L.open && pq.open > 0) L.open = pq.open;
        }
        out[sym] = L;
      });
      return out;
    });
  }

  // Same as _ta_pick.js expiryFor: about dteCal calendar days after the entry session, moved back off a weekend.
  function expiryFor(entryDay, cfg) { var e = addDays(entryDay, cfg.dteCal || 7); while (!isSession(e)) e = addDays(e, -1); return e; }
  function window_or_global() { return typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : {})); }   // globalThis: the Worker's phone alerts
  function n2(x) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(2); }
  function closeWord(d) { return 'the ' + shortDay(d) + ' close' + (HALF_DAYS.indexOf(d) >= 0 ? ' (an early close, 1:00 PM ET)' : ''); }
  function shortDay(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }

  function entrySteps(sym, w, open, cfg, strike, expiry, prem, lv, basis, lastDay, inTrade) {
    var s = [];
    s.push({ k: 'Contract', v: sym + ' ' + (strike ? strike + ' ' : '') + w.kind + (expiry ? ', expiring ' + shortDay(expiry) : ', about a week out') + ': the strike nearest the price.' });
    s.push({ k: inTrade ? 'Entered' : 'When to buy', v: inTrade ? 'At the open, as the plan says.' : 'At the market open (9:30 AM ET). Not before: premarket fills are thin and wide.' });
    if (prem != null) s.push({ k: 'Cost', v: 'About $' + Math.round(prem * 100) + ' per contract ($' + n2(prem) + ' a share \u00d7 100), estimated from the close. The most you can lose is what you pay.' });
    if (lv.stop != null) {
      s.push({ k: 'Sell for a loss if', v: sym + ' ' + w.lossDir + ' ' + n2(lv.stop) + ' (the stop).' });
      s.push({ k: 'Sell for the win if', v: sym + ' ' + w.winDir + ' ' + n2(lv.target) + ' (the target).' });
    }
    s.push({ k: 'Last day to be out', v: closeWord(lastDay).replace(/^the/, 'The') + (lv.stop != null ? ', if neither level is hit first.' : '.') });
    if (lv.stop != null) s.push({ k: 'About the levels', v: 'They are ' + sym + '\u2019s own price, not the option\u2019s price, set ' + cfg.stopAtr + ' and ' + cfg.targetAtr + ' ATR (' + n2(open.atr) + ') from ' + basis + '.' + (basis === 'the actual open' ? ' The opening price comes from the desk\u2019s delayed feed (up to about 15 minutes).' : ' They move to the actual open once it is in.') });
    return s;
  }

  var api = { plan: plan, pmCheck: pmCheck, pmQuote: pmQuote, phase: phase, nextSession: nextSession, nthSession: nthSession, isSession: isSession,
    levelsFrom: levelsFrom, et: et, expiryFor: expiryFor, liveStatus: liveStatus, fetchLive: fetchLive, STALE_MS: STALE_MS, RT_STALE_MS: RT_STALE_MS, fetchPrivate: fetchPrivate, PM_MAX_GAP_ATR: PM_MAX_GAP_ATR, PM_FRESH_MS: PM_FRESH_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PickPlan = api;
})();
