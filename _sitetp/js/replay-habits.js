/* What your replays say (12/27). Reads this browser's own replay results (Replay a month: replay_v1; Replay of the day:
   replay_daily_v1) and says in plain words which habit has cost the most, with the count behind every statement and a
   link to the lesson for it. Nothing is said until there are enough replays to judge (MIN_REPLAYS finished replays with
   trades and MIN_TRADES trades), and a habit is named only when at least MIN_GROUP trades show it.
   Each estimate is in pretend dollars on estimated option prices:
   - holding past the stop: what selling at the close of the first day through the stop would have brought, minus what
     the trade actually got (losing trades only);
   - selling winners early: the best the same option was worth at a later close before expiry, minus what you got
     (winners you sold yourself, only when the later value was at least 1.5 times what you got);
   - trading too often: how much worse replays with 4 or more trades did than replays with 1 or 2, times how many busy
     replays there were;
   - buying against the trend / chasing a big day: how much worse those trades did than your other trades, times how many;
   - time decay: what time alone took from losing trades where the stock moved your way.
   Results that are only totals (saved before trade details were kept) are counted but cannot be judged.
   A good record here is not evidence of real-money skill. */
(function () {
  'use strict';
  var MIN_REPLAYS = 5, MIN_TRADES = 8, MIN_GROUP = 3;

  function collect(free, daily) {
    var out = [];
    ((free && free.played) || []).forEach(function (p) { out.push({ kind: 'month', pnl: p.pnl, hold: p.hold, trades: p.trades, tr: p.tr || null }); });
    var d = (daily && daily.days) || {};
    Object.keys(d).forEach(function (k) { out.push({ kind: 'daily', n: +k, pnl: d[k].pnl, hold: d[k].hold, trades: d[k].trades, tr: d[k].tr || null }); });
    return out;
  }
  function sum(a, f) { return a.reduce(function (s, x) { return s + f(x); }, 0); }
  function avg(a, f) { return a.length ? sum(a, f) / a.length : null; }
  function sg(x) { return (x > 0 ? '+' : '') + usd(x); }   // a result, with its sign
  function usd(x) { return (x < 0 ? '\u2212$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US'); }
  function plural(n, w, ws) { return n + ' ' + (n === 1 ? w : (ws || w + 's')); }

  function analyze(free, daily) {
    var all = collect(free, daily), withTr = all.filter(function (r) { return r.tr; }), judged = withTr.filter(function (r) { return r.tr.length; });
    var T = []; judged.forEach(function (r) { r.tr.forEach(function (t) { T.push(t); }); });
    var res = { played: all.length, old: all.length - withTr.length, judged: judged.length, trades: T.length, need: { replays: MIN_REPLAYS, trades: MIN_TRADES },
      enough: judged.length >= MIN_REPLAYS && T.length >= MIN_TRADES, habits: [], trader: null };
    if (!T.length) return res;

    var wins = T.filter(function (t) { return t.pnl > 0; }), losses = T.filter(function (t) { return t.pnl <= 0; });
    var held = function (t) { return t.x - t.b; };
    res.trader = { trades: T.length, winRate: wins.length / T.length, wins: wins.length, losses: losses.length,
      avgWin: avg(wins, function (t) { return t.pnl; }), avgLoss: avg(losses, function (t) { return t.pnl; }),
      daysWin: avg(wins, held), daysLoss: avg(losses, held), timeCost: avg(T, function (t) { return t.time; }), timeTotal: sum(T, function (t) { return t.time; }),
      total: sum(T, function (t) { return t.pnl; }), expired: T.filter(function (t) { return t.why === 'exp'; }).length,
      perReplay: T.length / judged.length, hold: sum(judged, function (r) { return r.hold; }), result: sum(judged, function (r) { return r.pnl; }) };
    if (!res.enough) return res;

    var H = [];
    // 1. holding losers past the stop
    var past = losses.filter(function (t) { return t.stop && t.atStop != null; });
    if (past.length >= MIN_GROUP) {
      var c1 = sum(past, function (t) { return Math.max(0, t.atStop - t.got); });
      if (c1 > 0) H.push({ key: 'stop', title: 'Holding losers past the stop', cost: c1, n: past.length, of: losses.length,
        text: 'In ' + past.length + ' of your ' + plural(losses.length, 'losing trade') + ' the stock went through the stop and you kept holding. Selling at the close of that day would have kept about ' + usd(c1) + ' more in total.',
        href: 'learn.html#l8', link: 'Lesson 8: stops and size' });
    }
    // 2. selling winners early
    var early = wins.filter(function (t) { return t.why === 'sold' && t.later != null && t.later >= 1.5 * t.got; }), soldWins = wins.filter(function (t) { return t.why === 'sold'; });
    if (early.length >= MIN_GROUP) {
      var c2 = sum(early, function (t) { return t.later - t.got; });
      H.push({ key: 'early', title: 'Selling winners early', cost: c2, n: early.length, of: soldWins.length,
        text: 'In ' + early.length + ' of the ' + plural(soldWins.length, 'winning trade') + ' you sold yourself, the same option was later worth at least half as much again before it expired: about ' + usd(c2) + ' left on the table in total. A target set before the trade (1.5 times the daily swing on this site) gives a reason to stay in.',
        href: 'learn.html#l7', link: 'Lesson 7: putting it together' });
    }
    // 3. trading too often
    var busy = judged.filter(function (r) { return r.tr.length >= 4; }), calm = judged.filter(function (r) { return r.tr.length <= 2; });
    if (busy.length >= MIN_GROUP && calm.length >= MIN_GROUP) {
      var gap = avg(calm, function (r) { return r.pnl; }) - avg(busy, function (r) { return r.pnl; });
      if (gap > 0) H.push({ key: 'often', title: 'Trading too often', cost: gap * busy.length, n: busy.length, of: judged.length,
        text: 'Your ' + plural(busy.length, 'replay') + ' with 4 or more trades ended' + sg(avg(busy, function (r) { return r.pnl; })) + ' on average; your ' + plural(calm.length, 'replay') + ' with 1 or 2 trades ended' + sg(avg(calm, function (r) { return r.pnl; })) + '. Every option trade pays for time, so each one needs a reason.',
        href: 'learn.html#l7', link: 'Lesson 7: putting it together' });
    }
    // 4. buying against the trend (calls under the 20-day average, puts above it)
    var ag = T.filter(function (t) { return t.ag; }), wt = T.filter(function (t) { return !t.ag; });
    if (ag.length >= MIN_GROUP && wt.length >= MIN_GROUP) {
      var d4 = avg(wt, function (t) { return t.pnl; }) - avg(ag, function (t) { return t.pnl; });
      var agc = ag.filter(function (t) { return t.s === 'c'; }).length;
      if (d4 > 0) H.push({ key: 'trend', title: agc >= ag.length - agc ? 'Buying calls in downtrends' : 'Buying against the trend', cost: d4 * ag.length, n: ag.length, of: T.length,
        text: ag.length + ' of your ' + plural(T.length, 'trade') + ' went against the 20-day average (' + [agc ? plural(agc, 'call') + ' with the stock below it' : '', ag.length - agc ? plural(ag.length - agc, 'put') + ' with it above' : ''].filter(Boolean).join(', ') + '). They averaged' + sg(avg(ag, function (t) { return t.pnl; })) + ' a trade, against' + sg(avg(wt, function (t) { return t.pnl; })) + ' for your other trades.',
        href: 'learn.html#l2', link: 'Lesson 2: trend and moving averages' });
    }
    // 5. chasing a big day
    var ch = T.filter(function (t) { return t.chase; }), nc = T.filter(function (t) { return !t.chase; });
    if (ch.length >= MIN_GROUP && nc.length >= MIN_GROUP) {
      var d5 = avg(nc, function (t) { return t.pnl; }) - avg(ch, function (t) { return t.pnl; });
      if (d5 > 0) H.push({ key: 'chase', title: 'Chasing a big day', cost: d5 * ch.length, n: ch.length, of: T.length,
        text: ch.length + ' of your ' + plural(T.length, 'trade') + ' were bought right after a day that moved more than one daily swing the same way. They averaged' + sg(avg(ch, function (t) { return t.pnl; })) + ' a trade, against' + sg(avg(nc, function (t) { return t.pnl; })) + ' for the rest.',
        href: 'learn.html#l5', link: 'Lesson 5: how much it swings' });
    }
    // 6. time decay on trades that were right
    var rightLoss = losses.filter(function (t) { return t.right && t.time < 0; });
    if (rightLoss.length >= MIN_GROUP) {
      var c6 = sum(rightLoss, function (t) { return -t.time; });
      H.push({ key: 'time', title: 'Right on the stock, beaten by time', cost: c6, n: rightLoss.length, of: losses.length,
        text: 'In ' + rightLoss.length + ' of your ' + plural(losses.length, 'losing trade') + ' the stock moved your way and the option still lost. Time alone took about ' + usd(c6) + ' from those trades. A short-dated option needs a move that is big and quick.',
        href: 'options-basics.html#o4', link: 'Options lesson 4: why time costs you' });
    }
    res.habits = H.sort(function (a, b) { return b.cost - a.cost; });
    return res;
  }

  // ---- drawing
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function days(x) { return x == null ? '\u2014' : (Math.round(x * 10) / 10) + ' day' + (Math.round(x * 10) === 10 ? '' : 's'); }
  var CAVEAT = 'This reads only replays played in this browser, with pretend money and estimated option prices (no bid-ask gap, fills at the close). A good record here does not show real-money skill, and a bad one says more about habits than about you.';
  function render(R) {
    var h = '';
    if (!R.played) return '<p class="rh-big">No replays in this browser yet.</p><p>Play a few months of Replay a month or Replay of the day, then come back: this page reads your own results and says which habit costs you most.</p><p><a class="rh-go" href="month-replay.html?day">Play today\u2019s replay \u203a</a></p><p class="rh-sub">' + esc(CAVEAT) + '</p>';
    if (!R.enough) {
      h += '<p class="rh-big">Not enough replays to judge yet.</p><p>This page waits for at least ' + R.need.replays + ' finished replays with trades and ' + R.need.trades + ' trades, so one lucky or unlucky month does not decide it. You have <b>' + plural(R.judged, 'replay') + '</b> with trades and <b>' + plural(R.trades, 'trade') + '</b>.' + (R.old ? ' ' + plural(R.old, 'older replay') + ' saved only a total, so ' + (R.old === 1 ? 'it' : 'they') + ' cannot be judged.' : '') + '</p><p><a class="rh-go" href="month-replay.html?day">Play today\u2019s replay \u203a</a> <a class="rh-go" href="month-replay.html">Play any month \u203a</a></p>';
    } else if (!R.habits.length) {
      h += '<p class="rh-big">No costly habit stands out in your ' + plural(R.judged, 'replay') + ' (' + plural(R.trades, 'trade') + ').</p><p>None of the habits this page looks for showed up in at least ' + MIN_GROUP + ' trades with a cost. That can change as you play more.</p>';
    } else {
      var top = R.habits[0];
      h += '<p class="rh-k">From ' + plural(R.judged, 'replay') + ' and ' + plural(R.trades, 'trade') + ' in this browser</p><p class="rh-big">What costs you most: <b>' + esc(top.title.toLowerCase()) + '</b>, about ' + usd(top.cost) + ' in pretend money.</p>'
        + '<ol class="rh-list">' + R.habits.map(function (x) { return '<li><div class="rh-t"><b>' + esc(x.title) + '</b><span>about ' + usd(x.cost) + ' \u00b7 ' + x.n + ' of ' + x.of + '</span></div><p>' + esc(x.text) + '</p><a href="' + esc(x.href) + '">' + esc(x.link) + ' \u203a</a></li>'; }).join('') + '</ol>';
      if (R.old) h += '<p class="rh-sub">' + plural(R.old, 'older replay') + ' saved only a total and ' + (R.old === 1 ? 'is' : 'are') + ' not counted here.</p>';
    }
    var t = R.trader;
    if (t) h += '<details class="rh-d"' + (R.enough ? '' : '') + '><summary>The numbers (for traders)</summary><div class="rh-grid">'
      + '<div><b>' + pct(t.winRate) + '</b><span>Trades that made money (' + t.wins + ' of ' + t.trades + ')</span></div>'
      + '<div><b>' + (t.avgWin != null ? usd(t.avgWin) : '\u2014') + '</b><span>Average win</span></div>'
      + '<div><b>' + (t.avgLoss != null ? usd(t.avgLoss) : '\u2014') + '</b><span>Average loss</span></div>'
      + '<div><b>' + days(t.daysWin) + '</b><span>Days held, winners</span></div>'
      + '<div><b>' + days(t.daysLoss) + '</b><span>Days held, losers</span></div>'
      + '<div><b>' + usd(t.timeCost) + '</b><span>Time cost a trade (' + usd(t.timeTotal) + ' in all)</span></div>'
      + '<div><b>' + (Math.round(t.perReplay * 10) / 10) + '</b><span>Trades a replay</span></div>'
      + '<div><b>' + t.expired + '</b><span>Options left to expire</span></div>'
      + '<div><b>' + usd(t.result) + '</b><span>Your total, against ' + usd(t.hold) + ' holding the stock</span></div>'
      + '</div><p class="rh-sub">Time cost: the part of each trade\u2019s result that came from the days passing, at the price and volatility of the day you bought (the same split as the end of each replay). Days held count trading days.</p></details>';
    return h + '<p class="rh-sub">' + esc(CAVEAT) + '</p>';
  }

  var api = { MIN_REPLAYS: MIN_REPLAYS, MIN_TRADES: MIN_TRADES, MIN_GROUP: MIN_GROUP, collect: collect, analyze: analyze, render: render, CAVEAT: CAVEAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ReplayHabits = api;
})();
