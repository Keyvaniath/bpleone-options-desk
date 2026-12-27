/* NBA team projections study page (nba-projections.html). Reads data/nba_team_projections.json,
   or window.NBA_PROJ_DATA when the data is inlined (offline preview). Study only: nothing here
   feeds a pick. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var f1 = function (v) { return v == null || isNaN(v) ? "–" : Number(v).toFixed(1); };
  var f2 = function (v) { return v == null || isNaN(v) ? "–" : Number(v).toFixed(2); };
  var sgn = function (v) { return v == null || isNaN(v) ? "–" : (v > 0 ? "+" : "") + Number(v).toFixed(2); };
  var pct = function (v) { return v == null ? "–" : Math.round(v * 1000) / 10 + "%"; };
  var stamp = function (v) {
    if (window.etStamp) return window.etStamp(v);
    var t = Date.parse(String(v || "").replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? "" : "Z"));
    if (isNaN(t)) return String(v || "");
    return new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric",
                                                 hour: "numeric", minute: "2-digit" }) + " ET";
  };
  var METHODS = [
    ["flat", "Old: flat 115.2"],
    ["static", "Old table (team-total picks)"],
    ["new", "New projection"],
    ["close", "DraftKings close"]
  ];

  function slate(d) {
    var s = d.slate || {};
    var g = s.games || [];
    if (!g.length) {
      $("slate").innerHTML = '<p class="pc">No upcoming NBA games with lines in the data right now.</p>';
      return;
    }
    $("slatehead").textContent = "Next slate: " + (window.etStamp ? window.etStamp(s.date) : s.date) +
      " (" + g.length + " games)";
    $("slatenote").textContent = "Line = DraftKings game total and spread split into team points, as of " +
      stamp(s.line_observed_at) + " (a current line, not the close). New = built from " + s.n_finals_used +
      " finished games this season.";
    $("slate").innerHTML = g.map(function (x) {
      var row = function (lab, o, n, l, cls) {
        var diff = n != null && l != null ? n - l : null;
        return "<tr" + (cls ? ' class="' + cls + '"' : "") + "><th>" + esc(lab) + "</th><td>" + f1(o) +
          "</td><td><b>" + f1(n) + "</b></td><td>" + f1(l) + "</td><td class=\"" +
          (diff == null ? "" : Math.abs(diff) >= 4 ? "big" : "") + "\">" + (diff == null ? "–" : (diff > 0 ? "+" : "") + diff.toFixed(1)) + "</td></tr>";
      };
      return '<div class="card"><h3>' + esc(x.matchup) + ' <span class="when">' + esc(stamp(x.commence)) + "</span></h3>" +
        '<table class="t"><thead><tr><th></th><th>Old</th><th>New</th><th>Line</th><th>New − line</th></tr></thead><tbody>' +
        row(x.away, x.flat_away, x.new_away, x.line_away) +
        row(x.home + " (home)", x.flat_home, x.new_home, x.line_home) +
        row("Game total", x.flat_total, x.new_total, x.line_total, "tot") +
        "</tbody></table>" +
        '<p class="alt">Old alt pick: ' + esc(x.home) + " over " + f1(x.old_alt_line_home) +
        " · same rule on the new number: over " + f1(x.new_alt_line_home) + "</p></div>";
    }).join("");
  }

  function table(bt, key, unit) {
    var w = [["train", "Training (" + esc(bt.first_game) + " to 11/30)"], ["holdout", "Held out (12/1 on, never tuned on)"]];
    var h = "<thead><tr><th>Method</th>" + w.map(function (x) { return "<th>" + x[1] + "</th>"; }).join("") + "</tr></thead><tbody>";
    METHODS.forEach(function (m) {
      h += "<tr><th>" + esc(m[1]) + "</th>" + w.map(function (x) {
        var s = ((bt[x[0]] || {})[m[0]] || {})[key] || {};
        return "<td>" + (s.n ? "<b>" + f2(s.mae) + "</b> <span class=\"b\">bias " + sgn(s.bias) + "</span> <span class=\"n\">n=" + s.n + "</span>" : "–") + "</td>";
      }).join("") + "</tr>";
    });
    return '<table class="t bt">' + h + "</tbody></table>";
  }

  function sameGames(bt) {
    var w = [["train_with_close", "Training"], ["holdout_with_close", "Held out"]];
    var h = "<thead><tr><th>Team points, games with a real close</th>" + w.map(function (x) {
      return "<th>" + x[1] + " <span class=\"n\">(" + ((bt[x[0]] || {}).n_games || 0) + " games)</span></th>";
    }).join("") + "</tr></thead><tbody>";
    METHODS.forEach(function (m) {
      h += "<tr><th>" + esc(m[1]) + "</th>" + w.map(function (x) {
        var s = (((bt[x[0]] || {})[m[0]] || {}).team) || {};
        return "<td>" + (s.n ? "<b>" + f2(s.mae) + "</b> <span class=\"b\">bias " + sgn(s.bias) + "</span> <span class=\"n\">n=" + s.n + "</span>" : "–") + "</td>";
      }).join("") + "</tr>";
    });
    return '<table class="t bt">' + h + "</tbody></table>";
  }

  function verdict(bt) {
    var h = bt.holdout || {}, hc = bt.holdout_with_close || {};
    var gf = (bt.gap_new_minus_flat || {}).holdout || {}, gc = (bt.gap_new_minus_close || {}).holdout || {};
    var nf = (h.new || {}).team || {}, ff = (h.flat || {}).team || {};
    var nc = (hc.new || {}).team || {}, cc = (hc.close || {}).team || {};
    if (!nf.n) return "Not enough held-out games yet.";
    var better = gf.ci90 && gf.ci90[1] < 0;
    var behind = gc.ci90 && gc.ci90[0] > 0;
    return "Held out (" + h.n_games + " games): the new projection misses a team's score by " + f2(nf.mae) +
      " points on average, the flat 115.2 by " + f2(ff.mae) + " — " +
      (better ? "a real but small improvement" : "not a clear improvement") +
      " (" + f2(Math.abs(gf.gap)) + " points, 90% range " + f2(Math.abs(gf.ci90[1])) + " to " + f2(Math.abs(gf.ci90[0])) + "). " +
      "DraftKings' closing line misses by " + f2(cc.mae) + " on the " + hc.n_games + " games it has (new: " + f2(nc.mae) + "), so " +
      (behind ? "the new number is still worse than the market and shows no betting edge." : "the new number is about level with the market on this small sample.");
  }

  function rules(d) {
    var a = d.alt_rule_check || {};
    var w = [["train", "Training"], ["holdout", "Held out"]];
    var lab = [["flat", "Flat 115.2 → over 109.7"], ["new", "New projection − 5.5"], ["close", "DK close team line − 5.5"]];
    var h = "<thead><tr><th>Home team over (projection − 5.5)</th>" + w.map(function (x) { return "<th>" + x[1] + "</th>"; }).join("") +
      "</tr></thead><tbody>";
    lab.forEach(function (l) {
      h += "<tr><th>" + esc(l[1]) + "</th>" + w.map(function (x) {
        var s = (a[x[0]] || {})[l[0]] || {};
        return "<td><b>" + pct(s.hit_rate) + "</b> <span class=\"n\">n=" + (s.n || 0) + "</span></td>";
      }).join("") + "</tr>";
    });
    $("rules").innerHTML = '<table class="t bt">' + h + "</tbody></table>";
    var L = a.ledger_109_by_new_projection || {};
    var bh = function (rows) {
      return (rows || []).map(function (b) {
        return "<tr><th>" + esc(b.band) + "</th><td>" + b.n + "</td><td>" + b.won + "-" + b.lost + "</td><td><b>" + pct(b.hit_rate) +
          "</b></td><td class=\"" + (b.units >= 0 ? "pos" : "neg") + "\">" + sgn(b.units) + "</td></tr>";
      }).join("");
    };
    $("ledger").innerHTML = '<table class="t lg"><thead><tr><th>New projection for the home team</th><th>n</th><th>W-L</th><th>Hit</th><th>Units</th></tr></thead><tbody>' +
      bh(L.bands) + '</tbody></table><p class="pc">Held out only (12/1 on):</p><table class="t lg"><thead><tr><th>New projection</th><th>n</th><th>W-L</th><th>Hit</th><th>Units</th></tr></thead><tbody>' +
      bh(L.holdout_bands) + "</tbody></table>";
    $("ledgernote").textContent = L.n_settled + " settled of " + L.n_picks + " logged picks (" + esc(L.first_date) + " to " +
      esc(L.last_date) + "), every one at the same line, 109.7. Units are the ledger's own, priced at the model's fair " +
      "price (−224, needs 69.1% to break even), not a sportsbook price. Descriptive only: this split was not used to build anything.";
  }

  function method(d) {
    var m = d.method || {}, p = m.params || {};
    $("method").innerHTML = "<li>" + esc(m.formula) + ". L = this season's league average, pulled toward last season's with the weight of " +
      m.league_prior_obs + " team-games.</li>" +
      "<li>Ratings come from games on earlier dates only (no same-day games), weighted by age (half-life " + esc(p.half_life_days) +
      " days), shrunk toward " + esc(p.carry) + " × last season's end rating with the weight of " + esc(p.k) + " games. Home edge " +
      f2(m.home_edge_per_side) + " points per side, from 2025-26.</li>" +
      "<li>The three knobs were picked from a fixed grid of " + (m.selection_grid || []).length +
      " combinations by error on the training window only (" + esc(m.train_window) + "). Held-out games (" + esc(m.holdout_window) +
      ") were scored once.</li>" +
      "<li>No pace term: the repo keeps no possession history before 11/29, so points per game carry pace. Typical miss size (SD) on training: " +
      f1(m.residual_sd_train) + " points per team; the old alt model assumed 11.</li>" +
      "<li>" + esc(m.close_rule) + ".</li>";
  }

  function render(d) {
    var o = d.old_method || {};
    $("pricenote").innerHTML = "<b>Why this page exists:</b> the old NBA projection gives every team " + f1(o.flat_team_points) +
      " points in every game. " + esc(o.cause) + " The alt-total picker then always took the home team over 109.7.";
    slate(d);
    var bt = d.backtest || {};
    $("verdict").textContent = verdict(bt);
    $("bt_team").innerHTML = table(bt, "team");
    $("bt_game").innerHTML = table(bt, "game");
    $("bt_same").innerHTML = sameGames(bt);
    rules(d);
    method(d);
    $("meta").textContent = "Built " + stamp(d.generated_at) + " · " + (d.status || "") + " · source data/game_finals_nba.json, data/dk_lines_nba.json, data/espn_odds.json";
  }

  function fail(msg) { $("pricenote").textContent = msg; }

  if (window.NBA_PROJ_DATA) { render(window.NBA_PROJ_DATA); return; }
  fetch("data/nba_team_projections.json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function () { fail("The projections file is not published yet."); });
})();
