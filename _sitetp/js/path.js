/* Your path (12/27). The lessons, the daily drill and the Practice page in one order, from a first chart to reading an
   options play. Each stage says what you'll be able to do after it, ticks itself off from what was actually done in
   this browser (lesson quick checks answered right: ln_done; drill answers by skill: drill.v1; practice trades:
   pr_state_v1; How options work quick checks: ob_done; Play lessons read and What if? used: opt_seen) and the page
   names one next step, using the weakest drill skill. All of it stays in this browser. Finishing the
   path means you can read the site; it does not mean the rules make money. */
(function () {
  'use strict';
  var TITLES = ['Reading a price bar', 'Trend and moving averages', 'RSI: momentum', 'MACD: momentum turning', 'How much it swings', 'Support and resistance', 'Putting it together', 'Risk: stops and size'];
  var SKILL = { trend: 'Trend', rsi: 'RSI', macd: 'MACD', level: 'Levels', stop: 'Stops' }, LESSON = { trend: 2, rsi: 3, macd: 4, level: 6, stop: 8 };
  var OB = ['Calls and puts', 'Strike and expiry', 'Premium and the most you can lose', 'Why time costs you', 'Implied volatility', 'The bid-ask gap', 'Reading a paper play'];
  var NEED_N = 5, NEED_ACC = 0.7;   // a drill skill counts once 5+ of its last 10 answers exist and 70% or more are right
  var STAGES = [
    { key: 'chart', name: 'Read a chart', can: 'Say whether a chart is going up, down or sideways, and why.', lessons: [1, 2], skills: ['trend'] },
    { key: 'momentum', name: 'Read momentum', can: 'Tell when a move is getting tired, and when it is turning.', lessons: [3, 4], skills: ['rsi', 'macd'] },
    { key: 'levels', name: 'Swings and levels', can: 'Know how far a stock normally moves in a day, and find the prices where it tends to stall.', lessons: [5, 6], skills: ['level'] },
    { key: 'plan', name: 'Put it together with a plan', can: 'Read a chart start to finish and set a stop before any trade.', lessons: [7, 8], skills: ['stop'] },
    { key: 'practice', name: 'Make practice trades', can: 'Place a paper trade with a stop, a target and a reason, and see how it ends.', practice: { trades: 3, closed: 1 }, also: { label: 'Also try: Replay a month', href: 'month-replay.html?day', how: 'a real past month with the name hidden; optional, it does not change this stage' } },
    { key: 'basics', name: 'How options work', can: 'Say what a call and a put are, what one costs, the most a buyer can lose, and why time and volatility change the price.', ob: [1, 2, 3, 4, 5, 6, 7] },
    { key: 'options', name: 'Read an options play', can: 'Look at an options play and say what it costs, where it gets out, and what time and volatility do to it.', seen: true, practice: { options: 1 } }
  ];

  // done: ln_done object; skills: Drill.stats(...).skills ([{type, n, acc}]); weak: Drill.stats(...).weak; pr: pr_state_v1
  // obDone: ob_done object; seen: opt_seen ({ pl: day, wf: day })
  function model(inp) {
    var done = inp.done || {}, ob = inp.obDone || {}, seen = inp.seen || {}, sk = {}; (inp.skills || []).forEach(function (s) { sk[s.type] = s; });
    var pr = inp.pr || { open: [], closed: [] }, all = (pr.open || []).concat(pr.closed || []);
    var opt = all.filter(function (t) { return t.kind === 'call' || t.kind === 'put'; }).length;
    var stages = STAGES.map(function (S) {
      var items = [];
      (S.lessons || []).forEach(function (n) { items.push({ kind: 'lesson', n: n, label: 'Lesson ' + n + ': ' + TITLES[n - 1], ok: !!done[n], href: 'learn.html#l' + n, how: 'answer its quick check right' }); });
      (S.skills || []).forEach(function (t) {
        var s = sk[t] || { n: 0, acc: null }, ok = s.n >= NEED_N && s.acc >= NEED_ACC;
        items.push({ kind: 'skill', type: t, label: 'Drill: ' + SKILL[t], ok: ok, href: 'drill.html', n: s.n, acc: s.acc,
          how: s.n ? Math.round(s.acc * s.n) + ' of your last ' + s.n + ' right; needs ' + NEED_N + '+ answers at 70%' : 'not tried yet; needs ' + NEED_N + '+ answers at 70%' });
      });
      (S.ob || []).forEach(function (n) { items.push({ kind: 'olesson', n: n, label: 'Options lesson ' + n + ': ' + OB[n - 1], ok: !!ob[n], href: 'options-basics.html#o' + n, how: 'answer its quick check right' }); });
      if (S.seen) {
        items.push({ kind: 'seen', key: 'pl', label: 'Read a Play lesson', ok: !!seen.pl, href: 'play-lessons.html', how: seen.pl ? 'read' : 'open the Play lessons page' });
        items.push({ kind: 'seen', key: 'wf', label: 'Try What if? on a play', ok: !!seen.wf, href: 'open-plays.html', how: seen.wf ? 'tried' : 'open What if? on any open play' });
      }
      if (S.practice && S.practice.trades) {
        items.push({ kind: 'practice', label: 'Practice trades made', ok: all.length >= S.practice.trades, have: all.length, need: S.practice.trades, href: 'practice.html', how: all.length + ' of ' + S.practice.trades });
        items.push({ kind: 'practice', label: 'Practice trades finished', ok: (pr.closed || []).length >= S.practice.closed, have: (pr.closed || []).length, need: S.practice.closed, href: 'practice.html', how: (pr.closed || []).length + ' of ' + S.practice.closed + ' (by stop, target, expiry or by you)' });
      }
      if (S.practice && S.practice.options) items.push({ kind: 'practice', label: 'A practice call or put', ok: opt >= 1, have: opt, need: 1, href: 'practice.html', how: opt ? opt + ' made' : 'none yet' });
      var nOk = items.filter(function (x) { return x.ok; }).length;
      // 12/27: an optional extra (Replay a month), shown under the stage but never counted toward it.
      var also = S.also ? { label: S.also.label, href: S.also.href, how: inp.replays ? inp.replays + ' played in this browser' : S.also.how } : null;
      return { key: S.key, name: S.name, can: S.can, items: items, nOk: nOk, ok: nOk === items.length, also: also };
    });
    var cur = stages.filter(function (s) { return !s.ok; })[0] || null;
    return { stages: stages, current: cur ? cur.key : null, doneCount: stages.filter(function (s) { return s.ok; }).length, next: next(cur, inp.weak), weak: inp.weak || null, started: !!(Object.keys(done).length || Object.keys(ob).length || seen.pl || seen.wf || all.length || (inp.skills || []).some(function (s) { return s.n; })) };
  }

  // The one next thing to do. Inside the current stage: a missing lesson first; for the drill, the weakest skill if one
  // shows up (re-read its lesson, then drill); then the practice steps.
  function next(cur, weak) {
    if (!cur) return { text: 'You have finished the path. Keep the daily drill going and compare your paper plays with the record.', href: 'drill.html', go: 'Today\u2019s drill' };
    var miss = cur.items.filter(function (x) { return !x.ok; });
    var oles = miss.filter(function (x) { return x.kind === 'olesson'; })[0];
    if (oles) return { text: 'Read options lesson ' + oles.n + ', \u201c' + OB[oles.n - 1] + '\u201d, and answer its quick check at the end.', href: oles.href, go: 'Open options lesson ' + oles.n };
    var sn = miss.filter(function (x) { return x.kind === 'seen'; })[0];
    if (sn && sn.key === 'pl') return { text: 'Read one Play lesson: a finished paper play explained, with what price, time and volatility did to the option.', href: 'play-lessons.html', go: 'Open Play lessons' };
    if (sn) return { text: 'On Open plays, open \u201cWhat if?\u201d on any play and move the price and the day to see what the option would be worth.', href: 'open-plays.html', go: 'Open plays' };
    var les = miss.filter(function (x) { return x.kind === 'lesson'; })[0];
    if (les) return { text: 'Read lesson ' + les.n + ', \u201c' + TITLES[les.n - 1] + '\u201d, and answer its quick check at the end.', href: les.href, go: 'Open lesson ' + les.n };
    var sk = miss.filter(function (x) { return x.kind === 'skill'; });
    if (sk.length) {
      if (weak && weak.type) return { text: 'Your weakest drill skill is ' + SKILL[weak.type] + ' (' + Math.round(weak.acc * weak.n) + ' of your last ' + weak.n + ' right). Re-read lesson ' + LESSON[weak.type] + ', then do today\u2019s drill.', href: 'learn.html#l' + LESSON[weak.type], go: 'Re-read lesson ' + LESSON[weak.type], also: { href: 'drill.html', go: 'Then the drill' } };
      return { text: 'Do today\u2019s drill: five real past charts in about two minutes. ' + sk.map(function (x) { return x.label.replace('Drill: ', ''); }).join(' and ') + ' need' + (sk.length === 1 ? 's' : '') + ' more answers.', href: 'drill.html', go: 'Today\u2019s drill' };
    }
    var p = miss[0];
    if (p.label === 'A practice call or put') return { text: 'On the Practice page, make one paper call or put with a stop and a reason.', href: 'practice.html', go: 'Open Practice' };
    return { text: 'On the Practice page, make a paper trade with a stop, a target and a reason (' + p.how + ').', href: 'practice.html', go: 'Open Practice' };
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function render(el, M) {
    var N = M.next;
    var h = '<div class="yp-next"><div class="yp-k">Your next step</div><p>' + esc(N.text) + '</p><a class="yp-go" href="' + esc(N.href) + '">' + esc(N.go) + ' \u203a</a>'
      + (N.also ? ' <a class="yp-go yp-go2" href="' + esc(N.also.href) + '">' + esc(N.also.go) + ' \u203a</a>' : '') + '</div>'
      + '<p class="yp-sum"><b>' + M.doneCount + ' of ' + M.stages.length + '</b> stages done' + (M.started ? '' : '. Nothing done in this browser yet, so you start at stage 1') + '. Progress comes from what you have done on this device and is never sent anywhere.</p>'
      + '<ol class="yp-list">' + M.stages.map(function (s, i) {
        var state = s.ok ? 'done' : s.key === M.current ? 'now' : 'later';
        return '<li class="yp-stage ' + state + '"><div class="yp-top"><span class="yp-n">' + (s.ok ? '\u2713' : i + 1) + '</span><div><div class="yp-name">' + esc(s.name) + '</div>'
          + '<div class="yp-can">After this you can: ' + esc(s.can) + '</div></div><span class="yp-st">' + (s.ok ? 'Done' : s.key === M.current ? 'You are here' : s.nOk + ' of ' + s.items.length) + '</span></div>'
          + '<ul class="yp-items">' + s.items.map(function (x) { return '<li class="' + (x.ok ? 'ok' : '') + '"><span>' + (x.ok ? '\u2713' : '\u25cb') + '</span><a href="' + esc(x.href) + '">' + esc(x.label) + '</a> <i>' + esc(x.ok ? (x.kind === 'lesson' || x.kind === 'olesson' ? 'quick check right' : x.how) : x.how) + '</i></li>'; }).join('') + '</ul>'
          + (s.also ? '<p class="yp-also"><a href="' + esc(s.also.href) + '">' + esc(s.also.label) + '</a> <i>' + esc(s.also.how) + '</i></p>' : '')
          + '</li>';
      }).join('') + '</ol>'
      + '<p class="yp-foot">Finishing the path means you can read the charts and the plays on this site. It does not mean the rules make money: they have no proven edge, and the plays are paper practice only.</p>';
    el.innerHTML = h;
  }

  var api = { model: model, render: render, next: next, STAGES: STAGES, OB: OB, NEED_N: NEED_N, NEED_ACC: NEED_ACC };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.YourPath = api;
})();
