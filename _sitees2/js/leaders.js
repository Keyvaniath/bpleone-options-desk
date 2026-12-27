/* (2026-11-29) LEADERS AND PACE: who leads each key stat this season and, for counting stats, the full-season
   pace: total / his team's games played x the season's length. Source: ESPN's public leaders and standings
   feeds, read in the browser.

   A pace is arithmetic, not a forecast: it assumes the player keeps this rate per TEAM game and plays every
   remaining game. It is the honest way to watch a record chase (the News block carries the stories).
   Nothing here feeds a model, a pick, a grade or a price.
   Usage: <section data-leaders="NHL"></section> + this script. */
(function () {
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CFG = {
    NHL: { path: "hockey/nhl", season: 82, cats: [["points", "Points", 1], ["goals", "Goals", 1], ["assists", "Assists", 1], ["wins", "Goalie wins", 1],
                                                  ["savePct", "Save %", 0], ["avgGoalsAgainst", "Goals against avg", 0], ["shutouts", "Shutouts", 1], ["plusMinus", "Plus / minus", 0]] },
    NFL: { path: "football/nfl", season: 17, cats: [["passingYards", "Passing yards", 1], ["passingTouchdowns", "Passing TDs", 1], ["rushingYards", "Rushing yards", 1],
                                                    ["rushingTouchdowns", "Rushing TDs", 1], ["receivingYards", "Receiving yards", 1], ["receptions", "Receptions", 1],
                                                    ["sacks", "Sacks", 1], ["interceptions", "Interceptions", 1]] },
    NBA: { path: "basketball/nba", season: 82, cats: [["pointsPerGame", "Points per game", 0], ["reboundsPerGame", "Rebounds per game", 0], ["assistsPerGame", "Assists per game", 0],
                                                      ["3PointsMadePerGame", "Threes per game", 0], ["stealsPerGame", "Steals per game", 0], ["blocksPerGame", "Blocks per game", 0],
                                                      ["doubleDouble", "Double-doubles", 1], ["points", "Total points", 1]] },
  };
  const J = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });

  // team abbreviation -> games played, from the standings tree (any depth of conference / division)
  function gamesPlayed(node, out) {
    out = out || {};
    if (!node || typeof node !== "object") return out;
    ((node.standings || {}).entries || []).forEach((e) => {
      const st = {}; (e.stats || []).forEach((s) => { st[s.name] = Number(s.value); });
      const gp = st.gamesPlayed > 0 ? st.gamesPlayed : (st.wins || 0) + (st.losses || 0) + (st.ties || 0) + (st.otLosses || 0);
      if ((e.team || {}).abbreviation && gp > 0) out[e.team.abbreviation] = gp;
    });
    (node.children || []).forEach((c) => gamesPlayed(c, out));
    return out;
  }
  // pace over a full season: value / team games x season length (null when it cannot be computed)
  function pace(value, teamGp, season) {
    if (!(value > 0) || !(teamGp > 0) || teamGp >= season) return null;
    return Math.round(value / teamGp * season);
  }

  function mount(el) {
    const sport = String(el.dataset.leaders || "").toUpperCase(), C = CFG[sport];
    if (!C) return;
    el.classList.add("bk"); el.hidden = true;
    const top = Number(el.dataset.top || 3);
    Promise.all([J(`https://site.api.espn.com/apis/site/v3/sports/${C.path}/leaders`),
                 J(`https://site.api.espn.com/apis/v2/sports/${C.path}/standings`).catch(() => null)]).then(([L, S]) => {
      const cats = {}; (((L || {}).leaders || {}).categories || []).forEach((c) => { cats[c.name] = c; });
      const gp = S ? gamesPlayed(S) : {};
      const blocks = C.cats.map(([key, label, counting]) => {
        const c = cats[key]; if (!c || !(c.leaders || []).length) return "";
        const rows = c.leaders.slice(0, top).map((x, i) => {
          const a = x.athlete || {}, tm = ((x.team || a.team || {}).abbreviation) || "";
          const p = counting ? pace(Number(x.value), gp[tm], C.season) : null;
          return `<div class="ld-r"><span class="ld-n">${i + 1}</span><span class="ld-p">${esc(a.displayName || "")} <span class="ld-t">${esc(tm)}</span></span>
            <span class="ld-v">${esc(x.displayValue)}</span><span class="ld-pc"${p != null ? ` title="${esc(x.displayValue)} in ${gp[tm]} team games, over ${C.season}: arithmetic, not a forecast"` : ""}>${p != null ? "pace " + p.toLocaleString("en-US") : ""}</span></div>`; }).join("");
        return `<div class="ld-c"><div class="ld-h">${label}</div>${rows}</div>`; }).filter(Boolean).join("");
      if (!blocks) return;
      el.innerHTML = `<div class="bk-bar"><b style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);">${sport} leaders and pace</b>
          <span class="bk-meta">season to date · ESPN</span></div>
        <div class="ld-g">${blocks}</div>
        <div class="bk-foot"><span>Pace = the total divided by his team's games played, times a ${C.season}-game season. It assumes he keeps this rate and plays every remaining game: arithmetic, not a forecast.</span>
          <span><a href="news.html?sport=${sport}&type=record">Record-chase headlines →</a></span></div>`;
      el.hidden = false;
    }).catch(() => {});
  }
  const boot = () => document.querySelectorAll("[data-leaders]").forEach((el) => { if (!el.dataset.mounted) { el.dataset.mounted = "1"; mount(el); } });
  window.EdgeLeaders = { _gamesPlayed: gamesPlayed, _pace: pace };
  if (typeof document !== "undefined" && document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else if (typeof document !== "undefined" && document.querySelectorAll) boot();
})();
