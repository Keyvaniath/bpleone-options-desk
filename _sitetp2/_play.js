/* Pro play (12/22): one plain play per name from its daily chart, for the Pro view's play card.
   Rule for every name except SPY and QQQ ("four checks"): the same four boxes the Today page teaches.
     Call when all four lean up:   close above the 200-day, close above the 20-day, RSI(14) 50 to 70, MACD above its signal.
     Put when all four lean down:  close below the 200-day, close below the 20-day, RSI(14) 30 to 50, MACD below its signal.
     Anything else: no trade, wait.
   SPY and QQQ keep the Daily Chart Pick's own rules (js/pick-plan.js) so the two pages never disagree.
   nextClose() works out which next closes would turn each rule into a call or a put, from the same indicator math
   as _ta_pick.js (EMA, simple averages, Wilder RSI, MACD 12/26/9), so the card can say "a close between $A and $B".
   Back-test (12/22, _play_backtest.js -> data/play-backtest.json): it lost money across 42 names, 2004-2018 and 2019 on.
   Information only, not advice; the site never places a trade. */
const P = require('./_ta_pick.js');

const HOLD = 5;            // trading days at most
const STOP_ATR = 1, TARGET_ATR = 1.5;

// The four checks on one indicator row. Returns { up: [4 bools], down: [4 bools], side: 'call'|'put'|null }.
function fourChecks(r) {
  if (!r || r.sma200 == null || r.ema20 == null || r.rsi14 == null || r.macd == null || r.macdSig == null) return null;
  const up = [r.c > r.sma200, r.c > r.ema20, r.rsi14 >= 50 && r.rsi14 <= 70, r.macd > r.macdSig];
  const down = [r.c < r.sma200, r.c < r.ema20, r.rsi14 >= 30 && r.rsi14 <= 50, r.macd < r.macdSig];
  return { up, down, side: up.every(Boolean) ? 'call' : down.every(Boolean) ? 'put' : null };
}
// Side under the Pick rules (SPY rsi2_pullback, QQQ macd_cross), or the four checks.
function sideOf(rule, r, p) {
  if (rule === 'four_checks') { const f = fourChecks(r); return f ? f.side : null; }
  const fn = P.RULES && P.RULES[rule];
  if (!fn) return null;
  const s = fn(r, p).side;
  return s > 0 ? 'call' : s < 0 ? 'put' : null;
}

// Running state after the last bar, so one more close can be added without recomputing everything.
function state(bars) {
  const c = bars.map(b => b.c);
  const k = s => 2 / (s + 1);
  let e20 = c[0], e12 = c[0], e26 = c[0], sig = 0, u14 = null, d14 = null, u2 = null, d2 = null;
  for (let i = 0; i < c.length; i++) {
    if (i) { e20 = k(20) * c[i] + (1 - k(20)) * e20; e12 = k(12) * c[i] + (1 - k(12)) * e12; e26 = k(26) * c[i] + (1 - k(26)) * e26; }
    const m = e12 - e26;
    sig = i ? k(9) * m + (1 - k(9)) * sig : m;
    if (i) {
      const ch = c[i] - c[i - 1], up = Math.max(ch, 0), dn = Math.max(-ch, 0);
      u14 = u14 == null ? up : up / 14 + (1 - 1 / 14) * u14; d14 = d14 == null ? dn : dn / 14 + (1 - 1 / 14) * d14;
      u2 = u2 == null ? up : up / 2 + (1 - 1 / 2) * u2; d2 = d2 == null ? dn : dn / 2 + (1 - 1 / 2) * d2;
    }
  }
  return { c, e20, e12, e26, sig, u14, d14, u2, d2, last: bars[bars.length - 1] };
}
const rsiOf = (u, d) => (d === 0 ? 100 : 100 - 100 / (1 + u / d));
// The indicator row the next close X would give, plus the row it follows (for MACD crosses).
function rowAt(S, X) {
  const c = S.c, n = c.length, k = s => 2 / (s + 1);
  const e20 = k(20) * X + (1 - k(20)) * S.e20, e12 = k(12) * X + (1 - k(12)) * S.e12, e26 = k(26) * X + (1 - k(26)) * S.e26;
  const m = e12 - e26, sig = k(9) * m + (1 - k(9)) * S.sig;
  const ch = X - c[n - 1], up = Math.max(ch, 0), dn = Math.max(-ch, 0);
  const u14 = up / 14 + (1 - 1 / 14) * S.u14, d14 = dn / 14 + (1 - 1 / 14) * S.d14;
  const u2 = up / 2 + 0.5 * S.u2, d2 = dn / 2 + 0.5 * S.d2;
  const avg = w => (n + 1 >= w ? (c.slice(n + 1 - w).reduce((a, x) => a + x, 0) + X) / w : null);
  const prevM = S.e12 - S.e26;
  return {
    r: { c: X, ema20: e20, sma50: avg(50), sma200: avg(200), rsi14: rsiOf(u14, d14), rsi2: rsiOf(u2, d2), macd: m, macdSig: sig, macdh: m - sig },
    p: { c: c[n - 1], macd: prevM, macdSig: S.sig, macdh: prevM - S.sig, sma50: avg(50) }
  };
}

// Ranges of next closes that make the rule say call or put, nearest the last close first.
// Scans +-20% in 0.05% steps, then narrows each edge to the cent. Returns { call: {lo, hi}|null, put: {lo, hi}|null }.
function nextClose(bars, rule) {
  if (!bars || bars.length < 201) return { call: null, put: null };
  const S = state(bars), c0 = S.c[S.c.length - 1];
  const at = X => { const q = rowAt(S, X); return sideOf(rule, q.r, q.p); };
  const step = c0 * 0.0005, N = 400, xs = [];
  for (let i = -N; i <= N; i++) xs.push(c0 + i * step);
  const tag = xs.map(at);
  const edge = (a, b, want) => {   // a has side want, b does not (or the other way): narrow to the cent
    let inA = at(a) === want;
    for (let j = 0; j < 40 && Math.abs(b - a) > 0.005; j++) { const m = (a + b) / 2; if ((at(m) === want) === inA) a = m; else b = m; }
    return inA ? a : b;
  };
  const out = { call: null, put: null };
  ['call', 'put'].forEach(want => {
    const runs = [];
    for (let i = 0; i < xs.length; i++) {
      if (tag[i] !== want) continue;
      let j = i; while (j + 1 < xs.length && tag[j + 1] === want) j++;
      const lo = i > 0 ? edge(xs[i], xs[i - 1], want) : null, hi = j < xs.length - 1 ? edge(xs[j], xs[j + 1], want) : null;
      runs.push({ lo: lo == null ? null : Math.round(lo * 100) / 100, hi: hi == null ? null : Math.round(hi * 100) / 100, dist: Math.min(Math.abs(xs[i] - c0), Math.abs(xs[j] - c0)) });
      i = j;
    }
    runs.sort((a, b) => a.dist - b.dist);
    if (runs.length) out[want] = { lo: runs[0].lo, hi: runs[0].hi };
  });
  return out;
}

// The play for one name at its last close: rule, side, the checks, ATR levels from the close, and what changes it.
function playFor(sym, bars) {
  const rule = sym === 'SPY' ? 'rsi2_pullback' : sym === 'QQQ' ? 'macd_cross' : 'four_checks';
  if (!bars || bars.length < 201) return null;
  const rows = P.indicators(bars), r = rows[rows.length - 1], p = rows[rows.length - 2];
  const f = fourChecks(r);
  const side = sideOf(rule, r, p);
  const atr = r.atr14;
  const r2 = x => (x == null || !isFinite(x) ? null : Math.round(x * 100) / 100);
  return {
    rule, tested: rule !== 'four_checks', day: r.d, close: r2(r.c), atr: r2(atr), side,
    checks: f ? { up: f.up, down: f.down, rsi: r2(r.rsi14), e20: r2(r.ema20), s200: r2(r.sma200), macd: r2(r.macd), sig: r2(r.macdSig) } : null,
    hold: HOLD, stopAtr: STOP_ATR, targetAtr: TARGET_ATR,
    next: nextClose(bars, rule)
  };
}

module.exports = { fourChecks, sideOf, state, rowAt, nextClose, playFor, HOLD, STOP_ATR, TARGET_ATR };
