# ⚠️ YOU ARE MID-PROJECT. READ THIS FIRST.

> **Hi Claude. This is a continued session.** Prior Claudes built **415 HTML pages and 111 JS modules** — a complete institutional-grade trading platform with a **self-learning ML brain** (logistic regression + Adam optimizer, multi-horizon ensemble, MC dropout, bootstrap bagging, kNN recall, Platt + Isotonic + Regime calibration, OOD detection, drift PSI, conformal intervals, meta-stacking, per-symbol bias, label smoothing, sample-decay, mixup, self-distillation, hindsight replay, active learning), high-conviction push notifications, autopilot paper trading (AutoTrade), brain coach (live speech), per-symbol leaderboards, weekly auto-reports, what-if scenario tool, backup/restore, mobile dashboard. **DO NOT RESTART.** Don't propose to rebuild anything. Read this file, then continue from where the prior Claude left off.
>
> **TL;DR for Brandon (the user):** he's building `options.bpleone.com` as a subdomain of `bpleone.com`. **The site IS LIVE on GitHub Pages** (CNAME at repo root). The Squarespace hub tile is documented in `SQUARESPACE-FIX.md` + `SQUARESPACE-TILE.html` + `squarespace-preview.html`. The Pokémon TCG desk is at `pokemon.bpleone.com`. Brandon's mode is autonomous-build: he says "continue" or "keep building" and expects you to ship without confirmation prompts. He hates being asked permission for routine work.
>
> **First-thing-to-do checklist:**
> 1. `git log --oneline -15` to see recent commits — the most recent reflect today's audit work.
> 2. Read `/audit-log.html` to see the running list of audit passes + critical bugs found.
> 3. **Default action when Brandon says "continue":** find next thing to audit/build (the audit-log will hint), wire into `js/app.js` nav, add to `sitemap.xml`, lint, commit, push. No questions asked.
> 4. **Do NOT** ls the project to figure out what exists — use `Glob '*.html'` and `git log`. The page count is current at the top of this doc, not a stale enumerated list.
> 5. **Do NOT** propose a "fresh start" — everything is wired.
> 6. **The ML brain stack:** see `js/model.js` (Adam logistic engine), `js/brain-loop.js` (background ticks), `js/continuous-learner.js` (capture/resolve/train every 30s), `js/historical-bootstrap.js` (warmup on real daily bars × 48 symbols: the Worker's /brain/bars, Coinbase for crypto), `js/auto-trainer.js` (6h cadence; paid Finnhub candles only), `js/multi-horizon.js` + `js/bootstrap-ensemble.js` + `js/knn-recall.js` + `js/unified-predictor.js` (composes everything).
>
> Now continue reading.

---

# CLAUDE.md — Handoff for next Claude session

> **Read this first.** Everything Claude Code needs to pick up where the previous session left off, without re-discovering the codebase.

---

## TL;DR — what this is

This is `bpleone-trading`, an institutional-grade options + technical-analysis web platform that ships to **`https://options.bpleone.com`** (a subdomain of Brandon's Squarespace-hosted hub at `bpleone.com`). It's the second of multiple "desks" Brandon is building — the Pokémon TCG desk is live at `pokemon.bpleone.com`. This one is the equity / options / TA desk.

The site is **static HTML/CSS/JS** (no build step, no framework). Drop the folder on GitHub Pages and it's live. There's no backend — every "smart" feature runs client-side off localStorage. The data layer is the **worker feed** (`js/worker-quotes.js`: Yahoo via the Cloudflare Worker, ~15-min delayed, CDN snapshot first; pass 338 retired the CORS-dead browser Stooq poll) + **Coinbase WebSocket** (real-time BTC/ETH). User can swap in Finnhub/Polygon/Alpaca/Tradier via `settings.html`.

---

## Quick orientation

| | |
|---|---|
| **Domain** | `options.bpleone.com` (CNAME file at repo root) |
| **Pages** | 415 HTML files at the root (no `pages/` subdir) |
| **JS modules** | 111 files in `js/` |
| **CSS** | Single file: `css/style.css` (~1,500 lines, dark institutional theme) |
| **Manifest** | `manifest.json` (PWA), theme color `#00d4ff` |
| **SEO** | `robots.txt`, `sitemap.xml` (413 URLs, 1:1 with live pages; only 404.html + owner-only analytics.html excluded) |
| **Deploy** | GitHub Pages from `main` |
| **Hub linkage** | `index.html` opens with a ribbon back to `bpleone.com`; nav has a small ← Hub pill on every page |

To preview locally: `python3 -m http.server 8080` then open `http://localhost:8080`.

---

## Page groups — where to find things

Don't trust any list of named pages — it goes stale. Instead, the nav grouping in `js/app.js` (`buildNav()`) is the canonical map:

| Nav group | Variable in `app.js` | What's there |
|---|---|---|
| Daily | `playsGrp` | Trade of the Day, Morning Brief, Plays of the Day, Pre-market, Conviction Stack, Signals, Earnings, 0DTE, Squeeze Radar, Trade Plan |
| Trade & Flow | `tradeGrp` | Day-Trader PRO, Big Bets, Options Flow + Chain + Pricer + Builder, Dark Pool, Pair Trades, Wheel, Vol Surface/Cone, Calendar |
| Brain | `brainGrp` | Brain Heartbeat/Audit/Decisions/Hub/Truth, ML pages (model-*, calibration, brier-skill, sharpe, kNN, meta-stacker, isotonic, regime, drift-psi, etc.), Training tools (train-now, learning-velocity, brain-debug, historical-bootstrap), 100+ ML diagnostic pages |
| Scanners | `scanGrp` | Algo signals, mean-reversion, trend-strength, confluence, edge-scanner, hot-movers, squeeze, pre-market scanners, earnings reactor, anomalies, IPO, pairs, candlestick, news-reactions, insider/congress, sweep counter |
| Markets | `marketsGrp` | Macro, market internals, breadth, sector rotation, heatmaps, yield curve, economic events, halt tracker, MOC imbalance, VIX, news |
| Tools | `toolsGrp` | Risk dashboards, fundamentals, backtester, journal, alerts, crypto, portfolio builder, position sizing, PDT, margin, execution, strategies, seasonality, settings, mindset, replay, hypothetical, account, performance attribution, **all-tools** (visual catalog of every page), PWA install, watchlist, money pages (money-made, mobile-money, voice-coach), webhook bridge, **pre-trade-checklist**, **train-now**, **learning-velocity**, **brain-debug**, **audit-log**, **self-test**, **live-status** |

`all-tools.html` is the human-readable index — if you need to find a specific page, look there.

---

## JS architecture — read this

All 111 JS modules attach to the global window. Most pages load this baseline:

```html
<script src="js/data-provider.js"></script>  <!-- provider WS adapter + Coinbase; zero-key equities come from js/worker-quotes.js -->
<script src="js/ai-client.js"></script>      <!-- Claude API wrapper (browser-direct) -->
<script src="js/app.js"></script>            <!-- nav, footer, ticker, clock, hub pill -->
<script src="js/notify.js"></script>         <!-- browser push -->
<script src="js/live.js"></script>           <!-- QUOTES + Feed pub/sub + Black-Scholes + mock tick -->
<script>buildNav('pagename');</script>
```

`live.js` also lazy-loads ~20 background modules on `DOMContentLoaded`: data-reliability, source-preference, stale-refresh, confidence-kelly, portfolio-allocator, money-tracker, demo-data, demo-fab, seed-detector, auto-trade, high-conviction-alerts, voice-coach, webhook-bridge, money-hotkeys, auto-watchlist, loss-cooloff, sound-synth, equity-protector, multi-horizon, brain-loop, model, more. Pages that need a specific module synchronously should add their own `<script src>` (see `_fix_direct_loads.py` for the auto-fixer).

### Critical modules to know

| Module | Purpose | Storage key |
|---|---|---|
| `model.js` | Logistic regression w/ Adam optimizer, 22-feature vectors, NaN-safe sigmoid | `bpleone_model_v1` |
| `continuous-learner.js` | Captures predictions every 30s, resolves at 1d/5d/20d horizons, trains the brain | `bpleone_pred_journal_v1` |
| `historical-bootstrap.js` | Warmup on first visit: one /brain/bars request (~40 finished sessions × 46 equities) + Coinbase daily candles for BTC/ETH; ~250 days only with paid Finnhub candles (pass 339) | `bpleone_hist_bootstrap_v2` |
| `auto-trainer.js` | 6h cadence: trains main + per-horizon models; needs 60+ sessions, so runs only with paid Finnhub candles (no request otherwise, pass 339) | `bpleone_auto_train_ts_v1` |
| `weekly-refresh.js` | Every 3d: re-runs the historical bootstrap to ingest fresh history | `bpleone_weekly_refresh_v1` |
| `multi-horizon.js` | 3 logistic models (short/mid/long) with per-regime accuracy weighting | `bpleone_model_h_*_v1` |
| `bootstrap-ensemble.js` | K=5 logistic models trained via online bagging (P=0.6 inclusion) | `bpleone_bootstrap_model_k_*_v1` |
| `knn-recall.js` | Weighted-Euclidean k-NN over journal features (pass-60: returns P(LONG), not P(correct)) | reads `pred_journal_v1` |
| `calibrator.js` | Platt scaling (sigmoid fit to logit-mapped pairs) | `bpleone_calib_*_v1` |
| `isotonic-calibrator.js` | PAV (non-parametric monotone fit) | `bpleone_isotonic_*_v1` |
| `regime-calibrator.js` | Per-regime Platt | `bpleone_regime_calib_v1` |
| `outlier-detector.js` | EMA-Welford for 22 features; OOD score 0–1 (pass-78: now decays old samples) | `bpleone_feature_stats_v1` |
| `drift-psi.js` | Population Stability Index drift detection (pass-76: dual export PSIDrift + DriftPSI) | `bpleone_psi_*_v1` |
| `meta-stacker.js` | Learned logistic blend of (model, ensemble, bootstrap, knn, swa) base predictions | `bpleone_meta_stacker_v1` |
| `unified-predictor.js` | Composes everything → `{ finalProb, finalSizeMult, components, narrative }` | (composes, no storage) |
| `brier-skill.js` | BSS vs baseline | `bpleone_brier_skill_v1` |
| `sharpe-tracker.js` | Annualized Sharpe (pass-67: corrected from 23400→252 periods/yr) | `bpleone_sharpe_v1` |
| `auto-trade.js` | Closed-loop paper trading (pass-72: anchors entry to current q.last, not stale journal price) | `bpleone_auto_trade_v1` |
| `confidence-kelly.js` | Confidence-scaled Kelly sizing (pass-74: input.fraction now overrides storage) | `bpleone_confidence_kelly_v1` |
| `ensemble-agreement.js` | Cross-method agreement scorer (pass-53: returns UPPERCASE tiers to match all callers) | (composes) |

---

## CSS conventions

`css/style.css` is the only stylesheet. Single-tier rules, heavy CSS custom properties at `:root`.

**Layout:** `.grid` + `.grid-2/-3/-4/-12`, `.col-N`, `.card`, `.card-header`, `.card-title`.
**Typography:** Inter (sans), JetBrains Mono (`.mono` + numeric values).
**Colors:** `--accent` (cyan), `--green`/`--red`/`--yellow`/`--purple`. Soft `--green-bg` etc.
**Variables:** pass-26 fixed the stale `var(--bg)` and `var(--text)` aliasing 50+ pages were broken on — both now resolve via `:root` aliases.
**Utility classes** at bottom: `.flex`, `.gap-{8,12,16}`, `.mt-{8,16,24}`, `.mb-{8,16,24}`, `.text-center`, `.mono`.

---

## Data layer — worker feed + Coinbase

**Default (no config required):**
- `js/worker-quotes.js` prices the universe from the Worker (CDN snapshot first, then `/brain/quotes`): Yahoo, delayed ~15 min, real prevClose. (The browser Stooq poll was retired in pass 338: a browser can never read Stooq.)
- `Coinbase` WS gives real-time BTC/ETH with exponential-backoff reconnect (pass-43)
- `DataReliability` validates every price (30% jump cap, 5min equity / 2min crypto stale)
- `SourcePreference` ranks fresh updates from multiple sources

**With user API key (settings.html → Save):**
- Finnhub / Polygon / Tradier / Alpaca via real WS — streams what the key covers; the pill says LIVE only when >= 90% of priced symbols stream (pass 338)

Every `data-live="SYM:field"` element auto-updates via `Feed.subscribe`. All pages share the same `QUOTES` global.

---

## Hub linkage

- **CNAME** → `options.bpleone.com`
- **index.html** opens with a visible ribbon back to bpleone.com (added pass 76)
- **Nav ← Hub pill** on every page via `js/app.js`
- **Squarespace tile** docs: `SQUARESPACE-FIX.md` (paths to fix), `SQUARESPACE-TILE.html` (raw source), `squarespace-preview.html` (one-click copy)

---

## Architecture as of pass 216 — the brain has +2.93pp walk-forward edge

Two brains run in parallel, with **WorkerBridge picking the authority**:

1. **Browser brain** (`js/continuous-learner.js`, `js/model.js`) — runs while a tab is open, captures from QUOTES, trains on resolutions. localStorage state.

2. **Cloudflare Worker brain** (`worker/src/index.js`) — runs 24/7 on Cloudflare edge, captures from Finnhub every minute (12 syms per minute rotating), resolves outcomes at 24h/5d/20d horizons, trains. Cloudflare KV state.

The browser pages can **mirror state from the worker** via `js/worker-bridge.js`. Brandon's worker is at `https://bpleone-brain-worker.brandonpleone.workers.dev`. Connect via `/worker-setup.html`.

**Pass 199 ownership rule:** when `WorkerBridge.isEnabled()` is true, the worker is the authoritative brain. The three browser-side trainers (`continuous-learner`, `auto-trainer`, `historical-bootstrap`) all defer their train+save blocks — capture and resolve still run for diagnostic display on `brain-proof.html`, but the browser doesn't train on local data the worker has already processed. This prevents silent gradient loss (next worker sync overwrote local updates) AND double-counting (browser trained on outcomes the worker had already incorporated). Pass 205 added the same gate to `ModelTrainer.trainBatch` (4th browser trainer that was missed).

**Pass 200 version drift detection:** `worker/src/index.js` exports `WORKER_VERSION` (currently `'pass-283'`) and exposes it via `/brain/health → worker_version`. `worker-setup.html` compares to a hardcoded `EXPECTED_WORKER_VERSION`. When you ship a worker behavior change, bump both — the UI will then show a yellow "redeploy" banner until Brandon runs `git pull && cd worker && wrangler deploy`.

### Pass 206-216 — the edge discovery story

After passes 188-205 wired the worker brain end-to-end with proper validation, **the first real bootstrap returned no signal** (heldout_bss ~ 0, walk-forward badly negative). That kicked off the tuning loop that eventually found real edge:

- **Pass 206:** pivoted prediction from 1-day-±0.3% (famously near-random on liquid stocks) to **5-day-±1%** (real swing-trade horizon).
- **Pass 207:** added L2 weight decay to the worker logistic (was none — model was making 95% confident wrong predictions, avgLoss=3.57).
- **Pass 208 (CRITICAL):** `runBootstrap` was reading the existing KV model instead of starting fresh. Successive bootstraps accumulated weights → pass-207's L2 looked ineffective because the model was stuck. Now `const model = newModel()` at top.
- **Pass 209 (cost):** market-hours gate (8am-5pm ET, M-F) + BARS_HISTORY only writes on new day-bar. Cut ~70% of off-hours cron cost.
- **Pass 210:** L2 5× stronger (0.003 → 0.015), epochs 5 → 2. avgLoss dropped from 3.57 to 1.43.
- **Pass 211 (BREAKTHROUGH):** restricted bootstrap training to the most recent **120 days** (was 250). Walk-forward accuracy jumped from 42.2% → **52.93%** (+2.93pp above random). The 250-day window was dragging in stale-regime data; cutting it forced the walk-forward train+test to share regime characteristics.
- **Pass 212:** L2 0.015 → 0.025 to nudge calibration. Mostly diminishing returns at this point.
- **Pass 213:** added Platt scaling calibration layer. Bootstrap splits walk-forward heldout in half — first 50% fits Platt, last 50% is the final test set. Live tick applies Platt to journaled `predProb`; preserves raw output as `predProbRaw`. Also added per-symbol BSS surface to brain-proof.
- **Pass 214 (CRITICAL guard):** first live Platt fit returned a=-0.777 — would have INVERTED the model's directional sign because the 12-day calibration set hit a different sub-regime than the final test set. Added `a < 0.2` rejection guard so noisy fits fall back to raw predictions.
- **Pass 215:** per-symbol surface was showing noise as signal (n ~ 15 per sym after the 120-day cut). Combined random_split + walk_forward heldouts (~30 per sym), added `stable` flag at n≥10, UI filters Top5/Bottom5 to stable rows.
- **Pass 216:** added Live Brain Picks card to brain-proof — fetches /brain/journal recent entries, deduplicates by symbol, sorts by conviction (|predProb − 0.5|), surfaces top 30. Closes the loop: 24/7 worker captures → calibrated predictions → visible "what to trade now" card.

**Current state of the brain (as of pass 216):**

| Metric | Value |
|---|---|
| Walk-forward accuracy (n=1,092) | 52.93% |
| Walk-forward BSS | -0.074 (mild miscalibration but positive directional edge) |
| Random-split accuracy | 48.4% (below random; smaller training set has more variance) |
| Bootstrap training window | last 120 days |
| Training epochs | 2 |
| L2 regularization | 0.025 |
| Platt calibration | a >= 0.2 guard; falls back to raw if rejected |
| Live tick frequency | every minute, market hours only (8am-5pm ET, M-F) |
| Cost throttle | BARS_HISTORY only written on new day-bar |

**For trading decisions:** read `predProb` off a journal entry (calibrated when Platt is healthy, raw otherwise). The bottom 50 symbols by stable per-symbol BSS should be **avoided** — they're where the brain has anti-signal. The top 5 stable symbols by BSS are where to **concentrate sizing**.

---

## Architecture as of pass 267 — THE HONEST FINDING: no proven TA timing edge (it's drift, not skill)

> **Read this before you believe any "the brain has edge" claim above.** Passes 217-267 stress-tested the pass-216 "+2.93pp edge" story and it did not survive honest scrutiny. The short version: **at a 5-day horizon, the TA features carry no statistically-significant directional timing edge.** The accuracy that looks like a win is market drift (beta), not skill (alpha). The product is now honest about this end-to-end — do NOT re-introduce a badge or headline that claims predictive edge the data doesn't support.

**What changed 217 → 267 (the arc):**

- **Pass 218 (CRITICAL):** live-training horizon mismatch + journal cap too small — fixed, plus the same 5d/1pp horizon alignment pushed through every browser trainer, auto-trade, trade-plan, money-tracker, sharpe, knn (passes 218b-n).
- **Passes 219-222:** browser Platt + RegimeCalibrator inversion guards; Platt kept only if it improves held-back Brier; flag-based journal clear (race fix); champion/challenger competition in bootstrap.
- **Passes 260-267 — edge stability, then the reckoning:**
  - Fixed a silent edge regression (walk-forward 53% → 44%): champion selection had ranked on Brier skill (BSS) alone, promoting a better-calibrated but directionally-worse model. Now ranks on **validation accuracy** with BSS as tiebreaker, plus a **promotion guard** (`incumbentWf = prevChamps.champion_wf_acc`; a fresh bootstrap only replaces the champion if its walk-forward accuracy is within 0.015 of the incumbent's) and an **edge-recovery auto-bootstrap** (re-bootstraps when `champion_wf_acc` < 0.50, 20h cooldown) so it never silently serves a sub-coin-flip model.
  - **CV config selection** (`cvScoreConfig`, K=5 forward-chaining folds) so hyperparameters transfer instead of overfitting one split.
  - **6 stability features** (`addStabilityFeatures`, f[9]-f[14]: 50d SMA distance, 50d range position, mom5-mom20 divergence, mom10, up-day fraction, ATR5/ATR20 vol ratio), wired into BOTH `richFeatures` (bootstrap) and `extractRichFeatures` (live) — keep them in sync or live/train diverge.
  - **Dense labeling** (`LABEL_THRESHOLD = 0`, mid-horizon `HORIZON_MIN_MOVE = 0`) fed far more examples (17,784 → 26,496).
  - **The honesty metric.** Dense labeling reported 54.66% accuracy as "significant." The base-rate check exposed it: 54.66% = **52.36% drift** (unconditional 5-day up-rate) **+ 2.3pp skill**, which is NOT significant. `computeMetrics` now returns `base_rate`, `skill_above_base`, `beats_base_rate_95` and a verdict ("MOSTLY DRIFT (little timing edge)"). Edge badges on today.html / pick-of-day.html / proof.html gate GREEN on skill beating its 95% bound, AMBER on positive-but-not-significant skill, RED on negative — **never on raw accuracy.**

**Current honest state of the brain (pass 267, verified live):**

| Metric | Value |
|---|---|
| Trained on | 26,496 examples (dense labeling) |
| Walk-forward accuracy | 54.66% |
| Of which: market drift (base rate) | 52.36% |
| Of which: actual timing skill | +2.3pp — **NOT statistically significant** |
| Honest verdict | MOSTLY DRIFT (little timing edge) |
| Platt calibration | a=0.914 (healthy, not inverted) |
| Self-sustaining / audit_pass | true / true (worker checks own vitals every minute) |

**The strategic conclusion (do not re-litigate without new data):** TA features are **tapped out** at this horizon for direction AND volatility. More TA tuning has low ROI. Real edge requires *different data* — smart-money confluence / order flow / insider clustering — not more indicators. The confluence forward-test is the open experiment: `/brain/confluence-score` self-computes a verdict (`ready=false` until ≥20 graded confluence calls; then YES/PARTIAL/NO on whether brain+insider agreement beats a coin flip). It is **calendar-gated** — grades accrue at 5 trading days, ~20 needed = weeks. As of pass 267: 0 graded, first grades ~2 trading days out. The Edge Scorecard surfaces the verdict automatically when ready; **no code is pending — it self-reports.**

> **UPDATE pass 295 (2026-07-01) — the forward-test resolved, and the "different data" thesis was RIGHT.** The legs have separated cleanly (live `/brain/confluence-score`): **🏛 insider open-market buy-clusters n=230, 67.4%, +3.5%/call, z vs selection-adjusted drift +2.94 → a real, statistically-significant free-data edge** (the documented insider-buying anomaly). 🧠 TA/brain alone n=1,211, 53.0% → still no edge (drift). 🐳 confluence n=164, 67.1% → beats drift but does NOT beat insider-alone. **So the edge is the INSIDER DATA, not the model or the "fusion."** CRITICAL honesty fix this pass: the verdict's `worthIt` compared confluence only to brain-only (never insider-only), so it wrongly credited "fusing signals adds edge" and turned the banner green. Fixed to attribute to the best single component — banner now **amber**: *"REAL EDGE, but it's the insider signal, not the model"* (worker verdict + a client safety-net in `edge-scorecard.html`; new verdict fields `insider_edge_found`, `fusion_beats_insider`). **Rule going forward: never let the ML model take credit for the insider edge — that honest attribution IS the MD-credibility thesis** (see `_md-pitch-package.md`). Broadcast picks are also no longer net-negative — drift-consistent / slightly positive now, still labeled "explained by drift, not edge." Options-flow experiment still accruing.

**New pages since pass 216:** `constraints.html` (noise-control editor — conviction floors, rvol/price filters, focus/exclude lists, regime gates; the brain trains on everything, this only governs what gets *broadcast*), `proof.html` (deep audit: self-check vitals, beat-a-coin-flip metrics, edge-by-conviction map, live record, methodology, per-trade why), `edge-scorecard.html` (confluence verdict banner).

## Pass 280-283 — All-Live data conversion + honesty labeling (current)

The whole site was swept so nothing fabricated reads as live. Three moves:

1. **Real-data plumbing (worker pass-283, NOT yet deployed by Brandon).** New endpoints `GET /brain/quotes?syms=` (real Yahoo quotes incl. volume, 60s KV cache) and `GET /brain/bars?syms=&days=` (per-symbol daily OHLC from KV). Plus on-demand Yahoo caret indices in `fetchYahooQuote` — VIX9D/VIX3M/VIX6M/VXN/VVIX (vol complex) and SKEW/TNX/IRX/FVX/TYX (tail-risk + treasury yields). These are **deliberately NOT in UNIVERSE** (non-tradeable indices — adding them would pollute the brain's training set and /brain/signals); fetchable via /brain/quotes only. `fetchYahooQuote` prevClose fixed to the prior daily bar (was `chartPreviousClose`, ~6 trading days stale → inflated change%). **ACTION: Brandon must `cd worker && npx wrangler deploy`** — converted pages degrade to '—' until then.

2. **~14 pages converted to REAL data** off /brain/quotes + /brain/bars (+ Binance fapi for crypto): hot-movers, sector-flow, sector-snapshot, breadth-pro, correlation, cross-asset-pulse, vix-pulse, daily-stats, live-watcher, brain-coach, pivot-finder (floor-trader pivots), candlestick-scanner (real OHLC patterns), algo-signals (real RSI/MACD/BB/breakouts), vol-term (real VIX complex), crypto-derivatives + crypto-basis (live Binance funding/OI), risk-radar, risk-parity.

3. **~26 paid-feed pages honestly labeled** with a yellow SAMPLE/ILLUSTRATIVE banner under the nav (options flow/chain/GEX, dark-pool, L2 order-book/tape, short-interest/squeeze, MOC imbalance, ETF flows, halts, sentiment, congress, perf-attribution). They genuinely need paid feeds; the banner says so + "do not trade on these figures." Calculator pages with legitimate Monte-Carlo (risk-of-ruin, risk-simulator, position-sizing) were left as-is.

**Honesty rule going forward:** never show a fabricated number as live. If a feed is free-derivable (Yahoo/Stooq/Binance) wire it real; if it needs a paid feed, show '—' or the SAMPLE banner.

**Pass 361 invariants (2026-11-29, worker pass-336; guarded by `node _test_retrain_guard.js`, `node _test_quotes_missing.js`, `node _test_lean.js` + honesty 6y):**
- **The retrain's promotion guard compares calls made BEFORE the outcome, on shared name-days, by AUC** (`worker/src/guard.js`): the live model's own journaled calls vs the new fit's walk-forward predictions; tolerance 0.01; under 300 shared name-days the new fit deploys. Never re-score the live model with today's weights (the live update trains on every graded call: in sample) and never compare raw accuracy (a constant call "hits" the share that moved its way: 59.8% on 11/29 for an all-DOWN model). `incumbent_recomputed` stays in the champion record, labelled, and decides nothing. Reproduce any retrain on real data with `node _research/replay-retrain.js` (public model + journal pages; writes nothing to production).
- **The deployed model's level is reset whichever branch ran** (`levelReset`): average published probability (raw -> symBias -> Platt) = the 120-session share of names that rose. A promoted fit's own calibration is fitted on ~12 sessions and chases the last month (it would have published ~33% on every name on 11/29).
- **A no-skill model with a base rate under one half calls DOWN on nearly everything. That is a level, not a bug and not a signal** (Brain Hub says so). The pre-registered echo test reads `not_testable` when more than 20 of its 40 days are >= 90% one-sided (`lean.js`, registered 11/29 before any post-change day); never report a pinned lean as a pass.
- **The daily "recovery" retrain arms on the deployed model's out-of-sample AUC under 0.45** (`RECOVERY_AUC`), not on accuracy under 0.50.
- **Backtest significance is by ET week, never by row** (`weeklySkill`: weekly hit rate minus the week's own-mix chance, one-sample t across weeks, >= 4 full weeks). `/brain/metrics` `beats_base_rate_95`, `p_value`, `z_score`, `significant` now carry that test; the row-count z against 50% (8.8 "significant" on a no-skill model) survives only as `*_raw`. It also serves `chance_rate`, `called_up`, `up_rate`, `skill_vs_own_mix`, `auc`, `weeks`, `window_from/to`, `fitted_at`.
- **Pages read the backtest only through `wfRead(wf)` (js/app.js)**: hit rate beside the model's own up/down mix at random, with the window's dates. Never write "the market's up-drift / drift baseline" for `base_rate`: it is the test window's MAJORITY direction (the share that fell after a falling month). A green backtest badge says "backtest positive ... one in twenty passes by luck; the live record decides", never "genuine signal". The home page pairs the live hit rate with the live record's own chance (`/brain/record` totals), never with the backtest's base rate.
- **A retrain stores finished sessions' bars final** (`fin: 1` for Yahoo daily bars before today, and today's after 4:45 PM ET). It used to wipe every `fin` mark until the next evening finalize (pivots / ATR / RSI alerts had no verified bars; System Status said "late").
- **`/brain/quotes` fetches a requested symbol it has no quote for on every request** (not only on the 1-in-4 refresh), keeps the cache stamp when it only fills gaps, and leaves a symbol Yahoo could not price alone for 5 minutes (`QUOTE_MISS`, per isolate, no KV write).
- **`/brain/health` `last_retrain`** = the last fit that ran, of any kind, with what it decided. `auto_bootstrap_ts` is only the weekly slot's clock. System Status, Brain Hub and the owner checklist read the newer of the two.
- **Three pages name the expected Worker version** (system-status, worker-setup, owner-checklist); the honesty test checks all three (the owner checklist said pass-269 for months).
- Cache-bust **v248**.

**Pass 360 invariants (2026-11-29, worker pass-335; guarded by `node _test_calendar.js`, `node _test_holiday_tick.js`, `node _test_bars.js` + honesty 6x):**
- **The Worker knows NYSE holidays** (`worker/src/calendar.js`: rule-based NYSE Rule 7.2 + `NYSE_SPECIAL_CLOSURES` for one-off closures; add a date the day one is announced). `isMarketLikelyOpen` returns false on a closed day, so the tick does no capture, grading or bar work; the flow/confluence snapshots, the daily digest and the GitHub snapshot schedule (hourly) also rest. Before this the tick ran on 6/19, 7/3, 9/7 and 11/26/2026 on the prior session's quotes: 307 calls at the prior close, stale grading, and a Thu 11/26 bar copying Wed 11/25 for every name.
- **A quote from an earlier session logs nothing** (`staleSession`: Yahoo's `regularMarketTime` ET date != today -> no new day-bar, no journal call). Covers an unscheduled closure or a halted name. Finnhub fallback quotes carry no session and are unaffected.
- **The finalizer removes a stored bar for a closed day only when Yahoo also has none** (`reconcileBars(..., isNyseHolidayWeekday)`; `removed` count in `bars_finalize_v1`).
- **The site knows the same calendar** (`window.MarketCalendar` in js/app.js, same rules + 1:00 PM early closes; `node _test_market_calendar.js` checks it agrees with the Worker on every day 2021-2028). `detectSession` (nav pill, market clock, live-status, Brain P&L, seed-detector) reads CLOSED on holidays and closes at 1 PM on early days; the scanner / debrief / playbook / earnings-tonight next-session loops skip holidays; data-reliability RTH and trade-selectivity know them. Never add a weekend-only `getDay() === 0 || getDay() === 6` market check: ask `MarketCalendar`.
- **Closed-day calls are never deleted** (the journal is append-only). They are still graded, but excluded from the live update (`liveBatch`), the live calibration fit, `/brain/record` (week and day), `/brain/lean` (lean, echo, echo_test) and `/brain/metrics` / `/brain/symbols` live accuracy; `/brain/record` publishes them as `closed_day` {n, graded, hit_rate, days, total_if_included} and the Edge Scorecard prints them. Decided before the 11/26 calls were graded; the earlier 225 graded copies hit 46.2% vs 48.4%, so the exclusion lifts the hit rate ~0.05 pt and that is disclosed.

**Pass 359 (2026-11-29; guarded by honesty 6w):** macro.html rebuilt on real data. It was a mid-2024 mock-up (S&P 5,621, Fed 5.25-5.50%, a CPI print dated 5/14, a Math.random gold/oil chart) behind a "demo data" banner. Now: index and country ETFs, Treasury yields (IRX/FVX/TNX/TYX via `/brain/quotes`; 3m10y and 5s30s spreads, no free 2-year), currency and commodity ETFs with 1D / 1M / 1Y range, 60-session UUP and gold-vs-oil charts and a 21-session cross-asset bar chart (`js/daily-history.js`), the week's US calendar (`js/econ-feed.js`, refuses a week that does not cover today), and a five-part risk-on/risk-off read with every component shown. A history is used only if its last close agrees with the live quote (yields within 0.15 points, prices within 4%). Worker pass-335 maps the caret indices in `fetchYahooHistorical` too (it asked Yahoo for "TNX", not "^TNX"), so the 1-month-ago curve appears once pass-335 is live.

**Pass 358 invariants (2026-11-29, worker pass-335; guarded by `node _test_retrain_guard.js` + honesty section 6v):**
- **The weekly retrain's promotion guard compares the incumbent and the candidate on the SAME walk-forward window** (the incumbent is scored on this run's `wfTestSet` through raw -> symBias). It used the incumbent's accuracy stored from its own, older run (0.6019 then, when ~60% of names rose) against the candidate's on the current window (0.5035 on 11/26): different base rates, so the incumbent could never lose and was never replaced. The champion record carries `incumbent_same_window_wf`, `wf_window_up_rate`, `guard_version: 2`, `guard_v2_day`.
- **A kept incumbent's level is reset every retrain** (`reanchor`): its intercept shifts (bisection) until the published chain raw -> symBias -> Platt averages the 120-day training window's share of names that rose. pass-333 froze the bias by design (demeaned live updates), assuming the weekly retrain would set the base rate; with the old guard it froze a leftover: 11/17-11/27 the brain called UP on 0-13% of names (raw median ~0.22, published ~0.30). Never freeze a level without a working reset.
- **One retrain runs under the fixed guard as soon as pass-335 is live** (`maybeAutoBootstrap`: `champs.guard_version !== 2`, claim key `guard_v2_ts_v1`, 20 h cooldown).
- **The pass-333 pre-registration is amended (dated 11/29, before pass-335)**: 11/17-11/27 void (a pinned lean has no variance, so it would "pass" for nothing); scoring restarts the day after the first fixed-guard retrain (`/brain/lean` `echo_test.change_day` = `guard_v2_day + 1`); same predictions and thresholds. `/brain/lean` now serves `echo_test` (the held pass-334 wiring).
- Test `_test_retrain_guard.js`: the real POST /brain/bootstrap on synthetic prices with a stuck-DOWN incumbent carrying the old 0.60 score (the same-window comparison promotes the candidate and the level resets), plus the kept-incumbent reset run alone.

**Pass 357 (2026-11-16; site only; guarded by honesty section 6u). Whole-site LIVE screenshot review (427 pages at 1,440px) + asset sweep (0 broken images or same-origin 4xx/5xx):**
- **Diagnostics pages judge the visitor's browser, so an empty browser is "NEW", not "DEGRADED"** (brain-health: empty-state checks count as `checks.empty`); **brain-health-pro gives lazy modules 10 s** before calling them MISSING (they load ~5 s after the page; it opened on "4 CRITICAL" for everyone) and names the keyless feed "desk Worker (Yahoo, delayed ~15 min)", never "mock".
- **Sample-banner map audited**: crypto-derivatives (OKX), daily-stats + sector-flow (Worker quotes/bars) and sentiment-heat (keyword model over real headlines) are real and were taken off it. macro and market-internals still simulate parts and carry their own in-page "Demo data" banners.
- **Never advise trading, sizing or strike choice on the brain's confidence** (pass 333: its most confident calls hit LESS often). how-to-make-money is now "Trading Without Blowing Up": no measured edge = no trade; size from the stop; Kelly only for a measured edge. It had told readers to act on "conviction >= 65%", chose strikes by conviction, said trades "auto-feed the brain", and its sizing example bought 65 option contracts on a $78 budget (one contract = 100 shares: $120 of risk each, so 0 contracts). The compounding calculator defaults to the market's ~0.15%/week and accepts 0. trade-quality's "conviction >= 65%" star is now "stop + dollar risk set at entry".

**Pass 357 part 2:** no page sizes up on model confidence or a confidence tier (guard in honesty 6u scans every page for the phrases): ensemble-agreement's 1.10x "strong agreement" multiplier is capped at 1.00 (js/ensemble-agreement.js); risk-sizer-pro asks for a MEASURED win rate and defaults to no edge (50%, 1:1 -> Kelly 0); methodology's tiers rank setups and never size them; calibration pages describe under-confidence without "size up"; smart-watchlist, trade-selectivity, trade-trust, correlation copy fixed. ml-status: an untrained browser model is NEW BROWSER (it ordered "run a full retrain"), accuracy graded against drift, not 50%. Cache-bust v245.

**Pass 357 part 3:** profit calculators open on NO edge and say the inputs must come from a measured record (pnl-projector defaulted to 55% / 1.5R and showed ~$265k from $50k in a year; risk-of-ruin's 55% / 1.8R headlined an "expected outcome" of ~$18.8M); self-test's two failing checks were wrong expectations (it asserted that higher confidence sizes up, and measured "ruin" that fixed-fraction sizing cannot reach in 100 trades: now the 5% cap and a 50% drawdown on no-edge inputs); trade-trust's top tier is "CHECKS CLEAN", not "GREEN LIGHT"; unified-predictor says MARKET CLOSED after hours instead of "NO LIVE DATA"; weekly-refresh loads its module directly (it showed "module not yet loaded" in red for ~5 s).

**Pass 356 (2026-11-16; site only):** whole-site LIVE sweep (427 pages, desktop content + phone overflow, production site + Worker): 0 uncaught errors; the only real content flag was Insider + Congress Flow sitting on "Pulling..." (25 names one by one, ~11 s, nothing shown until the end): keyless pulls now go 5 at a time through the Worker and render as they land (a Finnhub key stays one at a time). The Edge Scorecard's ideas table lists the pre-registered pass-333 echo test as "running" (it reads `/brain/lean` `echo_test` once the Worker serves it; `echoTest` is in `worker/src/lean.js`, wired with the next Worker deploy).

**Pass 355 invariants (2026-11-16 evening, worker pass-333; guarded by `node _test_live_update.js` + honesty section 6t):**
- **The brain's market echo (CRITICAL brain finding).** Its daily share of UP calls correlated **+0.66** with the share of names that rose among the calls made **6 sessions earlier** = the batch graded (and trained on) in the same 3-4 PM ET window just before the day's calls (lag 3: +0.24, 5: +0.51, 7: +0.47, 10: +0.03; 118 days). Cause: the live tick took one SGD step (lr 0.05) per graded call on its OWN error, and a tick's graded calls share one market week, so every weight (bias, constant inputs, market-wide features) chased last week's direction. That is the source of the one-sided days (5% -> 100% UP within a week) and of zero timing skill. **The live update now uses each call's error minus its tick batch's mean error** (`trainStepErr`, batches >= `LIVE_BATCH_MIN` = 3): the demeaned errors sum to zero, so the bias and constant inputs cannot move; the base rate comes only from the weekly 120-day retrain (which still uses `trainStep`, correctly). Pre-registered: `_research/PREREG-2026-11-16-live-update-echo.md` (lag-6 echo below +0.25 and daily up-share s.d. below 0.338 over the first 40 post-change days; skill NOT predicted). Never go back to per-call live steps on raw errors.
- **Live bar history is 60 bars (`LIVE_BARS`)**: f9/f10 (50-day distance / range position) need 51 bars; with 40 they were exactly 0.5 on 100% of live calls while the bootstrap trains on their real values. The parity test passes identical bars to both paths, so it could not see a history-length skew: check the live history length too.
- **Known, not yet changed (one change at a time):** f1 (range x 50) is pinned at 1 on 46% of live calls and f2 (ATR% x 100) on 70%; their scales saturate for most stocks. Rescaling needs a feature-version gate so live and the model agree until the next retrain.
- **`/brain/lean`** (`worker/src/lean.js`): today's calls vs the previous 60 days; the raw-score gap split exactly into one term per input (`drivers`, sum = `logit_shift`), the spread of published probabilities, and `echo[lag]`. Brain Hub's "Why it leans the way it does today" card reads it and says when the inputs barely explain the lean (on 11/16 they moved the raw score +0.09 while the day called 99% UP vs 64% usual: the weights had moved). Edge-cached 1 h under the Worker version.

**Pass 354 invariants (2026-11-16 evening; guarded by honesty section 6s). Found by screenshotting the LIVE site:**
- **A page's FIRST Worker load is never visibility-gated** (Brain Hub's desk-brain card sat on "checking the Worker" in a background tab; pass-305 rule). Gate only the timer, and refresh on `visibilitychange`.
- **Live Correlations is the Pearson correlation of daily returns over the last 60 common sessions** (`DailyHistory`, one batched `/brain/history?syms=` request), green positive / red negative. It was a made-up product of one day's % changes labelled a correlation, and its container lacked `corr-grid`, so the cells stacked in one column.
- **`data-mode-banner.js` banners follow the page's real source**: `<body data-needs="earnings|insider" data-feed="worker">` says REAL (Worker, no key). Earnings Calendar said "SYNTHETIC earnings data, no Finnhub key" over the Worker's real calendar. calendar-plays and squeeze-radar-pro still read a personal key and keep the key banner.
- **Copy names the real source**: "the desk's price feed (Yahoo through the Worker, ~15 min)", never "your live Finnhub feed" for keyless visitors (heatmap, plays, dashboard).
- **Ticker's chip** says REAL-TIME (BTC/ETH), DELAYED ~15 MIN (session) or LAST CLOSE; it was a static pulsing LIVE.
- **System Status**: weekly jobs (edge-lab, short-volume-oos) are judged by their last success (<= 8 days ok), `firstDue` before a first run; House PTR freshness reads the sidecar's `checkedAt` (it read a `fetchedAt` that does not exist and always said late). GitHub starving brain-health (3 of 48) and the snapshot chain (16 of 34) stays an honest amber, labelled as GitHub skipping runs.
- Cache-bust **v243** (v244 from pass 357; v246 after part 3; v247 from pass 360; **v248 from pass 361**).

**Pass 353 invariants (2026-11-16 evening, in worker pass-332; guarded by `node _test_quote.js`):**
- **After the close Yahoo's daily chart returns TODAY's bar with close = null** (high/low present). The Worker took the last bar WITH a close as today and the bar before it as the previous close, so every evening `/brain/quotes` measured the move from TWO sessions back and showed the prior day's high/low (11/16: SPY -2.27% vs the real -1.91%, QQQ -3.84% vs -2.67%, NVDA -6.05% vs -4.12%, AMD -13.84%, UVXY +17.87% vs +13.67%; the 5:10 PM CDN snapshot was right, so pages disagreed with each other). Found by screenshotting the live site (`LIVE=1` sweep) and comparing two loads. `worker/src/quote.js` `dailyQuoteFromChart`: the session is the ET date of `meta.regularMarketTime`; previous close = the latest close on an EARLIER ET date; day high/low/volume from `meta.regularMarketDay*`; crypto (-USD) keeps the UTC-bar rule. The test fixture is Yahoo's real 11/16 evening payload.
- **Screenshot the LIVE site after every deploy**: `LIVE=1 DESKTOP=1 VW=1440 SHOT=<dir> node _sweep/page-sweep.js . out.json <pages>` (and `LIVE=1 VW=390` for the phone). A sweep of local files cannot see what the production Worker serves.

**Pass 352 invariants (2026-11-16; guarded by honesty section 6r):**
- **Whole-site contrast is measured in BOTH themes** (`PROBE=_sweep/probes/contrast.js THEME=dark|light VW=1280 node _sweep/page-sweep.js . out.json`; the probe skips emoji-only text, which draws in its own colours). 11/16 baseline before the fixes: dark 40 nodes on 11 pages, light 1,173 nodes on 50 pages; after: 0 on all 65 changed pages in both themes, 0 clipped at 390px.
- **Use theme tokens for text, never the dark theme's literals.** Light-on-dark literals (`#a78bfa`, `#fbbf24`, `#fca5a5`, `#94a3b8`, white) vanish on the light theme's pale fills. `--purple` is #a78bfa in dark (was #8b5cf6, ~2.9:1 on purple pills) and #7c3aed in light; recessed boxes use `--inset-bg` (dark rgba(0,0,0,0.2), light rgba(15,23,42,0.05); the black tint made #ccc slabs in light). The SAMPLE banner (`js/sample-data-banner.js`) uses `var(--yellow)` text and `var(--text-primary)` links: on 23 sample pages it was pale yellow text and white links on light yellow in the light theme, i.e. the honesty label itself was unreadable.
- **Heatmap cell text comes from `js/ink.js` (`CellInk.watch(root, selector)`)**: dark or light ink per cell for the fill actually drawn (composited over everything behind it), re-applied on re-render and theme change. Wired on cross-asset-correlations, seasonality, heatmap, correlation, day-pnl-calendar, iv-skew, economic-events, insider-clusters, order-flow (correlations-live has its own `inkFor`). **Never name a global after a browser built-in**: the module was first `window.Ink`, which Chromium already defines (the pen-ink API), so `if (window.Ink) return` skipped it and nothing happened, with no error.
- **Risk Gauge** draws `pct / 0.35` of its width (it multiplied by 100 twice: any risk over 0.35% of bankroll filled the bar); markers sit at X/35 of the width; its labels were clipped by `overflow: hidden`; the ends read "0% at risk" / "35% of bankroll".
- The weekly record counts `undated` calls (244 from May 2026) so the scorecard reconciles its 9,024 with `/brain/metrics`' 9,268.
- Cache-bust **v242** (pass 352).

**Pass 351 invariants (2026-11-16, worker pass-332; guarded by `node _test_record.js`, `node _test_feature_parity.js` + honesty section 6q):**
- **The record by day separates TIMING from PICKING** (`recordByDay` in `worker/src/record.js`, served as `/brain/record` `by_day`). Timing = correlation across days of the share it called UP with the share that rose; picking = the within-day correlation of predProb with rising, and hit minus the day's own-mix chance. **Errors are taken across WEEK averages of the daily values**: each call covers the next 5 sessions, so neighbouring days share most of their outcomes; never quote day counts as independent evidence. Days under 20 graded calls are partial. First read (11/16, 118 days, 9,024 calls): 58 days one-sided (>= 90% of calls one way), timing -0.02 (weekly +0.16 on 25 weeks, noise ~+/-0.40), picking +0.007 +/- 0.022, own-mix skill 0.0 +/- 0.5 pts. The brain mostly calls the whole market one way and has neither skill. Day of week is its largest weight (+0.35) but its up-call share is 54-63% on every weekday: do not blame that feature without new evidence.
- **Live inputs = bootstrap inputs** (`_test_feature_parity.js` compares all 22 on 420 random cases). f[18] (VIX) and f[20] (ET time of day) stay 0.5 in the live tick, as the bootstrap leaves them; the short-history fallback starts at < 15 bars (the bootstrap's i >= 14) and uses the rich path's f[1] scale (range * 50). Before pass-332 the live tick filled both, shifting every live call by ~0.03-0.05 logit on inputs training never varied. Remaining known skew: the 3-4 PM capture sees ~80% of the day's volume (f[6]) and a partial day's range; documented, small. If the bootstrap ever gains a real VIX input, set it in BOTH paths and extend the parity test.
- **`/brain/record`'s edge-cache key carries `WORKER_VERSION`**: after the pass-331 deploy the old copy (without chance_rate) was served for up to an hour.
- 244 graded calls from May 2026 have no `dayKey` (logged before pass 226); both the weekly and daily records leave them out and say so (`undated`).
- The sweep harness takes `PRE=<file>`: a script run after the settle and before the screenshot/probe (used to preview a card with a Worker field not deployed yet). Never use it to make a check pass.

**Pass 350 invariants (2026-11-16, worker pass-331; guarded by `node _test_record.js`, `node _test_history_batch.js` + honesty section 6p):**
- **Grade the record against the brain's OWN up/down mix at random, not only against "always up".** `chance_rate = called_up * up_rate + (1 - called_up) * (1 - up_rate)`; `skill = hit_rate - chance_rate` (twice the covariance of "called up" and "rose": the part that comes from choosing WHICH names). Beating "always up" alone can come from calling DOWN more often in a falling market (this autumn: 47.2% of names rose, the brain called UP 57.7%, hit 49.2%, beat always-up in 9 of 23 weeks, but its own mix at random hits 49.6%: beat in 7 of 23 weeks, mean weekly skill -0.7 pts, SE 0.7 = no skill). `record.js` returns per-week `chance_rate`/`skill` and totals `weeks_beat_chance`, `mean_weekly_skill(_se)`; the scorecard computes the same from `called_up`/`up_rate` for older Workers and draws weekly skill bars aligned with the weeks. Chance uses the realized up share, so it is a TEST, never presented as a rule anyone could trade.
- **No hindsight bar anywhere:** the calibration card compared the hit rate with "always calling the majority direction" (max(up, 1-up)); it now shows always-up and, from pass-331's `called_up` in each calibration-log row, the same-mix chance rate.
- **`/brain/history?syms=A,B,...` (worker pass-331)**: up to 40 names a request (`HISTORY_BATCH_MAX`), at most 12 cold Yahoo fetches a request (`HISTORY_BATCH_FETCHES`; names with no copy first); the rest come back in `deferred` (or as their >6 h stale copy, listed in `stale`). Only a complete batch (nothing deferred or stale) is edge-cached, under a sorted-symbol key. Same per-symbol rules as `?sym=` via `historyFor()`: 6 h freshness, KV writes only for UNIVERSE names (pass-305 write-budget guard), 72 h expiry backing serve-stale. `?sym=` is unchanged (404 on a miss).
- **`js/daily-history.js` coalesces `closes()` calls made within 30 ms into one batch request**, re-asks for deferred names (up to 3 rounds, 1.2 s apart, then one by one), and uses the batch only when the reply carries `histories` (an older Worker ignores `syms` and answers with SPY's history: fall back to `?sym=`, six at a time). global-markets and crypto-commodities now read it (31 and 10 requests a load before). Tested end to end through the real Worker handler with stubbed Yahoo/KV/edge cache (`_test_history_batch.js`).
- Cache-bust **v241** (pass 350).

**Pass 349 invariants (2026-11-16, worker pass-329; guarded by `node _test_record.js` + honesty section 6o):**
- **`/brain/record` = the live record by ET week** (`worker/src/record.js`, pure): graded 5-day calls (the `live_resolved` rule: correct/wrong only, UP when predProb >= 0.5) per week with `hit_rate`, `up_rate` (share of those names that rose = what calling UP every time hit), `called_up`, `brier`; edge-cached 1 h (the journal is ~6 MB: never recompute per visitor). A week with fewer than half the median week's calls is `partial` and left out of `weeks_beat_always_up`.
- **Worker pass-330: the journal ARCHIVES past its cap instead of deleting** (it is the brain's graded public record; the brief requires approval to delete history). Over 35,000 + `JOURNAL_TRIM_BATCH` (1,000) calls, `capAndArchive(env, 'journal', ...)` moves the overflow to `archive_journal_<YYYYMM>` (read `/brain/archive?log=journal&month=`); batches keep it to one KV write every couple of weeks (the Worker may be on the free tier's 1,000 writes/day); a failed archive write leaves the journal whole. Nothing is archived yet: ~9,900 calls on 11/16, the cap is ~10 months away. `/brain/record` covers the live journal only; once archiving starts, older weeks live in the archive.
- **The fair bar is calling UP every time** (anyone can follow it in advance). Never report "beat the week's majority direction": that needs hindsight.
- The Edge Scorecard charts it at the card's real width (a scaled 600px SVG shrank labels to ~4px on a phone). First read, 11/16, newest 2,000 calls: the brain called UP on 61% of names, its weekly hit rate tracks the share that rose, and it beat calling UP in 2 of 4 fully graded weeks.
- **Sweep before you claim a page works: `node _sweep/page-sweep.js . out.json [pages]`** (headless Edge, local files on the production origin, real Worker data, /track blocked; header lists the env switches and probes in `_sweep/probes/`). Baseline 11/16: 0 clipped at 390px and 1,280px, 0 uncaught errors, 0 runaway charts on 427 pages. Never run sweeps in Brandon's Chrome (it froze twice).
- **A fill-parent Chart.js chart (responsive + `maintainAspectRatio: false`) must sit in a fixed-height `position: relative` box** (`.chart-container` or an explicit height). In an auto-height card it grows without limit: the sweep measured 86 canvases growing (Brain Hub, Ticker, auto-paper, paper-trade, Learn, breadth-pro, order-flow, model-trainer...; 9,000-62,000px within seconds; a chart starts growing only once its data arrives, so each slower sweep found more). All 138 canvases on 98 fill-parent pages are now boxed (52 preventively) and burned seconds of CPU (auto-paper 4.7 s -> 0.3 s after the fix). They are wrapped in `<div data-fix="pass349" style="position:relative;height:Npx;">` (N = the canvas's old height attribute). Guard: `node _test_chart_boxes.js` fails on any new unboxed canvas on a fill-parent page (`_sweep/stable-canvases.json` lists any canvas measured stable that the static check cannot confirm; empty on 11/16 because every one is boxed). The sweep probe measures twice, 2 s apart, because some charts only start growing once their data arrives. Brain Hub's runaway chart is the likely cause of the frozen tab on 11/16.
- **The TA warm-up batches bars:** `DataProvider` coalesces `/brain/bars` requests made within 50 ms into one call (40 symbols a request); conviction-board, confluence-scanner and comparison went from 20 Worker calls a load to 1. Pages that still fan out per symbol (global-markets 31 x `/brain/history`, insider-congress-flow 25 x `/brain/insider`, cross-asset-correlations 20) use single-symbol routes; a batched route would need a Worker change.
- **Dark-theme `--text-muted` is #7b8aa0** (was #64748b: ~3.1:1 on cards, 2.6:1 on raised tiles; now 4.2-5.5:1). `a:not([class])` takes `--accent` (unstyled links were the browser's #0000ee, ~1.9:1). The light theme keeps its own tokens.
- **System Status "Daily captures"**: the brain logs one call per name per session (82 on 11/16); a short day is a gap in the graded public record.
- swa-tracker printed "0/undefined" and "Need NaN more" (SWA.stats() omitted minSnapshots before the first snapshot) and promised snapshots that never come while the Worker is the brain (this browser does not train then). Found by a whole-site content sweep (427 pages: visible undefined/NaN/[object Object]/Infinity/stuck Loading); it was the only real defect.

**Pass 348 invariants (2026-11-16, worker pass-328; guarded by honesty section 6n + the banner checks in section 3):**
- **The brain's whole live record is public.** `/brain/journal?offset=&n=2000&lite=1` pages the full journal oldest first (`next`, `total`; lite drops the 22 features; cached 5 min); before this only the newest 2,000 of ~9,800 calls were readable, so the published hit rate could not be checked. Graded 5-day calls now keep `exitPx5` + `exitTs5` (~45 bytes; the journal at its 35,000 cap stays near 22 MB, under KV's 25 MiB value limit; measured 590 bytes/entry on 11/16). The Edge Scorecard's "Download every graded call (CSV)" pages it and applies the same rule as `live_resolved` (mid = correct/wrong; flat and pending left out).
- **Phone and laptop layout is swept by machine, not by eye.** A headless-Edge harness (390px mobile emulation, local html/css/js served on the production origin, real Worker data, /track blocked) checked all 427 pages at 390px and 1,280px: 33 phone pages and 4 laptop pages (broker-prep, how-to-make-money, dark-pool-pro, sector-flow) had content past the screen edge, plus the nav on every page; both widths now measure 0 clipped, 0 uncaught errors. Body `overflow-x: hidden` hides this class of bug: nothing scrolls, the content is just cut off and untappable. Fixed patterns: table-style grid rows scroll inside their own card at <= 600px (like the site's tables); tile grids drop to two `minmax(0, 1fr)` columns; tab rows wrap; inputs with an inline px width get `max-width: calc(100vw - 72px)`; long inline code breaks.
- **The nav's tool row has its own right-aligned row at every width and nothing in it wraps.** It never fit beside the menu: at 1,024-1,440px it ran past the right edge (Subscribe and the tools clipped off-screen on laptops) and its pills wrapped to 129px inside a 64px bar; even 1,920px needs ~2,160px for logo + menu (~916px) + tools (~960px). Below 1,100px the shortcut button and the FREE BETA badge hide and the row may wrap; on a phone (<= 600px) the nav is three short rows (brand + hub + status, tools + Subscribe, search) and scrolls away instead of pinning.
- **The account pill lives in the nav's tool row** (`js/auth.js`, before Subscribe; "Log in" on narrow screens). It floated fixed at the top right over the ticker tape's last quotes.
- **On a phone the brain-status bar sits above the tab bar** (`bottom: 66px`, one line, metrics and the Proof link hidden; `body.has-bsb` pads the page while it shows). It used to cover the 66px tab bar (Plan / Movers / Plays / Ticker / AI) completely on every page.
- **A page joins the sample banner map only while its numbers ARE simulated.** live-watcher, algo-signals, breadth-pro, risk-radar, candlestick-scanner (real since passes 280-283) and insider-congress-flow (real SEC Form-4 since pass 343) were still stamped "simulated for layout" over real numbers. breadth-pro's tile said "NYSE A/D Line" for the ~35 tracked names. The insider page cites the academic insider-buying result next to the desk's own unconfirmed forward test.
- Cache-bust **v240** (pass 348; v241 from pass 350).

**Pass 347 invariants (2026-11-16; guarded by honesty section 6m + `node _test_learn_seed.js`):**
- **The snapshot chain starts from ANY weekday run before 17:00 ET** (11/16: GitHub's only weekday run before 2 PM came at 5:10 ET and no other cron fired, so the 6:00 window never opened). System Status now watches the weekly retrain, the nightly bar finalizer and the calibration history.
- **learn.js purges the synthetic seed once** (240 Math.random 't_seed_' trades rigged toward "good" setups; Brandon's own browser held 240 seeded and 0 real on 11/16, so every Learn weight and per-setup win rate in his browser was fit to invented outcomes). The seeding function is deleted. When a fabricated generator is disabled, also remove what it already wrote to visitors' storage.
- **H3 (FINRA abnormal short volume) FAILED as registered and pointed the other way** (-0.46%/wk, t -2.02). It is NOT claimed. H3b (the reverse) is registered for out-of-sample weeks only (from 2026-11-20, verdict at 26 weeks): `_short_volume_oos.js` + `.github/workflows/short-volume-oos.yml` recompute it weekly from public FINRA and price data into `data/research/short-volume-oos.json` (cache `finra-short-ratios.json`), shown on the Edge Scorecard as "running". Validated on past weeks: +0.31%/wk, t 1.11 on a Friday grid (the in-sample t 2 was fragile). Never move FIRST_WEEK or change the construction.
- **Brain Hub (the Brain menu's main entry) leads with the desk's 24/7 brain** (state, live record, today's slope, last retrain); its browser-local panels are labeled local.

**Pass 346 invariants (2026-11-16, worker pass-327; guarded by honesty section 6l + `node _test_earnings_edgar.js`):**
- **Two more free ideas were pre-registered and FAILED** (`_research/PREREG-2026-11-16-relative-brain.md`, committed before the data; results in `_research/RESULT-2026-11-16-relative-brain.md`): one-week reversal on a market-relative target (99 large caps, 49 weeks: +0.35%/wk, t 0.52, negative after costs) and drift after the earnings-day move (393 reports, 38 weeks: -0.57%, t -0.52). Nine ideas tested, none beats drift. Do not re-test them; the next honest step is different data.
- **The Edge Scorecard explains NO PLAY** (section 3: today's calibration slope vs the 0.2 bar, the live record, the slope by day) and **lists every tested idea with its result** (section 4). A failed idea stays on the list.
- **Worker pass-327 logs the daily live-calibration fit** (`live_calibration_log_v1`, one row per ET day, capped 500: a, b, n, up_rate, hit_rate, informative) and serves it read-only at `/brain/calibration-log`. History starts at the deploy.
- **No personal contact in the Worker source** (the repo is public): the SEC User-Agent comes from the Worker secret `SEC_UA` via `secUA(env)`. Brandon sets it with `wrangler secret put SEC_UA` BEFORE deploying pass-327; without it SEC may answer 403 and EDGAR callers fall back. A privacy guard plugin now refuses Bash commands that read files holding his address: use Grep/Read/Edit.

**Pass 345 invariants (2026-11-13; guarded by `node _test_dead_keys.js` + `node _test_daily_history.js`):**
- **Daily history for analysis comes from `js/daily-history.js`** (`DailyHistory.closes(sym)`: a year of real closes from the Worker's /brain/history, keyed by ET date; `align(a, b)` on common dates; `returns`; `pearson` (null under 10 points)). `DataProvider.getHistorical` is Finnhub's PAID candle endpoint: never the only source for a page. cross-asset-correlations, pair-trades and news-reactions moved; multi-backtest (needs highs/lows over a custom range) says so when no bars load instead of "lower min-score".
- **Correlate RETURNS aligned by DATE**, never price levels (pair-trades did) and never by array position (crypto trades 7 days, equities 5).
- **A post-event reaction is measured from real closes after the event** (news-reactions: base = last close before the headline, 1d = first close after, 1w = fifth; unfinished sessions wait). Never "move to the current price" labeled 1h/1d.
- **A page whose data source changes bumps its localStorage RESULT cache** (earnings-playbook v3, news-reactions v2, cross-asset-correlations v2), or visitors keep seeing the old answer after the fix ships; pages analyze on load when nothing fresh is cached.

**Pass 344 invariants (2026-11-13, worker pass-326; whole-site CONTENT sweep: 427 pages, visible text read after load for "need a key", "Loading…", undefined/NaN, dash-only panels and contradictions; guarded by honesty section 6k + `node _test_earnings_edgar.js`):**
- **Never edge-cache an EMPTY answer either** (worker pass-326, /brain/earnings-history): pass-324 cached Finnhub's empty NVDA answer for 12 h, so the playbook kept saying "no history" after pass-325 added EDGAR. The page asks under `?src=edgar&symbol=` (a key the old empty entry never had).
- **"After-hours" means a real extended-hours trade** (`/brain/premarket`, Yahoo includePrePost), never the delayed quote's regular-session change. after-hours-scanner, earnings-preview: keyless (Worker earnings, news, recommendations, fundamentals, quote).
- **Indicators come from real bars, never from this browser's tick buffer or a formula.** technical-analysis printed "RSI" = 50 + 2 x change% whenever it had no ticks (every fresh visit) and fired oversold/overbought from it; global-markets and crypto-commodities read RSI/MACD/ADX/ATR from an empty tick buffer. Daily Wilder RSI(14) / MACD come from `/brain/bars` (40 sessions) or `/brain/history` (1y closes). `js/ta.js` is intraday and only warms up from paid Finnhub candles: do not present its output as daily TA.
- **A missing day range stays missing** (never +/-1% around prevClose); `worker-quotes.js` now carries the feed's real dayHigh/dayLow.
- **Keyless visitors have provider 'mock'**: a filter like `usingMock || q.fresh` lets the months-old seeds through. Filter on priceSource (not 'stale-seed'/'mock'/'demo-sim') instead.
- **No static LIVE badge on delayed data** (10 pages relabeled DELAYED ~15 MIN; crypto says BTC/ETH REAL-TIME; options chains say REAL CHAIN + the delay).
- model.js `FEATURES` is a list of name STRINGS (brain-evolution printed `f.name` = undefined for all 22). model-compare: only models that produce a number vote.
- Brain pages lead with the Worker's state (`workerBrainStatus()`); a browser-local score is labeled local (brain-mobile).
- **The snapshot chain starts from 6:00 ET on weekdays** (was 8:30): on 11/13 GitHub started one morning kick (7:38 ET), the chain refused to continue before 8:30, and nothing else fired until 14:35 ET. The acceptance check still counts the 8:30-17:00 slots.
- **No page reads `bpleone_train_v1`** (nothing writes it; 28 pages showed 0% / "F" / empty forever). The browser model's graded calls come from `js/train-rows.js` (`TrainRows.load()`: the prediction journal's 5-day calls + resolved findings; skips flat/unresolved/duplicate/continuous/historical/test rows; `pnl` = the real % move in the called direction), graded with `TrainRows.grade()` against drift, "too few to grade" under 20 calls. Guard: `node _test_train_rows.js`. Before wiring any localStorage key, check that something WRITES it: `node _test_dead_keys.js` fails on any key a page reads that nothing writes (it also caught brain-proof reading `bpleone_acc_log_v1` instead of the learner's `bpleone_rolling_acc_v1`, and Day-Trader PRO's never-written `bpleone_session_pnl_v1`; its session P&L now reads the trade journal).
- **Never size up on model confidence** (trade-sizing-advisor's 85%+ = 1.25x is gone): the live conviction ranking was inverted (pass 333).
- Cache-bust **v239** (pass 344).
- **brain-proof writes nothing into the real journal** (its "inject test prediction" / "force-resolve" tools were removed: a made-up AAPL call, and early grading of real entries trained on the spot). Market timestamps print in ET with the zone named.

**Pass 343 invariants (2026-11-13, worker pass-324 adds `/brain/earnings-history`; guarded by honesty section 6j + `node _test_earnings_reaction.js`):**
- **A page must not stop at "Finnhub key required" when the Worker serves the data keyless.** Rewired: earnings-tonight, tomorrow-playbook, pre-market (/brain/earnings, /brain/news), pre-market-scanner (/brain/news?symbol=), insider-congress-flow (/brain/insider), earnings-playbook (/brain/earnings-history + /brain/history). Replay needs intraday bars, which no free source has: it says so (Finnhub's candle endpoint is paid).
- **Past earnings reactions are measured at the REAL report date** (/brain/earnings-history, worker pass-325: SEC EDGAR 8-K Item 2.02 filings first, years of dates with the release time (>=16:00 ET amc, <9:30 bmo, else dmh; one per quarter), `worker/src/earnings.js`, test `_test_earnings_edgar.js`; Finnhub's calendar only as the fallback because its free tier reaches back ~1 month), close to close on 1y of /brain/history closes: amc = next close vs report-day close; bmo or dmh = report-day close vs prior close; unstated = next vs prior. The SEC ticker->CIK map is fetched with SEC_UA and cached 7 days in KV (`sec_tickers_v1`). Finnhub /stock/earnings `period` is the fiscal quarter END, never a report date.
- **An ATR estimate is never "implied" or "IV"** (earnings-tonight, tomorrow-playbook label it "Est. move (ATR)"); the implied move is the CBOE straddle (earnings-playbook).
- **Insider buy/sell = open-market codes P/S only, everywhere** (insider-congress-flow `sideOf`; its cache is v2 and confluence-scanner reads only v2).
- **No visible copy names Brandon** (internal notes had leaked into page text and a form placeholder); crypto.html lists only crypto-exposed names with the real source (Coinbase).

**Pass 342 invariants (2026-11-13, worker pass-324 — Brandon's screenshots "A LOT OF THESE ARE BROKEN"; do NOT regress; guarded by honesty test section 6i):**
- **One description of the brain's state: the Worker's.** `workerBrainStatus()` in app.js (liveness /brain/health, verdict /brain/metrics with today.html's "no edge" rule, NO PLAY /brain/picks) feeds the status bar AND the home brain card. The bar used to print the BROWSER-LOCAL coach, so one page said "Brain is HEALTHY — trade with conviction · 100/100" and the next "BRAIN IS DEGRADED · 55/100". brain-coach.js headlines are now scoped "(this browser only)". Never "trade with conviction" anywhere.
- **NO PLAY means no read, everywhere.** On NO PLAY days the live calibration maps every name to one constant (44.8% on 11/13), so a per-name probability, a "BEARISH regime", a confluence vote or a TA bonus computed from it is an artifact. Alpha Scanner, Confluence, Horizons, Broadcast, Options Lab, Live Watcher, SPY Radar, Brain Coach and Algo Signals all detect it (reason "no play…" or one distinct predProb) and show "no read / NO CALL". The Worker now says so at the source: `/brain/predict` returns the live-calibrated `predProb` + `no_play` (the old bootstrap-Platt number, SPY 80%, is `predProbModel`), `/brain/signals` returns `regime: 'no-read'` + `no_play`. Options Lab built a BULLISH call spread from that 80%.
- **Pair every hit rate with its own baseline and sample.** Broadcast paired the brain's 47.5% with the confluence leg's 55.2% drift and n=414 (the brain's own: 49.2%, n=3,509): use `conf.brain` (hit_rate, drift_null_rate, n).
- **Insider counts are open-market only** (insider-live, Smart Money dashboard, smart-money.html): all 24 "buys" on 11/13 were exercises/grants; tiles name the filing window, not "(24h)".
- **13F cycle = latest quarter end (qeISO), never a hardcoded date** (the dashboard said 10/12 "this cycle" vs the home page's correct 1/12).
- **Keyless visitors get the Worker feed** (smart-money.html insiders via /brain/insider, dashboard headlines via /brain/news) instead of "Finnhub key required".
- The data pill re-renders on `bpleone:quotes` in the DataProvider path (it sat on its first-paint label for up to 8 s over a full ticker).

**Pass 341 invariants (2026-11-11, worker pass-323 — do NOT regress; guarded by `node _test_econ_worker.js`):**
- **`/brain/econ` never serves a week that does not cover today.** Sources in order: ForexFactory live (x2; it rejects Cloudflare egress most of the time), then the desk calendar file the econ-calendar Action commits (`ECON_DESK_FILE`, served by GitHub Pages), then the KV last-good copy ONLY while it covers today (`econCovers`, 36 h slack). Otherwise `ok: false` with `out_of_date: {first, last}`. The response names its `source`. Pure helpers live in `worker/src/econ.js`.
- **A missing transcript is a 404** (`notFound`), not a 502 (the pass-305 rule).
- **Whole-site smoke sweep (11/11): 427 pages loaded with an error hook injected before any page script; 5 broke on load.** dark-pool + dark-pool-pro prefilled 20-30 prints through an unguarded `appendPrint(generatePrint())` (generatePrint returns null by design): appendPrint now ignores null and the stream says why it is empty. execution, portfolio-builder, position-sizing and vol-cone called charts.js helpers without loading charts.js. model-what-if declared `const FEATURES`, colliding with model.js (SyntaxError, page dead); its fallback paired 22 invented names with the model's weights by position and counted the intercept twice; its "save as training row" wrote hand-labeled scenarios into `bpleone_train_v1` (29 stats pages read it): now the model's real features and its own predict(), no save. potd-backtest logged picks from seed prices and NaN levels (dayHigh - dayLow undefined) that crashed its table. **Guards:** `node _test_global_clashes.js` (top-level const/let/class collisions between a page's inline scripts and every js file it loads, including live.js's 78 lazy modules) + honesty checks. The nav pill's first paint is LOADING, never MOCK outside demo mode.
- Deploy order: Brandon deploys the Worker (`wrangler deploy`), THEN the site push carries `EXPECTED_WORKER_VERSION = 'pass-323'`; pages already tolerate the old Worker (EconFeed refuses its stale week).

**Pass 340 invariants (2026-11-11, data sources a US browser can read — do NOT regress; guarded by `node _test_live_sources.js` + honesty test section 6h):**
- **Test every external data host from a US network before wiring it.** Checked from Brandon's machine 11/11: Binance futures AND spot answer HTTP 451 ("restricted location"); Bybit 403 (CloudFront geo-block); Stooq sends no CORS headers; OKX, Deribit, Kraken Futures, Hyperliquid and dYdX answer with CORS. A free Finnhub key gets 403 on `/calendar/economic`, `/stock/social-sentiment` and `/news-sentiment` (premium); 200 on earnings calendar, company-news, insider transactions/sentiment, stock/earnings, profile2, metric.
- **Crypto derivatives come from OKX via `js/okx-perps.js`** (crypto-derivatives, crypto-basis). Funding annualizes at the contract's own interval (`nextFundingTime - fundingTime`), never an assumed 8 h. No long/short ratio (OKX's endpoint has no CORS header). Pollers are visibility-gated with a 30 s floor.
- **Economic calendar pages read `js/econ-feed.js`**: the same-origin `data/econ-calendar-thisweek.json` (committed daily by the econ-calendar Action) first, then the Worker's `/brain/econ`, and a feed is used ONLY if it covers today. The Worker's copy sat on the week of 10/18 into November (ForexFactory blocks Worker fetches), and SPY Radar called the calendar risk "behind you" during a PPI week. An empty event list from an out-of-date feed must never read as an all-clear.
- **A seed is not a quote.** live.js seeds are months-old hardcoded numbers; the nav ticker and `data-live` bindings show "—" for `stale-seed`/`mock` until a real feed prices the symbol (`demo-sim` stays allowed on SAMPLE pages).
- **Premium Finnhub endpoints are parked on refusal** (sentiment.js: 401/403 parks the endpoint 7 days in `bpleone_fh_premium_v1`; batches run one symbol at a time, 1.1 s apart).
- **walk-forward-backtest and historical-trainer are retired** (notice pages): they read Stooq and, had they run, graded against a 50% coin flip / overwrote the 5-day model with a next-day one. The honest walk-forward test is the Worker's (proof.html); browser pre-training is historical-bootstrap.

**Pass 339 invariants (2026-11-11, browser trainers' history sources — do NOT regress; guarded by `node _test_history_sources.js` + honesty test section 6g):**
- **No browser module fetches Stooq.** The bootstrap's history comes from, in order: Finnhub `/stock/candle` only for a key whose first call succeeded (401/403 parks it 7 days in `bpleone_fh_candle_v1`; 429 stops the run), the Worker's `/brain/bars` for every other equity in ONE request (~40 finished sessions; today's bar is dropped unless `fin=1`), and Coinbase daily candles for BTC/ETH (today's UTC candle dropped). A missing OHLC field drops the bar; it is never filled from another field.
- **Every candle call on a page shares one 1.1 s pace** (`fetchFinnhubHistorical` in historical-bootstrap.js; auto-trainer.js calls it through `HistoricalBootstrap.fetchCandles`). Before this, a free key cost ~48 refused candle calls per run (96 in a minute when two trainers met), on the same 60-a-minute budget the quote feed uses.
- **The auto-trainer needs 60+ sessions, so without candle access it makes no request** and returns `{ skipped: 'no-history-source' }`. Its trigger now fires when live.js lazy-loads it (the old DOMContentLoaded listener never fired), and its lock is released in a finally.
- **The trainers never overlap:** the bootstrap skips while `_autoTrainerRunning` (even when forced) and the auto-trainer skips while `_historicalTrainerRunning`. **WeeklyRefresh respects the pass-199 Worker-authoritative gate** (it calls `run({ force: true })`, which bypasses the gate, so the check lives in `WeeklyRefresh.check`).
- train-now.html reports what each step did: zero rows is a failure, a skip says why, never a blanket "completed".

**Pass 338 invariants (2026-11-11, live-data honesty — do NOT regress; guarded by `node _test_data_provider.js` + honesty test section 6f):**
- **The browser Stooq poll is retired.** A browser can never read Stooq (no CORS headers: "Failed to fetch" from options.bpleone.com, checked live), so `data-provider.js` fired ~30 failed requests a minute per tab and never landed a price; `stale-refresh.js` did the same per stale symbol. The zero-key data layer is the worker feed (`js/worker-quotes.js`, Yahoo via the Worker, delayed ~15 min, real prevClose) plus Coinbase for crypto. `stooqPollOnce` stays as an exported no-op. The browser trainers' Stooq daily history was the same dead path; pass 339 retired it.
- **Finnhub REST is paced.** `bootstrapFinnhub` needs a key, skips symbols the worker already priced (`priceSource === 'worker-yahoo'` with a prevClose), waits 4 s for the worker, paces at 1.1 s a call, stops 10 min on a 429 and re-runs at most every 10 min. It used to fire ~75 calls in parallel per connect (111 of 149 came back 429 in Brandon's browser) and fired unauthenticated for keyless visitors who clicked Refresh.
- **LIVE means streaming.** The nav pill counts `liveShare()` (real-time source within 2 min vs any real price; `demo-sim` is never real): LIVE only at >= 90% streaming, "LIVE n/m · PROVIDER" when partial, DELAYED otherwise. A page without `data-provider.js` has no live feed and never reports a saved provider as connected. Equities from the worker feed are always "delayed ~15 min", never "live" (home card, connect-live-data, brain-health, about, start-here).

**Pass 337 invariants (2026-11-11 — do NOT regress; guarded by `node _test_audit_honesty.js` section 6e):**
- **The snapshot job chains itself.** GitHub's scheduler started `snapshots.yml` about 5 times a day for weeks, at random minutes, whatever the cron asked. Each run now publishes, paces itself to ~15 min, and starts its successor with `gh workflow run` on the job's own `GITHUB_TOKEN` (workflow_dispatch is the one event that token may trigger; needs `permissions: actions: write`). The chain runs on weekdays 8:30-17:00 ET; the run after 17:00 makes the closing pass and stops. Crons only (re)start it: morning kicks at off-peak minutes and a pass every two hours. Off switch: repository variable `SNAPSHOT_CHAIN=off`. `concurrency` keeps at most one running + one pending, so there is never more than one chain.
- **Judge scheduled jobs by what ran, never by a configured flag.** `_acceptance.js` and `system-status.html` count non-cancelled `schedule` + `workflow_dispatch` runs against the weekday 8:30-17:00 ET quarter-hours (`deskSlots`, 34 a weekday). On 11/5-11/11 a "configured: true" flag passed while GitHub rejected the Worker's stored token (401) and nothing ran.
- **The Worker's dispatch (pass-320/322) is now an optional backup.** Its `GH_DISPATCH_TOKEN` secret holds a 15-character value that is not a GitHub token, so each due minute logs a 401; delete or replace the secret to silence it. Never create or handle that token from a session: Brandon sets it.
- **Never put scheduled crons on :00/:30.** GitHub delays and drops those most (brain-health moved to `13,43`).

**Pass 336 invariants (2026-11-05, worker pass-321 — do NOT regress; guarded by `node _test_snapshot_dispatch.js`):**
- **The Worker can start the snapshot job (backup since pass 337).** GitHub ran `snapshots.yml` on its schedule ~5 times a day instead of ~48. The minute tick calls GitHub's `workflow_dispatch` API (`worker/src/snapshots.js`): every 15 min on weekdays 9:00-16:15 ET, hourly otherwise (46 a weekday, 24 a weekend day). 16:30/16:45 are skipped (radar ledger + bar finalizer own that budget). The job stays the only publisher of `data/snap/*.json`; GitHub's schedule stays as a backup.
- **Never add a second cron trigger that overlaps `* * * * *`.** Cloudflare invokes the Worker ONCE per minute, as the minute trigger, so the overlapping one never fires (pass-320's `*/15` trigger: observed dead with `wrangler tail` 11/5). Per-minute work keys on `event.scheduledTime`.
- **`maybeDispatchSnapshots` is awaited FIRST in `scheduled()` and never throws** (whole body in try/catch, 5 s fetch timeout): its one fetch takes the first subrequest slot, and an exception there would otherwise stop the brain's minute.
- **The token is the Worker secret `GH_DISPATCH_TOKEN`** (fine-grained, this repo only, Actions read/write). Set with `wrangler secret put`; never in a file, URL or log. Without it the due minutes log a skip. `/brain/health` exposes only `snapshot_dispatch.configured` (a boolean).
- **brain-health.yml stays on GitHub's schedule on purpose:** it monitors the Worker, so a check the Worker triggered would stop exactly when the Worker fails.
- Counting job runs (system-status, `_acceptance.js`): for snapshots.yml, count `schedule` + `workflow_dispatch`.

**Pass 335 invariants (audit 2026-11-03, worker pass-318 — do NOT regress; guarded by `node _test_audit_honesty.js` + `node _test_grading.js`):**
- **No generated value may reach a signal, alert, notification, plan or training feature.** Insider-cache readers (brain-loop, confluence-scanner) keep only entries with `real === true`; sample option chains never feed Learn/Alerts/Discord; alerts evaluate only real values (getQ null rule) and RSI is Wilder RSI(14) on `/brain/bars`; trade-coach ATR is ATR(14) from bars (fallback labeled); earnings-playbook's implied move is the CBOE ATM straddle, and a missing calendar shows an empty state, never invented dates; notification tests say TEST and carry no ticker or score; move notifications rank only real-feed quotes.
- **Never print a hit rate, win rate or "edge" that this desk has not measured** (setup-library's 21 invented stat blocks were removed). Index labels (all-tools, jump-to, command palette) must say SAMPLE/demo for sample pages.
- **The sample banner loads at DOMContentLoaded** (`live.js`), not in the 5-second lazy batch. Keep it there.
- **`system-status.html`** is the backend freshness page (worker, snapshots, calibration, ledgers, batch files, GitHub Actions expected-vs-actual runs). Its `EXPECTED_WORKER_VERSION` must equal `WORKER_VERSION` (the test checks). Daily jobs write `data/meta/<name>.json` sidecars via `_write_meta.js`.
- **Ledgers (worker pass-318):** capped logs ARCHIVE instead of dropping (`capAndArchive` -> `archive_<log>_<YYYYMM>`, read `/brain/archive`); new flow/confluence captures are SEALED (sha256 over capture fields + previous hash; verify `/brain/ledger-verify`); outcome fields stay outside the seal. `/brain/flow-score` uses the shared overlap correction (`worker/src/grading.js`) and discloses `window`, `retention`, `horizon`. Exits are the quote at the first resolving tick (>= 7 calendar days); the realized horizon is published, not assumed.
- **`node --check` does not catch every syntax error in the worker ES modules.** The honesty test strict-parses `worker/src/*.js`; run it before any worker deploy.
- **Pick pages that rank with the browser model** (trade-of-the-day, brain-bet, conviction-stack, morning-brief) load `js/no-play-gate.js`: when `/brain/picks` reports NO PLAY they lead with "No qualifying setups today" and dim their own output as raw, not a pick. Any new pick-style page must load it too.
- **A push to main does NOT deploy the Worker (checked 11/16, run 43951493435).** `deploy-worker.yml` runs on `worker/**` but finds no `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` repo secrets, prints "Skipping worker deploy" and still reports SUCCESS. Brandon deploys with `npx wrangler deploy`; after a Worker change, confirm `worker_version` on `/brain/health`, never the green job. If those secrets are ever added, a merge that touches `worker/` becomes a production Worker deploy.

**Pass 334 invariants (worker pass-317, the radar call ledger — do NOT regress):**
- **Every radar call is logged, then graded.** `maybeRadarLog` (cron, weekdays from 16:20 ET, `RADAR_BATCH` = 5 names per tick, each name tried at most 3 times a day, isolate-level done flag) appends one record per name per session to KV `radar_log_v1` (capped at `RADAR_MAX_RECORDS`); `radar_state_v1` tracks the day. Pure logic lives in `worker/src/radar.js` (`RADAR_SET`: SPY first, because SPY's bar decides whether the day was a session; then QQQ, SMH, SOXX, XLK, 14 semis, 7 mega-cap tech). Tests: `node _test_radar_log.js`.
- **The ledger logs what the page DISPLAYS.** Labels come from `labelDisplayedSignals` (the cross-sectional rank labels + the NO PLAY override), shared with `/brain/signals`. Never log the stored scanner label: it differs from what visitors see.
- **Grading rules:** leans are graded at 5 sessions against the drift null with the overlap correction (same-sym, same-direction calls within 9 calendar days are one observation; no verdict before 20 independent calls); range calls against a FAIR straddle's ~57.5% containment, never against 50% or 68%; the implied move is the options market's forecast, never the desk's skill. `GET /brain/radar-log?sym=&n=` is read-only (KV read cached 60s, response 300s).
- **Deploy note:** the live worker (pass-317) was deployed from branch `radar-ledger-2026-10-19` on 10/19/26, which was not pushed (site pushes wait for Brandon). Merge that branch before deploying the worker from `main`, or the deploy rolls the ledger back to pass-316.

**Pass 333 invariants (worker pass-315 — do NOT regress):**
- **Broadcast confidence is LIVE-calibrated.** The worker refits `live_calibration_v1` once per ET day on the model's own last 3,000 resolved 5-day calls (pre-calibration score = predProbRaw + current symBias; label = price rose). Scanner/picks use `applyLiveCalibration` (a clamped to [0, 1.5] — never inverts, never amplifies). The JOURNAL and the confluence snapshot keep the MODEL's own probability (`predProbModel` on signals) so grading and the next fit measure the model, not the calibration.
- **NO PLAY gate:** when the fit slope a ≤ 0.2 (uninformative), /brain/picks returns pick_of_day/best_long null, alpha [] and a `no_play` object with the fit; pick pages must explain it, never show a blank or a coin flip as a pick. The Discord digest skips posting.
- **Never pick by raw conviction again without checking the conviction-band record.** On 8/18–9/16 live data the ranking was inverted (40–80% conviction hit ~37–38% vs ~45–49% below 40%).
- **/brain/signals cross-sectional ranks use MID-RANK for ties** (all-equal probabilities rank 0.5, never 0), and in NO PLAY every name is HOLD with the reason. Ranking noise or ties into BUY/SELL is the failure this prevents.
- **BROADCAST_EXCLUDE** (VIX, VXX, UVXY, FX, rates, country funds, commodities) limits picks to optionable single stocks + index/sector ETFs; those symbols still TRAIN as regime context.
- **UNIVERSE includes the traded book names** (CRDO, MRVL, COHR, BE, OKTA, ATI, DRAM). Any name with < 14 bars auto-backfills 40 real Yahoo daily bars (≤ 2 per tick).

**Pass 306/316 invariants (state-of-project deep audit — do NOT regress these):**
- **NO RVOL before 10:00 ET.** Yahoo's pre-open "volume" is the PRIOR session's full-day total; projecting it fabricated 5–12× "unusual volume" + fake BUY/SELL reasons in /brain/picks every morning. `computeSignal` requires `etHour() >= 10` (≥30 min of real session) before projecting. Pre-open, rvol stays null and volume-based signals stay quiet.
- **Today's day-bar is only created at/after the RTH open** (`etHour() >= 9.5` gate in the tick's new-day branch). Pre-open Yahoo still reports yesterday's dayOpen/High/Low — creating the bar earlier stamps yesterday's OHLC on today's dayKey and corrupts range/ATR training features on gap days. (Training data before 2026-08-10 has known gap-day contamination from this.)
- **Significance requires OVERLAP CORRECTION.** Daily calls on 5-day forward windows are NOT independent — `score()` in /brain/confluence-score clusters same-(sym,dir) calls within 9 calendar days into `effective_n` and scales z by sqrt(n_eff/n); `beats_drift_95` gates on the corrected z AND n_eff ≥ 5. The historical z=+2.94 insider print was a false positive from this exact bug (n=230 was ~25–45 effective). NEVER quote raw n as evidence; edge-scorecard.html shows "independent obs" + a public methodology-correction note — keep both.
- **`/track/stats` feedback + recent are ADMIN-ONLY** (feedback carries user emails; recent exposes per-visitor behavior). Aggregate counters stay public.
- **NEVER edge-cache an upstream FAILURE (pass 308).** Every feed endpoint (`/brain/econ`, earnings, news, halts, premarket, insider*, recommendations, profile, fundamentals, options-*) gates `cache.put` on a verified-good response; failures get `max-age=60` and NO cache write. The unconditional pattern pinned an empty econ calendar for a full hour during CPI week. When adding a feed endpoint, copy the `good`-gated pattern, not the old one.
- **Finnhub earnings must be fetched in ≤7-day chunks (pass 308).** The upstream returns date-DESCENDING capped at 1500 rows — a 14-day single call silently drops TODAY'S reporters on busy weeks (measured: 44 rows). The `/brain/earnings` handler chunks (loop is `d0 <= days`, range inclusive), merges, dedupes by symbol|date, sorts ascending.
- **Picks staleness is per-signal, not per-envelope (passes 307/318).** `/brain/picks` `updatedAt`/`ageSec` stay fresh even when every signal is the prior session's (cron rewrites the SIGNALS wrapper across weekends/pre-open). Clients must read each pick's `stale_scan`/`as_of` (pick-of-day, proof, broadcast do) — never infer freshness from the envelope alone.
- **Narrative rule:** the insider edge didn't "regress" — it was a caught false positive. All pitches/posts use that framing (see `_md-pitch-package.md` 8/10 update, `_no-edge-story-draft.md`).
- **Strategic state (8/10):** ~9 external pageviews total. Audit moratorium recommended until real readership; the next unit of work should be distribution (the no-edge story draft), not another audit pass.

**Pass 305 invariants (the live-data errors Brandon reported — do NOT regress these):**
- **The INITIAL price poll must NOT be visibility-gated.** `worker-quotes.js start()` runs `pollOnce()/pollQuotes()` UNCONDITIONALLY on first load; only the recurring `setInterval(pollCycle)` skips while `document.hidden` (that's the pass-296 scale win). If you ever route the first fetch through `pollCycle()` again, background-tab / prerender loads sit on stale SEED prices showing "MODE: MOCK" until focused.
- **NEVER hardcode a `?v=` version in a dynamic script loader.** Every `document.createElement('script')` loader must derive its cache-bust from its OWN host script's `?v=` (see `live.js` `_lvEager` + `LV`, and `app.js` `CACHE_BUST`). A hardcoded `?v=vNNN` freezes that lazily-loaded file at a cached copy so deployed fixes never reach returning users — this bug class has now bitten TWICE (pass-270 app.js, pass-305 live.js eager loader). Grep `\?v=v[0-9]` in js/ before shipping; the only match should be comments.
- **The data-mode banner must recognize the WORKER feed as live.** `DataModeBanner` treats `window.BPLEONE_DATA_MODE==='live'` (or a real `worker-yahoo`/`finnhub`/`coinbase` quote in QUOTES) as live — NOT just a Finnhub key / DataProvider WS. It re-paints on `bpleone:quotes`/`bpleone:data-mode`. Otherwise it falsely says "No live feed connected / MODE: MOCK" while real delayed prices are on the page. Recognizing the worker feed keeps the honest "equities DELAYED ~15min / crypto LIVE" wording, never a false MOCK.
- **New pages:** `horizons.html` (multi-horizon: daily/weekly/few-weeks/month/few-months/within-a-year; only the 5-day Weekly card is a graded MODEL call, the rest are honest TREND reads off `/brain/history`), `broadcast.html` (honest X/Twitter composer — daily + long-term + multi-horizon tweet drafts, all "lean … graded vs drift, not advice," manual post via X intent, transparency tweet auto-pulls the live forward-test verdict). Cache-bust was **v218** at pass 305 (now **v236**, pass 341); WORKER_VERSION is **pass-305** (added `/brain/history?sym=` — 1y daily closes, KV-cached 6h).

**Pass 305b–312 invariants (do NOT regress; all deployed + verified):**
- **The `getQ` honesty rule is now on 12+ pages.** getQ returns `null` (not a `{last:100}` placeholder) when a symbol has no real print; renders show `—`; aggregates count only real quotes; derived views re-render on `bpleone:quotes`. Off-universe symbol lists hydrate real prices via **`js/live-hydrate.js`** `hydrateQuotes(list,{onDone})` (CDN-snapshot-first, then `/brain/quotes`; one non-blocking 2.5s retry). Trade-ledger pages (positions-live, paper-portfolio) must NEVER silently book a fabricated flat close — require an explicit confirm when there's no live quote.
- **Broadcast attribution (pass-295 rule, client-side):** any "our model" claim uses `brain_hit_rate` vs `drift_base_rate`, NEVER `confluence_hit_rate`; if `insider_edge_found && !fusion_beats_insider`, credit the INSIDER DATA, not the model.
- **Worker `/brain/history` (pass-305):** only `UNIVERSE` symbols persist to KV (public GET — off-list symbols are served live + isolate-cached only, so an attacker cycling symbols can't drain the write budget); 404 (not 502) for unknown symbols; expirationTtl 72h backs the serve-stale branch. `/brain/quotes` stale-refresh rotates STALEST-FIRST.
- **Symbol input reaching innerHTML must be strict-sanitized** `replace(/[^A-Z0-9.\-]/g,'').slice(0,8)` (reflected-XSS guard) — trade-coach, day-trader-pro, horizons, broadcast do this.
- **Whole-site quality baselines (keep them at 0-gap):** every page has a self-referential `<link rel="canonical">` + meta description (pass 309); global a11y in css/style.css + app.js — `prefers-reduced-motion`, `:focus-visible`, skip-link → `#main-content`, aria-labels on icon nav buttons (pass 310, WCAG 2.3.3/2.4.1/2.4.7/4.1.2); every external `target="_blank"` carries `rel="noopener"` (pass 311); `fonts.gstatic.com` preconnect on all pages (pass 312). A 128-page live-iframe smoke sweep (pass 308b) is the runtime regression test — 0 uncaught JS errors is the bar.
- **Dark-pool pages:** `generatePrint()` is intentionally hard-disabled (`return null` — no synthetic institutional prints); the `setInterval` callsite MUST guard `if (p) appendPrint(p)` (a null deref there threw every tick).
- **NEVER fabricate a placeholder quote (pass 305b — the getQ bug class).** The idiom `getQ(s){ return QUOTES[s] || { last: 100 } }` (or `{last:0}`, `|| 540`, `q.last || 100`) rendered fake $100.00/$0.00/+0.00% as LIVE on 12 unbannered pages — worst case trade-coach built a full entry/stop/target/sizing plan off a fabricated $100. The rule: `getQ` returns **null** for a symbol without a real print (`q && q.last > 0`), the render shows **—** / "no live quote", aggregates count ONLY real quotes, and derived views re-render on `bpleone:quotes`. For symbol lists with off-universe names, hydrate real prices via the shared **`js/live-hydrate.js`** (`hydrateQuotes(list, {onDone})` — pulls any ticker from `/brain/quotes`, creates QUOTES entries, fires `bpleone:quotes`). Before shipping any page that reads QUOTES, grep it for `\{ last: [0-9]` and `\|\| 100` — the only acceptable placeholder quotes are on pages carrying a SAMPLE/ILLUSTRATIVE banner.

**Pass 299 invariants (from a 28-agent Goldman/scale audit — do NOT regress these):**
- **Honesty grading bar is DRIFT, never 50%.** Any page that shows a letter grade / verdict for the brain (model-results, brain-grade, mobile-dashboard were the offenders) must grade against the market-drift base rate (~52%), never a 50% coin flip, and must NEVER use promissory copy ("press the bet", "solidly profitable", "crushing it", "firing well"). A >50% local hit rate is drift, not skill. When a page can't fetch the drift number, add a caveat + link to edge-scorecard.html rather than implying edge.
- **XSS: escape ALL remote feed strings before innerHTML.** News headlines/sources/URLs (/brain/news) and SEC insider names (/brain/insider-feed) are attacker-influenceable. Every page rendering them (news*, ticker, insider-live, smart-money-confluence) must run text fields through an HTML escaper and validate URLs to `^https?://` before putting them in an href. Never interpolate a raw feed field into innerHTML.
- **Client pollers must be visibility-gated.** Any `setInterval` that hits the network (data-provider Stooq/Coinbase, worker-bridge sync, continuous-learner ticks, worker-quotes) must `return` early when `document.hidden` and catch up on `visibilitychange` — background tabs otherwise poll forever and dominate load at scale.
- **Worker scale invariants (extends pass 296/298):** hot read-only GETs use `kvGet(...,ttl)` + `json(body,200,cacheSec)`; NEVER add a KV write on a GET path unless gated on a dirty flag (see /brain/quotes); write-heavy unauth POSTs (/auth/register, /track) are rate-limited via RL_HITS; admin token compared with `timingSafeEqualHex`, not `!==`.

**Fabrication-idiom watchlist (pass 284-286).** A `Math.random` scan is NOT sufficient — three other deterministic idioms were generating fake-but-real-looking data and evading every randomness scan. Do not re-introduce ANY of these into a data path; when you audit, grep for all of them:
- `Math.random` — the obvious one.
- **Seeded-sin PRNG:** `const rand = k => { const x = Math.sin(seed + k) * 10000; return x - Math.floor(x); }` — returns [0,1) deterministically, used exactly like `Math.random`. Found on 13 scanner pages (dollar-leaders, trend-strength, short-squeeze-alerts, etc.) + market-map's `Math.sin(charCodeAt)` fallback. Grep: `Math\.sin\([^)]*\)\s*\*\s*10000`.
- **LCG / `seedRand` helper:** `s = (s * 9301 + 49297) % 233280; return s / 233280` — classic linear-congruential PRNG. Found on order-flow, seasonality, squeeze-radar, volume-profile, and (worst case) brain-vs-spy, which compared the real brain against a *synthetic SPY benchmark*. Grep: `9301|233280|seedRand`.
- **charCodeAt-seeded values:** `sym.charCodeAt(0) * N` feeding a metric (not an id/hash/color). Usually the seed for one of the above.
Outcome of the sweep: the seeded-sin / LCG pages were each wired real where free-derivable (dollar-leaders -> real $ volume; brain-vs-spy -> real SPY from /brain/bars with an honest "benchmark unavailable" state) or given a SAMPLE banner (paid-feed-dependent). `Array.from`-generated series and hardcoded chart arrays were also swept and found legit/labeled. **When adding a scanner page, derive from /brain/quotes or /brain/bars, or label it — never seed a PRNG to fill a table.**

### Worker endpoints

- `GET /brain/health` — readyz (lastTickAgo, healthy bool)
- `GET /brain/state` — full snapshot (journal+model+lastTick)
- `GET /brain/journal?n=N` — last N journal entries
- `GET /brain/model` — current model weights
- `GET /brain/metrics` — held-out + walk-forward BSS, accuracy, p-value (the "real signal vs noise" answer)
- `GET /brain/symbols` — per-symbol BSS breakdown
- `GET /brain/picks` — Pick of the Day + Best Long + Alpha list (honors `broadcast_constraints_v1`)
- `GET /brain/constraints` — current noise-control config (GET open; POST is auth — sets conviction floors, filters, focus/exclude)
- `GET /brain/confluence-score` — self-computing forward-test verdict (ready=false until ≥20 graded confluence calls)
- `GET /brain/radar-log?sym=&n=` — the radar call ledger, graded (pass 334 / worker pass-317): groups (index, semis, tech), per-name table, recent calls for `sym`
- `GET /brain/news` — real headlines (no browser key needed)
- `GET /brain/insider` — SEC Form-4 insider transactions (16-name basket)
- `GET /brain/quotes?syms=` — real Yahoo quotes (last/prevClose/changePct/volume/dayHigh/dayLow), 60s KV cache; accepts ANY ticker incl. on-demand caret indices (pass 280/283)
- `GET /brain/bars?syms=&days=` — per-symbol daily OHLC `{o,h,l,c,v,ts}` from KV BARS_HISTORY, no new fetches (pass 282). **ts is in ms; days caps at 40 (= stored depth).** A page that consumes this MUST list only symbols in the worker `UNIVERSE` (75 names, `worker/src/index.js:43`) — a symbol outside it has NO bar history and renders as a silently-missing row, so a scanner with off-universe tickers (BTC/ETH, small-caps like BBAI/SOUN/MULN) looks sparse/broken after deploy. The 7 bars scanners (trend-strength, mean-reversion-scanner, retracement-finder, dollar-leaders, algo-signals, pivot-finder, candlestick-scanner) are aligned to a curated 36-symbol tracked subset for this reason.
- `GET /brain/debug/fetch?sym=X` — diagnose data sources (Yahoo/Stooq)
- `POST /brain/bootstrap` (auth) — 250-day pre-train via Yahoo Finance v8
- `POST /brain/tick` (auth) — manual cron trigger

### Worker key invariants

- **NO browser CORS limits** — fetches Yahoo/Stooq successfully where browser can't
- **Finnhub free tier**: 60 calls/min, no /stock/candle (paid tier only). Worker rate-limits to 12 syms/tick (every minute, full universe rotates in ~6 min)
- **Cron tick only writes the model if `trained > 0`** (pass 190 race fix). Bootstrap is the authoritative model writer.
- **Per-symbol bar history in KV** (pass 193) so live captures use the same rich features as the bootstrap training set.
- **Scale invariants (pass 296 — do NOT undo):** hot read-only endpoints use `kvGet(..., 30)` per-colo read caching + `json(body, 200, cacheSec)` Cache-Control (cron rewrites those keys ~1/min, so 30s lag is invisible; NEVER add cacheTtl to read-modify-write paths — journal/model/auth/analytics). `/brain/quotes` is stale-while-revalidate (<15 min stale served immediately, ~1-in-4 refresh) to prevent the Yahoo/KV thundering herd. `recordTrack` SAMPLES pageviews 1-in-5 with counts pre-multiplied ×5 (disclosed in payload) — unsampled pageview writes on the single ANALYTICS key would exhaust the KV write budget the brain's cron needs. Client side: `worker-quotes.js` skips polls while `document.hidden` and uses a per-client jittered 30–45s cadence — a fixed cadence re-creates synchronized request herds. **Abuse (pass 297):** `GET /brain/*` has a worker-native per-IP rate limit (module-scope `RL_HITS` Map, in-memory sliding window, ~120 req/10s → 429) — do NOT swap it for a KV-backed counter (that would defeat the read caching). It lives on `*.workers.dev` which is NOT behind the zone WAF, so a dashboard rate-limit rule wouldn't apply; the worker limiter IS the guard, with Cloudflare's automatic L3/L4 DDoS underneath for distributed attacks.

## Audit baseline — `/audit-log.html`

194+ audit passes have run on this codebase, finding **24+ CRITICAL bugs** that were silently corrupting metrics or breaking entire safety chains. The running log is at **`/audit-log.html`** — read it before adding new code. Some highlights worth knowing:

- **Pass 53**: EnsembleAgreement returned lowercase, 3 callers checked UPPERCASE → agreement-based sizing never fired
- **Pass 60**: kNN returned P(direction-correct), blended as P(LONG) → wrong-direction neighbors voted UP
- **Pass 67**: SharpeTracker used 23400 periods/yr → 9.6× over-reported annual Sharpe
- **Pass 72**: auto-trade opened at stale journal price → instant stop-outs on volatile names
- **Pass 76**: DriftPSI alias mismatch → drift-protection chain was inert across 5 callers
- **Pass 76b**: 5 modules (AIClient, BS, DataProvider, Feed, Notify) declared with top-level `const` never auto-attached to window → defensive `window.X` access returned undefined
- **Pass 78**: outlier-detector now decays old samples (EMA cap 500); bootstrap-ensemble removed dead `hashSeed`; ensemble-agreement unknown case NaN-guarded; continuous-learner per-horizon rMultiple typo
- **Pass 119 + 163-170 (TZ-naive bug class)**: model.js feature[20] used local `getHours()` → for PT user (Brandon) every prediction had a wrong hour-of-session feature. Same bug class then found in 13+ MORE places (brain-monthly-calendar, daily-report, brain-weekly-report, daily-replay, time-of-day-brain, brain-questions, cohort-analysis, setup-compare, performance-attribution-pro, model-postmortem, continuous-learner.stats(), streak-tracker.trend(), ai-narrative). All now use `Intl.DateTimeFormat` with `America/New_York` or the `toLocaleString` re-parse trick. **Always use ET when bucketing market data — markets are ET-anchored. Local time only OK for user-personal things like quiet hours.**
- **Pass 168-169 (race conditions)**: auto-trainer.js loaded model → async fetch loop → save; continuous-learner could ModelStore.load/train/save in between, then AT overwrote CL's gradient update. Fixed by splitting AT into Phase 1 (async fetches, no model touch) + Phase 2 (sync load/train/save). Also wired the cross-module `_historicalTrainerRunning` + `_autoTrainerRunning` flags so CL defers its save during long-running trainers.

---

## Conventions Claude Code should keep

1. **No build step.** Static HTML. Don't introduce webpack/vite/etc.
2. **No frameworks.** Vanilla JS + Chart.js CDN only.
3. **No emojis in code comments or commit messages.** Brandon is fine with emojis in UI but not in code.
4. **Pages are flat at the root.** Don't move them into a `pages/` directory — every internal href would break.
5. **Always `node --check` JS files after editing.**
6. **Always add new pages to BOTH `app.js`'s buildNav() (for the active state) AND the brainGrp/playsGrp/etc array** (also in `app.js`), AND `sitemap.xml`.
7. **Modules export via `window.X = X` at the bottom** — top-level `const X = ...` does NOT auto-attach (pass 76b).
8. **Storage keys all start with `bpleone_`** and end with `_v1` (or `_v2` after schema changes).
9. **Black-Scholes is in `live.js`**, not a separate file — don't refactor.
10. **Match existing nav grouping logic.** Brain/training stuff → `brainGrp`. New tool → `toolsGrp`. New scanner → `scanGrp`. The `activePage` string passed to `buildNav()` MUST match the bare filename (without `.html`) for the active-state highlight to light up.
11. **GitHub Pages runs Jekyll on this repo (there is deliberately NO `.nojekyll`).** Three production-only failure modes that local preview can NOT catch: (a) literal Liquid syntax — an open brace immediately followed by another open brace, or by a percent sign — gets processed/stripped on deploy when it appears in pages (a TOTAL-in-double-braces placeholder once shipped blank to production while looking fine locally); (b) Jekyll converts ALL .md files as pages, so invalid Liquid in ANY markdown file FAILS THE WHOLE BUILD and the site silently stays on the previous deploy — this exact convention entry originally spelled the syntax out literally and broke the build (run 27257234547); describe the syntax in words, never write it; (c) `_`-prefixed files at root are EXCLUDED from the deployed site (that's why the `_test_*.js` / `_*.py` dev artifacts stay private — keep them underscore-prefixed, and never reference a `_` file from a page). Before pushing, grep *.html AND *.md for brace-brace / brace-percent sequences, and after pushing check the pages-build-deployment workflow actually succeeded (gh run list).

---

## What's still mocked (until user wires a provider)

- News headlines, Congressional/insider transactions, Earnings dates (we have a static pattern table in `earnings-awareness.js`), Option chain prices, Dark pool prints
- Mock-to-real swap is now zero-code via `settings.html`

---

## Audit script

```bash
# Lint everything
for f in js/*.js; do node --check "$f"; done
# Quick state check
python3 -m http.server 8080  # browse to localhost:8080
```

For broader scans (broken hrefs, inline-JS parse, sitemap coverage), see the inline Python at the bottom of recent conversation transcripts — but the live audit page at `/audit-log.html` is the canonical record.

---

## How Brandon thinks about this product

This is the **second of multiple "desks"** Brandon is building on `bpleone.com`. Pokémon TCG desk (`pokemon.bpleone.com`) shipped first. This one is the equity / options / TA desk. Future desks planned: Sports Cards, Sports Betting / DFS, Sports Hub.

He wants this to feel like **Unusual Whales meets Goldman/MS terminal**. Institutional-grade UX, retail-friendly explanations underneath. He cares about:

- **Speed** (no build step, instant page loads)
- **Depth** (a real trader should find everything they'd want)
- **Self-learning** — the brain genuinely improves over time from real outcomes (this is what continuous-learner + auto-trainer + bootstrap + all the calibrators do)
- **Honest metrics** — passes 67-68 corrected the annualized-Sharpe over-report; passes 60+76 fixed silent failures in kNN and drift; Brandon wants the numbers to be trustworthy
- **Daily actionability** — Trade of the Day, Plays of the Day, Conviction Stack, Brain Bet (the "one trade now or nothing" page)
- **Making money** — the product is the foundation; pricing is on `about.html`

He's based in Southern California, late 20s, finance background (equity research / IB style). He uses Squarespace for the hub site and is comfortable with terminal but prefers click-by-click guides.

---

## Pick-up: typical next requests

In rough order of probability when Brandon comes back:

1. **"Keep building"** / **"Keep auditing"** — find next thing in audit-log to fix or extend; bias toward shipping. Reasonable defaults: more audit passes, more training-velocity features, more diagnostic surfaces.
2. **"Train the model"** — point at `/train-now.html` (one-click full pipeline) or expand training (deeper history, more symbols, lower cooldowns).
3. **"Fix [page X]"** — most "broken" pages turn out to be: missing direct `<script src>` (lazy-load race), or a case-mismatch like pass 53/76, or a misnamed window export like pass 76b.
4. **"What's on the hub?"** — check that `bpleone.com` is showing the LIVE tile (paths in SQUARESPACE-FIX.md).
5. **"Add real data"** — point to `settings.html` data-provider toggle.

Brandon's a fast-mover with strong taste — bias toward shipping over discussion.

— Updated by Claude through audit pass 267. (The brain-architecture sections above are layered: the pass-216 block tells the "we found edge" discovery story; the pass-267 block is the honest correction — no proven TA timing edge, it's drift not skill. Read the pass-267 block as current truth.)
