/* (2026-12-26) REAL PRICES on NHL / NBA pick cards (data/real_prices.json <- python/real_prices.py).
   A pick shows "Book -115 (DK, 7:02 PM ET)" only when DraftKings posted that exact market (same game,
   side and line) in a fresh pre-game snapshot when the pick was written -- it is graded at that price.
   Everything else says "Model price only": its units are the model's own fair odds.
   Mount points: <section data-real-prices="NHL"> (or NBA, or ALL), optional data-coverage="1". */
(function () {
  "use strict";
  var CSS = ".rp-wrap{margin:0}.rp-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 10px}" +
    ".rp-head b{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-2,#9fb0c8)}" +
    ".rp-head .rp-sum{font-size:12px;color:var(--text-2,#9fb0c8)}" +
    ".rp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}" +
    ".rp-card{background:var(--bg-1,#0c1118);border:1px solid var(--line,#1f2a3a);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:7px}" +
    ".rp-card.priced{border-left:3px solid var(--accent,#4ade80)}.rp-card.model{border-left:3px solid var(--line,#1f2a3a)}" +
    ".rp-top{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--text-3,#6a7a93)}" +
    ".rp-sp{font-weight:700;letter-spacing:.06em}" +
    ".rp-sel{font-size:15px;font-weight:700;color:var(--text,#e7edf6);line-height:1.25}" +
    ".rp-sub{font-size:12px;color:var(--text-2,#9fb0c8)}" +
    ".rp-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:8px;font-family:'JetBrains Mono',monospace;font-size:12.5px;font-weight:700;width:max-content;max-width:100%}" +
    ".rp-badge.book{background:rgba(74,222,128,.12);color:var(--accent,#4ade80)}" +
    ".rp-badge.model{background:rgba(159,176,200,.10);color:var(--text-2,#9fb0c8)}" +
    ".rp-badge small{font-weight:500;opacity:.85}" +
    ".rp-nums{display:flex;gap:14px;flex-wrap:wrap;font-family:'JetBrains Mono',monospace;font-size:11.5px;color:var(--text-2,#9fb0c8)}" +
    ".rp-nums span b{color:var(--text,#e7edf6);font-weight:600}" +
    ".rp-why{font-size:11px;color:var(--text-3,#6a7a93)}" +
    ".pos{color:var(--accent,#4ade80)!important}.neg{color:var(--red,#f87171)!important}" +
    ".rp-cov{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}" +
    ".rp-cov th,.rp-cov td{padding:7px 8px;border-bottom:1px solid var(--line-soft,#182231);text-align:left}" +
    ".rp-cov th{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--text-3,#6a7a93);font-weight:600}" +
    ".rp-cov td.n{text-align:right;font-family:'JetBrains Mono',monospace}" +
    ".rp-yes{color:var(--accent,#4ade80);font-weight:700}.rp-no{color:var(--text-3,#6a7a93)}" +
    ".rp-note{font-size:11.5px;color:var(--text-3,#6a7a93);line-height:1.5;margin:10px 0 0}" +
    ".rp-more{margin-top:8px;background:none;border:1px solid var(--line,#1f2a3a);color:var(--text-2,#9fb0c8);border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer}";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function am(a) { if (a == null || a === "") return "—"; a = Number(a); return (a > 0 ? "+" : "\u2212") + Math.abs(a); }
  function pct(p) { return p == null ? "—" : (100 * p).toFixed(1) + "%"; }
  function et(iso) {
    if (!iso) return "";
    var d = new Date(/Z$|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z");
    if (isNaN(d)) return "";
    try { return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET"; }
    catch (e) { return d.toISOString().slice(11, 16) + " UTC"; }
  }
  function day(s) {
    if (!s) return "";
    var d = new Date(s + "T12:00:00Z");
    return isNaN(d) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  }
  var BOOK_ABBR = { "DraftKings via ESPN scoreboard": "DK" };
  var WHY = {
    no_free_feed: "No free sportsbook price for this market in our feeds",
    line_mismatch: "DraftKings did not post this side / line",
    game_not_found: "Game not on the DraftKings board",
    no_quote: "DraftKings posted no price for this game",
    stale_snapshot: "No fresh DraftKings snapshot when the pick was written",
    game_started: "Game had started"
  };

  function selection(r) {
    var mk = String(r.market || "").toUpperCase(), mu = String(r.player_or_matchup || r.matchup || "");
    var parts = mu.split(/\s+@\s+/), m;
    if (parts.length === 2 && (m = mk.match(/^(HOME|AWAY)_(PLUS|MINUS)_([\d.]+)$/))) {
      return { sel: (m[1] === "HOME" ? parts[1] : parts[0]) + " " + (m[2] === "PLUS" ? "+" : "\u2212") + m[3], sub: mu };
    }
    if (parts.length === 2 && (m = mk.match(/^ML_(HOME|AWAY)$/))) {
      return { sel: (m[1] === "HOME" ? parts[1] : parts[0]) + " to win", sub: mu };
    }
    var lab = String(r.market_label || mk.replace(/_/g, " ")).replace(/\bOver\b/, "over").replace(/\bUnder\b/, "under");
    if (parts.length === 2) return { sel: lab, sub: mu };
    return { sel: mu, sub: lab + (r.matchup && r.matchup !== mu ? " · " + r.matchup : "") };
  }

  function card(r) {
    var s = selection(r), priced = r.book_american != null;
    var p = r.prob;
    var badge = priced
      ? '<span class="rp-badge book">Book ' + am(r.book_american) + ' <small>(' + esc(BOOK_ABBR[r.book_source] || "book") +
        (r.book_captured_at ? ", " + esc(et(r.book_captured_at)) : "") + ")</small></span>"
      : '<span class="rp-badge model">Model price only</span>';
    var nums = '<span>model <b>' + pct(p) + '</b></span><span>model fair <b>' + am(r.fair_american) + '</b></span>';
    if (priced && r.book_ev_pct != null) {
      nums += '<span>EV at book <b class="' + (r.book_ev_pct >= 0 ? "pos" : "neg") + '">' + (r.book_ev_pct >= 0 ? "+" : "") + r.book_ev_pct.toFixed(1) + "%</b></span>";
    }
    var close = "";
    if (r.book_close_status === "closed") {
      close = '<div class="rp-nums"><span>close <b>' + am(r.book_close_american) + '</b>' + (r.book_close_at ? " (" + esc(et(r.book_close_at)) + ")" : "") +
        '</span><span>' + (r.book_clv_pp >= 0 ? 'beat the close by <b class="pos">' : 'worse than close by <b class="neg">') + Math.abs(r.book_clv_pp).toFixed(1) + " pts</b></span></div>";
    } else if (r.book_close_status === "line_moved") {
      close = '<div class="rp-why">Line moved to ' + esc(r.book_close_line) + " by the close (no like-for-like closing price)</div>";
    }
    var res = r.result && r.result !== "pending" ? ' · <span class="' + (r.result === "won" ? "pos" : r.result === "lost" ? "neg" : "") + '">' + esc(r.result) + "</span>" : "";
    var why = priced ? "Graded at this DraftKings price" : (WHY[r.book_status] || "Recorded before real prices were stamped") + " · graded at the model's own price";
    return '<div class="rp-card ' + (priced ? "priced" : "model") + '">' +
      '<div class="rp-top"><span class="rp-sp">' + esc(r.sport) + " · " + esc(r.family || "") + "</span><span>" + esc(day(r.date)) + res + "</span></div>" +
      '<div class="rp-sel">' + esc(s.sel) + '</div><div class="rp-sub">' + esc(s.sub) + "</div>" +
      badge + '<div class="rp-nums">' + nums + "</div>" + close +
      '<div class="rp-why">' + esc(why) + "</div></div>";
  }

  function coverage(doc, sport) {
    var rows = (doc.coverage || []).filter(function (c) { return sport === "ALL" || c.sport === sport; });
    if (!rows.length) return "";
    var h = '<table class="rp-cov"><thead><tr><th>Market</th><th class="n">Picks (' + esc(doc.window_days || 30) + 'd)</th><th class="n">With book price</th><th>Free price feed?</th></tr></thead><tbody>';
    rows.forEach(function (c) {
      h += "<tr><td>" + (sport === "ALL" ? esc(c.sport) + " · " : "") + esc(c.family) + '</td><td class="n">' + c.n + '</td><td class="n">' + c.n_book +
        (c.n ? " (" + Math.round(100 * c.n_book / c.n) + "%)" : "") + "</td><td>" +
        (c.free_feed ? '<span class="rp-yes">Yes</span> <span class="rp-no">' + esc(c.why) + "</span>" : '<span class="rp-no">No</span>') + "</td></tr>";
    });
    return h + "</tbody></table>";
  }

  function render(el, doc) {
    var sport = (el.getAttribute("data-real-prices") || "ALL").toUpperCase();
    var limit = parseInt(el.getAttribute("data-limit") || "12", 10);
    var rows = (doc.cards || []).filter(function (r) { return sport === "ALL" || r.sport === sport; });
    var nb = rows.filter(function (r) { return r.book_american != null; }).length;
    var t = doc.totals || {}, sum = [];
    ["NHL", "NBA"].forEach(function (k) {
      if ((sport === "ALL" || sport === k) && t[k] && t[k].n) sum.push(k + " " + t[k].n_book + " of " + t[k].n + " picks at a real price (" + (doc.window_days || 30) + "d)");
    });
    var h = '<div class="rp-wrap"><div class="rp-head"><b>' + (sport === "ALL" ? "NHL + NBA" : esc(sport)) + (limit === 0 ? " · market coverage" : " picks · real price check") + "</b>" +
      '<span class="rp-sum">' + (limit === 0 ? "which markets can be tracked honestly" : rows.length ? nb + " of " + rows.length + " picks on this slate carry a DraftKings price" : "No picks for the latest slate") + "</span></div>";
    if (rows.length && limit > 0) {
      h += '<div class="rp-grid">' + rows.slice(0, limit).map(card).join("") + "</div>";
      if (rows.length > limit) h += '<button class="rp-more" type="button">Show all ' + rows.length + "</button>";
    }
    var cov = el.getAttribute("data-coverage") === "1";
    if (sum.length) h += '<p class="rp-note">' + esc(sum.join(" · ")) + (cov ? "" : ' · <a href="real-prices.html">Which markets can be tracked honestly →</a>') + "</p>";
    if (cov) h += coverage(doc, sport) + '<p class="rp-note">' + esc(doc.note || "") + "</p>";
    el.innerHTML = h + "</div>";
    el.hidden = false;
    var b = el.querySelector(".rp-more");
    if (b) b.addEventListener("click", function () { el.querySelector(".rp-grid").innerHTML = rows.map(card).join(""); b.remove(); });
  }

  function boot() {
    var els = document.querySelectorAll("[data-real-prices]");
    if (!els.length) return;
    if (!document.getElementById("rp-css")) {
      var st = document.createElement("style"); st.id = "rp-css"; st.textContent = CSS; document.head.appendChild(st);
    }
    var go = function (doc) { Array.prototype.forEach.call(els, function (el) { render(el, doc || {}); }); };
    if (window.REAL_PRICES_DATA) return go(window.REAL_PRICES_DATA);
    fetch("data/real_prices.json?t=" + Date.now(), { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(go);
  }
  window.EdgeStatRealPrices = { render: render, card: card };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
