/* EdgeStat -- "Skill or luck?" page (2026-12-26). Renders data/skill_meter.json (python/skill_meter.py).
   If window.SKILL_METER_DATA is set (a self-contained preview), renders that instead of fetching. */
(function () {
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var SG = function (v, suf, dp) {
    if (v == null) return '–';
    var c = v > 0 ? 'pos' : (v < 0 ? 'neg' : '');
    var t = dp == null ? String(v) : Number(v).toFixed(dp);
    return '<span class="' + c + '">' + (v > 0 ? '+' : '') + t + (suf || '') + '</span>';
  };
  var U = function (v) { return SG(v, 'u', 2); };
  var N = function (v) { return Number(v || 0).toLocaleString('en-US'); };
  var P = function (p) { if (p == null) return '–'; return p < 0.001 ? '<0.001' : Number(p).toFixed(3); };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY = function (s) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : (s || '–'); };
  var TAG = { skill: 'Looks like skill', leak: 'Looks like a real leak', lean_up: "Can't tell yet", lean_down: "Can't tell yet",
              cant_tell: "Can't tell yet", too_few: 'Too few picks' };

  function record(r) {
    var s = r.wins + '-' + r.losses;
    var extra = [];
    if (r.pushes) extra.push(r.pushes + ' push');
    if (r.voids) extra.push(r.voids + ' void');
    if (r.pending) extra.push(r.pending + ' pending');
    return s + (extra.length ? ' <span style="color:var(--muted,#8a93a6)">(' + extra.join(', ') + ')</span>' : '');
  }
  function range(ci) { return ci ? SG(ci[0], 'u') + ' to ' + SG(ci[1], 'u') : '–'; }
  function meter(z, bar) {
    if (z == null) return '';
    var lim = 5, pct = function (v) { return (Math.max(-lim, Math.min(lim, v)) + lim) / (2 * lim) * 100; };
    var cls = z >= 2 ? 'pos' : (z <= -2 ? 'neg' : '');
    return '<div class="meter" role="img" aria-label="Luck test z ' + z + '"><div class="rail"></div>' +
      '<div class="band" style="left:' + pct(-2) + '%;width:' + (pct(2) - pct(-2)) + '%"></div>' +
      '<div class="bar2" style="left:' + pct(-bar) + '%"></div><div class="bar2" style="left:' + pct(bar) + '%"></div>' +
      '<div class="dot ' + cls + '" style="left:' + pct(z) + '%"></div></div>' +
      '<div class="scale"><span>-5 worse than luck</span><span>0</span><span>better +5</span></div>';
  }
  function sides(r) {
    var s = r.sides || {}, o = s.over || 0, u = s.under || 0;
    if (!o && !u) return '';
    return o && u ? o + ' over / ' + u + ' under' : (o ? 'all overs/yes' : 'all unders/no');
  }
  function card(r, bar) {
    var v = r.verdict || {};
    var mp = r.n && r.share_book_pct < 50 ? '<span class="tag mp" title="Priced at the model\'s own fair odds">model price</span>' : '';
    var cal = r.avg_pred_pct == null ? '–' : r.avg_pred_pct + '% / ' + r.hit_pct_pred_rows + '%';
    var h = '<div class="card"><h3>' + E(r.label) + '<span class="tag ' + E(v.code) + '">' + E(TAG[v.code] || '') + '</span>' + mp + '</h3>' +
      '<p class="vd">' + E(v.text) + '</p>' + (r.tested ? meter(r.z, bar) : '') +
      '<dl><dt>Record</dt><dd>' + record(r) + '</dd>' +
      '<dt>Units (ROI)</dt><dd>' + U(r.units) + (r.n ? ' (' + SG(r.roi_pct, '%') + ')' : '') + '</dd>' +
      '<dt>Luck z</dt><dd>' + SG(r.z) + '</dd>' +
      '<dt>p / corrected</dt><dd>' + P(r.p) + ' / ' + (r.p_holm == null ? 'not tested' : P(r.p_holm)) + '</dd>' +
      '<dt>90% range</dt><dd>' + range(r.ci90_units) + '</dd>' +
      '<dt>Model / hit</dt><dd>' + cal + '</dd>' +
      '<dt>Break-even</dt><dd>' + (r.breakeven_hit_pct == null ? '–' : r.breakeven_hit_pct + '%') + '</dd>' +
      '<dt>Book price</dt><dd>' + (r.n ? r.share_book_pct + '%' : '–') + '</dd>' +
      (sides(r) ? '<dt>Sides</dt><dd>' + sides(r) + '</dd>' : '') +
      '</dl></div>';
    return h;
  }
  function SPAN(a, b) { return a && b && a !== b ? DAY(a).replace(/, \d{4}$/, a.slice(0, 4) === b.slice(0, 4) ? '' : ', ' + a.slice(0, 4)) + ' to ' + DAY(b) : DAY(a || b); }
  function scope(d) {
    var s = d.scope || {}, o = d.overall || {};
    if (!s.data_through) return '';
    var t = '<b>What this counts:</b> every graded ' + E(d.sport) + ' pick on the site\'s own ' + E(d.sport) +
      ' record line (<a href="track-record.html">Track record</a>, By sport): ' + SPAN(s.first_working_date, s.data_through) + ' from the working ledger';
    if (s.n_archive) t += ', plus ' + N(s.n_archive) + ' older pick' + (s.n_archive === 1 ? '' : 's') + ' kept in the archive (' + SPAN(s.archive_from, s.archive_to) + ')';
    t += '. Left out of the record: ' + N(o.voids) + ' void, ' + N(o.pending) + ' pending' + (o.pushes ? ', ' + N(o.pushes) + ' push' : '') +
      (o.unpriced ? ', ' + N(o.unpriced) + ' with no usable price' : '') + '.';
    return '<p class="pc scope">' + t + '</p>';
  }
  function desk(d, data) {
    var o = d.overall || {}, v = o.verdict || {}, pc = d.price_check || {}, b = pc.book || {}, m = pc.model || {};
    var h = '<h2>' + E(d.sport) + ' desk <span class="tag ' + E(v.code) + '">' + E(TAG[v.code] || '') + '</span></h2>';
    h += scope(d);
    h += '<div class="tot">' +
      '<div><div class="k">Record</div><div class="v">' + o.wins + '-' + o.losses + '</div></div>' +
      '<div><div class="k">Units</div><div class="v">' + U(o.units) + '</div></div>' +
      '<div><div class="k">Luck test z</div><div class="v">' + SG(o.z) + '</div></div>' +
      '<div><div class="k">p</div><div class="v">' + P(o.p) + '</div></div>' +
      '<div class="vd">' + E(v.text) + ' 90% range for units: ' + range(o.ci90_units) + '. ' + N(o.n) + ' graded picks over ' +
      N(o.n_days) + ' days' + (o.voids ? ', ' + N(o.voids) + ' void' : '') + (o.pending ? ', ' + N(o.pending) + ' pending' : '') +
      '. Model said ' + (o.avg_pred_pct == null ? '–' : o.avg_pred_pct + '%') + ', hit ' + (o.hit_pct_pred_rows == null ? '–' : o.hit_pct_pred_rows + '%') + '.</div>' +
      meter(o.z, data.desk_bar_z || 2.24).replace('class="meter"', 'class="meter" style="grid-column:1 / -1;margin:0"').replace('class="scale"', 'class="scale" style="grid-column:1 / -1;margin:0"') +
      '</div>';
    h += '<p class="pc"><b>Price check:</b> ' + pc.share_book_pct + '% of graded picks (' + N(pc.n_book) + ' of ' + N((pc.n_book || 0) + (pc.n_model || 0)) +
      ') have a real sportsbook price: ' + (pc.n_book ? b.wins + '-' + b.losses + ', ' + U(b.units) + ', z ' + SG(b.z) : 'none') +
      '. The other ' + N(pc.n_model) + ' are priced at the model\'s own fair odds: ' + (pc.n_model ? m.wins + '-' + m.losses + ', ' + U(m.units) + ', z ' + SG(m.z) : 'none') + '.</p>';
    h += '<h2>' + E(d.sport) + ' by market</h2><div class="cards">' +
      (d.markets || []).map(function (r) { return card(r, data.holm_bar_z || 3); }).join('') + '</div>';
    return h;
  }
  function render(data) {
    var ds = data.desks || [];
    var share = ds.map(function (d) { return (d.price_check || {}).share_book_pct + '% of ' + E(d.sport); }).join(' and ');
    document.getElementById('pricenote').innerHTML = '<b>Read this first:</b> only ' + share +
      ' picks have a real sportsbook price. The rest are priced at the model\'s own fair odds, so they can show whether the model\'s percentages were right, not whether it can beat a sportsbook.';
    var thru = ds.filter(function (d) { return (d.scope || {}).data_through; })
      .map(function (d) { return E(d.sport) + ' through ' + E(DAY(d.scope.data_through)); });
    document.getElementById('sub').insertAdjacentHTML('afterbegin', '<b>' + (thru.length ? thru.join(', ') : 'Data through ' + E(DAY(data.data_through))) + '.</b> ');
    document.getElementById('howto').innerHTML = 'How to read it: the dot is the luck test (z). Luck alone lands inside the shaded band (-2 to +2) about 95% of the time. ' +
      'Because ' + N(data.n_market_rows_tested) + ' markets are tested at once, a market has to pass the outer marks (about ±' + data.holm_bar_z +
      ') before it reads as skill or a leak; a whole desk needs about ±' + data.desk_bar_z + '. "Can\'t tell yet" gives the extra picks at which today\'s average result would get there.';
    document.getElementById('desks').innerHTML = ds.map(function (d) { return desk(d, data); }).join('');
    var mt = data.method || {};
    document.getElementById('meta').innerHTML = [data.scope, mt.units, mt.luck_test, mt.interval, mt.multiple_testing, mt.more_picks, mt.price_check]
      .filter(Boolean).map(E).join('<br>') + '<br>Markets with fewer than ' + (data.min_test_n || 20) + ' graded picks are shown but not tested. Ledger updated ' +
      E((window.etStamp && window.etStamp(data.ledger_generated_at)) || data.ledger_generated_at || '') + '. ' + E(data.note || '');
  }
  function boot() {
    if (window.SKILL_METER_DATA) { render(window.SKILL_METER_DATA); return; }
    fetch('data/skill_meter.json?t=' + Date.now(), { cache: 'no-cache' }).then(function (r) { return r.json(); })
      .then(render).catch(function () { document.getElementById('pricenote').textContent = 'Skill-or-luck data unavailable.'; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
