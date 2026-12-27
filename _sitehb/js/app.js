/* ===========================================
   BPLEONE TRADING - CORE APP JS
   =========================================== */

// Theme: read saved preference and apply BEFORE first paint to avoid flash.
(function applySavedTheme() {
  try {
    const t = localStorage.getItem('bpleone_theme_v1') || 'dark';
    if (t === 'light') document.documentElement.setAttribute('data-theme', 'light');
  } catch (e) {}
})();

// Register the service worker (PWA install + offline cache). Skip on file://.
(function registerSW() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js').catch(() => {});
    });
  }
})();

// Auto-load companion modules on any page that includes this script.
// Pages that already imported these get a no-op (idempotent).
//
// CRITICAL FIX (pass 176 — live-verified bug):
// The original implementation ran SYNCHRONOUSLY when app.js evaluated. At that
// point, only `<script>` tags BEFORE app.js in the HTML had been parsed —
// any tags AFTER (which is most of them, including the model.js most pages
// load explicitly) were invisible to the dedup check. Result: app.js injected
// a SECOND copy of model.js, and the second eval threw
// "SyntaxError: Identifier 'FEATURES' has already been declared". Found via
// Chrome console on options.bpleone.com — affected 105 of 402 pages.
// Fix: defer companion loading until DOMContentLoaded so the entire HTML
// has been parsed and all explicit <script> tags are visible to the check.
(function loadCompanions() {
  // Pass 270 (DEPLOY-INTEGRITY FIX): derive the cache-bust from app.js's OWN ?v=
  // query so lazily-loaded companions always match the version the HTML bumped to.
  // This used to be a hardcoded constant ('v188') that drifted stale while the HTML
  // reached v191 - so the browser kept serving the FIRST-cached copy of every lazy
  // module (e.g. data-mode-banner.js still rendered the old "every tick is current"
  // banner long after the fix deployed). Found via LIVE browser verify, not static
  // review. Deriving from self means it can never drift again.
  let CACHE_BUST = 'v218';
  try {
    const me = document.currentScript;
    const src = me ? me.src : ([...document.querySelectorAll('script[src]')].map(s => s.src).find(u => /\/app\.js(\?|$)/.test(u)) || '');
    const m = src.match(/[?&]v=([^&]+)/);
    if (m && m[1]) CACHE_BUST = m[1];
  } catch (e) {}
  function inject() {
    const want = ['js/toast.js', 'js/command-palette.js', 'js/hotkeys.js', 'js/onboarding.js', 'js/recent-tickers.js', 'js/symbol-linker.js', 'js/model.js', 'js/brain-loop.js', 'js/data-mode-banner.js'];
    const allScripts = [...document.querySelectorAll('script[src]')];
    const have = new Set(allScripts.map(s => {
      try { return new URL(s.src, location.href).pathname.split('/').slice(-2).join('/'); } catch (e) { return s.src; }
    }));
    want.forEach(rel => {
      // Check for both raw rel AND rel-with-any-query (since static tags have ?v=)
      if (have.has(rel) || allScripts.some(s => {
        const u = s.src.replace(/\?.*$/, '');
        return u.endsWith(rel);
      })) return;
      const s = document.createElement('script');
      s.src = rel + '?v=' + CACHE_BUST;
      s.async = false;
      document.head.appendChild(s);
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject, { once: true });
  } else {
    inject();
  }
})();

const TICKER_SYMBOLS = ['SPY','QQQ','IWM','DIA','AAPL','NVDA','TSLA','MSFT','META','AMZN','GOOGL','AMD','BTC','ETH','VIX','GLD','TLT','USO','SMCI','PLTR','COIN'];

// Honest freshness helper (audit pass 270): minutes since the freshest REAL
// (non-crypto) equity quote. null = no real equity quote has landed yet. Crypto
// is excluded because it streams 24/7 in real time. Used by the data pill and the
// LIVE/DELAYED banner so we label by actual data AGE, never by provider name.
function equityDataAgeMin() {
  try {
    // Age of the freshest broad-market index from the MARKET-TIMESTAMP source
    // (worker/Yahoo/Stooq), which carries the real last-trade time. Finnhub WS is
    // deliberately EXCLUDED: off-hours its heartbeat resets liveAt to ~now and would
    // hide that the printed price is a stale last-close (this exact race made the
    // pill flash LIVE on today.html while SPY was 9.7h stale). Used only for the
    // "N ago" detail - the live-vs-stale decision is made by detectSession() (clock).
    const CORE = ['SPY', 'QQQ', 'DIA', 'IWM'];
    const Q = (typeof QUOTES !== 'undefined') ? QUOTES : {};
    const now = Date.now();
    let minAge = null;
    for (let i = 0; i < CORE.length; i++) {
      const q = Q[CORE[i]];
      if (!q || !q.liveAt) continue;
      const ps = q.priceSource || '';
      if (/worker|yahoo|stooq/i.test(ps)) {
        const age = (now - q.liveAt) / 60000;
        if (minAge === null || age < minAge) minAge = age;
      }
    }
    return minAge === null ? null : Math.round(minAge);
  } catch (e) { return null; }
}
if (typeof window !== 'undefined') window.equityDataAgeMin = equityDataAgeMin;

let _tickerSubscribed = false;
function buildTicker() {
  const tape = document.getElementById('ticker-content');
  if (!tape) return;
  const src = (typeof QUOTES !== 'undefined') ? QUOTES : null;
  const list = TICKER_SYMBOLS.map(s => {
    if (src && src[s] && src[s].last != null) {
      const ps = src[s].priceSource;
      const seed = !ps || ps === 'stale-seed' || ps === 'mock';
      return { sym: s, px: src[s].last, chg: src[s].changePct || 0, fresh: !!src[s].fresh, seed: seed };
    }
    return null;
  }).filter(Boolean);
  // If QUOTES not ready yet, retry shortly. Don't use stale hardcoded fallback.
  if (list.length === 0) {
    tape.innerHTML = '<span class="ticker-item" style="opacity:0.5;">loading market data…</span>';
    setTimeout(buildTicker, 500);
    return;
  }
  const html = [...list, ...list].map(t => {
    // Seed = a symbol no live feed has touched. Rendering a confident change% for
    // it fabricates a market move that never happened (e.g. the VIX seed showing
    // "-2.88%"). Pass 340: the seed PRICE is not a last-known value either: live.js
    // seeds are months-old hardcoded numbers (BTC $96,420 and SPY $619.40 while the
    // market was at ~$74,600 and ~$760 on 11/11), so a seed shows "—" until a real tick lands.
    if (t.seed) {
      return '<span class="ticker-item" data-ticker-sym="' + t.sym + '" style="opacity:0.4;" title="Waiting for the first real quote">'
        + '<span class="ticker-symbol">' + t.sym + '</span>'
        + '<span class="ticker-price">—</span>'
        + '<span class="ticker-change" style="color:var(--text-muted);">&middot;</span>'
        + '</span>';
    }
    const dir = t.chg >= 0 ? 'up' : 'down';
    const arrow = t.chg >= 0 ? '▲' : '▼';
    const staleMarker = t.fresh === false ? ' style="opacity:0.6;"' : '';
    return '<span class="ticker-item" data-ticker-sym="' + t.sym + '"' + staleMarker + '>'
      + '<span class="ticker-symbol">' + t.sym + '</span>'
      + '<span class="ticker-price">$' + t.px.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}) + '</span>'
      + '<span class="ticker-change ' + dir + '">' + arrow + ' ' + Math.abs(t.chg).toFixed(2) + '%</span>'
      + '</span>';
  }).join('');
  tape.innerHTML = html;
  // Subscribe ONCE — Feed callbacks update existing DOM nodes by data-ticker-sym
  if (typeof Feed !== 'undefined' && !_tickerSubscribed) {
    _tickerSubscribed = true;
    TICKER_SYMBOLS.forEach(s => {
      Feed.subscribe(s, q => updateTickerItem(s, q));
    });
    // Wildcard fires on bootstrap-complete and major refreshes — force full re-render
    Feed.subscribe('*', () => {
      TICKER_SYMBOLS.forEach(s => {
        if (typeof QUOTES !== 'undefined' && QUOTES[s]) updateTickerItem(s, QUOTES[s]);
      });
    });
  }
}

function updateTickerItem(sym, q) {
  if (!q || q.last == null) return;
  const ps = q.priceSource;
  const seed = !ps || ps === 'stale-seed' || ps === 'mock';
  document.querySelectorAll('[data-ticker-sym="' + sym + '"]').forEach(el => {
    const priceEl = el.querySelector('.ticker-price');
    const chgEl = el.querySelector('.ticker-change');
    if (priceEl) priceEl.textContent = seed ? '—' : '$' + q.last.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (chgEl) {
      if (seed) {
        // still no real feed for this symbol - keep the honest muted marker, never
        // a fabricated change%.
        chgEl.textContent = '·';
        chgEl.style.color = 'var(--text-muted)';
        chgEl.classList.remove('up', 'down');
        el.style.opacity = '0.4';
      } else {
        const arrow = (q.changePct || 0) >= 0 ? '▲' : '▼';
        chgEl.textContent = arrow + ' ' + Math.abs(q.changePct || 0).toFixed(2) + '%';
        chgEl.style.color = '';
        chgEl.classList.toggle('up', (q.changePct || 0) >= 0);
        chgEl.classList.toggle('down', (q.changePct || 0) < 0);
        el.style.opacity = '1';
      }
    }
  });
}

// 12/21 (design B): the five Chart Tracker pages get the light "coach" look: a simple header, no ticker tape or
// status badges, a short footer and the phone tab bar. css/coach.css holds the look; every older page is unchanged.
const COACH_PAGES = ['tracker', 'chart-screener', 'practice', 'learn', 'ta-pick', 'disclosures', 'about'];   // disclosures and about use the coach header too (12/26: they showed the old desk header)
function isCoachPage() { try { return document.documentElement.classList.contains('coach'); } catch (e) { return false; } }

function buildNav(activePage) {
  activePage = activePage || '';
  if (COACH_PAGES.indexOf(activePage) >= 0) return buildCoachNav(activePage);
  const playsGrp = ['totd','options-lab','options-tranches','spy-radar','options-board','play-journal','plays','horizons','broadcast','signals','earnings','earnings-preview','pre-market','zero-dte','setup-wizard','paper-trade','game-plan','hot-movers','squeeze-radar','trade-plan','trade-of-the-day'];
  const tradeGrp = ['flow','chain','ta','momentum','market-internals','smart-money','heatmap','watchlists','vol-surface','tape','sectors','pairs','calendar-analyzer','vol-cone','short-interest','etf-flows','volume-profile','order-flow','ticker','multi-leg-builder','bracket-builder','spread-scanner','wheel','correlation','big-bets','day-trader-pro','flow-replay','gex-pro','iv-crush-tracker','opex-tracker','options-builder','options-pricer','options-skew-radar','orderbook','trade-tape','vol-term'];
  // Daily workflow group — top of funnel
  const dailyGrp = ['pick-of-day','morning-brief','daily-debrief','tomorrow-playbook','friday-summary','catalyst-clock','ai-narrative','daily-stats','conviction-stack','game-plan'];
  // Brain & ML group
  const brainGrp = ['edge-scorecard','edge-lab','brain-heartbeat','brain-audit','brain-decisions','discoveries','ml-feedback','edge-analytics','edge','learn-dashboard','learn','learn-engine-explained','live-train','train-history','weight-heatmap','assistant','ai-scout','ai-cotrader','setup-library','position-stacking','model-trainer','model-explorer','model-versions','feature-store','online-learning','model-confidence','feature-engineering','model-seed','brain-graph','ensemble','neural-net','cross-validation','learning-rate-tuner','prediction-replay','model-explain','model-compare','training-scheduler','ml-glossary','ml-status','active-learning','training-history','first-run-tour','model-results','model-pnl','brain-grade','auto-paper','calibration','brain-memory','daily-report','streak-tracker','risk-sizer-pro','missed-opportunities','ml-leaderboard','trade-of-the-day-pro','broker-prep','sentiment-vs-model','model-economy','brain-coach','scatter-finder','model-postmortem','model-export','brain-weekly-report','alert-rules-pro','model-what-if','model-symbols-leaderboard','trade-export','brain-live-feed','notification-log','setup-compare','brain-monthly-calendar','mobile-dashboard','brain-hub','brain-diary','cohort-analysis','jump-to','brain-vs-spy','brain-explained','smart-watchlist','portfolio-stress-test','brain-changelog','daily-routine','brain-snapshot','symbol-brain','time-of-day-brain','positions-live','pattern-library','brain-hotkeys','risk-limits','gut-check','trade-vs-plan','brain-evolution','performance-attribution-pro','brain-pulse','brain-questions','brain-tldr','trade-sizing-advisor','similar-trades','post-trade-debrief','emergency-stop','brain-vs-coin-flip','brain-rate-of-learning','multi-position-kelly','hall-of-fame','data-truth','live-data-setup','methodology','brain-health','historical-trainer','brain-monitor','continuous-learning','multi-horizon','probability-calibration','walk-forward-backtest','outlier-detection','brain-conviction','trade-selectivity','conviction-tracker','brain-bet','feature-drift','feature-importance','conviction-alerts','prediction-uncertainty','symbol-bias','ensemble-agreement','brain-daily-report','knn-recall','unified-predictor','conformal-prediction','swa-tracker','meta-stacker','regime-calibration','uncertainty-training','module-leaderboard','hourly-performance','drawdown-protector','covariate-shift','adaptive-lr','brain-truth','brier-skill','sharpe-ratio','setup-performance','label-smoothing','dow-performance','sample-decay','hindsight-replay','confidence-penalty','trade-trust','auto-pause','isotonic-calibration','symbol-skill','symbol-sharpe','sector-performance','reliability-diagram','brain-coach-live','volume-tracker','prediction-histogram','per-symbol-meta-stacker','self-distillation','counterfactual-replay','daily-cards','brain-backup','mixup','historical-bootstrap','train-now','learning-velocity','brain-debug','site-health','trade-coach','brain-proof','worker-setup','proof','constraints','earnings-llm'];
  // Scanners group
  const scanGrp = ['alpha-scanner','smart-money-confluence','algo-signals','mean-reversion-scanner','trend-strength','confluence-scanner','radar','edge-scanner','hot-movers','squeeze-radar-pro','squeeze-composite','short-squeeze-alerts','pre-market-scanner','pre-market-gappers','after-hours-scanner','earnings-tonight','earnings-reactor','earnings-calendar','earnings','earnings-playbook','earnings-iv-scanner','earnings-preview','screener','anomalies','ipo-calendar','pair-scanner','candlestick-scanner','news-reactions','comparison','symbol-diff','insider-clusters','insider-live','congress-trades','insider-congress-flow','sec-filings','13f-watch','smart-money-dashboard','buybacks-tracker','dollar-leaders','sweep-counter','retracement-finder','pivot-finder','levels-engine'];
  // Markets group
  const marketsGrp = ['macro','market-internals','breadth-pro','market-map','heatmap','cross-asset-pulse','cross-asset-correlations','correlations-live','sectors','global-markets','yield-curve','economic-events','economic-clock','halt-tracker','moc-imbalance','risk-radar','vix-pulse','smart-rotation','sector-rotation','sector-flow','sector-snapshot','heat-clock','sentiment-heat','news','news-pulse','news-impact','smart-money'];
  // Tools group — calculators, risk, journal, settings, alerts, crypto, education
  const toolsGrp = ['risk','risk-dashboard','risk-attribution','risk-parity','risk-of-ruin','fundamentals','backtester','multi-backtest','potd-backtest','journal','trade-journal-pro','alerts','alerts-builder','alerts-feed','alerts-dashboard','crypto','crypto-derivatives','crypto-basis','crypto-commodities','portfolio-builder','position-sizing','kelly-sizer','pdt-dashboard','margin-calc','pnl-projector','execution','liquidity-health','strategies','setup-combos','api','seasonality','settings','mindset','changelog','replay','hypothetical','account','performance-attribution','all-tools','pwa-install','watchlist-share','desk-split','time-of-day-pnl','live-pnl-heatmap','day-pnl-calendar','site-diagnostics','connect-live-data','data-reliability','make-money','options-101','how-to-make-money','weekly-refresh','source-quality','money-made','brain-daily-card','auto-trade','high-conviction-alerts','brain-vs-spy-live','risk-simulator','source-performance','pnl-calendar','mobile-money','voice-coach','trade-plans','brain-backtest','pattern-recall','mental-game','earnings-awareness','position-correlation','webhook-bridge','daily-replay','state-backup','money-hotkeys','auto-watchlist','brain-health-pro','pre-trade-checklist','loss-cooloff','goal-tracker','calibration-view','ai-market-pulse','sound-synth','trade-notes','money-changelog','equity-protector','risk-gauge','bankroll-milestones','hot-symbols','brain-time-of-day','trade-quality','symbol-deep-dive','outcome-distribution','brain-insights','smart-defaults','brain-meta-monitor','money-search','money-site-map','live-status','system-status','audit-log','self-test','dashboard','education','live-quote-grid','live-watcher','paper-portfolio','pnl-diagram','vwap-pnl','watchlist-pro','share','analytics','daily-post','owner-checklist'];
  const optionsGrp = ['options-today','flow','big-bets','smart-money','earnings-iv-scanner','vol-surface','gex-pro','chain'];  // the ids those pages pass to buildNav
  const isOptions = optionsGrp.indexOf(activePage) !== -1;
  const isTrade = tradeGrp.indexOf(activePage) !== -1;
  const isPlays = playsGrp.indexOf(activePage) !== -1 || dailyGrp.indexOf(activePage) !== -1;
  const isBrain = brainGrp.indexOf(activePage) !== -1;
  const isScan = scanGrp.indexOf(activePage) !== -1;
  const isMarkets = marketsGrp.indexOf(activePage) !== -1;
  const isTools = toolsGrp.indexOf(activePage) !== -1;
  // ---- DEMO MODE banner — shown when data source is mock (default). Brandon sees this until he wires a real feed.
  // The banner is constructed at render time and re-checks the global flag on each buildNav() call.
  // Linked to data-truth.html which walks through the fix.
  const demoBanner = ''
    + '<div id="bp-demo-banner" style="display:none;background:linear-gradient(90deg,#dc2626,#b91c1c);color:#fff;font-size:12px;font-weight:700;padding:8px 14px;text-align:center;letter-spacing:0.5px;border-bottom:2px solid #fff;">'
    +   '⚠ DEMO DATA — prices are simulated, not real. Brain is NOT training on these. '
    +   '<a href="data-truth.html" style="color:#fff;text-decoration:underline;font-weight:800;">Fix this →</a> '
    +   '<span style="opacity:0.75;margin-left:6px;font-weight:400;">(MSCI, NVDA, etc. shown here are random-walk drifts from a stale seed)</span>'
    + '</div>';
  // Reveal logic — runs after DOMContentLoaded. The "DEMO DATA — simulated
  // random-walk, brain not training" warning is only TRUE when the user has
  // explicitly enabled demo mode AND nothing real is feeding the page. A connected
  // live provider (Finnhub/Stooq) means prices are real, and a connected 24/7
  // worker means the brain trains on real data server-side regardless of what the
  // browser is displaying — so in those cases the warning is false and must stay
  // hidden. (Previously it fired whenever mode !== 'live', which over-warned on
  // every page that simply hadn't confirmed a live binding yet.)
  setTimeout(() => {
    try {
      const banner = document.getElementById('bp-demo-banner');
      if (!banner) return;
      const update = () => {
        let demoOn = false;
        try { demoOn = localStorage.getItem('bpleone_demo_mode') === '1'; } catch (e) {}
        let liveProvider = false;
        try { liveProvider = (typeof DataProvider !== 'undefined' && DataProvider.getStatus && DataProvider.getStatus().status === 'connected'); } catch (e) {}
        let workerBrain = false;
        try { workerBrain = (typeof WorkerBridge !== 'undefined' && WorkerBridge.isEnabled && WorkerBridge.isEnabled()); } catch (e) {}
        const realData = liveProvider || workerBrain || (window.BPLEONE_DATA_MODE === 'live');
        banner.style.display = (demoOn && !realData) ? 'block' : 'none';
      };
      update();
      window.addEventListener('bpleone:data-mode', update);
      try { if (typeof DataProvider !== 'undefined' && DataProvider.onStatus) DataProvider.onStatus(update); } catch (e) {}
    } catch (e) {}
  }, 100);

  const navHtml = ''
    // Pass 310 (a11y, WCAG 2.4.1): keyboard/AT users can bypass the nav + ticker.
    + '<a href="#main-content" class="skip-link">Skip to main content</a>'
    + demoBanner
    + '<div class="ticker-tape" aria-hidden="true"><div class="ticker-content" id="ticker-content"></div></div>'
    + '<nav class="navbar" aria-label="Primary"><div class="nav-container">'
    + '<a href="index.html" class="logo"><div class="logo-mark">BP</div>'
    + '<span>bpleone <span style="color:var(--accent);font-weight:400">/ trade</span></span></a>'
    + '<a href="https://bpleone.com" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;margin-left:14px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:14px;color:var(--text-secondary);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;text-decoration:none;transition:all 0.15s;" onmouseover="this.style.borderColor=\'var(--accent)\';this.style.color=\'var(--accent)\';" onmouseout="this.style.borderColor=\'var(--border)\';this.style.color=\'var(--text-secondary)\';" title="Back to the bpleone.com hub">← Hub</a>'
    + '<div id="nav-live-pulse" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;margin-left:10px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.4);border-radius:14px;color:#10b981;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;" title="Brain is alive and ticking"><span id="nav-pulse-dot" style="width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 8px #10b981;animation:bpleonePulse 1.5s ease-in-out infinite;"></span><span id="nav-pulse-text">FEED</span></div>'
    + '<ul class="nav-links">'
    // 12/21 rebuild: a simple chart tracker. Four items; every older page is kept and listed under Old Desk.
    + '<li><a href="index.html" class="' + (activePage==='tracker'?'active':'') + '" style="font-weight:800;">📈 Tracker</a></li>'
    + '<li><a href="chart-screener.html" class="' + (activePage==='chart-screener'?'active':'') + '" style="font-weight:800;">🔎 Screener</a></li>'
    + '<li><a href="practice.html" class="' + (activePage==='practice'?'active':'') + '" style="font-weight:800;">🎮 Practice</a></li>'
    + '<li><a href="learn.html" class="' + (activePage==='learn'?'active':'') + '" style="font-weight:800;">🎓 Learn</a></li>'
    + '<li><a href="ta-pick.html" class="' + (activePage==='ta-pick'?'active':'') + '" style="font-weight:800;">📐 Pick &amp; Record</a></li>'
    + '<li class="nav-dd"><a href="#" class="' + ((isOptions||isPlays||isBrain||isScan||isMarkets||isTools||isTrade)&&activePage!=='ta-pick'?'active':'') + '">🗄 Old Desk ▾</a><div class="nav-dropdown">'
    +   '<a href="options-today.html" style="font-weight:800;">☀️ Options Today</a>'
    +   '<a href="options-flow.html">📡 Options Flow</a>'
    +   '<a href="big-bets.html">💰 Big Bets ($1M+)</a>'
    +   '<a href="smart-money.html">🐋 Smart Money Flow</a>'
    +   '<a href="earnings-iv-scanner.html">📅 Earnings IV Scanner</a>'
    +   '<a href="iv-skew.html">📏 IV Rank + Skew</a>'
    +   '<a href="gex-pro.html">🌀 GEX PRO</a>'
    +   '<a href="options-chain.html">🔗 Options Chain</a>'
    +   '<a href="strike-chaser.html">🎯 Strike Chaser</a>'
    +   '<a href="today.html">📅 Today</a>'
    +   '<a href="old-home.html">🏠 Old home page</a>'
    +   '<a href="edge-scorecard.html">📊 Edge Scorecard</a>'
    +   '<a href="all-tools.html" style="font-weight:700;">⋯ Every page (full catalog) →</a>'
    + '</div></li>'
    + '</ul>'
    + '<div class="nav-actions">'
    + '<a id="dataStatusPill" href="settings.html" title="Data feed status — click to configure" aria-label="Data feed status — click to configure" class="data-pill data-pill-connecting"><span class="data-pill-dot"></span><span class="data-pill-label">LOADING</span></a>'
    + '<form id="navSearchForm" class="nav-search" role="search" style="display:flex;align-items:center;gap:4px;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;padding:3px 4px 3px 10px;"><span aria-hidden="true" style="font-size:12px;color:var(--text-muted);">🔍</span><input id="navSearch" aria-label="Search symbol or page" placeholder="Search symbol or page…" autocomplete="off" style="background:transparent;border:none;outline:none;color:var(--text-primary);font-size:12px;width:160px;font-family:inherit;text-transform:uppercase;"></form>'
    + '<button id="cmdkBtn" title="Search & navigate (⌘K)" aria-label="Open search and navigation palette" class="btn btn-ghost" style="padding:6px 10px;font-size:11px;font-family:var(--font-mono);">⌘K</button>'
    + '<button id="refreshDataBtn" title="Refresh all market data" aria-label="Refresh all market data" class="btn btn-ghost" style="padding:6px 10px;color:var(--accent);">🔄</button>'
    + '<button id="themeBtn" title="Toggle theme" aria-label="Toggle light or dark theme" class="btn btn-ghost" style="padding:6px 10px;">🌓</button>'
    + '<button id="notifyBtn" title="Enable signal alerts" aria-label="Enable signal alert notifications" class="btn btn-ghost" style="padding:6px 10px;">🔔</button>'
    + '<span class="feat-badge feat-new" style="font-size:10px;padding:3px 10px;">🎉 FREE BETA</span>'
    + '<a href="about.html" class="btn btn-primary" style="font-size:11px;padding:6px 12px;">About this site</a>'
    + '</div></div></nav>';
  const slot = document.getElementById('site-nav');
  if (slot) slot.innerHTML = navHtml;
  // Pass 310 (a11y): give the skip-link a target — the first real content block
  // on the page — without editing all 419 HTML files. tabindex=-1 lets it receive
  // programmatic focus so screen-reader/keyboard focus actually lands in content.
  try {
    if (!document.getElementById('main-content')) {
      const main = document.querySelector('main, .container');
      if (main) { main.id = main.id || 'main-content'; main.setAttribute('tabindex', '-1'); }
    }
  } catch (e) {}
  buildTicker();
  buildMobileTabs(activePage);
  wireDataPill();
  const cmdkBtn = document.getElementById('cmdkBtn');
  if (cmdkBtn && window.CmdPalette) cmdkBtn.addEventListener('click', () => CmdPalette.open());
  // Wire nav search: short ticker (1-5 chars) → ticker.html, otherwise open ⌘K
  const navSearchForm = document.getElementById('navSearchForm');
  if (navSearchForm) {
    navSearchForm.addEventListener('submit', e => {
      e.preventDefault();
      const v = (document.getElementById('navSearch').value || '').trim().toUpperCase();
      if (!v) return;
      if (/^[A-Z]{1,6}(\.[A-Z]+)?$/.test(v)) {
        location.href = 'ticker.html?sym=' + v;
      } else {
        if (window.CmdPalette) { CmdPalette.open(); setTimeout(() => { const i = document.querySelector('.cmdk-input'); if (i) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } }, 50); }
      }
    });
  }
  const refreshBtn = document.getElementById('refreshDataBtn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      const orig = refreshBtn.textContent;
      refreshBtn.textContent = '⏳';
      refreshBtn.disabled = true;
      let count = 0;
      try {
        if (typeof DataProvider !== 'undefined' && DataProvider.refreshAll) {
          const updated = await DataProvider.refreshAll();
          count = updated ? updated.length : 0;
        }
        if (window.Toast) Toast.show(count ? '✓ Refreshed ' + count + ' symbols' : 'Refresh fired', { kind: 'success' });
        // Force ticker re-render
        if (typeof Feed !== 'undefined' && typeof QUOTES !== 'undefined') Feed.publish('*', QUOTES);
      } catch (e) {
        if (window.Toast) Toast.show('Refresh failed: ' + e.message, { kind: 'error' });
      } finally {
        refreshBtn.textContent = orig;
        refreshBtn.disabled = false;
      }
    });
  }
  const themeBtn = document.getElementById('themeBtn');
  if (themeBtn) {
    const sync = () => {
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      themeBtn.textContent = isLight ? '🌙' : '🌓';
      themeBtn.title = isLight ? 'Switch to dark theme' : 'Switch to light theme';
    };
    sync();
    themeBtn.addEventListener('click', () => {
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const next = isLight ? 'dark' : 'light';
      if (next === 'light') document.documentElement.setAttribute('data-theme', 'light');
      else document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('bpleone_theme_v1', next); } catch (e) {}
      sync();
      if (window.Toast) Toast.show('Theme: ' + next, { kind: 'info' });
    });
  }
  const nb = document.getElementById('notifyBtn');
  if (nb && typeof Notify !== 'undefined') {
    function refreshLabel() {
      const p = Notify.permission();
      nb.textContent = p === 'granted' ? (Notify.isMuted() ? '🔕' : '🔔') : '🔔';
      nb.title = p === 'granted' ? 'Notifications on — click to mute' : (p === 'denied' ? 'Notifications blocked' : 'Enable signal alerts');
    }
    refreshLabel();
    nb.addEventListener('click', async () => {
      const p = Notify.permission();
      if (p === 'granted') {
        Notify.setMuted(!Notify.isMuted());
        if (!Notify.isMuted()) Notify.fire('Alerts unmuted', 'You will be pinged on big movers and signals.');
      } else {
        const r = await Notify.request();
        if (r === 'granted') Notify.testPing();
      }
      refreshLabel();
    });
  }
}

function buildCoachNav(activePage) {
  window.__bpActivePage = activePage;
  document.documentElement.classList.add('coach');
  if (!document.querySelector('link[href^="css/coach.css"]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/coach.css?v=4'; document.head.appendChild(l);
  }
  const links = [['tracker', 'index.html', 'Today'], ['chart-screener', 'chart-screener.html', 'Screener'], ['practice', 'practice.html', 'Practice'], ['learn', 'learn.html', 'Learn'], ['ta-pick', 'ta-pick.html', 'Plays']];
  const slot = document.getElementById('site-nav');
  if (slot) slot.innerHTML = '<a href="#main-content" class="skip-link">Skip to main content</a>'
    + '<nav class="coach-nav" aria-label="Primary"><div class="coach-nav-in">'
    + '<a href="index.html" class="coach-brand"><span class="coach-logo">📈</span>bpleone trade</a>'
    + '<div class="coach-links">' + links.map(([k, u, t]) => '<a href="' + u + '" class="' + (k === activePage ? 'on' : '') + '">' + t + '</a>').join('') + '</div>'
    + '</div></nav>' + coachSubNav(activePage);
  // Phone: when the section's tabs don't fit, bring the current one into view.
  try { const on = slot && slot.querySelector('.coach-sub a.on'); if (on) { const sc = on.parentNode; if (sc.scrollWidth > sc.clientWidth) sc.scrollLeft = Math.max(0, on.offsetLeft - sc.offsetLeft - (sc.clientWidth - on.offsetWidth) / 2); } } catch (e) {}
  try {
    if (!document.getElementById('main-content')) {
      const main = document.querySelector('main, .container');
      if (main) { main.id = main.id || 'main-content'; main.setAttribute('tabindex', '-1'); }
    }
  } catch (e) {}
  buildMobileTabs(activePage);
  // 12/27: first-visit tour (js/first-tour.js) on the coach pages; it shows itself once and reopens from the footer.
  try { if (!window.FirstTour && !document.querySelector('script[src*="first-tour.js"]')) { const t = document.createElement('script'); t.src = 'js/first-tour.js?v=2'; document.body.appendChild(t); } } catch (e) {}
}

// 12/27: the menu keeps five items as pages are added. Pages that belong together share a small second row of tabs
// under the menu (Screener: chart and volatility; Learn: lessons and the daily drill; Plays: the pick, the open plays
// board, the weekly recap and the scorecard). About sits in the footer beside Disclosures.
const COACH_SUB = {
  'tracker': [['index.html', 'Today'], ['my-watchlist.html', 'My watchlist']],
  'practice': [['practice.html', 'Paper trades'], ['month-replay.html', 'Replay a month'], ['replay-review.html', 'Your habits']],   // 12/27: both replay modes live on month-replay.html
  'chart-screener': [['chart-screener.html', 'Chart screener'], ['vol-sheet.html', 'Volatility sheet'], ['compare.html', 'Compare']],
  'learn': [['learn.html', 'Lessons'], ['options-basics.html', 'Options basics'], ['drill.html', 'Daily drill'], ['path.html', 'Your path']],
  // 12/27: four tabs fit a 360-px phone. Play lessons lost its tab: it opens from Recap (whose tab it lights), the
  // Daily pick record, Open plays, Is it working yet? and Your path.
  'ta-pick': [['ta-pick.html', 'Daily pick'], ['open-plays.html', 'Open plays'], ['week.html', 'Recap'], ['working.html', 'Working yet?']]
};
const COACH_SUB_ALIAS = { 'play-lessons.html': 'week.html' };
function coachSubNav(activePage) {
  const subs = COACH_SUB[activePage]; if (!subs) return '';
  let here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (COACH_SUB_ALIAS[here]) here = COACH_SUB_ALIAS[here];   // a page without its own tab lights its parent's
  return '<nav class="coach-sub" aria-label="In this section"><div class="coach-sub-in">' + subs.map(([u, t]) => '<a href="' + u + '"' + (u === here ? ' class="on" aria-current="page"' : '') + '>' + t + '</a>').join('') + '</div></nav>';
}

function buildMobileTabs(activePage) {
  // Idempotent — if already injected, just update active state
  let bar = document.querySelector('.mobile-tab-bar');
  const tabs = [
    // 12/21 rebuild: the phone tab bar follows the four-item menu.
    { key: 'tracker',     icon: '🏠', label: 'Today', url: 'index.html' },
    { key: 'chart-screener', icon: '🔎', label: 'Screener', url: 'chart-screener.html' },
    { key: 'practice',    icon: '🎮', label: 'Practice', url: 'practice.html' },
    { key: 'learn',       icon: '🎓', label: 'Learn',   url: 'learn.html' },
    { key: 'ta-pick',     icon: '📐', label: 'Plays',   url: 'ta-pick.html' }
  ];
  if (!bar) {
    bar = document.createElement('nav');
    bar.className = 'mobile-tab-bar';
    document.body.appendChild(bar);
  }
  bar.innerHTML = tabs.map(t => `<a href="${t.url}" class="${t.key === activePage ? 'active' : ''}"><span class="icon">${t.icon}</span><span>${t.label}</span></a>`).join('');
}

// Audit 2026-11-11: how much of the page is actually streaming. A symbol is "live" when its canonical price came from
// a real-time source (provider WS or Coinbase) within the last 2 minutes; "real" is any non-seed, non-mock price
// (the worker feed is real but delayed ~15 min). Shared by the nav pill, the home page and connect-live-data.
const LIVE_PRICE_SOURCES = ['finnhub', 'polygon', 'alpaca', 'tradier', 'coinbase', 'coinbase-ws', 'coinbase-refresh'];
// Not real prices: the seed, the mock walk, and demo mode's labeled simulation.
const NOT_REAL_SOURCES = ['stale-seed', 'mock', 'demo-sim'];
function liveShare() {
  let real = 0, live = 0;
  const now = Date.now();
  try {
    const Q = (typeof QUOTES !== 'undefined') ? QUOTES : {};
    for (const k in Q) {
      const q = Q[k];
      if (!q || !q.priceSource || NOT_REAL_SOURCES.indexOf(q.priceSource) >= 0) continue;
      real++;
      if (LIVE_PRICE_SOURCES.indexOf(q.priceSource) >= 0 && q.liveAt && now - q.liveAt < 120000) live++;
    }
  } catch (e) {}
  return { real, live };
}
if (typeof window !== 'undefined') window.bpleoneLiveShare = liveShare;

function wireDataPill() {
  const pill = document.getElementById('dataStatusPill');
  if (!pill) return;
  // Real (delayed) prices flow from the worker feed even when no live WS is
  // connected, so the pill must NOT cry "MOCK" in that case — that mislabels real
  // data (seen on pick-of-day before an MD demo). Check for any real (non-seed) source.
  const hasRealPrices = () => {
    try {
      const Q = (typeof QUOTES !== 'undefined') ? QUOTES : {};
      return ['SPY', 'QQQ', 'DIA', 'IWM', 'BTC', 'ETH'].some(k => {
        const q = Q[k];
        return q && q.priceSource && NOT_REAL_SOURCES.indexOf(q.priceSource) < 0;
      });
    } catch (e) { return false; }
  };
  const render = (s) => {
    s = s || {};
    // Pass 341: the default is LOADING, not MOCK. Keyless visitors get real (delayed) prices from the worker feed
    // within a second or two, so "MOCK" on first paint called real data fake. MOCK is kept for demo mode only
    // (live.js isDemoMode: synthetic ticks a visitor never gets by default).
    const demo = (typeof isDemoMode === 'function') && isDemoMode();
    let cls = demo ? 'mock' : 'connecting', label = demo ? 'MOCK' : 'LOADING', tip = demo ? 'Demo mode: simulated prices' : 'Waiting for the first real quote';
    const sess = (typeof detectSession === 'function') ? detectSession() : 'open';
    if (s.status === 'connected') {
      // A connected WS streams crypto in real time, but equities are only live in
      // regular US hours; outside them the printed equity price is last-close. Gate
      // on the ET clock (detectSession), not a racy liveAt age.
      if (sess !== 'open') { cls = 'connecting'; label = 'DELAYED · LAST CLOSE'; }
      else {
        // Audit 2026-11-11: a connected provider does not make the page live. In Brandon's browser this read
        // "LIVE · FINNHUB" while 12 of 72 symbols streamed from Finnhub (its free WS caps at 45) and 60 were the
        // worker's ~15-min delayed quotes. Say LIVE only for what is actually streaming.
        const prov = (s.provider || '').toUpperCase();
        const ls = liveShare();
        if (ls.live && ls.live >= 0.9 * ls.real) { cls = 'live'; label = 'LIVE · ' + prov; }
        else if (ls.live) {
          cls = 'connecting'; label = 'LIVE ' + ls.live + '/' + ls.real + ' · ' + prov;
          tip = ls.live + ' of ' + ls.real + ' symbols are streaming live from ' + prov + '; the other ' + (ls.real - ls.live) + ' are delayed ~15 min (worker feed).';
        } else {
          cls = 'connecting'; label = 'DELAYED ~15 MIN';
          tip = prov + ' is connected but nothing has streamed in the last 2 minutes; prices are the worker feed, delayed ~15 min.';
        }
      }
    }
    else if (s.status === 'connecting') { cls = 'connecting'; label = 'CONNECTING'; }
    else if (s.status === 'reconnecting') { cls = 'connecting'; label = 'RECONNECTING'; }
    else if (s.status === 'error') { cls = 'error'; label = 'ERROR'; }
    else if (hasRealPrices()) {
      // No live WS, but real (delayed) prices ARE flowing from the worker feed —
      // honest label by the market clock, never "MOCK".
      if (sess !== 'open') { cls = 'connecting'; label = 'DELAYED · LAST CLOSE'; }
      else { cls = 'connecting'; label = 'DELAYED ~15 MIN'; }
    }
    else if (s.status === 'disconnected' && s.enabled) { cls = 'mock'; label = 'OFFLINE'; }
    pill.className = 'data-pill data-pill-' + cls;
    pill.title = tip;
    const lab = pill.querySelector('.data-pill-label');
    if (lab) lab.textContent = label;
  };
  if (typeof DataProvider !== 'undefined') {
    try {
      DataProvider.onStatus(render);
      // Re-evaluate periodically: worker-quotes can land real prices without the WS
      // firing another status event, and the market session changes over time.
      setInterval(() => { try { render(DataProvider.getStatus()); } catch (e) {} }, 8000);
      // Pass 342: and the moment prices land. Without this the pill sat on its first-paint label for up to 8 s
      // while the ticker already showed real prices (Brandon's 11/13 screenshots: "LOADING" over a full ticker).
      window.addEventListener('bpleone:quotes', () => { try { render(DataProvider.getStatus()); } catch (e) {} });
      try { if (typeof Feed !== 'undefined' && Feed.subscribe) Feed.subscribe('*', () => { try { render(DataProvider.getStatus()); } catch (e) {} }); } catch (e) {}
      return;
    } catch (e) {}
  }
  // Fallback: page didn't import data-provider.js — read localStorage so we still
  // reflect user's configured state even without the module on this page.
  // Audit 2026-11-03: this rendered once at load, before the worker's prices landed, so
  // these pages (options-chain among them) showed MOCK permanently over real delayed
  // prices. Re-evaluate when quotes arrive and on the same 8s cadence as above.
  // Audit 2026-11-11: this fallback reported 'connected' whenever a provider was SAVED in settings, so for a user
  // with a Finnhub key these pages read "LIVE · FINNHUB" with no Finnhub connection on the page at all (the module
  // that opens it is not loaded here). A page without data-provider.js has no live feed: never 'connected'; the
  // render below labels it by the real (delayed) prices that are actually present.
  const fallbackStatus = () => {
    try {
      const raw = localStorage.getItem('bpleone_data_v1');
      if (raw) {
        const c = JSON.parse(raw);
        return { status: 'mock', provider: c.provider, enabled: false };
      }
    } catch (e) {}
    return { status: 'mock', provider: 'mock', enabled: false };
  };
  render(fallbackStatus());
  window.addEventListener('bpleone:quotes', () => render(fallbackStatus()));
  setInterval(() => render(fallbackStatus()), 8000);
}

function buildFooter() {
  const f = document.getElementById('site-footer');
  if (!f) return;
  if (isCoachPage()) {
    f.innerHTML = '<div class="coach-foot">Prices are about 15 minutes delayed. Chart signals describe what price has done, not what it will do. '
      + 'Information only, not investment advice. <a href="about.html">About</a> · <a href="disclosures.html">Disclosures</a> · <a href="all-tools.html">Older desk pages</a> (not kept up to date) · <a href="index.html?tour=1" id="ftAgain">Take the tour</a></div>';
    const t = document.getElementById('ftAgain'); if (t) t.onclick = e => { if (window.FirstTour) { e.preventDefault(); window.FirstTour.open(); } };
    return;
  }
  // Compact footer — full all-tools page is one click away.
  // Earlier versions had 120+ links here causing "endless scroll" on
  // narrow viewports. Now: 5 items per column + "View all" link.
  f.innerHTML = ''
    + '<footer class="footer"><div class="footer-container">'
    // 12/21: footer follows the Chart Tracker menu; every older page is one click away in the full catalog.
    + '<div class="footer-brand"><h3>bpleone / trade</h3>'
    + '<p>A simple daily chart tracker for SPY and QQQ, with lessons for learning to read charts. Free, ~15 minutes delayed. Information only, not investment advice.</p></div>'
    + '<div class="footer-col"><h4>📈 Track</h4><ul>'
    + '<li><a href="index.html">Chart Tracker</a></li>'
    + '<li><a href="chart-screener.html">Chart Screener</a></li>'
    + '<li><a href="practice.html">Practice Trading</a></li>'
    + '<li><a href="index.html?sym=SPY">SPY</a></li>'
    + '<li><a href="index.html?sym=QQQ">QQQ</a></li>'
    + '<li><a href="ta-pick.html">Pick &amp; Record</a></li>'
    + '</ul></div>'
    + '<div class="footer-col"><h4>🎓 Learn</h4><ul>'
    + '<li><a href="learn.html#l1">Start at lesson 1</a></li>'
    + '<li><a href="learn.html#l7">Putting it together</a></li>'
    + '<li><a href="learn.html#l8">Risk: stops and size</a></li>'
    + '<li><a href="learn.html#glossary">Glossary</a></li>'
    + '</ul></div>'
    + '<div class="footer-col"><h4>🗄 Old Desk</h4><ul>'
    + '<li><a href="options-today.html">Options Today</a></li>'
    + '<li><a href="old-home.html">Old home page</a></li>'
    + '<li><a href="all-tools.html"><strong>Every page (full catalog) →</strong></a></li>'
    + '</ul></div>'
    + '<div class="footer-col"><h4>Company</h4><ul>'
    + '<li><a href="about.html">About</a></li>'
    + '<li><a href="disclosures.html">Disclosures</a></li>'
    + '</ul></div>'
    + '</div>'
    + '<div style="max-width:1400px;margin:0 auto;"><div class="disclaimer">'
    + '<strong>Risk Disclosure:</strong> Content on bpleone.com is for educational and informational purposes only and is not investment advice or a recommendation to buy or sell any security. Options trading involves substantial risk of loss and is not suitable for every investor. Past performance is not indicative of future results. Always consult a licensed financial advisor before making investment decisions.'
    + '</div></div>'
    + '<div class="footer-bottom"><div>© 2026 bpleone. All rights reserved.</div><div>Made in Southern California</div></div>'
    + '</footer>';
}

// Pass 360: the NYSE calendar, the same rules as the Worker's worker/src/calendar.js (_test_market_calendar.js checks
// they agree on every day of 2021-2028), plus the 1:00 PM early closes. detectSession said OPEN on Thanksgiving and
// every other weekday holiday, and OPEN until 4 PM on early-close days; the "next session" loops on the scanner,
// debrief and playbook pages skipped weekends only. Dates passed in are calendar dates: a YYYYMMDD number, or a Date
// whose local fields are the ET date (the pages build those with toLocaleString(..., { timeZone: 'America/New_York' })).
window.MarketCalendar = (function () {
  const SPECIAL = {
    20181205: 'National Day of Mourning (President George H. W. Bush)',
    20250109: 'National Day of Mourning (President Jimmy Carter)'
  };
  const key = (y, m, d) => y * 10000 + m * 100 + d;
  const dowOf = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  function nthWeekday(y, m, weekday, n) {
    if (n > 0) return 1 + ((weekday - dowOf(y, m, 1) + 7) % 7) + (n - 1) * 7;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return last - ((dowOf(y, m, last) - weekday + 7) % 7);
  }
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return [Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1];
  }
  function observed(y, m, d) {
    const w = dowOf(y, m, d);
    const o = new Date(Date.UTC(y, m - 1, d) + (w === 6 ? -1 : w === 0 ? 1 : 0) * 86400000);
    return key(o.getUTCFullYear(), o.getUTCMonth() + 1, o.getUTCDate());
  }
  const cache = {};
  function holidays(y) {
    if (cache[y]) return cache[y];
    const out = {};
    if (dowOf(y, 1, 1) !== 6) out[observed(y, 1, 1)] = "New Year's Day";
    out[key(y, 1, nthWeekday(y, 1, 1, 3))] = 'Martin Luther King Jr. Day';
    out[key(y, 2, nthWeekday(y, 2, 1, 3))] = "Washington's Birthday";
    const em = easter(y), gf = new Date(Date.UTC(y, em[0] - 1, em[1]) - 2 * 86400000);
    out[key(y, gf.getUTCMonth() + 1, gf.getUTCDate())] = 'Good Friday';
    out[key(y, 5, nthWeekday(y, 5, 1, -1))] = 'Memorial Day';
    if (y >= 2022) out[observed(y, 6, 19)] = 'Juneteenth';
    out[observed(y, 7, 4)] = 'Independence Day';
    out[key(y, 9, nthWeekday(y, 9, 1, 1))] = 'Labor Day';
    out[key(y, 11, nthWeekday(y, 11, 4, 4))] = 'Thanksgiving Day';
    out[observed(y, 12, 25)] = 'Christmas Day';
    return (cache[y] = out);
  }
  const toKey = x => (x && typeof x.getFullYear === 'function' ? key(x.getFullYear(), x.getMonth() + 1, x.getDate()) : Number(x));
  function closedReason(x) {
    const k = toKey(x);
    if (!(k > 19000101)) return null;
    const y = Math.floor(k / 10000), m = Math.floor(k / 100) % 100, d = k % 100, w = dowOf(y, m, d);
    if (w === 0 || w === 6) return 'Weekend';
    return SPECIAL[k] || holidays(y)[k] || null;
  }
  function isTradingDay(x) { const k = toKey(x); return k > 19000101 && closedReason(k) === null; }
  // Minutes after midnight ET of a 1:00 PM early close, or null for a full session (or a closed day).
  function earlyCloseMin(x) {
    const k = toKey(x);
    if (!isTradingDay(k)) return null;
    const y = Math.floor(k / 10000), m = Math.floor(k / 100) % 100, d = k % 100;
    if (m === 11 && d === nthWeekday(y, 11, 4, 4) + 1) return 780;   // the day after Thanksgiving
    if (m === 12 && d === 24) return 780;                            // Christmas Eve, when it trades
    if (m === 7 && d === 3) return 780;                              // the eve of Independence Day, when it trades
    return null;
  }
  function etToday() { return toKey(new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }))); }
  // The next trading day strictly after `d` (a Date in ET fields; the time of day is kept).
  function nextTradingDate(d) { const n = new Date(d); do { n.setDate(n.getDate() + 1); } while (!isTradingDay(n)); return n; }
  return { closedReason, isTradingDay, isTradingDate: isTradingDay, earlyCloseMin, holidays, etToday, nextTradingDate };
})();

function detectSession() {
  const et = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = et.getDay();
  const h = et.getHours();
  const m = et.getMinutes();
  const isWeekday = day >= 1 && day <= 5;
  if (!isWeekday) return 'closed';
  if (!window.MarketCalendar.isTradingDate(et)) return 'closed';           // pass 360: NYSE holidays
  const closeMin = window.MarketCalendar.earlyCloseMin(et) || 960;        // pass 360: 1:00 PM early closes
  const min = h * 60 + m;
  if (min >= 570 && min < closeMin) return 'open';
  if (min < 570) return 'pre-market';
  if (min < (closeMin < 960 ? 1020 : 1200)) return 'after-hours';        // extended hours end at 5 PM on early days
  return 'closed';
}
window.detectSession = detectSession;

function startMarketClock() {
  const els = document.querySelectorAll('#market-clock');
  if (!els.length) return;
  const update = () => {
    const now = new Date();
    const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const sess = detectSession();
    let status = 'CLOSED', color = 'red';
    // Pass 360: name the holiday, and say when an early-close day ends.
    const why = window.MarketCalendar.closedReason(et);
    if (sess === 'closed' && why && why !== 'Weekend') status = 'CLOSED · ' + why;
    if (sess === 'open') { status = window.MarketCalendar.earlyCloseMin(et) ? 'OPEN · closes 1:00 PM' : 'OPEN'; color = 'green'; }
    else if (sess === 'pre-market') { status = 'PRE-MARKET'; color = 'yellow'; }
    else if (sess === 'after-hours') { status = 'AFTER HOURS'; color = 'yellow'; }
    const timeStr = et.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    els.forEach(el => {
      el.innerHTML = '<span class="signal-dot ' + color + '"></span> ' + status + ' · <span class="mono">' + timeStr + ' ET</span>';
    });
    // Also update the data-pill secondary label if it exists
    const pill = document.getElementById('dataStatusPill');
    if (pill && !pill.dataset.sessionPainted) {
      // First call — append a session sub-label
      const lab = pill.querySelector('.data-pill-label');
      if (lab && !pill.querySelector('.data-pill-session')) {
        const sLab = document.createElement('span');
        sLab.className = 'data-pill-session';
        sLab.style.cssText = 'font-size:9px;margin-left:6px;padding:1px 5px;border-radius:3px;background:rgba(255,255,255,0.08);';
        pill.appendChild(sLab);
      }
    }
    const sLab = pill && pill.querySelector('.data-pill-session');
    if (sLab) {
      sLab.textContent = sess === 'open' ? 'OPEN' : sess === 'pre-market' ? 'PRE' : sess === 'after-hours' ? 'AH' : 'CLOSED';
      sLab.style.color = sess === 'open' ? 'var(--green)' : sess === 'pre-market' || sess === 'after-hours' ? 'var(--yellow)' : 'var(--red)';
    }
  };
  update();
  setInterval(update, 1000);
}

function initTabs() {
  document.querySelectorAll('.tabs').forEach(tabBar => {
    const buttons = tabBar.querySelectorAll('.tab-btn');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        const group = tabBar.dataset.group;
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('[data-tab-group="' + group + '"]').forEach(c => c.classList.remove('active'));
        const el = document.querySelector('[data-tab-content="' + target + '"][data-tab-group="' + group + '"]') || document.querySelector('[data-tab-content="' + target + '"]');
        if (el) el.classList.add('active');
      });
    });
  });
}

function initSubscribe() {
  document.querySelectorAll('.subscribe-form').forEach(form => {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const input = form.querySelector('.subscribe-input');
      const email = input.value.trim();
      if (!email || email.indexOf('@') === -1) { input.style.borderColor = 'var(--red)'; return; }
      form.innerHTML = '<div style="padding:16px;background:var(--green-bg);border:1px solid rgba(16,185,129,0.3);border-radius:8px;color:var(--green);font-weight:600;">✓ Welcome to the desk — check your inbox for confirmation.</div>';
      try { localStorage.setItem('bpleone_subscriber', email); } catch (err) {}
    });
  });
}

function initFilters() {
  document.querySelectorAll('.filter-group').forEach(group => {
    const buttons = group.querySelectorAll('.filter-btn');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        buttons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const filter = btn.dataset.filter;
        const target = group.dataset.target;
        if (!target || !filter) return;
        document.querySelectorAll('[data-filter-target="' + target + '"] tbody tr').forEach(row => {
          const cat = row.dataset.cat || '';
          row.style.display = (filter === 'all' || cat === filter) ? '' : 'none';
        });
      });
    });
  });
}

function initSort() {
  document.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const table = th.closest('table');
      const tbody = table.querySelector('tbody');
      const idx = [...th.parentNode.children].indexOf(th);
      const numeric = th.dataset.type === 'num';
      const asc = th.dataset.asc !== 'true';
      th.dataset.asc = asc;
      const rows = [...tbody.querySelectorAll('tr')];
      rows.sort((a, b) => {
        const av = a.children[idx].textContent.replace(/[$,%+]/g,'').trim();
        const bv = b.children[idx].textContent.replace(/[$,%+]/g,'').trim();
        if (numeric) return asc ? parseFloat(av) - parseFloat(bv) : parseFloat(bv) - parseFloat(av);
        return asc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
      rows.forEach(r => tbody.appendChild(r));
    });
  });
}

function initSearch() {
  document.querySelectorAll('.search-input[data-search-target]').forEach(input => {
    input.addEventListener('input', () => {
      const q = input.value.trim().toUpperCase();
      const target = input.dataset.searchTarget;
      document.querySelectorAll('[data-filter-target="' + target + '"] tbody tr').forEach(row => {
        const txt = row.textContent.toUpperCase();
        row.style.display = txt.indexOf(q) !== -1 ? '' : 'none';
      });
    });
  });
}

// Pass 342: the ONE description of the brain's state that pages show (status bar, home card). It is the Worker's,
// never a browser-local guess: liveness from /brain/health, the verdict from /brain/metrics (the same "no edge" rule
// as today.html) and NO PLAY from /brain/picks. Cached 2 min per tab session. Never "trade with conviction".
async function workerBrainStatus() {
  const WB = (() => {
    try { const u = window.WorkerBridge && WorkerBridge.getUrl && WorkerBridge.getUrl(); if (u && /^https:\/\//.test(u)) return u.replace(/\/$/, ''); } catch (e) {}
    return 'https://bpleone-brain-worker.brandonpleone.workers.dev';
  })();
  const CACHE = 'bpleone_status_bar_cache_v1';
  let d = null;
  try { const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null'); if (c && Date.now() - c.at < 120000) d = c.d; } catch (e) {}
  if (!d) {
    const get = u => fetch(WB + u, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    const [health, metrics, picks] = await Promise.all([get('/brain/health'), get('/brain/metrics'), get('/brain/picks')]);
    d = { health, metrics, noPlay: !!(picks && (picks.no_play || !picks.pick_of_day)) };
    try { if (health) sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), d })); } catch (e) {}
  }
  const h = d.health, lr = d.metrics && d.metrics.live_resolved, wf = d.metrics && d.metrics.walk_forward_test;
  if (!h) return { color: 'var(--text-muted)', headline: 'Brain status unavailable: the Worker did not answer', metrics: 'retrying' };
  const tick = h.lastTickAgo != null ? (h.lastTickAgo < 120 ? h.lastTickAgo + 's ago' : Math.round(h.lastTickAgo / 60) + 'm ago') : '—';
  if (!h.self_sustaining) return { color: 'var(--red)', headline: 'Worker brain needs attention', metrics: 'last tick ' + tick + (h.issues && h.issues.length ? ' · ' + h.issues.length + ' issue(s)' : '') };
  const liveBad = !!(lr && lr.n >= 100 && ((lr.bss != null && lr.bss < 0) || (lr.accuracy != null && lr.accuracy < 0.5)));
  let metrics = 'tick ' + tick;
  if (lr && lr.accuracy != null) metrics += ' · live 5-day ' + (lr.accuracy * 100).toFixed(1) + '% (n=' + Number(lr.n).toLocaleString() + ')' + (lr.bss != null ? ' · Brier skill ' + (lr.bss >= 0 ? '+' : '') + lr.bss.toFixed(2) : '');
  if (liveBad) return { color: 'var(--yellow)', headline: 'Brain running · no edge in live trading' + (d.noPlay ? ' · no pick today' : ''), metrics };
  if (wf && wf.beats_base_rate_95) return { color: 'var(--green)', headline: 'Brain running · its last backtest shows skill beyond its own up/down mix (still research, not advice)', metrics };
  return { color: 'var(--yellow)', headline: 'Brain running · no proven edge' + (d.noPlay ? ' · no pick today' : ''), metrics };
}
if (typeof window !== 'undefined') window.workerBrainStatus = workerBrainStatus;

// Pass 361: ONE reading of the Worker's walk-forward backtest (/brain/metrics walk_forward_test) for every page.
// A dozen pages said "the backtest's X% is the market's Y% up-drift": true only while the test window's majority
// direction was UP. The window is the last ~24 sessions before each retrain, so after a falling month Y is the share
// of names that FELL (59.8% on the 11/29/2026 retrain) and "up-drift" is false. The fair bar is what the model's own
// up/down mix would hit at random (worker pass-336: chance_rate, called_up, up_rate; pass 350's rule). base_rate
// ("always the window's majority direction") needs hindsight and is never shown: with a Worker older than pass-336
// there is simply no bar and no skill figure. Returns null without a test. `beats` is the Worker's week-by-week 95%
// test and needs the own-mix fields too (an older Worker's flag was a row-count test).
function wfRead(wf) {
  if (!wf || typeof wf.accuracy !== 'number') return null;
  const pct = x => (x * 100).toFixed(1) + '%';
  const md = k => { const t = String(k || ''); return t.length === 8 ? (+t.slice(4, 6)) + '/' + (+t.slice(6, 8)) : null; };
  const hasMix = typeof wf.chance_rate === 'number' && typeof wf.called_up === 'number' && typeof wf.up_rate === 'number';
  const bar = hasMix ? wf.chance_rate : null;
  const skill = bar == null ? null : wf.accuracy - bar;
  const win = (wf.window_from && wf.window_to && md(wf.window_from) && md(wf.window_to)) ? md(wf.window_from) + ' to ' + md(wf.window_to) : null;
  const mixText = hasMix ? 'it called UP on ' + pct(wf.called_up) + ' of names while ' + pct(wf.up_rate) + ' rose, a mix that hits ' + pct(bar) + ' at random' : '';
  const skillText = skill == null ? 'not measured' : (skill >= 0 ? '+' : '\u2212') + Math.abs(skill * 100).toFixed(1) + ' pts';
  return {
    acc: wf.accuracy, bar, skill, hasMix, beats: hasMix && wf.beats_base_rate_95 === true, n: wf.n || null, window: win, weeks: typeof wf.weeks === 'number' ? wf.weeks : null,
    accText: pct(wf.accuracy), barText: bar == null ? '\u2014' : pct(bar), skillText,
    // "46.6% against 49.1% for its own up/down mix at random"
    versus: pct(wf.accuracy) + (bar != null ? ' against ' + pct(bar) + ' for its own up/down mix at random' : ' of the time'),
    // a full sentence, safe in any market
    sentence: 'In its last out-of-sample backtest' + (win ? ' (' + win + ')' : '') + ' the model was right ' + pct(wf.accuracy) + ' of the time' + (wf.n ? ' on ' + Number(wf.n).toLocaleString() + ' calls' : '') + (mixText ? '; ' + mixText : '') + '.'
  };
}
if (typeof window !== 'undefined') window.wfRead = wfRead;

// Sticky brain-status footer — slim bar at the very bottom of every page
// that shows the live brain coach headline + key metrics. Polls BrainCoach
// once it's available. Persists user dismissal preference.
function initBrainStatusBar() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (document.getElementById('brain-status-bar')) return;
  // 12/21: the Chart Tracker pages are about chart reading, not the old ML brain, so they leave the brain bar out.
  try { if (['tracker', 'learn', 'ta-pick', 'chart-screener', 'practice'].indexOf(window.__bpActivePage) >= 0 || /(^\/$|index\.html|learn\.html|ta-pick\.html|chart-screener\.html|practice\.html)/.test(location.pathname)) return; } catch (e) {}
  // Skip if user previously dismissed
  try { if (localStorage.getItem('bpleone_status_bar_dismissed') === '1') return; } catch (e) {}

  const bar = document.createElement('div');
  bar.id = 'brain-status-bar';
  bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:1000;background:rgba(10,16,24,0.96);backdrop-filter:blur(10px);border-top:1px solid var(--border);padding:8px 18px;display:none;align-items:center;gap:14px;font-size:12px;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif;color:var(--text-secondary);';
  bar.innerHTML = ''
    + '<span id="bsb-dot" style="width:8px;height:8px;border-radius:50%;background:var(--text-muted);box-shadow:0 0 6px var(--text-muted);"></span>'
    + '<span id="bsb-headline" style="font-weight:700;color:var(--text-primary);">Brain status loading…</span>'
    + '<span id="bsb-metrics" style="font-family:var(--font-mono);color:var(--text-muted);font-size:11px;"></span>'
    + '<span style="flex:1;"></span>'
    + '<a href="proof.html" style="color:var(--accent);text-decoration:none;font-weight:700;font-size:11px;">Proof →</a>'
    + '<a href="edge-scorecard.html" style="color:var(--accent);text-decoration:none;font-weight:700;font-size:11px;">Edge scorecard →</a>'
    + '<button id="bsb-close" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;font-size:18px;line-height:1;padding:0 4px;" title="Dismiss for this browser">×</button>';
  document.body.appendChild(bar);

  const close = document.getElementById('bsb-close');
  if (close) close.onclick = () => {
    bar.style.display = 'none'; document.body.classList.remove('has-bsb');
    try { localStorage.setItem('bpleone_status_bar_dismissed', '1'); } catch (e) {}
  };

  // Pass 342 (Brandon's screenshots 11/13): this bar printed the BROWSER-LOCAL coach headline, so the same site
  // said "Brain is HEALTHY — trade with conviction · Health 100/100" on one page and "BRAIN IS DEGRADED · Health
  // 55/100" on the next. It now reports the Worker brain through workerBrainStatus() (shared with the home page).
  function paint(color, headline, metrics) {
    bar.style.display = 'flex'; document.body.classList.add('has-bsb');
    const dot = document.getElementById('bsb-dot');
    dot.style.background = color; dot.style.boxShadow = '0 0 6px ' + color;
    dot.style.animation = 'bpleonePulse 1.5s ease-in-out infinite';
    const h = document.getElementById('bsb-headline');
    h.textContent = headline; h.style.color = color;
    document.getElementById('bsb-metrics').textContent = metrics;
  }
  async function refresh() {
    if (document.hidden) return;
    const st = await workerBrainStatus();
    paint(st.color, st.headline, st.metrics);
  }
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

// Heartbeat handler: visible nav-pulse tick + text updates on every cycle
function initLivePulseTicker() {
  if (typeof window === 'undefined') return;
  let lastCycle = Date.now();
  let cycleCount = 0;
  let liveDataConnected = false;

  // Subscribe to brain cycle events to update pill text
  window.addEventListener('bpleone:continuous-cycle', (e) => {
    cycleCount++;
    lastCycle = Date.now();
    const text = document.getElementById('nav-pulse-text');
    const dot = document.getElementById('nav-pulse-dot');
    if (text) {
      const d = e.detail || {};
      if (d.captured > 0 || d.resolved > 0) {
        // Audit 2026-11-03: restore the label the session/source check computed (DELAYED, CLOSED, ...),
        // never a hardcoded 'LIVE' (it overwrote DELAYED after every brain cycle).
        const prevLabel = (text.textContent.indexOf('+') === 0) ? (text.dataset.label || 'DELAYED') : text.textContent;
        text.dataset.label = prevLabel;
        text.textContent = '+' + (d.captured || 0) + 'p ' + (d.resolved || 0) + 'r';
        setTimeout(() => { if (text) text.textContent = text.dataset.label || prevLabel; }, 4000);
      }
    }
    if (dot) {
      dot.style.animation = 'none';
      // Force reflow so animation restarts
      void dot.offsetWidth;
      dot.style.animation = 'bpleoneTick 0.6s ease-out, bpleonePulse 1.5s ease-in-out infinite 0.6s';
    }
  });

  // Heartbeat ticker — colors the dot brighter on each tick
  window.addEventListener('bpleone:heartbeat', () => {
    const dot = document.getElementById('nav-pulse-dot');
    if (dot && !dot.style.animation.includes('bpleoneTick')) {
      // Brief flash if not already animating
      dot.style.transition = 'transform 0.2s';
      dot.style.transform = 'scale(1.4)';
      setTimeout(() => { if (dot) dot.style.transform = 'scale(1)'; }, 200);
    }
  });

  // Watchdog: if no cycle for 90s, show STALE — BUT only when the browser is the
  // brain. When the 24/7 Cloudflare worker is authoritative (WorkerBridge), the
  // browser tick intentionally defers, so a stalled local cycle does NOT mean the
  // brain is dead. A red "STALE" there is misleading and even contradicts the
  // footer's "Brain is HEALTHY"; the worker's true health is reported separately.
  setInterval(() => {
    const ageMs = Date.now() - lastCycle;
    const text = document.getElementById('nav-pulse-text');
    const dot = document.getElementById('nav-pulse-dot');
    const pill = document.getElementById('nav-live-pulse');
    if (!text || !dot || !pill) return;
    let workerBrain = false;
    try { workerBrain = (typeof WorkerBridge !== 'undefined') && WorkerBridge.isEnabled && WorkerBridge.isEnabled(); } catch (e) {}
    if (ageMs > 90 * 1000 && !workerBrain) {
      text.textContent = 'STALE';
      dot.style.background = 'var(--red)';
      dot.style.boxShadow = '0 0 8px var(--red)';
      pill.style.background = 'rgba(239,68,68,0.12)';
      pill.style.borderColor = 'rgba(239,68,68,0.4)';
      pill.style.color = 'var(--red)';
    }
  }, 15000);

  // Session-aware label: change "LIVE" to "AFTER" / "PRE" / "CLOSED" outside RTH
  // so the pill doesn't lie about market state on weekends/nights.
  // Also detect whether the underlying source is realtime (Finnhub/Polygon/
  // CoinbaseWS) or delayed (Stooq) and tell the user the truth.
  // Audit 2026-11-03: the pill rendered "LIVE" for the first 8 s before this check ran; it now starts
  // neutral ("FEED") and is classified at 1.5 s, then every 8 s.
  const classifyFeed = () => {
    const text = document.getElementById('nav-pulse-text');
    const dot = document.getElementById('nav-pulse-dot');
    const pill = document.getElementById('nav-live-pulse');
    if (!text || !dot || !pill) return;
    if (text.textContent === 'STALE' || text.textContent.indexOf('+') === 0) return;
    const sess = (typeof detectSession === 'function') ? detectSession() : 'open';
    // Determine if any QUOTE has a real-time source vs delayed (Stooq)
    let realtimeCount = 0, delayedCount = 0;
    try {
      if (typeof QUOTES !== 'undefined') {
        for (const sym in QUOTES) {
          const src = QUOTES[sym].priceSource || QUOTES[sym].source;
          if (!src) continue;
          const s = String(src).toLowerCase();
          if (s.indexOf('finnhub') !== -1 || s.indexOf('polygon') !== -1 || s.indexOf('alpaca') !== -1 || s.indexOf('tradier') !== -1 || (s.indexOf('coinbase') !== -1 && s.indexOf('refresh') === -1 && s.indexOf('rest') === -1)) realtimeCount++;
          // Audit 2026-11-03: worker-yahoo (the primary equity feed) and CDN snapshots are DELAYED. They were
          // uncounted, so two Coinbase symbols outvoted ~75 delayed equities and the pill claimed real-time.
          else if (s.indexOf('worker-yahoo') !== -1 || s.indexOf('snapshot') !== -1 || s.indexOf('stooq') !== -1 || s.indexOf('coinbase-rest') !== -1 || s.indexOf('refresh') !== -1) delayedCount++;
        }
      }
    } catch (e) {}
    const hasRT = realtimeCount > delayedCount && realtimeCount > 0;
    if (sess === 'open') {
      if (hasRT) {
        text.textContent = 'LIVE';
        dot.style.background = '#10b981';
        dot.style.boxShadow = '0 0 8px #10b981';
        pill.style.background = 'rgba(16,185,129,0.12)';
        pill.style.borderColor = 'rgba(16,185,129,0.4)';
        pill.style.color = '#10b981';
        pill.title = 'Real-time data feed — tick-level updates';
      } else {
        text.textContent = 'DELAYED';
        dot.style.background = 'var(--yellow)';
        dot.style.boxShadow = '0 0 8px var(--yellow)';
        pill.style.background = 'rgba(245,158,11,0.12)';
        pill.style.borderColor = 'rgba(245,158,11,0.4)';
        pill.style.color = 'var(--yellow)';
        pill.title = 'Equities: Yahoo last sale via the desk worker, not real-time (up to ~15 min behind). Crypto: real-time via Coinbase. Click for details.';
        // Make the pill click through to live-status
        if (!pill._clickWired) {
          pill.style.cursor = 'pointer';
          pill.addEventListener('click', () => { window.location.href = 'live-status.html'; });
          pill._clickWired = true;
        }
      }
    } else if (sess === 'pre-market') {
      text.textContent = 'PRE';
      dot.style.background = 'var(--yellow)';
      dot.style.boxShadow = '0 0 8px var(--yellow)';
      pill.style.background = 'rgba(245,158,11,0.12)';
      pill.style.borderColor = 'rgba(245,158,11,0.4)';
      pill.style.color = 'var(--yellow)';
      pill.title = 'Pre-market session — ticker may be thin';
    } else if (sess === 'after-hours') {
      text.textContent = 'AFTER';
      dot.style.background = 'var(--yellow)';
      dot.style.boxShadow = '0 0 8px var(--yellow)';
      pill.style.background = 'rgba(245,158,11,0.12)';
      pill.style.borderColor = 'rgba(245,158,11,0.4)';
      pill.style.color = 'var(--yellow)';
      pill.title = 'After-hours — ticker shows session close';
    } else {
      text.textContent = 'CLOSED';
      dot.style.background = 'var(--text-muted)';
      dot.style.boxShadow = '0 0 6px var(--text-muted)';
      pill.style.background = 'rgba(120,140,160,0.10)';
      pill.style.borderColor = 'rgba(120,140,160,0.3)';
      pill.style.color = 'var(--text-muted)';
      pill.title = 'Market closed — ticker shows last close';
    }
    text.dataset.label = text.textContent;
  };
  setTimeout(classifyFeed, 1500);
  setInterval(classifyFeed, 8000);
}

// Force live-data attempt on every page load. Stooq + Coinbase free polling
// start automatically via DataProvider.init() — no key needed for real prices.
// Configuring Finnhub/Polygon UPGRADES equities to real-time WebSocket ticks.
function tryAutoConnectLiveData() {
  if (typeof window === 'undefined' || !window.DataProvider) return;
  try {
    // Always init — boots Stooq/Coinbase fallbacks AND any configured WS provider
    if (window.DataProvider.init) window.DataProvider.init();
    // If a real-time WS provider is configured but disconnected, kick reconnect
    const status = window.DataProvider.getStatus && window.DataProvider.getStatus();
    if (status && status.enabled && status.provider && status.provider !== 'mock' && status.provider !== 'stooq' && status.status !== 'connected') {
      if (window.DataProvider.reconnect) window.DataProvider.reconnect();
    }
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
  buildFooter();
  startMarketClock();
  initTabs();
  initSubscribe();
  initFilters();
  initSort();
  initSearch();
  initLivePulseTicker();
  // Try live data immediately on load + every 5 min thereafter
  setTimeout(tryAutoConnectLiveData, 1500);
  setInterval(tryAutoConnectLiveData, 5 * 60 * 1000);
  // Pass 342: the bar reads the Worker directly (no longer waits for the lazy BrainCoach module).
  setTimeout(initBrainStatusBar, 1200);
});
