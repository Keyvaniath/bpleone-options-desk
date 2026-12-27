/* (2026-11-29) STANDINGS by division for the NHL, NFL and NBA desks, from ESPN's public standings feed
   (read in the browser). Sorted the way each league ranks: NHL by points then fewer games played, NFL and
   NBA by win percentage. Context only: no model, pick, grade or price reads this.
   Usage: <section data-standings="NHL"></section> + this script. */
(function () {
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CFG = {
    NHL: { path: "hockey/nhl", cols: [["GP", "gamesPlayed"], ["W", "wins"], ["L", "losses"], ["OTL", "otLosses"], ["PTS", "points", 1], ["DIFF", "pointDifferential"], ["STRK", "streak"]],
           sort: (a, b) => (b.v.points - a.v.points) || (a.v.gamesPlayed - b.v.gamesPlayed) || (b.v.wins - a.v.wins) },
    NFL: { path: "football/nfl", cols: [["W", "wins"], ["L", "losses"], ["T", "ties"], ["PCT", "winPercent", 1], ["PF", "pointsFor"], ["PA", "pointsAgainst"], ["DIFF", "pointDifferential"], ["STRK", "streak"]],
           sort: (a, b) => (b.v.winPercent - a.v.winPercent) || (b.v.wins - a.v.wins) || (b.v.pointDifferential - a.v.pointDifferential) },
    NBA: { path: "basketball/nba", cols: [["W", "wins"], ["L", "losses"], ["PCT", "winPercent", 1], ["DIFF", "differential"], ["STRK", "streak"]],
           sort: (a, b) => (b.v.winPercent - a.v.winPercent) || (b.v.wins - a.v.wins) },
  };

  // every group that has entries (division level), in feed order, with its parent's name for context
  function groups(node, parent, out) {
    out = out || [];
    const es = ((node || {}).standings || {}).entries || [];
    if (es.length) out.push({ name: node.name || node.abbreviation || "", parent: parent || "", entries: es.map((e) => {
      const d = {}, v = {}; (e.stats || []).forEach((s) => { d[s.name] = s.displayValue; v[s.name] = Number(s.value); });
      return { abbr: (e.team || {}).abbreviation || "", name: (e.team || {}).shortDisplayName || (e.team || {}).displayName || "", d, v }; }) });
    ((node || {}).children || []).forEach((c) => groups(c, node.name || node.abbreviation || parent, out));
    return out;
  }

  function mount(el) {
    const sport = String(el.dataset.standings || "").toUpperCase(), C = CFG[sport];
    if (!C) return;
    el.classList.add("bk"); el.hidden = true;
    fetch(`https://site.api.espn.com/apis/v2/sports/${C.path}/standings?level=3`, { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((S) => {
        const gs = groups(S).filter((g) => g.entries.length);
        if (!gs.length) return;
        const cell = (e, k) => { const t = e.d[k]; return t == null || t === "" ? "—" : esc(t); };
        const tables = gs.map((g) => {
          const rows = g.entries.slice().sort(C.sort).map((e, i) => `<tr><td class="t"><span class="st-n">${i + 1}</span><b>${esc(e.abbr)}</b> <span class="muted">${esc(e.name)}</span></td>` +
            C.cols.map(([, k, strong]) => `<td class="n${strong ? " s" : ""}${k === "streak" ? (String(e.d[k] || "").charAt(0) === "W" ? " pos" : String(e.d[k] || "").charAt(0) === "L" ? " neg" : "") : ""}">${cell(e, k)}</td>`).join("") + `</tr>`).join("");
          return `<div class="st-g"><table class="rec-t st-t"><thead><tr><th>${esc(g.name)}</th>${C.cols.map(([l]) => `<th class="n">${l}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`; }).join("");
        el.innerHTML = `<div class="bk-bar"><b style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);">${sport} standings</b><span class="bk-meta">by division · ESPN</span></div>
          <div class="st-w">${tables}</div>`;
        el.hidden = false;
      }).catch(() => {});
  }
  const boot = () => document.querySelectorAll("[data-standings]").forEach((el) => { if (!el.dataset.mounted) { el.dataset.mounted = "1"; mount(el); } });
  window.EdgeStandings = { _groups: groups, _sort: (sport) => CFG[sport].sort };
  if (typeof document !== "undefined" && document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else if (typeof document !== "undefined" && document.querySelectorAll) boot();
})();
