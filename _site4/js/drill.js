/* Daily chart drill (12/26). Two minutes a day for a beginner: five real past charts from the last six months, name
   and dates hidden, one question each from the lessons (trend, RSI, MACD, levels, where the stop goes). Each answer
   is graded by the same rule the lesson teaches, then the next ten days are shown, so reading a chart and guessing the
   future stay separate. Everyone gets the same five charts on a given day. Progress (score, streak, accuracy by skill)
   stays in this browser only. Pure functions for the tests; render() draws it. Practice only, never advice. */
(function () {
  'use strict';
  var SHOW = 60, AFTER = 10, PER_DAY = 5, KEY = 'drill.v1';
  var TYPES = ['trend', 'rsi', 'macd', 'level', 'stop'];
  var LESSON = { trend: 2, rsi: 3, macd: 4, level: 6, stop: 8 };
  var SKILL = { trend: 'Trend', rsi: 'RSI', macd: 'MACD', level: 'Levels', stop: 'Stops' };

  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function atr(b, i) { var s = 0, n = 0; for (var k = Math.max(1, i - 13); k <= i; k++) { var p = b[k - 1].c; s += Math.max(b[k].h - b[k].l, Math.abs(b[k].h - p), Math.abs(b[k].l - p)); n++; } return n ? s / n : null; }
  function hiLo(b, i) { var hi = -1e9, lo = 1e9; for (var k = i - 19; k <= i; k++) { hi = Math.max(hi, b[k].h); lo = Math.min(lo, b[k].l); } return { hi: hi, lo: lo }; }

  // The question for chart b at bar i, or null when the answer would be too close to call (so a round is never unfair).
  function question(type, b, i, R) {
    var x = b[i]; if (!x || x.s200 == null || x.e20 == null || x.s50 == null) return null;
    var A = atr(b, i); if (!(A > 0)) return null;
    if (type === 'trend') {
      var up = x.c > x.e20 && x.e20 > x.s50 && x.s50 > x.s200, dn = x.c < x.e20 && x.e20 < x.s50 && x.s50 < x.s200;
      var ans = up ? 0 : dn ? 1 : 2;
      return { type: type, q: 'What is the trend?', choices: ['Uptrend', 'Downtrend', 'Mixed, no clean trend'], answer: ans, lines: ['e20', 's50', 's200'],
        why: 'Price ' + x.c.toFixed(2) + ', 20-day ' + x.e20.toFixed(2) + ', 50-day ' + x.s50.toFixed(2) + ', 200-day ' + x.s200.toFixed(2) + '. '
          + (up ? 'Price above the 20 above the 50 above the 200 is the clean uptrend stack.' : dn ? 'Price below the 20 below the 50 below the 200 is the clean downtrend stack.' : 'The lines are not stacked in order, so the trend is mixed.') };
    }
    if (type === 'rsi') {
      var v = x.rsi; if (v == null) return null;
      if ([30, 50, 70].some(function (e) { return Math.abs(v - e) < 2; })) return null;
      return { type: type, q: 'Where is RSI on the last day?', choices: ['Above 70: stretched up', '50 to 70: buyers ahead', '30 to 50: sellers ahead', 'Below 30: stretched down'],
        answer: v > 70 ? 0 : v > 50 ? 1 : v > 30 ? 2 : 3, pane: 'rsi', why: 'RSI(14) was ' + v.toFixed(1) + ' on the last day shown.' };
    }
    if (type === 'macd') {
      if (x.macd == null || x.sig == null || Math.abs(x.macd - x.sig) < 0.04 * A) return null;
      var above = x.macd > x.sig;
      return { type: type, q: 'On the last day, is the MACD line above or below its signal line?', choices: ['Above: momentum turning up', 'Below: momentum turning down'], answer: above ? 0 : 1, pane: 'macd',
        why: 'MACD ' + x.macd.toFixed(2) + ' vs signal ' + x.sig.toFixed(2) + ': ' + (above ? 'above' : 'below') + ', so the histogram bar is ' + (above ? 'above' : 'below') + ' zero.' };
    }
    if (type === 'level') {
      var h = hiLo(b, i), pos = (x.c - h.lo) / (h.hi - h.lo);
      if (!(h.hi > h.lo) || (pos > 0.35 && pos < 0.65)) return null;
      return { type: type, q: 'Is the price nearer its 20-day high or its 20-day low?', choices: ['Nearer the 20-day high', 'Nearer the 20-day low'], answer: pos >= 0.65 ? 0 : 1, levels: h,
        why: '20-day high ' + h.hi.toFixed(2) + ', low ' + h.lo.toFixed(2) + ', last close ' + x.c.toFixed(2) + ' (' + Math.round(pos * 100) + '% of the way up the range). Recent highs and lows often act as resistance and support.' };
    }
    if (type === 'stop') {
      var opts = [{ t: 'one ATR', p: x.c - A }, { t: 'a quarter ATR', p: x.c - 0.25 * A }, { t: 'three ATRs', p: x.c - 3 * A }];
      // shuffle the three prices so the right one is not always first
      for (var k = opts.length - 1; k > 0; k--) { var j = Math.floor(R() * (k + 1)); var tmp = opts[k]; opts[k] = opts[j]; opts[j] = tmp; }
      return { type: type, q: 'You buy at the last close, ' + x.c.toFixed(2) + '. The usual stop sits one ATR below (one ATR here is ' + A.toFixed(2) + ', a normal day\u2019s move). Where does it go?',
        choices: opts.map(function (o) { return '$' + o.p.toFixed(2); }), answer: opts.map(function (o) { return o.t; }).indexOf('one ATR'), atr: r2(A),
        why: 'One ATR below ' + x.c.toFixed(2) + ' is ' + (x.c - A).toFixed(2) + '. A quarter ATR is inside a normal day\u2019s noise and gets hit for no reason; three ATRs risks far more on every trade.' };
    }
    return null;
  }

  // The day's five rounds: same for everyone on that date. data: { SYM: bars[] }.
  function rounds(dateStr, data, n, extraSalt) {
    var syms = Object.keys(data).filter(function (s) { return (data[s] || []).length >= SHOW + AFTER + 1; }).sort();
    var R = rng(hash(dateStr + (extraSalt || ''))), out = [], used = {};
    var types = TYPES.slice(); for (var k = types.length - 1; k > 0; k--) { var j = Math.floor(R() * (k + 1)); var t = types[k]; types[k] = types[j]; types[j] = t; }
    for (var r = 0; r < (n || PER_DAY) && syms.length; r++) {
      var type = types[r % types.length], want = Math.floor(R() * 3);   // trend: aim for an even mix of up, down and mixed
      for (var tries = 0; tries < 120; tries++) {
        var s = syms[Math.floor(R() * syms.length)], b = data[s];
        var i = SHOW - 1 + Math.floor(R() * (b.length - AFTER - SHOW + 1));
        if (used[s + i]) continue;
        var q = question(type, b, i, R);
        if (!q) continue;
        if (type === 'trend' && tries < 90 && q.answer !== want) continue;
        used[s + i] = 1;
        var after = b.slice(i + 1, i + 1 + AFTER), endC = after.length ? after[after.length - 1].c : null;
        q.sym = s; q.i = i; q.endDay = b[i].d; q.bars = b.slice(i - SHOW + 1, i + 1); q.after = after;
        q.nextPct = endC ? r2((endC / b[i].c - 1) * 100) : null;
        out.push(q); break;
      }
    }
    return out;
  }

  // ---- progress (this browser only) ----
  function emptyP() { return { v: 1, days: {}, skills: {} }; }
  function loadP(store) { try { var j = JSON.parse((store || localStorage).getItem(KEY) || 'null'); return j && j.v === 1 ? j : emptyP(); } catch (e) { return emptyP(); } }
  function saveP(p, store) { try { (store || localStorage).setItem(KEY, JSON.stringify(p)); } catch (e) {} }
  function record(p, day, type, right, daily) {
    var s = p.skills[type] || (p.skills[type] = []); s.push(right ? 1 : 0); if (s.length > 60) s.shift();
    if (daily) { var d = p.days[day] || (p.days[day] = { score: 0, done: 0 }); d.done++; if (right) d.score++; }
    return p;
  }
  function addDays(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function stats(p, today) {
    var streak = 0, d = today;
    if (!(p.days[d] && p.days[d].done >= PER_DAY)) d = addDays(d, -1);
    while (p.days[d] && p.days[d].done >= PER_DAY) { streak++; d = addDays(d, -1); }
    function acc(from, to) { var s = 0, n = 0; for (var k = from; k <= to; k++) { var x = p.days[addDays(today, -k)]; if (x && x.done) { s += x.score; n += x.done; } } return n ? s / n : null; }
    var skills = TYPES.map(function (t) { var a = p.skills[t] || [], last = a.slice(-10); return { type: t, name: SKILL[t], lesson: LESSON[t], n: last.length, acc: last.length ? last.reduce(function (x, y) { return x + y; }, 0) / last.length : null }; });
    var hist = []; for (var k = 13; k >= 0; k--) { var day = addDays(today, -k), x = p.days[day]; hist.push({ day: day, score: x ? x.score : null, done: x ? x.done : 0 }); }
    var weak = skills.filter(function (s) { return s.n >= 3; }).sort(function (a, b) { return a.acc - b.acc; })[0] || null;
    return { streak: streak, week: acc(0, 6), prevWeek: acc(7, 13), skills: skills, hist: hist, weak: weak && weak.acc < 0.8 ? weak : null, today: p.days[today] || { score: 0, done: 0 } };
  }

  // ---- drawing ----
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  var LC = { e20: '#2f9e44', s50: '#e8890c', s200: '#6c63ff' };
  function chart(q, W, reveal) {
    var bars = reveal ? q.bars.concat(q.after) : q.bars.slice(), n = q.bars.length + AFTER;
    var pane = q.pane ? 70 : 0, H = 210 + pane, P = 8, cw = (W - P * 2) / n, top = 10, ph = 190;
    var hi = -1e9, lo = 1e9;
    bars.forEach(function (b) { hi = Math.max(hi, b.h); lo = Math.min(lo, b.l); (q.lines || []).forEach(function (k) { if (b[k] != null) { hi = Math.max(hi, b[k]); lo = Math.min(lo, b[k]); } }); });
    if (q.levels) { hi = Math.max(hi, q.levels.hi); lo = Math.min(lo, q.levels.lo); }
    var y = function (v) { return top + (hi - v) / (hi - lo || 1) * ph; }, x = function (i) { return P + i * cw + cw / 2; };
    var s = '<svg class="dr-svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Price chart, last ' + SHOW + ' trading days' + (reveal ? ' plus the next ' + AFTER : '') + '">';
    if (reveal) s += '<rect x="' + (P + q.bars.length * cw) + '" y="0" width="' + (AFTER * cw) + '" height="' + H + '" class="dr-next"/>';
    bars.forEach(function (b, i) {
      var up = b.c >= b.o, cl = up ? 'u' : 'd';
      s += '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + y(b.h) + '" y2="' + y(b.l) + '" class="dr-w ' + cl + '"/>'
        + '<rect x="' + (x(i) - cw * 0.35) + '" width="' + Math.max(1, cw * 0.7) + '" y="' + Math.min(y(b.o), y(b.c)) + '" height="' + Math.max(1, Math.abs(y(b.o) - y(b.c))) + '" class="dr-b ' + cl + '"/>';
    });
    (q.lines || []).forEach(function (k) {
      var pts = bars.map(function (b, i) { return b[k] == null ? null : x(i).toFixed(1) + ',' + y(b[k]).toFixed(1); }).filter(Boolean).join(' ');
      s += '<polyline points="' + pts + '" fill="none" stroke="' + LC[k] + '" stroke-width="1.8"/>';
    });
    if (q.levels && reveal) ['hi', 'lo'].forEach(function (k) { s += '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + y(q.levels[k]) + '" y2="' + y(q.levels[k]) + '" class="dr-lvl"/>'; });
    if (q.pane === 'rsi') {
      var py = function (v) { return 212 + (100 - v) / 100 * 60; };
      [30, 50, 70].forEach(function (v) { s += '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + py(v) + '" y2="' + py(v) + '" class="dr-g"/><text x="' + (W - P - 2) + '" y="' + (py(v) - 2) + '" class="dr-t" text-anchor="end">' + v + '</text>'; });
      s += '<polyline points="' + bars.map(function (b, i) { return b.rsi == null ? null : x(i).toFixed(1) + ',' + py(b.rsi).toFixed(1); }).filter(Boolean).join(' ') + '" fill="none" stroke="#6c63ff" stroke-width="1.8"/>';
    }
    if (q.pane === 'macd') {
      var mx = 1e-9; bars.forEach(function (b) { mx = Math.max(mx, Math.abs(b.macd || 0), Math.abs(b.sig || 0)); });
      var my = function (v) { return 242 - v / mx * 28; };
      s += '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + my(0) + '" y2="' + my(0) + '" class="dr-g"/>';
      bars.forEach(function (b, i) { if (b.macd == null || b.sig == null) return; var hv = b.macd - b.sig; s += '<rect x="' + (x(i) - cw * 0.3) + '" width="' + Math.max(1, cw * 0.6) + '" y="' + Math.min(my(0), my(hv)) + '" height="' + Math.abs(my(hv) - my(0)) + '" class="dr-h ' + (hv >= 0 ? 'u' : 'd') + '"/>'; });
      s += '<polyline points="' + bars.map(function (b, i) { return b.macd == null ? null : x(i).toFixed(1) + ',' + my(b.macd).toFixed(1); }).filter(Boolean).join(' ') + '" fill="none" stroke="#2563eb" stroke-width="1.6"/>'
        + '<polyline points="' + bars.map(function (b, i) { return b.sig == null ? null : x(i).toFixed(1) + ',' + my(b.sig).toFixed(1); }).filter(Boolean).join(' ') + '" fill="none" stroke="#e8890c" stroke-width="1.6"/>';
    }
    return s + '</svg>';
  }
  function legend(q) {
    var out = [];
    (q.lines || []).forEach(function (k) { out.push('<span><i style="background:' + LC[k] + '"></i>' + ({ e20: '20-day', s50: '50-day', s200: '200-day' })[k] + '</span>'); });
    if (q.pane === 'rsi') out.push('<span><i style="background:#6c63ff"></i>RSI(14), lower panel</span>');
    if (q.pane === 'macd') out.push('<span><i style="background:#2563eb"></i>MACD</span><span><i style="background:#e8890c"></i>signal</span><span>bars: MACD minus signal</span>');
    return out.length ? '<div class="dr-legend">' + out.join('') + '</div>' : '';
  }

  // opts: { today: 'YYYY-MM-DD', store, lessonBase, onDone }
  function render(el, data, opts) {
    opts = opts || {};
    var today = opts.today, store = opts.store, P = loadP(store);
    var qs = rounds(today, data, PER_DAY), extra = 0, idx = 0, picked = null, daily = true;
    var done0 = (P.days[today] && P.days[today].done) || 0;
    if (done0 >= PER_DAY) idx = qs.length;            // today's set already finished in this browser
    else idx = done0;
    function W() { return Math.max(300, Math.min(760, (el.clientWidth || 360) - 4)); }
    function progressHtml() {
      var S = stats(P, today), mx = PER_DAY;
      var trend = S.week != null && S.prevWeek != null ? (S.week > S.prevWeek + 0.05 ? 'up from ' : S.week < S.prevWeek - 0.05 ? 'down from ' : 'about the same as ') + Math.round(S.prevWeek * 100) + '% the week before' : 'the week-to-week line starts after two weeks of drills';
      return '<div class="dr-prog"><div class="dr-stats">'
        + '<div><b>' + S.streak + '</b><span>day streak</span></div>'
        + '<div><b>' + (S.week == null ? '—' : Math.round(S.week * 100) + '%') + '</b><span>right, last 7 days</span></div>'
        + '<div><b>' + S.today.score + '/' + PER_DAY + '</b><span>today</span></div></div>'
        + '<p class="dr-note">Last 7 days: ' + esc(trend) + '.</p>'
        + '<div class="dr-hist" aria-label="Daily scores, last 14 days">' + S.hist.map(function (h) { return '<span title="' + esc(h.day) + ': ' + (h.score == null ? 'no drill' : h.score + ' of ' + h.done) + '" style="height:' + (h.score == null ? 3 : 6 + h.score / mx * 40) + 'px" class="' + (h.score == null ? 'none' : '') + '"></span>'; }).join('') + '</div>'
        + '<div class="dr-skills">' + S.skills.map(function (k) { return '<div><span>' + esc(k.name) + '</span><div class="dr-bar"><i style="width:' + (k.acc == null ? 0 : Math.round(k.acc * 100)) + '%"></i></div><em>' + (k.acc == null ? 'not tried' : Math.round(k.acc * 100) + '% of ' + k.n) + '</em></div>'; }).join('') + '</div>'
        + (S.weak ? '<p class="dr-note">Weakest right now: <b>' + esc(S.weak.name) + '</b>. <a href="' + (opts.lessonBase || '') + 'learn.html#l' + S.weak.lesson + '">Lesson ' + S.weak.lesson + '</a> covers it in about five minutes.</p>' : '')
        + '</div>';
    }
    function draw() {
      if (idx >= qs.length) {
        el.innerHTML = '<div class="dr-done"><h2>' + (daily ? 'Today\u2019s five are done' : 'Extra round done') + '</h2><p>A new set of five real charts comes tomorrow. Everyone gets the same five each day.</p>'
          + '<button class="dr-btn" id="drMore">Five more for practice</button></div>' + progressHtml();
        el.querySelector('#drMore').onclick = function () { extra++; daily = false; qs = rounds(today, data, PER_DAY, 'x' + extra); idx = 0; picked = null; draw(); };
        return;
      }
      var q = qs[idx], rev = picked != null;
      var h = '<div class="dr-head"><span>' + (daily ? 'Chart ' + (idx + 1) + ' of ' + qs.length : 'Practice ' + (idx + 1) + ' of ' + qs.length) + '</span><span class="dr-skill">' + esc(SKILL[q.type]) + ' · lesson ' + LESSON[q.type] + '</span></div>'
        + '<div class="dr-who">' + (rev ? '<b>' + esc(q.sym) + '</b>, 60 trading days to ' + esc(day(q.endDay)) + ', then the next ' + q.after.length + ' (shaded)' : 'Mystery chart: name and dates hidden until you answer') + '</div>'
        + '<div class="dr-chart">' + chart(q, W(), rev) + '</div>' + legend(q)
        + '<p class="dr-q">' + esc(q.q) + '</p><div class="dr-choices">'
        + q.choices.map(function (c, i) { var cls = !rev ? '' : i === q.answer ? ' ok' : i === picked ? ' no' : ' off'; return '<button class="dr-ch' + cls + '" data-i="' + i + '"' + (rev ? ' disabled' : '') + '>' + esc(c) + '</button>'; }).join('') + '</div>';
      if (rev) {
        var right = picked === q.answer;
        h += '<div class="dr-why ' + (right ? 'ok' : 'no') + '"><b>' + (right ? 'Right.' : 'Not quite.') + '</b> ' + esc(q.why) + '</div>'
          + (q.nextPct != null ? '<p class="dr-next-t">What happened next: ' + esc(q.sym) + ' went ' + (q.nextPct >= 0 ? 'up ' : 'down ') + Math.abs(q.nextPct).toFixed(1) + '% over the next ' + q.after.length + ' trading days. That is shown to learn from, not to grade: a correct read describes the chart and does not promise the next move.</p>' : '')
          + '<button class="dr-btn" id="drNext">' + (idx + 1 < qs.length ? 'Next chart' : 'See my progress') + '</button>';
      }
      el.innerHTML = h;
      Array.prototype.forEach.call(el.querySelectorAll('.dr-ch'), function (b) {
        b.onclick = function () { if (picked != null) return; picked = +b.getAttribute('data-i'); P = record(P, today, q.type, picked === q.answer, daily); saveP(P, store); draw(); };
      });
      var nx = el.querySelector('#drNext'); if (nx) nx.onclick = function () { idx++; picked = null; draw(); if (el.getBoundingClientRect && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' }); };
    }
    draw();
    return { rounds: qs };
  }

  var api = { rounds: rounds, question: question, record: record, stats: stats, loadP: loadP, saveP: saveP, emptyP: emptyP, render: render, chart: chart, KEY: KEY, PER_DAY: PER_DAY, TYPES: TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Drill = api;
})();
