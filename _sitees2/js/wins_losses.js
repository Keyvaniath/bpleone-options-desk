/* EdgeStat -- "Where it wins and loses" page (2026-12-27). Renders data/wins_losses.json (python/wins_losses.py).
   If window.WINS_LOSSES_DATA is set (a self-contained preview), renders that instead of fetching. */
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
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY = function (s) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : (s || '–'); };
  var TAG = { real_leak: 'Real leak', real_edge: 'Real edge', luck: 'Could be luck', too_few: 'Too few picks' };
  var tag = function (code) { return '<span class="tag ' + E(code) + '">' + E(TAG[code] || '') + '</span>'; };
  var ntag = function (n) { return '<span class="tag">n ' + N(n) + '</span>'; };

  function cal(r) {
    if (r.avg_pred_pct == null || r.hit_pct_pred_rows == null) return 'hit ' + (r.hit_pct == null ? '–' : r.hit_pct + '%');
    var g = r.calibration_gap_pts;
    return 'hit ' + r.hit_pct_pred_rows + '% vs model ' + r.avg_pred_pct + '% (' + SG(g, ' pts', 1) + ')';
  }
  function row(r) {
    var l2 = ['n ' + N(r.n), r.wins + '-' + r.losses];
    if (r.n) l2.push(cal(r));
    if (r.tested) l2.push('z ' + SG(r.z));
    return '<div class="wl"><div class="l1"><span class="lab">' + E(r.label) + '</span><span class="u">' + U(r.units) + '</span></div>' +
      '<div class="l2">' + l2.map(function (x) { return '<span class="nw">' + x + '</span>'; }).join(' · ') + ' ' + tag(r.verdict) + '</div></div>';
  }
  function rows(list) { return '<div class="rows">' + (list || []).map(row).join('') + '</div>'; }
  function hl(id, list, empty) {
    var el = document.getElementById(id);
    if (!list || !list.length) { el.innerHTML = '<li>' + E(empty) + '</li>'; return; }
    el.innerHTML = list.map(function (h) {
      return '<li class="' + E(h.verdict) + '">' + E(h.sentence) + '<div class="chips">' + ntag(h.n) + tag(h.verdict) + '</div></li>';
    }).join('');
  }
  function desk(d) {
    var o = d.overall || {}, s = d.scope || {};
    var h = '<h2>' + E(d.sport) + ' desk</h2>';
    h += '<div class="tot"><div class="deskline">' + o.wins + '-' + o.losses + ' · ' + U(o.units) + '</div>n ' + N(o.n) + ' graded picks, ' +
      cal(o) + '. Data through ' + E(DAY(s.data_through)) + ' (picks from ' + E(DAY(s.first_date)) + '). Left out of the record: ' +
      N(s.void) + ' void, ' + N(s.pending) + ' pending' + (s.push ? ', ' + N(s.push) + ' push' : '') + (s.unpriced ? ', ' + N(s.unpriced) + ' with no usable price' : '') +
      '. ' + s.share_book_pct + '% have a real sportsbook price.</div>';
    (d.dimensions || []).forEach(function (dim) {
      h += '<h3>' + E(dim.title) + '</h3>';
      var note = dim.note || '';
      if (dim.n_na) note += (note ? ' ' : '') + N(dim.n_na) + ' pick' + (dim.n_na === 1 ? '' : 's') + ' not counted here.';
      if (note) h += '<p class="dimnote">' + E(note) + '</p>';
      h += rows(dim.rows);
    });
    (d.crosses || []).forEach(function (x) {
      var cnt = 0; x.groups.forEach(function (g) { cnt += g.rows.length; });
      h += '<details><summary>' + E(d.sport) + ': ' + E(x.title) + ' (' + cnt + ' split' + (cnt === 1 ? '' : 's') + ')</summary>';
      x.groups.forEach(function (g) {
        h += '<h4>' + E(g.label) + ' <span class="muted">(n ' + N(g.n_family) + ')</span></h4>' + rows(g.rows);
        if (g.n_small_cells) h += '<p class="dimnote">' + g.n_small_cells + ' smaller group' + (g.n_small_cells === 1 ? '' : 's') + ' (under 10 picks) not listed.</p>';
      });
      h += '</details>';
    });
    return h;
  }
  function render(data) {
    var ds = data.desks || [];
    var share = ds.map(function (d) { return (d.scope || {}).share_book_pct + '% of ' + E(d.sport); }).join(' and ');
    document.getElementById('pricenote').innerHTML = '<b>Read this first:</b> only ' + share + ' picks were graded at a real sportsbook price; ' +
      'the rest use the model\'s own fair price, so units here mostly show whether the model\'s chances were right, not betting profit. ' +
      '"Hit vs model" is the honest measure.';
    var thru = ds.filter(function (d) { return (d.scope || {}).data_through; })
      .map(function (d) { return E(d.sport) + ' through ' + E(DAY(d.scope.data_through)); });
    if (thru.length) document.getElementById('sub').insertAdjacentHTML('afterbegin', '<b>' + thru.join(', ') + '.</b> ');
    document.getElementById('howto').innerHTML = 'How to read it: n is the number of graded picks behind each figure. "Hit vs model" compares how often the picks won with how often the model said they would; ' +
      'a minus gap means the model was too sure. ' + N(data.n_splits_tested) + ' splits are tested at once, so a split needs a luck-test z beyond about ±' + data.holm_bar_z +
      ' to count as a <b>real leak</b> or <b>real edge</b>; anything weaker says <b>could be luck</b>, and splits under ' + data.min_test_n + ' picks say <b>too few picks</b>. ' +
      'Right now ' + N(data.n_splits_survive) + ' of ' + N(data.n_splits_tested) + ' pass.';
    var h = data.highlights || {};
    hl('leaks', h.leaks, 'No losing split with enough picks.');
    hl('best', h.best, 'No winning split with enough picks.');
    document.getElementById('desks').innerHTML = ds.map(desk).join('');
    var mt = data.method || {};
    document.getElementById('meta').innerHTML = [data.scope, mt.units, mt.calibration, mt.luck_test, mt.multiple_testing, mt.home_away, mt.highlights]
      .filter(Boolean).map(E).join('<br>') + '<br>Ledger updated ' +
      E((window.etStamp && window.etStamp(data.ledger_generated_at)) || data.ledger_generated_at || '') + '. ' + E(data.note || '');
  }
  function boot() {
    if (window.WINS_LOSSES_DATA) { render(window.WINS_LOSSES_DATA); return; }
    fetch('data/wins_losses.json?t=' + Date.now(), { cache: 'no-cache' }).then(function (r) { return r.json(); })
      .then(render).catch(function () { document.getElementById('pricenote').textContent = 'Wins-and-losses data unavailable.'; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
