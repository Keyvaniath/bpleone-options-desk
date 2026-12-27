/* Replay of the day (12/27). Everyone who opens the site on the same day (US Eastern date) gets the same hidden month
   from data/replay/, worked out from the date alone, so no server is needed: day number N counts days from EPOCH,
   and each run through the bank is shuffled with a fixed seed, so no month repeats until all of them have been used.
   The name and dates of today's month stay hidden until tomorrow; yesterday's answer opens today.
   A finished daily can be shared as an image and link with the result, what holding the stock did and the number of
   trades, and nothing that gives the month away (no name, dates, prices or chart).
   Streak and past daily results are kept in this browser only (replay_daily_v1). No leaderboard, accounts or prizes. */
(function () {
  'use strict';
  var KEY = 'replay_daily_v1', EPOCH = '2026-12-27', TZ = 'America/New_York';

  // ---- which day it is (Eastern), and which month that day plays
  function etDate(now) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now || new Date()); }
    catch (e) { return (now || new Date()).toISOString().slice(0, 10); }
  }
  function dayNum(date) { return Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(EPOCH + 'T12:00:00Z')) / 864e5) + 1; }
  function dateOf(n) { return new Date(Date.parse(EPOCH + 'T12:00:00Z') + (n - 1) * 864e5).toISOString().slice(0, 10); }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function order(len, cycle) { var o = [], r = rng(0x5EED + cycle * 7919), i, j, t; for (i = 0; i < len; i++) o.push(i); for (i = len - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = o[i]; o[i] = o[j]; o[j] = t; } return o; }
  function pick(index, n) {
    var list = (index.start || []).slice().sort(), len = list.length; if (!len || n < 1) return null;
    var k = n - 1, cycle = Math.floor(k / len);
    return list[order(len, cycle)[k % len]];
  }

  // ---- saved results, this browser only
  function load(store) { try { var s = JSON.parse((store || localStorage).getItem(KEY) || 'null'); if (s && s.v === 1) { s.days = s.days || {}; s.answers = s.answers || {}; return s; } } catch (e) {} return { v: 1, days: {}, answers: {}, live: null, last: null }; }
  function save(s, store) { try { (store || localStorage).setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  // Days held a position: for each replay day, 'c' or 'p' if a call or put was held through that day's move, else '-'.
  function strip(g) {
    return g.days.map(function (d) {
      var t = g.trades.filter(function (x) { return x.boughtN < d.n && x.soldN >= d.n; })[0];
      return t ? (t.side === 'call' ? 'c' : 'p') : '-';
    }).join('');
  }
  function record(saved, n, g, tr) {   // tr: Replay.detail(g), each trade in a few numbers (What your replays say)
    saved.days[n] = { pnl: g.result.pnl, hold: g.result.hold, holdPct: g.result.holdPct, trades: g.result.trades, lesson: g.lesson.key, strip: strip(g), end: g.end || null, tr: tr || [] };
    saved.live = null; saved.last = { n: n, g: g };
    return saved;
  }
  function remember(saved, n, rv) { if (rv && rv.sym) saved.answers[n] = { sym: rv.sym, name: rv.name, from: rv.from, to: rv.to, holdPct: Math.round((rv.realLast / rv.realFirst - 1) * 1000) / 10 }; return saved; }
  // Days in a row with the daily finished, ending today (or yesterday, if today is not played yet), and the best run.
  function streak(saved, today) {
    var d = saved.days || {}, cur = 0, n = d[today] ? today : today - 1;
    while (d[n]) { cur++; n--; }
    var keys = Object.keys(d).map(Number).sort(function (a, b) { return a - b; }), best = 0, run = 0, prev = null;
    keys.forEach(function (k) { run = prev != null && k === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = k; });
    return { current: cur, best: best, played: keys.length, beatHold: keys.filter(function (k) { return d[k].pnl > d[k].hold; }).length };
  }
  function recent(saved, today, max) {
    return Object.keys(saved.days || {}).map(Number).filter(function (k) { return k <= today; }).sort(function (a, b) { return b - a; }).slice(0, max || 10)
      .map(function (k) { return Object.assign({ n: k, date: dateOf(k), answer: k < today ? saved.answers[k] || null : null }, saved.days[k]); });
  }

  // ---- the share card: result, holding the stock, trades, and the days in a trade. Nothing that names the month.
  function usd(x) { return (x >= 0 ? '+$' : '\u2212$') + Math.abs(Math.round(x)).toLocaleString('en-US'); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function shareSpec(n, r, site) {
    var t = r.trades, beat = r.pnl > r.hold;
    return { kind: 'replay', sym: 'Replay #' + n, title: 'Replay of the day #' + n + ': ' + usd(r.pnl) + ' with options', tone: r.pnl > 0 ? 'up' : r.pnl < 0 ? 'down' : 'flat',
      lines: ['Holding the stock: ' + usd(r.hold) + ' (' + (r.holdPct >= 0 ? '+' : '\u2212') + Math.abs(r.holdPct).toFixed(1) + '%) \u00b7 ' + (beat ? 'beat holding' : r.pnl === r.hold ? 'tied holding' : 'behind holding'),
        t + ' trade' + (t === 1 ? '' : 's') + ' over 21 trading days \u00b7 pretend $10,000 \u00b7 same hidden month for everyone today'],
      strip: r.strip, asOf: day(dateOf(n)), url: (site || 'https://options.bpleone.com/') + 'month-replay.html?day=' + n,
      foot: 'options.bpleone.com \u00b7 pretend money, estimated option prices \u00b7 Practice only, not advice',
      text: 'Replay of the day #' + n + ': ' + usd(r.pnl) + ' with practice options; holding the stock was ' + usd(r.hold) + '. ' + t + ' trade' + (t === 1 ? '' : 's') + '. Same hidden month, can you beat it? (pretend money, practice only)' };
  }

  var api = { KEY: KEY, EPOCH: EPOCH, etDate: etDate, dayNum: dayNum, dateOf: dateOf, order: order, pick: pick, load: load, save: save, strip: strip, record: record, remember: remember, streak: streak, recent: recent, shareSpec: shareSpec, usd: usd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ReplayDaily = api;
})();
