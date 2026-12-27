/* EdgeStat -- "Tonight in a minute" (2026-12-27). Renders data/tonight_minute.json (python/tonight_minute.py):
   one card per NHL / NBA / NFL game on today's US Eastern date, start times in Pacific.
   If window.TONIGHT_MINUTE_DATA is set (a self-contained preview), renders that instead of fetching.
   Read-only: nothing here picks, logs or grades anything. */
(function () {
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var SG = function (v, suf, dp) {
    if (v == null) return '–';
    var c = v > 0 ? 'pos' : (v < 0 ? 'neg' : '');
    var t = dp == null ? String(Math.abs(v)) : Math.abs(Number(v)).toFixed(dp);
    return '<span class="' + c + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + t + (suf || '') + '</span>';
  };
  var etYmd = function (d) { return (d || new Date()).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
  var stamp = function (s) {
    if (!s) return '–';
    var t = Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z'));
    if (isNaN(t)) return String(s);
    return new Date(t).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' PT';
  };
  var state = { sport: 'All' };

  function record(L) {
    var r = L.record || {}, out = [];
    if (L.code === 'paper') {
      out.push('<p class="mono">' + E(r.wins) + '-' + E(r.losses) + (r.pushes ? '-' + E(r.pushes) + ' push' : '') + ' · ' + SG(r.units, 'u', 2) + ' · ROI ' + SG(r.roi_pct, '%', 1) +
        ' · ' + E(r.n) + ' settled' + (r.open != null ? ', ' + E(r.open) + ' open' : '') + (r.n_logged != null ? ' of ' + E(r.n_logged) + ' logged' : '') +
        (r.beat_close_pct != null ? ' · beat the close ' + E(r.beat_close_pct) + '% (n ' + E(r.n_clv) + ')' : '') + '</p>');
    } else {
      out.push('<p class="mono">' + E(r.wins) + '-' + E(r.losses) + ' · ' + SG(r.units, 'u', 2) + ' · n ' + E(r.n) +
        (r.hit_pct != null && r.model_pct != null ? ' · hit ' + E(r.hit_pct) + '% vs model ' + E(r.model_pct) + '% (' + SG(r.gap_pts, ' pts', 1) + ')' : '') + '</p>');
      if (L.priced) out.push('<p>' + E(L.priced) + '</p>');
    }
    if (L.sentence) out.push('<p>' + E(L.sentence) + '</p>');
    out.push('<p class="muted">Source: ' + E(L.source) + '</p>');
    return out.join('');
  }

  function card(c, now) {
    var started = c.start_utc ? Date.parse(c.start_utc) <= now : c.started;
    var L = c.label, ln = c.line;
    var kv = '<div class="kv"><span class="k">Model</span><span class="v">' + E(c.model_text) + '</span>' +
      '<span class="k">' + E(ln ? ln.book : 'Line') + '</span><span class="v">' +
      (ln ? E(ln.moneyline) + (ln.rest ? '<br>' + E(ln.rest) : '') : E(c.line_note || 'No real line stored')) + '</span></div>';
    var lbl = L
      ? '<div class="lbl"><span class="muted">' + E(L.lead) + '</span> <span class="tag ' + E(L.code) + '">' + E(L.tag) + '</span></div>' +
        '<details><summary>Record behind the label</summary>' + record(L) +
        (c.desk_note ? '<p class="muted">' + E(c.desk_note) + '</p>' : '') + '</details>'
      : '<div class="lbl muted">No record label for this kind of pick yet.</div>' +
        (c.desk_note ? '<p class="lu">' + E(c.desk_note) + '</p>' : '');
    return '<article class="gc' + (started ? ' started' : '') + '" data-sport="' + E(c.sport) + '">' +
      '<div class="top"><span class="mu"><span class="sp">' + E(c.sport) + '</span>' + E(c.matchup) +
      (started ? '<span class="st">started</span>' : '') + '</span><span class="tm">' + E(c.start_pt) + '</span></div>' +
      kv + '<p class="diff">' + E(c.diff) + '</p>' + (c.pick ? '<p class="pk">' + E(c.pick) + '</p>' : '') +
      (c.logged ? '<p class="pk">' + E(c.logged) + '</p>' : '') + (c.no_pick ? '<p class="pk">' + E(c.no_pick) + '</p>' : '') +
      (c.other_picks ? '<p class="lu">' + E(c.other_picks.text) + ' ' + (c.other_picks.links || []).map(function (a) {
        return /^[a-z0-9-]+\.html$/.test(a.href || '') ? '<a href="' + E(a.href) + '">' + E(a.label) + '</a>' : E(a.label);
      }).join(' · ') + '</p>' : '') +
      (c.lineup ? '<p class="lu">' + E(c.lineup) + '</p>' : '') + lbl + '</article>';
  }

  function render(d) {
    var now = Date.now();
    var cards = d.cards || [], sports = d.sports || [];
    document.getElementById('banner').textContent = d.banner || '';
    var today = etYmd(new Date(now));
    var dayEl = document.getElementById('day');
    dayEl.innerHTML = '<b>' + E(d.day_label) + '</b> <span class="muted">(US Eastern date) · start times in Pacific</span>';
    if (d.day_et && d.day_et < today) {
      dayEl.className = 'day note stale';
      dayEl.innerHTML += '<br>This page was last built for that date; today\'s slate is not built yet.';
    }
    var chips = ['All'].concat(sports.map(function (s) { return s.sport; }));
    document.getElementById('chips').innerHTML = chips.map(function (s) {
      var n = s === 'All' ? cards.length : (sports.filter(function (x) { return x.sport === s; })[0] || {}).n || 0;
      return '<button class="chip" type="button" data-s="' + E(s) + '" aria-pressed="' + (state.sport === s) + '"' + (n ? '' : ' disabled') + '>' + E(s) + ' ' + n + '</button>';
    }).join('');
    document.getElementById('empties').innerHTML = sports.filter(function (s) { return s.note; })
      .map(function (s) { return '<p class="empty">' + E(s.note) + '</p>'; }).join('');
    var shown = cards.filter(function (c) { return state.sport === 'All' || c.sport === state.sport; });
    document.getElementById('cards').innerHTML = shown.length ? shown.map(function (c) { return card(c, now); }).join('')
      : '<p class="empty">No NHL, NBA or NFL games on this date.</p>';
    document.getElementById('pricenote').textContent = d.price_note || '';
    document.getElementById('meta').innerHTML = 'Built ' + E(stamp(d.generated_at)) + ' · board ' + E(stamp(d.board_generated_at)) +
      ' · DraftKings line seen ' + E(stamp(d.odds_observed_at)) + ' · records through ' + E(d.wins_losses_through || '–') + '<br>' + E(d.note || '');
  }

  function wire(d) {
    render(d);
    document.getElementById('chips').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-s]');
      if (!b || b.disabled) return;
      state.sport = b.getAttribute('data-s');
      render(d);
    });
  }

  if (window.TONIGHT_MINUTE_DATA) { wire(window.TONIGHT_MINUTE_DATA); return; }
  fetch('data/tonight_minute.json?t=' + Date.now(), { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(wire)
    .catch(function () { document.getElementById('day').textContent = "Today's games could not be loaded. Try again in a minute."; });
})();
