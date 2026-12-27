/* (2026-11-16 audit) one way to show a data timestamp: the pipelines stamp naive UTC (GitHub runners),
   so a bare "2026-11-16 23:26:35" read as 11:26 PM. etStamp -> "11/16, 6:26 PM ET"; "" if unparseable. */
window.etStamp = function (v) {
  var s = String(v == null ? "" : v).trim();
  if (!s) return "";
  var dm = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);         // a bare date is a calendar day, not UTC midnight
  if (dm) return Number(dm[2]) + "/" + Number(dm[3]);
  var t = Date.parse(s.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) || !/T|\d \d/.test(s) ? "" : "Z"));
  if (isNaN(t)) return s;
  return new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric",
                                                hour: "numeric", minute: "2-digit" }) + " ET";
};
// EdgeStat unified nav — DROP-IN REPLACEMENT for js/nav.js
// FIX: dropdowns were clipped by .mainnav's overflow:auto. Switching .dd-menu
// to position:fixed (with JS positioning from the button's bounding rect)
// escapes any current or future overflow setting on the nav container.
// Behavior is identical otherwise — same items, same active-page highlight,
// same click-outside-to-close, same toggle-on-second-click.
(function () {
  if (window.__edgestatNavInit) return;
  window.__edgestatNavInit = true;

  const SPORTS = [
    { href: "worldcup.html", label: "🏆 World Cup 2026" },
    { href: "mlb.html",   label: "MLB" },
    { href: "golf.html",  label: "Golf" },
    { href: "nba.html",   label: "NBA" },
    { href: "nhl.html",   label: "NHL" },
    { href: "wnba.html",  label: "WNBA" },
    { href: "mls.html",   label: "MLS" },
    { href: "epl.html",   label: "EPL" },
    { href: "ucl.html",   label: "UCL" },
    { href: "nfl.html",   label: "NFL" },
    { href: "ncaaf.html", label: "NCAAF" },
    { href: "ncaab.html", label: "NCAAB" },
    { href: "cws.html",   label: "NCAA Baseball" },
    { href: "kbo.html",   label: "KBO" },
    { href: "lol.html",   label: "LoL" },
    { href: "cs.html",    label: "CS" },
    { href: "f1.html",    label: "F1" },
    { href: "ufc.html",   label: "UFC" },
    { href: "tennis.html", label: "🎾 Tennis" },
  ];
  const PLAYERS = [
    { href: "nfl-players.html",  label: "NFL Players" },
    { href: "nba-players.html",  label: "NBA Players" },
    { href: "wnba-players.html", label: "WNBA Players" },
    { href: "nhl-players.html",  label: "NHL Players" },
    { href: "lol-players.html",       label: "LoL Players" },
    { href: "cs-players.html",        label: "CS Players" },
    { href: "kbo-players.html",       label: "KBO Players" },
    { href: "player.html",            label: "MLB Player Search" },
  ];
  // PRIMARY bar items only -- kept short so the top bar never overflows into the
  // ticker / "Today's Play" button. The rest live in four INTENTIONAL, sectioned
  // dropdowns (Picks / Edges / Models / More) instead of one 49-item dump --
  // professional IA. { section } entries render as non-clickable group headers.
  // (2026-11-29) one quiet row, sportsbook-style: the odds board is home; six links, two menus.
  const TOP = [
    { href: "index.html",        label: "Odds" },
    { href: "board.html",        label: "The Board" },
    { href: "picks.html",        label: "Picks" },
    { href: "track-record.html", label: "Record" },
    { href: "news.html",         label: "News" },
    { href: "tonight.html",      label: "Live" },
  ];
  // labels lose their leading emoji / symbol: a board is numbers and words
  const plain = (l) => String(l).replace(/^[^A-Za-z0-9(]+\s*/, "");
  // PICKS -- the actionable daily output. SLIMMED 2026-07-12 (site audit: 7
  // near-synonymous boards were listed with no guidance): the nav keeps ONE
  // canonical entry per job; everything cut stays reachable by URL and from
  // in-page links (top-edges/confluence/alpha-scanner/props-parlay/parlays/
  // pickem were dropped from the MENU only, not the site).
  const PICKS = [
    { section: "Daily Board" },
    { href: "picks.html",               label: "🎯 Today's Picks (all boards)" },
    { href: "tonight-minute.html",      label: "⏱ Tonight in a Minute (phone cards)" },
    { href: "alpha-pick.html",          label: "The One Pick (older single-pick series)" },
    { href: "high-confidence.html",     label: "💎 High-Confidence Board" },
    { href: "best-bets.html",           label: "✓ Best Bets" },
    { href: "alerts.html",              label: "📡 The Tape (live signals)" },
    { section: "Parlays & DFS" },
    { href: "cross-sport-parlays.html", label: "🎰 Cross-Sport Parlays" },
    { href: "prizepicks-value.html",    label: "🃏 PrizePicks Value" },
    { href: "props.html",               label: "Player Props" },
  ];
  // EDGES -- market & line analysis, matchups, live. SLIMMED 2026-07-12: one
  // canonical entry per job; cut items remain reachable by URL / in-page links.
  const EDGES = [
    { section: "Markets & Lines" },
    { href: "book-edges.html",          label: "📊 Book Edges" },
    { href: "deep-edges.html",          label: "🔬 Deep Edges" },
    { href: "line-movement.html",       label: "📈 Line Movement / Steam" },
    { href: "line-shop.html",           label: "💰 Line Shop" },
    { section: "MLB Matchups" },
    { href: "pitcher-matchup.html",     label: "⚾ Pitcher Matchup" },
    { href: "batter-sp-edges.html",     label: "🎯 Batter vs SP Edges" },
    { href: "batter-splits.html",       label: "📊 Batter Splits" },
    { section: "Live" },
    { href: "live-now.html",            label: "Live Now" },
    { href: "golf-live.html",           label: "⛳ Golf Live" },
  ];
  // MODELS -- the quant: proof first, then the lab. SLIMMED 2026-07-12 (site
  // audit: ~16 overlapping proof/performance pages were all listed): the nav
  // keeps the canonical entry per job -- Track Record IS the proof page,
  // Methodology IS the how, calibration-map IS the calibration view. Cut items
  // (proof, models, research, model-cards, simulator, backtest*, residuals,
  // reliability, pod-history, lifecycle, module-performance, audit,
  // learning-integrity, model-control) stay reachable by URL / in-page links.
  const MODELS = [
    { section: "Performance & Proof" },
    { href: "track-record.html",        label: "⟁ Track Record (the proof)" },
    { href: "calibration-map.html",     label: "🎯 Model Calibration" },
    { href: "wins-losses.html",         label: "📊 Where It Wins & Loses (NHL / NBA)" },
    { href: "strategy-sim.html",        label: "🎛️ Strategy Simulator" },
    { href: "clv.html",                 label: "🎯 Closing Line Value" },
    { href: "scorecard.html",           label: "📬 Weekly Scorecard" },
    { href: "skill.html",               label: "🎲 Skill or Luck? (NHL / NBA)" },
    { section: "Lab" },
    { href: "methodology.html",         label: "📐 Methodology" },
    { href: "ml-lab.html",              label: "ML Lab" },
    { href: "model-health.html",        label: "🏥 Model Health" },
    { href: "nba-projections.html",     label: "NBA Team Projections" },
    { href: "live-learning.html",       label: "📡 Live Learning (hub)" },
  ];
  // MORE -- account, system, daily read, education. SLIMMED 2026-07-12: legal
  // links (terms/privacy/disclaimer/affiliate/responsible-gambling) live in the
  // GLOBAL FOOTER on every page, so they left the menu; bet-slate/hedge/config/
  // data-health/data-integrity/sport-coverage/pulse/train-your-read/daily-
  // summary/brief/data-sources remain reachable by URL / in-page links.
  const MORE = [
    { section: "Account & Bets" },
    { href: "support.html",             label: "♥ Support (tips coming later)" },
    { href: "pricing.html",             label: "⭐ Pricing (free for now)" },
    { href: "sportsbooks.html",         label: "🎟 Sportsbooks (no partners)" },
    { href: "bankroll.html",            label: "Bankroll" },
    { href: "my-bets.html",             label: "My Bets" },
    { section: "System & Reads" },
    { href: "status.html",              label: "🟢 System Status" },
    { href: "todays-brief.html",        label: "📋 Today's Master Brief" },
    { section: "Learn" },
    { href: "learn.html",               label: "🎓 EdgeStat Academy" },
    { href: "about.html",               label: "About" },
  ];

  function buildDropdown(label, items, currentPath) {
    const ddId = "dd_" + label.replace(/[^a-z0-9]/gi, "_");
    let seenSection = false;
    const itemsHtml = items.map(i => {
      if (i.section) {
        const bt = seenSection ? "border-top:1px solid rgba(255,255,255,0.06);margin-top:5px;" : "";
        seenSection = true;
        return `<div style="font-size:9px;text-transform:uppercase;letter-spacing:.7px;color:var(--muted,#6b7280);padding:8px 10px 4px;${bt}">${i.section}</div>`;
      }
      const active = currentPath === i.href.toLowerCase();
      const col = active ? "var(--accent,#d4a04a)" : "var(--text-2,#aaa)";
      const wt = active ? "font-weight:600;" : "";
      return `<a href="${i.href}" style="display:block;padding:6px 10px;font-size:12px;color:${col};${wt}text-decoration:none;border-radius:4px;" onmouseover="this.style.background='rgba(255,255,255,0.05)'" onmouseout="this.style.background=''">${plain(i.label)}</a>`;
    }).join("");
    // position:fixed so the .mainnav's overflow:auto can't clip the menu;
    // top/left are set by JS from the button's getBoundingClientRect() each
    // time the menu opens. z-index 10000 keeps it above the topbar (z 100).
    return `<div class="dd-wrap" style="position:relative; display:inline-block;">
      <button type="button" class="dd-btn" data-dd="${ddId}" style="background:none;border:none;color:var(--text-2,#aaa);font-size:12px;font-weight:500;padding:3px 6px;cursor:pointer;font-family:inherit;border-bottom:2px solid transparent;">${label} ▾</button>
      <div class="dd-menu" id="${ddId}" style="display:none;position:fixed;top:0;left:0;background:#0c0e13;border:1px solid rgba(255,255,255,0.1);border-radius:6px;padding:6px;min-width:212px;z-index:10000;box-shadow:0 8px 24px rgba(0,0,0,0.4);max-height:74vh;overflow-y:auto;">
        ${itemsHtml}
      </div>
    </div>`;
  }

  function buildNav() {
    const path = (location.pathname.split("/").pop() || "index.html").toLowerCase();
    const topHtml = TOP.map(i => {
      const active = path === i.href.toLowerCase() ? ' class="active"' : "";
      return `<a href="${i.href}"${active}>${plain(i.label)}</a>`;
    }).join("");
    // (2026-11-29) two menus instead of six: Sports, and More (everything else, in its old sections)
    const sportsDd = buildDropdown("Sports", SPORTS.concat([{ section: "Players" }], PLAYERS), path);
    const moreDd = buildDropdown("More", [{ section: "Home" }, { href: "dashboard.html", label: "Research dashboard" },
      { href: "play-of-day.html", label: "Play of the Day" }, { href: "directory.html", label: "Everything" }]
      .concat(PICKS, EDGES, MODELS, MORE), path);
    return topHtml + sportsDd + moreDd;
  }

  // Anchor the fixed-position menu to the button's current screen position.
  // Called every time a menu opens, and on scroll/resize while any is open.
  function positionMenu(btn, menu) {
    const r = btn.getBoundingClientRect();
    menu.style.top = (r.bottom + 4) + 'px';
    menu.style.left = r.left + 'px';
    // Keep menu inside viewport horizontally
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const menuW = menu.offsetWidth || 200;
    if (r.left + menuW > vw - 8) {
      menu.style.left = Math.max(8, vw - menuW - 8) + 'px';
    }
  }

  function installNav() {
    const nav = document.querySelector("nav.mainnav");
    if (!nav) return;
    nav.innerHTML = buildNav();

    document.querySelectorAll(".dd-btn").forEach(btn => {
      btn.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.dataset.dd;
        const menu = document.getElementById(id);
        if (!menu) return;
        // Close every other menu first
        document.querySelectorAll(".dd-menu").forEach(m => { if (m !== menu) m.style.display = "none"; });
        const wasOpen = menu.style.display === "block";
        if (wasOpen) {
          menu.style.display = "none";
        } else {
          // Show first so offsetWidth measures correctly, then anchor.
          menu.style.display = "block";
          positionMenu(btn, menu);
        }
      });
    });

    // Reposition any open menu on scroll/resize so it stays glued to its button.
    const reposition = () => {
      document.querySelectorAll(".dd-menu").forEach(m => {
        if (m.style.display !== "block") return;
        const btn = document.querySelector(`[data-dd="${m.id}"]`);
        if (btn) positionMenu(btn, m);
      });
    };
    window.addEventListener("scroll", reposition, { passive: true });
    window.addEventListener("resize", reposition);

    // Close on outside click
    document.addEventListener("click", e => {
      if (!e.target.closest(".dd-wrap") && !e.target.closest(".dd-menu")) {
        document.querySelectorAll(".dd-menu").forEach(m => m.style.display = "none");
      }
    });

    // LIVE badges on the Sports/Players menus + hub links anywhere in the nav:
    // a green dot = that sport has action on the board right now; off-season
    // hubs get a muted "next <date>" hint so no link is a dead end. Data comes
    // from data/site_directory.json (normalized server-side per feed).
    fetch("data/site_directory.json?t=" + Date.now())
      .then(r => r.json())
      .then(d => {
        (d.sports || []).forEach(s => {
          document.querySelectorAll(`.dd-menu a[href="${s.href}"]`).forEach(a => {
            if (a.querySelector(".nav-live")) return;
            const tag = document.createElement("span");
            tag.className = "nav-live";
            if (s.live) {
              tag.textContent = "●";
              tag.title = s.n_today ? `${s.n_today} on the board today` : "live now";
              tag.style.cssText = "color:#5fe0a0;font-size:8px;margin-left:6px;vertical-align:1px;";
            } else if (s.next_date) {
              tag.textContent = "next " + s.next_date.slice(5).replace("-", "/");
              tag.style.cssText = "color:#6b7280;font-size:9px;margin-left:6px;";
            } else {
              return;
            }
            a.appendChild(tag);
          });
        });
      }).catch(() => {});
  }

  // Site-wide customer-auth loader: pulls in the (free, passwordless) account
  // system on every page so the Sign-In / Account chip appears in the top bar.
  // Skipped on pages that already include auth.js explicitly (login/account),
  // and a no-op until accounts are configured in js/auth-config.js.
  function loadAuth() {
    if (document.querySelector('script[src*="js/auth.js"]')) return;
    var cfg = document.createElement("script"); cfg.src = "js/auth-config.js"; cfg.async = false;
    var lib = document.createElement("script"); lib.src = "js/auth.js"; lib.async = false;
    document.head.appendChild(cfg);
    document.head.appendChild(lib);
  }

  // Site-wide compliance layer (responsible-gambling + legal footer, 21+ age gate).
  // Required on every page of a betting-content site; no-op if already loaded.
  function loadCompliance() {
    if (window.__edgestatCompliance || document.querySelector('script[src*="js/compliance.js"]')) return;
    window.__edgestatCompliance = true;
    var s = document.createElement("script"); s.src = "js/compliance.js"; s.async = false;
    document.head.appendChild(s);
  }

  // (2026-11-29) headings lose their emoji / pictographs site-wide: the board is numbers and words. Runs after
  // load and again as late-rendered cards arrive; touches text nodes in headings only, never data.
  function plainHeadings() {
    var re = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}\u{FE0F}\u{200D}\u{27C1}]/gu;
    document.querySelectorAll("h1, h2, h3, .card-head > span:first-child, .bd-h2 h2").forEach(function (h) {
      for (var i = 0; i < h.childNodes.length; i++) { var n = h.childNodes[i];
        if (n.nodeType === 3 && n.nodeValue.search(re) >= 0) n.nodeValue = n.nodeValue.replace(re, "").replace(/^\s+/, ""); }
    });
  }
  function boot() { installNav(); loadAuth(); loadCompliance(); plainHeadings(); setTimeout(plainHeadings, 1500); setTimeout(plainHeadings, 5000); }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();



// Viewport width that survives hidden/prerendered tabs (innerWidth reads 0
// there, which must never be mistaken for "phone").
function __vw() { return window.innerWidth || document.documentElement.clientWidth || 0; }
// ---- PWA + mobile polish (2026-09-08) ----
// Installable app shell. The worker never caches data/*.json -- live numbers
// are always fetched -- so "installed" can never mean "stale".
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
}
// Tag any card whose content scrolls sideways on a narrow screen so the CSS
// can show a "swipe" affordance; re-checked on resize and after data renders.
(function () {
  function tag() {
    var w = __vw(); if (!w) return; if (w > 720) { document.querySelectorAll('.card.is-scrollable').forEach(function (c) { c.classList.remove('is-scrollable'); }); return; }
    document.querySelectorAll('.card').forEach(function (c) {
      c.classList.toggle('is-scrollable', c.scrollWidth > c.clientWidth + 4);
    });
  }
  window.addEventListener('load', function () { tag(); setTimeout(tag, 1500); setTimeout(tag, 4000); });
  window.addEventListener('resize', tag);
})();

// Homepage accordion on phones: keep the first cards open, collapse the rest
// behind their headers. Cards inside <main> only; never on desktop.
(function () {
  var KEEP_OPEN = 4;
  function apply() {
    var isHome = /(^|\/)(index\.html)?$/.test(location.pathname);
    if (!isHome) return;
    var cards = document.querySelectorAll('main .card');
    var w = __vw(); if (!w) return; var mobile = w <= 720;
    cards.forEach(function (c, i) {
      var head = c.querySelector(':scope > .card-head');
      if (!head) return;
      if (!mobile) { c.classList.remove('is-collapsible', 'is-collapsed'); return; }
      if (!c.classList.contains('is-collapsible')) {
        c.classList.add('is-collapsible');
        head.addEventListener('click', function (e) {
          if (e.target.closest('a, button, input, select')) return;
          c.classList.toggle('is-collapsed');
        });
        if (i >= KEEP_OPEN) c.classList.add('is-collapsed');
      }
    });
  }
  window.addEventListener('load', apply);
  window.addEventListener('resize', apply);
})();

// ---- Mobile-first: bottom tab bar (2026-09-08) ----
// On phones the primary navigation is a fixed 5-tab bar (Home / Picks / Alpha
// / Record / Sports) with 44px+ targets; the top dropdown nav stays for
// desktop. "Sports" opens a bottom sheet cloned from the live Sports menu so
// the LIVE dots / next-date hints nav_badge injects come along for free.
(function () {
  var TABS = [
    { href: 'index.html',        label: 'Odds',   icon: '' },
    { href: 'board.html',        label: 'Board',  icon: '' },
    { href: 'picks.html',        label: 'Picks',  icon: '' },
    { href: 'track-record.html', label: 'Record', icon: '' },
    { href: '#sports',           label: 'Sports', icon: '' }
  ];
  function here() { return (location.pathname.split('/').pop() || 'index.html'); }
  function build() {
    if (document.getElementById('tabbar')) return;
    var bar = document.createElement('nav');
    bar.id = 'tabbar'; bar.className = 'tabbar'; bar.setAttribute('aria-label', 'Primary');
    var cur = here();
    bar.innerHTML = TABS.map(function (t) {
      var active = t.href === cur || (cur === '' && t.href === 'index.html');
      return '<a class="tab' + (active ? ' active' : '') + '" href="' + t.href + '"' +
             (t.href === '#sports' ? ' data-sheet="sports"' : '') + '>' +
             '<span class="tab-ico" aria-hidden="true">' + t.icon + '</span>' +
             '<span class="tab-lbl">' + t.label + '</span></a>';
    }).join('');
    document.body.appendChild(bar);
    document.body.classList.add('has-tabbar');
    bar.querySelector('[data-sheet="sports"]').addEventListener('click', function (e) {
      e.preventDefault(); openSheet();
    });
  }
  function openSheet() {
    var old = document.getElementById('sheet'); if (old) { old.remove(); return; }
    // Clone the live Sports dropdown (links + any injected live badges).
    var btn = Array.prototype.find.call(document.querySelectorAll('.dd-btn'), function (b) { return /sports/i.test(b.textContent); });
    var menu = btn && document.getElementById(btn.dataset.dd);
    var links = menu ? Array.prototype.map.call(menu.querySelectorAll('a'), function (a) { return a.outerHTML; }).join('') : '<a href="directory.html">All sports →</a>';
    var sheet = document.createElement('div');
    sheet.id = 'sheet'; sheet.className = 'sheet';
    sheet.innerHTML = '<div class="sheet-bg"></div><div class="sheet-panel" role="dialog" aria-label="Sports">' +
      '<div class="sheet-grab"></div><div class="sheet-head">Sports <a href="directory.html" class="sheet-all">everything →</a></div>' +
      '<div class="sheet-links">' + links + '</div></div>';
    document.body.appendChild(sheet);
    sheet.querySelector('.sheet-bg').addEventListener('click', function () { sheet.remove(); });
    requestAnimationFrame(function () { sheet.classList.add('open'); });
  }
  function sync() {
    var w = __vw(); if (!w) return;
    if (w <= 720) build(); else { var b = document.getElementById('tabbar'); if (b) { b.remove(); document.body.classList.remove('has-tabbar'); } }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();
  window.addEventListener('resize', sync);
})();

// (2026-11-05) The header "LIVE" chip is static markup on ~40 pages. Keep it only where a
// script owns it (the homepage ticker); sport desks show it themselves when a game is live.
(function () {
  const hide = () => {
    try {
      const t = document.querySelector('.topbar .ticker');
      const ownsIt = !!document.querySelector('script[src*="js/main.js"]');   // main.js turns the chip into a real ticker
      if (t && !ownsIt && t.textContent.trim() === 'LIVE') t.style.display = 'none';
    } catch (e) {}
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hide); else hide();
})();
