/* (2026-11-29) THE ODDS BOARD: a sportsbook-style table of every game on data/board.json.
   One row per game: time, teams, spread, moneyline, total (DraftKings prices as the board recorded
   them) and OUR SIDE (the grade, the bet and its price). Games that have started are folded in from
   ESPN's public scoreboard with the live score or the final, and our bet's standing; their prices
   are closed, so the price cells show a dash. Click a row for the reasoning, the line since
   DraftKings opened it and the lineup notes.

   Read-only: nothing here logs or grades a bet (all_picks_tracker.py does that from the ledger).
   Usage: <div id="book"></div>  EdgeBook.mount(el, { board, live: true, defaultSport: "ALL" })  */
(function () {
  const MAJOR = ["NFL", "NBA", "NHL"], COLLEGE = ["NCAAF", "NCAAB"];
  const ESPN = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl" };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const am = (a) => (a == null || a === "" || isNaN(a)) ? "" : (Number(a) > 0 ? "+" + Number(a) : "" + Number(a)).replace("-", "−");
  const ln = (x) => (x == null || isNaN(x)) ? "" : (Number(x) > 0 ? "+" + Number(x) : Number(x) === 0 ? "PK" : "" + Number(x)).replace("-", "−");
  const etYmd = (d) => (d || new Date()).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const etTime = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }); };
  const dayLabel = (ymd, today) => { const d = new Date(ymd + "T12:00:00Z");
    const s = d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
    return ymd === today ? "Today · " + s : s; };
  const pct = (p) => p == null ? "" : Math.round(p * 100) + "%";
  const ip = (x) => (x > 0 ? 100 / (x + 100) : -x / (-x + 100));
  const stampEt = (v) => { const s = String(v || ""); const t = Date.parse(s.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? "" : "Z"));
    return isNaN(t) ? "" : new Date(t).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) + " ET"; };

  const na = `<span class="bk-na">—</span>`;
  const cell2 = (a, b) => `<div class="bk-num">${a || na}<br>${b || na}</div>`;

  function sideCell(g, bet) {
    if (g.noline) return `<div class="bk-side"><span class="sub">off the board · no DraftKings line yet</span></div>`;
    // a started game: our bet and how it stands
    if (g.started) {
      if (!bet) return `<div class="bk-side"><span class="sub">no bet</span></div>`;
      const mine = bet.team === g.home ? Number(g.hs) : Number(g.as), theirs = bet.team === g.home ? Number(g.as) : Number(g.hs);
      const res = { win: "won", loss: "lost" }[bet.result] || bet.result;
      let st, cls = "";
      if (res === "won" || res === "lost" || res === "push") { st = res.toUpperCase(); cls = res === "won" ? "pos" : res === "lost" ? "neg" : ""; }
      else if (g.ppd) { st = String(g.detail || "postponed").toLowerCase() + " · bet stays open"; }
      else { const d = mine - theirs; st = g.done ? (d > 0 ? "won · grading" : d < 0 ? "lost · grading" : "tied · grading") : (d > 0 ? `leading by ${d}` : d < 0 ? `trailing by ${-d}` : "tied"); cls = d > 0 ? "pos" : d < 0 ? "neg" : ""; }
      return `<div class="bk-side"><span class="bk-g ${esc(bet.grade || "")}">${esc(bet.grade || "·")}</span><span class="pk">${esc(bet.team)} <span class="px">${am(bet.price)}</span></span>` +
        (bet.alpha ? `<span class="al">ALPHA${bet.alpha === "✓" ? "" : " " + esc(bet.alpha)}</span>` : "") + `<span class="sub ${cls}">${esc(st)}</span></div>`;
    }
    const G = g.grade || "D", p = g.pick, ms = g.model_side;
    const badge = `<span class="bk-g ${esc(G)}">${esc(G)}</span>`;
    const al = g.alpha_rank ? `<span class="al">ALPHA ${esc(g.alpha_rank)}</span>` : "";
    if (p) {
      const sub = p.kind === "desk" || G === "A" || G === "B"
        ? `model ${pct(p.prob_model)} · DK ${pct(p.prob_dk)}${p.ev_pct != null ? ` · EV ${p.ev_pct > 0 ? "+" : ""}${Number(p.ev_pct).toFixed(1)}%` : ""}`
        : `lean, not an edge · model ${pct(p.prob_model)} · DK ${pct(p.prob_dk)}`;
      return `<div class="bk-side">${badge}<span class="pk">${esc(p.team)} <span class="px">${am(p.book_american)}</span></span>${al}<span class="sub">${sub}</span></div>`;
    }
    if (G === "HOLD") return `<div class="bk-side">${badge}<span class="sub">${esc(g.hold || "on hold")}</span></div>`;
    if (ms) return `<div class="bk-side">${badge}<span class="sub">no bet · model ${pct(ms.prob_model)} ${esc(ms.team)}, DK ${pct(ms.prob_dk)}</span></div>`;
    return `<div class="bk-side">${badge}<span class="sub">no bet</span></div>`;
  }

  function row(g, bet, showSport) {
    const o = g.odds || {}, mv = o.move || {}, pk = g.pick || (g.started && bet ? { team: bet.team } : null);
    const dot = (t) => pk && pk.team === t ? `<span class="us" title="our side"></span>` : "";
    const sp = showSport ? `<span class="spt">${esc(g.sport)}</span>` : "";
    const sc = (v) => g.started && !g.ppd ? `<span class="sc">${esc(v)}</span>` : "";
    const time = g.started
      ? (g.done ? `<div class="bk-time">Final</div>` : g.ppd ? `<div class="bk-time">${esc(g.detail || "Postponed")}</div>` : `<div class="bk-time"><span class="lv">LIVE</span><br>${esc(g.detail || "")}</div>`)
      : `<div class="bk-time">${esc(etTime(g.start))}<br><span style="color:var(--text-3)">ET</span></div>`;
    const teams = `<div class="bk-teams"><div class="t">${sp}${esc(g.away)}${dot(g.away)}${sc(g.as)}</div><div class="t">${sp ? `<span class="spt"></span>` : ""}${esc(g.home)}${dot(g.home)}${sc(g.hs)}</div></div>`;
    let spread = cell2("", ""), money = cell2("", ""), total = cell2("", "");
    if (!g.started) {
      const big = mv.move_home_pts != null && Math.abs(mv.move_home_pts) >= 3;
      const tag = (home) => big && ((mv.move_home_pts > 0) === home) ? `<span class="mv up" title="The no-vig price has moved ${Math.abs(mv.move_home_pts).toFixed(1)} points toward this side since DraftKings opened it">▲${Math.abs(mv.move_home_pts).toFixed(1)}</span>` : "";
      if (o.spread_home_line != null || o.spread_home != null) {
        const hl = o.spread_home_line != null ? o.spread_home_line : o.spread_home, al = o.spread_away_line != null ? o.spread_away_line : -hl;
        spread = cell2(`${ln(al)}<span class="jc">${am(o.spread_away_price)}</span>`, `${ln(hl)}<span class="jc">${am(o.spread_home_price)}</span>`);
      }
      if (o.ml_home != null) money = cell2(`<span class="px">${am(o.ml_away)}</span>${tag(false)}`, `<span class="px">${am(o.ml_home)}</span>${tag(true)}`);
      if (o.total != null) total = cell2(`O ${esc(o.total)}<span class="jc">${am(o.over_price)}</span>`, `U ${esc(o.total)}<span class="jc">${am(o.under_price)}</span>`);
    }
    // the expandable detail
    const more = [];
    if (g.reason) more.push(`<div>${esc(g.reason)}</div>`);
    if (g.noline) more.push(`<div>On today's schedule, but ESPN carries no DraftKings line for it yet (often a late game waiting on an injury report). It is graded like every other game once a price is posted; with no price there is no bet.</div>`);
    if (mv.open_ml_home != null && !g.started) more.push(`<div><span class="k">Line</span>opened ${esc(g.away)} ${am(mv.open_ml_away)} / ${esc(g.home)} ${am(mv.open_ml_home)}` +
      (mv.open_spread_home != null ? `, ${esc(g.home)} ${ln(mv.open_spread_home)}` : "") + (mv.open_total != null ? `, total ${esc(mv.open_total)}` : "") +
      ` · now ${am(o.ml_away)} / ${am(o.ml_home)}${o.hold_pct != null ? ` · hold ${Number(o.hold_pct).toFixed(1)}%` : ""}</div>`);
    if (g.lineup) ["away", "home"].forEach((s) => { const L = g.lineup[s]; if (L && L.text) more.push(`<div><span class="k">${esc(s === "away" ? g.away : g.home)}</span><span class="${L.flag ? "flag" : ""}">${esc(L.text)}</span></div>`); });
    (g.open_bets || []).forEach((r) => { const now = r.team === g.home ? o.ml_home : o.ml_away; const pts = now != null ? (ip(now) - ip(r.book_american)) * 100 : null;
      more.push(`<div><span class="k">Open bet</span>${esc(r.team)} ${am(r.book_american)} logged, grade ${esc(r.grade)}` + (pts != null ? ` · now ${am(now)} · <span class="${pts > 0 ? "pos" : pts < 0 ? "neg" : ""}">${pts > 0 ? "+" : pts < 0 ? "−" : ""}${Math.abs(pts).toFixed(1)} pts</span> vs the current line` : "") + `</div>`); });
    more.push(`<div><a href="board.html">Full card, line chart and bet slip on The Board →</a>${g.page ? ` · <a href="${esc(g.page)}">${esc(g.sport)} desk</a>` : ""}</div>`);
    return `<div class="bk-game" data-id="${esc(g.sport + g.id)}"><div class="bk-row" role="button" tabindex="0" aria-label="${esc(g.away)} at ${esc(g.home)}: show the detail">${time}${teams}${spread}${money}${total}${sideCell(g, bet)}</div><div class="bk-more">${more.join("")}</div></div>`;
  }

  async function liveGames(sport, day) {
    const u = `https://site.api.espn.com/apis/site/v2/sports/${ESPN[sport]}/scoreboard?dates=${day.replace(/-/g, "")}`;
    const j = await fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return (j.events || []).filter((e) => etYmd(new Date(e.date)) === day).map((e) => {
      const c = (e.competitions || [])[0] || {}, f = (h) => (c.competitors || []).find((t) => t.homeAway === h) || {};
      const H = f("home"), A = f("away"), st = (e.status || {}).type || {};
      return { sport, id: String(e.id), date: day, start: e.date, away: (A.team || {}).abbreviation, home: (H.team || {}).abbreviation,
               matchup: `${(A.team || {}).abbreviation} @ ${(H.team || {}).abbreviation}`, as: A.score, hs: H.score,
               state: st.state, detail: st.shortDetail, done: !!st.completed, started: st.state !== "pre",
               ppd: st.state === "post" && !st.completed };
    });
  }

  /* WHICH ROWS, IN WHICH DAYS (pure: tested in python/tests/js/book_test.js).
     - pre-start rows come from the board file; a game ESPN says has STARTED is shown from the scoreboard
       (score, our bet's standing) even if the board file still lists it with pre-game prices: the board
       refreshes hourly, kickoff does not wait for it
     - "ALL" = the three majors, today only (or the next day with games when today has none);
       a sport tab = every upcoming day of that sport
     - a game on today's scoreboard that DraftKings has not priced yet is listed as "off the board"
     - a tab's count is today's games (board + scoreboard), each game once */
  function plan(B, live, sport) {
    const today = B.date_et, games = B.games || [];
    const count = (s) => { const ids = new Set(games.filter((g) => g.sport === s && g.date === today).map((g) => g.id));
      (live[s] || []).forEach((g) => { if (g.started || g.date === today) ids.add(g.id); }); return ids.size; };
    const tabs = ["ALL"].concat(MAJOR, COLLEGE.filter((s) => games.some((g) => g.sport === s)));
    const nextDay = (s) => { const d = games.filter((g) => g.sport === s && g.date > today).map((g) => g.date).sort()[0]; return d ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) : 0; };
    const want = (g) => sport === "ALL" ? MAJOR.includes(g.sport) : g.sport === sport;
    const openRows = ((B.results || {}).open || []);
    const started = new Set();
    Object.keys(live).forEach((s) => (live[s] || []).forEach((g) => { if (g.started) started.add(g.sport + "|" + g.id); }));
    const rows = games.filter(want).filter((g) => !started.has(g.sport + "|" + g.id)).map((g) => Object.assign({}, g, {
      open_bets: openRows.filter((r) => r.sport === g.sport && r.matchup === g.matchup && r.date === g.date && !(g.pick && g.pick.team === r.team && g.pick.book_american === r.book_american)) }));
    Object.keys(live).forEach((s) => (live[s] || []).forEach((g) => { if (g.started && want(g) && !rows.some((x) => x.sport === g.sport && x.id === g.id)) rows.push(g); }));
    // on today's scoreboard, not started, and not on the board file: DraftKings has no line up yet. A book
    // lists that game as off the board; leaving it out would understate the slate
    Object.keys(live).forEach((s) => (live[s] || []).forEach((g) => { if (!g.started && g.date === today && want(g) && !games.some((x) => x.sport === g.sport && x.id === g.id))
      rows.push(Object.assign({}, g, { noline: true })); }));
    let days = Array.from(new Set(rows.map((g) => g.date))).sort();
    if (sport === "ALL") days = days.filter((d) => d === today).concat(days.filter((d) => d > today).slice(0, days.some((d) => d === today) ? 0 : 1));
    return { today, tabs, count, nextDay, rows, days };
  }

  /* TODAY'S COUNT for the page's summary line (pure, tested). The board file's own counts drop a game
     the moment it starts, so at 8 PM a three-game night read "1 game, 1 bet" above a table showing three.
     This counts what the table shows: every NFL / NBA / NHL game today, and every one of them we have a
     bet on (a listed pick before the start, a logged bet after it). */
  function dayCount(B, live, bets) {
    const P = plan(B, live || {}, "ALL"), rs = P.rows.filter((g) => g.date === P.today);
    return { day: P.today, games: rs.length,
             // (2026-12-15) leans are info only: a bet is a pick with a bet grade (A or B)
             bets: rs.filter((g) => (g.pick && (B.bet_grades || ["A", "B", "C"]).includes(g.grade)) || (g.started && (bets || []).some((b) => b.sport === g.sport && b.matchup === g.matchup))).length };
  }

  async function mount(el, opts) {
    opts = opts || {};
    let B = opts.board || await fetch("data/board.json?t=" + Date.now(), { cache: "no-cache" }).then((r) => r.json());
    let sport = opts.defaultSport || "ALL", live = {}, liveErr = false;
    const open = new Set();
    const betsFor = (day) => (window.EdgeSlate ? window.EdgeSlate.betsFor(B, day) : []);

    // prices older than two hours are flagged: the scheduler has missed runs before, and an old price must
    // never read as a current one
    const staleNote = () => { const v = String(B.odds_observed_at || B.generated_at || ""), t = Date.parse(v.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? "" : "Z"));
      if (isNaN(t)) return ""; const m = Math.round((Date.now() - t) / 60000);
      return m > 120 ? ` · <span class="neg" title="The board file has not refreshed for ${m} minutes: these prices may have moved.">${Math.floor(m / 60)}h ${m % 60}m old</span>` : ""; };
    const draw = () => {
      const P = plan(B, live, sport), today = P.today, tabs = P.tabs, count = P.count, nextDay = P.nextDay, rows = P.rows, days = P.days;
      const bets = {};
      const body = days.map((d) => {
        const bs = bets[d] || (bets[d] = betsFor(d));
        const rs = rows.filter((g) => g.date === d).sort((a, b) => (a.started === b.started ? 0 : a.started && !a.done ? -1 : b.started && !b.done ? 1 : a.done ? 1 : -1) || (a.start > b.start ? 1 : a.start < b.start ? -1 : 0));
        const nb = rs.filter((g) => g.pick || (g.started && bs.some((b) => b.sport === g.sport && b.matchup === g.matchup))).length;
        return `<div class="bk-day"><b>${esc(dayLabel(d, today))}</b><span>${rs.length} game${rs.length === 1 ? "" : "s"}${nb ? ` · ${nb} bet${nb === 1 ? "" : "s"}` : ""}</span></div>` +
          rs.map((g) => row(g, g.started ? bs.find((b) => b.sport === g.sport && b.matchup === g.matchup && (!b.day || b.day === g.date)) : null, sport === "ALL")).join("");
      }).join("");
      el.innerHTML = `<div class="bk">
        <div class="bk-bar"><div class="bk-tabs">${tabs.map((s) => `<button class="bk-tab${s === sport ? " on" : ""}" data-s="${s}">${s === "ALL" ? "All" : s}${s === "ALL" ? "" : `<span class="n">${count(s) || nextDay(s)}</span>`}</button>`).join("")}</div>
          <div class="bk-meta">DraftKings · seen ${esc(stampEt(B.odds_observed_at || B.generated_at))}${staleNote()}</div></div>
        <div class="bk-head"><div>Time</div><div>Game</div><div>Spread</div><div>Money</div><div>Total</div><div style="padding-left:6px">Our side</div></div>
        ${body || `<div class="bk-empty">No ${sport === "ALL" ? "NFL, NBA or NHL" : esc(sport)} games on the board.</div>`}
        <div class="bk-foot"><span>Grades: <b>A</b> proven desk pick · <b>B</b> forward-test desk pick · <b>C</b> lean, not an edge · <b>D</b> no bet · <b>HOLD</b> waiting on a lineup</span>
          <span>${liveErr ? "Live scores unavailable (ESPN did not answer). " : ""}Prices are DraftKings' as recorded; tap a game for the detail.</span></div></div>`;
      const dc = dayCount(B, live, betsFor(B.date_et));
      if (opts.onDay) opts.onDay(dc);
      try { document.dispatchEvent(new CustomEvent("edgebook:day", { detail: dc })); } catch (e) { /* old browser: the page keeps the board file's count */ }
      el.querySelectorAll(".bk-tab").forEach((b) => b.addEventListener("click", () => { sport = b.dataset.s; draw(); if (opts.onSport) opts.onSport(sport); }));
      el.querySelectorAll(".bk-game").forEach((g) => { if (open.has(g.dataset.id)) g.classList.add("open");
        const r = g.querySelector(".bk-row"), tog = () => { g.classList.toggle("open"); const on = g.classList.contains("open"); r.setAttribute("aria-expanded", on ? "true" : "false"); on ? open.add(g.dataset.id) : open.delete(g.dataset.id); };
        r.setAttribute("aria-expanded", g.classList.contains("open") ? "true" : "false");
        r.addEventListener("click", tog);
        r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tog(); } }); });
    };

    const refreshLive = async () => {
      if (opts.live === false) return;
      const day = etYmd();
      const res = await Promise.all(MAJOR.map((s) => liveGames(s, day).catch(() => null)));
      liveErr = res.every((r) => r === null);
      MAJOR.forEach((s, i) => { if (res[i]) live[s] = res[i]; });
      draw();
    };
    draw();
    refreshLive();
    setInterval(() => { if (!document.hidden) refreshLive(); }, 60000);
    setInterval(() => { if (document.hidden) return;
      fetch("data/board.json?t=" + Date.now(), { cache: "no-cache" }).then((r) => r.json()).then((nb) => { if (nb.generated_at !== B.generated_at) { B = nb; draw(); if (opts.onBoard) opts.onBoard(B); } }).catch(() => {}); }, 180000);
    return { setSport(s) { sport = s; draw(); }, board: () => B };
  }

  window.EdgeBook = { mount, _plan: plan, _dayCount: dayCount };
})();
