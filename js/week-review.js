/* Week in review (12/27). Writes itself from the data files the site already refreshes, so it needs no new scheduled
   run: the page works out the latest finished trading week (Monday to the week's last session, once that session has
   closed) and shows, in plain words, what the market did, which paper plays closed and what they made or lost, how the
   daily SPY/QQQ picks did, which names moved more or less than options priced, and one lesson. Full tables sit
   underneath. Weekend and holiday snapshot rows (like Christmas Day) are left out by checking each day against the
   trading calendar. Where a week has too little to judge, it says so. Paper practice only, never advice. */
(function () {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  function PL() { return node ? require('./play-lessons.js') : window.PlayLessons; }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function addDays(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function monday(d) { var wd = new Date(d + 'T12:00:00Z').getUTCDay(); return addDays(d, -((wd + 6) % 7)); }

  // The week to show: the one holding lastDay (the latest closed session) if that week is over, else the one before.
  // A week is over when the next session after lastDay falls in a later week. ask = a Monday picked by the reader.
  function pickWeek(lastDay, PP, ask) {
    if (ask && /^\d{4}-\d{2}-\d{2}$/.test(ask)) return weekOf(monday(ask), PP);
    var mon = monday(lastDay), nxt = PP.nextSession(lastDay);
    if (monday(nxt) === mon) mon = addDays(mon, -7);
    return weekOf(mon, PP);
  }
  function weekOf(mon, PP) {
    var days = []; for (var i = 0; i < 5; i++) { var d = addDays(mon, i); if (PP.isSession(d)) days.push(d); }
    return { mon: mon, days: days, first: days[0], last: days[days.length - 1] };
  }
  function inWeek(W, d) { return !!d && W.days.indexOf(d) >= 0; }

  // in: { ta: {SYM: bars[]}, names: {SYM: name}, pick, rec, em, lastDay, PP, ask }
  function model(inp) {
    var PP = inp.PP, W = pickWeek(inp.lastDay, PP, inp.ask);
    var out = { week: W, lastDay: inp.lastDay, prevMon: addDays(W.mon, -7), nextMon: addDays(W.mon, 7) };
    out.hasNext = out.nextMon <= monday(inp.lastDay) && pickWeek(inp.lastDay, PP).mon >= out.nextMon;
    // ---- market: each name's change over the week (Friday's or last session's close vs the prior week's last close)
    var moves = [];
    Object.keys(inp.ta || {}).forEach(function (s) {
      var b = (inp.ta[s] || []).filter(function (x) { return PP.isSession(x.d); });
      var iE = -1; for (var i = b.length - 1; i >= 0; i--) if (b[i].d <= W.last) { iE = i; break; }
      if (iE < 1 || b[iE].d < W.first) return;
      var iS = iE; while (iS > 0 && b[iS - 1].d >= W.first) iS--;
      var prev = b[iS - 1]; if (!prev) return;
      var hi = Math.max.apply(null, b.slice(iS, iE + 1).map(function (x) { return x.h; })), lo = Math.min.apply(null, b.slice(iS, iE + 1).map(function (x) { return x.l; }));
      moves.push({ sym: s, name: (inp.names || {})[s] || '', from: prev.c, to: b[iE].c, pct: r2((b[iE].c / prev.c - 1) * 100), hi: hi, lo: lo, days: iE - iS + 1,
        above50: b[iE].s50 != null ? b[iE].c > b[iE].s50 : null });
    });
    moves.sort(function (a, b) { return b.pct - a.pct; });
    out.spyBars = ((inp.ta || {}).SPY || []).filter(function (x) { return PP.isSession(x.d) && x.d <= W.last; }).slice(-30);
    out.moves = moves;
    out.spy = moves.filter(function (m) { return m.sym === 'SPY'; })[0] || null;
    out.qqq = moves.filter(function (m) { return m.sym === 'QQQ'; })[0] || null;
    out.up = moves.filter(function (m) { return m.pct > 0; }).length;
    // ---- paper plays: opened and closed this week
    var L = PL(), plan = (inp.pick && inp.pick.plan) || {};
    var closed = [];
    ((inp.pick && inp.pick.picks) || []).forEach(function (p) { if (p.status === 'done' && inWeek(W, p.exitDay) && p.estPremIn > 0) closed.push(L.fromPick(p, plan[p.sym])); });
    ((inp.rec && inp.rec.plays) || []).forEach(function (p) { if (p.status === 'done' && inWeek(W, p.exitDay) && p.optIn > 0) closed.push(L.fromPlay(p)); });
    out.closed = closed;
    out.closedUsd = closed.reduce(function (a, x) { return a + (x.usd || 0); }, 0);
    out.opened = ((inp.rec && inp.rec.plays) || []).filter(function (p) { return inWeek(W, p.entryDay); }).map(function (p) { return p.sym; });
    out.stillOpen = ((inp.rec && inp.rec.plays) || []).filter(function (p) { return p.status === 'open' && p.entryDay <= W.last; }).map(function (p) { return p.sym; });
    // ---- daily SPY/QQQ picks: signals given this week, and how the ones that finished did
    var picks = ((inp.pick && inp.pick.picks) || []).filter(function (p) { return inWeek(W, p.day) || inWeek(W, p.entryDay) || inWeek(W, p.exitDay); });
    out.picks = picks.map(function (p) { return { sym: p.sym, side: p.side, day: p.day, entryDay: p.entryDay, exitDay: p.exitDay, status: p.status, how: p.how, optPct: p.optPct, usd: p.usdPerContract, right: p.right }; });
    var sum = inp.pick && inp.pick.summary && inp.pick.summary.all;
    out.pickTotal = sum ? { n: sum.n, wins: sum.wins, losses: sum.losses, usd: sum.totalUsd } : null;
    // ---- expected moves: priced (straddle) vs real, for moves that expired this week; holiday snapshots never count
    var em = [];
    Object.keys((inp.em && inp.em.done) || {}).forEach(function (s) { (inp.em.done[s] || []).forEach(function (r) { if (inWeek(W, r.exp) && PP.isSession(r.day)) em.push(r); }); });
    var by = {}; em.forEach(function (r) { (by[r.sym] = by[r.sym] || []).push(r); });
    var names = Object.keys(by).map(function (s) {
      var a = by[s], u = a.reduce(function (x, r) { return x + r.used; }, 0) / a.length;
      return { sym: s, n: a.length, inside: a.filter(function (r) { return r.inside; }).length, used: r2(u) };
    }).sort(function (a, b) { return b.used - a.used; });
    out.em = { n: em.length, inside: em.filter(function (r) { return r.inside; }).length, names: names, minN: (inp.em && inp.em.minN) || 20,
      used: em.length ? r2(em.reduce(function (x, r) { return x + r.used; }, 0) / em.length) : null };
    out.recordStart = (inp.em && inp.em.startedOn) || null;
    out.lesson = lesson(out);
    return out;
  }

  function lesson(M) {
    var big = M.closed.slice().sort(function (a, b) { return Math.abs(b.usd) - Math.abs(a.usd); })[0];
    if (big) return big.sym + '\u2019s ' + big.side + ': ' + big.takeaway;
    if (M.em.n >= 30) {
      var pct = Math.round(M.em.inside / M.em.n * 100);
      return pct >= 60 ? 'Options priced most moves well this week: ' + pct + '% of daily moves stayed inside the priced range. Buying a short-dated option needs a move bigger than that range to pay.'
        : 'Moves were bigger than options priced this week: only ' + pct + '% stayed inside the range. Weeks like this favour option buyers, but one week is not a pattern.';
    }
    return 'Not much finished this week, so the lesson is patience: a few plays are not enough to judge a rule.';
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function md(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function pct(x) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(1) + '%'; }
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(x).toLocaleString('en-US'); }
  function m(x) { return '$' + Number(x).toFixed(2); }
  function weekLabel(W) { return md(W.first) + ' to ' + md(W.last) + (W.days.length < 5 ? ' (' + W.days.length + ' trading days)' : ''); }

  function plain(M) {
    var W = M.week, s = [];
    var mk = M.spy ? 'SPY ' + (M.spy.pct >= 0 ? 'rose ' : 'fell ') + Math.abs(M.spy.pct).toFixed(1) + '%' : '';
    if (M.qqq) mk += (mk ? ' and QQQ ' : 'QQQ ') + (M.qqq.pct >= 0 ? 'rose ' : 'fell ') + Math.abs(M.qqq.pct).toFixed(1) + '%';
    var best = M.moves[0], worst = M.moves[M.moves.length - 1];
    s.push({ k: 'The market', t: (mk ? mk + ' over the week. ' : '') + M.up + ' of ' + M.moves.length + ' names finished the week higher' + (best && worst ? '; the biggest gain was ' + best.sym + ' (' + pct(best.pct) + ') and the biggest drop ' + worst.sym + ' (' + pct(worst.pct) + ').' : '.') });
    s.push({ k: 'Paper plays', t: M.closed.length ? M.closed.length + ' closed this week, ' + usd(M.closedUsd) + ' on paper in all: ' + M.closed.map(function (x) { return x.sym + ' ' + x.side + ' ' + usd(x.usd); }).join(', ') + '.' + (M.opened.length ? ' ' + M.opened.length + ' new plays started' + (M.stillOpen.length ? ', and ' + M.stillOpen.length + ' are still running.' : '.') : '')
      : 'None closed this week.' + (M.opened.length ? ' ' + M.opened.length + ' new plays started (' + M.opened.join(', ') + ')' + (M.stillOpen.length ? '; ' + M.stillOpen.length + ' are still running.' : '.') : '') });
    s.push({ k: 'Daily SPY and QQQ picks', t: (M.picks.length ? M.picks.map(function (p) { return p.sym + ' ' + p.side + (p.status === 'done' && inWeek(W, p.exitDay) ? ' ' + (p.optPct >= 0 ? 'won ' : 'lost ') + Math.abs(p.optPct).toFixed(0) + '% (' + usd(p.usd) + ')' : p.exitDay && p.exitDay > W.last ? ' signal on ' + day(p.day) + ', played out the week after' : ' still open'); }).join('; ') + '.' : 'No pick this week.')
      + (M.pickTotal ? ' All time: ' + M.pickTotal.wins + ' won, ' + M.pickTotal.losses + ' lost, ' + usd(M.pickTotal.usd) + '. That is far too few to judge: the record waits for 30.' : '') });
    if (M.em.n) {
      var more = M.em.names.filter(function (x) { return x.used > 1; }).slice(0, 3), less = M.em.names.slice().reverse().filter(function (x) { return x.used < 1; }).slice(0, 3);
      s.push({ k: 'Moves vs what options priced', t: M.em.inside + ' of ' + M.em.n + ' daily moves (' + Math.round(M.em.inside / M.em.n * 100) + '%) stayed inside the range the options priced. '
        + (more.length ? 'Moved more than priced: ' + more.map(function (x) { return x.sym + ' (' + x.used.toFixed(2) + '\u00d7)'; }).join(', ') + '. ' : '')
        + (less.length ? 'Moved less: ' + less.map(function (x) { return x.sym + ' (' + x.used.toFixed(2) + '\u00d7)'; }).join(', ') + '.' : '')
        + (M.em.n < M.em.minN * 3 ? ' Each name has only a few days graded, so no name\u2019s pattern can be judged yet.' : '') });
    } else s.push({ k: 'Moves vs what options priced', t: 'No priced moves finished grading this week.' });
    return s;
  }

  function tables(M) {
    var h = '';
    h += '<details class="wr-t"><summary>Every name\u2019s week (' + M.moves.length + ')</summary><div class="wr-scroll"><table><thead><tr><th>Name</th><th>Week</th><th>Close</th><th>Range</th><th>Above 50-day</th></tr></thead><tbody>'
      + M.moves.map(function (x) { return '<tr><td class="wr-n">' + esc(x.sym) + '</td><td class="' + (x.pct >= 0 ? 'g' : 'r') + '">' + pct(x.pct) + '</td><td>' + m(x.to) + '</td><td>' + m(x.lo) + ' to ' + m(x.hi) + '</td><td>' + (x.above50 == null ? '\u2014' : x.above50 ? 'Yes' : 'No') + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    if (M.closed.length) h += '<details class="wr-t"><summary>Paper plays closed (' + M.closed.length + ')</summary><div class="wr-scroll"><table><thead><tr><th>Name</th><th>Side</th><th>In \u2192 out</th><th>How</th><th>Option</th><th>Price</th><th>Time</th><th>Vol</th></tr></thead><tbody>'
      + M.closed.map(function (x) { return '<tr><td class="wr-n">' + esc(x.sym) + '</td><td>' + esc(x.side) + '</td><td>' + m(x.entry) + ' \u2192 ' + m(x.exit) + '</td><td>' + esc(x.how) + '</td><td class="' + (x.usd >= 0 ? 'g' : 'r') + '">' + pct(x.optPct) + ' (' + usd(x.usd) + ')</td><td>' + usd(x.parts.price) + '</td><td>' + usd(x.parts.time) + '</td><td>' + usd(x.parts.vol) + '</td></tr>'; }).join('') + '</tbody></table></div><p class="wr-sub">Price, time and volatility are the parts of each result, as on the <a href="play-lessons.html">Play lessons</a> page.</p></details>';
    if (M.em.names.length) h += '<details class="wr-t"><summary>Moves vs priced, by name (' + M.em.names.length + ')</summary><div class="wr-scroll"><table><thead><tr><th>Name</th><th>Days graded</th><th>Inside the range</th><th>Real move \u00f7 priced</th></tr></thead><tbody>'
      + M.em.names.map(function (x) { return '<tr><td class="wr-n">' + esc(x.sym) + '</td><td>' + x.n + '</td><td>' + x.inside + ' of ' + x.n + '</td><td class="' + (x.used > 1 ? 'r' : 'g') + '">' + x.used.toFixed(2) + '\u00d7</td></tr>'; }).join('') + '</tbody></table></div><p class="wr-sub">Each row is a daily at-the-money straddle priced at one close and checked at the next expiry. Above 1\u00d7, the stock moved more than options priced.</p></details>';
    return h;
  }

  function render(el, M, opts) {
    opts = opts || {};
    var W = M.week;
    var nav = '<div class="wr-nav"><a href="#' + M.prevMon + '" data-w="' + M.prevMon + '">\u2039 Week before</a>' + (M.hasNext ? '<a href="#' + M.nextMon + '" data-w="' + M.nextMon + '">Week after \u203a</a>' : '') + '</div>';
    el.innerHTML = '<div class="wr-head"><div><div class="wr-week">Week of ' + esc(weekLabel(W)) + '</div><div class="wr-sub">Written from the ' + esc(day(W.last)) + ' close. About 15 minutes delayed data.</div></div>'
      + (typeof window !== 'undefined' && window.Share ? window.Share.button('Share this week') : '') + '</div>'
      + (W.days.length ? '' : '<p class="wr-note">The market was closed all of this week.</p>')
      + (M.recordStart && W.last < M.recordStart ? '<p class="wr-note">The paper record and the priced-move grading started on ' + esc(day(M.recordStart)) + ', so this week shows only what the market did.</p>' : '')
      + '<dl class="wr-story">' + plain(M).map(function (x) { return '<dt>' + esc(x.k) + '</dt><dd>' + esc(x.t) + '</dd>'; }).join('') + '</dl>'
      + '<p class="wr-lesson"><b>Lesson of the week:</b> ' + esc(M.lesson) + '</p>'
      + tables(M) + nav
      + '<p class="wr-foot">Paper practice only. The plays and picks come from rules that lost money in their back-tests; one week shows what happened, not what comes next. Not advice; this site never places a trade.</p>';
    var sb = el.querySelector && el.querySelector('.sh-open'); if (sb && window.Share) sb.onclick = function () { window.Share.open(shareSpec(M)); };
    if (opts.onWeek && el.querySelectorAll) Array.prototype.forEach.call(el.querySelectorAll('.wr-nav a'), function (a) { a.onclick = function (e) { e.preventDefault(); opts.onWeek(a.getAttribute('data-w')); }; });
  }

  function shareSpec(M) {
    var W = M.week, S = (typeof window !== 'undefined' && window.Share) ? window.Share : null;
    var base = (S && S.SITE) || 'https://options.bpleone.com/';
    var sp = M.spy ? 'SPY ' + pct(M.spy.pct) : '', qq = M.qqq ? 'QQQ ' + pct(M.qqq.pct) : '';
    return { kind: 'week', sym: 'week', title: 'Week of ' + md(W.first) + ' to ' + md(W.last) + ': ' + [sp, qq].filter(Boolean).join(', '), tone: M.spy && M.spy.pct < 0 ? 'down' : 'up',
      lines: [M.up + ' of ' + M.moves.length + ' names up \u00b7 ' + M.closed.length + ' paper play' + (M.closed.length === 1 ? '' : 's') + ' closed, ' + usd(M.closedUsd),
        M.em.n ? M.em.inside + ' of ' + M.em.n + ' daily moves stayed inside what options priced' : 'No priced moves graded'],
      bars: M.spyBars && M.spyBars.length ? M.spyBars : null, asOf: 'Data: the ' + day(W.last) + ' close', url: base + 'week.html#' + W.mon,
      text: 'Week of ' + md(W.first) + ' to ' + md(W.last) + ' in review (paper practice only, not advice)' };
  }

  var api = { model: model, render: render, pickWeek: pickWeek, plain: plain, shareSpec: shareSpec };
  if (node) module.exports = api;
  if (typeof window !== 'undefined') window.WeekReview = api;
})();
