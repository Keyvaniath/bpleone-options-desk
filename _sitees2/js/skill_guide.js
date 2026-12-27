/* "Is sports betting skill or luck?" plain-words guide on skill.html (12/27).
   Every figure comes from data/ledger_summary.json and data/skill_meter.json, so it stays current and dated.
   Analysis only: EdgeStat never places bets, and nothing here is advice to bet. */
(function () {
  'use strict';
  function n0(x) { return Math.round(x).toLocaleString('en-US'); }
  function n1(x) { return (Math.round(x * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function day(s) { try { return new Date(String(s).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return s; } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // Picks needed before luck alone would rarely (about 1 time in 20) look this far from break-even.
  // A win rate h against a break-even rate b: z = (h - b) * sqrt(n) / sqrt(b(1 - b)); solve for z = 2.
  function picksToTell(hitPct, bePct) {
    var h = hitPct / 100, b = bePct / 100;
    if (!(b > 0 && b < 1) || !(h >= 0 && h <= 1) || h === b) return null;
    return Math.ceil(4 * b * (1 - b) / ((h - b) * (h - b)));
  }

  function model(L, S) {
    if (!L) return null;
    var desks = {};
    ((S && S.desks) || []).forEach(function (d) { desks[d.sport] = d.overall; });
    var by = L.by_sport || {}, ufc = by.UFC;
    return {
      asOf: L.generated_at, through: S && S.data_through,
      n: L.n_settled, wins: L.wins, losses: L.losses, pushes: L.pushes, units: L.net_units, roi: L.roi_pct,
      nba: desks.NBA || null, nhl: desks.NHL || null,
      ufc: ufc && ufc.settled ? { n: ufc.settled, hit: ufc.hit_rate * 100, units: ufc.net_units } : null
    };
  }

  function verdictLine(name, d) {
    if (!d) return '';
    var v = d.verdict || {};
    return name + ': ' + n1(d.hit_pct) + '% won of ' + n0(d.n) + ' picks, against ' + n1(d.breakeven_hit_pct) + '% needed to break even. '
      + (v.text || '');
  }

  function html(M) {
    var p = [];
    p.push('<h2 id="skill-or-luck-guide">Is sports betting skill or luck?</h2>');
    p.push('<p class="gl">For EdgeStat\u2019s own picks, the honest answer so far is luck, and overall a loss.</p>');
    p.push('<p>Through ' + esc(day(M.asOf)) + ', EdgeStat has graded <b>' + n0(M.n) + '</b> picks: ' + n0(M.wins) + ' won, ' + n0(M.losses) + ' lost and ' + n0(M.pushes)
      + ' pushed. At 1 unit a pick, that comes to <b>' + (M.units < 0 ? '\u2212' : '+') + n0(Math.abs(M.units)) + ' units</b>, about ' + n1(Math.abs(M.roi)) + '% ' + (M.roi < 0 ? 'lost' : 'made') + ' per pick.</p>');
    if (M.nba) p.push('<p><b>Why a winning percentage alone can mislead:</b> the NBA picks won ' + n1(M.nba.hit_pct) + '% of the time (' + n0(M.nba.wins) + ' of ' + n0(M.nba.n) + ') and still lost '
      + n1(Math.abs(M.nba.units)) + ' units. They were mostly heavy favorites, and at those prices a pick has to win about ' + n1(M.nba.breakeven_hit_pct) + '% just to break even. Winning often is not the same as winning money.'
      + (M.ufc && M.ufc.units > 0 ? ' The reverse happens too: UFC picks won only ' + n0(M.ufc.hit) + '% of ' + n0(M.ufc.n) + ' and are up ' + n0(M.ufc.units) + ' units because they were underdogs, but ' + n0(M.ufc.n) + ' picks is far too few to call that skill.' : '') + '</p>');
    p.push('<p><b>How many picks it takes to tell:</b> luck alone swings a record a long way. The closer a record is to break-even, the more picks it takes before luck would rarely produce it. Try it:</p>');
    p.push('<div class="gtry"><label>Win % needed to break even <input id="gBe" type="number" inputmode="decimal" min="1" max="99" step="0.1" value="52.4"></label>'
      + '<label>Win % so far <input id="gHit" type="number" inputmode="decimal" min="0" max="100" step="0.1" value="55"></label>'
      + '<p class="gout" id="gOut" aria-live="polite"></p>'
      + '<p class="gsm">52.4% is break-even at the usual \u2212110 price. Use a desk\u2019s own numbers from below to see why it says \u201ccan\u2019t tell yet\u201d.</p></div>');
    var dl = [verdictLine('NHL desk', M.nhl), verdictLine('NBA desk', M.nba)].filter(Boolean);
    if (dl.length) p.push('<p><b>Where the two desks stand (data through ' + esc(day(M.through)) + '):</b></p><ul class="gul">' + dl.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>');
    p.push('<p>Even a desk that clears the bar has to keep doing it on new picks. With many markets tested at once, one can clear it by chance, which is why the test below sets its bar higher.</p>');
    p.push('<p class="ghelp">If betting has stopped being fun, free and confidential help is a call or text away: <a href="tel:18006973738">1-800-MY-RESET (1-800-697-3738)</a>, the National Council on Problem Gambling\u2019s helpline, open 24/7. More on the <a href="responsible-gambling.html">responsible gambling page</a>.</p>');
    p.push('<p class="gsm">From EdgeStat\u2019s own record (ledger updated ' + esc(day(M.asOf)) + (M.through ? '; desk test data through ' + esc(day(M.through)) : '') + '). Helpline number checked on ncpgambling.org on Dec 27, 2026. Analysis only: EdgeStat never places bets, and nothing here is advice to bet. 21+.</p>');
    return p.join('');
  }

  function wire(el) {
    var be = el.querySelector('#gBe'), hit = el.querySelector('#gHit'), out = el.querySelector('#gOut');
    function upd() {
      var b = +be.value, h = +hit.value, need = picksToTell(h, b);
      if (need == null) { out.textContent = (b > 0 && b < 100 && h === b) ? 'Exactly at break-even: no number of picks would show skill.' : 'Enter two percentages between 0 and 100.'; return; }
      out.textContent = 'About ' + need.toLocaleString('en-US') + ' picks before luck alone would look this ' + (h > b ? 'good' : 'bad') + ' only about 1 time in 20.';
    }
    be.addEventListener('input', upd); hit.addEventListener('input', upd); upd();
  }

  function start() {
    var el = document.getElementById('guide');
    if (!el || typeof fetch !== 'function') return;
    var t = Date.now(), get = function (u) { return fetch(u + '?t=' + t, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    Promise.all([get('data/ledger_summary.json'), get('data/skill_meter.json')]).then(function (r) {
      var M = model(r[0], r[1]);
      if (!M) { el.innerHTML = ''; return; }
      el.innerHTML = html(M); wire(el);
    });
  }

  var api = { picksToTell: picksToTell, model: model, html: html };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { window.SkillGuide = api; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); }
})();
