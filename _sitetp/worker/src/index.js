import { RADAR_SET, RADAR_MAX_RECORDS, barsToDaily, buildCall, fillOutcomes, radarStats, etDateStr } from './radar.js';
import { overlapScore, splitForCap, archiveBuckets, appendUnique, sealRecord, lastHash, verifyChain, windowOf, horizonStats } from './grading.js';
import { etDayKey, reconcileBars, overlayToday } from './bars.js';
import { SNAPSHOT_SCHEDULE, snapshotDispatchDue, buildDispatchRequest, cleanToken, tokenShape } from './snapshots.js';
import { ECON_DESK_FILE, normalizeEconEvents, econCoverage, econCovers } from './econ.js';
import { earningsFrom8K, tickerMap, cikFor, cikPath } from './earnings.js';
import { weekOf, recordByWeek, recordByDay } from './record.js';
import { dailyQuoteFromChart } from './quote.js';
import { leanToday, echoByLag, echoTest } from './lean.js';
import { isNyseTradingDay, isNyseHolidayWeekday, nyseClosedReason } from './calendar.js';
import { livePrivate } from './liveprivate.js';
import { maybePickAlerts, pickAlertTest } from './pickalert.js';
import { GUARD_TOL_AUC, GUARD_MIN_MATCHED, RECOVERY_AUC, mixStats, liveCallMap, compareOnSharedCalls, guardDecision, weeklySkill } from './guard.js';
/* ===========================================
   BPLEONE Brain Worker — 24/7 server-side brain
   ---
   Runs on Cloudflare Workers. The free plan gives:
     - 100,000 requests/day
     - 10ms CPU/request
     - Cron triggers (we use one every minute)
     - KV storage for state (1GB free)

   The worker:
     1. Every minute (cron): polls Finnhub for all 47 symbols' current prices,
        runs the capture/resolve/train loop, persists state in KV.
     2. Every page-load (HTTP fetch): browser pages call /brain/state and get
        the latest journal + model snapshot. No local capture needed.

   This solves the "brain only awake when tab open" architectural limit.
   The brain runs in Cloudflare's edge 24/7. Browser pages become viewers.

   Endpoints:
     GET  /brain/state            → full snapshot (journal, model, lastTick)
     GET  /brain/journal?n=200    → recent journal entries
     GET  /brain/model            → current model weights + n_trained
     POST /brain/inject           → admin: inject test prediction (auth required)
     GET  /brain/health           → readyz/livez for uptime monitoring
     GET  /brain/bootstrap        → triggers one-time historical bootstrap

   Deploy:
     cd worker
     npm install -g wrangler
     wrangler login
     wrangler kv:namespace create BRAIN_KV
     # paste returned ID into wrangler.toml
     wrangler secret put FINNHUB_API_KEY
     wrangler secret put ADMIN_TOKEN
     wrangler deploy
   =========================================== */

// Pass 200: version stamp so brain-proof.html + worker-setup.html can detect
// when the deployed worker is behind the repo source. Bump on every meaningful
// behavior change. Read via /brain/health → worker_version field.
const WORKER_VERSION = 'pass-336';

const UNIVERSE = [
  'SPY','QQQ','IWM','DIA','AAPL','NVDA','TSLA','MSFT','META','AMZN','GOOGL','AMD',
  'VIX','GLD','TLT','USO','SMCI','PLTR','COIN','MARA','RIVN','XLE','BABA','SHOP',
  'CRM','UBER','SLV','UNG','DBA','FXI','MCHI','EWJ','EWG','EWU','INDA','EWZ','EWY',
  'EWT','EEM','EFA','VEA','VWO','UUP','FXE','FXY','FXB','FXC','FXA','FXF','SHY',
  'IEF','TBT','HYG','LQD','TIP','VXX','UVXY','VNQ','NFLX','ORCL','AVGO','MU',
  'JPM','BAC','GS','XLF','XLK','XLV','XLY','XLP','XLI','XLU','XLC','XLB','XLRE',
  // Pass 333: the names actually traded on the desk that the brain never covered.
  'MRVL','CRDO','COHR','BE','OKTA','ATI','DRAM'
];

// Pass 333: what the desk may BROADCAST as a pick. Everything in UNIVERSE still
// trains (FX/rates/intl/commodity/vol are regime context), but picks come only
// from optionable single stocks + index/sector ETFs. VIX is untradeable; VXX/UVXY
// decay structurally, so a 5-day direction call on them is not an options play.
const BROADCAST_EXCLUDE = new Set([
  'VIX', 'VXX', 'UVXY',
  'UUP', 'FXE', 'FXY', 'FXB', 'FXC', 'FXA', 'FXF',
  'SHY', 'IEF', 'TLT', 'TBT', 'TIP', 'HYG', 'LQD',
  'FXI', 'MCHI', 'EWJ', 'EWG', 'EWU', 'INDA', 'EWZ', 'EWY', 'EWT', 'EEM', 'EFA', 'VEA', 'VWO',
  'GLD', 'SLV', 'USO', 'UNG', 'DBA'
]);

const KV_KEYS = {
  JOURNAL: 'journal_v1',          // array of prediction entries
  MODEL: 'model_v1',              // { weights, n_trained, lr, version }
  LAST_TICK: 'last_tick_v1',      // { ts, syms_updated, errors }
  ACC_LOG: 'acc_log_v1',          // rolling accuracy log
  WEIGHT_LEDGER: 'weight_ledger_v1',
  HELDOUT: 'heldout_test_v1',     // out-of-sample test pairs from bootstrap
  METRICS_CACHE: 'metrics_cache_v1',
  BARS_HISTORY: 'bars_history_v1', // pass 193: per-symbol rolling bar history
  PLATT: 'platt_v1',               // pass 213: Platt calibration {a, b, fittedAt, n}
  CLEAR_FLAG: 'journal_clear_flag_v1', // pass 221: tick-coordinated journal wipe
  CHAMPIONS: 'champions_v1',       // pass 222: champion/challenger leaderboard
  AUTO_BOOTSTRAP_TS: 'auto_bootstrap_ts_v1', // pass 228: last autonomous bootstrap time
  SIGNALS: 'signals_v1',           // pass 231: unusual-volume + conviction scanner snapshot
  CONSTRAINTS: 'broadcast_constraints_v1', // pass 258: editable noise-control constraints for broadcasts
  RESEARCH: 'research_v1',          // pass 264: what the features CAN predict (volatility / dense direction)
  ANALYTICS: 'analytics_v1',        // pass 268: first-party usage analytics (anon page views + events)
  ECON_CACHE: 'econ_cache_v1',
  LIVE_CAL: 'live_calibration_v1',  // pass 333: calibration refit daily on the brain's own graded record      // pass 319: last-good ForexFactory calendar (upstream rejects CF egress IPs ~2/3 of the time)
  LIVE_CAL_LOG: 'live_calibration_log_v1', // pass-327: one row per ET day of that refit (slope, hit rate, up rate)
};

// Pass 218: bumped from 12,000 → 35,000. Live training triggers on the
// MID (5-day) horizon now to match the bootstrap label scheme, which means
// each capture lives in the journal for 5+ days before becoming
// resolution-eligible. At ~4,600 captures/day during market hours, we
// need at least 5 × 4,600 = 23,000 entries of headroom; 35,000 gives a
// comfortable buffer for high-activity days and accounts for the rotating
// 12-syms-per-minute capture cadence.
const MAX_JOURNAL = 35000;
const JOURNAL_TRIM_BATCH = 1000;   // pass-330: archive the overflow in batches (KV write budget)

// Pass 322: whale funds tracked by /brain/13f + /brain/13f-holdings. sec_name
// is always taken from EDGAR's own registrant record at fetch time, so a wrong
// CIK here shows up as a visible name mismatch on the page, never silently.
const WHALES_13F = [
  { cik: 1067983, label: 'Berkshire Hathaway' },
  { cik: 1336528, label: 'Pershing Square' },
  { cik: 1649339, label: 'Scion Asset Management' },
  { cik: 1536411, label: 'Duquesne Family Office' },
  { cik: 1037389, label: 'Renaissance Technologies' },
  { cik: 1350694, label: 'Bridgewater Associates' },
  { cik: 1423053, label: 'Citadel Advisors' },
  { cik: 1029160, label: 'Soros Fund Management' },
  { cik: 1040273, label: 'Third Point' },
  { cik: 1061768, label: 'Baupost Group' },
  { cik: 1167483, label: 'Tiger Global' },
  { cik: 1656456, label: 'Appaloosa' }   // Tepper re-registered in 2016; the old CIK 1006438 stopped filing
];
// Pass-327: SEC fair access wants a name and a contact in the User-Agent. The contact used to sit in this file, and
// the repository is public; it now comes from the Worker secret SEC_UA (set by the owner with `wrangler secret put
// SEC_UA`). Without the secret the Worker sends a generic agent, which SEC may refuse (403); every EDGAR caller
// already falls back (earnings history to Finnhub, insider and 13F reads to an honest empty state).
function secUA(env) {
  const ua = env && typeof env.SEC_UA === 'string' && env.SEC_UA.trim() ? env.SEC_UA.trim() : 'bpleone-research options.bpleone.com';
  return { headers: { 'User-Agent': ua } };
}
// Pass 226: horizons in CALENDAR hours, sized so the effective TRADING-day
// window matches the bootstrap labels (daily bars = trading days, FWD_DAYS=5).
// mid was 120h (5 calendar days) — but weekends plus the market-hours resolve
// gate made that only ~3 trading days for a mid-week entry, feeding the live
// model outcomes from a SHORTER horizon than it was bootstrapped on (a milder
// repeat of the pass-218 horizon bug). 7 calendar days = exactly 5 weekdays for
// ANY entry day-of-week, so mid=168 gives a consistent ~5-trading-day resolve.
// long likewise: 20 trading days = 4 weeks = 28 calendar days = 672h.
const HORIZON_HOURS = { short: 24, mid: 168, long: 672 }; // ~1 / ~5 / ~20 TRADING days

// ============================================================
// Logistic model (server-side mirror of js/model.js)
// ============================================================
function sigmoid(x) {
  if (x > 30) return 1;
  if (x < -30) return 0;
  return 1 / (1 + Math.exp(-x));
}
function newModel() {
  return {
    weights: new Array(22).fill(0),
    bias: 0,
    n_trained: 0,
    lr: 0.05,
    l2: 0.025,          // pass 222: per-model L2; champion's value persists
    version: 1
  };
}
function predict(model, features) {
  let z = model.bias;
  for (let i = 0; i < 22; i++) z += (model.weights[i] || 0) * (features[i] || 0);
  return sigmoid(z);
}
// Pass-333: one SGD step from a given error (used by the live update, which measures each call's error against its
// batch's mean error). Same L2 rule as trainStep: index 21 (the constant-1 column) is exempt from decay.
function trainStepErr(model, features, err) {
  const L2 = (typeof model.l2 === 'number' && model.l2 >= 0) ? model.l2 : 0.025;
  for (let i = 0; i < 22; i++) {
    const decay = (i === 21) ? 0 : L2 * model.weights[i];
    model.weights[i] -= model.lr * (err * (features[i] || 0) + decay);
  }
  model.bias -= model.lr * err;
  model.n_trained = (model.n_trained || 0) + 1;
}
// Pass-333: daily bars kept per symbol for live features. f9/f10 (50-day distance and range position) need 51 bars;
// with 40 they were exactly 0.5 on 100% of live calls while the bootstrap (250 bars) trains on their real values.
const LIVE_BARS = 60;
// Pass-333: a tick's graded calls are learned from only when there are at least this many (their errors are measured
// against the batch mean, so one or two calls carry no cross-sectional information).
const LIVE_BATCH_MIN = 3;

function trainStep(model, features, label) {
  const p = predict(model, features);
  const err = p - label;
  // Pass 207: L2 weight decay. Without this the 5-epoch multi-pass training
  // (~42k SGD steps) grew weights unbounded — sigmoid outputs piled up near
  // 0 and 1 producing CONFIDENT WRONG predictions, blowing Brier (0.287 vs
  // 0.25 baseline) and avg log-loss (3.56 — ~7x calibrated baseline of 0.5).
  // Even with 55% raw accuracy on random-split the BSS was -0.147.
  // L2=0.001 keeps weights bounded; the bias term and features[21] (the
  // constant-1 bias column) are exempt from decay so the intercept is free
  // to absorb the class prior. Matches the browser model.js pattern.
  // Pass 212: bumped L2 0.015 → 0.025. Pass 211 produced a real
  // walk-forward edge (52.9% accuracy, +2.9pp above random) but still
  // overconfident — Brier 0.269 vs 0.25 baseline. The model's predictions
  // were ~65-70% confident when reality only justifies ~55%. Stronger
  // weight decay pulls peaked sigmoids back toward 0.5, lowering Brier
  // (better calibration) without losing the directional edge already
  // captured in the sign of the prediction.
  // Pass 222: L2 is now read from the model itself (model.l2) so different
  // champion/challenger configs can train with different regularization.
  // Falls back to 0.025 (the pass-212 default) for older saved models that
  // predate the model.l2 field. The CHAMPION's l2 persists in KV, so the
  // live tick automatically trains with whatever L2 won the last competition.
  const L2 = (typeof model.l2 === 'number' && model.l2 >= 0) ? model.l2 : 0.025;
  for (let i = 0; i < 22; i++) {
    const decay = (i === 21) ? 0 : L2 * model.weights[i];
    model.weights[i] -= model.lr * (err * (features[i] || 0) + decay);
  }
  model.bias -= model.lr * err;
  model.n_trained = (model.n_trained || 0) + 1;
  return { loss: -label * Math.log(Math.max(1e-9, p)) - (1 - label) * Math.log(Math.max(1e-9, 1 - p)) };
}

// ============================================================
// Feature extraction (minimal — server has fewer signals than browser)
// ============================================================
function extractFeatures(quote, marketSnap) {
  const f = new Array(22).fill(0.5);
  if (!quote || !quote.last) return f;
  const changePct = quote.changePct || 0;
  const range = (quote.dayHigh && quote.dayLow) ? (quote.dayHigh - quote.dayLow) / quote.last : 0;
  f[0] = clamp(50 / 100, 0, 1);
  f[1] = clamp(range * 50, 0, 1);   // pass-332: the same scale as the rich/bootstrap f[1] (was range * 100)
  f[5] = clamp((changePct + 5) / 10, 0, 1);
  // Pass-332: f[18] (VIX) and f[20] (time of day) stay at the neutral 0.5 the bootstrap trains on (see below).
  f[21] = 1;
  return f;
}

// Pass 193: rich feature extractor that uses recent bar history.
// Returns the SAME 12+ features the bootstrap trains on, so live predictions
// match the model's training distribution. If history is too short, falls
// back to extractFeatures and produces neutral 0.5s.
function extractRichFeatures(quote, history, marketSnap) {
  if (!history || history.length < 15) return extractFeatures(quote, marketSnap);   // pass-332: i >= 14, as richFeatures
  const f = new Array(22).fill(0.5);
  const bars = history;  // array of {ts, close, open, high, low, volume}
  const i = bars.length - 1;
  const today = bars[i];
  // RSI(14)
  let gains = 0, losses = 0;
  for (let k = i - 13; k <= i; k++) {
    if (k <= 0) continue;
    const d = bars[k].close - bars[k-1].close;
    if (d > 0) gains += d; else losses -= d;
  }
  const rs = (gains + losses) > 0 ? gains / (gains + losses) : 0.5;
  f[0] = clamp(rs, 0, 1);
  // Intraday range
  f[1] = clamp(((today.high - today.low) / today.close) * 50, 0, 1);
  // ATR%
  let atrSum = 0;
  for (let k = i - 13; k <= i; k++) atrSum += (bars[k].high - bars[k].low) / bars[k].close;
  f[2] = clamp((atrSum / 14) * 100, 0, 1);
  // Change%
  if (i > 0) {
    const chg = (today.close - bars[i-1].close) / bars[i-1].close;
    f[5] = clamp((chg + 0.05) / 0.10, 0, 1);
  }
  // 5-day momentum
  if (i >= 5) {
    const mom5 = (today.close - bars[i-5].close) / bars[i-5].close;
    f[3] = clamp((mom5 + 0.10) / 0.20, 0, 1);
  }
  // 20-day momentum (or less if not enough history)
  if (i >= 20) {
    const mom20 = (today.close - bars[i-20].close) / bars[i-20].close;
    f[4] = clamp((mom20 + 0.20) / 0.40, 0, 1);
  }
  // Volume vs avg(14)
  let volSum = 0;
  for (let k = i - 13; k <= i; k++) volSum += bars[k].volume || 0;
  const avgVol = volSum / 14;
  const rvol = avgVol > 0 ? (today.volume || 0) / avgVol : 1;
  f[6] = clamp(rvol / 3, 0, 1);
  // Position in 14-day H/L range
  let hi14 = -Infinity, lo14 = Infinity;
  for (let k = i - 13; k <= i; k++) {
    if (bars[k].high > hi14) hi14 = bars[k].high;
    if (bars[k].low < lo14) lo14 = bars[k].low;
  }
  if (hi14 > lo14) f[7] = (today.close - lo14) / (hi14 - lo14);
  // Distance from 14-day SMA
  let sma14 = 0;
  for (let k = i - 13; k <= i; k++) sma14 += bars[k].close;
  sma14 /= 14;
  f[8] = clamp(((today.close - sma14) / sma14 + 0.10) / 0.20, 0, 1);
  // Pass-332 (train/serve skew): f[18] (VIX) and f[20] (ET time of day) stay at the neutral 0.5. The bootstrap
  // never sets them (daily bars have no time of day, and it has no VIX per bar), so the model learned both as
  // constants; the live tick filled them (VIX ~0.2, a 3-4 PM capture ~0.85-1.0), shifting every live call by its
  // weights on inputs the training never varied (about 0.03-0.05 logit on 11/16). Same inputs in both paths now.
  // Day-of-week
  f[19] = (new Date(today.ts).getUTCDay() % 5) / 5;
  addStabilityFeatures(f, bars, i);  // pass 261: f[9]-f[14] (shared with bootstrap — no skew)
  f[21] = 1;
  return f;
}
// Pass 197: NaN-safe clamp. If v is NaN or Infinity (e.g. div-by-zero in a
// feature calc), return the midpoint instead of propagating poison. All current
// callers use [0,1] so the neutral 0.5 is correct. Previously NaN survived
// clamp() and was only quietly zeroed out by `features[i] || 0` in predict()
// and trainStep() — works but obscures bugs and breaks any downstream callers
// that don't repeat the `|| 0` guard.
function clamp(v, lo, hi) {
  if (!isFinite(v)) return (lo + hi) / 2;
  return Math.max(lo, Math.min(hi, v));
}

// Pass 261 (edge stability — more signal): extra features in previously-unused
// slots f[9]-f[14]. CRITICAL: this is the SINGLE source of truth, called by BOTH
// the bootstrap feature builder (richFeatures) and the live-tick builder
// (extractRichFeatures), so there is ZERO train/serve skew (the two used to drift
// — e.g. the tick set f[18]/f[20] that the bootstrap left neutral). Each feature
// self-guards on lookback; unmet ones stay at the neutral 0.5 default. All operate
// on a `bars` array of {close,high,low,volume} and an index `i` (the current bar).
function addStabilityFeatures(f, bars, i) {
  const today = bars[i];
  if (!today) return;
  // f[9]: distance from the 50-day SMA — longer-term trend context
  if (i >= 50) {
    let s = 0; for (let k = i - 49; k <= i; k++) s += bars[k].close; s /= 50;
    f[9] = clamp(((today.close - s) / s + 0.15) / 0.30, 0, 1);
    // f[10]: position within the 50-day high/low range (0 = at lows, 1 = at highs)
    let hi = -Infinity, lo = Infinity;
    for (let k = i - 49; k <= i; k++) { if (bars[k].high > hi) hi = bars[k].high; if (bars[k].low < lo) lo = bars[k].low; }
    if (hi > lo) f[10] = clamp((today.close - lo) / (hi - lo), 0, 1);
  }
  // f[11]: momentum divergence — 5-day minus 20-day return (accel vs decel)
  if (i >= 20) {
    const mom5 = (today.close - bars[i - 5].close) / bars[i - 5].close;
    const mom20 = (today.close - bars[i - 20].close) / bars[i - 20].close;
    f[11] = clamp(((mom5 - mom20) + 0.10) / 0.20, 0, 1);
    // f[14]: volatility regime — 5-day ATR% vs 20-day ATR% (expansion/contraction)
    let a5 = 0, a20 = 0;
    for (let k = i - 4; k <= i; k++) a5 += (bars[k].high - bars[k].low) / bars[k].close;
    for (let k = i - 19; k <= i; k++) a20 += (bars[k].high - bars[k].low) / bars[k].close;
    a5 /= 5; a20 /= 20;
    f[14] = a20 > 0 ? clamp((a5 / a20) / 2, 0, 1) : 0.5;
  }
  // f[12]: 10-day momentum (mid-horizon)
  if (i >= 10) {
    const mom10 = (today.close - bars[i - 10].close) / bars[i - 10].close;
    f[12] = clamp((mom10 + 0.15) / 0.30, 0, 1);
  }
  // f[13]: fraction of up-days over the last 14 sessions (trend persistence)
  if (i >= 14) {
    let up = 0; for (let k = i - 13; k <= i; k++) { if (bars[k - 1] && bars[k].close > bars[k - 1].close) up++; }
    f[13] = up / 14;
  }
}

// Pass 213: Platt scaling — sigmoid post-calibration applied to raw model
// outputs. Maps an overconfident raw probability through y = sigmoid(a*logit(p) + b)
// where (a, b) are fit on a calibration set. With a < 1 it pulls peaked outputs
// toward 0.5; with b ≠ 0 it shifts the decision boundary off 50/50.
function plattLogit(p) {
  const eps = 1e-6;
  const c = Math.max(eps, Math.min(1 - eps, p));
  return Math.log(c / (1 - c));
}
function applyPlatt(rawProb, platt) {
  // Pass 214: bail if Platt was rejected at fit time (a < 0.2 inversion guard)
  // or if any required field is missing/non-finite. Returns raw probability —
  // the brain's directional edge is preserved when calibration data was bad.
  if (!platt || platt.rejected) return rawProb;
  if (typeof platt.a !== 'number' || typeof platt.b !== 'number') return rawProb;
  if (!isFinite(platt.a) || !isFinite(platt.b)) return rawProb;
  if (platt.a < 0.2) return rawProb;  // belt-and-suspenders if stored Platt is stale
  if (!isFinite(rawProb)) return 0.5;
  const z = platt.a * plattLogit(rawProb) + platt.b;
  return sigmoid(z);
}

// Pass 234: per-symbol recalibration bias. The heavily-regularized global model
// differentiates weakly between symbols (every prediction pulled toward ~0.5),
// so the scanner rarely crosses BUY/SELL. This learns a small per-symbol LOGIT
// shift = logit(symbol's actual up-rate) - logit(symbol's mean predicted prob),
// shrunk hard by sample count and capped, so each symbol's AVERAGE prediction
// matches its own historical 5-day base rate. It's an honest recalibration (not
// a fabricated signal) and is GUARDED in runBootstrap — kept only if it doesn't
// worsen held-back walk-forward Brier. Increases signal flow without abandoning
// the regularization that made the edge honest.
function computeSymBias(model, examples) {
  const K = 40, CAP = 0.4, agg = {};
  for (const ex of examples) {
    const s = ex && ex.sym; if (!s) continue;
    if (!agg[s]) agg[s] = { n: 0, sumY: 0, sumP: 0 };
    agg[s].n++; agg[s].sumY += ex.label; agg[s].sumP += predict(model, ex.features);
  }
  const bias = {};
  for (const s in agg) {
    const a = agg[s];
    if (a.n < 10) continue;  // too few samples to recalibrate
    let b = (plattLogit(a.sumY / a.n) - plattLogit(a.sumP / a.n)) * (a.n / (a.n + K));
    b = Math.max(-CAP, Math.min(CAP, b));
    if (Math.abs(b) > 0.02) bias[s] = +b.toFixed(4);  // skip negligible
  }
  return bias;
}
function applySymBias(p, sym, model) {
  const b = model && model.symBias && model.symBias[sym];
  if (!b || !isFinite(p)) return p;
  return sigmoid(plattLogit(p) + b);
}

// Pass 333: LIVE self-calibration. The bootstrap Platt is fit once on a
// held-out backtest slice; the live record then showed high-conviction calls
// hitting ~37% vs ~46% for low-conviction ones (BSS -0.16 on 6k calls) - the
// model was confident exactly where it was wrong. This refits y ~ sigmoid(a *
// logit(p) + b) daily on the brain's OWN resolved 5-day calls. a <= 0.2 means the
// direction signal is currently uninformative: broadcast confidence collapses
// to the base rate and the desk says NO PLAY until the record earns it back.
// Never inverts the model (a is clamped at 0), never amplifies past 1.5.
function fitLiveCalibration(pairs) {
  if (!Array.isArray(pairs) || pairs.length < 300) return null;
  let a = 1, b = 0;
  for (let it = 0; it < 60; it++) {
    let ga = 0, gb = 0, haa = 1e-6, hab = 0, hbb = 1e-6;
    for (const d of pairs) {
      const p = sigmoid(a * d.x + b), w = p * (1 - p), r = d.y - p;
      ga += r * d.x; gb += r; haa += w * d.x * d.x; hab += w * d.x; hbb += w;
    }
    const det = haa * hbb - hab * hab;
    if (!(det > 0)) break;
    const da = (hbb * ga - hab * gb) / det, db = (-hab * ga + haa * gb) / det;
    a += da; b += db;
    if (Math.abs(da) < 1e-7 && Math.abs(db) < 1e-7) break;
  }
  if (!isFinite(a) || !isFinite(b)) return null;
  const upRate = pairs.reduce((s, d) => s + d.y, 0) / pairs.length;
  return { a: +a.toFixed(4), b: +b.toFixed(4), n: pairs.length, up_rate: +upRate.toFixed(4), informative: a > 0.2 };
}
function applyLiveCalibration(p, cal) {
  if (!cal || typeof cal.a !== 'number' || typeof cal.b !== 'number' || !isFinite(p)) return p;
  const a = Math.max(0, Math.min(1.5, cal.a));
  return sigmoid(a * plattLogit(p) + cal.b);
}

function fitPlatt(pairs) {
  // Need at least ~30 pairs to estimate two parameters with any stability.
  if (!Array.isArray(pairs) || pairs.length < 30) return null;
  const data = pairs
    .filter(it => it && typeof it.p === 'number' && Number.isFinite(it.p)
             && typeof it.y === 'number' && Number.isFinite(it.y))
    .map(it => ({ x: plattLogit(it.p), y: it.y }));
  if (data.length < 30) return null;
  let a = 1.0, b = 0.0;
  const lr = 0.05;
  const epochs = 200;
  for (let epoch = 0; epoch < epochs; epoch++) {
    let gradA = 0, gradB = 0;
    for (const { x, y } of data) {
      const pHat = sigmoid(a * x + b);
      const err = pHat - y;
      gradA += err * x;
      gradB += err;
    }
    a -= lr * (gradA / data.length);
    b -= lr * (gradB / data.length);
  }
  // Pass 214 (CRITICAL guard): refuse Platt if a < 0.2. A reasonable
  // calibration should compress the raw probability toward 0.5 (a in
  // [0.4, 1.0]) or leave it alone. a <= 0 means the fit decided to
  // INVERT the model's directional sign — that happens when the
  // calibration set's regime is anti-correlated with the rest of the
  // data (short-timescale regime shift). Applying it production would
  // destroy whatever directional edge the raw model has.
  // Pass 213 bootstrap exposed this: raw walk_forward acc was 52.93%
  // but calibrated dropped to 48.9% because Platt fit a=-0.777.
  // Better to ship NO calibration than wrong-direction calibration.
  if (a < 0.2) {
    return { rejected: true, reason: 'inverted-or-weak', fittedA: a, fittedB: b, n: data.length };
  }
  return { a, b, fittedAt: Date.now(), n: data.length };
}

// Standard normal CDF via Abramowitz-Stegun approximation. Used for the
// p-value calculation in /brain/metrics.
function normalCdf(z) {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.sqrt(2);
  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1.0 + sign * y);
}
function etHour() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false, hour: '2-digit', minute: '2-digit'
  }).formatToParts(new Date());
  let h = 0, m = 0;
  for (const p of parts) {
    if (p.type === 'hour') h = parseInt(p.value, 10) % 24;
    if (p.type === 'minute') m = parseInt(p.value, 10);
  }
  return h + m / 60;
}

// ============================================================
// KV helpers
// ============================================================
// Pass 301 (scale): in-ISOLATE memory cache of the raw KV string. cacheTtl caches
// at the colo, but a cache-hit can still count as a billed KV read op — so at
// thousands of clients each poll is a read op even when nothing changed. This Map
// serves repeat reads to the same key from isolate memory for cacheTtlSec, so within
// that window they cost ZERO KV operations regardless of client count. We cache the
// raw STRING (not the parsed object) and JSON.parse fresh on every call, so each
// caller gets its own mutable object — safe even for handlers that mutate the result
// (e.g. /brain/signals). Only used when cacheTtlSec is passed (read-only hot GETs);
// read-modify-write paths (cron, analytics, auth) pass no ttl and always hit KV fresh.
const MEM_KV = new Map();  // key -> { raw: string|null, exp: ms }
async function kvGet(env, key, fallback, cacheTtlSec) {
  try {
    if (typeof cacheTtlSec === 'number' && cacheTtlSec >= 30) {
      const now = Date.now();
      const hit = MEM_KV.get(key);
      let raw;
      if (hit && hit.exp > now) {
        raw = hit.raw;                                       // isolate-memory hit: 0 KV ops
      } else {
        raw = await env.BRAIN_KV.get(key, { cacheTtl: cacheTtlSec });  // miss: 1 KV read (colo-cached too)
        MEM_KV.set(key, { raw, exp: now + cacheTtlSec * 1000 });
        if (MEM_KV.size > 400) { let drop = MEM_KV.size - 250; for (const k of MEM_KV.keys()) { MEM_KV.delete(k); if (--drop <= 0) break; } }
      }
      if (!raw) return fallback;
      return JSON.parse(raw);   // fresh parse -> fresh mutable object per caller
    }
    const raw = await env.BRAIN_KV.get(key);   // no ttl = read-modify-write path, always fresh
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) { return fallback; }
}
async function kvPut(env, key, value) {
  try { await env.BRAIN_KV.put(key, JSON.stringify(value)); } catch (e) {}
}
async function kvPutTTL(env, key, value, ttlSec) {
  try { await env.BRAIN_KV.put(key, JSON.stringify(value), { expirationTtl: ttlSec }); } catch (e) {}
}
async function kvDelete(env, key) {
  try { await env.BRAIN_KV.delete(key); } catch (e) {}
}

// Pass-318 (audit 2026-11-03): capped ledgers ARCHIVE what the cap would drop instead of deleting it.
// Dropped records go to append-only monthly keys archive_<name>_<YYYYMM> (read: GET /brain/archive).
// If an archive write fails the log is NOT trimmed this time (it may run slightly over the cap until the
// next write succeeds), so a record is never lost to a failed write. Usually one bucket = 1 read + 1 write.
async function capAndArchive(env, name, log, cap) {
  const { kept, dropped } = splitForCap(log, cap);
  if (!dropped.length) return kept;
  const buckets = archiveBuckets(name, dropped);
  for (const key of Object.keys(buckets)) {
    try {
      const existing = await kvGet(env, key, []);
      await env.BRAIN_KV.put(key, JSON.stringify(appendUnique(existing, buckets[key])));
    } catch (e) { return log; }
  }
  return kept;
}

// ============================================================
// First-party usage analytics (privacy-light: anon id + page + event).
// One rolling KV blob; read-modify-write is approximate under heavy concurrency
// but exact enough for early-stage "what do users actually do" learning.
// ============================================================
function capObj(o, n) {
  const k = Object.keys(o || {});
  if (k.length <= n) return o;
  const out = {}; k.sort((x, y) => (o[y] - o[x])).slice(0, n).forEach(key => out[key] = o[key]);
  return out;
}
function capDays(o, n) {
  const k = Object.keys(o || {}).sort();
  if (k.length <= n) return o;
  const out = {}; k.slice(-n).forEach(key => out[key] = o[key]);
  return out;
}
async function recordTrack(env, b) {
  try {
    const ev0 = String(b.event || 'pageview').slice(0, 40);
    // Pass 296 (scale, CRITICAL): analytics is a read-modify-write on ONE KV key.
    // KV hard-caps ~1 write/sec/key and daily write quotas are finite - at
    // thousands of clients, unsampled pageview writes would (a) race and lose
    // counts anyway, and (b) exhaust the KV write budget that the BRAIN's own
    // cron tick needs for model/journal writes. So pageviews are SAMPLED
    // 1-in-5 at write time with counts pre-multiplied x5 (statistically
    // equivalent at volume; the analytics page discloses it). Rare, high-value
    // events (feedback, signup, everything non-pageview) are always recorded.
    const SAMPLE_N = 5;
    const isPageview = ev0 === 'pageview';
    if (isPageview && Math.floor(Math.random() * SAMPLE_N) !== 0) return;  // drop 4-in-5 pageviews
    const w = isPageview ? SAMPLE_N : 1;                                    // weight the kept ones
    const a = (await kvGet(env, KV_KEYS.ANALYTICS, null)) ||
      { total: 0, pageviews: 0, new_users: 0, pages: {}, events: {}, days: {}, refs: {}, uniq: {}, recent: [], since: Date.now() };
    a.sampling = { pageview_sample_n: SAMPLE_N, note: 'pageview counts are sampled 1-in-' + SAMPLE_N + ' at write time and pre-multiplied - accurate at volume, approximate at low traffic. Non-pageview events are exact.' };
    a.total = (a.total || 0) + w;
    const ev = ev0;
    if (ev === 'pageview') a.pageviews = (a.pageviews || 0) + w;
    a.events[ev] = (a.events[ev] || 0) + w;
    const page = String(b.page || '/').slice(0, 80);
    a.pages[page] = (a.pages[page] || 0) + w;
    if (b.ref) { const r = String(b.ref).slice(0, 60); a.refs[r] = (a.refs[r] || 0) + w; }
    const day = new Date(b.ts || Date.now()).toISOString().slice(0, 10);
    a.days[day] = (a.days[day] || 0) + w;
    if (b.anon) { if (!a.uniq) a.uniq = {}; a.uniq[String(b.anon).slice(0, 40)] = b.ts || Date.now(); }
    if (b.nu) a.new_users = (a.new_users || 0) + w;  // pass 296: rides on sampled pageviews - weight it
    if (ev === 'feedback' && b.props) {
      a.feedback = a.feedback || [];
      a.feedback.push({ r: String(b.props.rating || '').slice(0, 8), t: String(b.props.text || '').slice(0, 500), em: String(b.props.email || '').slice(0, 120), p: page, ts: b.ts || Date.now() });
      if (a.feedback.length > 100) a.feedback = a.feedback.slice(-100);
    }
    a.recent = a.recent || [];
    a.recent.push({ e: ev, p: page, r: b.ref || '', t: b.ts || Date.now() });
    if (a.recent.length > 60) a.recent = a.recent.slice(-60);
    a.pages = capObj(a.pages, 120); a.refs = capObj(a.refs, 80);
    a.events = capObj(a.events, 60); a.days = capDays(a.days, 90); a.uniq = capObj(a.uniq, 3000);
    a.updatedAt = Date.now();
    await kvPut(env, KV_KEYS.ANALYTICS, a);
  } catch (e) {}
}

// ============================================================
// Pass 240: customer auth (email + password). Cost = $0 (Cloudflare free tier).
// Passwords are NEVER stored plaintext — PBKDF2-HMAC-SHA256, 100k iterations,
// per-user random salt, hash stored as hex. Sessions are cryptographically
// random bearer tokens kept in KV with a TTL. HTTPS only (Cloudflare). This is
// a customer-facing signup system; it does not gate content (everything stays
// free), it enables saved watchlists / alerts / "my account".
// ============================================================
function bufToHex(buf) {
  const b = new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
}
function randomHex(nBytes) {
  const a = new Uint8Array(nBytes);
  crypto.getRandomValues(a);
  return bufToHex(a.buffer);
}
async function pbkdf2Hash(password, saltHex) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map(h => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return bufToHex(bits);
}
// Constant-time string compare so a timing side-channel can't leak the hash.
function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function normEmail(e) { return String(e || '').trim().toLowerCase(); }
function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254; }
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

async function getSessionEmail(env, request) {
  const auth = request.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const sess = await kvGet(env, 'session:' + m[1], null);
  if (!sess || !sess.email) return null;
  return sess.email;
}

// ============================================================
// Finnhub fetcher
// ============================================================
async function fetchFinnhubQuote(env, sym) {
  // Convert crypto to Binance proxy
  const fhSym = sym === 'BTC' ? 'BINANCE:BTCUSDT' : sym === 'ETH' ? 'BINANCE:ETHUSDT' : sym;
  const url = 'https://finnhub.io/api/v1/quote?symbol=' + encodeURIComponent(fhSym) + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    if (typeof j.c !== 'number' || j.c <= 0) return null;
    return {
      symbol: sym,
      last: j.c,
      prevClose: j.pc,
      dayHigh: j.h,
      dayLow: j.l,
      dayOpen: j.o,
      changePct: j.pc ? ((j.c - j.pc) / j.pc) * 100 : 0,
      ts: Date.now(),
      priceSource: 'finnhub',
      liveAt: Date.now()
    };
  } catch (e) {
    return null;
  }
}

// ============================================================
// Pass 248: REAL news + insider feeds (free tier, no per-customer key).
// The worker holds the Finnhub key as a secret, so these work for every
// visitor without anyone pasting a key into the browser. Both endpoints are
// on Finnhub's FREE tier (general/company news + SEC Form 3/4/5 insider
// transactions). Responses are edge-cached via caches.default (see routes),
// which costs ZERO KV writes and shields the 60-call/min rate limit.
// ============================================================
function normalizeNewsItem(n) {
  return {
    headline: String(n.headline || ''),
    summary: String(n.summary || ''),
    source: String(n.source || ''),
    url: String(n.url || ''),
    // Finnhub returns datetime in SECONDS; the browser pages expect ms.
    datetime: (Number(n.datetime) || 0) * 1000,
    related: String(n.related || ''),
    category: String(n.category || ''),
    image: String(n.image || '')
  };
}

async function fetchFinnhubNews(env, category) {
  if (!env.FINNHUB_API_KEY) return null;
  const cat = ['general', 'forex', 'crypto', 'merger'].includes(category) ? category : 'general';
  const url = 'https://finnhub.io/api/v1/news?category=' + cat + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    if (!Array.isArray(j)) return null;
    return j.filter(n => n && n.headline && n.url).slice(0, 80).map(normalizeNewsItem);
  } catch (e) { return null; }
}

async function fetchFinnhubCompanyNews(env, sym, days) {
  if (!env.FINNHUB_API_KEY) return null;
  const now = Date.now();
  const toStr = new Date(now).toISOString().slice(0, 10);
  const fromStr = new Date(now - (days || 14) * 86400000).toISOString().slice(0, 10);
  const url = 'https://finnhub.io/api/v1/company-news?symbol=' + encodeURIComponent(sym) +
    '&from=' + fromStr + '&to=' + toStr + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    if (!Array.isArray(j)) return null;
    return j.filter(n => n && n.headline && n.url).slice(0, 80).map(normalizeNewsItem);
  } catch (e) { return null; }
}

// Finnhub earnings calendar (free tier). Returns the upcoming reports in
// [from,to] with EPS/revenue estimates and the session (bmo/amc/dmh).
async function fetchFinnhubEarnings(env, fromStr, toStr) {
  if (!env.FINNHUB_API_KEY) return null;
  const url = 'https://finnhub.io/api/v1/calendar/earnings?from=' + fromStr + '&to=' + toStr +
    '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const arr = (j && Array.isArray(j.earningsCalendar)) ? j.earningsCalendar : null;
    if (!arr) return null;
    return arr.map(e => ({
      symbol: e.symbol,
      date: e.date,
      hour: e.hour || null,                       // bmo / amc / dmh
      epsEstimate: e.epsEstimate != null ? e.epsEstimate : null,
      epsActual: e.epsActual != null ? e.epsActual : null,
      revenueEstimate: e.revenueEstimate != null ? e.revenueEstimate : null,
      revenueActual: e.revenueActual != null ? e.revenueActual : null,
      quarter: e.quarter != null ? e.quarter : null,
      year: e.year != null ? e.year : null
    })).filter(e => e.symbol && e.date)
      // Pass 308: Finnhub returns date-DESCENDING and caps the payload at 1500
      // rows, so consumers led with names 2 weeks out (and a heavy week could
      // truncate the near-term dates entirely). Sort ascending: today first.
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.symbol < b.symbol ? -1 : 1));
  } catch (e) { return null; }
}

// SEC Form 3/4/5 insider transactions via Finnhub (free tier). transactionCode:
// P = open-market purchase, S = open-market sale, A = grant/award, M = option
// exercise, G = gift, F = tax withholding. We surface buy/sell by the sign of
// `change` (shares delta) and compute an approximate USD value.
async function fetchFinnhubInsider(env, sym) {
  if (!env.FINNHUB_API_KEY) return null;
  const url = 'https://finnhub.io/api/v1/stock/insider-transactions?symbol=' +
    encodeURIComponent(sym) + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const data = j && Array.isArray(j.data) ? j.data : [];
    return data.map(d => {
      const change = Number(d.change) || 0;
      const price = Number(d.transactionPrice) || 0;
      const code = String(d.transactionCode || '');
      return {
        name: String(d.name || ''),
        share: Number(d.share) || 0,        // shares held after the transaction
        change,                              // + = acquired, - = disposed
        filingDate: String(d.filingDate || ''),
        transactionDate: String(d.transactionDate || ''),
        transactionCode: code,
        transactionPrice: price,
        value: Math.round(Math.abs(change) * price),
        side: change > 0 ? 'BUY' : change < 0 ? 'SELL' : 'FLAT',
        openMarket: code === 'P' || code === 'S'   // P/S are the high-signal open-market trades
      };
    }).sort((a, b) => (b.filingDate || '').localeCompare(a.filingDate || '')).slice(0, 100);
  } catch (e) { return null; }
}

// Pass 287: analyst recommendation TRENDS from Finnhub's free tier - the monthly
// count of strongBuy/buy/hold/sell/strongSell ratings per symbol. This is NOT
// analyst price targets (Finnhub gates /stock/price-target behind a paid plan) -
// the page is honest about that. Routed through the worker (server-side key) so
// ticker.html / fundamentals.html can show real analyst recs to EVERY visitor
// without each browser needing its own Finnhub key - same move as /brain/insider.
async function fetchFinnhubRecommendations(env, sym) {
  if (!env.FINNHUB_API_KEY) return null;
  const url = 'https://finnhub.io/api/v1/stock/recommendation?symbol=' +
    encodeURIComponent(sym) + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const data = Array.isArray(j) ? j : [];
    return data.map(d => ({
      period: String(d.period || ''),
      strongBuy: Number(d.strongBuy) || 0,
      buy: Number(d.buy) || 0,
      hold: Number(d.hold) || 0,
      sell: Number(d.sell) || 0,
      strongSell: Number(d.strongSell) || 0
    })).sort((a, b) => (b.period || '').localeCompare(a.period || ''));
  } catch (e) { return null; }
}

// Pass 300: company profile + basic-financials metrics from Finnhub's free tier,
// worker-proxied so ticker.html / fundamentals.html render the full per-symbol
// view for EVERY visitor without a browser key (completes the pass-287 recs unlock).
async function fetchFinnhubProfile(env, sym) {
  if (!env.FINNHUB_API_KEY) return null;
  const url = 'https://finnhub.io/api/v1/stock/profile2?symbol=' +
    encodeURIComponent(sym) + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    // profile2 returns {} for unknown/unsupported symbols - treat as no data.
    if (!j || typeof j !== 'object' || !j.name) return null;
    return j;   // {name, ticker, exchange, country, currency, ipo, marketCapitalization, shareOutstanding, finnhubIndustry, weburl, logo, ...}
  } catch (e) { return null; }
}
async function fetchFinnhubMetrics(env, sym) {
  if (!env.FINNHUB_API_KEY) return null;
  const url = 'https://finnhub.io/api/v1/stock/metric?symbol=' +
    encodeURIComponent(sym) + '&metric=all&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || !j.metric || typeof j.metric !== 'object') return null;
    return j.metric;   // peTTM, psTTM, 52WeekHigh/Low, marketCapitalization, beta, margins, growth, roeTTM, ...
  } catch (e) { return null; }
}

// ===== Pass 289/290: REAL options chain (premiums + greeks + IV) =====
// Pass 290: CBOE's free delayed-quotes JSON is the DEFAULT provider, so real
// option premiums + greeks work for every visitor with NO key and NO account.
// A configured OPTIONS_API_KEY (+ OPTIONS_PROVIDER=tradier|polygon) upgrades to
// those feeds (e.g. real-time). Keys live SERVER-SIDE, like FINNHUB_API_KEY.
// Replaces the Black-Scholes ESTIMATES in options-lab with real mid prices.
function _optNum(x) { const n = Number(x); return Number.isFinite(n) ? n : null; }

async function fetchOptionsChain(env, sym, expiration) {
  const provider = (env.OPTIONS_PROVIDER || '').toLowerCase();
  try {
    if (provider === 'tradier' && env.OPTIONS_API_KEY) return await fetchTradierChain(env, sym, expiration);
    if (provider === 'polygon' && env.OPTIONS_API_KEY) return await fetchPolygonChain(env, sym, expiration);
    // Default: free CBOE delayed chain — no key, no account needed.
    return await fetchCboeOptionsChain(sym, expiration);
  } catch (e) { return null; }
}

// Parse an OCC option symbol (e.g. "NVDA260821P00420000") -> {expiration,type,strike}.
// Layout: ROOT + YYMMDD + C|P + strike*1000 (8 digits). Root length varies, so
// anchor on the trailing 15 chars.
function parseOccSymbol(occ) {
  const m = String(occ || '').match(/(\d{6})([CP])(\d{8})$/);
  if (!m) return null;
  return {
    expiration: '20' + m[1].slice(0, 2) + '-' + m[1].slice(2, 4) + '-' + m[1].slice(4, 6),
    type: m[2] === 'C' ? 'call' : 'put',
    strike: parseInt(m[3], 10) / 1000
  };
}

// CBOE delayed options (free, no key, ~15-min delayed) — includes greeks + IV.
// Returns the FULL chain filtered to `expiration` when given.
async function fetchCboeOptionsChain(sym, expiration) {
  const url = 'https://cdn.cboe.com/api/global/delayed_quotes/options/' +
    encodeURIComponent(String(sym).toUpperCase()) + '.json';
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) return null;
  const j = await r.json();
  const rows = j && j.data && Array.isArray(j.data.options) ? j.data.options : [];
  if (!rows.length) return null;
  const expSet = new Set();
  const contracts = [];
  for (const o of rows) {
    const p = parseOccSymbol(o.option);
    if (!p) continue;
    if (expiration && p.expiration !== expiration) continue;
    expSet.add(p.expiration);
    const bid = _optNum(o.bid), ask = _optNum(o.ask);
    let mid = (bid != null && ask != null && ask > 0) ? (bid + ask) / 2 : _optNum(o.last_trade_price);
    contracts.push({
      type: p.type, strike: p.strike, expiration: p.expiration,
      bid, ask, mid, last: _optNum(o.last_trade_price), iv: _optNum(o.iv),
      delta: _optNum(o.delta), gamma: _optNum(o.gamma), theta: _optNum(o.theta), vega: _optNum(o.vega),
      oi: _optNum(o.open_interest), volume: _optNum(o.volume)
    });
  }
  if (!contracts.length) return null;
  return { provider: 'CBOE', delayedMin: 15, underlying: sym, expirations: [...expSet].sort(), contracts };
}

// Polygon.io v3 options snapshot — OPRA-licensed bid/ask/greeks/IV. Options
// Starter ($29/mo) is 15-min delayed, which is fine for a swing horizon.
async function fetchPolygonChain(env, sym, expiration) {
  let u = 'https://api.polygon.io/v3/snapshot/options/' + encodeURIComponent(sym) +
    '?limit=250&apiKey=' + encodeURIComponent(env.OPTIONS_API_KEY);
  if (expiration) u += '&expiration_date=' + encodeURIComponent(expiration);
  const r = await fetch(u);
  if (!r.ok) return null;
  const j = await r.json();
  const rows = Array.isArray(j.results) ? j.results : [];
  if (!rows.length) return null;
  const expSet = new Set();
  const contracts = [];
  for (const c of rows) {
    const d = c.details || {}, q = c.last_quote || {}, g = c.greeks || {}, day = c.day || {};
    if (d.expiration_date) expSet.add(d.expiration_date);
    const bid = _optNum(q.bid), ask = _optNum(q.ask);
    let mid = (bid != null && ask != null && ask > 0) ? (bid + ask) / 2 : _optNum(q.midpoint);
    if (mid == null) mid = _optNum(day.close);
    contracts.push({
      type: d.contract_type, strike: _optNum(d.strike_price), expiration: d.expiration_date,
      bid, ask, mid, last: _optNum(day.close), iv: _optNum(c.implied_volatility),
      delta: _optNum(g.delta), gamma: _optNum(g.gamma), theta: _optNum(g.theta), vega: _optNum(g.vega),
      oi: _optNum(c.open_interest), volume: _optNum(day.volume)
    });
  }
  return { provider: 'polygon', delayedMin: 15, underlying: sym, expirations: [...expSet].sort(), contracts };
}

// Tradier markets options chains — real-time for brokerage-account holders, free
// if you already trade there. OPTIONS_TRADIER_BASE can point at the sandbox.
async function fetchTradierChain(env, sym, expiration) {
  const base = env.OPTIONS_TRADIER_BASE || 'https://api.tradier.com';
  const headers = { 'Authorization': 'Bearer ' + env.OPTIONS_API_KEY, 'Accept': 'application/json' };
  let exp = expiration;
  if (!exp) {
    const er = await fetch(base + '/v1/markets/options/expirations?symbol=' + encodeURIComponent(sym), { headers });
    if (!er.ok) return null;
    const ej = await er.json();
    let dates = ((ej.expirations || {}) || {}).date || [];
    dates = Array.isArray(dates) ? dates : [dates];
    exp = dates[0];
    if (!exp) return null;
  }
  const r = await fetch(base + '/v1/markets/options/chains?symbol=' + encodeURIComponent(sym) +
    '&expiration=' + encodeURIComponent(exp) + '&greeks=true', { headers });
  if (!r.ok) return null;
  const j = await r.json();
  let opts = ((j.options || {}) || {}).option || [];
  opts = Array.isArray(opts) ? opts : [opts];
  if (!opts.length) return null;
  const contracts = opts.map(o => {
    const g = o.greeks || {};
    const bid = _optNum(o.bid), ask = _optNum(o.ask);
    let mid = (bid != null && ask != null && ask > 0) ? (bid + ask) / 2 : _optNum(o.last);
    return {
      type: o.option_type, strike: _optNum(o.strike), expiration: o.expiration_date,
      bid, ask, mid, last: _optNum(o.last),
      iv: _optNum(g.mid_iv != null ? g.mid_iv : g.smv_vol),
      delta: _optNum(g.delta), gamma: _optNum(g.gamma), theta: _optNum(g.theta), vega: _optNum(g.vega),
      oi: _optNum(o.open_interest), volume: _optNum(o.volume)
    };
  });
  return { provider: 'tradier', delayedMin: 0, underlying: sym, expirations: [exp], contracts };
}

// Pass 230: live quote from Yahoo's v8 chart — returns the same shape as
// fetchFinnhubQuote PLUS real volume. Finnhub's /quote endpoint has no volume
// field, so before this the live RVOL feature (f[6]) was always fed 0 even
// though the model trains on real volume from Yahoo history — a dead signal in
// production. Yahoo's in-progress daily bar carries today's cumulative volume
// (and is already the reliable historical source from this Worker).
async function fetchYahooQuote(sym) {
  let yhSym = sym;
  if (sym === 'BTC') yhSym = 'BTC-USD';
  else if (sym === 'ETH') yhSym = 'ETH-USD';
  else if (sym === 'VIX') yhSym = '^VIX';
  // Pass 283: VIX complex as on-demand caret indices (NOT in UNIVERSE - these are
  // non-tradeable vol indices; keeping them out of the brain universe avoids
  // polluting /brain/signals + training. They are fetchable via /brain/quotes only.
  else if (sym === 'VIX9D') yhSym = '^VIX9D';
  else if (sym === 'VIX3M') yhSym = '^VIX3M';
  else if (sym === 'VIX6M') yhSym = '^VIX6M';
  else if (sym === 'VXN') yhSym = '^VXN';
  else if (sym === 'VVIX') yhSym = '^VVIX';
  // Pass 283: tail-risk indices + treasury yields (also on-demand only, not in
  // UNIVERSE). SKEW = CBOE tail-risk; TNX/IRX/FVX/TYX = 10y/13wk/5y/30y yields x10.
  else if (sym === 'SKEW') yhSym = '^SKEW';
  else if (sym === 'TNX') yhSym = '^TNX';
  else if (sym === 'IRX') yhSym = '^IRX';
  else if (sym === 'FVX') yhSym = '^FVX';
  else if (sym === 'TYX') yhSym = '^TYX';
  const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yhSym) + '?range=5d&interval=1d';
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json'
      }
    });
    if (!r.ok) return null;
    const j = await r.json();
    const result = j && j.chart && j.chart.result && j.chart.result[0];
    // Pass-332: worker/src/quote.js. After the close Yahoo's daily bar for today has close = null; the old inline code
    // then measured the move from two sessions back and showed the prior day's range (SPY -2.27% vs -1.91% on 11/16).
    const d = dailyQuoteFromChart(result, { crypto: /-USD$/.test(yhSym) });
    if (!d) return null;
    return {
      symbol: sym,
      last: d.last,
      prevClose: d.prevClose,
      dayHigh: d.dayHigh,
      dayLow: d.dayLow,
      dayOpen: d.dayOpen,
      volume: d.volume,                // real live volume
      changePct: d.changePct,
      session: d.session,              // ET date of the quote's session (null for crypto)
      ts: Date.now(),
      priceSource: 'yahoo',
      liveAt: Date.now()
    };
  } catch (e) {
    return null;
  }
}

// Pass 230: live-quote resolver. Yahoo first (reliable from this Worker AND
// carries volume), Finnhub as a price-only fallback so a Yahoo hiccup never
// blanks the tick. The fallback path still has volume=0, but that's strictly
// better than the prior Finnhub-only path that NEVER had volume.
async function fetchLiveQuote(env, sym) {
  const y = await fetchYahooQuote(sym);
  if (y && typeof y.last === 'number' && y.last > 0) return y;
  return await fetchFinnhubQuote(env, sym);
}

// Server-side historical fetcher. Tries Stooq first (free, no auth, no CORS
// here because we're server-side). Falls back to Finnhub /stock/candle if a
// paid Finnhub plan is configured. Pass 188: Finnhub free tier returns 403
// on /stock/candle, verified live. Stooq works fine from a server.
const STOOQ_MAP = {
  SPY:'spy.us', QQQ:'qqq.us', IWM:'iwm.us', DIA:'dia.us',
  AAPL:'aapl.us', NVDA:'nvda.us', TSLA:'tsla.us', MSFT:'msft.us',
  META:'meta.us', AMZN:'amzn.us', GOOGL:'googl.us', AMD:'amd.us',
  BTC:'btcusd', ETH:'ethusd', VIX:'^vix',
  GLD:'gld.us', TLT:'tlt.us', USO:'uso.us', SMCI:'smci.us',
  PLTR:'pltr.us', COIN:'coin.us', MARA:'mara.us', RIVN:'rivn.us',
  XLE:'xle.us', BABA:'baba.us', SHOP:'shop.us', CRM:'crm.us', UBER:'uber.us',
  SLV:'slv.us', UNG:'ung.us', DBA:'dba.us',
  FXI:'fxi.us', MCHI:'mchi.us', EWJ:'ewj.us', EWG:'ewg.us', EWU:'ewu.us',
  INDA:'inda.us', EWZ:'ewz.us', EWY:'ewy.us', EWT:'ewt.us',
  EEM:'eem.us', EFA:'efa.us', VEA:'vea.us', VWO:'vwo.us',
  UUP:'uup.us', FXE:'fxe.us', FXY:'fxy.us', FXB:'fxb.us', FXC:'fxc.us',
  FXA:'fxa.us', FXF:'fxf.us', SHY:'shy.us', IEF:'ief.us', TBT:'tbt.us',
  HYG:'hyg.us', LQD:'lqd.us', TIP:'tip.us', VXX:'vxx.us', UVXY:'uvxy.us',
  VNQ:'vnq.us', NFLX:'nflx.us', ORCL:'orcl.us', AVGO:'avgo.us', MU:'mu.us',
  JPM:'jpm.us', BAC:'bac.us', GS:'gs.us', XLF:'xlf.us', XLK:'xlk.us',
  XLV:'xlv.us', XLY:'xly.us', XLP:'xlp.us', XLI:'xli.us', XLU:'xlu.us',
  XLC:'xlc.us', XLB:'xlb.us', XLRE:'xlre.us'
};

async function fetchStooqHistorical(sym, days) {
  const stooqSym = STOOQ_MAP[sym];
  if (!stooqSym) return null;
  const url = 'https://stooq.com/q/d/l/?s=' + encodeURIComponent(stooqSym) + '&i=d';
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; bpleone-brain/1.0)' }
    });
    if (!r.ok) return null;
    const text = await r.text();
    if (text.length < 50 || !text.includes('Date,Open')) return null;
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) return null;
    const out = [];
    const start = Math.max(1, lines.length - days);
    for (let i = start; i < lines.length; i++) {
      const cols = lines[i].split(',');
      if (cols.length < 5) continue;
      const close = parseFloat(cols[4]);
      if (!isFinite(close) || close <= 0) continue;
      out.push({
        ts: new Date(cols[0]).getTime(),
        close,
        open: parseFloat(cols[1]) || close,
        high: parseFloat(cols[2]) || close,
        low: parseFloat(cols[3]) || close,
        volume: parseInt(cols[5]) || 0
      });
    }
    return out.length > 0 ? out : null;
  } catch (e) {
    return null;
  }
}

// Pass 189: Yahoo Finance v8 chart API. Works from Cloudflare Workers
// (server-side, no CORS), no auth required, generous rate limits.
// PRIMARY historical fetcher — Stooq + Finnhub are fallbacks.
async function fetchYahooHistorical(sym, days) {
  // Yahoo uses ticker symbols mostly as-is, except crypto needs -USD suffix
  let yhSym = sym;
  if (sym === 'BTC') yhSym = 'BTC-USD';
  else if (sym === 'ETH') yhSym = 'ETH-USD';
  else if (sym === 'VIX') yhSym = '^VIX';
  // Pass-335: the same caret indices fetchYahooQuote serves (vol complex, SKEW, Treasury yields), so /brain/history can
  // give a month of yields for the Macro page's curve (it asked Yahoo for "TNX", a different symbol).
  else if (['VIX9D', 'VIX3M', 'VIX6M', 'VXN', 'VVIX', 'SKEW', 'TNX', 'IRX', 'FVX', 'TYX'].includes(sym)) yhSym = '^' + sym;
  const rangeStr = days > 365 ? '5y' : (days > 90 ? '1y' : (days > 30 ? '3mo' : '1mo'));
  const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yhSym) + '?range=' + rangeStr + '&interval=1d';
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json'
      }
    });
    if (!r.ok) return null;
    const j = await r.json();
    const result = j && j.chart && j.chart.result && j.chart.result[0];
    if (!result || !result.timestamp) return null;
    const ts = result.timestamp;
    const quote = result.indicators && result.indicators.quote && result.indicators.quote[0];
    if (!quote || !quote.close) return null;
    const out = [];
    for (let i = 0; i < ts.length; i++) {
      const c = quote.close[i];
      if (c == null || !isFinite(c) || c <= 0) continue;
      out.push({
        ts: ts[i] * 1000,
        close: c,
        open: quote.open[i] || c,
        high: quote.high[i] || c,
        low: quote.low[i] || c,
        volume: quote.volume[i] || 0
      });
    }
    return out.length > 0 ? out.slice(-days) : null;
  } catch (e) {
    return null;
  }
}

async function fetchFinnhubCandles(env, sym, days) {
  // Only useful on paid Finnhub plans. Free tier returns 403.
  if (!env.FINNHUB_API_KEY) return null;
  const fhSym = sym === 'BTC' ? 'BINANCE:BTCUSDT' : sym === 'ETH' ? 'BINANCE:ETHUSDT' : sym;
  const now = Math.floor(Date.now() / 1000);
  const from = now - days * 86400;
  const url = 'https://finnhub.io/api/v1/stock/candle?symbol=' + encodeURIComponent(fhSym) + '&resolution=D&from=' + from + '&to=' + now + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    if (j.s !== 'ok' || !Array.isArray(j.c)) return null;
    return j.c.map((c, i) => ({
      ts: j.t[i] * 1000,
      close: c,
      open: j.o[i] || c,
      high: j.h[i] || c,
      low: j.l[i] || c,
      volume: j.v[i] || 0
    }));
  } catch (e) {
    return null;
  }
}

// Try Yahoo first (most reliable from Cloudflare Workers, no auth, no CORS
// issue here because we're server-side). Falls back to Stooq, then Finnhub.
async function fetchHistoricalBars(env, sym, days) {
  const yahooResult = await fetchYahooHistorical(sym, days);
  // Pass-336: name the source on the array, so the retrain can mark Yahoo's finished daily bars final (below).
  if (yahooResult && yahooResult.length > 0) { yahooResult.src = 'yahoo'; return yahooResult; }
  const stooqResult = await fetchStooqHistorical(sym, days);
  if (stooqResult && stooqResult.length > 0) return stooqResult;
  return await fetchFinnhubCandles(env, sym, days);
}

// Pass 209: market-hours check. US equity regular session is 9:30am - 4:00pm ET,
// Mon-Fri. Outside that window, Finnhub quotes barely move (post-market trades on
// some names but most symbols are flat). The cron tick was firing 1,440 times/day
// regardless, doing 4 KV reads + 3-4 KV writes + 12 Finnhub calls + a full
// 12,000-entry journal parse/serialize each time. ~70% of those ticks ran during
// closed market and accomplished nothing. Pre-market and after-hours allowance
// is kept narrow (8am-5pm ET) since we mostly care about regular-session data.
function isMarketLikelyOpen() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short', hour12: false, hour: '2-digit', minute: '2-digit'
  }).formatToParts(new Date());
  let dow = '', hh = 0, mm = 0;
  for (const p of parts) {
    if (p.type === 'weekday') dow = p.value;
    if (p.type === 'hour') hh = parseInt(p.value, 10) % 24;
    if (p.type === 'minute') mm = parseInt(p.value, 10);
  }
  if (dow === 'Sat' || dow === 'Sun') return false;
  // Pass-335: NYSE holidays (worker/src/calendar.js). Without this the tick ran on closed days on the last session's
  // quotes: a copied day-bar and a full day of calls at the prior close on 6/19, 7/3, 9/7 and 11/26/2026.
  if (!isNyseTradingDay(etDayKey(Date.now()))) return false;
  const t = hh + mm / 60;
  // 8:00am ET (pre-market activity starts) to 5:00pm ET (post-market close)
  return t >= 8 && t < 17;
}

// ============================================================
// Tick handler — runs every minute on cron
// ============================================================
// Pass 231: unusual-volume + brain-conviction signal for the scanner. This is
// the equity-side "whale proxy": institutional accumulation/distribution shows
// up as relative-volume (RVOL) surges, and we pair that with the brain's
// 5-day directional conviction to emit a plain BUY / SELL / WATCH / HOLD call.
// RVOL is time-of-day normalized: today's cumulative volume is projected to a
// full session (vol / fraction-of-day-elapsed) before comparing to the trailing
// average, so "2x normal by 11am" isn't undercounted. NOTE: this is volume +
// price action on free data, NOT options-flow whale prints (those need a paid
// OPRA feed). It's the real, honest TA version of unusual activity.
function computeSignal(sym, q, history, predProb, dayKey) {
  const prior = (Array.isArray(history) ? history : [])
    .filter(b => b.dayKey !== dayKey && (b.volume || 0) > 0).slice(-20);
  let rvol = null;
  if (prior.length >= 5) {
    const avgVol = prior.reduce((s, b) => s + (b.volume || 0), 0) / prior.length;
    const curVol = q.volume || 0;
    // Pass 306 (CRITICAL honesty fix): NO RVOL before the RTH open. The cron runs
    // from 8:00 ET, but Yahoo's pre-open "volume" is the PRIOR session's full-day
    // total - projecting it with the 0.1 floor fabricated 5-12x "unusual volume"
    // (and fabricated BUY/SELL reasons in /brain/picks) on most of the universe
    // every morning 8:00-9:30 ET. Pre-open, today's session volume simply does
    // not exist yet: rvol stays null and volume-based signals stay quiet. The
    // 0.1 floor also over-amplified the opening auction, so require >=30 min of
    // real session (frac >= 30/390) before projecting.
    const hNow = etHour();
    if (avgVol > 0 && curVol > 0 && hNow >= 10) {
      const frac = Math.max(30 / 390, Math.min(1, (hNow - 9.5) / 6.5));  // fraction of RTH elapsed
      rvol = (curVol / frac) / avgVol;
    }
  }
  const conviction = Math.abs(predProb - 0.5) * 2;   // 0..1
  const strongUp = predProb >= 0.55;
  const strongDown = predProb <= 0.45;
  const rv = rvol || 0;
  let signal = 'HOLD', reason = 'no edge';
  if (strongUp && rv >= 1.5) { signal = 'BUY'; reason = rv.toFixed(1) + '× normal volume + brain ' + Math.round(predProb * 100) + '% up (accumulation)'; }
  else if (strongDown && rv >= 1.5) { signal = 'SELL'; reason = rv.toFixed(1) + '× normal volume + brain ' + Math.round((1 - predProb) * 100) + '% down (distribution)'; }
  else if (rv >= 2.5) { signal = 'WATCH'; reason = rv.toFixed(1) + '× normal volume, direction unclear (' + Math.round(predProb * 100) + '% up)'; }
  else if (strongUp) { signal = 'LEAN BUY'; reason = 'brain ' + Math.round(predProb * 100) + '% up, volume normal'; }
  else if (strongDown) { signal = 'LEAN SELL'; reason = 'brain ' + Math.round((1 - predProb) * 100) + '% down, volume normal'; }
  const rank = conviction * Math.min(rv || 1, 5);    // alpha rank = conviction x unusualness

  // Pass 241: "large trades before close" detector. In the final trading hour
  // (>= 3pm ET) heavy projected volume means big size is still hitting the tape
  // late in the session — the free-data proxy for institutional positioning
  // into the close (the honest equivalent of an MOC/closing-imbalance read).
  // intoClose fires when power-hour RVOL is unusually high; direction comes from
  // the day's move (price up into heavy volume = accumulation; down = distribution).
  const h = etHour();
  const powerHour = h >= 15 && h < 16.25;   // 3:00-4:15pm ET (incl. a little post-close slack)
  let intoClose = false, closeNote = null;
  if (powerHour && rv >= 2) {
    intoClose = true;
    const chg = q.changePct || 0;
    const dir = chg >= 0.3 ? 'accumulation (price up into heavy close volume)'
              : chg <= -0.3 ? 'distribution (price down into heavy close volume)'
              : 'churning (heavy close volume, flat price)';
    closeNote = rv.toFixed(1) + '× normal volume in the final hour — ' + dir;
  }

  return {
    sym, last: q.last, changePct: +(q.changePct || 0).toFixed(2),
    rvol: rvol != null ? +rvol.toFixed(2) : null,
    predProb: +predProb.toFixed(4), dirUp: predProb >= 0.5,
    conviction: +conviction.toFixed(3), signal, reason,
    rank: +rank.toFixed(4),
    powerHour, intoClose, closeNote,   // pass 241: large-trades-before-close
    ts: Date.now()
  };
}

async function tick(env) {
  const startTs = Date.now();

  // Pass 221: honor a pending journal-clear FIRST, before the market-hours
  // gate. The bootstrap can't reliably clear the journal itself — a
  // concurrent cron tick reads the old journal into memory before the
  // bootstrap's write commits, then overwrites it on save (KV last-write-
  // wins). So the bootstrap sets a flag and we apply it here. Doing this
  // ABOVE the market gate means an off-hours clear request still gets
  // honored within ~60s instead of waiting for the next market open.
  const clearFlag = await kvGet(env, KV_KEYS.CLEAR_FLAG, null);
  if (clearFlag) {
    await kvPut(env, KV_KEYS.JOURNAL, []);
    await kvPut(env, KV_KEYS.CLEAR_FLAG, null);  // consume the flag
  }

  // Pass 209: market-hours early exit. Saves ~70% of daily cost.
  // We still record a lastTick stamp so brain-proof's "lastTickAgo" doesn't
  // show "never" overnight, but skip the heavy reads/writes/Finnhub calls.
  if (!isMarketLikelyOpen()) {
    // Pass 244 (KV BUDGET — self-sustaining on free tier): the cron fires every
    // minute, but writing LAST_TICK every minute while the market is CLOSED
    // burned ~900 writes/day off-hours + ~2,880/weekend — blowing past the free
    // KV cap of 1,000 writes/day, after which writes silently fail and the brain
    // stops persisting. Nothing changes off-hours, so only refresh the heartbeat
    // twice an hour (at :00 and :30). Cuts off-hours writes ~900 -> ~48/day.
    const minNow = new Date().getUTCMinutes();
    if (minNow % 30 === 0 || clearFlag) {
      await kvPut(env, KV_KEYS.LAST_TICK, {
        ts: Date.now(), syms_updated: 0, errors: 0, captured: 0, resolved: 0, trained: 0,
        durationMs: Date.now() - startTs, skipped_market_closed: true, journal_cleared: !!clearFlag
      });
    }
    return { ok: true, skipped: 'market-closed', journal_cleared: !!clearFlag };
  }

  let [journal, model, lastTick, barsHistory, platt, signalsSnap, liveCal] = await Promise.all([
    kvGet(env, KV_KEYS.JOURNAL, []),  // re-read: reflects the clear above if it fired
    kvGet(env, KV_KEYS.MODEL, newModel()),
    kvGet(env, KV_KEYS.LAST_TICK, { ts: 0, syms_updated: 0, errors: 0 }),
    kvGet(env, KV_KEYS.BARS_HISTORY, {}),  // pass 193: per-sym recent bars
    kvGet(env, KV_KEYS.PLATT, null),      // pass 213: Platt calibration params
    kvGet(env, KV_KEYS.SIGNALS, { updatedAt: 0, signals: {} }),  // pass 231: scanner snapshot
    kvGet(env, KV_KEYS.LIVE_CAL, null)    // pass 333: live self-calibration
  ]);
  const signalsMap = (signalsSnap && signalsSnap.signals) ? signalsSnap.signals : {};
  const journalClearedThisTick = !!clearFlag;

  // Pass 188: rotate through universe over multiple ticks to stay under
  // Finnhub free tier's 60-calls/min rate limit. Browser pages may also be
  // calling Finnhub, so we conservatively fetch 12 symbols per minute = 720
  // calls/hour, leaving headroom for browser usage.
  const tickIndex = Math.floor(Date.now() / 60000) % Math.ceil(UNIVERSE.length / 12);
  const start = tickIndex * 12;
  const slice = UNIVERSE.slice(start, start + 12);

  // Fetch the slice in parallel (pass 230: Yahoo-primary so we get real volume)
  const quotePromises = slice.map(s => fetchLiveQuote(env, s));
  const quotes = await Promise.all(quotePromises);
  const byMap = {};
  let okCount = 0, errCount = 0;
  for (let i = 0; i < slice.length; i++) {
    if (quotes[i]) { byMap[slice[i]] = quotes[i]; okCount++; }
    else errCount++;
  }
  const vix = (byMap.VIX && byMap.VIX.last) || 18;

  // Pass 193: update per-symbol bar history. New "bar" added when the
  // current ET day differs from the last stored bar's day. Within the same
  // day, we just update the latest bar's close/high/low/volume.
  function todayET() {
    const d = new Date();
    const et = new Date(d.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    return et.getUTCFullYear() * 10000 + (et.getUTCMonth() + 1) * 100 + et.getUTCDate();
  }
  const dayKey = todayET();

  // Capture: one entry per symbol with valid quote (only this tick's slice)
  let captured = 0;
  // Pass 209: only persist BARS_HISTORY when a brand-new day-bar gets pushed.
  // Intraday updates (close/high/low changing within today's bar) still happen
  // in-memory for THIS tick's predictions but don't trigger a fresh KV write.
  // The features for the next tick are reconstructed from the live quote +
  // last-saved bars, so we don't lose any signal — just stop paying for a
  // 17,000-element BARS_HISTORY KV write 1,400 times/day.
  let barsHistoryDirty = false;
  // Pass 333: seed bar history for names without enough bars (new UNIVERSE
  // members would otherwise run on degenerate features for ~3 weeks). Real
  // Yahoo daily bars only; bounded to 2 fetches per tick.
  {
    let seeded = 0;
    const etKey = t => { const e = new Date(new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York' })); return e.getUTCFullYear() * 10000 + (e.getUTCMonth() + 1) * 100 + e.getUTCDate(); };
    for (const sym of slice) {
      if (seeded >= 2) break;
      if (Array.isArray(barsHistory[sym]) && barsHistory[sym].length >= 14) continue;
      const hist = await fetchYahooHistorical(sym, 60);
      seeded++;
      if (!Array.isArray(hist) || hist.length < 14) continue;
      barsHistory[sym] = hist.slice(-LIVE_BARS).map(b => ({ ts: b.ts, dayKey: etKey(b.ts), open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }));
      barsHistoryDirty = true;
    }
  }
  for (const sym of slice) {
    const q = byMap[sym];
    if (!q) continue;
    // Pass 226: capture at most ONCE PER SYMBOL PER ET TRADING DAY (was a
    // 5-minute window). This brain predicts a 5-TRADING-day forward move
    // (bootstrap FWD_DAYS=5 on daily bars), so capturing the same symbol every
    // ~6 minutes produced ~90 near-identical rows/day that ALL resolve to the
    // SAME 5-day outcome — i.e. the live trainer saw a single (symbol, week)
    // observation ~90x, massively overweighting whichever names moved that
    // week, and flooding the 35k journal so it held only ~5 days before
    // eviction (too short for the 5-day horizon to even resolve safely). One
    // capture per ET day matches the daily-bar cadence the model was
    // bootstrapped on, makes each live sample a genuinely independent
    // observation, and lets the journal hold ~a year of history.
    // Pass 230: update bar history EVERY tick (tracks today's GROWING volume +
    // intraday high/low). This MUST run before the once-per-day capture guard
    // below — otherwise the day-bar would freeze at first-capture-time volume
    // and the unusual-volume scanner would never see intraday accumulation.
    if (!barsHistory[sym]) barsHistory[sym] = [];
    const history = barsHistory[sym];
    const lastBar = history.length > 0 ? history[history.length - 1] : null;
    // Pass-335: the quote's own session (ET date of Yahoo's regularMarketTime). After the open it is today; if it is
    // still an earlier date the name has not traded today (an unscheduled closure the calendar does not know, or a
    // halt), so no day-bar is pushed and no call is logged on a stale price. Finnhub quotes carry no session.
    const staleSession = !!(q.session && Number(String(q.session).replace(/-/g, '')) !== dayKey);
    if (lastBar && lastBar.dayKey === dayKey) {
      // Same day — update existing bar in memory only; do NOT mark dirty
      lastBar.close = q.last;
      if (q.dayHigh && q.dayHigh > lastBar.high) lastBar.high = q.dayHigh;
      if (q.dayLow && q.dayLow < lastBar.low) lastBar.low = q.dayLow;
      lastBar.volume = q.volume || lastBar.volume || 0;
    } else if (etHour() >= 9.5 && !staleSession) {
      // New day — push a new bar; this changes the persistent shape so flush.
      // Pass 306 (data-integrity fix): only AFTER the RTH open. The cron starts
      // at 8:00 ET, but pre-open Yahoo still reports the PRIOR session's
      // dayOpen/dayHigh/dayLow — so the first pre-market tick was stamping
      // yesterday's OHLC onto today's dayKey. open was never corrected and
      // high/low only ratchet outward, corrupting range/ATR/vol-regime features
      // on every gap day (in the TRAINING path) and serving wrong bars to the
      // scanner pages. Pre-open, today's bar simply doesn't exist yet; the
      // prior-day bars in history remain correctly usable (their dayKey differs).
      history.push({
        ts: Date.now(),
        dayKey,
        open: q.dayOpen || q.last,
        high: q.dayHigh || q.last,
        low: q.dayLow || q.last,
        close: q.last,
        volume: q.volume || 0
      });
      // Cap history at 40 bars per symbol (enough for 20-day momentum)
      if (history.length > LIVE_BARS) history.splice(0, history.length - LIVE_BARS);
      barsHistoryDirty = true;
    }

    // Pass 231: compute features + calibrated prob for EVERY in-slice symbol
    // every tick, and refresh its scanner signal — so the unusual-volume scanner
    // stays intraday-fresh (each symbol updates as it rotates, ~every 6 min).
    // These are reused for the once-per-day journal capture below (no recompute).
    const features = extractRichFeatures(q, history, { vix });
    const rawP = predict(model, features);                 // pure global model output
    const adjP = applySymBias(rawP, sym, model);            // pass 234: per-symbol recalibration
    const p = applyPlatt(adjP, platt);                      // pass 213: global calibration -> final
    // Pass 333: the scanner/picks see the LIVE-calibrated probability (earned
    // confidence); the journal keeps the model's own p so grading and the next
    // calibration fit still measure the model itself.
    const pBroadcast = (liveCal && liveCal.n >= 300) ? applyLiveCalibration(adjP, liveCal) : p;
    signalsMap[sym] = computeSignal(sym, q, history, pBroadcast, dayKey);
    signalsMap[sym].predProbModel = +p.toFixed(4);
    signalsMap[sym].calibrated = !!(liveCal && liveCal.n >= 300);

    // Pass 226/230: capture ONE journal entry per symbol per ET trading day,
    // taken LATE in the session (>= 3pm ET) so the snapshot's price, volume
    // (RVOL) and intraday range match the near-complete daily bar the model was
    // bootstrapped on (the bootstrap enters at each day's CLOSE). Capturing at
    // the 8am pre-market open gave a thin pre-market price and ~0 volume — a
    // train/serve skew on top of a bad entry. Bars (above) still update all day.
    const lastCap = journal.filter(e => e.sym === sym).slice(-1)[0];
    if (lastCap && lastCap.dayKey === dayKey) continue;  // already captured today
    if (etHour() < 15) continue;                          // wait for the near-close snapshot
    if (staleSession) continue;                           // pass-335: not traded today -> no call on a stale price

    journal.push({
      id: 'w-' + Date.now() + '-' + sym + '-' + Math.random().toString(36).slice(2, 6),
      ts: Date.now(),
      sym,
      entryPx: q.last,
      features,
      predProb: p,           // calibrated (Platt-applied) prob — trade on this
      predProbRaw: rawP,     // raw model output — for diagnostics
      plattApplied: !!platt && typeof platt.a === 'number',
      priceSource: (q.priceSource || 'finnhub') + '-worker',  // pass 230: yahoo or finnhub
      regime: vix > 25 ? 'volatile_bear' : (q.changePct > 0 ? 'trending_bull' : 'choppy'),
      resolved: { short: false, mid: false, long: false },
      dayKey,                          // pass 226: ET trading day, for once-per-day dedup
      bars_in_history: history.length  // for debugging
    });
    captured++;
  }

  // Resolve: any entry where (now - ts) >= horizon, and we have current price
  let resolved = 0, trained = 0;
  const liveBatch = [];   // pass-333: this tick's graded 5-day calls, learned from together below
  const HORIZON_MIN_MOVE = { short: 0.003, mid: 0, long: 0.03 };  // pass 264: mid (5d) -> DENSE label (every move trains on its real direction). Backtest showed dense direction (52.4%) beats the +-1% threshold (45.5%). Must match the bootstrap LABEL_THRESHOLD below.
  for (const entry of journal) {
    if (!entry.resolved) entry.resolved = { short: false, mid: false, long: false };
    ['short', 'mid', 'long'].forEach(horizon => {
      if (entry.resolved[horizon]) return;
      const ageH = (Date.now() - entry.ts) / 3600000;
      if (ageH < HORIZON_HOURS[horizon]) return;
      const cur = byMap[entry.sym];
      if (!cur) return;
      const ret = (cur.last - entry.entryPx) / entry.entryPx;
      const predUp = entry.predProb >= 0.5;
      const wentUp = ret > HORIZON_MIN_MOVE[horizon];
      const wentDown = ret < -HORIZON_MIN_MOVE[horizon];
      let outcome;
      if (Math.abs(ret) < HORIZON_MIN_MOVE[horizon]) outcome = 'flat';
      else if ((predUp && wentUp) || (!predUp && wentDown)) outcome = 'correct';
      else outcome = 'wrong';
      entry.resolved[horizon] = outcome;
      // Pass-328: keep the price and time each graded 5-day call was settled at, so the published
      // record can be checked against prices, not just "correct"/"wrong" (~45 bytes; the journal at its
      // 35,000 cap stays near 22 MB, under KV's 25 MiB value limit).
      if (horizon === 'mid') { entry.exitPx5 = Math.round(cur.last * 10000) / 10000; entry.exitTs5 = Date.now(); }
      // Pass 218 (CRITICAL): train on MID (5-day) horizon outcomes, not SHORT.
      // The bootstrap labels are 5-day forward direction at ±1pp threshold
      // (pass 206). Training the live loop on 1-day outcomes was producing a
      // 1-day-direction model that disagreed with the 5-day-direction model
      // the bootstrap fit. Two heads on different time horizons fighting each
      // other on every capture/resolve cycle. Now both speak the same
      // language: 5-day direction at ±1pp (HORIZON_MIN_MOVE.mid = 0.01).
      if (outcome !== 'flat' && horizon === 'mid') {
        const label = outcome === 'correct' ? (predUp ? 1 : 0) : (predUp ? 0 : 1);
        // Pass-335: a call logged on a closed day (6/19, 7/3, 9/7, 11/26/2026, before the holiday gate) copies the prior
        // session's call; it stays in the journal and is graded, but the model does not learn the same week twice.
        if (Array.isArray(entry.features) && !isNyseHolidayWeekday(entry.dayKey)) liveBatch.push({ f: entry.features, y: label });
      }
      resolved++;
    });
  }

  // Pass-333 (CRITICAL, the brain's market echo): a tick's graded calls were all made on the same day a week earlier, so
  // they share one market week; learning from each call's own error pushed every weight (the bias, the constant
  // inputs and the market-wide features) toward that week's direction. On 11/16 the share of names the brain called UP
  // each day correlated +0.66 with the share that rose among the calls graded just before (118 days), and it had no
  // timing skill: its one-sided days were an echo of last week. Errors are now measured against the batch's mean
  // error, so a step learns only what separated the names that rose from those that fell in the same week; the base
  // rate stays where the weekly 120-day retrain puts it (the demeaned errors sum to zero, so the bias is not moved).
  // Pre-registered: _research/PREREG-2026-11-16-live-update-echo.md (the echo is published at /brain/lean).
  if (liveBatch.length >= LIVE_BATCH_MIN) {
    const errs = liveBatch.map(it => predict(model, it.f) - it.y);
    const meanErr = errs.reduce((a, c) => a + c, 0) / errs.length;
    liveBatch.forEach((it, i) => { trainStepErr(model, it.f, errs[i] - meanErr); trained++; });
  }

  // Trim journal. Pass-330: the oldest calls are ARCHIVED (archive_journal_<YYYYMM>, read /brain/archive?log=journal)
  // instead of deleted: they are the brain's graded public record. Trimmed in batches (cap + JOURNAL_TRIM_BATCH) so the
  // archive costs one KV write every couple of weeks, not one a minute; capAndArchive keeps the journal whole (no trim)
  // if an archive write fails, so a call is never lost. At ~590 bytes a call, cap + batch is ~21 MB (KV limit 25 MiB).
  if (journal.length > MAX_JOURNAL + JOURNAL_TRIM_BATCH) {
    const kept = await capAndArchive(env, 'journal', journal, MAX_JOURNAL);
    if (kept.length < journal.length) journal.splice(0, journal.length - kept.length);
  }

  // Pass 190 (CRITICAL race fix): only persist the model if we actually
  // trained on resolutions. Otherwise the cron tick could overwrite a
  // freshly-bootstrapped model (n_trained=8562) with a stale in-memory copy
  // due to Cloudflare KV's eventual-consistency window.
  //
  // Pass 209 (cost): only persist BARS_HISTORY when barsHistoryDirty
  // (i.e., a new day-bar was pushed). Intraday close-updates stay in
  // memory and are reconstructed from the live Finnhub quote next tick.
  // Saves ~1,400 large-payload writes/day during market hours.
  // Pass 244 (KV BUDGET): the cron runs every minute, but we don't need to
  // PERSIST every minute. Free-tier KV is 1,000 writes/day; writing JOURNAL +
  // LAST_TICK + SIGNALS every minute = ~1,620/day in market hours alone. So:
  //   - JOURNAL: only when its contents actually changed (capture/resolve/train).
  //   - LAST_TICK: heartbeat — every 2 min (or whenever something changed). The
  //     /brain/health "healthy" gate is ageS < 180s, so 2-min cadence is safe.
  //   - SIGNALS: every 3 min (the scanner is a ~15-min-delayed product; the
  //     browser polls it every 25s and tolerates 3-min-old snapshots).
  // Data is never lost: any tick that captures/resolves/trains writes JOURNAL.
  const minNow = Math.floor(Date.now() / 60000);
  const changed = (captured > 0 || resolved > 0 || trained > 0);
  const writes = [];
  // Pass 333: refit the live self-calibration once per ET day from the model's
  // own resolved 5-day calls (last 3,000). predProbRaw + the current per-symbol
  // bias reproduce the pre-calibration score; the label is whether price rose.
  if (!liveCal || liveCal.dayKey !== dayKey) {
    const pairs = [];
    for (let k = journal.length - 1; k >= 0 && pairs.length < 3000; k--) {
      const e = journal[k];
      const out = e && e.resolved && e.resolved.mid;
      if (out !== 'correct' && out !== 'wrong') continue;
      if (isNyseHolidayWeekday(e.dayKey)) continue;   // pass-335: closed-day copies are not fitted twice
      const raw = typeof e.predProbRaw === 'number' ? e.predProbRaw : e.predProb;
      if (typeof raw !== 'number' || !isFinite(raw) || typeof e.predProb !== 'number') continue;
      const adj = applySymBias(raw, e.sym, model);
      const wentUp = (e.predProb >= 0.5) === (out === 'correct') ? 1 : 0;
      pairs.push({ x: plattLogit(adj), y: wentUp });
    }
    const fit = fitLiveCalibration(pairs);
    if (fit) {
      writes.push(kvPut(env, KV_KEYS.LIVE_CAL, Object.assign(fit, { dayKey, fittedAt: Date.now() })));
      // Pass-327: keep each day's fit, so the site can show whether the brain is moving toward an informative slope
      // (> 0.2, when NO PLAY lifts) or away from it, and how its directional hit rate on the same calls compares with
      // the share that went up. One KV read and one write per ET day; capped at 500 days.
      try {
        const hits = pairs.reduce((s, d) => s + ((d.x >= 0 ? 1 : 0) === d.y ? 1 : 0), 0);
        const prev = await kvGet(env, KV_KEYS.LIVE_CAL_LOG, []);
        const log = (Array.isArray(prev) ? prev : []).filter(r => r && r.dayKey !== dayKey);
        // Pass-331: called_up (share of the fit's calls that said UP) lets the site compare the hit rate with calls made at
        // random in the same up/down mix: called_up * up_rate + (1 - called_up) * (1 - up_rate).
        const calledUp = pairs.reduce((s, d) => s + (d.x >= 0 ? 1 : 0), 0);
        log.push({ dayKey, a: fit.a, b: fit.b, n: fit.n, up_rate: fit.up_rate, hit_rate: +(hits / pairs.length).toFixed(4), called_up: +(calledUp / pairs.length).toFixed(4), informative: fit.informative });
        writes.push(kvPut(env, KV_KEYS.LIVE_CAL_LOG, log.slice(-500)));
      } catch (e) { /* the history is observability only; the fit above is what the desk uses */ }
    }
  }
  if (changed) writes.push(kvPut(env, KV_KEYS.JOURNAL, journal));
  if (changed || minNow % 2 === 0) {
    writes.push(kvPut(env, KV_KEYS.LAST_TICK, {
      ts: Date.now(), syms_updated: okCount, errors: errCount,
      captured, resolved, trained, durationMs: Date.now() - startTs,
      skipped_model_write: trained === 0, skipped_bars_write: !barsHistoryDirty,
      journalTotal: journal.length
    }));
  }
  if (barsHistoryDirty) writes.push(kvPut(env, KV_KEYS.BARS_HISTORY, barsHistory));
  if (trained > 0) writes.push(kvPut(env, KV_KEYS.MODEL, model));
  if (minNow % 3 === 0) writes.push(kvPut(env, KV_KEYS.SIGNALS, { updatedAt: Date.now(), signals: signalsMap }));
  if (writes.length) await Promise.all(writes);

  return { ok: true, captured, resolved, trained, syms: okCount, errors: errCount, signals: Object.keys(signalsMap).length };
}

// ============================================================
// HTTP handler — serves brain state to browser pages
// ============================================================
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400'
};
// Pass 304/305/331: one year of real daily closes for /brain/history (?sym= and the ?syms= batch).
//   status 'ok' (fresh, < 6 h), 'stale' (an older copy, served when Yahoo fails or a batch is over its fetch budget),
//   'deferred' (no copy and allowFetch false), 'missing' (Yahoo has nothing and there is no copy).
// Pass 305 (write-budget guard): KV writes are the scarce resource (~1/sec) and this is a public GET - an attacker
// cycling regex-valid symbols must NOT be able to mint a KV write each. Only symbols the desk actually serves get
// persisted; off-list symbols are still served live from Yahoo but cached only via the Cache-Control header + the
// per-isolate MEM_KV (both free).
const HISTORY_BATCH_MAX = 40;
const HISTORY_BATCH_FETCHES = 12;
async function historyFor(env, sym, allowFetch) {
  const KEY = 'hist_v1:' + sym;
  const cached = await kvGet(env, KEY, null, 300);   // per-colo 5-min read cache
  const has = cached && Array.isArray(cached.closes) && cached.closes.length;
  if (has && (Date.now() - (cached.at || 0) < 6 * 3600 * 1000)) return { status: 'ok', body: cached, cacheSec: 3600 };
  if (!allowFetch) return has ? { status: 'stale', body: cached, cacheSec: 600 } : { status: 'deferred' };
  const bars = await fetchYahooHistorical(sym, 365);
  if (!bars || !bars.length) return has ? { status: 'stale', body: cached, cacheSec: 600 } : { status: 'missing' };
  const closes = bars.map(b => ({ t: b.ts, c: b.close })).filter(x => x.c > 0);
  const out = { ok: true, sym, at: Date.now(), n: closes.length, closes };
  const rawOut = JSON.stringify(out);
  if (UNIVERSE.includes(sym)) {
    // expirationTtl (72h) deliberately outlives the 6h freshness window so the
    // >6h-old copy genuinely backs the serve-stale branch during Yahoo outages.
    try { await env.BRAIN_KV.put(KEY, rawOut, { expirationTtl: 72 * 3600 }); } catch (e) {}
  }
  // Prime the isolate read-cache either way so repeat requests in the next 5 min
  // are free (and, for persistable keys, don't re-read the value just written).
  try { MEM_KV.set(KEY, { raw: rawOut, exp: Date.now() + 300 * 1000 }); } catch (e) {}
  return { status: 'ok', body: out, cacheSec: 3600 };
}

function json(body, status, cacheSec) {
  // Pass 296 (scale): optional short public cache on hot read-only responses so
  // browsers / any fronting cache can reuse them across the polling herd.
  const headers = { 'Content-Type': 'application/json', ...CORS_HEADERS };
  if (typeof cacheSec === 'number' && cacheSec > 0) headers['Cache-Control'] = 'public, max-age=' + cacheSec;
  return new Response(JSON.stringify(body), { status: status || 200, headers });
}

// ============================================================
// Pass 297 (scale / abuse): worker-native per-IP rate limit. The brain is served
// from *.workers.dev, which is NOT fronted by the zone WAF, so Cloudflare
// dashboard rate-limiting rules do NOT apply to it - this IS the guard. It's an
// in-memory sliding window per isolate with ZERO KV writes (KV write-per-request
// would defeat the pass-296 caching that keeps us in budget). Honest limits:
// isolates are per-colo + ephemeral, so a distributed botnet isn't fully stopped
// (Cloudflare's automatic L3/L4 DDoS protection covers that layer) - but this
// reliably stops the common case: one abusive IP hammering an endpoint from one
// colo, which is the realistic cost/availability threat (Yahoo IP-blocking the
// worker, CPU burn). Legit clients poll ~2x/min; the limit only ever trips bots.
const RL_WINDOW_MS = 10000;   // 10s sliding window
const RL_MAX = 120;           // >120 req / 10s / IP / isolate = 12/s sustained (no human/shared-NAT reaches this; bots do)
const RL_HITS = new Map();    // ip -> number[] of recent request ms (module scope = survives across requests in an isolate)
function rateLimited(request) {
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
  const now = Date.now();
  let arr = RL_HITS.get(ip);
  if (!arr) { arr = []; RL_HITS.set(ip, arr); }
  while (arr.length && (now - arr[0]) > RL_WINDOW_MS) arr.shift();  // drop stale
  arr.push(now);
  // Bound total memory: a spray of distinct IPs can't grow the map unbounded.
  if (RL_HITS.size > 6000) { let drop = RL_HITS.size - 4000; for (const k of RL_HITS.keys()) { RL_HITS.delete(k); if (--drop <= 0) break; } }
  return arr.length > RL_MAX;
}

// ============================================================
// Pass 294: earnings-call transcript scrape (Motley Fool, free)
// Browsers can't fetch Fool/search engines (no CORS); the worker can.
// Discovery: DuckDuckGo HTML search, then Bing as a fallback (hedges a
// datacenter-IP block on either), filtered to this ticker's slug and picking
// the NEWEST call by the date in the URL. Returns the latest AVAILABLE call
// with its date - Fool lags fresh prints by days, so the caller stays honest
// about which quarter it actually got.
// ============================================================
const SCRAPE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

// Resolve ticker -> company name via Yahoo search. A bare 2-letter ticker (MU)
// is too ambiguous for a search engine, especially from a datacenter IP; the
// company name ("Micron Technology") makes discovery reliable.
async function resolveCompanyName(ticker) {
  try {
    const r = await fetch('https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(ticker) + '&quotesCount=1&newsCount=0', { headers: { 'User-Agent': SCRAPE_UA } });
    if (!r.ok) return null;
    const j = await r.json();
    const quotes = (j && j.quotes) || [];
    const q = quotes.find(function (x) { return (x.symbol || '').toUpperCase() === ticker; }) || quotes[0];
    let name = q ? (q.longname || q.shortname || '') : '';
    name = name.replace(/,?\s+(Inc|Incorporated|Corp|Corporation|Ltd|Limited|Company|Co|Holdings|Group|PLC|S\.?A\.?|N\.?V\.?|AG)\.?$/i, '').trim();
    return name || null;
  } catch (e) { return null; }
}

async function ddgFoolUrls(query) {
  try {
    const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query), { headers: { 'User-Agent': SCRAPE_UA } });
    if (!r.ok) return [];
    const b = await r.text();
    const out = []; let m; const re = /uddg=([^&"]+)/g;
    while ((m = re.exec(b)) !== null) { try { out.push(decodeURIComponent(m[1])); } catch (e) {} }
    return out;
  } catch (e) { return []; }
}

function pickNewestFoolUrl(urls, tl) {
  const seen = {};
  let best = null;
  for (let i = 0; i < urls.length; i++) {
    const u = urls[i];
    if (!/fool\.com\/earnings\/call-transcripts\/20\d{2}\/\d{2}\/\d{2}\//i.test(u)) continue;
    if (u.toLowerCase().indexOf('-' + tl + '-') < 0) continue; // must reference this ticker
    if (seen[u]) continue;
    seen[u] = 1;
    const dm = u.match(/\/(20\d{2})\/(\d{2})\/(\d{2})\//);
    const date = dm ? (dm[1] + dm[2] + dm[3]) : '0';
    if (!best || date > best.date) best = { date: date, url: u, dm: dm };
  }
  return best;
}

async function findFoolTranscriptUrl(ticker) {
  const tl = ticker.toLowerCase();
  const name = await resolveCompanyName(ticker);
  // Best-disambiguated query first; the extra variants double as retries against
  // transient search rate-limiting. Stop the moment a ticker-matching URL lands.
  const queries = [];
  if (name) queries.push(name + ' ' + ticker + ' earnings call transcript site:fool.com');
  queries.push(ticker + ' earnings call transcript site:fool.com');
  if (name) queries.push(name + ' earnings call transcript site:fool.com');
  let urls = [];
  for (let i = 0; i < queries.length; i++) {
    urls = urls.concat(await ddgFoolUrls(queries[i]));
    if (pickNewestFoolUrl(urls, tl)) break;
  }
  return pickNewestFoolUrl(urls, tl);
}

function extractTranscriptText(html) {
  let start = html.search(/(Prepared Remarks|Good (morning|afternoon|day|evening)|Operator\s*[:\[])/i);
  let body = start > 0 ? html.slice(start) : html;
  return body
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#?[a-z0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Pass-325: SEC ticker -> CIK map (www.sec.gov/files/company_tickers.json, ~10k issuers), cached in isolate memory
// and in KV for 7 days, so EDGAR lookups cost one KV write a week. A failed refresh keeps the last good map.
const SEC_TICKERS_KEY = 'sec_tickers_v1';
let SEC_TICKER_MEM = null;
async function secCik(env, sym) {
  const now = Date.now(), WEEK = 7 * 864e5;
  if (!SEC_TICKER_MEM || now - SEC_TICKER_MEM.at > WEEK) {
    const kv = await kvGet(env, SEC_TICKERS_KEY, null, 3600);
    if (kv && kv.map && now - (kv.at || 0) < WEEK) SEC_TICKER_MEM = kv;
    else {
      try {
        const r = await fetch('https://www.sec.gov/files/company_tickers.json', secUA(env));
        if (r.ok) {
          const map = tickerMap(await r.json());
          if (Object.keys(map).length > 1000) {
            SEC_TICKER_MEM = { at: now, map };
            try { await env.BRAIN_KV.put(SEC_TICKERS_KEY, JSON.stringify(SEC_TICKER_MEM)); } catch (e) {}
          }
        }
      } catch (e) {}
      if (!SEC_TICKER_MEM && kv && kv.map) SEC_TICKER_MEM = kv;   // stale beats nothing
    }
  }
  return SEC_TICKER_MEM ? cikFor(SEC_TICKER_MEM.map, sym) : null;
}

async function fetchFoolTranscript(ticker) {
  const found = await findFoolTranscriptUrl(ticker);
  if (!found) return { ok: false, notFound: true, error: 'No Motley Fool transcript found for ' + ticker + ' (they may not have published a recent call yet).' };
  let html;
  try {
    const r = await fetch(found.url, { headers: { 'User-Agent': SCRAPE_UA } });
    if (!r.ok) return { ok: false, error: 'Motley Fool returned HTTP ' + r.status + '.' };
    html = await r.text();
  } catch (e) { return { ok: false, error: 'Could not fetch the transcript page.' }; }
  const text = extractTranscriptText(html);
  if (!text || text.length < 500) return { ok: false, error: 'Could not extract transcript text from the page.' };
  const dm = found.dm;
  const date = dm ? (dm[1] + '-' + dm[2] + '-' + dm[3]) : '';
  const tm = html.match(/<title[^>]*>([^<]+)</i);
  const title = tm ? tm[1].replace(/\s*[|\-]\s*The Motley Fool[\s\S]*/i, '').trim() : (ticker + ' Earnings Call Transcript');
  return { ok: true, ticker: ticker, date: date, title: title, source: found.url, transcript: text };
}

async function handleRequest(request, env, ctx) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const url = new URL(request.url);
  const path = url.pathname;

  // Pass 297/299 (scale/abuse): per-IP rate limit. Covers (a) the public read
  // surface GET /brain/* that a browser fleet polls + a bot would hammer, AND
  // (b) pass 299 — the UNAUTHENTICATED write-heavy POSTs (/auth/register, /track,
  // /auth/login) which each do KV writes; without this an unmetered register/track
  // flood could exhaust the finite KV write budget the brain's cron depends on and
  // grow user:* keys unbounded (login also keeps its own per-email brute-force
  // throttle). The cron /tick + admin routes stay admin-token gated.
  const rlGuarded = (request.method === 'GET' && path.startsWith('/brain/')) ||
    (request.method === 'POST' && (path === '/auth/register' || path === '/auth/login' || path === '/track'));
  if (rlGuarded && rateLimited(request)) {
    return json({ error: 'rate limited', detail: 'too many requests from this IP — slow down (limit ~12/s)', retryAfterSec: 10 }, 429, 5);
  }

  // ===== Pass 240: customer auth routes =====
  if (path === '/auth/register' && request.method === 'POST') {
    let body; try { body = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
    const email = normEmail(body && body.email);
    const password = String((body && body.password) || '');
    if (!validEmail(email)) return json({ error: 'invalid email' }, 400);
    if (password.length < 8) return json({ error: 'password must be at least 8 characters' }, 400);
    // Pass 300 (scale/abuse): GLOBAL per-IP daily signup cap. The in-memory RL_HITS
    // limiter is per-ISOLATE, so a burst spread across Cloudflare isolates can slip
    // through; register CREATES a user:* key + a session key, so an un-global-capped
    // random-email flood could grow keys / exhaust the KV write budget the brain's
    // cron needs. A KV counter keyed on IP (24h TTL) hard-bounds real account creation
    // to REG_CAP/IP/day across every isolate. Register is rare (a real user signs up
    // once), so the one extra KV read is negligible; we only WRITE the counter on a
    // successful create, so failed/abusive attempts add no write load beyond the read.
    const REG_CAP = 20;
    const regIp = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
    const regKey = 'reg_ip_v1:' + regIp;
    const regN = (await kvGet(env, regKey, 0)) || 0;
    if (regN >= REG_CAP) return json({ error: 'too many signups from this network today — try again tomorrow' }, 429, 60);
    const existing = await kvGet(env, 'user:' + email, null);
    if (existing) return json({ error: 'account already exists — try logging in' }, 409);
    const salt = randomHex(16);
    const hash = await pbkdf2Hash(password, salt);
    const user = { email, salt, hash, createdAt: Date.now() };
    await kvPut(env, 'user:' + email, user);
    const token = randomHex(32);
    await kvPutTTL(env, 'session:' + token, { email, createdAt: Date.now() }, SESSION_TTL_SEC);
    await kvPutTTL(env, regKey, regN + 1, 86400);  // count only successful creates
    return json({ ok: true, token, email });
  }

  if (path === '/auth/login' && request.method === 'POST') {
    let body; try { body = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
    const email = normEmail(body && body.email);
    const password = String((body && body.password) || '');
    if (!validEmail(email) || !password) return json({ error: 'email and password required' }, 400);
    // Per-email throttle: max 8 failed attempts / 15 min (brute-force guard).
    const tkey = 'auththrottle:' + email;
    const tries = (await kvGet(env, tkey, 0)) || 0;
    if (tries >= 8) return json({ error: 'too many attempts — wait 15 minutes' }, 429);
    const user = await kvGet(env, 'user:' + email, null);
    let okPw = false;
    if (user && user.salt && user.hash) {
      const h = await pbkdf2Hash(password, user.salt);
      okPw = timingSafeEqualHex(h, user.hash);
    }
    if (!user || !okPw) {
      await kvPutTTL(env, tkey, tries + 1, 900);
      return json({ error: 'invalid email or password' }, 401);
    }
    await kvDelete(env, tkey);
    const token = randomHex(32);
    await kvPutTTL(env, 'session:' + token, { email, createdAt: Date.now() }, SESSION_TTL_SEC);
    return json({ ok: true, token, email });
  }

  if (path === '/auth/me') {
    const email = await getSessionEmail(env, request);
    if (!email) return json({ authenticated: false }, 200);
    const user = await kvGet(env, 'user:' + email, null);
    return json({ authenticated: true, email, createdAt: user ? user.createdAt : null, prefs: (user && user.prefs) || {} });
  }

  if (path === '/auth/logout' && request.method === 'POST') {
    const auth = request.headers.get('Authorization') || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (m) await kvDelete(env, 'session:' + m[1]);
    return json({ ok: true });
  }

  if (path === '/auth/prefs' && request.method === 'POST') {
    // Save per-user preferences (watchlist, alert settings). Auth required.
    const email = await getSessionEmail(env, request);
    if (!email) return json({ error: 'not authenticated' }, 401);
    let body; try { body = await request.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
    const user = await kvGet(env, 'user:' + email, null);
    if (!user) return json({ error: 'user not found' }, 404);
    user.prefs = (body && typeof body.prefs === 'object') ? body.prefs : {};
    user.prefsUpdatedAt = Date.now();
    await kvPut(env, 'user:' + email, user);
    return json({ ok: true, prefs: user.prefs });
  }

  // ===== Pass 268: first-party usage analytics (anon, privacy-light) =====
  if (path === '/track' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch (e) { try { b = JSON.parse(await request.text()); } catch (e2) { b = null; } }
    if (!b || !b.event) return json({ ok: false }, 200);
    ctx.waitUntil(recordTrack(env, b));
    return json({ ok: true });
  }
  if (path === '/track/stats') {
    const a = await kvGet(env, KV_KEYS.ANALYTICS, null);
    if (!a) return json({ ok: true, empty: true, total: 0, unique: 0, new_users: 0, pageviews: 0, pages: {}, events: {}, days: {}, refs: {}, recent: [] });
    // Pass 306 (privacy fix): feedback entries can carry user-submitted EMAILS and
    // free-text, and recent events expose per-visitor behavior - neither belongs on
    // an unauthenticated endpoint. Aggregate counts stay public (they power the
    // owner dashboard's overview harmlessly); the sensitive arrays require the
    // admin token, same bearer scheme as the other admin endpoints.
    const auth = request.headers.get('Authorization') || '';
    const isAdmin = !!env.ADMIN_TOKEN && timingSafeEqualHex(auth, 'Bearer ' + env.ADMIN_TOKEN);
    return json({
      ok: true, total: a.total || 0, pageviews: a.pageviews || 0,
      unique: a.uniq ? Object.keys(a.uniq).length : 0, new_users: a.new_users || 0,
      pages: a.pages || {}, events: a.events || {}, days: a.days || {}, refs: a.refs || {},
      feedback: isAdmin ? (a.feedback || []).slice(-50) : undefined,
      recent: isAdmin ? (a.recent || []).slice(-50) : undefined,
      restricted: isAdmin ? undefined : 'feedback + recent require the admin token',
      since: a.since || null, updatedAt: a.updatedAt || null
    });
  }

  if (path === '/brain/health' || path === '/healthz') {
    // Pass 296 (scale): per-colo cached reads (30s). The cron rewrites these ~1/min,
    // and the freshness thresholds below are 300s/2400s, so 30s of read lag is noise.
    const [lt, autoTs, model, platt, sigSnap, champsH] = await Promise.all([
      kvGet(env, KV_KEYS.LAST_TICK, { ts: 0 }, 30),
      kvGet(env, KV_KEYS.AUTO_BOOTSTRAP_TS, 0, 30),   // pass 229: autonomous bootstrap observability
      kvGet(env, KV_KEYS.MODEL, null, 30),            // pass 233: expose trained count for liveness UI
      kvGet(env, KV_KEYS.PLATT, null, 30),            // pass 258: calibration self-audit
      kvGet(env, KV_KEYS.SIGNALS, { updatedAt: 0, signals: {} }, 30), // pass 258: scanner freshness self-audit
      kvGet(env, KV_KEYS.CHAMPIONS, null, 30)         // pass-336: the last retrain of any kind (weekly, recovery, one-off)
    ]);
    const ageS = lt.ts ? Math.floor((Date.now() - lt.ts) / 1000) : null;
    const marketOpen = isMarketLikelyOpen();
    const trained = model && typeof model.n_trained === 'number' ? model.n_trained : 0;
    // Pass 251: market-aware self-sustaining check. Off-hours the heartbeat is
    // throttled to ~30 min (pass 244 cost fix), so a large lastTickAgo at night
    // or on weekends is NORMAL — not a failure. The uptime monitor watches
    // self_sustaining (NOT the strict `healthy` flag) to avoid nightly false alarms.
    const tickFresh = ageS != null && (marketOpen ? ageS < 300 : ageS < 2400);
    const issues = [];
    if (ageS == null) issues.push('no cron tick recorded yet — worker may not be deployed/scheduled');
    else if (!tickFresh) issues.push('last tick ' + ageS + 's ago — cron may be stalled');
    if (trained <= 0) issues.push('model missing or untrained — watchdog will auto-recover within ~3h');
    const selfSustaining = tickFresh && trained > 0;
    // Pass 258: structured self-audit — the brain checks its own vitals every time
    // this is polled (and the GitHub uptime monitor reads it). Each check is a
    // named pass/fail with a human detail, so a problem is legible, not a mystery.
    const audit = [];
    const chk = (check, pass, detail) => audit.push({ check, pass: !!pass, detail: detail || '' });
    const weightsFinite = !!(model && Array.isArray(model.weights) && model.weights.length > 0 && model.weights.every(w => Number.isFinite(w)));
    const sigCount = Object.keys((sigSnap && sigSnap.signals) || {}).length;
    const sigAgeMin = sigSnap && sigSnap.updatedAt ? Math.round((Date.now() - sigSnap.updatedAt) / 60000) : null;
    const calA = platt && typeof platt.a === 'number' ? platt.a : null;
    chk('cron_tick_fresh', tickFresh, ageS == null ? 'no tick recorded' : ageS + 's ago (' + (marketOpen ? 'market open' : 'off-hours') + ')');
    chk('model_trained', trained > 0, trained.toLocaleString() + ' examples');
    chk('model_weights_finite', weightsFinite, weightsFinite ? (model.weights.length + ' weights, all finite') : 'weights missing or non-finite');
    chk('calibration_not_inverted', calA == null || calA >= 0.2, calA == null ? ((platt && platt.rejected) ? 'the retrain’s calibration fit was rejected (' + (platt.reason || 'guard') + '): using raw probabilities' : 'using raw probabilities (no Platt fit yet — fine)') :'Platt a=' + calA.toFixed(3) + (calA >= 0.2 ? ' (healthy)' : ' (REJECTED — would invert)'));
    chk('scanner_signals_present', sigCount >= 8, sigCount + ' symbols scored' + (sigAgeMin != null ? ', ' + sigAgeMin + 'm old' : ''));
    const auditPass = audit.every(a => a.pass);
    return json({
      ok: true,
      lastTickAgo: ageS,
      lastTick: lt,
      healthy: selfSustaining,                         // pass 293: market-aware now. Was strict (ageS<180), which false-alarmed off-hours/weekends when the cron is deliberately throttled (~30m, pass 244) — a flag named "healthy" reading false while the system is fine is misleading. Now == self_sustaining (tick fresh for the session + model trained).
      tick_fresh_strict: ageS != null && ageS < 180,   // the old strict 3-min freshness, kept under an honest name; raw age stays in lastTickAgo + the cron_tick_fresh audit check
      self_sustaining: selfSustaining,                 // pass 251: market-aware — uptime monitors watch this (now == healthy)
      audit,                                           // pass 258: structured self-audit checks
      audit_pass: auditPass,                           // pass 258: true only if every check passes
      issues,                                          // pass 251: human-readable problems (empty array = all good)
      worker_version: WORKER_VERSION,  // pass 200
      // Pass-320/321: whether the minute tick can start the GitHub snapshot job (a boolean, never the token)
      snapshot_dispatch: { configured: !!env.GH_DISPATCH_TOKEN, schedule: SNAPSHOT_SCHEDULE },
      auto_bootstrap_ts: autoTs || 0,  // pass 229
      auto_bootstrap_ago_h: autoTs ? +((Date.now() - autoTs) / 3600000).toFixed(2) : null,
      // Pass-336: auto_bootstrap_ts is only the WEEKLY slot's clock. A recovery or one-off retrain does not move it,
      // so pages read "last retrain 3 days ago" hours after one ran. This is the last fit that actually ran.
      last_retrain: (champsH && champsH.fittedAt) ? { ts: champsH.fittedAt, promoted: !!champsH.promoted, reason: champsH.promote_reason || null,
        guard_version: champsH.guard_version || null } : null,
      // Pass 233: data-liveness summary for the scanner status bar
      model_trained: trained,
      journal_total: typeof lt.journalTotal === 'number' ? lt.journalTotal : null,
      market_open: marketOpen,
      data_source: 'yahoo-live (~15m delayed)'
    }, 200, 20);
  }

  if (path === '/brain/state') {
    // Pass 296 (scale): per-colo cached reads (30s) - the cron rewrites these ~1/min,
    // and this is the heaviest read-only payload (journal slice); the polling herd
    // must share reads, not each hit KV.
    const [journal, model, lastTick] = await Promise.all([
      kvGet(env, KV_KEYS.JOURNAL, [], 30),
      kvGet(env, KV_KEYS.MODEL, newModel(), 30),
      kvGet(env, KV_KEYS.LAST_TICK, {}, 30)
    ]);
    return json({
      journal: journal.slice(-500),  // last 500 entries (full would be too big per request)
      journalTotal: journal.length,
      model: { n_trained: model.n_trained, version: model.version, weights: model.weights, bias: model.bias },
      lastTick
    }, 200, 30);
  }

  if (path === '/brain/journal') {
    // Pass 201: validate n more carefully. parseInt('garbage') → NaN, then
    // Math.min(2000, NaN) → NaN, then journal.slice(-NaN) → entire journal.
    // Coerce to a sane positive int between 1 and 2000.
    const nRaw = parseInt(url.searchParams.get('n') || '200', 10);
    const n = Math.min(2000, Math.max(1, Number.isFinite(nRaw) ? nRaw : 200));
    const journal = await kvGet(env, KV_KEYS.JOURNAL, [], 30);   // pass 298 (scale): per-colo cached read
    // Pass-328: the whole live record is readable in pages (?offset=0&n=2000, oldest first), so the
    // published hit rate can be checked call by call; before this only the newest 2,000 were public.
    // ?lite=1 drops the 22-number feature vector (about 80% of each entry). Read-only, cached 5 min.
    const lite = url.searchParams.get('lite') === '1';
    const strip = rows => lite ? rows.map(e => { const o = Object.assign({}, e); delete o.features; return o; }) : rows;
    const offRaw = url.searchParams.get('offset');
    if (offRaw !== null) {
      const o = parseInt(offRaw, 10);
      const offset = Math.min(journal.length, Math.max(0, Number.isFinite(o) ? o : 0));
      return json({ journal: strip(journal.slice(offset, offset + n)), total: journal.length, offset, n,
        next: offset + n < journal.length ? offset + n : null, order: 'oldest first' }, 200, 300);
    }
    return json({ journal: strip(journal.slice(-n)), total: journal.length }, 200, 30);
  }

  // ===== Pass-329: the live record by week (worker/src/record.js). Every graded 5-day call, grouped by the
  // ET week it was captured, beside the share of those names that rose (what "always call up" hit). Same
  // counting rule as /brain/metrics live_resolved. Edge-cached 1 h: the journal is ~6 MB, so the summary is
  // computed at most once an hour per colo, never per visitor. Read-only.
  // ===== Pass-333: why the brain leans the way it does today (worker/src/lean.js). Today's calls against the previous
  // 60 days: the raw-score shift split exactly into one term per input (the model is linear), the spread of today's
  // published probabilities, and the echo (how closely the daily lean follows the calls graded just before). Reads
  // the journal (~6 MB) and the model; edge-cached 1 h under the Worker version.
  if (path === '/brain/lean') {
    const cache = caches.default;
    const cacheKey = new Request(url.origin + '/brain/lean?v=' + WORKER_VERSION, { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const [journal, model] = await Promise.all([kvGet(env, KV_KEYS.JOURNAL, [], 60), kvGet(env, KV_KEYS.MODEL, null, 60)]);
    const scoredL = scoredCalls(journal);   // pass-335: closed-day copies would add a duplicate day to every lag
    const lean = leanToday(scoredL, model);
    const echo = echoByLag(scoredL, [4, 5, 6, 7, 8]);
    // Pass-334/335: the pre-registered pass-333 test, scored on days after the level was fixed (the first run under the
    // pass-335 guard); the 11/17-11/27 sessions had a stuck level (~98% DOWN) and are void for it (see the amendment).
    const champsL = await kvGet(env, KV_KEYS.CHAMPIONS, null, 60);
    const echo_test = echoTest(scoredL, null, champsL && champsL.guard_v2_day ? champsL.guard_v2_day + 1 : null);
    const body = Object.assign({ version: WORKER_VERSION, computed_at: new Date().toISOString(), echo, echo_test,
      note: 'drivers: each input\u2019s share of the gap between today\u2019s average raw model score (log-odds, current weights) and the previous 60 days\u2019 average; they sum to logit_shift. echo[lag].r: correlation across days of the share called UP with the share that rose among calls made lag sessions earlier (lag ~6 = the calls graded just before). A description of the call, not evidence it is right.' }, lean);
    const resp = json(body, 200, 3600);
    if (lean && lean.ok) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  if (path === '/brain/record') {
    const cache = caches.default;
    // Pass-332: the version is in the key, so a deploy serves its new fields at once (not after the 1 h cache).
    const cacheKey = new Request(url.origin + '/brain/record?v=' + WORKER_VERSION, { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const journal = await kvGet(env, KV_KEYS.JOURNAL, [], 60);
    const scoredR = scoredCalls(journal);   // pass-335: calls logged on NYSE holidays are disclosed, not scored
    const rec = recordByWeek(scoredR);
    rec.closed_day = closedDayCalls(journal);
    if (rec.closed_day.n) { const all = recordByWeek(journal).total; rec.closed_day.total_if_included = { n: all.n, hit_rate: all.hit_rate, skill: all.skill }; }
    // Pass-332: by_day splits the same calls into timing (does its daily UP share track the share that rose?) and
    // selection (within a day, are its higher-rated names the ones that rose?), and counts one-sided days.
    rec.by_day = recordByDay(scoredR);
    const resp = json(Object.assign({ ok: rec.rows.length > 0, version: WORKER_VERSION, journal_total: journal.length,
      this_week: String(weekOf(etDayKeyNow()) || ''), computed_at: new Date().toISOString(),
      note: 'Graded 5-day calls (correct or wrong; flat and still-open calls left out), grouped by the ET week they were made. up_rate is the share of those names that rose, which is what calling UP every time would have hit. chance_rate is what calls in the brain’s own up/down mix would hit if assigned to names at random; skill = hit_rate - chance_rate is the part that comes from choosing which names. All names in one week share one market, so each week is close to one independent observation. by_day: the same calls by ET day; timing_corr relates the share it called UP to the share that rose across days, rank_corr is the within-day correlation of predProb with rising, errors are taken across week averages (days overlap). Calls logged before the journal carried a dayKey (May 2026) are left out (undated). Calls logged on NYSE holidays before worker pass-335 are left out too and shown under closed_day, with the total as it would be with them in.' }, rec), 200, 3600);
    if (rec.rows.length) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  if (path === '/brain/model') {
    const model = await kvGet(env, KV_KEYS.MODEL, newModel(), 30);  // pass 298 (scale)
    return json(model, 200, 30);
  }

  if (path === '/brain/champions') {
    // Pass 222: champion/challenger leaderboard from the last bootstrap.
    const champs = await kvGet(env, KV_KEYS.CHAMPIONS, null, 60);  // pass 298 (scale): only changes on bootstrap
    if (!champs) return json({ error: 'no champion data yet — run /brain/bootstrap', leaderboard: [] });
    return json(champs, 200, 60);
  }

  if (path === '/brain/learning') {
    // Pass 238: honest, human-readable training status. Answers "is the brain
    // training, and how would I know?" The brain learns in TWO stages:
    //   1) FOUNDATION — historical bootstrap (model.n_trained gradient steps).
    //   2) LIVE SELF-LEARNING — each daily prediction is scored against the
    //      actual 5-trading-day (7 calendar day) outcome, then trained on.
    // This reports both, plus a 1-DAY "early read" (short-horizon directional
    // accuracy) as a leading indicator so you get feedback in ~1 day instead
    // of waiting the full 7 for the first 5-day resolution.
    const [model, journal, champs] = await Promise.all([   // pass 298 (scale): per-colo cached reads (60s)
      kvGet(env, KV_KEYS.MODEL, newModel(), 60),
      kvGet(env, KV_KEYS.JOURNAL, [], 60),
      kvGet(env, KV_KEYS.CHAMPIONS, null, 60)
    ]);
    const now = Date.now();
    const clean = journal.filter(e => typeof e.dayKey === 'number');  // post-pass-226 captures
    let shortN = 0, shortHit = 0, midN = 0, midHit = 0, oldestCleanMs = 0;
    for (const e of clean) {
      const age = now - (e.ts || now);
      if (age > oldestCleanMs) oldestCleanMs = age;
      const r = e.resolved || {};
      if (r.short && r.short !== false && r.short !== 'flat') { shortN++; if (r.short === 'correct') shortHit++; }
      if (r.mid && r.mid !== false && r.mid !== 'flat') { midN++; if (r.mid === 'correct') midHit++; }
    }
    const oldestDays = oldestCleanMs / 86400000;
    const daysToFirstMid = Math.max(0, +(HORIZON_HOURS.mid / 24 - oldestDays).toFixed(1));
    return json({
      // Stage 1 — foundation (historical)
      foundation_trained: model.n_trained || 0,
      foundation_l2: model.l2,
      sym_bias_symbols: model.symBias ? Object.keys(model.symBias).length : 0,
      last_champion: champs ? champs.champion : null,
      // Stage 2 — live self-learning
      live_captures_clean: clean.length,
      live_captures_total: journal.length,
      mid_resolved: midN,
      mid_accuracy: midN > 0 ? +(midHit / midN).toFixed(4) : null,
      mid_learning_active: midN > 0,
      days_to_first_mid_resolution: daysToFirstMid,
      oldest_capture_days: +oldestDays.toFixed(1),
      // Early read — 1-day directional accuracy (leading indicator, NOT trained on)
      early_read_1d_resolved: shortN,
      early_read_1d_accuracy: shortN > 0 ? +(shortHit / shortN).toFixed(4) : null,
      // Signal pipeline explainer
      how_it_signals: 'model weights -> predProb per symbol -> cross-sectional rank -> BUY/SELL/WATCH on /brain/signals',
      worker_version: WORKER_VERSION
    }, 200, 60);
  }

  if (path === '/brain/signals') {
    // Pass 231/236: CROSS-SECTIONAL relative-strength scanner. The cron tick
    // stores each symbol's absolute predProb + RVOL; here we rank every name
    // against the CURRENT universe instead of an absolute 0.5 line. Why: the
    // absolute P(up) drifts with the market regime — in a down tape every name
    // clusters bearish, so absolute BUY/SELL thresholds collapse to "all SELL"
    // (and "all HOLD" in a flat tape). Ranking each name vs its peers always
    // yields a balanced, actionable long/short list. We still surface the
    // absolute P(up) per row AND an overall regime read, so it stays honest:
    // a relative "BUY" in a bearish tape is the STRONGEST name, not a promise
    // it rises — the regime banner tells you whether to favor longs or cash.
    // Pass 296 (scale): this is the single hottest endpoint (every visitor polls it
    // every ~30s via worker-quotes.js). Per-colo cached read - cron rewrites SIGNALS
    // every ~3 min, so 30s of read lag is invisible.
    const [snap, liveCalSig] = await Promise.all([
      kvGet(env, KV_KEYS.SIGNALS, { updatedAt: 0, signals: {} }, 30),
      kvGet(env, KV_KEYS.LIVE_CAL, null, 60)   // pass 333
    ]);
    // Pass 333: when the live self-calibration says the direction signal is
    // uninformative, cross-sectional ranks would turn noise (or exact ties) into
    // a full BUY/SELL spread. Every name is HOLD until the record earns it.
    let { arr, universeMean, regime, sigNoPlay } = labelDisplayedSignals(snap.signals, liveCalSig);
    const wantSignal = (url.searchParams.get('signal') || '').toUpperCase();
    if (wantSignal) arr = arr.filter(s => s.signal === wantSignal);
    const minRvol = parseFloat(url.searchParams.get('min_rvol') || '0');
    if (minRvol > 0) arr = arr.filter(s => (s.rvol || 0) >= minRvol);
    const order = { BUY: 0, SELL: 1, WATCH: 2, 'LEAN BUY': 3, 'LEAN SELL': 4, HOLD: 5 };
    arr.sort((a, b) => ((order[a.signal] ?? 9) - (order[b.signal] ?? 9)) || ((b.rank || 0) - (a.rank || 0)));
    const counts = arr.reduce((m, s) => { m[s.signal] = (m[s.signal] || 0) + 1; return m; }, {});
    // Pass 241: large-trades-before-close — names with unusual volume in the
    // final trading hour, ranked by RVOL (most institutional-looking first).
    const intoClose = arr.filter(s => s.intoClose).sort((a, b) => (b.rvol || 0) - (a.rvol || 0));
    return json({
      updatedAt: snap.updatedAt || 0,
      ageSec: snap.updatedAt ? Math.floor((Date.now() - snap.updatedAt) / 1000) : null,
      into_close_count: intoClose.length,
      into_close: intoClose.slice(0, 20),
      count: arr.length,
      counts,
      regime,                                          // pass 236: bullish / neutral / bearish; pass-324: no-read on NO PLAY days
      no_play: !!sigNoPlay,                            // pass-324: the same gate /brain/picks and /brain/predict report
      universe_mean_prob: +universeMean.toFixed(4),    // avg 5d P(up) across the scanned universe
      note: 'Cross-sectional relative strength: each name ranked vs the current universe (regime-robust). Absolute P(up 5d) shown per row. Unusual VOLUME + brain conviction; free-data TA proxy, NOT options-flow whale prints.',
      signals: arr
    }, 200, 20);
  }

  // ===== Pass 280: REAL quotes for the FULL displayed universe =====
  // Browser pages were showing stale SEED prices for any symbol outside the ~24
  // ranked signals (e.g. SMCI showed a months-old ~$51 instead of the real ~$40).
  // This serves real Yahoo prices for any requested symbol so the browser can
  // replace every seed with a real, delayed price. 60s-cached in KV so a flood of
  // browser polls can't hammer Yahoo or blow the Workers subrequest budget.
  if (path === '/brain/quotes') {
    if (!globalThis.__bpQuoteMiss) globalThis.__bpQuoteMiss = new Map();
    const QUOTE_MISS = globalThis.__bpQuoteMiss, QUOTE_MISS_MS = 5 * 60000;   // pass-336: see below
    const reqRaw = (url.searchParams.get('syms') || '').toUpperCase();
    let req = reqRaw ? reqRaw.split(',').map(s => s.trim()).filter(Boolean) : UNIVERSE.slice();
    // Allow ANY plausible ticker (sanity-checked + capped), so pages can request
    // real quotes for symbols outside the brain universe (e.g. sector ETF holdings).
    // Cap must exceed the full universe (75) — a 60-cap silently dropped the last 15
    // symbols (AVGO/MU/JPM/BAC/GS + the entire XLF..XLRE sector-ETF complex) BEFORE
    // the cache lookup, so those rows could never render (blank sectors on rotation /
    // heatmap pages). The real cost governor is the 24-fetch-per-request cap below.
    req = [...new Set(req)].filter(s => /^[A-Z][A-Z0-9.\-]{0,6}$/.test(s)).slice(0, 128);
    const CACHE_KEY = 'live_quotes_cache_v1';
    let cache = {};
    // Pass 296 (scale): per-colo cached read (30s) so the polling herd shares one KV read.
    try { const raw = await env.BRAIN_KV.get(CACHE_KEY, { cacheTtl: 30 }); if (raw) cache = JSON.parse(raw) || {}; } catch (e) {}
    const now = Date.now();
    const q = (cache && cache.quotes) ? cache.quotes : {};
    const ageMs = cache.updatedAt ? (now - cache.updatedAt) : Infinity;
    const fresh = ageMs < 60000;
    // Pass 296 (scale) - stale-while-revalidate + herd suppression. Before, the
    // moment the 60s cache expired EVERY concurrent request refetched Yahoo (24
    // subrequests each) and raced to rewrite the cache (KV = ~1 write/sec/key) -
    // a thundering herd that grows linearly with traffic. Now a stale-but-recent
    // cache (<15 min) is served immediately and only ~1 in 4 requests takes the
    // refresh; a very old / empty cache still refreshes synchronously so the
    // first visitor after a quiet period gets correct data. Quotes are ~15-min
    // delayed anyway, so briefly-stale-served is honest.
    const veryStale = ageMs > 15 * 60000;
    const shouldRefresh = fresh ? false : (veryStale ? true : Math.random() < 0.25);
    // Fetch the requested symbols that are missing (or, when we hold the refresh,
    // all of them) — capped at 24/request to stay under the subrequest limit.
    // Pass 305: refresh STALEST-FIRST. Taking the first 24 of the request order
    // meant symbols past position 24 were never refreshed by this path (their ts
    // froze for hours while updatedAt kept stamping the whole cache "current").
    // Each stored quote carries its own ts, so rotation is free.
    // Pass-336: a requested symbol with NO cached quote is fetched on every request, not only on the one in four
    // that takes the refresh. There is nothing stale to serve for it, so while the cache was 1-15 min old a page
    // asking for names nobody had asked for yet got nothing three times in four (Macro's Treasury yields and country
    // funds sat on a dash for a poll or two after every quiet spell). A symbol Yahoo could not price is not asked
    // again for 5 minutes (QUOTE_MISS, per isolate), so an unresolvable ticker cannot be turned into a fetch per hit.
    const missing = req.filter(s => !q[s] && !(now - (QUOTE_MISS.get(s) || 0) < QUOTE_MISS_MS));
    const refreshAll = !fresh && shouldRefresh;
    const pick = refreshAll
      ? req.filter(s => q[s] || missing.includes(s)).sort((a, b) => ((q[a] && q[a].ts) || 0) - ((q[b] && q[b].ts) || 0))
      : missing;
    const need = pick.slice(0, 24);
    if (need.length) {
      const fetched = await Promise.all(need.map(s => fetchYahooQuote(s).catch(() => null)));
      // Pass 299 (scale): only WRITE KV if we actually stored a new quote. Before,
      // any request that took the refresh branch wrote the cache unconditionally —
      // so a permanently-unresolvable symbol (e.g. a ticker Yahoo rejects) whose
      // fetch always returns null would still force a KV write on EVERY refreshing
      // request, defeating the pass-296 herd suppression and burning the write budget.
      let dirty = false;
      fetched.forEach((r, i) => {
        if (r && typeof r.last === 'number' && r.last > 0) {
          q[need[i]] = { last: r.last, prevClose: r.prevClose, changePct: r.changePct, volume: r.volume, dayHigh: r.dayHigh, dayLow: r.dayLow, ts: r.ts };
          dirty = true;
          QUOTE_MISS.delete(need[i]);
        } else if (!q[need[i]]) {
          if (QUOTE_MISS.size > 2000) QUOTE_MISS.clear();
          QUOTE_MISS.set(need[i], now);
        }
      });
      // Pass-336: only a full refresh restamps the cache. Filling in missing names keeps the old stamp, or a stream of
      // new symbols would keep the cache "fresh" while every other quote in it aged past 15 minutes (each quote
      // still carries its own ts). An empty cache starts its clock now.
      const stamp = (refreshAll || !cache.updatedAt) ? now : cache.updatedAt;
      if (dirty) { try { await env.BRAIN_KV.put(CACHE_KEY, JSON.stringify({ updatedAt: stamp, quotes: q }), { expirationTtl: 900 }); } catch (e) {} }
    }
    const out = {};
    req.forEach(s => { if (q[s]) out[s] = q[s]; });
    return json({ updatedAt: (cache.updatedAt || now), count: Object.keys(out).length, quotes: out }, 200, 15);
  }

  // ===== Pass 282: REAL daily OHLC bars (for sector RS, breadth, TA, pivots) =====
  // Serves the per-symbol bar history the cron already maintains in KV - no new
  // fetches, no added cost. Lets pages compute REAL week/month performance, moving
  // averages, RSI / pivots / candle patterns instead of synthesizing them.
  if (path === '/brain/bars') {
    const reqRaw = (url.searchParams.get('syms') || url.searchParams.get('sym') || '').toUpperCase();
    let reqB = reqRaw ? reqRaw.split(',').map(s => s.trim()).filter(Boolean) : UNIVERSE.slice();
    reqB = [...new Set(reqB)];
    const daysB = Math.min(40, Math.max(2, parseInt(url.searchParams.get('days') || '40', 10) || 40));
    const barsHistory = await kvGet(env, KV_KEYS.BARS_HISTORY, {}, 30);   // pass 299 (scale): per-colo cached read of the large bars blob
    // Pass-319: today's stored bar is a ~9:30-9:40 snapshot until the evening finalize; serve it overlaid with
    // the latest cached session quote (one extra KV read, colo-cached; no writes).
    let liveQ = {};
    try { const raw = await env.BRAIN_KV.get('live_quotes_cache_v1', { cacheTtl: 30 }); if (raw) liveQ = (JSON.parse(raw) || {}).quotes || {}; } catch (e) {}
    const todayKeyB = etDayKey(Date.now());
    const outB = {};
    for (const sym of reqB) {
      const h = barsHistory[sym];
      if (Array.isArray(h) && h.length) {
        outB[sym] = h.slice(-daysB).map(b => overlayToday({ ts: b.ts, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume, fin: b.fin ? 1 : 0 }, liveQ[sym], todayKeyB));
      }
    }
    return json({ count: Object.keys(outB).length, days: daysB, bars: outB,
      note: 'fin=1: the bar matches the real daily OHLCV (finalized after 4:45 PM ET, pass-319). fin=0: not yet verified. live=1: today\u2019s bar overlaid with the latest session quote (delayed), final only after the evening finalize.' }, 200, 30);
  }

  // ===== Pass 304: LONG-horizon daily closes (for the multi-timeframe "Horizons"
  // view: months-to-year momentum + 50/100/200-day trend). BARS_HISTORY only keeps
  // ~40 days; this serves ~1y of real Yahoo closes, heavily cached (6h KV TTL +
  // per-colo read cache + 1h response cache) since long history moves slowly. One
  // Yahoo subrequest only on a cold 6h cache-miss, so it's cheap even at scale.
  if (path === '/brain/history') {
    // Pass-331: ?syms=A,B,... answers up to HISTORY_BATCH_MAX names in one request (global-markets asked 31 times a
    // load, crypto-commodities and the correlation pages 20). Same per-symbol cache and write rules as ?sym=.
    const multi = url.searchParams.get('syms');
    if (multi !== null) {
      const list = [...new Set(multi.toUpperCase().split(',').map(x => x.replace(/[^A-Z0-9.\-]/g, '').slice(0, 8))
        .filter(x => /^[A-Z][A-Z0-9.\-]{0,7}$/.test(x)))].sort().slice(0, HISTORY_BATCH_MAX);
      if (!list.length) return json({ error: 'no valid symbols' }, 400);
      const cache = caches.default;
      const cacheKey = new Request(url.origin + '/brain/history?syms=' + list.join(','), { method: 'GET' });
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
      const first = await Promise.all(list.map(x => historyFor(env, x, false)));
      // Cold names are fetched from Yahoo, at most HISTORY_BATCH_FETCHES a request (names with no copy at all first);
      // the rest come back in `deferred` (or as their stale copy) and the client asks for them again.
      const cold = list.map((x, i) => ({ x, i, r: first[i] })).filter(o => o.r.status !== 'ok')
        .sort((a, b) => (a.r.status === 'deferred' ? 0 : 1) - (b.r.status === 'deferred' ? 0 : 1)).slice(0, HISTORY_BATCH_FETCHES);
      await Promise.all(cold.map(async o => { first[o.i] = await historyFor(env, o.x, true); }));
      const histories = {}, stale = [], deferred = [], missing = [];
      list.forEach((x, i) => {
        const r = first[i];
        if (r.status === 'ok' || r.status === 'stale') { histories[x] = { n: r.body.n, at: r.body.at, closes: r.body.closes }; if (r.status === 'stale') stale.push(x); }
        else if (r.status === 'deferred') deferred.push(x);
        else missing.push(x);
      });
      const complete = !deferred.length && !stale.length;
      const resp = json({ ok: Object.keys(histories).length > 0, n: Object.keys(histories).length, histories, stale, deferred, missing,
        note: 'One year of daily closes per symbol (t = ms, c = close). deferred: not fetched in this request, ask again. missing: no history for that symbol.' },
        200, complete ? (missing.length ? 600 : 3600) : 60);
      if (complete && Object.keys(histories).length) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
      return resp;
    }
    const raw = (url.searchParams.get('sym') || 'SPY').toUpperCase();
    const sym = raw.replace(/[^A-Z0-9.\-]/g, '').slice(0, 8);
    if (!/^[A-Z][A-Z0-9.\-]{0,7}$/.test(sym)) return json({ error: 'bad symbol' }, 400);
    const r = await historyFor(env, sym, true);
    // 404, not 502: an unknown/uncovered symbol is a client-side miss, not an
    // upstream failure - a 5xx here would false-alarm uptime monitors.
    if (r.status !== 'ok' && r.status !== 'stale') return json({ error: 'no history for ' + sym, sym }, 404);
    return json(r.body, 200, r.cacheSec);
  }

  // ===== Pass 284: extended-hours quotes (pre/post-market) =====
  // Display feed for pre-market-gappers.html. NOT a training input - these
  // never touch the journal. Yahoo v8 1m chart with includePrePost gives the
  // latest extended-hours trade plus session boundaries. gapPct is measured
  // against the prior regular close (pre/regular session) or today's regular
  // close (post session), which is what a gapper scan means in each session.
  // 12/22: owner sends himself one test phone alert (off until PICK_ALERT_TOPIC is set).
  if (path === '/brain/pick-alert-test') {
    const r = await pickAlertTest(request, env);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { ...r.headers, ...CORS_HEADERS } });
  }
  // 12/22: private live SPY/QQQ prices for the owner only (Alpaca free IEX feed; off until its secrets are set).
  if (path === '/brain/live-private') {
    const r = await livePrivate(request, env);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { ...r.headers, ...CORS_HEADERS } });
  }
  if (path === '/brain/premarket') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const syms = (url.searchParams.get('syms') || 'SPY,QQQ,IWM,AAPL,NVDA,TSLA,MSFT,META,AMZN,GOOGL,AMD')
      .toUpperCase().split(',').map(s => s.trim()).filter(Boolean).slice(0, 40);
    const out = {};
    await Promise.all(syms.map(async (sym) => {
      try {
        const r = await fetch(
          'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym)
          + '?interval=1m&range=1d&includePrePost=true',
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        if (!r.ok) return;
        const j = await r.json();
        const res = j && j.chart && j.chart.result && j.chart.result[0];
        if (!res || !res.meta) return;
        const m = res.meta;
        const ts = res.timestamp || [];
        const cl = (res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || [];
        let lastIdx = -1;
        for (let i = cl.length - 1; i >= 0; i--) { if (cl[i] != null) { lastIdx = i; break; } }
        if (lastIdx < 0) return;
        const nowSec = Math.floor(Date.now() / 1000);
        const reg = (m.currentTradingPeriod && m.currentTradingPeriod.regular) || {};
        const session = (reg.start && nowSec < reg.start) ? 'pre'
          : (reg.end && nowSec > reg.end) ? 'post' : 'regular';
        const ext = cl[lastIdx];
        const reference = session === 'post'
          ? (m.regularMarketPrice != null ? m.regularMarketPrice : m.chartPreviousClose)
          : (m.chartPreviousClose != null ? m.chartPreviousClose : m.previousClose);
        if (reference == null || !(reference > 0)) return;
        out[sym] = {
          session,
          ext: ext,
          extTs: ts[lastIdx] * 1000,
          regClose: m.regularMarketPrice != null ? m.regularMarketPrice : null,
          prevClose: m.chartPreviousClose != null ? m.chartPreviousClose : null,
          reference,
          gapPct: (ext - reference) / reference * 100
        };
      } catch (e) { /* per-symbol failure leaves an honest hole, not a fake row */ }
    }));
    const resp = json({ ok: true, source: 'yahoo-prepost', count: Object.keys(out).length, updatedAt: Date.now(), quotes: out });
    // 120s edge cache: extended-hours moves do not need second-resolution and
    // this caps Yahoo fan-out at ~(syms/120s) regardless of visitor count.
    // Pass 308: never edge-cache a total-outage (0 quotes) response — a
    // transient Yahoo failure would otherwise blank the page for 120s+.
    const pmGood = Object.keys(out).length > 0;
    resp.headers.set('Cache-Control', 'public, max-age=' + (pmGood ? 120 : 60));
    if (pmGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 284: live trading halts (NASDAQ Trader public RSS) =====
  // Zero halts is a real, common state - the page must render that honestly.
  if (path === '/brain/halts') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    let items = null;
    try {
      const r = await fetch('https://www.nasdaqtrader.com/rss.aspx?feed=tradehalts',
        { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) {
        const xml = await r.text();
        items = [];
        const itemRe = /<item>([\s\S]*?)<\/item>/g;
        let mIt;
        while ((mIt = itemRe.exec(xml)) !== null && items.length < 100) {
          const block = mIt[1];
          const field = (tag) => {
            const f = block.match(new RegExp('<ndaq:' + tag + '>([^<]*)</ndaq:' + tag + '>'));
            return f ? f[1].trim() : '';
          };
          const sym = field('IssueSymbol');
          if (!sym) continue;
          items.push({
            symbol: sym,
            name: field('IssueName'),
            market: field('Market'),
            reasonCode: field('ReasonCode'),
            haltDate: field('HaltDate'),
            haltTime: field('HaltTime'),
            resumptionDate: field('ResumptionDate'),
            resumptionQuoteTime: field('ResumptionQuoteTime'),
            resumptionTradeTime: field('ResumptionTradeTime'),
            pauseThresholdPrice: field('PauseThresholdPrice') || null
          });
        }
      }
    } catch (e) { items = null; }
    const resp = json({
      ok: Array.isArray(items),
      source: 'nasdaqtrader-rss',
      count: Array.isArray(items) ? items.length : 0,
      updatedAt: Date.now(),
      halts: items || [],
      note: Array.isArray(items) ? undefined : 'halts feed unreachable'
    });
    // Pass 308: don't pin a feed failure in the edge cache (zero halts is a
    // real state and IS cached; an unreachable feed is not).
    const haltsGood = Array.isArray(items);
    resp.headers.set('Cache-Control', 'public, max-age=' + (haltsGood ? 120 : 60));
    if (haltsGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 284: economic calendar (ForexFactory weekly JSON, free) =====
  if (path === '/brain/econ') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const week = url.searchParams.get('week') === 'next' ? 'nextweek' : 'thisweek';
    const impactFilter = (url.searchParams.get('impact') || '').toLowerCase();
    const countryFilter = (url.searchParams.get('country') || '').toUpperCase();
    // Pass 319: ForexFactory's CDN intermittently rejects Cloudflare Workers
    // egress IPs (measured live 8/12: ~2 of 3 fetches fail while the same URL
    // is 200 from a residential IP). Two mitigations: retry the live fetch
    // once, and keep a last-good copy in KV to serve — honestly labeled stale —
    // when both attempts fail. The KV write is gated (only on success AND when
    // the stored copy is >30 min old), so the GET path stays ~write-free.
    async function fetchFF() {
      try {
        const r = await fetch('https://nfs.faireconomy.media/ff_calendar_' + week + '.json',
          { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!r.ok) return null;
        return normalizeEconEvents(await r.json());
      } catch (e) { return null; }
    }
    // Pass-323: the calendar file the econ-calendar GitHub Action commits daily, served by GitHub Pages (the
    // Action fetches ForexFactory from GitHub's runners, which ForexFactory does not block).
    async function fetchDeskFile() {
      try {
        const r = await fetch(ECON_DESK_FILE, { cf: { cacheTtl: 300 } });
        if (!r.ok) return null;
        return normalizeEconEvents(await r.json());
      } catch (e) { return null; }
    }
    const nowE = Date.now();
    let raw = await fetchFF();
    if (!raw) raw = await fetchFF();   // one retry: lifts success from ~1/3 to ~5/9 per request
    let source = 'forexfactory';
    let staleServed = false, fetchedAt = nowE, outOfDate = null;
    if (!raw && week === 'thisweek') {
      const desk = await fetchDeskFile();
      if (desk && econCovers(desk, nowE)) { raw = desk; source = 'desk-calendar-file'; }
    }
    if (raw && week === 'thisweek') {
      // Refresh the last-good copy at most twice an hour.
      const stored = await kvGet(env, KV_KEYS.ECON_CACHE, null);
      if (!stored || (nowE - (stored.fetchedAt || 0)) > 30 * 60 * 1000) {
        ctx.waitUntil(kvPut(env, KV_KEYS.ECON_CACHE, { fetchedAt: nowE, events: raw }));
      }
    } else if (!raw && week === 'thisweek') {
      const stored = await kvGet(env, KV_KEYS.ECON_CACHE, null);
      if (stored && Array.isArray(stored.events)) {
        // Pass-323: a last-good copy is served only while it still covers today. The old rule served the week of
        // 10/18 into November, and SPY Radar read its empty future as "the calendar risk is behind you".
        if (econCovers(stored.events, nowE)) {
          raw = stored.events; staleServed = true; fetchedAt = stored.fetchedAt || 0; source = 'last-good-copy';
        } else {
          outOfDate = econCoverage(stored.events);
        }
      }
    }
    let events = raw;
    if (Array.isArray(events)) {
      if (impactFilter) events = events.filter(e => e.impact.toLowerCase() === impactFilter);
      if (countryFilter) events = events.filter(e => e.country.toUpperCase() === countryFilter);
    }
    const resp = json({
      ok: Array.isArray(events),
      source,
      week,
      count: Array.isArray(events) ? events.length : 0,
      updatedAt: fetchedAt,
      stale: staleServed || undefined,
      events: events || [],
      out_of_date: outOfDate ? { first: outOfDate.first, last: outOfDate.last } : undefined,
      note: !Array.isArray(events) ? (outOfDate
          ? 'calendar feeds unreachable, and the last good copy (' + outOfDate.first + ' to ' + outOfDate.last + ') does not cover this week: no events served rather than an out-of-date week'
          : 'calendar feed unreachable (and no cached copy yet)')
        : staleServed ? 'Live calendar feed unreachable right now - serving the last good copy (see updatedAt). Event dates/forecasts change rarely intraday.'
        : undefined
    });
    // Calendar content changes a few times a day at most - cache 1h.
    // Pass 308 (the CPI-week bug): cache.put ran unconditionally, so ONE flaky
    // ForexFactory fetch pinned an empty calendar in the edge cache for a full
    // hour (observed live 8/10: count:0 at 8:45am, 74 events minutes later,
    // count:0 again at 12:41). Only cache a response with real events; an
    // unfiltered empty week is treated as a failure, not a fact.
    const econGood = Array.isArray(events) && (events.length > 0 || !!(impactFilter || countryFilter));
    resp.headers.set('Cache-Control', 'public, max-age=' + (econGood ? 3600 : 60));
    if (econGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 248: REAL news feed (Finnhub via worker key — free for all) =====
  // ===== Pass 294: earnings-call transcript scrape (Motley Fool, free) =====
  if (path === '/brain/transcript') {
    const sym = (url.searchParams.get('sym') || url.searchParams.get('symbol') || '').toUpperCase().trim();
    if (!sym || !/^[A-Z.]{1,6}$/.test(sym)) return json({ ok: false, error: 'pass a valid ?sym= ticker' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    let result;
    try { result = await fetchFoolTranscript(sym); }
    catch (e) { result = { ok: false, error: 'transcript fetch failed: ' + ((e && e.message) || e) }; }
    // Pass-323: "no transcript published" is a client-side miss (404), not an upstream failure (502), which
    // false-alarms uptime checks (the pass-305 rule for /brain/history).
    const resp = json(result, result.ok ? 200 : (result.notFound ? 404 : 502));
    if (result.ok) {
      resp.headers.set('Cache-Control', 'public, max-age=21600'); // transcripts are immutable once published - cache 6h
      ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    }
    return resp;
  }

  if (path === '/brain/news') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const sym = (url.searchParams.get('symbol') || '').toUpperCase().trim();
    const category = (url.searchParams.get('category') || 'general').toLowerCase();
    let items;
    if (sym) items = await fetchFinnhubCompanyNews(env, sym, 14);
    else items = await fetchFinnhubNews(env, category);
    const resp = json({
      ok: Array.isArray(items),
      source: 'finnhub',
      symbol: sym || null,
      category: sym ? null : category,
      count: Array.isArray(items) ? items.length : 0,
      items: items || [],
      note: Array.isArray(items) ? undefined : 'finnhub returned no data (key missing/invalid or rate-limited)'
    });
    // Edge-cache 5 min: news doesn't change every second, and this shields the
    // 60-call/min free limit no matter how many customers hit it.
    // Pass 308: failures (rate-limit / bad key) are not cached.
    const newsGood = Array.isArray(items);
    resp.headers.set('Cache-Control', 'public, max-age=' + (newsGood ? 300 : 60));
    if (newsGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 285: REAL earnings calendar (Finnhub free tier) =====
  if (path === '/brain/earnings') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const days = Math.max(1, Math.min(60, parseInt(url.searchParams.get('days') || '14', 10) || 14));
    const now = Date.now();
    const fromStr = new Date(now).toISOString().slice(0, 10);
    const toStr = new Date(now + days * 86400000).toISOString().slice(0, 10);
    // Pass 308: Finnhub caps each response at 1500 rows (date-descending), so a
    // busy 14-day window silently truncated the EARLIEST dates - i.e. today's
    // reporters. Chunk the range into <=7-day windows (a heavy week is ~1300
    // rows, safely under the cap), merge, and sort ascending. 1-2 upstream
    // calls per 1h cache miss.
    const chunks = [];
    for (let d0 = 0; d0 <= days; d0 += 7) {   // <=: the range is INCLUSIVE of day `days` (matches the single-call from/to)
      const cFrom = new Date(now + d0 * 86400000).toISOString().slice(0, 10);
      const cTo = new Date(now + Math.min(days, d0 + 6) * 86400000).toISOString().slice(0, 10);
      chunks.push([cFrom, cTo]);
    }
    const parts = await Promise.all(chunks.map(([f, t]) => fetchFinnhubEarnings(env, f, t)));
    const anyOk = parts.some(p => Array.isArray(p));
    const allOk = parts.every(p => Array.isArray(p));
    let items = null;
    if (anyOk) {
      const seen = new Set();
      items = [];
      for (const p of parts) {
        if (!Array.isArray(p)) continue;
        for (const e of p) {
          const k = e.symbol + '|' + e.date;
          if (seen.has(k)) continue;
          seen.add(k); items.push(e);
        }
      }
      items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.symbol < b.symbol ? -1 : 1));
    }
    const resp = json({
      ok: Array.isArray(items),
      source: 'finnhub/earnings-calendar',
      from: fromStr,
      to: toStr,
      days,
      count: Array.isArray(items) ? items.length : 0,
      earnings: items || [],
      note: !Array.isArray(items)
        ? 'finnhub returned no earnings data (key missing/invalid or rate-limited)'
        : (allOk ? 'Sorted ascending (today first); fetched in <=7-day chunks to stay under the upstream 1500-row cap.'
                 : 'Sorted ascending (today first). PARTIAL: one or more date-range chunks failed upstream - some dates in this window are missing.')
    });
    // Earnings dates change rarely intraday - cache 1h. Pass 308: failures,
    // empty payloads, and PARTIAL merges are not cached (a transient Finnhub
    // rate-limit would otherwise pin a blank/holey calendar for an hour).
    const earnGood = allOk && Array.isArray(items) && items.length > 0;
    resp.headers.set('Cache-Control', 'public, max-age=' + (earnGood ? 3600 : 60));
    if (earnGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 248: REAL insider transactions (SEC Form 3/4/5 via Finnhub) =====
  if (path === '/brain/insider') {
    const sym = (url.searchParams.get('symbol') || '').toUpperCase().trim();
    if (!sym) return json({ ok: false, error: 'symbol required (e.g. ?symbol=NVDA)' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const txns = await fetchFinnhubInsider(env, sym);
    const arr = Array.isArray(txns) ? txns : [];
    const buys = arr.filter(t => t.side === 'BUY');
    const sells = arr.filter(t => t.side === 'SELL');
    const openMarket = arr.filter(t => t.openMarket);
    const resp = json({
      ok: Array.isArray(txns),
      source: 'finnhub/sec-form4',
      symbol: sym,
      count: arr.length,
      buy_count: buys.length,
      sell_count: sells.length,
      open_market_count: openMarket.length,
      net_open_market_value: openMarket.reduce((s, t) => s + (t.side === 'BUY' ? t.value : -t.value), 0),
      transactions: arr,
      note: Array.isArray(txns)
        ? 'SEC Form 3/4/5 filings. Open-market P (buy) / S (sell) carry the signal; A/M/G/F are grants, exercises, gifts, tax-withholding.'
        : 'finnhub returned no insider data (key missing/invalid or symbol unsupported)'
    });
    // Insider filings update slowly (legal lag) — cache 1h. Pass 308: failures are not cached.
    const insGood = Array.isArray(txns);
    resp.headers.set('Cache-Control', 'public, max-age=' + (insGood ? 3600 : 60));
    if (insGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // Pass 287: analyst recommendation trends (Finnhub free tier), worker-proxied
  // so every visitor sees real analyst recs without their own key. Accepts
  // ?symbol= or ?sym=. NOT price targets (those need Finnhub paid).
  if (path === '/brain/recommendations') {
    const sym = (url.searchParams.get('symbol') || url.searchParams.get('sym') || '').toUpperCase().trim();
    if (!sym) return json({ ok: false, error: 'symbol required (e.g. ?symbol=NVDA)' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const recs = await fetchFinnhubRecommendations(env, sym);
    const arr = Array.isArray(recs) ? recs : [];
    const latest = arr[0] || null;
    const analysts = latest ? (latest.strongBuy + latest.buy + latest.hold + latest.sell + latest.strongSell) : 0;
    const resp = json({
      ok: Array.isArray(recs),
      source: 'finnhub/recommendation-trends',
      symbol: sym,
      count: arr.length,
      analysts,
      latest,
      trend: arr.slice(0, 6),
      note: Array.isArray(recs)
        ? 'Analyst recommendation trends: monthly counts of strongBuy/buy/hold/sell/strongSell. Price targets are NOT included (Finnhub paid tier).'
        : 'finnhub returned no recommendation data (key missing/invalid or symbol unsupported)'
    });
    // Recommendation trends refresh ~monthly - cache 6h. Pass 308: failures are not cached.
    const recGood = Array.isArray(recs);
    resp.headers.set('Cache-Control', 'public, max-age=' + (recGood ? 21600 : 60));
    if (recGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // Pass-324: past earnings REPORT dates for one symbol (Finnhub /calendar/earnings filtered to the symbol, the last
  // ~400 days), keyless for the browser. earnings-playbook.html used /stock/earnings, whose `period` is the fiscal
  // quarter END, as the report date, so its "past post-earnings moves" were price changes around quarter end, weeks
  // before the actual report. Each row: { date (report day, ET), hour ('bmo' | 'amc' | ''), epsActual, epsEstimate,
  // quarter, year }, newest first.
  if (path === '/brain/earnings-history') {
    const raw = (url.searchParams.get('symbol') || url.searchParams.get('sym') || '').toUpperCase().trim();
    const sym = raw.replace(/[^A-Z0-9.\-]/g, '').slice(0, 8);
    if (!/^[A-Z][A-Z0-9.\-]{0,7}$/.test(sym)) return json({ ok: false, error: 'symbol required (e.g. ?symbol=NVDA)' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    // Pass-325: SEC EDGAR 8-K Item 2.02 filings first (years of real report dates + release timing); Finnhub's
    // calendar (about a month back on the free tier) only as the fallback.
    let rows = null, source = 'sec-edgar/8-K item 2.02';
    try {
      const cik = await secCik(env, sym);
      if (cik) {
        const r = await fetch('https://data.sec.gov/submissions/' + cikPath(cik), secUA(env));
        if (r.ok) {
          const j = await r.json();
          const got = earningsFrom8K(j && j.filings && j.filings.recent).filter(e => e.date <= new Date().toISOString().slice(0, 10)).slice(0, 12);
          if (got.length) rows = got;
        }
      }
    } catch (e) {}
    const today = new Date(), from = new Date(Date.now() - 400 * 86400000);
    const ymd = d => d.toISOString().slice(0, 10);
    if (!rows) try {
      source = 'finnhub/calendar-earnings';
      const r = await fetch('https://finnhub.io/api/v1/calendar/earnings?from=' + ymd(from) + '&to=' + ymd(today) +
        '&symbol=' + encodeURIComponent(sym) + '&token=' + encodeURIComponent(env.FINNHUB_API_KEY));
      if (r.ok) {
        const j = await r.json();
        rows = (j && Array.isArray(j.earningsCalendar) ? j.earningsCalendar : [])
          .filter(e => e && e.symbol === sym && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') && e.date <= ymd(today))
          .map(e => ({ date: e.date, hour: e.hour || '', epsActual: e.epsActual, epsEstimate: e.epsEstimate, quarter: e.quarter, year: e.year }))
          .sort((a, b) => b.date.localeCompare(a.date));
      }
    } catch (e) {}
    const resp = json({ ok: Array.isArray(rows), source, symbol: sym, count: rows ? rows.length : 0, earnings: rows || [],
      note: Array.isArray(rows) ? 'Past report dates (ET) with timing: bmo = before the open, amc = after the close, dmh = during market hours, blank = not stated. From the 8-K Item 2.02 filing time when SEC EDGAR has the issuer.' : 'Neither EDGAR nor Finnhub answered; nothing cached.' });
    // Past report dates change only when a new report lands - cache 12h. Pass 308: failures are not cached.
    // Pass-326: an EMPTY answer is not cached either (pass-324 pinned Finnhub's empty NVDA answer for 12 h, so the
    // playbook kept saying "no history" after EDGAR was added).
    const ehGood = Array.isArray(rows) && rows.length > 0;
    resp.headers.set('Cache-Control', 'public, max-age=' + (ehGood ? 43200 : 60));
    if (ehGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // Pass 300: company profile (Finnhub /stock/profile2), worker-proxied so the
  // per-symbol pages render keyless. Accepts ?symbol= or ?sym=.
  if (path === '/brain/profile') {
    const sym = (url.searchParams.get('symbol') || url.searchParams.get('sym') || '').toUpperCase().trim();
    if (!sym) return json({ ok: false, error: 'symbol required (e.g. ?symbol=NVDA)' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const profile = await fetchFinnhubProfile(env, sym);
    const resp = json({
      ok: !!profile,
      source: 'finnhub/profile2',
      symbol: sym,
      profile: profile || null,
      note: profile ? 'Company profile from Finnhub.' : 'finnhub returned no profile (key missing/invalid or symbol unsupported)'
    });
    // Profiles change rarely - 12h. Pass 308: failures are not cached.
    resp.headers.set('Cache-Control', 'public, max-age=' + (profile ? 43200 : 60));
    if (profile) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // Pass 300: basic financials / valuation-growth-margin metrics
  // (Finnhub /stock/metric?metric=all). Returns the `metric` object verbatim so
  // the page render code is a drop-in match for DataProvider.getBasicFinancials.
  if (path === '/brain/fundamentals') {
    const sym = (url.searchParams.get('symbol') || url.searchParams.get('sym') || '').toUpperCase().trim();
    if (!sym) return json({ ok: false, error: 'symbol required (e.g. ?symbol=NVDA)' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const metric = await fetchFinnhubMetrics(env, sym);
    const resp = json({
      ok: !!metric,
      source: 'finnhub/metric',
      symbol: sym,
      metric: metric || null,
      note: metric ? 'Valuation / growth / margin metrics from Finnhub.' : 'finnhub returned no metrics (key missing/invalid or symbol unsupported)'
    });
    // 6h. Pass 308: failures are not cached.
    resp.headers.set('Cache-Control', 'public, max-age=' + (metric ? 21600 : 60));
    if (metric) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // Pass 289: REAL options chain (premiums + greeks + IV), provider-agnostic.
  // Flag-gated on OPTIONS_API_KEY (+ OPTIONS_PROVIDER=polygon|tradier). When no
  // key is set it returns ok:false with a reason so options-lab cleanly falls
  // back to its Black-Scholes estimates. Accepts ?sym= (or ?symbol=) and an
  // optional ?expiration=YYYY-MM-DD.
  if (path === '/brain/options-chain') {
    const sym = (url.searchParams.get('sym') || url.searchParams.get('symbol') || '').toUpperCase().trim();
    if (!sym) return json({ ok: false, error: 'symbol required (e.g. ?sym=NVDA)' }, 400);
    // No key gate: the default provider (CBOE) is free. A configured
    // OPTIONS_API_KEY just upgrades to Tradier/Polygon.
    const expiration = (url.searchParams.get('expiration') || '').trim() || null;
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const chain = await fetchOptionsChain(env, sym, expiration);
    const ok = !!(chain && Array.isArray(chain.contracts) && chain.contracts.length);
    const resp = json({
      ok,
      source: chain ? ('options:' + chain.provider) : 'options',
      symbol: sym,
      provider: chain ? chain.provider : (env.OPTIONS_PROVIDER || 'CBOE'),
      delayedMin: chain ? chain.delayedMin : null,
      expirations: chain ? chain.expirations : [],
      contracts: chain ? chain.contracts : [],
      note: ok ? 'Real options chain.' : 'No chain returned (key invalid, symbol unsupported, or market closed).'
    });
    // Delayed/EOD-ish data + a fast-moving chain: 5-min edge cache.
    // Pass 308: empty-chain responses are not cached.
    resp.headers.set('Cache-Control', 'public, max-age=' + (ok ? 300 : 60));
    if (ok) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 291: free options-flow signal — aggregated daily activity from the
  // CBOE chain (per-name call/put volume, OI, $-flow, unusual=vol>OI). Read-only,
  // edge-cached 15 min. The live surface of the free options-flow EDGE EXPERIMENT.
  // This is DAILY-AGGREGATE flow, not real-time sweeps (that needs a paid feed),
  // and it is NOT yet graded vs drift — the forward-test is a separate step. =====
  if (path === '/brain/options-flow') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    function flowFromChain(chain) {
      const cs = (chain && chain.contracts) || [];
      let callVol = 0, putVol = 0, callOI = 0, putOI = 0, callDol = 0, putDol = 0, unusual = 0;
      for (const c of cs) {
        const v = +c.volume || 0, oi = +c.oi || 0, mid = +c.mid || 0;
        const dol = v * mid * 100;
        if (c.type === 'call') { callVol += v; callOI += oi; callDol += dol; }
        else if (c.type === 'put') { putVol += v; putOI += oi; putDol += dol; }
        if (v > oi && v > 100) unusual++;
      }
      const totDol = callDol + putDol;
      const netDolPct = totDol > 0 ? +(((callDol - putDol) / totDol)).toFixed(3) : 0;  // -1..+1
      return {
        callVol, putVol, callOI, putOI,
        pcVol: callVol > 0 ? +(putVol / callVol).toFixed(2) : null,
        callDollar: Math.round(callDol), putDollar: Math.round(putDol), totalDollar: Math.round(totDol),
        netDollarPct: netDolPct,
        dir: netDolPct > 0.15 ? 1 : (netDolPct < -0.15 ? -1 : 0),  // +1 bullish $-flow / -1 bearish / 0 neutral
        unusual
      };
    }
    const BASKET = ['SPY', 'QQQ', 'NVDA', 'TSLA', 'AAPL', 'META', 'AMZN', 'AMD', 'MSFT', 'GOOGL', 'PLTR', 'COIN', 'NFLX', 'AVGO'];
    const reqSyms = (url.searchParams.get('syms') || url.searchParams.get('symbols') || '').toUpperCase().split(',').map(s => s.trim()).filter(Boolean);
    const syms = (reqSyms.length ? reqSyms : BASKET).slice(0, 16);
    const results = await Promise.all(syms.map(s =>
      fetchOptionsChain(env, s, null).then(ch => ({ sym: s, ch })).catch(() => ({ sym: s, ch: null }))
    ));
    const flows = [];
    let aggCall = 0, aggPut = 0, aggUnusual = 0, provider = 'CBOE';
    for (const r of results) {
      if (!r.ch || !Array.isArray(r.ch.contracts) || !r.ch.contracts.length) continue;
      provider = r.ch.provider || provider;
      const f = flowFromChain(r.ch);
      aggCall += f.callDollar; aggPut += f.putDollar; aggUnusual += f.unusual;
      flows.push(Object.assign({ sym: r.sym }, f));
    }
    flows.sort((a, b) => b.totalDollar - a.totalDollar);
    const aggTot = aggCall + aggPut;
    const resp = json({
      ok: flows.length > 0,
      provider,
      delayedMin: 15,
      basket: syms,
      symbols_with_data: flows.length,
      agg_call_dollar: aggCall,
      agg_put_dollar: aggPut,
      agg_net_dollar_pct: aggTot > 0 ? +(((aggCall - aggPut) / aggTot).toFixed(3)) : 0,
      agg_unusual: aggUnusual,
      flows,
      note: 'Real daily-aggregate options activity from the free CBOE delayed chain (~15-min delayed): per-name call/put volume, open interest, $-flow, and unusual (volume>OI) counts. NOT real-time sweeps/blocks (that tape needs a paid feed). Experimental directional signal; not yet graded vs market drift.'
    });
    // Pass 308: a zero-symbol response (total CBOE outage) is not cached.
    const flowGood = flows.length > 0;
    resp.headers.set('Cache-Control', 'public, max-age=' + (flowGood ? 900 : 60));
    if (flowGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 292: free options-flow FORWARD-TEST verdict — does following the
  // daily $-flow direction beat market drift? Grades flow_log_v1 (captured +
  // resolved by maybeFlowScorecard) with the same honest machinery as the
  // confluence scorer: hit-rate vs the per-direction drift null, profitability,
  // 95% bound. ready=false until >= 20 graded calls (accrues over weeks). =====
  // ===== Pass-327: the daily live-calibration history. Read-only (KV read cached 300s, response 600s).
  // One row per ET day from the deploy on: slope a (NO PLAY while a <= 0.2), intercept b, the 3,000 calls it was fit
  // on, the share that went up, and the pre-calibration score's directional hit rate on those calls.
  if (path === '/brain/calibration-log') {
    const log = await kvGet(env, KV_KEYS.LIVE_CAL_LOG, [], 300);
    const cur = await kvGet(env, KV_KEYS.LIVE_CAL, null, 300);
    const rows = Array.isArray(log) ? log : [];
    return json({ ok: true, version: WORKER_VERSION, bar: 0.2, count: rows.length, current: cur, log: rows,
      note: 'One fit per ET day on the brain\'s last 3,000 graded 5-day calls. The desk publishes no pick while the slope is 0.2 or below. History starts on the day worker pass-327 was deployed.' }, 200, 600);
  }
  // ===== Pass 317: the radar call ledger, graded. Read-only (KV read cached 60s, response 300s).
  // ?sym= picks the name for the recent-calls list (default SPY); ?n= its length (max 60).
  if (path === '/brain/radar-log') {
    const log = await kvGet(env, 'radar_log_v1', [], 60);
    const state = await kvGet(env, 'radar_state_v1', null, 60);
    const sym = (url.searchParams.get('sym') || 'SPY').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 8);
    const n = Math.max(1, Math.min(60, parseInt(url.searchParams.get('n') || '20', 10) || 20));
    const stats = radarStats(log, sym, n);
    return json(Object.assign({ ok: true, version: WORKER_VERSION, set: RADAR_SET,
      today: state ? { day: state.day, trading: state.trading, captured: (state.done || []).length, of: RADAR_SET.length, gaps: state.gaps || [] } : null,
      method: 'Logged each weekday after the close: the radar lean as displayed (live-calibrated 5-day P(up); lean = up when >= 50%), the ATM-straddle implied move to the next listed expiry and to ~1 week, and floor-trader pivots off the completed bar. Leans grade at 5 sessions against the market-drift null with the overlap correction (same-name same-direction calls within 9 days count once). Range calls grade against what a fair straddle contains (~57.5%): the implied move is the options market\'s forecast, not the desk\'s. Pivots report how often the next session touched R1 / S1.',
      honesty: 'The lean is the brain\'s output, whose live record does not beat drift (see /brain/metrics and edge-scorecard.html). Nothing here is advice.' }, stats), 200, 300);
  }

  if (path === '/brain/flow-score') {
    const log = await kvGet(env, 'flow_log_v1', [], 60);   // pass 298 (scale): per-colo cached read
    const resolved = log.filter(e => e && e.resolved && typeof e.ret === 'number');
    const driftUp = resolved.length ? resolved.filter(e => e.ret > 0).length / resolved.length : 0.5;
    // Pass-318 (audit 2026-11-03): graded with the SAME overlap correction as /brain/confluence-score
    // (worker/src/grading.js). Before this, n counted every daily call on overlapping 5-day windows as
    // independent, overstating the evidence in both directions.
    const score = (entries, dirFn) => overlapScore(entries, dirFn, driftUp);
    const leg = score(resolved, e => e.flowDir);
    const VERDICT_MIN_N = 20;
    const pending = log.filter(e => e && !e.resolved).length;
    const vpct = x => (x == null ? '—' : (x * 100).toFixed(1) + '%');
    let verdict;
    if (leg.n < VERDICT_MIN_N || leg.effective_n < 5) {
      verdict = {
        ready: false, status: 'ACCRUING', graded: leg.n, effective_n: leg.effective_n, needed: VERDICT_MIN_N, pending,
        headline: 'Options-flow forward-test still accruing — ' + leg.n + ' of ' + VERDICT_MIN_N + ' flow calls graded (' + leg.effective_n + ' independent). No verdict yet; each call grades 5 trading days after capture, so this fills in over the coming weeks.'
      };
    } else {
      const beats = !!leg.beats_drift_95, profitable = !!leg.profitable;
      const retStr = (leg.avg_directional_ret_pct >= 0 ? '+' : '') + leg.avg_directional_ret_pct + '%';
      verdict = {
        ready: true,
        status: (beats && profitable) ? 'EDGE' : 'NO_EDGE',
        graded: leg.n, effective_n: leg.effective_n, hit_rate: leg.hit_rate, drift_base_rate: leg.drift_null_rate,
        z_score_vs_drift: leg.z_score_vs_drift, z_score_vs_drift_raw: leg.z_score_vs_drift_raw,
        avg_return_pct: leg.avg_directional_ret_pct, profitable, beats_drift_95: beats,
        headline: (beats && profitable)
          ? 'YES — free options-flow shows edge. Following the daily $-flow direction hits ' + vpct(leg.hit_rate) + ' over ' + leg.n + ' graded calls, beats the market-drift base rate (' + vpct(leg.drift_null_rate) + ') at 95%, and is profitable (avg ' + retStr + ' per call). This justifies pursuing richer / real-time flow data.'
          : (!profitable
            ? 'NO — flow calls are directionally right ' + vpct(leg.hit_rate) + ' (n=' + leg.n + ', ' + leg.effective_n + ' independent), but average return is ' + retStr + ' per call: not profitable (small wins, big losses on misses). Free options-flow shows no tradeable edge.'
            : 'NO — flow hits ' + vpct(leg.hit_rate) + ' (n=' + leg.n + ', ' + leg.effective_n + ' independent), but that does not clear the market-drift base rate (' + vpct(leg.drift_null_rate) + ') at 95%: the hit rate is explained by drift, not a flow edge.')
      };
    }
    return json({
      ok: true, signal: 'free-cboe-options-flow', leg, verdict,
      window: windowOf(log),                 // pass-318: what the (capped, rolling) ledger actually covers
      retention: { cap: 4000, archive: '/brain/archive?log=flow', note: 'From pass-318 the cap archives older calls instead of deleting them. Calls rotated out before pass-318 are gone.' },
      horizon: horizonStats(resolved),       // realized calendar days capture -> exit (records from pass-318 on)
      sealed: log.filter(e => e && e.hash).length,
      method: 'Each weekday the worker reads the CBOE free chain (15-min delayed, daily aggregates, NOT trade-level sweeps or blocks), sums call vs put $-volume (volume x mid x 100) per name, and logs a direction when |net| > 15%. Entry = the signals-snapshot last price; exit = the Yahoo quote at the first resolving tick >= 7 calendar days later (about 5 sessions; the realized horizon is published under horizon). Hit rate is graded against the market-drift null with the overlap correction: same-name same-direction calls within 9 days count as one independent observation.',
      note: 'Forward-test of the FREE daily options-flow signal. Honest null = drift; a high hit-rate that merely rides drift is not edge. A negative z means the flow direction did worse than drift.'
    }, 200, 60);   // pass 298 (scale): response cache
  }

  // ===== Pass 248: aggregated market-wide insider feed (one cached call) =====
  // The browser "Insider Trades Live" page wants a cross-symbol feed; rather
  // than fan out 16 calls from every visitor's browser, the worker assembles
  // it once, computes buy-clusters, and edge-caches the whole thing for 1h.
  if (path === '/brain/insider-feed') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const DEFAULT_BASKET = ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'META', 'AMZN', 'GOOGL', 'AMD', 'PLTR', 'COIN', 'AVGO', 'JPM', 'GS', 'DIS', 'NFLX', 'UBER'];
    const reqSyms = (url.searchParams.get('symbols') || '').toUpperCase().split(',').map(s => s.trim()).filter(Boolean);
    const syms = (reqSyms.length ? reqSyms : DEFAULT_BASKET).slice(0, 20);
    const results = await Promise.all(syms.map(s =>
      fetchFinnhubInsider(env, s).then(t => ({ sym: s, txns: t })).catch(() => ({ sym: s, txns: null }))
    ));
    let all = [];
    for (const r of results) {
      if (!Array.isArray(r.txns)) continue;
      r.txns.slice(0, 12).forEach(t => all.push(Object.assign({}, t, { sym: r.sym })));   // most-recent 12 per symbol
    }
    all.sort((a, b) => (b.filingDate || '').localeCompare(a.filingDate || ''));
    all = all.slice(0, 150);
    // Buy clusters: a symbol with >=2 distinct insiders making OPEN-MARKET buys
    // is the classic bullish tell (multiple insiders putting cash in at once).
    const clusterBuys = all.filter(t => t.side === 'BUY' && t.openMarket);
    const bySym = {};
    clusterBuys.forEach(t => {
      const c = (bySym[t.sym] = bySym[t.sym] || { sym: t.sym, buyers: new Set(), value: 0, count: 0 });
      c.buyers.add(t.name); c.value += t.value; c.count++;
    });
    const clusters = Object.values(bySym)
      .filter(c => c.buyers.size >= 2)
      .map(c => ({ sym: c.sym, buyers: c.buyers.size, count: c.count, value: c.value }))
      .sort((a, b) => b.value - a.value);
    const buys = all.filter(t => t.side === 'BUY');
    const sells = all.filter(t => t.side === 'SELL');
    const okSyms = results.filter(r => Array.isArray(r.txns)).length;
    const resp = json({
      ok: all.length > 0,
      source: 'finnhub/sec-form4',
      symbols: syms,
      symbols_with_data: okSyms,
      count: all.length,
      buy_count: buys.length,
      sell_count: sells.length,
      buy_value: buys.reduce((s, t) => s + t.value, 0),
      sell_value: sells.reduce((s, t) => s + t.value, 0),
      clusters,
      transactions: all,
      note: 'Real SEC Form 3/4/5 across a liquid basket. Open-market P (buy) / S (sell) carry the signal; A/M/G/F are grants/exercises/gifts/tax.'
    });
    // Pass 308: an empty feed (Finnhub outage across the whole basket) is not cached.
    const feedGood = all.length > 0;
    resp.headers.set('Cache-Control', 'public, max-age=' + (feedGood ? 3600 : 60));
    if (feedGood) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 320: 13F Watch — which whale funds have filed their quarterly
  // holdings report (SEC EDGAR, free, no key). 13F-HR is due 45 days after
  // quarter end; on deadline day the marquee names land AFTER the close.
  // This reports FILINGS (who filed, when, EDGAR link) — parsing the actual
  // holdings info-table XML is a separate, heavier build. Honest by
  // construction: sec_name comes from EDGAR's own registrant record, so a
  // wrong CIK in our list shows up as a visible name mismatch, and a fetch
  // failure is an honest hole, never a fabricated row. data.sec.gov requires
  // a descriptive User-Agent per SEC fair-access policy.
  if (path === '/brain/13f') {
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const WHALES = WHALES_13F;
    async function fetchWhale(w) {
      try {
        const cik10 = String(w.cik).padStart(10, '0');
        const r = await fetch('https://data.sec.gov/submissions/CIK' + cik10 + '.json',
          secUA(env));
        if (!r.ok) return null;
        const j = await r.json();
        const rec = j.filings && j.filings.recent;
        if (!rec || !Array.isArray(rec.form)) return null;
        let idx = -1;
        for (let i = 0; i < rec.form.length; i++) {
          if (rec.form[i] === '13F-HR' || rec.form[i] === '13F-HR/A') { idx = i; break; }
        }
        const out = { cik: w.cik, label: w.label, sec_name: j.name || null, latest: null };
        if (idx >= 0) {
          const acc = rec.accessionNumber[idx];
          out.latest = {
            form: rec.form[idx],
            filingDate: rec.filingDate[idx],
            periodOfReport: (rec.reportDate && rec.reportDate[idx]) || null,   // pass 326: the as-of quarter end
            accession: acc,
            url: 'https://www.sec.gov/Archives/edgar/data/' + w.cik + '/' + acc.replace(/-/g, '') + '/' + acc + '-index.htm'
          };
        }
        return out;
      } catch (e) { return null; }
    }
    // Two waves keep the burst inside SEC's ~10 req/s fair-access guidance.
    const wave1 = await Promise.all(WHALES.slice(0, 6).map(fetchWhale));
    const wave2 = await Promise.all(WHALES.slice(6).map(fetchWhale));
    const whales = wave1.concat(wave2).filter(Boolean);
    const etNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const todayISO = etNow.getFullYear() + '-' + String(etNow.getMonth() + 1).padStart(2, '0') + '-' + String(etNow.getDate()).padStart(2, '0');
    whales.forEach(w => { if (w.latest) w.latest.filed_today = w.latest.filingDate === todayISO; });
    whales.sort((a, b) => {
      const at = a.latest ? a.latest.filingDate : '', bt = b.latest ? b.latest.filingDate : '';
      return bt.localeCompare(at);
    });
    const resp = json({
      ok: whales.length > 0,
      source: 'sec-edgar/submissions',
      count: whales.length,
      missing: WHALES.length - whales.length,
      updatedAt: Date.now(),
      whales,
      note: 'Latest 13F-HR per fund from SEC EDGAR. 13F holdings are a snapshot as of quarter end, published up to 45 days later - positions may have changed since. A filing appearing here is a fact, not an endorsement; open the EDGAR link for the actual holdings table.'
    });
    // Deadline-day filings stream in; 5-min cache on success, failures not cached (pass 308 rule).
    const w13Good = whales.length > 0;
    resp.headers.set('Cache-Control', 'public, max-age=' + (w13Good ? 300 : 60));
    if (w13Good) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 322: parsed 13F holdings + quarter-over-quarter diff. Fetches the
  // fund's two most recent 13F-HR info tables from EDGAR, parses the XML, and
  // returns top positions with ADDED/TRIMMED/NEW/EXITED changes. Restricted to
  // the tracked whale CIKs (this is not an open EDGAR proxy). Mega-fund tables
  // (Citadel/RenTech-class, tens of MB) are size-gated with an honest note —
  // the EDGAR link is the source of truth. Filings are immutable: 6h cache.
  if (path === '/brain/13f-holdings') {
    const cikRaw = parseInt(url.searchParams.get('cik') || '', 10);
    const whale = WHALES_13F.find(w => w.cik === cikRaw);
    if (!whale) return json({ ok: false, error: 'cik must be one of the tracked whales (see /brain/13f)' }, 400);
    const cache = caches.default;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const cik10 = String(whale.cik).padStart(10, '0');
    let sub = null;
    try { const r = await fetch('https://data.sec.gov/submissions/CIK' + cik10 + '.json', secUA(env)); if (r.ok) sub = await r.json(); } catch (e) {}
    if (!sub || !sub.filings || !sub.filings.recent) return json({ ok: false, error: 'EDGAR submissions unreachable' }, 502);
    const rec = sub.filings.recent;
    const accs = [];
    for (let i = 0; i < rec.form.length && accs.length < 2; i++) {
      if (rec.form[i] === '13F-HR') accs.push({ acc: rec.accessionNumber[i], date: rec.filingDate[i], period: (rec.reportDate && rec.reportDate[i]) || null });
    }
    if (!accs.length) return json({ ok: false, error: 'no 13F-HR on file for this CIK' }, 404);
    const edgarUrl = a => 'https://www.sec.gov/Archives/edgar/data/' + whale.cik + '/' + a.replace(/-/g, '') + '/' + a + '-index.htm';
    async function loadTable(acc) {
      try {
        const folder = 'https://www.sec.gov/Archives/edgar/data/' + whale.cik + '/' + acc.replace(/-/g, '') + '/';
        const ir = await fetch(folder + 'index.json', secUA(env));
        if (!ir.ok) return { err: 'filing index unreachable' };
        const idx = await ir.json();
        const files = ((idx.directory && idx.directory.item) || []).map(x => x.name);
        const xmlName = files.find(f => /infotable/i.test(f) && /\.xml$/i.test(f))
          || files.find(f => /\.xml$/i.test(f) && !/primary_doc/i.test(f));
        if (!xmlName) return { err: 'no info-table XML in the filing' };
        const rx = await fetch(folder + xmlName, secUA(env));
        if (!rx.ok) return { err: 'info table unreachable' };
        const clen = +(rx.headers.get('content-length') || 0);
        if (clen > 4000000) return { err: 'info table too large to parse in-worker (' + Math.round(clen / 1e6) + 'MB — mega-fund)' };
        const xml = await rx.text();
        if (xml.length > 4500000) return { err: 'info table too large to parse in-worker' };
        const rows = {};
        const re = /<(?:\w+:)?infoTable>([\s\S]*?)<\/(?:\w+:)?infoTable>/g;
        // Pass 325: decode XML entities — EDGAR stores "&" as "&amp;" etc.; passing
        // them through raw made the client (which escapes again) render "S&amp;P".
        const dec = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
        const tag = (block, t) => { const mm = block.match(new RegExp('<(?:\\w+:)?' + t + '>([^<]*)<')); return mm ? dec(mm[1].trim()) : ''; };
        let m, total = 0, n = 0;
        while ((m = re.exec(xml)) !== null) {
          const b = m[1];
          const name = tag(b, 'nameOfIssuer'), cusip = tag(b, 'cusip'), cls = tag(b, 'titleOfClass');
          const val = +tag(b, 'value') || 0, sh = +tag(b, 'sshPrnamt') || 0;
          const put = tag(b, 'putCall');
          const k = (cusip || name) + (put ? '|' + put : '');
          if (!rows[k]) rows[k] = { name, cls, putCall: put || null, value: 0, shares: 0 };
          rows[k].value += val; rows[k].shares += sh; total += val; n++;
        }
        if (!n) return { err: 'info table parsed to zero rows' };
        return { rows, total, positions: Object.keys(rows).length };
      } catch (e) { return { err: 'parse failed: ' + ((e && e.message) || e) }; }
    }
    const cur = await loadTable(accs[0].acc);
    if (cur.err) {
      const resp = json({
        ok: false, cik: whale.cik, label: whale.label, sec_name: sub.name || null,
        filingDate: accs[0].date, url: edgarUrl(accs[0].acc),
        note: 'Holdings not parseable in-worker: ' + cur.err + '. The EDGAR filing link is the source of truth.'
      });
      resp.headers.set('Cache-Control', 'public, max-age=60');
      return resp;
    }
    const prev = accs[1] ? await loadTable(accs[1].acc) : null;
    const prevRows = prev && !prev.err ? prev.rows : null;
    const sorted = Object.entries(cur.rows).sort((a, b) => b[1].value - a[1].value);
    const fmtPos = ([k, v]) => {
      const p = prevRows ? prevRows[k] : null;
      let change = prevRows ? (p ? (v.shares === p.shares ? 'UNCHANGED' : (v.shares > p.shares ? 'ADDED' : 'TRIMMED')) : 'NEW') : null;
      return {
        name: v.name, class: v.cls || null, putCall: v.putCall,
        value: v.value, shares: v.shares,
        pct_of_book: cur.total > 0 ? +(v.value / cur.total * 100).toFixed(2) : null,
        change,
        shares_prev: p ? p.shares : null,
        shares_chg_pct: p && p.shares > 0 ? +((v.shares / p.shares - 1) * 100).toFixed(1) : null
      };
    };
    const exited = prevRows
      ? Object.entries(prevRows).filter(([k]) => !cur.rows[k])
        .sort((a, b) => b[1].value - a[1].value).slice(0, 10)
        .map(([k, v]) => ({ name: v.name, class: v.cls || null, putCall: v.putCall, value_prev: v.value }))
      : [];
    const resp = json({
      ok: true,
      cik: whale.cik, label: whale.label, sec_name: sub.name || null,
      filingDate: accs[0].date, prevFilingDate: accs[1] ? accs[1].date : null,
      periodOfReport: accs[0].period,                                  // pass 326: holdings as-of date (quarter end)
      prevPeriodOfReport: accs[1] ? accs[1].period : null,             // trades in the diff happened BETWEEN these two dates
      url: edgarUrl(accs[0].acc),
      positions: cur.positions,
      total_value: cur.total,
      top: sorted.slice(0, 25).map(fmtPos),
      exited,
      diff_available: !!prevRows,
      note: '13F long-only snapshot as of quarter end, published up to 45 days later; value in USD as reported. Changes are share-count vs the prior 13F-HR. Not an endorsement; verify on EDGAR.'
    });
    resp.headers.set('Cache-Control', 'public, max-age=21600');   // filings are immutable
    ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  }

  // ===== Pass 252: live edge scorecard — the receipt =====
  if (path === '/brain/confluence-score') {
    const log = await kvGet(env, 'confluence_log_v1', [], 60);   // pass 298 (scale): per-colo cached read
    const resolved = log.filter(e => e && e.resolved && typeof e.ret === 'number');
    // Grade a leg: dirFn(e) -> +1 (bullish call) / -1 (bearish call) / 0 (no call).
    // A call is a HIT if the realized 5-day move went the called direction.
    // Pass 286 (CRITICAL honesty fix): grade directional calls against MARKET
    // DRIFT, not a 50% coin flip. The brain is structurally short-biased, so in
    // a down window a short book "hits" >50% on drift alone - beating a coin
    // flip proves nothing (this is the same trap pass-267 fixed in the backtest
    // metrics; it had never been applied to this live scorer). The honest null
    // for a call is the unconditional move-rate in its direction: P(up)=driftUp
    // for longs, P(down)=1-driftUp for shorts. AND a signal is only "worth it"
    // if following it is actually PROFITABLE (positive average directional
    // return) - a high hit rate with negative returns (small wins, big losses)
    // is not edge.
    const driftUp = resolved.length ? resolved.filter(e => e.ret > 0).length / resolved.length : 0.5;
    function score(entries, dirFn) {
      const calls = entries.map(e => ({ dir: dirFn(e), ret: e.ret, sym: e.sym || '?', ts: e.ts || 0 }))
        .filter(c => c.dir !== 0);
      const n = calls.length;
      const hits = calls.filter(c => (c.dir > 0 && c.ret > 0) || (c.dir < 0 && c.ret < 0)).length;
      // Directional return: + when the move went our way. Mean across calls.
      const avgDirRet = n ? calls.reduce((a, c) => a + c.ret * c.dir, 0) / n : null;
      // Expected hits if the calls had NO timing skill and only rode drift.
      let nullHits = 0;
      calls.forEach(c => { nullHits += (c.dir > 0 ? driftUp : (1 - driftUp)); });
      const p0 = n ? nullHits / n : 0.5;
      // Pass 306 (CRITICAL statistics fix): OVERLAP CORRECTION. Calls are logged
      // daily per symbol on 5-trading-day forward windows, so consecutive calls
      // on the same (symbol, direction) share ~4/5 of their window - they are
      // NOT independent observations. Treating them as independent inflated n
      // (~25-45 effective obs were reported as n=230) and produced the z=+2.94
      // "significant insider edge" that later round-tripped below its null -
      // i.e. it was likely a false positive from this exact bug. Correction:
      // count effective observations by clustering same-(sym,dir) calls within a
      // 9-calendar-day span (~5 trading days) as ONE observation, then scale the
      // z statistic by sqrt(n_eff / n) (standard cluster-correction approximation).
      const lastCounted = {};
      let nEff = 0;
      calls.slice().sort((a, b) => a.ts - b.ts).forEach(c => {
        const key = c.sym + ':' + (c.dir > 0 ? 'U' : 'D');
        if (!(key in lastCounted) || (c.ts - lastCounted[key]) >= 9 * 86400000) { nEff++; lastCounted[key] = c.ts; }
      });
      const shrink = n > 0 ? Math.sqrt(nEff / n) : 1;
      const zDriftRaw = (n >= 5 && p0 > 0 && p0 < 1) ? (hits - n * p0) / Math.sqrt(n * p0 * (1 - p0)) : null;
      const zDrift = zDriftRaw != null ? zDriftRaw * shrink : null;    // overlap-corrected
      const zCoin = n >= 5 ? ((hits - n * 0.5) / Math.sqrt(n * 0.25)) * shrink : null;
      return {
        n, hits,
        effective_n: nEff,                                             // independent observations after overlap clustering
        hit_rate: n ? +(hits / n).toFixed(4) : null,
        drift_null_rate: +p0.toFixed(4),
        avg_directional_ret_pct: avgDirRet != null ? +avgDirRet.toFixed(3) : null,
        profitable: avgDirRet != null && avgDirRet > 0,
        z_score: zCoin != null ? +zCoin.toFixed(2) : null,             // back-compat: z vs 50% (overlap-corrected)
        z_score_vs_drift: zDrift != null ? +zDrift.toFixed(2) : null,  // overlap-corrected
        z_score_vs_drift_raw: zDriftRaw != null ? +zDriftRaw.toFixed(2) : null,  // pre-correction, for transparency
        beats_coin_flip_95: zCoin != null && nEff >= 5 && zCoin > 1.64,          // back-compat (weak bar)
        beats_drift_95: zDrift != null && nEff >= 5 && zDrift > 1.64             // the honest bar (corrected)
      };
    }
    const confDir = e => (e.brainDir !== 0 && e.insDir !== 0 && Math.sign(e.brainDir) === Math.sign(e.insDir)) ? e.brainDir : 0;
    // Pass 254: ALPHA (high-conviction) + POTD (single best per day) subsets.
    // These are what we BROADCAST + grade; the full 72-name universe is just
    // background training noise (the brain is often "bearish on everything").
    const convOf = e => Math.abs((e.predProb || 0.5) - 0.5);
    const byDayR = {};
    resolved.filter(e => !BROADCAST_EXCLUDE.has(e.sym)).forEach(e => { (byDayR[e.dayKey] = byDayR[e.dayKey] || []).push(e); });   // pass 333: broadcast-eligible only
    const potdResolved = [], alphaResolved = [];
    Object.values(byDayR).forEach(day => {
      const s = day.slice().sort((a, b) => convOf(b) - convOf(a));
      if (s[0]) potdResolved.push(s[0]);          // single highest-conviction call that day
      s.slice(0, 8).forEach(e => alphaResolved.push(e));  // top-8 conviction = the "alpha" set
    });
    const pending = log.filter(e => e && !e.resolved);
    const oldestPendingTs = pending.reduce((m, e) => Math.min(m, e.ts || Infinity), Infinity);
    const daysToFirst = (resolved.length === 0 && isFinite(oldestPendingTs))
      ? Math.max(0, Math.ceil((oldestPendingTs + 7 * 86400000 - Date.now()) / 86400000)) : 0;
    const brainLeg = score(resolved, e => e.brainDir);
    const insiderLeg = score(resolved, e => e.insDir);
    const confluenceLeg = score(resolved, confDir);
    const potdLeg = score(potdResolved, e => e.brainDir);
    const alphaLeg = score(alphaResolved, e => e.brainDir);
    // Pass 262: self-computing VERDICT on whether fusing signals (brain + insider
    // AGREEMENT) is worth it — the real test of whether paying for richer flow data
    // would pay off. Reports itself in plain English the moment there are enough
    // graded confluence calls; no external scheduler needed (the worker grades 24/7).
    const VERDICT_MIN_N = 20;
    const vpct = x => (x == null ? 'n/a' : (x * 100).toFixed(1) + '%');
    let verdict;
    if (confluenceLeg.n < VERDICT_MIN_N) {
      verdict = {
        ready: false,
        graded: confluenceLeg.n,
        need: VERDICT_MIN_N,
        headline: 'Confluence forward-test still accruing — ' + confluenceLeg.n + ' of ' + VERDICT_MIN_N + ' confluence calls graded. No verdict yet; it fills in over the coming weeks (each call grades 5 trading days after it is made).'
      };
    } else {
      const cHit = confluenceLeg.hit_rate, bHit = (brainLeg.n >= 10) ? brainLeg.hit_rate : null;
      const iHit = (insiderLeg && insiderLeg.n >= 10) ? insiderLeg.hit_rate : null;
      const beatsDrift = !!confluenceLeg.beats_drift_95;
      const profitable = !!confluenceLeg.profitable;
      const beatsBrain = (bHit != null) ? (cHit > bHit) : null;   // confluence stronger than brain-only?
      // Pass 295 (honest attribution): the old test only compared confluence to
      // BRAIN-ONLY, so it credited "fusing signals" even when the edge was
      // entirely the insider leg (brain adds nothing, confluence just rides the
      // insider signal). Compare to the BEST single component (insider) too:
      // fusing only genuinely "adds edge" if it beats insider-alone by a real
      // margin. If it doesn't, the edge is the INSIDER data and we say exactly
      // that, rather than taking credit for a fusion that isn't doing the work.
      const insiderEdge = !!(insiderLeg && insiderLeg.beats_drift_95 && insiderLeg.profitable && insiderLeg.n >= 20);
      const fusionBeatsInsider = (iHit != null) ? (cHit > iHit + 0.01) : null;  // needs a real margin, not noise
      const worthIt = beatsDrift && profitable && beatsBrain === true && fusionBeatsInsider !== false;
      const driftPct = vpct(confluenceLeg.drift_null_rate);
      const retStr = (confluenceLeg.avg_directional_ret_pct >= 0 ? '+' : '') + confluenceLeg.avg_directional_ret_pct + '%';
      const iPct = vpct(iHit);
      const iRet = (insiderLeg && insiderLeg.avg_directional_ret_pct != null) ? ((insiderLeg.avg_directional_ret_pct >= 0 ? '+' : '') + insiderLeg.avg_directional_ret_pct + '%') : 'n/a';
      let headline;
      if (worthIt) {
        headline = 'YES — fusing genuinely adds edge. Confluence (brain + insiders agree) hits ' + vpct(cHit) + ' over ' + confluenceLeg.n + ' graded, beats the drift base (' + driftPct + ') at 95%, is profitable (avg ' + retStr + '/call), and beats BOTH brain-only (' + vpct(bHit) + ')' + (iHit != null ? ' and insider-only (' + iPct + ')' : '') + '. The combination carries real, incremental edge.';
      } else if (beatsDrift && profitable && insiderEdge && fusionBeatsInsider === false) {
        headline = 'REAL EDGE — but it is the INSIDER signal, not the model. Insider open-market buy-clusters call 5-day direction right ' + iPct + ' over ' + insiderLeg.n + ' graded (beats the selection-adjusted drift base at 95%, avg ' + iRet + '/call) — consistent with the long-documented insider-buying anomaly. The TA brain alone shows NO edge (' + vpct(bHit) + ', explained by drift). Requiring the brain to also agree (confluence, ' + vpct(cHit) + ') does NOT improve on insiders alone — so credit the insider data, not the fusion. Actionable, but honestly attributed.';
      } else if (!profitable) {
        headline = 'NOT YET — confluence calls are directionally right ' + vpct(cHit) + ' of the time (n=' + confluenceLeg.n + '), but average return is ' + retStr + ' per call: directionally right is not the same as profitable (small wins, big losses on the misses). On this evidence, paying for flow data is not justified.';
      } else if (!beatsDrift) {
        headline = 'NOT YET — confluence hits ' + vpct(cHit) + ' (n=' + confluenceLeg.n + '), but that does not clear the market-drift base rate (' + driftPct + ') at 95%: the hit rate is explained by drift, not timing edge. Paying for flow data is not justified.';
      } else {
        headline = 'PARTIAL — confluence beats drift and is profitable, but does not clearly beat its best single component (insider-only ' + iPct + '), so fusing adds little on its own. The edge, if any, is in one signal — not the combination.';
      }
      verdict = {
        ready: true,
        n: confluenceLeg.n,
        confluence_hit_rate: cHit,
        brain_hit_rate: bHit,
        insider_hit_rate: iHit,
        drift_base_rate: confluenceLeg.drift_null_rate,
        avg_return_pct: confluenceLeg.avg_directional_ret_pct,
        confluence_profitable: profitable,
        confluence_beats_drift_95: beatsDrift,
        confluence_beats_coin_flip_95: !!confluenceLeg.beats_coin_flip_95,  // back-compat (weak bar)
        confluence_beats_brain_only: beatsBrain,
        insider_edge_found: insiderEdge,
        fusion_beats_insider: fusionBeatsInsider,
        fusing_worth_it: worthIt,
        headline: headline
      };
    }
    return json({
      ok: true,
      total_logged: log.length,
      graded: resolved.length,
      pending: pending.length,
      days_to_first_grade: daysToFirst,
      verdict,                                          // pass 262: the plain-English answer (self-computing)
      potd: potdLeg,     // pass 254: Pick-of-the-Day record (broadcast)
      alpha: alphaLeg,   // pass 254: high-conviction record (broadcast)
      brain: brainLeg,   // full universe (background training)
      insider: insiderLeg,
      confluence: confluenceLeg,
      // Pass 253: per-trade resolved calls so the Money Made page can show a REAL
      // dollar track record from the 24/7 worker (not the tab-only browser brain).
      recent_resolved: resolved.slice(-80).reverse().map(e => ({
        sym: e.sym, ts: e.ts, dayKey: e.dayKey,
        dir: e.brainDir, ret: e.ret, predProb: e.predProb,
        conf: (e.brainDir !== 0 && e.insDir !== 0 && Math.sign(e.brainDir) === Math.sign(e.insDir))
      })),
      // Pass-318 (audit 2026-11-03): disclose what the capped ledger covers. The 4,000 cap made this a ROLLING
      // window (measured live: 8/19-11/3, about 11 weeks); it now archives instead of deleting (calls dropped
      // earlier are gone).
      window: windowOf(log),
      retention: { cap: 4000, at_cap: log.length >= 4000, archive: '/brain/archive?log=confluence', note: 'From pass-318 the cap archives older calls instead of deleting them. Calls rotated out before pass-318 are gone, so every figure here covers the window above, not the full history.' },
      horizon: horizonStats(resolved),
      sealed: log.filter(e => e && e.hash).length,
      note: 'Live FORWARD test: each daily directional call graded against the realized move from the signals-snapshot entry to the Yahoo quote at the first resolving tick >= 7 calendar days later (about 5 sessions; see horizon). Hit = direction correct. Significance uses the overlap correction (effective_n). The brain’s BACKtested edge is in /brain/metrics.'
    }, 200, 60);   // pass 298 (scale): response cache
  }

  // ===== Pass-318: append-only archive of ledger records the caps rotated out (read-only).
  // GET /brain/archive?log=flow|confluence|radar            -> the months held + counts
  // GET /brain/archive?log=flow|confluence|radar&month=YYYYMM -> that month's records
  if (path === '/brain/archive') {
    const name = (url.searchParams.get('log') || '').toLowerCase();
    if (['flow', 'confluence', 'radar', 'journal'].indexOf(name) < 0) return json({ ok: false, error: 'log must be flow, confluence, radar or journal' }, 400);
    const month = (url.searchParams.get('month') || '').replace(/[^0-9]/g, '').slice(0, 6);
    if (month) {
      const recs = await kvGet(env, 'archive_' + name + '_' + month, [], 300);
      return json({ ok: true, log: name, month, count: recs.length, records: recs }, 200, 300);
    }
    let keys = [];
    try { const l = await env.BRAIN_KV.list({ prefix: 'archive_' + name + '_' }); keys = (l.keys || []).map(k => k.name); } catch (e) {}
    return json({ ok: true, log: name, months: keys.map(k => k.slice(('archive_' + name + '_').length)).sort(),
      note: 'Records the 4,000 (flow, confluence) / 6,000 (radar) caps rotated out, kept append-only from pass-318 on; journal = the brain’s graded calls past its 35,000 cap, archived in batches from pass-330 on (none yet: the cap is months away).' }, 200, 3600);
  }

  // ===== Pass-318: verify the hash chain of sealed capture records (read-only).
  if (path === '/brain/ledger-verify') {
    const name = (url.searchParams.get('log') || '').toLowerCase();
    const key = { flow: 'flow_log_v1', confluence: 'confluence_log_v1' }[name];
    if (!key) return json({ ok: false, error: 'log must be flow or confluence' }, 400);
    const log = await kvGet(env, key, [], 60);
    const v = await verifyChain(log);
    return json(Object.assign({ ok: true, log: name, note: 'Each sealed record hashes its capture fields plus the previous sealed record’s hash. Outcome fields are appended later and are outside the seal. Legacy = captured before pass-318 (unsealed).' }, v), 200, 300);
  }

  // ===== Pass 254: today's broadcast picks — the single Pick of the Day + the
  // high-conviction Alpha list (from the live signal universe, ranked by how far
  // the brain's 5-day P(up) is from a coin flip). This is the public face; the
  // full universe stays in the background. =====
  if (path === '/brain/picks') {
    // Pass 296 (scale): per-colo cached read (30s); cron rewrites SIGNALS ~1/3min.
    const [snap, constraints, liveCal] = await Promise.all([
      kvGet(env, KV_KEYS.SIGNALS, { updatedAt: 0, signals: {} }, 30),
      loadConstraints(env),
      kvGet(env, KV_KEYS.LIVE_CAL, null, 60)   // pass 333
    ]);
    const allSigs = Object.values(snap.signals || {})
      .filter(s => s && typeof s.predProb === 'number' && s.last > 0)
      .filter(s => (Date.now() - (s.ts || 0)) < 4 * 24 * 60 * 60 * 1000);
    // Pass 258: gate broadcasts through the editable constraints (noise control).
    // The brain still SCORES + TRAINS on the whole universe; constraints only
    // decide what we surface as a pick.
    // Pass 328: VIX stays in the training universe (vol-regime input) but spot
    // VIX is NOT a tradeable instrument - broadcasting it as the "Pick of the
    // Day" hands the reader something they literally cannot buy. The tradeable
    // vol expressions (VXX/UVXY) are in the universe and rank on their own.
    // Pass 333: generalized to BROADCAST_EXCLUDE (VIX, decaying vol ETPs, FX,
    // rates, country funds, commodities) - picks are options plays on stocks and
    // index/sector ETFs only.
    const sigs = applyConstraints(allSigs, constraints).filter(s => !BROADCAST_EXCLUDE.has(s.sym));
    sigs.forEach(s => { s._conv = Math.abs(s.predProb - 0.5); });
    sigs.sort((a, b) => b._conv - a._conv);
    // Pass 307 (honesty): each signal carries its own scan timestamp. The SIGNALS
    // snapshot survives weekends/overnights (<4d filter), so Monday pre-open the
    // "picks" are really FRIDAY'S closing scan — but the response's updatedAt is
    // fresh (cron rewrites the envelope every tick). Expose per-pick `ts` +
    // `as_of` and a `stale_scan` flag so clients can label "as of Fri close"
    // instead of implying a live intraday read (e.g. "12.3× normal volume" at
    // 8:45am Monday is Friday's close volume, not this morning's).
    const etKeyOf = t => {
      const et = new Date(new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York' }));
      return et.getUTCFullYear() * 10000 + (et.getUTCMonth() + 1) * 100 + et.getUTCDate();
    };
    const todayKey = etKeyOf(Date.now());
    const fmt = s => {
      const sigDay = s.ts ? etKeyOf(s.ts) : null;
      return {
        sym: s.sym,
        last: s.last,
        predProb: +s.predProb.toFixed(4),
        dir: s.predProb >= 0.5 ? 'UP' : 'DOWN',
        conviction: +(s._conv * 2).toFixed(3),   // 0..1 (0 = coin flip, 1 = certain)
        pct_up: Math.round(s.predProb * 100),
        changePct: s.changePct != null ? +(+s.changePct).toFixed(2) : null,
        rvol: s.rvol != null ? +(+s.rvol).toFixed(2) : null,
        signal: s.signal || null,
        reason: s.reason || null,
        ts: s.ts || null,
        as_of: sigDay ? String(sigDay).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : null,
        stale_scan: sigDay != null && sigDay !== todayKey
      };
    };
    const alpha = sigs.filter(s => (s._conv * 2) >= constraints.min_conviction).slice(0, constraints.alpha_max).map(fmt);
    // Pick of the Day = highest-conviction constraint-passing call, but only if it
    // clears potd_min_conviction (so a flat tape doesn't force a junk pick).
    const potdSig = sigs.length && (sigs[0]._conv * 2) >= constraints.potd_min_conviction ? sigs[0] : null;
    // Best Long = the single most bullish constraint-passing name, so there is
    // ALWAYS an actionable long even when the top-conviction pick is a DOWN call.
    // `weak` flags that even the best lean is below the 0.52 UP threshold.
    const longs = sigs.slice().sort((a, b) => b.predProb - a.predProb);
    const bestLongSig = longs.length ? longs[0] : null;
    const best_long = bestLongSig
      ? Object.assign(fmt(bestLongSig), { weak: bestLongSig.predProb < 0.52 })
      : null;
    // Pass 333: NO PLAY while the live self-calibration says the direction signal
    // is uninformative. The ranking is kept (as model_leans) for transparency,
    // but nothing is presented as a pick.
    const noPlay = !!(liveCal && liveCal.n >= 300 && !liveCal.informative);
    const calibration = liveCal ? {
      slope_a: liveCal.a, intercept_b: liveCal.b, graded_calls: liveCal.n,
      informative: !!liveCal.informative, up_rate: liveCal.up_rate,
      fitted: liveCal.fittedAt ? new Date(liveCal.fittedAt).toISOString() : null
    } : null;
    return json({
      ok: true,
      updatedAt: snap.updatedAt || 0,
      ageSec: snap.updatedAt ? Math.floor((Date.now() - snap.updatedAt) / 1000) : null,
      universe_scored: allSigs.length,        // how many names the brain scored
      universe_size: sigs.length,             // how many passed the constraints (broadcastable)
      filtered_out: allSigs.length - sigs.length, // noise removed by constraints
      constraints,                            // the constraints in force (transparency)
      pick_of_day: noPlay ? null : (potdSig ? fmt(potdSig) : null),
      best_long: noPlay ? null : best_long,
      alpha: noPlay ? [] : alpha,
      no_play: noPlay ? {
        reason: 'The brain refits its own calibration daily on its graded 5-day calls. Right now that fit says its direction signal is uninformative (slope ' + liveCal.a + ' on ' + liveCal.n + ' calls; needs > 0.2), so no pick is broadcast until the record earns one.',
        calibration
      } : null,
      calibration,
      model_leans: noPlay ? sigs.slice()
        .sort((x, y) => Math.abs((y.predProbModel != null ? y.predProbModel : y.predProb) - 0.5) - Math.abs((x.predProbModel != null ? x.predProbModel : x.predProb) - 0.5))
        .slice(0, 8)
        .map(s2 => Object.assign(fmt(s2), { pct_up_model: Math.round((s2.predProbModel != null ? s2.predProbModel : s2.predProb) * 100) })) : undefined,
      note: 'Pick of the Day = the brain’s single highest-conviction 5-day call among names that pass your constraints (can be UP or DOWN). Best Long = the single most bullish passing name (weak=true means no real long edge today). Alpha = top passing leans. Constraints are editable at /brain/constraints; the brain still trains on the FULL universe — constraints only govern what gets broadcast. Records are in /brain/confluence-score; which conditions actually carry edge is in /brain/segments.'
    }, 200, 30);
  }

  if (path === '/brain/constraints') {
    // Pass 258: read (public) or update (admin) the broadcast noise-control
    // constraints. GET is open so the website + anyone can see exactly what
    // filters are in force (transparency). POST requires the admin token.
    if (request.method === 'POST') {
      const auth = request.headers.get('Authorization') || '';
      if ((!env.ADMIN_TOKEN || !timingSafeEqualHex(auth, 'Bearer ' + env.ADMIN_TOKEN))) return json({ error: 'unauthorized' }, 401);
      let patch;
      try { patch = await request.json(); } catch (e) { return json({ error: 'invalid JSON body' }, 400); }
      if (url.searchParams.get('reset') === '1') {
        const fresh = defaultConstraints();
        fresh.updatedAt = Date.now();
        fresh.updatedBy = 'reset';
        await kvPut(env, KV_KEYS.CONSTRAINTS, fresh);
        return json({ ok: true, reset: true, constraints: fresh });
      }
      const current = await loadConstraints(env);
      const next = sanitizeConstraints(patch || {}, current);
      next.updatedAt = Date.now();
      next.updatedBy = 'admin';
      await kvPut(env, KV_KEYS.CONSTRAINTS, next);
      return json({ ok: true, constraints: next });
    }
    const c = await loadConstraints(env);
    return json({ ok: true, constraints: c, defaults: defaultConstraints(), universe: UNIVERSE, note: 'Edit these at constraints.html. They govern what becomes a Pick of the Day / Alpha / Best Long. The brain trains on the full universe regardless; this is purely noise control on what gets surfaced.' }, 200, 60);  // pass 298 (scale): read-only, changes only on admin POST
  }

  if (path === '/brain/segments') {
    // Pass 258: which conditions actually carry edge — the brain's learned map of
    // signal vs noise. Two views: (1) live = the graded forward record (accrues
    // over weeks, same log the Edge Scorecard uses); (2) backtest = the held-out
    // test pairs (thousands, available now) bucketed by conviction.
    const [log, heldoutRaw] = await Promise.all([
      kvGet(env, 'confluence_log_v1', []),
      kvGet(env, KV_KEYS.HELDOUT, [])
    ]);
    const liveSeg = confluenceSegments(log);
    return json(Object.assign({ ok: true, live: liveSeg, backtest: backtestSegments(heldoutRaw) }, liveSeg));
  }

  if (path === '/brain/research') {
    // Pass 264: what the features CAN predict — the "hunt for real signal" result.
    const r = await kvGet(env, KV_KEYS.RESEARCH, null);
    return json(r ? Object.assign({ ok: true }, r) : { ok: false, note: 'no research yet — computed on the next bootstrap' });
  }

  if (path === '/brain/digest-now' && request.method === 'POST') {
    // Pass 257: force-send today's Pick of the Day to the configured Discord
    // webhook RIGHT NOW (bypasses the morning/once-a-day gates). Lets Brandon
    // confirm his webhook works without waiting until 9am. Admin-token gated.
    const auth = request.headers.get('Authorization') || '';
    if ((!env.ADMIN_TOKEN || !timingSafeEqualHex(auth, 'Bearer ' + env.ADMIN_TOKEN))) return json({ error: 'unauthorized' }, 401);
    const webhook = (env.DISCORD_WEBHOOK_URL || '').trim();
    if (!isDiscordWebhook(webhook)) {
      return json({ ok: false, error: 'DISCORD_WEBHOOK_URL secret not set or invalid. Run: cd worker && npx wrangler secret put DISCORD_WEBHOOK_URL --config wrangler.toml' }, 400);
    }
    const snap = await kvGet(env, KV_KEYS.SIGNALS, { signals: {} });
    const picks = digestPicksFromSnap(snap);
    if (!picks) return json({ ok: false, error: 'not enough fresh signals to build a pick yet (need >=8)' }, 503);
    const res = await postDiscordDigest(env, picks);
    return json({ ok: res.ok, status: res.status || null, potd: picks.potd.sym, best_long: picks.bestLong.sym, note: res.ok ? 'posted to Discord' : 'discord post failed' });
  }

  if (path === '/brain/predict') {
    // Pass 217: ad-hoc prediction for any symbol — useful for browser pages
    // that want a live calibrated probability WITHOUT waiting for the next
    // cron tick to capture it. Pulls fresh Finnhub quote, uses stored bar
    // history for the rich features, applies the current model + Platt.
    // Returns BOTH raw and calibrated probabilities so the caller can pick.
    const sym = (url.searchParams.get('sym') || '').toUpperCase().trim();
    if (!sym) return json({ error: 'missing ?sym=X' }, 400);
    if (!UNIVERSE.includes(sym)) return json({ error: 'symbol not in universe', sym, universe_size: UNIVERSE.length }, 404);
    const [model, barsHistory, platt, liveCal] = await Promise.all([
      kvGet(env, KV_KEYS.MODEL, newModel()),
      kvGet(env, KV_KEYS.BARS_HISTORY, {}),
      kvGet(env, KV_KEYS.PLATT, null),
      kvGet(env, KV_KEYS.LIVE_CAL, null, 300)
    ]);
    const quote = await fetchLiveQuote(env, sym);  // pass 234: Yahoo-primary (carries volume)
    if (!quote) return json({ error: 'live quote unavailable', sym }, 503);
    // Snapshot vix from KV's bar history if available, else default
    const vixBars = barsHistory.VIX;
    const vix = (vixBars && vixBars.length > 0) ? vixBars[vixBars.length - 1].close : 18;
    const history = barsHistory[sym] || [];
    const features = extractRichFeatures(quote, history, { vix });
    const rawProb = predict(model, features);
    const adjProb = applySymBias(rawProb, sym, model);  // pass 234: per-symbol recalibration
    const modelProb = applyPlatt(adjProb, platt);
    // Pass-324 (Brandon's 11/13 screenshots): predProb used to be this bootstrap-Platt number (SPY 80% on a NO PLAY
    // day), so Horizons, options-lab and live-watcher showed and traded a confidence the desk's own daily
    // calibration rejects, while /brain/signals showed 44.8% for every name. predProb is now the SAME live-calibrated
    // probability /brain/signals and /brain/picks use; the model's own number stays available as predProbModel.
    const calOn = !!(liveCal && liveCal.n >= 300);
    const calibratedProb = calOn ? applyLiveCalibration(adjProb, liveCal) : modelProb;
    const noPlay = !!(calOn && !liveCal.informative);
    const conviction = Math.max(calibratedProb, 1 - calibratedProb);
    const direction = noPlay ? 'NONE' : (calibratedProb >= 0.5 ? 'LONG' : 'SHORT');
    return json({
      sym,
      quote: { last: quote.last, prevClose: quote.prevClose, changePct: quote.changePct, ts: quote.ts },
      predProb: calibratedProb,
      predProbModel: modelProb,
      live_calibrated: calOn,
      no_play: noPlay,
      calibration: liveCal ? { slope_a: liveCal.a, intercept_b: liveCal.b, graded_calls: liveCal.n, informative: !!liveCal.informative } : null,
      predProbRaw: rawProb,
      plattApplied: !!platt && !platt.rejected && typeof platt.a === 'number' && platt.a >= 0.2,
      conviction,
      direction,
      features,
      bars_in_history: history.length,
      vix,
      model_n_trained: model.n_trained,
      worker_version: WORKER_VERSION
    });
  }

  if (path === '/brain/symbols') {
    // Pass 194: per-symbol breakdown — which symbols brain is good/bad at.
    // Pass 215 (precision): COMBINE both random_split AND walk_forward
    // heldout sets. Each split is ~1,100 examples / ~71 symbols ≈ ~15 per sym,
    // which is too noisy for per-symbol BSS to mean anything (a single
    // 3-for-3 lucky streak gives BSS=+0.5). Combining doubles per-symbol n
    // to ~30 which is the minimum for stable directional inference.
    // Also adds Wilson-interval-style CI on accuracy and exposes `stable`
    // flag (n >= MIN_N_STABLE) so the UI can filter out noise rows.
    const MIN_N_STABLE = 10;  // below this, per-sym stats are noise
    const heldoutRaw = await kvGet(env, KV_KEYS.HELDOUT, [], 60);   // pass 298 (scale): per-colo cached reads
    const journal = await kvGet(env, KV_KEYS.JOURNAL, [], 60);
    let pairs;
    if (Array.isArray(heldoutRaw)) {
      pairs = heldoutRaw;
    } else {
      const rs = Array.isArray(heldoutRaw.random_split) ? heldoutRaw.random_split : [];
      const wf = Array.isArray(heldoutRaw.walk_forward) ? heldoutRaw.walk_forward : [];
      pairs = rs.concat(wf);
    }
    const bySym = {};
    for (const item of pairs) {
      if (!item || typeof item !== 'object') continue;
      const { p, y, sym } = item;
      if (!sym) continue;
      if (typeof p !== 'number' || typeof y !== 'number') continue;
      if (!Number.isFinite(p) || !Number.isFinite(y)) continue;
      if (!bySym[sym]) bySym[sym] = { n: 0, correct: 0, brierSum: 0 };
      bySym[sym].n++;
      if ((p >= 0.5 ? 1 : 0) === y) bySym[sym].correct++;
      bySym[sym].brierSum += (p - y) * (p - y);
    }
    // Pass 218k/227: per-symbol live stats key on MID resolution (5d) ONLY —
    // that's the horizon the brain trains and predicts on (pass 218/226). The
    // pre-227 code fell back to SHORT (1d) "for legacy entries", but in practice
    // that fired for EVERY entry younger than the 5d horizon (short resolves at
    // 24h, mid at 168h), silently reporting 1-day outcomes and mixing horizons
    // in one accuracy number. Mid-only keeps it honest; entries with no mid
    // resolution yet are simply excluded until they mature. Skip 'flat'.
    function liveOutcomeOf(e) {
      if (!e || !e.resolved || typeof e.resolved !== 'object') return null;
      const o = e.resolved.mid;
      if (!o || o === false || o === 'flat') return null;
      return o;
    }
    const live = scoredCalls(journal).filter(e => liveOutcomeOf(e));   // pass-335: closed-day copies left out
    const liveBySym = {};
    for (const e of live) {
      if (!liveBySym[e.sym]) liveBySym[e.sym] = { n: 0, correct: 0 };
      liveBySym[e.sym].n++;
      if (liveOutcomeOf(e) === 'correct') liveBySym[e.sym].correct++;
    }
    // Wilson 95% lower-bound on accuracy. For symbols with small n, the
    // lower bound is dramatically below the point estimate — gives the UI
    // a way to rank by "conservatively edge-positive" instead of by raw
    // BSS where a 3-for-3 streak looks identical to a 30-for-40 record.
    function wilsonLower(correct, n) {
      if (n === 0) return 0;
      const p = correct / n;
      const z = 1.96;  // 95% CI
      const denom = 1 + (z * z) / n;
      const center = p + (z * z) / (2 * n);
      const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
      return Math.max(0, (center - margin) / denom);
    }
    const rows = Object.entries(bySym).map(([sym, v]) => ({
      sym,
      heldout_n: v.n,
      heldout_acc: +(v.correct / v.n).toFixed(4),
      heldout_acc_lower95: +wilsonLower(v.correct, v.n).toFixed(4),
      heldout_bss: +(1 - (v.brierSum / v.n) / 0.25).toFixed(4),
      stable: v.n >= MIN_N_STABLE,  // pass 215: trustworthy sample size flag
      live_n: liveBySym[sym] ? liveBySym[sym].n : 0,
      live_acc: liveBySym[sym] && liveBySym[sym].n > 0 ? +(liveBySym[sym].correct / liveBySym[sym].n).toFixed(4) : null
    })).sort((a, b) => b.heldout_bss - a.heldout_bss);
    const stableCount = rows.filter(r => r.stable).length;
    return json({
      symbols: rows,
      total: rows.length,
      stable_count: stableCount,
      min_n_stable: MIN_N_STABLE,
      note: 'BSS is noise-dominated for symbols with n < ' + MIN_N_STABLE + '. UI should sort/filter by `stable` flag.'
    }, 200, 60);
  }

  if (path === '/brain/metrics') {
    // Pass 191-192: real signal-vs-noise metrics from BOTH random-split
    // held-out (stationary upper bound) AND walk-forward (honest trading test).
    const heldoutRaw = await kvGet(env, KV_KEYS.HELDOUT, [], 60);   // pass 298 (scale): per-colo cached reads
    const journal = await kvGet(env, KV_KEYS.JOURNAL, [], 60);
    // Backwards-compat: pass 191 stored a flat array; pass 192 stores
    // { random_split, walk_forward }.
    const heldout = Array.isArray(heldoutRaw) ? heldoutRaw : (heldoutRaw.random_split || []);
    const walkForwardSet = !Array.isArray(heldoutRaw) ? (heldoutRaw.walk_forward || []) : [];

    function computeMetrics(pairs) {
      // Pass 201: filter out malformed entries (null, non-numeric p/y) before
      // computing — destructure-null would throw, NaN p/y would poison brier.
      const valid = (Array.isArray(pairs) ? pairs : []).filter(it =>
        it && typeof it === 'object' &&
        typeof it.p === 'number' && Number.isFinite(it.p) &&
        typeof it.y === 'number' && Number.isFinite(it.y));
      if (valid.length === 0) return null;
      let correct = 0, brierSum = 0;
      const bins = Array(10).fill(0).map(() => ({ n: 0, sum_y: 0, sum_p: 0 }));
      for (const { p, y } of valid) {
        if ((p >= 0.5 ? 1 : 0) === y) correct++;
        brierSum += (p - y) * (p - y);
        const bin = Math.min(9, Math.floor(p * 10));
        bins[bin].n++;
        bins[bin].sum_y += y;
        bins[bin].sum_p += p;
      }
      const brier = brierSum / valid.length;
      const bss = 1 - (brier / 0.25);
      let ece = 0;
      for (const b of bins) {
        if (b.n === 0) continue;
        const actualRate = b.sum_y / b.n;
        const meanProb = b.sum_p / b.n;
        ece += (b.n / valid.length) * Math.abs(actualRate - meanProb);
      }
      const acc = correct / valid.length;
      const z = (acc - 0.5) / Math.sqrt(0.25 / valid.length);
      const pValue = 2 * (1 - normalCdf(Math.abs(z)));
      // Pass 266 (honest skill vs drift): the relevant baseline is NOT a coin flip,
      // it's "always predict the majority direction" (the drift base rate). Dense
      // direction can score 54% just by riding an up-market. skill_above_base is the
      // accuracy MINUS that naive baseline — that's the real timing edge. We test
      // significance against the base rate, not 0.5, so beta is not sold as alpha.
      const meanY = valid.reduce((s, it) => s + it.y, 0) / valid.length;
      const baseRate = Math.max(meanY, 1 - meanY);
      const skill = acc - baseRate;
      const zBase = Math.sqrt(baseRate * (1 - baseRate) / valid.length) > 0
        ? skill / Math.sqrt(baseRate * (1 - baseRate) / valid.length) : 0;
      const pBase = 2 * (1 - normalCdf(Math.abs(zBase)));
      // Pass-336 (honest significance + the fair bar). Two things were wrong with the fields below:
      //  1. z_score / p_value / beats_base_rate_95 counted every row as an independent trial. A walk-forward test is
      //     ~24 sessions x ~80 names of overlapping 5-day outcomes; on 11/29/2026 the stored test read z = 8.8,
      //     p = 0.0000 "significant" for a model with no skill. Now the unit is the ET week: each week's hit rate
      //     minus what that week's own up/down mix would hit at random, t-tested across weeks (guard.js weeklySkill).
      //     Rows without a date cannot be grouped, so they can never read as significant.
      //  2. base_rate is "always the window's majority direction", which needs hindsight and is not always UP. The
      //     fair bar is the model's own mix at random (pass 350): chance_rate, skill_vs_own_mix.
      //  The row-count figures stay as *_raw for the record.
      const ms = mixStats(valid.map(it => it.p), valid.map(it => it.y));
      const dated = valid.filter(it => typeof it.ts === 'number' && it.ts > 0);
      const wk = dated.length === valid.length ? weeklySkill(dated.map(it => ({ dayKey: etDayKey(it.ts), p: it.p, y: it.y }))) : null;
      const beats = !!(wk && wk.beats_95);
      const ownSkill = ms ? ms.skill : null;
      const out = {
        n: valid.length,
        accuracy: +acc.toFixed(4),
        up_rate: ms ? ms.up_rate : null,                // share of the test's name-days that rose
        called_up: ms ? ms.called_up : null,            // share the model called UP
        chance_rate: ms ? ms.chance : null,             // what that mix hits at random (the fair bar)
        skill_vs_own_mix: ownSkill,                     // accuracy - chance_rate
        auc: ms ? ms.auc : null,                        // ranking skill; 0.5 = none
        weeks: wk ? wk.weeks : null,                    // independent-ish units behind the test
        mean_weekly_skill: wk ? wk.mean_weekly_skill : null,
        mean_weekly_skill_se: wk ? wk.mean_weekly_skill_se : null,
        skill_t: wk ? wk.t : null, skill_df: wk ? wk.df : null,
        base_rate: +baseRate.toFixed(4),               // pass 266: "always the majority direction" (needs hindsight)
        skill_above_base: +skill.toFixed(4),           // pass 266: accuracy - base_rate
        beats_base_rate_95: beats,                     // pass-336: weekly skill vs own mix > 0 at one-sided 95%, >= 4 full weeks
        brier: +brier.toFixed(4),
        bss: +bss.toFixed(4),
        ece: +ece.toFixed(4),
        z_score: wk && wk.t != null ? wk.t : null,     // pass-336: the weekly t statistic (was a row-count z vs 50%)
        p_value: wk && wk.p_one_sided != null ? wk.p_one_sided : null,   // pass-336: one-sided, from the weekly t-test
        significant: beats,
        z_score_raw: +z.toFixed(3),                    // vs a 50% coin flip, every row counted as independent: overstated
        p_value_raw: +pValue.toFixed(4),
        significance_basis: wk ? 'ET weeks (' + wk.weeks + ' full): weekly hit rate minus the week’s own-mix chance, one-sample t-test' : 'these rows carry no dates, so they cannot be grouped by week: not testable',
        verdict: beats ? 'SKILL (beats its own mix across weeks, 95%)' : (ownSkill != null && ownSkill > 0 ? 'NO PROVEN SKILL (above its own mix, inside the noise)' : 'NO SKILL (at or below its own mix)')
      };
      const tsV = dated.map(it => it.ts);
      if (tsV.length) { out.window_from = etDayKey(Math.min.apply(null, tsV)); out.window_to = etDayKey(Math.max.apply(null, tsV)); }
      return out;
    }

    const randomMetrics = computeMetrics(heldout);
    const walkForwardMetrics = computeMetrics(walkForwardSet);
    // Pass-336: say WHEN these tests were run. They belong to the deployed model's own retrain, so they can be weeks
    // old while an incumbent is kept (window_from / window_to come from the rows; fitted_at from pass-336 on).
    if (heldoutRaw && heldoutRaw.fittedAt) {
      if (walkForwardMetrics) walkForwardMetrics.fitted_at = heldoutRaw.fittedAt;
      if (randomMetrics) randomMetrics.fitted_at = heldoutRaw.fittedAt;
    }

    // ---- Live journal metrics (from resolved captures) ----
    // Pass 218k: prefer MID (5d) resolution since the brain trains on that
    // post-pass-218. Fall back to SHORT for legacy entries. Skip 'flat'.
    // Pass 227: MID (5d) only — the trained/predicted horizon. Was mid||short,
    // which reported 1-day outcomes for any entry younger than the 5d horizon,
    // mixing horizons in the live accuracy number. Honest = 5d-only.
    function liveResolvedOutcome(e) {
      if (!e || !e.resolved || typeof e.resolved !== 'object') return null;
      const o = e.resolved.mid;
      if (!o || o === false || o === 'flat') return null;
      return o;
    }
    const resolved = scoredCalls(journal).filter(e => liveResolvedOutcome(e));   // pass-335: closed-day copies left out
    let liveMetrics = null;
    if (resolved.length > 0) {
      let correct = 0, brierSum = 0;
      for (const e of resolved) {
        const outcome = liveResolvedOutcome(e);
        if (outcome === 'correct') correct++;
        const y = outcome === 'correct' ? (e.predProb >= 0.5 ? 1 : 0) : (e.predProb >= 0.5 ? 0 : 1);
        brierSum += (e.predProb - y) * (e.predProb - y);
      }
      const total = resolved.length;
      const acc = correct / total;
      const brier = brierSum / total;
      liveMetrics = {
        n: total,
        accuracy: +acc.toFixed(4),
        brier: +brier.toFixed(4),
        bss: +(1 - brier / 0.25).toFixed(4),
        captures_pending: scoredCalls(journal).length - total,   // pass-335: held-out closed-day calls are not pending
        closed_day_calls: journal.length - scoredCalls(journal).length   // logged on NYSE holidays; see /brain/record closed_day
      };
    }

    return json({
      heldout_test: randomMetrics,           // random 80/20 split (stationary estimate)
      walk_forward_test: walkForwardMetrics, // time-ordered split (honest trading test)
      live_resolved: liveMetrics,
      total_captures: journal.length,
      timestamp: Date.now()
    }, 200, 60);   // pass 298 (scale): response cache
  }

  if (path === '/brain/debug/fetch') {
    // No auth — only returns metadata, useful for debugging which sources work
    const sym = url.searchParams.get('sym') || 'AAPL';
    const results = {};
    // Test each source independently
    try {
      const yh = await fetchYahooHistorical(sym, 250);
      results.yahoo = { ok: !!yh, count: yh ? yh.length : 0, first: yh ? yh[0] : null };
    } catch (e) { results.yahoo = { error: String(e) }; }
    try {
      const sq = await fetchStooqHistorical(sym, 250);
      results.stooq = { ok: !!sq, count: sq ? sq.length : 0, first: sq ? sq[0] : null };
    } catch (e) { results.stooq = { error: String(e) }; }
    // Pass 230: verify the LIVE quote carries volume (the whole point of the
    // Yahoo switch — Finnhub /quote never had it, so live RVOL was always 0).
    try {
      const lq = await fetchYahooQuote(sym);
      results.live_quote = lq ? { last: lq.last, volume: lq.volume, has_volume: (lq.volume || 0) > 0, source: lq.priceSource } : { ok: false };
    } catch (e) { results.live_quote = { error: String(e) }; }
    // Pass 246: probe Finnhub too, so we can compare which source is ACCURATE.
    try {
      const fq = await fetchFinnhubQuote(env, sym);
      results.finnhub_quote = fq ? { last: fq.last, prevClose: fq.prevClose, changePct: fq.changePct } : { ok: false, note: 'finnhub returned null (key missing/invalid or symbol unsupported)' };
    } catch (e) { results.finnhub_quote = { error: String(e) }; }
    // Raw Yahoo response status check
    try {
      let yhSym = sym;
      if (sym === 'BTC') yhSym = 'BTC-USD';
      else if (sym === 'ETH') yhSym = 'ETH-USD';
      else if (sym === 'VIX') yhSym = '^VIX';
      const r = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yhSym) + '?range=1y&interval=1d', {
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      results.yahoo_raw_status = r.status;
      results.yahoo_raw_body_first200 = (await r.text()).slice(0, 200);
    } catch (e) { results.yahoo_raw_status = 'err:' + e.message; }
    return json(results);
  }

  if (path === '/brain/bootstrap' && request.method === 'POST') {
    // Auth check
    const auth = request.headers.get('Authorization') || '';
    if ((!env.ADMIN_TOKEN || !timingSafeEqualHex(auth, 'Bearer ' + env.ADMIN_TOKEN))) {
      return json({ error: 'unauthorized' }, 401);
    }
    // Pass 218n: optional ?clear=1 wipes the JOURNAL before bootstrap. Useful
    // after a botched calibration period — the existing journal entries have
    // predProb from a corrupted model and would still get resolved + trained
    // on (using their bad predProb to determine direction). Clearing forces
    // a fresh start: new model + fresh journal + fresh Platt fit. Safe
    // because the BARS_HISTORY (needed for live richFeatures) and HELDOUT
    // (used by /brain/metrics) are preserved; only the live capture log
    // gets wiped.
    let journalClearRequested = false;
    if (url.searchParams.get('clear') === '1') {
      // Pass 221: don't write JOURNAL=[] directly — a concurrent cron tick
      // races us and overwrites it (KV last-write-wins). Instead set a flag
      // that the next tick honors inside its own atomic read-modify-write.
      // Also write [] now as a best-effort head start; the flag guarantees
      // the wipe even if this write loses the race.
      await kvPut(env, KV_KEYS.JOURNAL, []);
      await kvPut(env, KV_KEYS.CLEAR_FLAG, { requestedAt: Date.now() });
      journalClearRequested = true;
    }
    // Pull 250 days of historical bars for each symbol, train on them
    const result = await runBootstrap(env);
    result.journal_clear_requested = journalClearRequested;
    result.journal_clear_note = journalClearRequested
      ? 'Journal wipe flagged — the next cron tick (<=60s) applies it atomically.'
      : undefined;
    return json(result);
  }

  if (path === '/brain/tick' && request.method === 'POST') {
    const auth = request.headers.get('Authorization') || '';
    if ((!env.ADMIN_TOKEN || !timingSafeEqualHex(auth, 'Bearer ' + env.ADMIN_TOKEN))) {
      return json({ error: 'unauthorized' }, 401);
    }
    const r = await tick(env);
    return json(r);
  }

  return json({ error: 'not found', paths: ['/brain/health', '/brain/state', '/brain/journal', '/brain/model', '/brain/metrics', '/brain/symbols', '/brain/champions', '/brain/learning', '/brain/signals', '/brain/predict?sym=X', '/brain/debug/fetch?sym=X', '/brain/bootstrap (POST)', '/brain/tick (POST)', '/auth/register (POST)', '/auth/login (POST)', '/auth/me', '/auth/logout (POST)', '/auth/prefs (POST)'] }, 404);
}

// Pass-335/336: reset a model's LEVEL. Shifts its intercept until the published chain (raw -> symBias -> Platt)
// averages the share of `examples` that rose (the 120-session training window). Monotone in the shift, so a bisection
// finds it. Mutates model.bias; returns what it did. The weights (what separates one name from another) are untouched.
function levelReset(model, platt, examples) {
  if (!model || !Array.isArray(model.weights) || !Array.isArray(examples) || !examples.length) return null;
  const ybar = examples.reduce((a, e) => a + (e.label === 1 ? 1 : 0), 0) / examples.length;
  const meanPub = d => {
    let s = 0;
    for (const e of examples) {
      let z = model.bias + d;
      for (let i = 0; i < 22; i++) z += (model.weights[i] || 0) * (e.features[i] || 0);
      s += applyPlatt(applySymBias(sigmoid(z), e.sym, model), platt);
    }
    return s / examples.length;
  };
  let lo = -4, hi = 4;
  for (let it = 0; it < 32; it++) { const mid = (lo + hi) / 2; if (meanPub(mid) < ybar) lo = mid; else hi = mid; }
  const delta = (lo + hi) / 2;
  const out = { delta: +delta.toFixed(4), window_up_rate: +ybar.toFixed(4), mean_published_before: +meanPub(0).toFixed(4),
    mean_published_after: +meanPub(delta).toFixed(4), n: examples.length, bias_before: +model.bias.toFixed(4) };
  model.bias += delta;
  out.bias_after = +model.bias.toFixed(4);
  return out;
}

async function runBootstrap(env) {
  // Pass 208 (CRITICAL): start from a fresh model EVERY bootstrap call.
  // Previously this loaded the existing KV model and trained on top of it,
  // so successive bootstraps accumulated weights from prior runs — each
  // bootstrap was actually "5 more epochs on top of whatever was there".
  // The random-split BSS was measuring "did the latest fine-tune help"
  // not "does the model have signal from scratch". The wfModel above
  // was already fresh per call; only the main model leaked.
  // Result of the bug: pass 207's L2=0.001 looked like it had no effect
  // because the model was stuck at the pre-L2 equilibrium.
  const model = newModel();
  const trainingExamples = [];
  const researchExamples = [];  // pass 264: every bar + its raw 5d return, for the signal-research backtest
  let symbolsFetched = 0;
  const errors = [];
  // Pass 193: seed per-sym bar history so live tick has the same context
  // the bootstrap trained on. Each symbol's last 40 bars stored.
  const barsHistory = {};

  // Pass 191: richer feature extractor for bootstrap. Uses 14 historical
  // bars of context to compute real TA indicators (RSI, ATR, momentum,
  // range position, SMA distance) instead of mostly-constant features.
  function richFeatures(bars, i) {
    const f = new Array(22).fill(0.5);
    if (i < 14) return f;
    const today = bars[i];
    let gains = 0, losses = 0;
    for (let k = i - 13; k <= i; k++) {
      const d = bars[k].close - bars[k-1].close;
      if (d > 0) gains += d; else losses -= d;
    }
    const rs = (gains + losses) > 0 ? gains / (gains + losses) : 0.5;
    f[0] = clamp(rs, 0, 1);
    f[1] = clamp(((today.high - today.low) / today.close) * 50, 0, 1);
    let atrSum = 0;
    for (let k = i - 13; k <= i; k++) atrSum += (bars[k].high - bars[k].low) / bars[k].close;
    f[2] = clamp((atrSum / 14) * 100, 0, 1);
    const chg = (today.close - bars[i-1].close) / bars[i-1].close;
    f[5] = clamp((chg + 0.05) / 0.10, 0, 1);
    if (i >= 5) {
      const mom5 = (today.close - bars[i-5].close) / bars[i-5].close;
      f[3] = clamp((mom5 + 0.10) / 0.20, 0, 1);
    }
    if (i >= 20) {
      const mom20 = (today.close - bars[i-20].close) / bars[i-20].close;
      f[4] = clamp((mom20 + 0.20) / 0.40, 0, 1);
    }
    let volSum = 0;
    for (let k = i - 13; k <= i; k++) volSum += bars[k].volume || 0;
    const avgVol = volSum / 14;
    const rvol = avgVol > 0 ? (today.volume || 0) / avgVol : 1;
    f[6] = clamp(rvol / 3, 0, 1);
    let hi14 = -Infinity, lo14 = Infinity;
    for (let k = i - 13; k <= i; k++) {
      if (bars[k].high > hi14) hi14 = bars[k].high;
      if (bars[k].low < lo14) lo14 = bars[k].low;
    }
    if (hi14 > lo14) f[7] = (today.close - lo14) / (hi14 - lo14);
    let sma14 = 0;
    for (let k = i - 13; k <= i; k++) sma14 += bars[k].close;
    sma14 /= 14;
    f[8] = clamp(((today.close - sma14) / sma14 + 0.10) / 0.20, 0, 1);
    const dow = new Date(today.ts).getUTCDay();
    f[19] = (dow % 5) / 5;
    addStabilityFeatures(f, bars, i);  // pass 261: f[9]-f[14] (shared with live tick — no skew)
    f[21] = 1;
    return f;
  }

  // Pass 211: still fetch 250 bars (so richFeatures has 14-day RSI lookback
  // even for the oldest training example) but only TRAIN on the most recent
  // BOOTSTRAP_DAYS of them. Pass 210's walk-forward verdict was -0.449
  // because training on bars 9 months old produces a model fit to a
  // bygone regime — recent 50 days are out-of-distribution. Restricting to
  // the most recent 120 days means walk-forward train ≈ months 2-5 prior
  // and walk-forward test ≈ the last month, both of which should share
  // closer regime characteristics. If THIS still fails, the conclusion is
  // definitive: the features genuinely don't predict 5d direction even
  // when training distribution matches test distribution.
  const BOOTSTRAP_DAYS = 120;
  const bootTodayKey = etDayKey(Date.now());
  const bootAfterClose = isNyseTradingDay(bootTodayKey) && etHour() >= 16.75;   // pass-336: the finalizer's 4:45 PM ET rule
  for (const sym of UNIVERSE) {
    const bars = await fetchHistoricalBars(env, sym, 250);
    if (!bars || bars.length < 30) {
      errors.push({ sym, reason: 'no-bars' });
      continue;
    }
    symbolsFetched++;
    // Pass 193: seed bar history for this symbol with the last 40 bars
    // Pass-336: a finished session's bar from Yahoo's daily history IS the real daily OHLCV (the source the evening
    // finalizer verifies against), so it is stored final. Before this every retrain rewrote the history with no
    // fin marks: from the retrain until the next 4:45 PM ET finalize, the pages that read only verified bars
    // (pivots, ATR, RSI alerts) had none and System Status called the finalizer late. Today's bar stays unmarked
    // until the close has settled (the finalizer's own rule).
    const finalSrc = bars.src === 'yahoo';
    barsHistory[sym] = bars.slice(-LIVE_BARS).map(b => {
      const dayKey = new Date(b.ts).getUTCFullYear() * 10000 + (new Date(b.ts).getUTCMonth() + 1) * 100 + new Date(b.ts).getUTCDate();
      const bar = { ts: b.ts, dayKey, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume };
      if (finalSrc && (dayKey < bootTodayKey || (dayKey === bootTodayKey && bootAfterClose))) bar.fin = 1;
      return bar;
    });
    // Pass 206: pivot the prediction problem to a tractable one.
    // OLD: predict next-day direction at ±0.3% threshold. On liquid stocks
    //      this is famously near-random — most days are noise around the
    //      mean, and a 30bp threshold barely separates signal from drift.
    //      Result: heldout_bss ≈ 0 (no edge).
    // NEW: predict 5-day forward direction at ±1% threshold. Standard
    //      swing-trade horizon. Trend persistence is materially stronger
    //      at 5d than 1d, and a 1% threshold filters out random-walk
    //      noise. Labels are sparser (fewer days qualify) but each one
    //      carries real directional information for the brain to learn.
    const FWD_DAYS = 5;
    const LABEL_THRESHOLD = 0;  // pass 264: DENSE 5d direction (every day, up vs down). Backtest: dense 52.4% vs +-1% 45.5% on the same features. Matches HORIZON_MIN_MOVE.mid above (live tick) so no train/serve skew.
    // Pass 211: training loop starts at max(20, bars.length - BOOTSTRAP_DAYS)
    // instead of 20. Still need i >= 14 for richFeatures' RSI lookback;
    // 20 is the safe floor. Older bars still feed richFeatures via the
    // moving-window indices, just don't become training examples themselves.
    const trainStart = Math.max(20, bars.length - BOOTSTRAP_DAYS);
    for (let i = trainStart; i < bars.length - FWD_DAYS; i++) {
      const today = bars[i];
      const future = bars[i + FWD_DAYS];
      const ret = (future.close - today.close) / today.close;
      const features = richFeatures(bars, i);
      researchExamples.push({ features, ret, ts: today.ts });   // pass 264: keep EVERY bar + raw return
      const label = ret > LABEL_THRESHOLD ? 1 : (ret < -LABEL_THRESHOLD ? 0 : null);
      if (label === null) continue;
      trainingExamples.push({ features, label, sym, ts: today.ts });
    }
  }

  // Pass 191: 80/20 split for proper held-out test. Shuffle deterministically
  // so the split is reproducible, train on the first 80%, then evaluate the
  // trained model's predictions on the last 20% (which the model never saw).
  // Store those (predProb, label) pairs in KV for /brain/metrics.
  function seedShuffle(arr, seed) {
    let s = seed;
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      s = (s * 9301 + 49297) % 233280;
      const j = Math.floor((s / 233280) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // Pass 192: TWO splits — random (leaks future) and time-ordered (honest).
  // Random gives the "stationary data" upper-bound estimate.
  // Time-ordered (train on past, test on future) is the honest trading test.
  const shuffled = seedShuffle(trainingExamples, 42);
  const splitIdx = Math.floor(shuffled.length * 0.8);
  const trainSet = shuffled.slice(0, splitIdx);
  const testSet = shuffled.slice(splitIdx);

  // Time-ordered split for walk-forward validation
  const timeSorted = trainingExamples.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const wfSplitIdx = Math.floor(timeSorted.length * 0.8);
  const wfTrainSet = timeSorted.slice(0, wfSplitIdx);
  const wfTestSet = timeSorted.slice(wfSplitIdx);

  // ============================================================
  // Pass 222: CHAMPION / CHALLENGER competition.
  // The brain no longer trains one fixed config — it trains several model
  // variants (different L2 + epochs), races them on a held-out VALIDATION
  // slice, and promotes the winner as champion. The champion's hyperparams
  // (esp. l2) persist into the saved model so the live tick keeps training
  // with whatever config last won. This is genuine autonomous experimentation:
  // each bootstrap the brain "tries new things" and keeps what works.
  //
  // Honest evaluation: wfTestSet (the last 20% of time, never trained on) is
  // split in half. The FIRST half is the VALIDATION set used to PICK the
  // champion. The SECOND half (wfFinalTest, below) is reported as the
  // champion's honest out-of-sample BSS — never used for selection, so no
  // optimism bias in the headline number.
  const CONFIGS = [
    { name: 'A_balanced', l2: 0.025, epochs: 2 },  // pass-212 baseline
    { name: 'B_light',    l2: 0.010, epochs: 2 },  // less regularization
    { name: 'C_heavy',    l2: 0.050, epochs: 3 },  // more reg + an extra pass
    { name: 'D_deep',     l2: 0.015, epochs: 4 },  // light reg, more epochs
  ];
  // Pass 223: STRIDED validation split (was contiguous first-half/second-half).
  // The pass-222 contiguous split put the entire selection burden on ONE
  // temporal slice. In the first live run that slice (first half of the
  // out-of-sample window) scored 59% while the held-back second half scored
  // 47% — the two halves were simply in different market regimes, so the
  // champion was being picked on whichever regime happened to land first, and
  // the honest final number was pessimistically locked to the last (harder)
  // regime. Strided assignment (even indices -> validation, odd -> final test)
  // makes BOTH sets span the entire out-of-sample period, so champion
  // selection is no longer hostage to a single regime and the honest final
  // number is representative. The sets remain disjoint SAMPLES, so the final
  // report is still selection-free (no leakage). The strict forward-walk
  // metric (wfBss, below) is untouched and still trains-on-past/tests-on-future.
  const wfVal = wfTestSet.filter((_, i) => i % 2 === 0);
  const wfFinalTest = wfTestSet.filter((_, i) => i % 2 === 1);

  function trainConfigModel(cfg, examples) {
    const m = newModel();
    m.l2 = cfg.l2;
    for (let epoch = 0; epoch < cfg.epochs; epoch++) {
      const epochSet = seedShuffle(examples, 1000 + epoch * 7);
      for (const ex of epochSet) trainStep(m, ex.features, ex.label);
    }
    return m;
  }
  function scoreModel(m, pairs) {
    if (!pairs || pairs.length === 0) return { acc: null, brier: null, bss: null, n: 0 };
    let correct = 0, brierSum = 0;
    for (const ex of pairs) {
      const p = predict(m, ex.features);
      if ((p >= 0.5 ? 1 : 0) === ex.label) correct++;
      brierSum += (p - ex.label) * (p - ex.label);
    }
    const n = pairs.length;
    const brier = brierSum / n;
    return { acc: +(correct / n).toFixed(4), brier: +brier.toFixed(4), bss: +(1 - brier / 0.25).toFixed(4), n };
  }

  // Pass 261 (edge stability): pick the champion via FORWARD-CHAINING time-series
  // cross-validation over the ENTIRE training window, pooling every out-of-sample
  // CV prediction into one large, regime-spanning selection sample. Selecting on a
  // single ~551-example validation slice did not transfer (the same model scored
  // 44% on one out-of-sample slice and 58% on another). Pooling thousands of
  // honest train-on-past / test-on-future predictions across folds gives a robust
  // config choice that actually generalizes. The last-20% wfTestSet stays the
  // honest, selection-free reported metric (selection only touches wfTrainSet).
  const K_FOLDS = 5;
  function cvScoreConfig(cfg, examples) {
    const n = examples.length;
    const foldSize = Math.floor(n / K_FOLDS);
    if (foldSize < 30) {
      // too little data for CV — fall back to a single 80/20 forward score
      const cut = Math.floor(n * 0.8);
      return scoreModel(trainConfigModel(cfg, examples.slice(0, cut)), examples.slice(cut));
    }
    let correct = 0, brierSum = 0, total = 0;
    // folds 1..K-1 are each a test window; train only on the strictly-earlier folds.
    for (let k = 1; k < K_FOLDS; k++) {
      const trainPart = examples.slice(0, k * foldSize);
      const testPart = examples.slice(k * foldSize, (k + 1) * foldSize);
      const m = trainConfigModel(cfg, trainPart);
      for (const ex of testPart) {
        const p = predict(m, ex.features);
        if ((p >= 0.5 ? 1 : 0) === ex.label) correct++;
        brierSum += (p - ex.label) * (p - ex.label);
        total++;
      }
    }
    if (!total) return { acc: null, brier: null, bss: null, n: 0 };
    const brier = brierSum / total;
    return { acc: +(correct / total).toFixed(4), brier: +brier.toFixed(4), bss: +(1 - brier / 0.25).toFixed(4), n: total };
  }
  // Race every config: CV score selects the champion; the model is then trained on
  // the full training window for deployment + the honest last-20% test.
  const contenders = CONFIGS.map(cfg => {
    const val = cvScoreConfig(cfg, wfTrainSet);   // robust, pooled out-of-sample CV
    const m = trainConfigModel(cfg, wfTrainSet);
    return { cfg, model: m, val };
  });
  // Pass 260 (CRITICAL — the edge-killer): champion = highest validation
  // DIRECTIONAL ACCURACY, with BSS as the tiebreaker. Selecting on BSS alone once
  // crowned a model with 47.9% accuracy (well-calibrated but barely a coin flip)
  // over two 58%-accuracy contenders — tanking the live edge 53% -> 47%. For a
  // directional UP/DOWN signal whose probabilities are re-calibrated by the Platt
  // layer AFTER selection, accuracy is the metric that determines whether calls go
  // the right way (and it is exactly what the proof page reports). BSS breaks near
  // ties so calibration still matters at the margin.
  const accOf = c => (c.val.acc == null ? -Infinity : c.val.acc);
  const bssOf = c => (c.val.bss == null ? -Infinity : c.val.bss);
  contenders.sort((a, b) => {
    const da = accOf(b) - accOf(a);
    if (Math.abs(da) > 1e-9) return da;
    return bssOf(b) - bssOf(a);
  });
  const champion = contenders[0];
  const championFinal = scoreModel(champion.model, wfFinalTest);  // honest, selection-free
  const leaderboard = contenders.map(c => ({
    name: c.cfg.name, l2: c.cfg.l2, epochs: c.cfg.epochs,
    val_bss: c.val.bss, val_acc: c.val.acc, val_n: c.val.n,
    is_champion: c === champion
  }));

  // Pass 222: the PRODUCTION model is the champion CONFIG retrained on the
  // random-split trainSet (the existing 80% used for the random-split
  // heldout test below). Same config that won the time-ordered competition,
  // trained on the larger random-split sample for the live model.
  const N_EPOCHS = champion.cfg.epochs;
  model.l2 = champion.cfg.l2;   // so the live tick trains with the champion's L2
  let lossSum = 0;
  let totalSteps = 0;
  for (let epoch = 0; epoch < N_EPOCHS; epoch++) {
    const epochSet = seedShuffle(trainSet, 42 + epoch);
    for (const ex of epochSet) {
      const { loss } = trainStep(model, ex.features, ex.label);
      lossSum += loss;
      totalSteps++;
    }
  }

  // Test phase — predict on held-out, store pairs for metrics
  const heldout = [];
  let testCorrect = 0;
  let brierSum = 0;
  for (const ex of testSet) {
    const p = predict(model, ex.features);
    heldout.push({ p, y: ex.label, sym: ex.sym, ts: ex.ts });   // pass-336: dated, so /brain/metrics can group by week
    if ((p >= 0.5 ? 1 : 0) === ex.label) testCorrect++;
    brierSum += (p - ex.label) * (p - ex.label);
  }
  const testAcc = testSet.length > 0 ? testCorrect / testSet.length : null;
  const brier = testSet.length > 0 ? brierSum / testSet.length : null;
  // Baseline Brier: always predict 0.5 → (0.5 - y)^2 = 0.25 for binary
  const brierBaseline = 0.25;
  const bss = brier != null ? 1 - (brier / brierBaseline) : null;

  // Pass 192: run a SEPARATE walk-forward test on time-ordered split.
  // Train a fresh model on wfTrainSet, test on wfTestSet.
  // This is the honest "trained on past, predicting future" test.
  //
  // Pass 197: train with N_EPOCHS=5 too (was 1). Previously the random-split
  // test reported BSS from a 5-epoch model and the walk-forward test reported
  // BSS from a 1-epoch model — apples-to-oranges. Now both use identical
  // training procedure so the two BSS values are directly comparable, and
  // walk-forward properly reflects how the production model behaves on
  // unseen future data.
  // Pass 222: wfModel uses the CHAMPION config (same L2 the production model
  // will run), so the walk-forward metrics reflect the deployed champion.
  const wfModel = newModel();
  wfModel.l2 = champion.cfg.l2;
  for (let epoch = 0; epoch < N_EPOCHS; epoch++) {
    const wfEpochSet = seedShuffle(wfTrainSet, 142 + epoch);
    for (const ex of wfEpochSet) trainStep(wfModel, ex.features, ex.label);
  }
  // Pass 234: candidate per-symbol bias from the wf TRAIN set (past), evaluated
  // on the wf TEST set (future) — honest, no leakage. We compute BOTH raw and
  // bias-adjusted predictions, decide whether to keep the bias (guard), then
  // build walkForward from the KEPT prediction so Platt (fit downstream from
  // walkForward) calibrates the SAME distribution production uses. Pass 234b:
  // this is the fix for double-calibration — earlier Platt was fit on raw
  // outputs but applied after symBias live, stacking two base-rate shifts and
  // pushing every symbol bearish (~0.35). Now the chain raw->symBias->Platt is
  // consistent end to end.
  const candidateSymBias = computeSymBias(wfModel, wfTrainSet);
  const biasProbe = { symBias: candidateSymBias };
  const wfRows = [];
  let wfCorrect = 0, wfBrierSum = 0, wfBiasedCorrect = 0, wfBiasedBrierSum = 0;
  for (const ex of wfTestSet) {
    const p = predict(wfModel, ex.features);
    const pB = applySymBias(p, ex.sym, biasProbe);
    wfRows.push({ p, pB, y: ex.label, sym: ex.sym, ts: ex.ts });
    if ((p >= 0.5 ? 1 : 0) === ex.label) wfCorrect++;
    wfBrierSum += (p - ex.label) * (p - ex.label);
    if ((pB >= 0.5 ? 1 : 0) === ex.label) wfBiasedCorrect++;
    wfBiasedBrierSum += (pB - ex.label) * (pB - ex.label);
  }
  const rawWfBrier = wfTestSet.length > 0 ? wfBrierSum / wfTestSet.length : null;
  const wfBiasedBrier = wfTestSet.length > 0 ? wfBiasedBrierSum / wfTestSet.length : null;
  // GUARD: keep the per-symbol bias only if it doesn't worsen held-back Brier
  // (same discipline as the pass-220 Platt guard). Otherwise ship none.
  const symBiasCount = Object.keys(candidateSymBias).length;
  const symBiasKept = symBiasCount > 0 && wfBiasedBrier != null && rawWfBrier != null && wfBiasedBrier <= rawWfBrier + 1e-9;
  model.symBias = symBiasKept ? candidateSymBias : {};
  // walkForward = the production-chain prediction (raw -> symBias if kept).
  const walkForward = wfRows.map(r => ({ p: symBiasKept ? r.pB : r.p, y: r.y, sym: r.sym, ts: r.ts }));
  const wfAcc = wfTestSet.length > 0 ? (symBiasKept ? wfBiasedCorrect : wfCorrect) / wfTestSet.length : null;
  const wfBrier = symBiasKept ? wfBiasedBrier : rawWfBrier;
  const wfBss = wfBrier != null ? 1 - (wfBrier / 0.25) : null;
  const wfBiasedAcc = wfTestSet.length > 0 ? wfBiasedCorrect / wfTestSet.length : null;

  // Pass 213: Platt calibration. Walk-forward is split in half — first 50%
  // (time-earlier) becomes the CALIBRATION set used to fit Platt (a, b);
  // last 50% becomes the FINAL TEST set on which calibrated metrics are
  // reported. This keeps the calibration honest — no train-on-test leakage.
  // Platt also gets persisted to KV so live tick can apply it to new
  // predictions before journaling. Live consumers (brain-proof, brain-bet,
  // etc.) read `predProb` which is the calibrated probability.
  // Pass 224: STRIDED calibration split (was contiguous), mirroring pass-223's
  // champion split. Fitting Platt on the first contiguous half and testing the
  // keep/reject guard on the second half made BOTH hostage to a single regime
  // (the same 59%/47% split that fooled champion selection). Strided assignment
  // makes the Platt fit span every regime and the improvement guard's decision
  // representative — while the two sets stay disjoint (no train-on-test leak).
  const calibSet = walkForward.filter((_, i) => i % 2 === 0);
  const finalTestSet = walkForward.filter((_, i) => i % 2 === 1);
  let platt = fitPlatt(calibSet);

  // Apply candidate Platt to the held-back final test set and measure.
  // Pass 224: also track RAW directional correctness on this same set, so the
  // calibrated-vs-raw comparison reported below is apples-to-apples.
  let wfCalCorrect = 0, wfCalBrierSum = 0, rawBrierSum = 0, rawFinalCorrect = 0;
  for (const pair of finalTestSet) {
    const pCal = applyPlatt(pair.p, platt);
    if ((pCal >= 0.5 ? 1 : 0) === pair.y) wfCalCorrect++;
    if ((pair.p >= 0.5 ? 1 : 0) === pair.y) rawFinalCorrect++;
    wfCalBrierSum += (pCal - pair.y) * (pCal - pair.y);
    rawBrierSum += (pair.p - pair.y) * (pair.p - pair.y);  // raw, for comparison
  }
  let wfCalAcc = finalTestSet.length > 0 ? wfCalCorrect / finalTestSet.length : null;
  let wfCalBrier = finalTestSet.length > 0 ? wfCalBrierSum / finalTestSet.length : null;
  let wfCalBss = wfCalBrier != null ? 1 - (wfCalBrier / 0.25) : null;
  const rawFinalBrier = finalTestSet.length > 0 ? rawBrierSum / finalTestSet.length : null;
  const rawFinalAcc = finalTestSet.length > 0 ? rawFinalCorrect / finalTestSet.length : null;
  const rawFinalBss = rawFinalBrier != null ? 1 - (rawFinalBrier / 0.25) : null;

  // Pass 220 (smarter guard): only KEEP the Platt fit if it actually improves
  // the held-back final-test Brier vs raw. Pass 214 rejected inversions
  // (a < 0.2), but a "valid" fit (a≈1, b≠0) can still HURT on regime-shifting
  // data — the May-27 bootstrap showed a=1.03/b=0.22 dropping walk-forward
  // accuracy from 51.7% (raw) to 47.2% (calibrated). Calibration should never
  // make the held-back test WORSE. If it does, reject and ship identity.
  if (platt && !platt.rejected && rawFinalBrier != null && wfCalBrier != null
      && wfCalBrier >= rawFinalBrier) {
    platt = {
      rejected: true,
      reason: 'no-improvement-on-final-test',
      fittedA: platt.a, fittedB: platt.b, n: platt.n,
      raw_final_brier: +rawFinalBrier.toFixed(4),
      calibrated_final_brier: +wfCalBrier.toFixed(4),
      fittedAt: Date.now()
    };
    // Recompute "calibrated" metrics as identity on the SAME final-test set
    // (since we're shipping raw): they equal the raw-final-test metrics. Pass
    // 224: use rawFinalAcc (this set), not wfAcc (the full set) — apples-to-apples.
    wfCalAcc = rawFinalAcc;
    wfCalBrier = rawFinalBrier;
    wfCalBss = rawFinalBss;
  }

  // Pass 222: persist the champion/challenger leaderboard for /brain/champions
  // and the brain-proof UI. Records which config won, its honest held-back
  // BSS, and the full field so you can see the competition each bootstrap.
  // Pass 260 (CRITICAL — protect the edge): do NOT let a bad-regime re-bootstrap
  // overwrite a good live model. The weekly re-competition once tanked the
  // walk-forward edge 53% -> 47% by deploying "the best of a bad batch" with no
  // comparison to the deployed model. Compare the new champion's walk-forward
  // accuracy to the incumbent's; only promote if it is at least as good (within a
  // small noise tolerance — a thin edge is noisy, so allow legit regime updates
  // within 1.5pp but reject clear drops). BARS_HISTORY (raw data) + the champion
  // leaderboard always update for observability; MODEL/HELDOUT/PLATT only on promote.
  // Pass 264: SIGNAL RESEARCH — what CAN these features predict? Direction is
  // ~random, so test alternative targets on the SAME features with an honest
  // time-ordered split: (a) VOLATILITY — will |5d move| exceed the median?
  // (tradeable via straddles); (b) DENSE DIRECTION — up vs down at a 0% threshold
  // (more samples than the +-1% training label). acc well above 0.50 = a real,
  // tradeable signal the brain should be pointed at instead of forcing direction.
  function researchScore(examples, labelFn) {
    const data = [];
    for (const e of examples) { const y = labelFn(e); if (y === 0 || y === 1) data.push({ f: e.features, y }); }
    if (data.length < 100) return { n: data.length, acc: null };
    const cut = Math.floor(data.length * 0.8);
    const tr = data.slice(0, cut), te = data.slice(cut);   // time-ordered (examples pre-sorted by ts)
    const rm = newModel(); rm.l2 = 0.02;
    for (let ep = 0; ep < 3; ep++) for (const d of tr) trainStep(rm, d.f, d.y);
    let correct = 0;
    for (const d of te) if (((predict(rm, d.f) >= 0.5) ? 1 : 0) === d.y) correct++;
    return { n: data.length, test_n: te.length, acc: te.length ? +(correct / te.length).toFixed(4) : null };
  }
  researchExamples.sort((a, b) => (a.ts || 0) - (b.ts || 0));   // honest time order for the split
  const absR = researchExamples.map(e => Math.abs(e.ret)).sort((a, b) => a - b);
  const medAbs = absR.length ? absR[Math.floor(absR.length / 2)] : 0;
  // Pass 265: base-rate honesty check. Dense direction can be inflated by market
  // drift — if up-days outnumber down-days, "always predict up" beats 50% with no
  // skill. So we report the test-window up-rate and the SKILL ABOVE that naive
  // baseline. Skill > 0 means the model is doing more than riding the drift.
  const dirCut = Math.floor(researchExamples.length * 0.8);
  const testEx = researchExamples.slice(dirCut);
  const upRate = testEx.length ? testEx.filter(e => e.ret > 0).length / testEx.length : null;
  const naiveBase = upRate != null ? Math.max(upRate, 1 - upRate) : null;
  const denseRes = researchScore(researchExamples, e => e.ret > 0 ? 1 : (e.ret < 0 ? 0 : null));
  const research = {
    fittedAt: Date.now(),
    median_abs_5d_move_pct: +(medAbs * 100).toFixed(2),
    volatility: researchScore(researchExamples, e => Math.abs(e.ret) > medAbs ? 1 : 0),
    direction_dense: denseRes,
    test_up_rate: upRate != null ? +upRate.toFixed(4) : null,
    naive_base_rate: naiveBase != null ? +naiveBase.toFixed(4) : null,
    direction_skill_above_base: (naiveBase != null && denseRes.acc != null) ? +(denseRes.acc - naiveBase).toFixed(4) : null,
    direction_1pp_walk_forward_acc: (typeof wfAcc === 'number' && isFinite(wfAcc)) ? +wfAcc.toFixed(4) : null,
    note: 'What the SAME features predict, honest time-ordered split. direction_dense = up vs down at 0% threshold; direction_skill_above_base subtracts the naive "always predict the majority direction" baseline (naive_base_rate) so drift is not mistaken for skill. volatility = will the 5-day move be big? Backtest evidence, not a live forward test.'
  };
  const prevChamps = await kvGet(env, KV_KEYS.CHAMPIONS, null);
  const newWf = (typeof wfAcc === 'number' && isFinite(wfAcc)) ? wfAcc : null;
  // Pass-335 (CRITICAL, the stuck level): the guard compared the candidate's walk-forward accuracy on THIS run's most
  // recent window with the incumbent's accuracy stored from ITS run, months earlier (0.6019 then, when ~60% of names
  // rose, vs 0.5035 for the 11/26 candidate on a window where fewer rose). Different windows, different base rates:
  // the incumbent could not lose, so the weekly retrain never replaced it and its intercept stayed wherever the
  // pre-pass-333 live updates left it on 11/16 (raw median ~0.22: ~98% of calls DOWN for nine sessions, 11/17-11/27).
  // Pass-335 scored the incumbent on the same window, through the same chain (raw -> symBias), before comparing.
  // Pass-336 (CRITICAL, the comparison was still unfair): that re-scored the incumbent with TODAY's weights. The live
  // update trains on every graded call, so the incumbent had already learned from the test window's outcomes; and raw
  // accuracy rewards a constant call. On 11/29/2026 the incumbent called DOWN on all 1,881 test rows of a window where
  // 59.8% of names fell, scored 0.5976 and was kept over the candidate's 0.4662. Its calls as it actually made them
  // live on those same name-days rank at AUC 0.447, under the candidate's 0.478 (_research/replay-retrain.js).
  // Now (worker/src/guard.js): the incumbent is judged on its own journaled calls, logged before the outcome; the
  // candidate on its walk-forward predictions; both on the name-days they share, by AUC, which no shift in a model's
  // level can change. The re-scored figures stay in the record, labelled, and decide nothing.
  const incumbentModel = await kvGet(env, KV_KEYS.MODEL, null);
  const incumbentPlatt = await kvGet(env, KV_KEYS.PLATT, null);
  const hasIncumbent = !!(incumbentModel && Array.isArray(incumbentModel.weights) && incumbentModel.n_trained > 0);
  const wfLabels = wfTestSet.map(ex => ex.label);
  const incumbentRecomputed = (hasIncumbent && wfTestSet.length)
    ? mixStats(wfTestSet.map(ex => applySymBias(predict(incumbentModel, ex.features), ex.sym, incumbentModel)), wfLabels) : null;
  const incumbentSameWf = incumbentRecomputed ? incumbentRecomputed.acc : null;
  const wfWindowUpRate = wfTestSet.length ? wfTestSet.filter(ex => ex.label === 1).length / wfTestSet.length : null;
  const candidateWf = walkForward.length ? mixStats(walkForward.map(r => r.p), walkForward.map(r => r.y)) : null;
  const guardJournal = hasIncumbent ? await kvGet(env, KV_KEYS.JOURNAL, []) : [];
  const guardCmp = compareOnSharedCalls(
    wfTestSet.map((ex, i) => ({ sym: ex.sym, dayKey: etDayKey(ex.ts), y: ex.label, pc: walkForward[i].p })),
    liveCallMap(guardJournal, isNyseHolidayWeekday));
  const guardCall = guardDecision(guardCmp, hasIncumbent);
  const promote = guardCall.promote;
  const promoteReason = guardCall.reason;
  // Pass-335: the deployed model's level is reset from this run's 120-session window (levelReset below).
  // Pass-336: for WHICHEVER model is deployed, not only a kept incumbent. A promoted fit's level came from its
  // calibration step, which is fitted on half of the walk-forward window (~12 sessions): on 11/29/2026 that put b at
  // -0.40 after five falling weeks and the new fit would have published ~33% "chance of up" on every name (the
  // 120-session share that rose was 46.5%). Five weeks of overlapping outcomes is about five observations of the
  // market's direction; that is the monthly version of the weekly echo pass-333 removed.
  let reanchor = null;
  const deployedModel = promote ? model : incumbentModel;
  const deployedPlatt = promote ? platt : incumbentPlatt;
  if (deployedModel && Array.isArray(deployedModel.weights) && trainingExamples.length >= 500) {
    reanchor = levelReset(deployedModel, deployedPlatt, trainingExamples);
    if (reanchor) reanchor.model = promote ? 'new fit' : 'kept live model';
  }
  const championRecord = {
    fittedAt: Date.now(),
    champion: champion.cfg.name,
    champion_l2: champion.cfg.l2,
    champion_epochs: champion.cfg.epochs,
    champion_val_bss: champion.val.bss,
    champion_final_bss: championFinal.bss,       // honest, never used for selection
    champion_final_acc: championFinal.acc,
    champion_final_n: championFinal.n,
    // Pass-336: the DEPLOYED model's out-of-sample record on this window. Promoted: the new fit's walk-forward test.
    // Kept: the live model's own calls on the shared name-days (never today's weights re-scored).
    champion_wf_acc: promote ? newWf : (guardCmp.incumbent_live ? guardCmp.incumbent_live.acc : null),
    champion_wf_auc: promote ? (candidateWf ? candidateWf.auc : null) : (guardCmp.incumbent_live ? guardCmp.incumbent_live.auc : null),
    candidate_wf_acc: newWf,                          // pass 260: what this run produced
    candidate_wf: candidateWf,                        // pass-336: the new fit on the whole test window (mix, chance, skill, AUC)
    guard: {                                          // pass-336: what decided, in full
      metric: 'auc', tol: GUARD_TOL_AUC, min_matched: GUARD_MIN_MATCHED,
      matched_n: guardCmp.matched_n, from: guardCmp.from, to: guardCmp.to,
      candidate: guardCmp.candidate, incumbent_live: guardCmp.incumbent_live,
      incumbent_recomputed: incumbentRecomputed,
      note: 'candidate = the new fit’s walk-forward predictions; incumbent_live = the live model’s own journaled calls, logged before the outcome; both on the name-days they share. incumbent_recomputed = today’s live weights re-scored on the window: in sample (the live update has trained on those outcomes), shown for the record and never used to decide.'
    },
    incumbent_same_window_wf: incumbentSameWf,        // pass-335; in sample, see guard.note (not used since pass-336)
    wf_window_up_rate: wfWindowUpRate,                // pass-335: the share of the test window's name-days that rose
    reanchor,                                         // pass-335/336: the deployed model's intercept reset (either branch)
    guard_version: 3,                                 // pass-336
    guard_v2_day: (prevChamps && prevChamps.guard_v2_day) || etDayKeyNow(),   // the first run under the pass-335 guard (the echo test's start)
    guard_v3_day: (prevChamps && prevChamps.guard_v3_day) || etDayKeyNow(),   // the first run under the pass-336 guard
    promoted: promote,                                // pass 260
    promote_reason: promoteReason,                    // pass 260
    leaderboard,
    note: 'Champion config picked by pooled forward-chaining CV accuracy over the training window. Promotion (pass-336): the new fit replaces the live model unless the live model’s own calls on the same name-days rank clearly better (AUC, tolerance ' + GUARD_TOL_AUC + '); see guard.'
  };

  const writes = [
    kvPut(env, KV_KEYS.BARS_HISTORY, barsHistory),   // pass 193: raw data, model-independent
    kvPut(env, KV_KEYS.CHAMPIONS, championRecord),    // pass 222/260
    kvPut(env, KV_KEYS.RESEARCH, research)            // pass 264: signal-research backtest
  ];
  if (!promote && reanchor) writes.push(kvPut(env, KV_KEYS.MODEL, incumbentModel));   // pass-335: level reset only (a promoted model is written below, already reset)
  if (promote) {
    writes.push(kvPut(env, KV_KEYS.MODEL, model));
    writes.push(kvPut(env, KV_KEYS.HELDOUT, { random_split: heldout, walk_forward: walkForward, fittedAt: Date.now() }));   // pass-336: dated
    writes.push(kvPut(env, KV_KEYS.PLATT, platt));   // pass 213/220
  }
  await Promise.all(writes);

  return {
    ok: true,
    symbolsFetched,
    trainingExamples: trainingExamples.length,
    trainSize: trainSet.length,
    testSize: testSet.length,
    errors: errors.length,
    // Pass 225: divide by totalSteps (N_EPOCHS * trainSet.length), not
    // trainSet.length. lossSum accumulates over every epoch, so dividing by one
    // epoch's example count inflated avgLoss by the epoch count — which made it
    // jump 1.43 -> 2.15 when champion C_heavy (3 epochs) won vs the old fixed
    // 2-epoch config, despite identical true per-example loss (~0.72). With the
    // champion's epochs now variable (2/3/4), this is the difference between a
    // comparable metric and one that swings purely on epoch count.
    avgLoss: totalSteps ? lossSum / totalSteps : null,
    final_n_trained: model.n_trained,
    // Pass 222: champion/challenger results
    champion: champion.cfg.name,
    champion_config: { l2: champion.cfg.l2, epochs: champion.cfg.epochs },
    champion_final_bss: championFinal.bss,
    champion_final_acc: championFinal.acc,
    leaderboard,
    heldout_test_accuracy: testAcc,
    heldout_brier: brier,
    heldout_bss: bss,
    walk_forward_accuracy: wfAcc,
    walk_forward_brier: wfBrier,
    walk_forward_bss: wfBss,
    // Pass 213: Platt-calibrated walk-forward metrics on the held-back
    // 50% final test set. If wfCalBss > wfBss, Platt is reducing Brier
    // (better calibration) without sacrificing directional accuracy.
    platt: platt,
    platt_calib_n: calibSet.length,
    walk_forward_calibrated_accuracy: wfCalAcc,
    walk_forward_calibrated_brier: wfCalBrier,
    walk_forward_calibrated_bss: wfCalBss,
    // Pass 224: RAW metrics on the SAME held-back final-test set the calibrated
    // metrics use (NOT the full wfTestSet that walk_forward_* report on) — so
    // calibrated-vs-raw is a fair, same-set comparison. If calibrated_bss >
    // raw_final_bss, Platt genuinely helped on its own held-back data.
    walk_forward_raw_final_accuracy: rawFinalAcc,
    walk_forward_raw_final_brier: rawFinalBrier != null ? +rawFinalBrier.toFixed(4) : null,
    walk_forward_raw_final_bss: rawFinalBss != null ? +rawFinalBss.toFixed(4) : null,
    walk_forward_final_test_n: finalTestSet.length,
    // Pass 234: per-symbol recalibration bias (guarded)
    sym_bias_count: symBiasKept ? symBiasCount : 0,
    sym_bias_candidates: symBiasCount,
    sym_bias_kept: symBiasKept,
    walk_forward_biased_accuracy: wfBiasedAcc,
    walk_forward_biased_brier: wfBiasedBrier != null ? +wfBiasedBrier.toFixed(4) : null,
    is_real_signal: bss != null && bss > 0.02,
    is_real_signal_walk_forward: wfBss != null && wfBss > 0.02,
    is_real_signal_calibrated: wfCalBss != null && wfCalBss > 0.02
  };
}

// Pass 228/229: autonomous weekly champion re-competition. The champion/
// challenger bootstrap previously ran ONLY on a manual POST — so the brain only
// "tried new things" when Brandon triggered it. This re-runs the full bootstrap
// (re-fetch history, re-race the 4 configs, re-fit Platt, promote a fresh
// champion) every ~7 days so the brain keeps adapting to regime shifts on its
// own.
//
// Pass 229: call runBootstrap(env) INLINE rather than via a self-subrequest to
// /brain/bootstrap. A Worker fetching its own workers.dev URL is unreliable
// (same-script subrequest routing), and pass-228's self-fetch silently never
// fired. Inline reuses the exact audited bootstrap path with no URL/token
// dependency. The KV timestamp is claimed BEFORE the run so the next 60s tick
// can't double-fire mid-run; on failure the claim is ROLLED BACK so a transient
// error retries next tick instead of waiting a full week.
const AUTO_BOOTSTRAP_INTERVAL_MS = 7 * 24 * 3600 * 1000;
const RECOVERY_COOLDOWN_MS = 3 * 3600 * 1000;  // pass 251: at most one recovery attempt / 3h
const EDGE_RECOVERY_COOLDOWN_MS = 20 * 3600 * 1000;  // pass 260: ~daily re-bootstrap while the edge is below a coin flip (the 120-day window shifts each day, giving a genuinely fresh shot; re-running within a day would just repeat the same fit)
async function maybeAutoBootstrap(env) {
  let claimed = false, prev = 0;
  try {
    // Pass 251 self-healing watchdog: if the model is ever missing or untrained
    // (a bad deploy, a wiped/corrupted KV value), recover IMMEDIATELY instead of
    // waiting up to 7 days for the scheduled re-competition. Throttled to every
    // 3h via a dedicated cooldown so a persistent failure can't spam bootstraps
    // (and the Yahoo rate limit) every minute.
    const model = await kvGet(env, KV_KEYS.MODEL, null);
    const needsRecovery = !model || !(model.n_trained > 0);
    if (needsRecovery) {
      const recTs = await kvGet(env, 'recovery_ts_v1', 0);
      if (Date.now() - (recTs || 0) < RECOVERY_COOLDOWN_MS) return;
      await kvPut(env, 'recovery_ts_v1', Date.now());  // claim before running
      await runBootstrap(env);
      return;
    }
    // Pass 260: ACTIVE edge recovery. If the DEPLOYED model is below a coin flip on
    // walk-forward, actively re-bootstrap (~daily). The promotion guard in
    // runBootstrap ensures only a BETTER model deploys, so this ratchets the edge
    // back up as the 120-day window shifts, and stops on its own once we clear 50%.
    const champs = await kvGet(env, KV_KEYS.CHAMPIONS, null);
    // Pass-335/336: one re-run under the current guard as soon as this version is live, rather than at the next
    // weekly slot (pass-335: the deployed level was stale; pass-336: the 11/29 run kept the incumbent on an in-sample
    // score). Claimed first; 20 h cooldown on failure.
    if (champs && champs.guard_version !== 3) {
      const gTs = await kvGet(env, 'guard_v3_ts_v1', 0);
      if (Date.now() - (gTs || 0) >= EDGE_RECOVERY_COOLDOWN_MS) {
        await kvPut(env, 'guard_v3_ts_v1', Date.now());
        await runBootstrap(env);
        return;
      }
    }
    // Pass-336: the daily fresh attempt arms on the deployed model's out-of-sample RANKING (AUC under RECOVERY_AUC),
    // not on raw accuracy under 0.50. Accuracy under 50% mostly says which way the model leaned in that window: a
    // no-skill model that called UP 55% of the time while 40% of names rose scores ~48% and would have retrained
    // every day for nothing.
    const deployedAuc = champs && typeof champs.champion_wf_auc === 'number' ? champs.champion_wf_auc : null;
    if (deployedAuc != null && deployedAuc < RECOVERY_AUC) {
      const edgeTs = await kvGet(env, 'edge_recovery_ts_v1', 0);
      if (Date.now() - (edgeTs || 0) < EDGE_RECOVERY_COOLDOWN_MS) return;
      await kvPut(env, 'edge_recovery_ts_v1', Date.now());  // claim before running
      await runBootstrap(env);
      return;
    }
    prev = await kvGet(env, KV_KEYS.AUTO_BOOTSTRAP_TS, 0);
    if (Date.now() - (prev || 0) < AUTO_BOOTSTRAP_INTERVAL_MS) return;
    await kvPut(env, KV_KEYS.AUTO_BOOTSTRAP_TS, Date.now());  // claim before running
    claimed = true;
    await runBootstrap(env);  // same path as the manual POST
  } catch (e) {
    if (claimed) { try { await kvPut(env, KV_KEYS.AUTO_BOOTSTRAP_TS, prev); } catch (e2) {} }
  }
}

// ============================================================
// Pass 252 — EDGE SCORECARD (the receipt). A live FORWARD test: each trading
// day we snapshot every brain/insider directional call + its entry price, then
// 5 trading days (~7 calendar days) later grade it against the REAL move. The
// /brain/confluence-score endpoint reports the hit-rate vs a coin flip, split by
// brain-only / insider-only / confluence (both agree). This is what tells us
// whether the signals actually beat random in the wild — and whether paying for
// options-flow data would add edge. Self-contained + gated like the watchdog so
// it never burdens the core tick (1 KV write/day to snapshot; resolution capped
// at 6 Yahoo fetches/tick).
// ============================================================
// Pass-335: before the holiday gate the tick ran on NYSE holidays on the last session's quotes and logged a full day
// of calls at the prior close (6/19: 75, 7/3: 75, 9/7: 75, 11/26/2026: 82). Those calls stay in the journal (it is
// append-only) and are graded, but they are copies of the session before, made on a closed market, so the scored
// record, the echo measures and the live calibration leave them out and say so. Decided 11/29/2026, before the 11/26
// calls were graded; the other three days had been graded (46.2% on 225 calls vs 48.4% for the rest), so leaving
// them out raises the published hit rate slightly; closed_day carries their own numbers and the total with them in.
function scoredCalls(journal) {
  return (Array.isArray(journal) ? journal : []).filter(e => !(e && isNyseHolidayWeekday(e.dayKey)));
}
function closedDayCalls(journal) {
  const days = {};
  let n = 0, graded = 0, hits = 0;
  for (const e of Array.isArray(journal) ? journal : []) {
    if (!e || !isNyseHolidayWeekday(e.dayKey)) continue;
    n++;
    const k = String(e.dayKey);
    if (!days[k]) days[k] = { n: 0, reason: nyseClosedReason(e.dayKey) };
    days[k].n++;
    const o = e.resolved && e.resolved.mid;
    if (o === 'correct' || o === 'wrong') { graded++; if (o === 'correct') hits++; }
  }
  return { n, graded, hit_rate: graded ? Math.round((hits / graded) * 10000) / 10000 : null, days,
    note: 'Calls logged on NYSE holidays before worker pass-335 (the tick ran on a closed market and copied the prior session’s calls at its close). Kept in the journal and graded; left out of the scored numbers.' };
}

function etDayKeyNow() {
  const et = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  return et.getUTCFullYear() * 10000 + (et.getUTCMonth() + 1) * 100 + et.getUTCDate();
}

// Net open-market insider direction per symbol across a liquid basket (once/day).
async function insiderBiasMap(env) {
  // Pass 263: widened 16 -> 25 names (every individual stock in the universe that
  // actually has SEC insiders; ETFs are funds with none, so they're skipped). More
  // names => more days the brain and insiders can AGREE => the confluence forward-test
  // (and its coin-flip verdict) accrues in weeks instead of months. Cost is one extra
  // Finnhub insider fetch per added name, once per ET weekday.
  const BASKET = ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'META', 'AMZN', 'GOOGL', 'AMD', 'PLTR', 'COIN', 'AVGO', 'JPM', 'GS', 'DIS', 'NFLX', 'UBER', 'SMCI', 'MARA', 'RIVN', 'BABA', 'SHOP', 'CRM', 'ORCL', 'MU', 'BAC'];
  const map = {};
  const results = await Promise.all(BASKET.map(s =>
    fetchFinnhubInsider(env, s).then(t => ({ s, t })).catch(() => ({ s, t: null }))
  ));
  for (const r of results) {
    if (!Array.isArray(r.t)) continue;
    let buy = 0, sell = 0;
    for (const x of r.t) {
      if (!x.openMarket) continue;
      if (x.side === 'BUY') buy += x.value || 0;
      else if (x.side === 'SELL') sell += x.value || 0;
    }
    const net = buy - sell;
    map[r.s] = net > 0 ? 1 : net < 0 ? -1 : 0;
  }
  return map;
}

// ============================================================
// Pass 257: daily delivery of the Pick of the Day to Discord
// ============================================================
// Webhook URL comes from the DISCORD_WEBHOOK_URL secret (Brandon sets it via
// `wrangler secret put DISCORD_WEBHOOK_URL`). If absent, every function here is a
// silent no-op, so the worker is safe to deploy before the secret exists.
function isDiscordWebhook(u) {
  return typeof u === 'string' && /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\//.test(u.trim());
}

// Pick of the Day + Best Long from the current finalized signals snapshot.
// Mirrors the /brain/picks logic so the Discord post and the website agree.
function digestPicksFromSnap(snap) {
  const sigs = Object.values((snap && snap.signals) || {})
    .filter(s => s && typeof s.predProb === 'number' && s.last > 0 && !BROADCAST_EXCLUDE.has(s.sym));
  if (sigs.length < 8) return null;
  sigs.forEach(s => { s._conv = Math.abs(s.predProb - 0.5); });
  const potd = sigs.slice().sort((a, b) => b._conv - a._conv)[0];
  const bestLong = sigs.slice().sort((a, b) => b.predProb - a.predProb)[0];
  return { potd, bestLong, count: sigs.length };
}

function digestDirWord(s) {
  return s.predProb >= 0.52 ? 'LONG' : s.predProb <= 0.48 ? 'SHORT' : 'NEUTRAL';
}

async function postDiscordDigest(env, picks) {
  const webhook = (env.DISCORD_WEBHOOK_URL || '').trim();
  if (!isDiscordWebhook(webhook) || !picks) return { ok: false, reason: 'no_webhook_or_picks' };
  const { potd, bestLong } = picks;
  const pct = s => Math.round(s.predProb * 100);
  const dateLabel = new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' });
  const fields = [{
    name: 'Pick of the Day',
    value: '**' + potd.sym + '** — ' + digestDirWord(potd) + '  (P up ' + pct(potd) + '%, conviction ' + (potd._conv * 2).toFixed(2) + ', entry $' + (+potd.last).toFixed(2) + ')',
    inline: false
  }];
  // Only show Best Long separately when the POTD is not already a long.
  if (bestLong.sym !== potd.sym || digestDirWord(potd) !== 'LONG') {
    const weak = bestLong.predProb < 0.52;
    fields.push({
      name: 'Best Long',
      value: '**' + bestLong.sym + '** — P up ' + pct(bestLong) + '%' + (weak ? '  (weak: no strong long edge today)' : '  (entry $' + (+bestLong.last).toFixed(2) + ')'),
      inline: false
    });
  }
  const body = {
    username: 'bpleone / trade',
    embeds: [{
      title: 'Brain Pick — ' + dateLabel,
      description: 'The 24/7 brain’s highest-conviction 5-day call. Full track record + today’s shortlist at the link.',
      url: 'https://options.bpleone.com/pick-of-day.html',
      color: 0x10b981,
      fields,
      footer: { text: 'bpleone / trade — calibrated 5-day model. Educational, not financial advice.' }
    }]
  };
  try {
    const resp = await fetch(webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: resp.ok || resp.status === 204, status: resp.status };
  } catch (e) {
    return { ok: false, reason: 'fetch_failed', error: String((e && e.message) || e) };
  }
}

async function maybeDailyDigest(env) {
  try {
    if (!isDiscordWebhook((env.DISCORD_WEBHOOK_URL || '').trim())) return;   // not configured -> no-op
    const nowEt = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const etDow = nowEt.getUTCDay();
    const etHour = nowEt.getUTCHours();
    if (etDow < 1 || etDow > 5) return;             // weekdays only
    if (!isNyseTradingDay(etDayKeyNow())) return;   // pass-335: and not on an NYSE holiday
    if (etHour < 9 || etHour >= 12) return;         // morning window (~9:00-11:59 ET)
    const dayKey = etDayKeyNow();
    const sentDay = await kvGet(env, 'discord_potd_day_v1', 0);
    if (sentDay === dayKey) return;                 // already delivered today
    const snap = await kvGet(env, KV_KEYS.SIGNALS, { signals: {} });
    const sigFresh = snap.updatedAt && (Date.now() - snap.updatedAt) < 6 * 3600 * 1000;
    if (!sigFresh) return;                          // wait for a fresh snapshot
    const liveCal = await kvGet(env, KV_KEYS.LIVE_CAL, null);
    if (liveCal && liveCal.n >= 300 && !liveCal.informative) return;   // pass 333: NO PLAY -> nothing to post
    const picks = digestPicksFromSnap(snap);
    if (!picks) return;                             // not enough signals yet
    const res = await postDiscordDigest(env, picks);
    if (res.ok) await kvPut(env, 'discord_potd_day_v1', dayKey);  // mark sent only on success
  } catch (e) { /* never let delivery break the cron */ }
}

// ============================================================
// Pass 258: broadcast constraints (noise control) + segmented learning
// ============================================================
// The brain SCORES the whole universe every tick, but most of those calls are
// low-conviction noise we don't want to broadcast. These constraints gate what
// becomes a Pick of the Day / Alpha / Best Long. They live in KV so Brandon can
// edit them from constraints.html without a redeploy. The brain keeps learning
// on the FULL universe (training is untouched) — constraints only govern what we
// surface. /brain/segments then measures which conditions actually carry edge so
// the constraints can be tuned from evidence, not vibes.
function defaultConstraints() {
  return {
    min_conviction: 0.05,        // Alpha floor: conviction = |P(up)-0.5|*2 must be >= this
    potd_min_conviction: 0.0,    // Pick of the Day floor (0 = always show the single best call)
    min_rvol: 0,                 // relative-volume floor (0 = off). e.g. 1.5 = only unusually active names
    min_price: 3,                // skip sub-$3 names (illiquid / not optionable)
    max_price: 100000,           // upper price guard (off by default)
    exclude_symbols: [],         // blocklist: never broadcast these
    focus_symbols: [],           // if non-empty, ONLY these symbols are eligible (a focus universe)
    alpha_max: 8,                // size of the Alpha shortlist
    long_only: false,            // environmental gate: suppress SHORT calls, surface longs only
    require_changepct_agree: false, // only broadcast when today's move agrees with the call direction
    updatedAt: 0,
    updatedBy: 'default',
    note: ''
  };
}

async function loadConstraints(env) {
  const stored = await kvGet(env, KV_KEYS.CONSTRAINTS, null);
  if (!stored || typeof stored !== 'object') return defaultConstraints();
  return Object.assign(defaultConstraints(), stored);
}

// Coerce + clamp an incoming constraints patch so a bad POST can never wedge the
// scanner (e.g. min_conviction=5 would hide every pick). Returns a clean object.
function sanitizeConstraints(patch, base) {
  const c = Object.assign({}, base || defaultConstraints());
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  if ('min_conviction' in patch) c.min_conviction = num(patch.min_conviction, 0, 1, c.min_conviction);
  if ('potd_min_conviction' in patch) c.potd_min_conviction = num(patch.potd_min_conviction, 0, 1, c.potd_min_conviction);
  if ('min_rvol' in patch) c.min_rvol = num(patch.min_rvol, 0, 20, c.min_rvol);
  if ('min_price' in patch) c.min_price = num(patch.min_price, 0, 100000, c.min_price);
  if ('max_price' in patch) c.max_price = num(patch.max_price, 1, 1000000, c.max_price);
  if ('alpha_max' in patch) c.alpha_max = Math.round(num(patch.alpha_max, 1, 25, c.alpha_max));
  if ('long_only' in patch) c.long_only = !!patch.long_only;
  if ('require_changepct_agree' in patch) c.require_changepct_agree = !!patch.require_changepct_agree;
  if ('exclude_symbols' in patch && Array.isArray(patch.exclude_symbols)) c.exclude_symbols = patch.exclude_symbols.map(s => String(s || '').toUpperCase().trim()).filter(Boolean).slice(0, 80);
  if ('focus_symbols' in patch && Array.isArray(patch.focus_symbols)) c.focus_symbols = patch.focus_symbols.map(s => String(s || '').toUpperCase().trim()).filter(Boolean).slice(0, 80);
  if ('note' in patch) c.note = String(patch.note || '').slice(0, 200);
  return c;
}

// Filter raw signals down to the constraint-passing (broadcastable) set.
function applyConstraints(sigs, c) {
  const ex = new Set((c.exclude_symbols || []));
  const focus = (c.focus_symbols || []);
  const focusSet = focus.length ? new Set(focus) : null;
  return sigs.filter(s => {
    if (!s || typeof s.predProb !== 'number' || !(s.last > 0)) return false;
    const sym = String(s.sym || '').toUpperCase();
    if (ex.has(sym)) return false;
    if (focusSet && !focusSet.has(sym)) return false;
    if (c.min_price && s.last < c.min_price) return false;
    if (c.max_price && s.last > c.max_price) return false;
    if (c.min_rvol && (s.rvol == null || s.rvol < c.min_rvol)) return false;
    if (c.long_only && s.predProb < 0.5) return false;
    if (c.require_changepct_agree && s.changePct != null) {
      const dirUp = s.predProb >= 0.5;
      if (dirUp && s.changePct < 0) return false;
      if (!dirUp && s.changePct > 0) return false;
    }
    return true;
  });
}

// Segmented learning: bucket RESOLVED graded calls by conviction + direction and
// report hit-rate per bucket. This is how the brain "learns" which conditions
// carry signal vs noise — e.g. if conviction>=0.2 hits 58% but 0-0.1 hits 50%,
// the evidence says raise min_conviction. Reads the same confluence_log the Edge
// Scorecard grades, so it's the honest forward record, not a backtest.
function confluenceSegments(log) {
  const resolved = (log || []).filter(e => e && e.resolved && typeof e.ret === 'number' && (e.brainDir === 1 || e.brainDir === -1));
  const mk = (label) => ({ label, n: 0, hits: 0, sumRet: 0 });
  const add = (b, e) => {
    b.n++;
    const correct = (e.brainDir > 0 && e.ret > 0) || (e.brainDir < 0 && e.ret < 0);
    if (correct) b.hits++;
    b.sumRet += (e.brainDir > 0 ? e.ret : -e.ret); // directional return
  };
  const convBuckets = [mk('0.00-0.10'), mk('0.10-0.20'), mk('0.20-0.30'), mk('0.30+')];
  const dirBuckets = { long: mk('long (UP calls)'), short: mk('short (DOWN calls)') };
  for (const e of resolved) {
    const conv = Math.abs(e.predProb - 0.5) * 2;
    const bi = conv >= 0.30 ? 3 : conv >= 0.20 ? 2 : conv >= 0.10 ? 1 : 0;
    add(convBuckets[bi], e);
    add(e.brainDir > 0 ? dirBuckets.long : dirBuckets.short, e);
  }
  const finalize = b => ({
    label: b.label,
    n: b.n,
    hit_rate: b.n ? +(b.hits / b.n).toFixed(3) : null,
    avg_directional_ret_pct: b.n ? +(b.sumRet / b.n).toFixed(3) : null
  });
  // Evidence-based suggestion: the lowest conviction bucket that still clears 52%
  // with a meaningful sample. That floor is what min_conviction "should" be.
  let suggestedMinConv = null;
  const edges = [0, 0.10, 0.20, 0.30];
  for (let i = 0; i < convBuckets.length; i++) {
    const b = convBuckets[i];
    if (b.n >= 10 && (b.hits / b.n) >= 0.52) { suggestedMinConv = edges[i]; break; }
  }
  return {
    total_resolved: resolved.length,
    by_conviction: convBuckets.map(finalize),
    by_direction: [finalize(dirBuckets.long), finalize(dirBuckets.short)],
    suggested_min_conviction: suggestedMinConv,
    note: 'Hit-rate of graded 5-day calls, split by how confident the brain was and which way it leaned. This is what the brain has LEARNED about where its edge actually is. suggested_min_conviction = the lowest confidence band that still beats 52% with n>=10.'
  };
}

// Backtest version of the segment analysis: bucket the held-out test pairs
// (thousands of out-of-sample examples from the bootstrap) by conviction so the
// "edge by confidence band" evidence is populated TODAY, before the live forward
// log matures. Pairs are { p: predProb, y: 0|1 label }.
function backtestSegments(heldoutRaw) {
  let pairs = [];
  if (Array.isArray(heldoutRaw)) pairs = heldoutRaw;
  else if (heldoutRaw && typeof heldoutRaw === 'object') pairs = (heldoutRaw.random_split || []).concat(heldoutRaw.walk_forward || []);
  pairs = pairs.filter(e => e && typeof e.p === 'number' && (e.y === 0 || e.y === 1));
  const mk = label => ({ label, n: 0, hits: 0 });
  const buckets = [mk('0.00-0.10'), mk('0.10-0.20'), mk('0.20-0.30'), mk('0.30+')];
  for (const e of pairs) {
    const conv = Math.abs(e.p - 0.5) * 2;
    const bi = conv >= 0.30 ? 3 : conv >= 0.20 ? 2 : conv >= 0.10 ? 1 : 0;
    const b = buckets[bi];
    b.n++;
    if ((e.p >= 0.5 && e.y === 1) || (e.p < 0.5 && e.y === 0)) b.hits++;
  }
  return {
    total: pairs.length,
    by_conviction: buckets.map(b => ({ label: b.label, n: b.n, hit_rate: b.n ? +(b.hits / b.n).toFixed(3) : null }))
  };
}

// ---- Pass 292: free options-flow forward-test. Fully ISOLATED from the
// confluence experiment (its own KV log, own snap-day key, own try/catch) so it
// can never disturb it. Captures the daily $-flow direction per liquid name,
// grades the realized 5-day move, and /brain/flow-score reports whether following
// the flow beats the market-drift base rate at 95%. Honest prior: probably not.
function flowAgg(chain) {
  const cs = (chain && chain.contracts) || [];
  let callDol = 0, putDol = 0;
  for (const c of cs) {
    const v = +c.volume || 0, mid = +c.mid || 0, dol = v * mid * 100;
    if (c.type === 'call') callDol += dol;
    else if (c.type === 'put') putDol += dol;
  }
  const totDol = callDol + putDol;
  const netDolPct = totDol > 0 ? +(((callDol - putDol) / totDol)).toFixed(3) : 0;
  return { netDollarPct: netDolPct, dir: netDolPct > 0.15 ? 1 : (netDolPct < -0.15 ? -1 : 0) };
}

async function maybeFlowScorecard(env) {
  try {
    const dayKey = etDayKeyNow();
    const etDow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })).getUTCDay();
    const isWeekday = etDow >= 1 && etDow <= 5;
    const snapDay = await kvGet(env, 'flow_snap_day_v1', 0);
    if (snapDay !== dayKey && isWeekday && isNyseTradingDay(dayKey)) {   // pass-335: no snapshot on an NYSE holiday
      const snap = await kvGet(env, KV_KEYS.SIGNALS, { signals: {} });
      const sigFresh = snap.updatedAt && (Date.now() - snap.updatedAt) < 12 * 3600 * 1000;
      const sigMap = snap.signals || {};
      const FLOW_SET = ['NVDA', 'TSLA', 'AAPL', 'META', 'AMZN', 'AMD', 'MSFT', 'GOOGL', 'PLTR', 'COIN', 'NFLX', 'AVGO', 'MU', 'CRM'];
      const targets = FLOW_SET.filter(s => sigMap[s] && sigMap[s].last > 0).slice(0, 14);
      if (sigFresh && targets.length >= 4) {
        const log = await kvGet(env, 'flow_log_v1', []);
        for (const sym of targets) {
          try {
            const ch = await fetchOptionsChain(env, sym, null);
            if (!ch || !Array.isArray(ch.contracts) || !ch.contracts.length) continue;
            const f = flowAgg(ch);
            if (f.dir === 0) continue;   // no directional flow call to grade today
            // Pass-318: sealed capture record (rules version, worker version, data provenance, hash chain).
            log.push(await sealRecord({ dayKey, ts: Date.now(), sym, entry: +sigMap[sym].last, flowDir: f.dir, netDollarPct: f.netDollarPct,
              v: 2, rules: 'flow-v1-netdollar-0.15', worker: WORKER_VERSION, chain: { provider: ch.provider || null, delayedMin: ch.delayedMin == null ? null : ch.delayedMin },
              entrySrc: 'signals-snapshot', entryAsOf: snap.updatedAt || null, resolved: false }, lastHash(log)));
          } catch (e) { /* skip this symbol; never break the snapshot */ }
        }
        await kvPut(env, 'flow_log_v1', await capAndArchive(env, 'flow', log, 4000));
        await kvPut(env, 'flow_snap_day_v1', dayKey);
        return;   // capture this tick; resolve on a later one (bound the work)
      }
    }
    // ---- RESOLVE (bounded): grade calls >= 5 trading days (~7 calendar) old.
    const log = await kvGet(env, 'flow_log_v1', []);
    const now = Date.now();
    let resolvedCount = 0, dirty = false;
    for (const e of log) {
      if (e.resolved || (now - e.ts) < 7 * 86400000) continue;
      if (resolvedCount >= 6) break;                        // cap Yahoo fetches/tick
      const q = await fetchYahooQuote(e.sym);
      resolvedCount++;
      if (!q || !q.last) continue;
      e.exit = +q.last.toFixed(2);
      e.ret = +(((q.last - e.entry) / e.entry) * 100).toFixed(3);   // 5-day % move
      e.resolved = true;
      // Pass-318: the exit is the quote at the resolving tick (>= 7 calendar days after capture), not a
      // fixed close. Record when, so /brain/flow-score can publish the realized horizon distribution.
      e.exitTs = now; e.exitSrc = 'yahoo-quote-at-resolve'; e.horizonDays = +((now - e.ts) / 86400000).toFixed(2);
      dirty = true;
    }
    if (dirty) await kvPut(env, 'flow_log_v1', log);
  } catch (e) { /* never let the flow scorecard break the cron */ }
}

// Pass 317: the radar call ledger. Each weekday after the close (16:20-23:59 ET) the worker logs,
// per name in RADAR_SET (SPY + index/sector ETFs + semis + mega-cap tech), what the radar shows:
// the 5-day lean as displayed, the straddle-implied move to the next expiry and to ~a week, and
// the next session's pivots. The same visit fills earlier calls' outcomes from real bars. Bounded:
// RADAR_BATCH names per tick (2 fetches each), each name attempted at most 3 times a day, and an
// isolate-level done flag so finished days cost no KV reads. Read via GET /brain/radar-log.
const RADAR_BATCH = 5;
let RADAR_DONE_DAY = null;
function etClock() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false,
    weekday: 'short', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
  let dow = '', h = 0, m = 0;
  for (const x of parts) { if (x.type === 'weekday') dow = x.value; if (x.type === 'hour') h = parseInt(x.value, 10) % 24; if (x.type === 'minute') m = parseInt(x.value, 10); }
  return { dow, t: h + m / 60, day: etDateStr(Date.now()) };
}
// Pass 317: the displayed signal labels, shared by /brain/signals and the radar call ledger so
// the ledger logs exactly what a visitor sees (cross-sectional rank labels + the pass-333 NO PLAY
// override). Moved verbatim from the /brain/signals handler; mutates the signal objects it is given.
function labelDisplayedSignals(signalsObj, liveCalSig) {
  const sigNoPlay = !!(liveCalSig && liveCalSig.n >= 300 && !liveCalSig.informative);
  const arr = Object.values(signalsObj || {})
    .filter(s => s && (Date.now() - (s.ts || 0)) < 4 * 24 * 60 * 60 * 1000);  // ~4d retention

  const withProb = arr.filter(s => typeof s.predProb === 'number');
  const n = withProb.length;
  const sorted = withProb.map(s => s.predProb).sort((a, b) => a - b);
  const universeMean = n ? sorted.reduce((a, b) => a + b, 0) / n : 0.5;
  // Pass-324: on NO PLAY days the live calibration maps every name to one constant (44.8% on 11/13), so a
  // "bearish" regime computed from it was an artifact the pages printed as a read. No play = no regime.
  const regime = n < 8 ? 'unknown' : sigNoPlay ? 'no-read' : (universeMean >= 0.52 ? 'bullish' : universeMean <= 0.48 ? 'bearish' : 'neutral');
  if (n >= 8) {
    for (const s of withProb) {
      // Pass 333: mid-rank for ties (all-equal probabilities rank 0.5, not 0).
      let below = 0, equal = 0; for (const q of sorted) { if (q < s.predProb) below++; else if (q === s.predProb) equal++; }
      const rank = n > 1 ? (below + (equal - 1) / 2) / (n - 1) : 0.5;   // 0 = weakest .. 1 = strongest in universe
      s.rel_rank = +rank.toFixed(3);
      s.rel_excess = +(s.predProb - universeMean).toFixed(4);
      const rv = s.rvol || 0;
      const volNote = rv >= 1.5 ? ' + ' + rv.toFixed(1) + '× volume' : '';
      // Rank drives the call (cross-sectional); volume is a conviction modifier.
      if (rank >= 0.85) { s.signal = 'BUY'; s.reason = 'top ' + Math.max(1, Math.round((1 - rank) * 100)) + '% relative strength' + volNote; }
      else if (rank <= 0.15) { s.signal = 'SELL'; s.reason = 'bottom ' + Math.max(1, Math.round(rank * 100)) + '% relative strength' + volNote; }
      else if (rv >= 2.5) { s.signal = 'WATCH'; s.reason = rv.toFixed(1) + '× volume surge, mid-pack strength'; }
      else if (rank >= 0.70) { s.signal = 'LEAN BUY'; s.reason = 'upper-third relative strength' + volNote; }
      else if (rank <= 0.30) { s.signal = 'LEAN SELL'; s.reason = 'lower-third relative strength' + volNote; }
      else { s.signal = 'HOLD'; s.reason = 'mid-pack relative strength'; }
      if (sigNoPlay) { s.signal = 'HOLD'; s.reason = 'no play: live calibration says the direction signal is uninformative' + volNote; }
      // Sort key: distance from the pack x a volume boost (so volume-confirmed extremes rank first).
      s.rank = +(Math.abs(rank - 0.5) * 2 * (1 + Math.min(rv || 1, 4) / 4)).toFixed(4);
    }
  }
  return { arr, n, universeMean, regime, sigNoPlay };
}

async function maybeRadarLog(env) {
  try {
    const clk = etClock();
    if (clk.dow === 'Sat' || clk.dow === 'Sun' || clk.t < 16 + 20 / 60) return;   // after the close only
    if (RADAR_DONE_DAY === clk.day) return;
    const prev = await kvGet(env, 'radar_state_v1', null);
    const state = (prev && prev.day === clk.day) ? prev : { day: clk.day, trading: null, done: [], tries: {}, gaps: [] };
    if (state.trading === false || state.done.length >= RADAR_SET.length) { RADAR_DONE_DAY = clk.day; return; }
    const todo = RADAR_SET.filter(sym => !state.done.includes(sym)).slice(0, RADAR_BATCH);
    const [snap, liveCal] = await Promise.all([kvGet(env, KV_KEYS.SIGNALS, { signals: {} }), kvGet(env, KV_KEYS.LIVE_CAL, null)]);
    const shown = {};
    labelDisplayedSignals(snap.signals, liveCal).arr.forEach(x => { if (x && x.sym) shown[x.sym] = x; });
    const log = await kvGet(env, 'radar_log_v1', []);
    let dirty = false;
    for (const sym of todo) {
      state.tries[sym] = (state.tries[sym] || 0) + 1;
      const daily = barsToDaily(await fetchYahooHistorical(sym, 90));
      if (state.trading === null && sym === RADAR_SET[0]) {
        if (!daily.length) { if (state.tries[sym] >= 3) state.trading = false; break; }   // retry next tick
        state.trading = daily[daily.length - 1].d === clk.day;                         // holiday -> no bar today
        if (!state.trading) break;
      }
      if (!daily.length) { if (state.tries[sym] >= 3) { state.done.push(sym); state.gaps.push(sym); } continue; }
      if (fillOutcomes(log.filter(r => r.s === sym && !r.done), daily)) dirty = true;
      if (log.some(r => r.s === sym && r.d === clk.day)) { state.done.push(sym); continue; }
      const chain = await fetchOptionsChain(env, sym, null);
      const sg = shown[sym];
      const rec = buildCall(sym, daily, chain, sg, clk.day, !!(sg && (Date.now() - (sg.ts || 0)) < 12 * 3600 * 1000));
      if (rec && (rec.m1 != null || state.tries[sym] >= 3)) {
        log.push(rec); dirty = true; state.done.push(sym);
      } else if (state.tries[sym] >= 3) {
        state.done.push(sym); state.gaps.push(sym);
      }
    }
    if (dirty) await kvPut(env, 'radar_log_v1', await capAndArchive(env, 'radar', log, RADAR_MAX_RECORDS));
    await kvPut(env, 'radar_state_v1', state);
    if (state.trading === false || state.done.length >= RADAR_SET.length) RADAR_DONE_DAY = clk.day;
  } catch (e) { /* never let the radar log break the cron */ }
}

// Pass-319 (audit 2026-11-03): FINALIZE the stored daily bars after the close. Pass 209 persists a day-bar
// only when it is created (~9:30-9:40 ET); later intraday updates are memory-only, so between auto-bootstraps
// every stored bar was a morning snapshot (SPY 2026-11-02 stored close 759.54 vs the real 752.10; NVDA's range
// $1.11 vs $8.32). After 16:45 ET each weekday this reconciles every stored bar per symbol with Yahoo's real
// daily OHLCV (worker/src/bars.js), BARS_FINALIZE_BATCH symbols per tick, one BARS_HISTORY write per tick.
const BARS_FINALIZE_BATCH = 6;
let BARS_DONE_DAY = null;
async function maybeFinalizeBars(env) {
  try {
    const clk = etClock();
    if (clk.dow === 'Sat' || clk.dow === 'Sun' || clk.t < 16.75) return;   // 4:45 PM ET: official closes have settled
    if (BARS_DONE_DAY === clk.day) return;
    const prev = await kvGet(env, 'bars_finalize_v1', null);
    const state = (prev && prev.day === clk.day) ? prev : { day: clk.day, done: [], tries: {}, changed: 0, verified: 0 };
    const barsHistory = await kvGet(env, KV_KEYS.BARS_HISTORY, {});
    const syms = Object.keys(barsHistory).filter(k => Array.isArray(barsHistory[k]) && barsHistory[k].length);
    const todo = syms.filter(k => !state.done.includes(k)).slice(0, BARS_FINALIZE_BATCH);
    if (!todo.length) { BARS_DONE_DAY = clk.day; return; }
    const todayKey = etDayKey(Date.now());
    let dirty = false;
    for (const sym of todo) {
      state.tries[sym] = (state.tries[sym] || 0) + 1;
      const hist = await fetchYahooHistorical(sym, 60);
      if (!Array.isArray(hist) || !hist.length) { if (state.tries[sym] >= 3) state.done.push(sym); continue; }
      // Pass-335: a stored bar for an NYSE holiday (the tick copied the prior session's OHLC onto Thu 11/26/2026) is
      // removed when Yahoo has no bar for that day either; it was never market data.
      const r = reconcileBars(barsHistory[sym], hist, todayKey, true, isNyseHolidayWeekday);
      if (r.changed || r.verified || r.removed) dirty = true;
      state.changed += r.changed; state.verified += r.verified; state.removed = (state.removed || 0) + (r.removed || 0);
      state.done.push(sym);
    }
    if (dirty) await kvPut(env, KV_KEYS.BARS_HISTORY, barsHistory);
    await kvPut(env, 'bars_finalize_v1', state);
    if (state.done.length >= syms.length) BARS_DONE_DAY = clk.day;
  } catch (e) { /* never let the finalizer break the cron */ }
}

async function maybeConfluenceScorecard(env) {
  try {
    const dayKey = etDayKeyNow();
    // ---- SNAPSHOT once per ET WEEKDAY, using the day's finalized signals (an
    // end-of-day entry — same cadence as the brain's daily capture). Gated on
    // signal freshness rather than exact market-open so it reliably fires once a
    // day (including just after the close) and never on weekends.
    const etDow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })).getUTCDay();
    const isWeekday = etDow >= 1 && etDow <= 5;
    const snapDay = await kvGet(env, 'confluence_snap_day_v1', 0);
    if (snapDay !== dayKey && isWeekday && isNyseTradingDay(dayKey)) {   // pass-335: no snapshot on an NYSE holiday
      const snap = await kvGet(env, KV_KEYS.SIGNALS, { signals: {} });
      const sigFresh = snap.updatedAt && (Date.now() - snap.updatedAt) < 12 * 3600 * 1000;
      const signals = Object.values(snap.signals || {}).filter(s => s && typeof s.predProb === 'number' && s.last > 0);
      if (sigFresh && signals.length >= 8) {
        const insMap = await insiderBiasMap(env);
        const log = await kvGet(env, 'confluence_log_v1', []);
        for (const s of signals) {
          // Pass 333: grade the model's own probability (predProbModel); the
          // broadcast predProb is live-calibrated and can sit at the base rate.
          const pm = typeof s.predProbModel === 'number' ? s.predProbModel : s.predProb;
          const brainDir = pm >= 0.52 ? 1 : pm <= 0.48 ? -1 : 0;
          const insDir = insMap[s.sym] || 0;
          if (brainDir === 0 && insDir === 0) continue;     // no call to grade
          log.push(await sealRecord({ dayKey, ts: Date.now(), sym: s.sym, entry: s.last, brainDir, insDir, predProb: +pm.toFixed(4),
            v: 2, rules: 'confluence-v1-brain0.52-insider', worker: WORKER_VERSION, entrySrc: 'signals-snapshot', entryAsOf: snap.updatedAt || null,
            resolved: false }, lastHash(log)));
        }
        // Pass-318: the 4,000 cap now archives instead of deleting (it had been rotating ~80 calls/day out).
        await kvPut(env, 'confluence_log_v1', await capAndArchive(env, 'confluence', log, 4000));
        await kvPut(env, 'confluence_snap_day_v1', dayKey);
        return;  // don't also resolve this tick — bound the work
      }
    }
    // ---- RESOLVE (bounded): grade calls that are >= 5 trading days (~7 calendar) old.
    const log = await kvGet(env, 'confluence_log_v1', []);
    const now = Date.now();
    let resolvedCount = 0, dirty = false;
    for (const e of log) {
      if (e.resolved || (now - e.ts) < 7 * 86400000) continue;
      if (resolvedCount >= 6) break;                        // cap Yahoo fetches/tick
      const q = await fetchYahooQuote(e.sym);
      resolvedCount++;
      if (!q || !q.last) continue;
      e.exit = +q.last.toFixed(2);
      e.ret = +(((q.last - e.entry) / e.entry) * 100).toFixed(3);  // 5-day % move
      e.resolved = true;
      e.exitTs = now; e.exitSrc = 'yahoo-quote-at-resolve'; e.horizonDays = +((now - e.ts) / 86400000).toFixed(2);   // pass-318
      dirty = true;
    }
    if (dirty) await kvPut(env, 'confluence_log_v1', log);
  } catch (e) { /* never let the scorecard break the cron */ }
}

// Pass-320/321: start the GitHub snapshot job (see snapshots.js). No KV write: GitHub's run list is the
// record, and the acceptance check counts the dispatched runs. Only the HTTP status is ever logged.
// `at` is the minute tick's scheduledTime, so a late-starting tick still keys on its own minute.
// Never throws: scheduled() awaits it before the tick, so an exception here would stop the brain's minute.
async function maybeDispatchSnapshots(env, at) {
  try {
    if (!snapshotDispatchDue(at)) return;
    if (!env.GH_DISPATCH_TOKEN) { console.log('snapshot dispatch: skipped, GH_DISPATCH_TOKEN is not set'); return; }
    const { url, init } = buildDispatchRequest(cleanToken(env.GH_DISPATCH_TOKEN), 'main');   // pass-322
    init.signal = AbortSignal.timeout(5000);   // a slow GitHub never holds up the tick
    const r = await fetch(url, init);
    if (r.status === 204) console.log('snapshot dispatch: accepted');
    // On a refusal, describe the stored secret (lengths and type only, never the value) so a bad paste is visible.
    else console.log('snapshot dispatch: HTTP ' + r.status + ' ' + String(await r.text()).replace(/\s+/g, ' ').slice(0, 120) + ' | ' + tokenShape(env.GH_DISPATCH_TOKEN));
  } catch (e) {
    console.log('snapshot dispatch: error ' + (e && e.message));
  }
}

// ============================================================
// Cloudflare entry points
// ============================================================
export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
  async scheduled(event, env, ctx) {
    // Pass-321: the snapshot dispatch rides the minute tick (Cloudflare fires one invocation per minute even
    // when a second trigger matches, so pass-320's '*/15' trigger never ran). Awaited FIRST, so its single
    // fetch takes the first slot of this invocation's subrequest budget and never competes with the work below;
    // it returns at once when not due.
    await maybeDispatchSnapshots(env, (event && event.scheduledTime) || Date.now());
    // Cron-triggered tick — runs every minute
    ctx.waitUntil(tick(env));
    // Pass 228: weekly autonomous champion re-competition (gated; see above)
    ctx.waitUntil(maybeAutoBootstrap(env));
    // Pass 252: live edge scorecard — snapshot daily, grade at 5 days
    ctx.waitUntil(maybeConfluenceScorecard(env));
    // Pass 292: free options-flow forward-test (isolated; own log + try/catch)
    ctx.waitUntil(maybeFlowScorecard(env));
    // Pass 317: radar call ledger (after the close; own log + try/catch)
    ctx.waitUntil(maybeRadarLog(env));
    // Pass-319: finalize the stored daily bars against the real daily OHLCV (after the close)
    ctx.waitUntil(maybeFinalizeBars(env));
    // Pass 257: daily delivery — post Pick of the Day to Discord (weekday AM, once)
    ctx.waitUntil(maybeDailyDigest(env));
    // 12/22: phone alert when the open paper pick's signal changes (market hours only; off until PICK_ALERT_TOPIC is set)
    ctx.waitUntil(maybePickAlerts(env, (event && event.scheduledTime) || Date.now()));
  }
};
