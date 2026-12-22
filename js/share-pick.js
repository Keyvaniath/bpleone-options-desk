/* Share rule on the Pick page (12/22): shares only, paper only, separate from the Daily Chart Pick.
   Reads data/snap/share-pick.json (written by _share_pick.js after each close) and data/share-pick-backtest.json.
   plan() turns the record into one plain instruction per name; the rest paints #shareStrip and #shareRule. */
(function () {
  function g() { return typeof window !== 'undefined' ? window : global; }
  function PP() { return g().PickPlan; }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function n2(x) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(2); }
  function pct(x, d) { return x == null || !isFinite(x) ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d == null ? 1 : d) + '%'; }
  function money(x) { return x == null ? '—' : '$' + Math.round(x).toLocaleString('en-US'); }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function where(pos) { return Math.round(pos * 100) + '% of the way up from the day’s low to its high'; }

  // The last session whose close should already be in the file (closes are read from 4:15 PM ET).
  function lastFinished(nowMs) {
    var ph = PP().phase(nowMs), d = ph.today;
    if (PP().isSession(d) && ph.hm >= 1615) return d;
    do { d = new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10); } while (!PP().isSession(d));
    return d;
  }

  /* One instruction for one name. kind: none, buy, hold, sell. short is the few words used in the strip on top. */
  function plan(st, sym, nowMs) {
    var n = st && st.names && st.names[sym];
    if (!n) return null;
    var R = st.rule, ph = PP().phase(nowMs), lines = [], out = { sym: sym, lines: lines, stale: n.day < lastFinished(nowMs) };
    var tr = (st.trades || []).filter(function (t) { return t.sym === sym && t.status !== 'done'; })[0] || null;
    var passed = function (d) { return ph.today > d || (ph.today === d && ph.hm >= 930); };
    var at = function (d) { return d === ph.today ? 'today’s open' : 'the ' + day(d) + ' open'; };
    var next = PP().nextSession(n.day);
    if (!tr) {
      out.kind = 'none'; out.short = 'nothing to buy'; out.head = 'No ' + sym + ' shares to buy';
      lines.push('On ' + day(n.day) + ' ' + sym + ' closed ' + where(n.pos) + '. The rule buys only when that is under ' + R.buyUnder * 100 + '%.');
      lines.push('Next check: after the ' + day(next) + ' close. The earliest possible buy is the ' + day(PP().nextSession(next)) + ' open.');
    } else if (tr.status === 'buying') {
      var b = PP().nextSession(tr.signalDay);
      out.kind = 'buy';
      if (!passed(b)) { out.short = 'buy at ' + at(b); out.head = 'Buy ' + sym + ' shares at ' + at(b); }
      else { out.short = 'bought, now holding'; out.head = 'The ' + sym + ' shares were bought at ' + at(b); }
      lines.push('On ' + day(tr.signalDay) + ' ' + sym + ' closed ' + where(tr.buyPos) + ', a weak close. The rule bets on a bounce over the next few days.');
      if (passed(b)) lines.push('The exact price is added after the close.');
    } else if (tr.status === 'holding') {
      out.kind = 'hold'; out.short = 'hold'; out.head = 'Hold the ' + sym + ' shares';
      lines.push('Bought at the ' + day(tr.entryDay) + ' open at ' + n2(tr.entry) + '. Last close ' + n2(n.c) + ' (' + pct((n.c / tr.entry - 1) * 100, 2) + ').');
      lines.push('On ' + day(n.day) + ' it closed ' + where(n.pos) + '. The rule sells only after a close over ' + R.sellOver * 100 + '%.');
    } else {
      var x = PP().nextSession(tr.sellSignalDay);
      out.kind = 'sell';
      if (!passed(x)) { out.short = 'sell at ' + at(x); out.head = 'Sell the ' + sym + ' shares at ' + at(x); }
      else { out.short = 'sold, result due'; out.head = 'The ' + sym + ' shares were sold at ' + at(x); }
      lines.push('On ' + day(tr.sellSignalDay) + ' ' + sym + ' closed ' + where(tr.sellPos) + ', a strong close, so the rule gets out.');
      lines.push('Bought at the ' + day(tr.entryDay) + ' open at ' + n2(tr.entry) + (passed(x) ? '. The result is added after the close.' : '.'));
    }
    if (out.stale) lines.push('The latest close has not been read yet. It is usually added within an hour of the close, sometimes later in the evening.');
    return out;
  }

  var CLS = { none: 'k-none', buy: 'k-enter s-call', hold: 'k-hold s-call', sell: 'k-enter s-put' };
  function card(st, bt, sym, nowMs) {
    var p = plan(st, sym, nowMs), b = bt && bt.names && bt.names[sym] && bt.names[sym].all;
    if (!p) return '<div class="card"><div class="tp-empty">' + sym + ': not available right now.</div></div>';
    return '<div class="card"><div class="card-header"><div class="card-title">' + sym + ' shares</div></div>'
      + '<div class="tp-now ' + CLS[p.kind] + '"><div class="tp-kicker">Shares, not options · on paper</div><div class="tp-head">' + esc(p.head) + '</div>'
      + p.lines.map(function (x) { return '<p class="tp-line">' + esc(x) + '</p>'; }).join('')
      + '<ol class="tp-steps"><li><b>Buy:</b> at the next open after a day that closes in the bottom fifth of its range.</li>'
      + '<li><b>Hold:</b> usually about 3 trading days. Check once a day, after the close.</li>'
      + '<li><b>Sell:</b> at the next open after a day that closes in the top fifth of its range.</li>'
      + '<li><b>No stop:</b> nothing gets you out early, however far it falls.' + (b ? ' Since 2004 its worst ' + sym + ' trade lost ' + Math.abs(b.worst_trade.pct) + '% (' + esc(b.worst_trade.bought) + '), and its worst drop overall was ' + Math.abs(b.rule.worst_drop) + '%.' : '') + '</li></ol></div></div>';
  }

  function board(st) {
    var S = st.summary || {}, A = S.ALL || {}, col = function (x) { return x > 0 ? 'c-call' : x < 0 ? 'c-put' : ''; };
    var row = function (lbl, x) {
      return '<tr><td>' + lbl + '</td><td>' + (x.graded || 0) + '</td><td>' + (x.wins || 0) + '</td><td>' + (x.losses || 0) + '</td><td>' + (x.winRate == null ? '—' : x.winRate + '%') + '</td><td class="' + col(x.avgPct) + '">' + pct(x.avgPct, 2)
        + '</td><td><b>' + money(x.ruleUsd) + '</b></td><td>' + money(x.holdUsd) + '</td><td>' + (x.active || 0) + '</td></tr>';
    };
    var h = '<div class="tp-scroll"><table class="tp-table"><tr><th>Name</th><th>Finished</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Avg trade</th><th>Rule</th><th>Buy and hold</th><th>Active</th></tr>'
      + row('Both', A) + row('SPY', S.SPY || {}) + row('QQQ', S.QQQ || {}) + '</table></div>';
    h += '<div class="tp-sub" style="margin-top:8px;white-space:normal;line-height:1.6;">' + ((A.graded || 0) < st.rule.minGraded ? 'STILL COUNTING: wait for ' + st.rule.minGraded + ' finished trades before reading anything into this. ' : '')
      + (A.graded || A.active ? '' : 'No trade yet. The record starts with the first signal after ' + esc(day(st.startedOn)) + '; past trades are never added. ')
      + 'Rule and Buy and hold each start with $10,000 per name at the first buy, over the same days. Results take off 0.02% a trade. Dividends are left out of both, which slightly understates holding. Graded automatically after each close.</div>';
    var rows = (st.trades || []).slice().reverse();
    if (rows.length) h += '<div class="tp-scroll" style="margin-top:10px;"><table class="tp-table"><tr><th>Signal day</th><th>Name</th><th>Bought</th><th>Sold</th><th>Shares result</th><th>Side note: 1-week call (est.)</th></tr>' + rows.map(function (t) {
      var state = { buying: 'buys at the next open', holding: 'holding', selling: 'sells at the next open' }[t.status];
      return '<tr><td>' + esc(t.signalDay) + (t.late ? ' (logged late)' : '') + '</td><td>' + t.sym + '</td><td>' + (t.entry ? esc(t.entryDay) + ' ' + n2(t.entry) : '—') + '</td><td>' + (t.exit ? esc(t.exitDay) + ' ' + n2(t.exit) : '—') + '</td><td class="' + col(t.retPct) + '">' + (t.status === 'done' ? '<b>' + pct(t.retPct, 2) + '</b>' : state) + '</td><td class="tp-sub">' + (t.status === 'done' ? pct(t.optPct) : '—') + '</td></tr>';
    }).join('') + '</table></div>';
    return h;
  }

  function backtest(bt) {
    if (!bt || !bt.names) return '<div class="tp-empty">The back-test file is not available right now.</div>';
    var h = '<div class="tp-scroll"><table class="tp-table"><tr><th>Name and years</th><th>Trades</th><th>Won</th><th>Avg trade</th><th>Rule a year</th><th>Hold a year</th><th>Rule worst drop</th><th>Hold worst drop</th><th>Time invested</th></tr>';
    ['SPY', 'QQQ'].forEach(function (sym) {
      [['early', '2004 to 2018'], ['since2019', '2019 to Dec 21, 2026']].forEach(function (k) {
        var x = bt.names[sym][k[0]];
        h += '<tr><td>' + sym + ', ' + k[1] + '</td><td>' + x.trades + '</td><td>' + x.win_pct + '%</td><td>' + pct(x.avg_pct, 2) + '</td><td>' + pct(x.rule.per_year) + '</td><td>' + pct(x.hold.per_year) + '</td><td>' + pct(x.rule.worst_drop) + '</td><td>' + pct(x.hold.worst_drop) + '</td><td>' + x.in_market_pct + '%</td></tr>';
      });
    });
    var o = bt.optionTest, s = bt.names.SPY.since2019, q = bt.names.QQQ.since2019;
    return h + '</table></div><div class="tp-sub" style="margin-top:8px;white-space:normal;line-height:1.6;">These are past tests, not this record. Dividends are included and idle cash earns nothing. Since 2019 holding made more: ' + s.hold.per_year + '% a year against ' + s.rule.per_year + '% on SPY, and ' + q.hold.per_year + '% against ' + q.rule.per_year + '% on QQQ.'
      + (o ? ' Side note on options: since 2019 the same signal through one-week calls averaged ' + pct(o.SPY.avg_pct) + ' a pick on SPY and ' + pct(o.QQQ.avg_pct) + ' on QQQ by estimate, and neither could be told apart from luck.' : '') + '</div>';
  }

  function html(st, bt, nowMs) {
    if (!st || !st.names) return '<div class="card"><div class="tp-empty">The share rule’s record is not available right now. Nothing is shown rather than something made up.</div></div>';
    return '<div class="page-title" style="font-size:22px;margin:8px 0 4px;">📈 Second rule: shares after a weak close</div>'
      + '<div class="tp-paper mb-16"><b>Paper only, and not proven.</b> This rule trades shares, not options, and keeps its own score apart from the picks above. In tests it made less than simply holding, and luck is still a possible reason it made money at all. This page never places a trade.</div>'
      + '<div class="tp-grid mb-24">' + card(st, bt, 'SPY', nowMs) + card(st, bt, 'QQQ', nowMs) + '</div>'
      + '<div class="card mb-24"><div class="card-header"><div class="card-title">🏁 Share rule scoreboard</div></div>' + board(st) + '</div>'
      + '<div class="card mb-24"><div class="card-header"><div class="card-title">🔬 Share rule back-test</div></div>' + backtest(bt) + '</div>';
  }
  function strip(st, nowMs) {
    var a = plan(st, 'SPY', nowMs), b = plan(st, 'QQQ', nowMs);
    if (!a || !b) return 'Second rule (shares, on paper): not available right now.';
    return '<b>Second rule (shares, on paper):</b> SPY: ' + esc(a.short) + '. QQQ: ' + esc(b.short) + '. <a href="#shareRule">See the share rule</a>';
  }

  function get(path) { return fetch(path + '?b=' + Math.floor(Date.now() / 300000)).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function load() {
    return Promise.all([get('data/snap/share-pick.json'), get('data/share-pick-backtest.json')]).then(function (r) {
      var box = document.getElementById('shareRule'), top = document.getElementById('shareStrip'), now = Date.now();
      if (box) box.innerHTML = html(r[0], r[1], now);
      if (top) top.innerHTML = strip(r[0], now);
    });
  }
  var api = { plan: plan, html: html, strip: strip, load: load, lastFinished: lastFinished };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.SharePick = api;
    if (document.getElementById('shareRule')) {
      load();
      setInterval(function () { if (!document.hidden) load(); }, 5 * 60 * 1000);
      var btn = document.getElementById('refreshBtn'); if (btn) btn.addEventListener('click', load);
    }
  }
})();
