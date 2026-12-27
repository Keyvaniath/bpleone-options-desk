/* (2026-11-29) NEWS: breaking news and record chases per sport, from ESPN's public news feed (the same
   host as the scoreboard). We show the HEADLINE only, with its time and teams, and link to ESPN for
   the story: nothing is copied beyond the headline. Game previews, video clips and fantasy rankings
   are dropped; a headline about a record, an injury or a roster move is tagged so it stands out.

   News is context, never an input: no pick, grade or price on this site reads this feed.
   Usage: <div data-news="NHL" data-limit="6"></div>  EdgeNews.mountAll()   or   EdgeNews.mount(el, { sports: ["NFL","NHL"], limit: 12 }) */
(function () {
  const PATH = { NFL: "football/nfl", NBA: "basketball/nba", NHL: "hockey/nhl", NCAAF: "football/college-football",
                 NCAAB: "basketball/mens-college-basketball", MLB: "baseball/mlb" };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const TAGS = [
    ["record", "RECORD", /\b(record|milestone|streak|history|historic|all-time|tracker|chas(e|ing)|franchise mark|first (player|team) (to|since)|career[- ]high|hat trick|no-hitter|\d{3,}(th)? (goal|point|win|td|touchdown|career))/i],
    ["injury", "INJURY", /\b(injur|illness|out with|out for|out \d|ruled out|questionable|doubtful|placed on (ir|injured)|\bIR\b|surgery|concussion|day-to-day|week-to-week|sidelined|miss(es)? (time|game|rest)|returns? from|activated|inactive)/i],
    ["move", "MOVE", /\b(trade[ds]?|acquire[ds]?|sign(s|ed|ing)?|waive[ds]?|release[ds]?|fire[ds]?|hire[ds]?|extension|suspend|recall(s|ed)?|claim(s|ed)?|benched|named (starter|starting)|start(s|ing)? (at )?(qb|quarterback|in goal))/i],
  ];
  const DROP = /fantasy|rankings?:|rankings for|playoff predictor|coaching carousel|tracking every|best bets|betting (odds|lines|picks)|power rankings|how to watch|highlights:|mock draft|\bpicks,? (predictions|odds)/i;
  const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return isNaN(m) ? "" : m < 60 ? Math.max(1, m) + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago"; };

  async function fetchSport(sport, limit) {
    const u = `https://site.api.espn.com/apis/site/v2/sports/${PATH[sport]}/news?limit=${Math.max(25, limit * 4)}`;
    const j = await fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return (j.articles || []).filter((a) => a.headline && (a.links || {}).web && a.links.web.href && !a.premium
        && !/^(Preview|Recap|Media)$/i.test(a.type || "") && !DROP.test(a.headline) && !/\/(video|fantasy)\//.test(a.links.web.href))
      .map((a) => {
        const tag = TAGS.find(([, , re]) => re.test(a.headline));
        const who = (a.categories || []).filter((c) => c.type === "team" && c.description).map((c) => c.description).slice(0, 2);
        return { sport, id: a.id || a.links.web.href, headline: a.headline, url: a.links.web.href.replace(/^http:/, "https:"), at: a.published, tag: tag ? tag.slice(0, 2) : null, who };
      });
  }

  function item(a, showSport) {
    return `<a class="nw-item" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${a.tag ? `<span class="nw-tag ${a.tag[0]}">${a.tag[1]}</span>` : ""}${esc(a.headline)}
      <span class="m">${showSport ? esc(a.sport) + " · " : ""}${esc(ago(a.at))}${a.who.length ? " · " + esc(a.who.join(", ")) : ""} · ESPN</span></a>`;
  }

  async function mount(el, opts) {
    opts = opts || {};
    const sports = (opts.sports || String(el.dataset.news || "NFL,NBA,NHL").split(",")).map((s) => s.trim().toUpperCase()).filter((s) => PATH[s]);
    const limit = Number(opts.limit || el.dataset.limit || 6);
    const only = (opts.only || el.dataset.only || "").toLowerCase();          // "record" | "injury" | "move"
    const load = async () => {
      const res = await Promise.all(sports.map((s) => fetchSport(s, limit).catch(() => null)));
      if (res.every((r) => r === null)) { if (!el.dataset.loaded) el.innerHTML = `<div class="bk-empty">News is unavailable right now (ESPN did not answer).</div>`; return; }
      const seen = new Set();
      let all = res.filter(Boolean).flat().filter((a) => !seen.has(a.id) && seen.add(a.id));
      if (only) all = all.filter((a) => a.tag && a.tag[0] === only);
      // tagged headlines first within the last day, then newest first
      all.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      const fresh = (a) => Date.now() - Date.parse(a.at) < 36 * 36e5;
      const top = all.filter((a) => a.tag && fresh(a)), rest = all.filter((a) => !(a.tag && fresh(a)));
      const list = top.concat(rest).slice(0, limit);
      el.dataset.loaded = "1";
      el.innerHTML = list.length ? list.map((a) => item(a, sports.length > 1)).join("") : `<div class="bk-empty">No ${only ? esc(only) + " " : ""}headlines right now.</div>`;
    };
    await load();
    const iv = setInterval(() => { if (!el.isConnected) return clearInterval(iv); if (!document.hidden) load(); }, 5 * 60000);
  }

  function mountAll() { document.querySelectorAll("[data-news]").forEach((el) => { if (!el.dataset.mounted) { el.dataset.mounted = "1"; mount(el); } }); }
  window.EdgeNews = { mount, mountAll, _tagOf: (h) => { const t = TAGS.find(([, , re]) => re.test(h)); return t ? t[0] : null; }, _dropped: (h) => DROP.test(h) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAll); else mountAll();
})();
