/* (2026-11-29) MATCHUP INPUTS panel, shared by the NHL and NFL desks: for each game not yet started, both teams'
   season rates side by side (the better number bold), who is in net / at quarterback (from The Board's lineup
   feed) and who is out. Data: data/nhl_inputs.json, data/nfl_inputs.json (python/nhl_inputs.py, nfl_inputs.py).

   CONTEXT ONLY: the desk models do not read these files. The footer of the panel says which inputs the model
   does use, so nobody mistakes a displayed stat for a model input.
   Usage: <section data-inputs="NHL"></section> + this script. */
(function () {
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const f1 = (v) => Number(v).toFixed(1), f2 = (v) => Number(v).toFixed(2), sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
  const CFG = {
    NHL: { file: "data/nhl_inputs.json", who: "In net", maxInj: 12,
           model: "the desk's model uses Elo, shots, the starting goalie and rest",
           rows: [["Record", "record", 0, String], ["Goals for", "gf_pg", 1, f2], ["Goals against", "ga_pg", -1, f2], ["Shots for", "sf_pg", 1, f1],
                  ["Shots against", "sa_pg", -1, f1], ["Shooting %", "sh_pct", 1, f1], ["Save %", "sv_pct", 1, f1], ["Faceoff %", "fo_pct", 1, f1],
                  ["Power-play goals", "ppg_pg", 1, f2]] },
    NBA: { file: "data/nba_inputs.json", who: "Availability", maxInj: 12,
           model: "the desk's model uses Elo and rotation-player availability, and NBA leans wait for the 5 PM ET injury report",
           rows: [["Record", "record", 0, String], ["Points", "pts_pg", 1, f1], ["Field goal %", "fg_pct", 1, f1], ["Three-point %", "tp_pct", 1, f1],
                  ["Threes made", "tpm_pg", 1, f1], ["Free throws attempted", "fta_pg", 1, f1], ["Rebounds", "reb_pg", 1, f1], ["Assists", "ast_pg", 1, f1],
                  ["Turnovers", "tov_pg", -1, f1], ["Steals", "stl_pg", 1, f1], ["Blocks", "blk_pg", 1, f1]] },
    NFL: { file: "data/nfl_inputs.json", who: "Quarterback", maxInj: 10,
           model: "the desk's model uses Elo and the starting quarterback",
           rows: [["Record", "record", 0, String], ["Points", "pts_pg", 1, f1], ["Total yards", "yds_pg", 1, f1], ["Passing yards", "pass_pg", 1, f1],
                  ["Rushing yards", "rush_pg", 1, f1], ["Third down %", "third_pct", 1, f1], ["Red-zone TD %", "rz_td_pct", 1, f1],
                  ["Turnover margin", "to_diff", 1, sg], ["Sacks taken", "sacks_taken_pg", -1, f2], ["Sacks made", "sacks_made_pg", 1, f2]] },
  };
  const J = (u) => fetch(u + "?t=" + Date.now(), { cache: "no-cache" }).then((r) => r.json());
  const short = (st) => String(st).replace("Injured Reserve", "IR").replace("Questionable", "Q").replace("Doubtful", "D");

  function mount(el) {
    const sport = String(el.dataset.inputs || "").toUpperCase(), C = CFG[sport];
    if (!C) return;
    el.classList.add("bk"); el.hidden = true;
    Promise.all([J(C.file), J("data/board.json").catch(() => ({}))]).then(([D, B]) => {
      const now = Date.now(), games = (D.games || []).filter((g) => g.state === "pre" && Date.parse(g.start) > now);
      if (!games.length) return;
      const lineup = {}; (B.games || []).forEach((g) => { if (g.sport === sport && g.lineup) lineup[g.id] = g.lineup; });
      const et = (iso) => new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET";
      const inj = (t) => { if (t.injuries == null) return "injury list unavailable"; if (!t.injuries.length) return "none listed";
        const xs = t.injuries.slice(0, C.maxInj).map((x) => `${esc(x.name)} (${esc(x.pos || "?")}, ${esc(short(x.status))}${x.type ? ", " + esc(String(x.type).toLowerCase()) : ""})`);
        return xs.join(" · ") + (t.injuries.length > C.maxInj ? ` · +${t.injuries.length - C.maxInj} more` : ""); };
      const body = games.map((g) => {
        const A = g.away, H = g.home, L = lineup[g.id] || {};
        const rows = C.rows.map(([lab, k, dir, f]) => {
          const a = A[k], h = H[k]; if (a == null && h == null) return "";
          const ba = dir && a != null && h != null && (a - h) * dir > 0, bh = dir && a != null && h != null && (h - a) * dir > 0;
          return `<tr><td>${lab}</td><td class="${ba ? "b" : "w"}">${a == null ? "—" : esc(f(a))}</td><td class="${bh ? "b" : "w"}">${h == null ? "—" : esc(f(h))}</td></tr>`; }).join("");
        const who = (side, T) => (L[side] && L[side].text) ? `<div><span class="k">${C.who} · ${esc(T.abbr)}</span><span class="${L[side].flag ? "flag" : ""}">${esc(L[side].text)}</span></div>` : "";
        // NHL: each side's goalies this season (record, save %, goals-against average), the number one first
        const goalies = (T) => !(T.goalies || []).length ? "" : `<div><span class="k">Goalies · ${esc(T.abbr)}</span>` + T.goalies.map((x) =>
          `${esc(x.name)}${x.gp ? ` <span class="ni-g">${esc(x.record)} · ${x.sv_pct != null ? "." + String(Math.round(x.sv_pct * 10)).padStart(3, "0") : "—"} · ${x.gaa != null ? Number(x.gaa).toFixed(2) : "—"} GAA · ${x.gs} starts</span>` : ` <span class="ni-g">no games this season</span>`}`).join(" · ") + `</div>`;
        return `<div class="ni-game"><div class="ni-h"><b>${esc(A.abbr)} @ ${esc(H.abbr)}</b><span>${esc(et(g.start))}</span></div>
          <table class="ni-t"><tr><th>per game</th><th>${esc(A.abbr)}</th><th>${esc(H.abbr)}</th></tr>${rows}</table>
          <div class="ni-x">${who("away", A)}${who("home", H)}${goalies(A)}${goalies(H)}<div><span class="k">Out · ${esc(A.abbr)}</span>${inj(A)}</div><div><span class="k">Out · ${esc(H.abbr)}</span>${inj(H)}</div></div></div>`; }).join("");
      el.innerHTML = `<div class="bk-bar"><b style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--text-2);">Matchup inputs</b>
          <span class="bk-meta">${games.length} game${games.length === 1 ? "" : "s"} · updated ${esc(window.etStamp ? window.etStamp(D.generated_at) : D.generated_at)}</span></div>
        ${body}
        <div class="bk-foot"><span>The better number in each row is bold. Season to date, from ESPN.</span>
          <span>Context only: ${C.model}. These rows are not yet model inputs.</span></div>`;
      el.hidden = false;
    }).catch(() => {});
  }
  const boot = () => document.querySelectorAll("[data-inputs]").forEach((el) => { if (!el.dataset.mounted) { el.dataset.mounted = "1"; mount(el); } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
