/* Pro play card (12/22). One play a beginner can follow for the picked name, at the top of the Pro view:
   either "No trade, wait" with the exact next closes that would change it, or one contract with when to get in,
   where to get out if it goes wrong, where to take the win and the last day to hold.
   SPY and QQQ: the Daily Chart Pick (js/pick-plan.js), so this card never disagrees with the Pick page.
   Every other name: the four-check rule worked out after each close (_play.js, read.play in data/snap/ta/SYM.json).
   That rule is NOT back-tested; the card says so. Contracts too thin to fill well are never the play.
   Paper only: this page never places a trade. Works in the browser (window.PlayCard) and in Node for tests. */
(function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f2(x) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(2); }
  function usd0(x) { return x == null || !isFinite(x) ? '—' : '$' + Math.round(x).toLocaleString('en-US'); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function T() { return g.TradePlan; } function PP() { return g.PickPlan; }
  function an(sym) { return /^[AEFHILMNORSX]/.test(sym) ? 'an ' : 'a '; }   // said letter by letter: an SPY, an MSFT, a QQQ

  var HOLD = 5, STOP_ATR = 1, TARGET_ATR = 1.5;
  var LIQ = { minOI: 100, minActivity: 300, maxSpreadPct: 10, okSpread: 0.05 };
  var CHECK_UP = ['Close above the 200-day average', 'Close above the 20-day average', 'RSI(14) between 50 and 70', 'MACD above its signal line'];
  var CHECK_DN = ['Close below the 200-day average', 'Close below the 20-day average', 'RSI(14) between 30 and 50', 'MACD below its signal line'];
  var RULE_NAME = { rsi2_pullback: 'SPY\u2019s Pick rule (an RSI(2) pullback inside the 200-day trend)', macd_cross: 'QQQ\u2019s Pick rule (a MACD cross above the 50-day average)', four_checks: 'the four checks' };

  // A liquid contract on this side: expiry with at least 2 trading days to spare after the last hold day (45 days at most),
  // strike among the 3 nearest the price, open interest 100+, open interest plus volume 300+, spread 10% of the mid or $0.05.
  function pickContract(ch, side, spot, lastDay, nowMs) {
    var t = T(); if (!ch || !t || !(spot > 0)) return { contract: null, tried: 0 };
    var left = t.sessionsLeft(lastDay, nowMs);
    var exps = (ch.expirations || []).filter(function (e) { return t.stillOpen(e, nowMs) && e > lastDay && t.sessionsLeft(e, nowMs) - left >= 2 && t.calDays(e, nowMs) <= 45; }).slice(0, 3);
    var tried = 0, why = [];
    for (var i = 0; i < exps.length; i++) {
      var ks = (ch.contracts || []).filter(function (c) { return c.expiration === exps[i] && c.type === side; }).map(function (c) { return c.strike; })
        .sort(function (a, b) { return Math.abs(a - spot) - Math.abs(b - spot); }).slice(0, 3);
      for (var j = 0; j < ks.length; j++) {
        tried++;
        var q = t.quoteFor(ch, exps[i], ks[j], side, nowMs);
        if (!q) continue;
        var spreadOk = q.bid > 0 && q.ask > 0 && (q.spreadPct <= LIQ.maxSpreadPct || q.spread <= LIQ.okSpread);
        var ok = q.price > 0 && q.basis === 'ask' && spreadOk && q.oi >= LIQ.minOI && (q.oi + q.volume) >= LIQ.minActivity && q.iv > 0;
        if (ok) return { contract: { side: side, strike: ks[j], exp: exps[i], ask: q.ask, bid: q.bid, oi: q.oi, volume: q.volume, spread: q.spread, spreadPct: q.spreadPct, iv: q.iv, nearest: j === 0 }, tried: tried };
        why.push('$' + ks[j] + ' ' + day(exps[i]) + ': ' + (!spreadOk ? 'spread too wide' : q.oi < LIQ.minOI ? 'only ' + q.oi + ' open' : 'little trading'));
      }
    }
    return { contract: null, tried: tried, why: why.slice(0, 3), noExpiry: !exps.length };
  }
  function quoteOf(ch, side, strike, exp, nowMs) { var t = T(); return t && ch ? t.quoteFor(ch, exp, strike, side, nowMs) : null; }

  function rangeText(r) {
    if (!r) return null;
    if (r.lo != null && r.hi != null) return 'between $' + f2(r.lo) + ' and $' + f2(r.hi);
    if (r.lo != null) return 'above $' + f2(r.lo);
    if (r.hi != null) return 'below $' + f2(r.hi);
    return null;
  }

  // Build the card's content. ta = data/snap/ta/SYM.json, ch = expanded chain, pick = PickPlan.plan(...) for SPY/QQQ,
  // rec = data/snap/play-record.json, spot = latest price.
  function model(sym, ta, ch, pick, rec, spot, nowMs, bt, er, pq) {
    var pp = PP(), t = T();
    var pl = ta && ta.read && ta.read.play;
    var m = { _er: er || null, _pq: pq || null, sym: sym, kind: 'wait', tested: !!(pl && pl.tested), rule: pl ? pl.rule : (sym === 'SPY' ? 'rsi2_pullback' : sym === 'QQQ' ? 'macd_cross' : 'four_checks'), why: [], record: null };
    m.ruleName = RULE_NAME[m.rule] || 'the rule';
    var today = pp ? pp.et(nowMs).date : new Date(nowMs).toISOString().slice(0, 10);
    var readDay = (pl && pl.day) || (ta && ta.read && ta.read.day) || null;
    m.readDay = readDay;
    m.nextClose = readDay && pp ? pp.nextSession(readDay) : null;
    if (bt && bt.pooled && m.rule === 'four_checks') m.bt = { n: bt.names ? Object.keys(bt.names).filter(function (k) { return k !== 'SPY' && k !== 'QQQ'; }).length : null, pooled: bt.pooled.late, mine: bt.names && bt.names[sym] ? bt.names[sym].late : null, early: bt.pooled.early, split: bt.split, random: bt.random && bt.random.late && bt.random.late.plays ? bt.random.late : null };
    if (rec && rec.summary) m.record = { all: rec.summary.all, mine: rec.summary.bySym && rec.summary.bySym[sym] || null, startedOn: rec.startedOn };

    // ---- SPY and QQQ: the Daily Chart Pick, word for word ----
    if (sym === 'SPY' || sym === 'QQQ') {
      m.tested = true; m.pickPage = true;
      var tr = pick && pick.trade && !pick.trade.done ? pick.trade : null;
      if (pick && (pick.kind === 'hold' || pick.kind === 'enter') && tr) {
        m.kind = pick.kind === 'hold' ? 'hold' : 'play';
        var q = quoteOf(ch, tr.side, tr.strike, tr.expiry, nowMs);
        m.contract = { side: tr.side, strike: tr.strike, exp: tr.expiry, ask: q && q.ask, bid: q && q.bid, oi: q && q.oi, volume: q && q.volume, iv: q && q.iv };
        m.headline = pick.kind === 'hold' ? 'Holding: ' + sym + ' $' + tr.strike + ' ' + tr.side + ', expiring ' + day(tr.expiry) : pick.headline;
        m.getIn = pick.kind === 'hold' ? 'Already in on paper since the ' + day(tr.signalDay && pp ? pp.nextSession(tr.signalDay) : tr.signalDay) + ' open at ' + f2(tr.entry) + '. The rule holds one ' + sym + ' pick at a time and adds nothing new mid-trade; if you are not in it, waiting for the next signal is the rule.' : 'At the ' + (pp && pp.nextSession(tr.signalDay) === today ? 'open today' : day(pp ? pp.nextSession(tr.signalDay) : tr.signalDay) + ' open') + ', after the premarket check on the Pick page.';
        m.stop = tr.stop; m.target = tr.target; m.lastDay = tr.lastDay;
        m.levelsBasis = 'set from ' + (tr.basis || 'the open');
        m.why.push('Direction: ' + m.ruleName + ' gave a ' + tr.side + ' signal at the ' + day(tr.signalDay) + ' close. This is the same pick as the Pick page.');
        m.whyContract = 'The Pick rule\u2019s own contract: the strike nearest the price, about a week out.';
        m.planner = { side: tr.side, strike: tr.strike, expiry: tr.expiry, lastDay: tr.lastDay, stop: tr.stop, target: tr.target, signalDay: tr.signalDay, inTrade: !!tr.inTrade, label: 'the ' + sym + ' play card (the Daily Chart Pick)' };
        if (pick.note) m.note = pick.note;
        return finish(m, nowMs);
      }
      m.kind = 'wait';
      m.headline = 'No trade, wait';
      m.why.push(pick && pick.headline ? pick.headline + '.' : 'The Pick rule has no ' + sym + ' trade right now.');
      m.next = pl ? pl.next : null;
      return finish(m, nowMs);
    }

    // ---- Every other name: the four checks (untested) ----
    // 12/22 fix: a paper play still open from an earlier signal is held, like the SPY pick. The rule holds one play per
    // name at a time, so a later close never shows "wait" or a second buy while it runs.
    var held = rec && Array.isArray(rec.plays) ? rec.plays.filter(function (p) { return p.sym === sym && p.status === 'open' && (!pl || p.signalDay < pl.day); })[0] : null;
    if (held) { m._held = held; return holdCard(m, sym, held, pl, ch, pp, nowMs); }
    if (!pl) { delete m._er; delete m._pq; m.kind = 'nodata'; m.headline = 'No play yet'; m.why.push('The chart read for ' + sym + ' does not have the play rule yet. It is worked out after each close.'); return m; }
    var c = pl.checks;
    if (c) m.checks = { up: c.up, down: c.down, nums: c };
    if (!pl.side) {
      m.kind = 'wait'; m.headline = 'No trade, wait';
      var nu = c ? c.up.filter(Boolean).length : 0, nd = c ? c.down.filter(Boolean).length : 0;
      m.why.push('The four checks do not agree at the ' + day(pl.day) + ' close: ' + nu + ' of 4 lean up and ' + nd + ' of 4 lean down. The play needs all four one way.');
      m.next = pl.next;
      return finish(m, nowMs);
    }
    // A signal: in at the next session's open.
    var entryDay = pp ? pp.nextSession(pl.day) : null;
    var lastDay = pp && entryDay ? pp.nthSession(entryDay, HOLD) : null;
    var mine = rec && Array.isArray(rec.plays) ? rec.plays.filter(function (p) { return p.sym === sym && p.signalDay === pl.day; })[0] : null;
    if (mine) m._held = mine;   // its real quotes, once the desk has some
    var entry = mine && mine.entry ? mine.entry : null;
    var base = entry || pl.close;
    var call = pl.side === 'call';
    m.stop = Math.round((call ? base - STOP_ATR * pl.atr : base + STOP_ATR * pl.atr) * 100) / 100;
    m.target = Math.round((call ? base + TARGET_ATR * pl.atr : base - TARGET_ATR * pl.atr) * 100) / 100;
    m.levelsBasis = entry ? 'set 1 and 1.5 ATR (' + f2(pl.atr) + ') from the actual open, ' + f2(entry) : 'set 1 and 1.5 ATR (' + f2(pl.atr) + ') from the ' + day(pl.day) + ' close, ' + f2(pl.close) + '; the paper record resets them from the actual open';
    m.lastDay = lastDay;
    var ph = pp ? pp.phase(nowMs) : { phase: 'closed' };
    var started = entryDay && (entryDay < today || (entryDay === today && ph.phase !== 'pre'));
    m.getIn = !started ? 'At the ' + (entryDay === today ? 'open today' : day(entryDay) + ' open') + ' (9:30 AM ET). Skip it if ' + sym + ' opens past the stop or the target.'
      : entry ? 'On paper it went in at the ' + day(entryDay) + ' open, ' + f2(entry) + '. Getting in later means a different price; check it against the stop and target first.'
      : 'This play started at the ' + (entryDay === today ? 'open today' : day(entryDay) + ' open') + '. The paper record takes it at the open price after the close. Getting in later means a different price; check it against the stop and target first.';
    var pc = pickContract(ch, pl.side, spot || pl.close, lastDay, nowMs);
    var why1 = call ? 'All four checks lean up at the ' + day(pl.day) + ' close' : 'All four checks lean down at the ' + day(pl.day) + ' close';
    if (c) why1 += ': close ' + f2(pl.close) + (call ? ' above' : ' below') + ' the 200-day (' + f2(c.s200) + ') and the 20-day (' + f2(c.e20) + '), RSI ' + f2(c.rsi) + ', MACD ' + f2(c.macd) + (call ? ' above' : ' below') + ' its signal ' + f2(c.sig) + '.';
    m.why.push(why1);
    if (!pc.contract) {
      m.kind = 'thin'; m.headline = 'No trade: no contract liquid enough';
      m.why.push(pc.noExpiry ? 'No expiry in the next 45 days leaves 2 trading days to spare after the last hold day.' : 'The ' + pl.side + 's near the price are too thin to fill well (' + (pc.why || []).join('; ') + '). A play you cannot get out of cleanly is not a play.');
      return finish(m, nowMs);
    }
    var k = pc.contract;
    m.kind = 'play'; m.contract = k;
    m.headline = (started ? 'Play: ' : 'Buy ') + sym + ' $' + k.strike + ' ' + pl.side + ', expiring ' + day(k.exp);
    m.whyContract = (k.nearest ? 'The strike nearest the price' : 'Near the price (the nearest strike was too thin)') + '; ' + day(k.exp) + ' is the first expiry with at least 2 trading days to spare after the last hold day, so the fastest time decay is avoided; '
      + k.oi.toLocaleString('en-US') + ' open and ' + k.volume.toLocaleString('en-US') + ' traded today, spread $' + f2(k.spread) + ' (' + Math.round(k.spreadPct) + '% of the mid).';
    m.planner = { side: pl.side, strike: k.strike, expiry: k.exp, lastDay: lastDay, stop: m.stop, target: m.target, signalDay: pl.day, inTrade: !!entry, label: 'the ' + sym + ' play card (paper practice; the rule lost money in its back-test)' };
    return finish(m, nowMs);
  }
  function holdCard(m, sym, held, pl, ch, pp, nowMs) {
    var call = held.side === 'call';
    var lastDay = pp && held.entryDay ? pp.nthSession(held.entryDay, HOLD) : null;
    m.kind = 'hold'; m.lastDay = lastDay; m.stop = held.stop; m.target = held.target;
    var pc = lastDay ? pickContract(ch, held.side, held.strike, lastDay, nowMs) : { contract: null };
    var k = pc.contract || null;   // the listed strike nearest the record's (the record rounds the open to a strike step that may not be listed)
    m.contract = k || { side: held.side, strike: held.strike, exp: null };
    m.headline = 'Holding: ' + sym + ' $' + (k ? k.strike : held.strike) + ' ' + held.side + ' (paper)' + (k ? ', expiring ' + day(k.exp) : '');
    m.getIn = 'Already in on paper since the ' + day(held.entryDay) + ' open at ' + f2(held.entry) + '. The play card holds one ' + sym + ' play at a time and adds nothing new while it runs; if you are not in it, wait for the next signal after it ends.';
    m.levelsBasis = 'set 1 and 1.5 ATR (' + f2(held.atr) + ') from the actual open, ' + f2(held.entry);
    m.why.push('All four checks leaned ' + (call ? 'up' : 'down') + ' at the ' + day(held.signalDay) + ' close.');
    if (pl && pl.day > held.signalDay) {
      if (pl.side === held.side) m.note = 'The ' + day(pl.day) + ' close gave the same signal again. It is NOT a new trade: one play per name at a time.';
      else {
        var cc = pl.checks, nu = cc ? cc.up.filter(Boolean).length : 0, nd = cc ? cc.down.filter(Boolean).length : 0;
        m.note = 'At the ' + day(pl.day) + ' close ' + (pl.side ? 'the checks point the other way' : 'the checks no longer all agree (' + nu + ' up, ' + nd + ' down)') + '. The rule does not exit early on that: it keeps the stop, the target and the last day.';
      }
    }
    m.whyContract = k ? (k.strike === held.strike ? 'The paper record’s strike (nearest the open); ' : 'The listed strike nearest the paper record’s $' + held.strike + ' (nearest the open); ') + day(k.exp) + ' is the first expiry with at least 2 trading days to spare after the last hold day. Today’s quote is shown.'
      : 'The paper record’s strike (nearest the open). No liquid expiry quote for it in the snapshot right now.';
    m.planner = { side: held.side, strike: k ? k.strike : held.strike, expiry: k ? k.exp : null, lastDay: lastDay, stop: held.stop, target: held.target, signalDay: held.signalDay, inTrade: true, label: 'the ' + sym + ' play card (paper practice; the rule lost money in its back-test)' };
    if (!k) m.planner = null;
    return finish(m, nowMs);
  }
  // 12/22: an earnings report before the contract expires changes the trade: the option's implied volatility usually
  // drops right after the report and the stock can gap past the stop. data/iv-crush.json lists reports in its window.
  function earnings(m) {
    var er = m._er; delete m._er;
    if (!er || (m.kind !== 'play' && m.kind !== 'hold')) return;
    var row = Array.isArray(er.rows) ? er.rows.filter(function (r) { return r.sym === m.sym; })[0] : null;
    var until = (m.contract && m.contract.exp) || m.lastDay;   // inHold: a report after the last day's close comes after the play is sold
    if (row && row.date && until && row.date <= until) {
      m.earn = { date: row.date, timing: row.timing, inHold: !!(m.lastDay && (row.date < m.lastDay || (row.date === m.lastDay && row.timing !== 'amc'))), impliedPct: row.impliedPct, crushPct: row.crushPct };
    } else if (!row && er.windowDays && until) {
      m.earnNote = 'Earnings dates are checked ' + er.windowDays + ' days ahead; none falls in that window for ' + m.sym + '.';
    }
  }
  function earnText(m) {
    var e = m.earn; if (!e) return '';
    var when = e.timing === 'bmo' ? ' before the open' : e.timing === 'amc' ? ' after the close' : '';
    return m.sym + ' reports earnings on ' + day(e.date) + when + (e.inHold ? ', inside this play\u2019s hold' : ', after the last hold day but before the contract expires')
      + '. Options usually lose value right after a report' + (e.crushPct != null ? ' (implied volatility is priced to drop about ' + Math.round(e.crushPct) + '%)' : '')
      + (e.impliedPct != null ? ', and options price a \u00b1' + Number(e.impliedPct).toFixed(1) + '% move on the report' : '')
      + (e.inHold ? ', which can jump past the stop or the target overnight.' : '.') + ' The rule does not skip earnings; on paper it still counts.';
  }
  // 12/22: the real delayed quotes the desk kept for this paper play (data/snap/play-quotes.json, _play_quotes.js).
  function realQuote(m) {
    var pq = m._pq, held = m._held; delete m._pq; delete m._held;
    if (!pq || !pq.plays || !held) return;
    var q = pq.plays[held.sym + '|' + held.signalDay];
    if (!q || !q.contract || !(q.entryAsk > 0)) return;
    var b = q.last && q.last.bid;
    m.real = { strike: q.contract.strike, exp: q.contract.exp, entryAsk: q.entryAsk, entryAt: q.entryAt, bid: b, at: q.last && q.last.at,
      pct: b != null ? Math.round((b / q.entryAsk - 1) * 1000) / 10 : null, usd: b != null ? Math.round((b - q.entryAsk) * 100) : null };
  }
  function realText(m) {
    var r = m.real; if (!r) return '';
    return 'Real delayed quotes for the $' + r.strike + ' ' + (m.contract && m.contract.side || '') + ' expiring ' + day(r.exp) + ': in at $' + f2(r.entryAsk) + ' (the ask on the first quote from 10:00 AM ET, about the 9:45 price)'
      + (r.bid != null ? ', now $' + f2(r.bid) + ' bid, ' + (r.usd >= 0 ? '+' : '\u2212') + '$' + Math.abs(r.usd) + ' a contract (' + (r.pct >= 0 ? '+' : '\u2212') + Math.abs(r.pct).toFixed(1) + '%) if sold at the bid' : '') + '. Quotes, not fills.';
  }
  function finish(m, nowMs) {
    realQuote(m);
    earnings(m);
    var k = m.contract;
    if (k && k.ask > 0) { m.cost = k.ask * 100; m.maxLoss = m.cost; }
    if (m.planner && T()) m.planner.holdDays = Math.max(1, T().sessionsLeft(m.planner.lastDay, nowMs));
    return m;
  }

  function nextLines(m) {
    var out = [], n = m.next || {};
    var when = m.nextClose ? 'the ' + day(m.nextClose) + ' close' : 'the next close';
    var c = rangeText(n.call), p = rangeText(n.put);
    if (m.rule === 'four_checks') {
      if (c) out.push('A close ' + c + ' at ' + when + ' turns all four checks up: a call play from the next open.');
      if (p) out.push('A close ' + p + ' at ' + when + ' turns all four checks down: a put play from the next open.');
      if (!c && !p) out.push('No single close within 20% turns all four checks the same way at ' + when + '; it needs more days.');
    } else {
      if (c) out.push('A close ' + c + ' at ' + when + ' gives ' + m.ruleName + ' a call signal.');
      if (p) out.push('A close ' + p + ' at ' + when + ' gives it a put signal.');
      if (!c && !p) out.push('No close within 20% gives ' + m.ruleName + ' a signal at ' + when + '.');
    }
    return out;
  }

  // "How you'd place this": the order steps a beginner needs, from the card's own numbers (12/26). Practice only.
  function placeSteps(m) {
    var k = m.contract || {}, S = m.sym, side = k.side === 'put' ? 'put' : 'call', out = [];
    if (!k.strike) return out;
    var name = S + ' ' + (k.exp ? day(k.exp) : '') + ' $' + k.strike + ' ' + side;
    var mid = k.bid > 0 && k.ask > 0 ? (k.bid + k.ask) / 2 : null, wide = k.spreadPct != null && k.spreadPct > 10;
    var lim = mid ? ' A limit order near the middle of the bid and ask is about $' + f2(mid) + ' (bid $' + f2(k.bid) + ', ask $' + f2(k.ask) + ').' : '';
    var sellWord = side === 'call' ? (m.target != null ? 'rises to $' + f2(m.target) + ' or falls to $' + f2(m.stop) : '') : (m.target != null ? 'falls to $' + f2(m.target) + ' or rises to $' + f2(m.stop) : '');
    if (m.kind === 'play') {
      out.push({ b: 'Try it on paper first', t: 'Enter the same trade on the Practice page (pick ' + S + ' and ' + (side === 'call' ? 'Call' : 'Put') + ') and follow it to the end before using real money.', href: 'practice.html?sym=' + encodeURIComponent(S) });
      out.push({ b: 'The order', t: 'Buy to open, 1 contract, the ' + name + '.' });
      out.push({ b: 'The price', t: (lim || 'Use a limit order, not a market order.') + ' A market order can fill at a worse price' + (wide ? ', and this spread is wide.' : ' when the spread is wide.') });
    } else {
      out.push({ b: 'Already open on paper', t: 'The paper play is in, so the steps left are the exit. If you are not in it, the rule waits for the next signal.' });
    }
    out.push({ b: 'The exit plan', t: 'The stop and target are ' + S + '\u2019s share price, not the option\u2019s. Some brokers can sell the option for you when the stock ' + sellWord + ' (often called a conditional order); check your broker\u2019s help pages for it. If yours can\u2019t, set two price alerts on ' + S + ' and sell when one goes off.' });
    out.push({ b: 'Getting out', t: 'Sell to close the same contract, again with a limit near the middle, when a level is hit or by the close on ' + day(m.lastDay) + ' at the latest.' });
    out.push({ b: 'Size', t: 'One contract, and only money you are fine losing all of: an option can expire worth nothing.' });
    return out;
  }
  function html(m) {
    var h = '<div class="card pv-card pc-card pc-' + m.kind + '" id="pvPlay"><div class="pv-head"><div class="card-title">🎯 The play</div><span class="pv-src">'
      + (m.pickPage ? 'Same as the Pick page · paper only' : m.bt ? 'Back-tested: no edge · paper only' : 'Untested rule · paper only') + '</span></div>';
    h += '<div class="pc-head">' + esc(m.headline) + '</div>';
    if (m.kind === 'play' || m.kind === 'hold') {
      var k = m.contract || {};
      h += '<div class="pc-grid">'
        + cell('Contract', esc(m.sym + ' $' + k.strike + ' ' + k.side), k.exp ? 'expires ' + day(k.exp) : 'no liquid expiry quoted')
        + (m.kind === 'hold'
          ? cell('To buy it now', usd0(m.cost), k.ask > 0 ? 'today\u2019s ask, $' + f2(k.ask) + ' × 100 (not what the paper play paid)' : 'no ask in the snapshot')
            + cell('Most you can lose', usd0(m.maxLoss), 'if bought now: what you pay')
          : cell('Cost', usd0(m.cost), k.ask > 0 ? '1 contract at the ask, $' + f2(k.ask) + ' × 100' : 'no ask in the snapshot')
            + cell('Most you can lose', usd0(m.maxLoss), 'what you pay'))
        + cell('Get out if wrong', '$' + f2(m.stop), m.sym + ' share price ' + (k.side === 'call' ? 'falls to' : 'rises to') + ' this')
        + cell('Take the win', '$' + f2(m.target), m.sym + ' share price ' + (k.side === 'call' ? 'rises to' : 'falls to') + ' this')
        + cell('Last day to hold', day(m.lastDay), 'sell by the close if neither level is hit')
        + '</div>';
      h += '<ul class="pc-list"><li><b>When to get in:</b> ' + esc(m.getIn) + '</li>'
        + '<li><b>Why ' + esc(k.side === 'call' ? 'a call' : 'a put') + ':</b> ' + esc(m.why.join(' ')) + '</li>'
        + (m.whyContract ? '<li><b>Why this contract:</b> ' + esc(m.whyContract) + '</li>' : '')
        + '<li><b>About the levels:</b> they are ' + esc(m.sym) + '\u2019s share price, not the option\u2019s, ' + esc(m.levelsBasis) + '.</li>'
        + (m.note ? '<li>' + esc(m.note) + '</li>' : '')
        + (m.real ? '<li><b>Where it stands:</b> ' + esc(realText(m)) + '</li>' : '')
        + (m.earn ? '<li class="pc-earn"><b>\u26a0 Earnings:</b> ' + esc(earnText(m)) + '</li>' : m.earnNote ? '<li>' + esc(m.earnNote) + '</li>' : '') + '</ul>';
      var ps = placeSteps(m);
      if (ps.length) h += '<details class="pc-how"><summary>How you\u2019d place this (try it on paper first)</summary><ol class="pc-list">'
        + ps.map(function (x) { return '<li><b>' + esc(x.b) + ':</b> ' + esc(x.t) + (x.href ? ' <a href="' + esc(x.href) + '">Open Practice</a>' : '') + '</li>'; }).join('')
        + '</ol><div class="pc-howfoot">Practice only. This site never places a trade and does not suggest trading real money; the rule lost money in its back-test.</div></details>';
      h += '<div class="pc-actions">' + (m.planner ? '<button class="pv-more pc-open" id="pcOpen">Open this play in the planner</button>' : '')
        + (m.pickPage ? ' <a class="pv-more" href="ta-pick.html">Full steps on the Pick page</a>' : '') + '</div>';
    } else {
      h += '<ul class="pc-list">' + m.why.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      if (m.checks) {
        h += '<div class="pc-checks">' + [0, 1, 2, 3].map(function (i) {
          var u = m.checks.up[i], d = m.checks.down[i];
          var txt = u ? CHECK_UP[i] : d ? CHECK_DN[i] : (i === 2 ? 'RSI(14) outside 30 to 70 (' + f2(m.checks.nums.rsi) + '): neither side' : CHECK_UP[i] + ': neither side');
          return '<div class="pc-chk ' + (u ? 'up' : d ? 'dn' : '') + '"><span>' + (u ? '↑' : d ? '↓' : '·') + '</span>' + esc(txt) + '</div>';
        }).join('') + '</div>';
      }
      var nl = m.kind === 'wait' ? nextLines(m) : [];
      if (nl.length) h += '<div class="pc-sub"><b>What would change it</b></div><ul class="pc-list">' + nl.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      if (m.pickPage) h += '<div class="pc-actions"><a class="pv-more" href="ta-pick.html">See the Pick page</a></div>';
    }
    // Record and honesty
    var r = m.record, mine = r && r.mine, all = r && r.all;
    if (m.bt && m.bt.pooled && m.bt.pooled.plays) {
      var b = m.bt.pooled, mb = m.bt.mine;
      h += '<div class="pc-rec pc-bt"><b>What the back-test says:</b> since 2019 this rule made ' + b.plays.toLocaleString('en-US') + ' plays across ' + (m.bt.n || 'all the') + ' names. Its exit went the right way ' + Math.round(b.dirRight) + '% of the time, and the option lost ' + Math.abs(b.avgOpt).toFixed(1) + '% of what it cost per play on average after costs (2004 to 2018: ' + (m.bt.early.avgOpt >= 0 ? '+' : '−') + Math.abs(m.bt.early.avgOpt).toFixed(1) + '%).'
        + (m.bt.random ? ' Picking call or put at random on the same names, graded the same way, ' + (m.bt.random.avgOpt >= 0 ? 'made ' : 'lost ') + Math.abs(m.bt.random.avgOpt).toFixed(1) + '% a play over the same years, so ' + (b.avgOpt <= m.bt.random.avgOpt + 1 ? 'the four checks did no better than chance.' : 'the four checks did ' + (b.avgOpt - m.bt.random.avgOpt).toFixed(1) + ' points better, which a back-test can still show by luck.') : '')
        + (mb && mb.plays ? ' ' + esc(m.sym) + ' alone: ' + mb.plays + ' plays, ' + (mb.avgOpt >= 0 ? '+' : '−') + Math.abs(mb.avgOpt).toFixed(1) + '% a play' + (mb.avgOpt > 0 ? ', which one name’s history can show by luck' : '') + '.' : '')
        + ' So this card shows what the rule would do, for practice on paper, not a trade to make with money.</div>';
    }
    if (!m.tested) h += '<div class="pc-rec"><b>Paper record of this rule</b> (all names except SPY and QQQ' + (r && r.startedOn ? ', since ' + day(r.startedOn) : '') + '): '
      + (all && all.graded ? all.wins + (all.wins === 1 ? ' win, ' : ' wins, ') + all.losses + (all.losses === 1 ? ' loss, ' : ' losses, ') + (all.paper >= 0 ? '+' : '−') + '$' + Math.abs(all.paper).toLocaleString('en-US') + ' estimated on paper' : 'nothing graded yet')
      + (mine && (mine.graded || mine.open) ? '. ' + esc(m.sym) + ': ' + mine.wins + (mine.wins === 1 ? ' win, ' : ' wins, ') + mine.losses + (mine.losses === 1 ? ' loss' : ' losses') + (mine.open ? ', 1 open' : '') : '')
      + '. Grades wait for 30 plays before meaning anything. <a class="pv-more" href="ta-pick.html#playRecord">See every play</a> · <a class="pv-more" href="open-plays.html">Open plays board</a></div>';
    h += '<div class="pc-foot">' + (m.tested
      ? 'Paper practice only. ' + esc(m.ruleName.charAt(0).toUpperCase() + m.ruleName.slice(1)) + ' was back-tested and showed no proven edge after costs. Not advice; this site never places a trade.'
      : m.bt ? 'Paper practice only. Back-test option results are Black-Scholes estimates using each name’s 20-day realized volatility (past implied volatility is not available for single names), not fills. Not advice; this site never places a trade.'
      : 'Paper practice only. The four-check rule has not been back-tested on ' + esc(m.sym) + ' or any other name; a similar trend rule lost money on SPY and QQQ after costs. Option results on paper are Black-Scholes estimates, not fills. Not advice; this site never places a trade.') + '</div></div>';
    return h;
  }
  function cell(k, v, s) { return '<div class="pv-tile"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + esc(s) + '</div></div>'; }

  // One line for the Simple read.
  function oneLine(sym, ta, pick, rec) {
    var pl = ta && ta.read && ta.read.play;
    var held = sym !== 'SPY' && sym !== 'QQQ' && rec && Array.isArray(rec.plays) ? rec.plays.filter(function (p) { return p.sym === sym && p.status === 'open' && (!pl || p.signalDay < pl.day); })[0] : null;
    if (held) return 'Pro play: holding ' + an(sym) + sym + ' ' + held.side + ' (paper) since the ' + day(held.entryDay) + ' open.';
    if (sym === 'SPY' || sym === 'QQQ') {
      var tr = pick && pick.trade && !pick.trade.done ? pick.trade : null;
      if (pick && pick.kind === 'hold' && tr) return 'Pro play: holding the ' + sym + ' $' + tr.strike + ' ' + tr.side + ' (paper), out by ' + day(tr.lastDay) + '.';
      if (pick && pick.kind === 'enter' && tr) return 'Pro play: ' + an(sym) + sym + ' ' + tr.side + ' at the next open (paper).';
      return 'Pro play: no trade, wait.';
    }
    if (!pl) return null;
    if (!pl.side) return 'Pro play: no trade, wait. The four checks don\u2019t agree.';
    return 'Pro play: ' + an(sym) + sym + ' ' + pl.side + ' on paper (the rule lost money in its back-test). Contract, levels and last day in Pro.';
  }

  var api = { placeSteps: placeSteps, realText: realText, earnText: earnText, model: model, html: html, oneLine: oneLine, pickContract: pickContract, nextLines: nextLines, rangeText: rangeText, LIQ: LIQ, HOLD: HOLD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PlayCard = api;
})();
