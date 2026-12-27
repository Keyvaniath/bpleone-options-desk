/* Daily Chart Pick (12/21): one call, put or no-trade read a day for SPY and QQQ from chart signals only,
   plus a paper record that grades every pick by itself. Information only: nothing here places a trade.

   Once a session has closed (16:15 ET), this reads that day's daily bars (written by _ta_bars_fetch.py) and:
   1. works out each name's signal from that close only (RULE below; same code as the back-test, _ta_backtest.py),
   2. logs a paper pick when the signal says call or put and no pick on that name is still open,
   3. grades open picks on the bars that followed: entry at the next session's open, stop STOP_ATR x ATR(14)
      against, target TGT_ATR x ATR(14) in favor (a day that touches both counts as the stop), else out at the
      close of the MAX_HOLD-th session. The option result is a Black-Scholes estimate for the at-the-money
      contract about DTE_CAL calendar days out, priced with VIX (SPY) or VXN (QQQ) x IV_MULT, less COST.
   Usage: node _ta_pick.js [bars=/tmp/ta-bars.json] [state=data/snap/ta-pick.json] */
const fs = require('fs');

// Rule and exit plan per name, each picked from the back-test's 2004-2018 results only (data/ta-backtest.json);
// 2019 onward was kept out of the choice so it can show how the pick would have done on years it never saw.
const BASE = { dteCal: 7, ivMult: 0.9, cost: 0.03 };
const CFG = {
  SPY: Object.assign({ rule: 'rsi2_pullback', plan: 'wide', stopAtr: 1.0, targetAtr: 1.5, maxHold: 3 }, BASE),
  QQQ: Object.assign({ rule: 'macd_cross', plan: 'hold1', stopAtr: null, targetAtr: null, maxHold: 1 }, BASE),
};
const NAMES = { SPY: 'VIX', QQQ: 'VXN' };
const KEEP = 2000;
const MIN_GRADED = 30;

// ---------- indicators (match _ta_backtest.py) ----------
function ema(xs, span) { const a = 2 / (span + 1); const o = []; xs.forEach((x, i) => o.push(i ? a * x + (1 - a) * o[i - 1] : x)); return o; }
function wilder(xs, n) { const a = 1 / n; const o = []; xs.forEach((x, i) => o.push(i ? a * x + (1 - a) * o[i - 1] : x)); return o; }
function sma(xs, n) { const o = []; let s = 0; xs.forEach((x, i) => { s += x; if (i >= n) s -= xs[i - n]; o.push(i >= n - 1 ? s / n : null); }); return o; }
function rsi(cl, n) {
  const up = [], dn = [];
  for (let i = 1; i < cl.length; i++) { const ch = cl[i] - cl[i - 1]; up.push(Math.max(ch, 0)); dn.push(Math.max(-ch, 0)); }
  const u = wilder(up, n), d = wilder(dn, n);   // starts at the second bar, like pandas ewm skipping the first NaN
  return [null].concat(u.map((x, i) => (d[i] === 0 ? 100 : 100 - 100 / (1 + x / d[i]))));
}
function indicators(bars) {
  const c = bars.map(b => b.c);
  const e20 = ema(c, 20), s50 = sma(c, 50), s200 = sma(c, 200);
  const e12 = ema(c, 12), e26 = ema(c, 26);
  const m = e12.map((x, i) => x - e26[i]);
  const sig = ema(m, 9);
  const r14 = rsi(c, 14), r2 = rsi(c, 2);
  const tr = bars.map((b, i) => (i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c))));
  const atr = wilder(tr, 14);
  return bars.map((b, i) => ({ d: b.d, o: b.o, h: b.h, l: b.l, c: b.c, ema20: e20[i], sma50: s50[i], sma200: s200[i],
    macd: m[i], macdSig: sig[i], macdh: m[i] - sig[i], rsi14: r14[i], rsi2: r2[i], atr14: atr[i] }));
}

// ---------- rules: +1 call, -1 put, 0 no trade, with plain-English reasons ----------
const f2 = x => (Math.round(x * 100) / 100).toFixed(2);
const RULES = {
  trend_stack(r) {
    const up = r.c > r.ema20 && r.ema20 > r.sma50, dn = r.c < r.ema20 && r.ema20 < r.sma50;
    const reasons = [
      'Close ' + f2(r.c) + (r.c > r.ema20 ? ' above' : ' below') + ' the 20-day average ' + f2(r.ema20),
      '20-day average ' + (r.ema20 > r.sma50 ? 'above' : 'below') + ' the 50-day ' + f2(r.sma50),
      'MACD histogram ' + (r.macdh > 0 ? 'positive' : 'negative') + ' (' + f2(r.macdh) + ')',
      'RSI(14) ' + f2(r.rsi14),
    ];
    if (up && r.macdh > 0 && r.rsi14 >= 50 && r.rsi14 <= 70) return { side: 1, reasons };
    if (dn && r.macdh < 0 && r.rsi14 >= 30 && r.rsi14 <= 50) return { side: -1, reasons };
    return { side: 0, reasons };
  },
  rsi2_pullback(r) {
    const reasons = ['Close ' + f2(r.c) + (r.c > r.sma200 ? ' above' : ' below') + ' the 200-day average ' + f2(r.sma200), 'RSI(2) ' + f2(r.rsi2)];
    if (r.c > r.sma200 && r.rsi2 < 10) return { side: 1, reasons };
    if (r.c < r.sma200 && r.rsi2 > 90) return { side: -1, reasons };
    return { side: 0, reasons };
  },
  rsi2_pullback_calls_only(r) {
    const x = RULES.rsi2_pullback(r);
    return { side: x.side > 0 ? 1 : 0, reasons: x.reasons };
  },
  macd_cross(r, p) {
    const reasons = ['MACD histogram ' + (p ? f2(p.macdh) + ' to ' : '') + f2(r.macdh), 'Close ' + f2(r.c) + (r.c > r.sma50 ? ' above' : ' below') + ' the 50-day ' + f2(r.sma50)];
    if (p && p.macdh <= 0 && r.macdh > 0 && r.c > r.sma50) return { side: 1, reasons };
    if (p && p.macdh >= 0 && r.macdh < 0 && r.c < r.sma50) return { side: -1, reasons };
    return { side: 0, reasons };
  },
};

// ---------- option estimate ----------
function ncdf(x) { // Abramowitz-Stegun erf
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return 0.5 * (1 + (x >= 0 ? y : -y));
}
function bs(S, K, T, iv, call) {
  if (T <= 1e-6 || iv <= 0) return Math.max(0, call ? S - K : K - S);
  const d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / (iv * Math.sqrt(T)), d2 = d1 - iv * Math.sqrt(T);
  return call ? S * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - S * ncdf(-d1);
}

// ---------- dates ----------
function etParts(ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
  const g = t => (p.find(x => x.type === t) || {}).value;
  return { day: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour')) % 24 * 100 + Number(g('minute')) };
}
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
// Expiry about dteCal days after the next session, moved back to the last trading day before it if it lands on a weekend or
// an NYSE holiday (12/26: it used to land on Dec 25 and Jan 1). Same function the Pick page uses (js/pick-plan.js).
function expiryFor(day, cfg) { const PP = require('./js/pick-plan.js'); return PP.expiryFor(PP.nextSession(day), cfg); }

// Drop the last bar while its session is still running (before 16:15 ET on that day).
function finished(bars, nowMs) {
  if (!bars || !bars.length) return [];
  const et = etParts(nowMs);
  const last = bars[bars.length - 1];
  return (last.d > et.day || (last.d === et.day && et.hm < 1615)) ? bars.slice(0, -1) : bars.slice();
}

function volOn(vol, d) { // last vol close on or before d
  let v = null;
  for (const b of vol) { if (b.d > d) break; v = b.c; }
  return v;
}

// ---------- the day's read for one name ----------
function readFor(rows, volBars, cfg) {
  const i = rows.length - 1;
  if (i < 200) return null;
  const r = rows[i], p = rows[i - 1];
  const x = RULES[cfg.rule](r, p);
  const vol = volOn(volBars, r.d);
  const call = x.side > 0;
  const out = { day: r.d, side: x.side > 0 ? 'call' : x.side < 0 ? 'put' : 'none', reasons: x.reasons, close: r.c,
    atr: round(r.atr14, 2), atrFull: r.atr14, vol: vol, ind: { ema20: round(r.ema20, 2), sma50: round(r.sma50, 2), sma200: round(r.sma200, 2), macdh: round(r.macdh, 3), rsi14: round(r.rsi14, 1), rsi2: round(r.rsi2, 1) } };
  if (x.side !== 0) {
    out.strike = Math.round(r.c);
    out.expiry = expiryFor(r.d, cfg);
    out.stopFromClose = cfg.stopAtr == null ? null : round(call ? r.c - cfg.stopAtr * r.atr14 : r.c + cfg.stopAtr * r.atr14, 2);
    out.targetFromClose = cfg.targetAtr == null ? null : round(call ? r.c + cfg.targetAtr * r.atr14 : r.c - cfg.targetAtr * r.atr14, 2);
    out.estPremium = vol ? round(bs(r.c, out.strike, cfg.dteCal / 365, vol / 100 * cfg.ivMult, call), 2) : null;
    out.entryDay = require('./js/pick-plan.js').nextSession(r.d);   // skips NYSE holidays (a Dec 24 signal enters Dec 28, not Dec 25)
  }
  return out;
}
function round(x, n) { if (x == null || !isFinite(x)) return null; const m = Math.pow(10, n); return Math.round(x * m) / m; }

// ---------- grading ----------
function grade(pick, rows, volBars, cfg) {
  const ei = rows.findIndex(b => b.d > pick.day);
  if (ei < 0) return false;
  const call = pick.side === 'call', e = rows[ei], S0 = e.o, K = Math.round(S0), atr = pick.atr;
  const stop = cfg.stopAtr == null ? null : call ? S0 - cfg.stopAtr * atr : S0 + cfg.stopAtr * atr;
  const tgt = cfg.targetAtr == null ? null : call ? S0 + cfg.targetAtr * atr : S0 - cfg.targetAtr * atr;
  let exit = null, how = 'time', j = ei;
  for (let k = 0; k < cfg.maxHold; k++) {
    j = ei + k;
    if (j >= rows.length) return false;           // not enough sessions yet: still open
    const b = rows[j];
    if (stop != null && (call ? b.l <= stop : b.h >= stop)) { exit = stop; how = 'stop'; break; }
    if (tgt != null && (call ? b.h >= tgt : b.l <= tgt)) { exit = tgt; how = 'target'; break; }
    exit = b.c;
  }
  const iv0 = (pick.vol || volOn(volBars, pick.day)) / 100 * cfg.ivMult, T0 = cfg.dteCal / 365;
  const used = (Date.parse(rows[j].d) - Date.parse(e.d)) / 864e5 + (how === 'time' ? 0.75 : 0.5);
  const T1 = Math.max(T0 - used / 365, 0.5 / 365);
  const iv1 = (volOn(volBars, rows[j].d) || pick.vol) / 100 * cfg.ivMult;
  const p0 = bs(S0, K, T0, iv0, call), p1 = bs(exit, K, T1, iv1, call);
  Object.assign(pick, { status: 'done', entryDay: e.d, entry: round(S0, 2), stop: round(stop, 2), target: round(tgt, 2), strike: K,
    exitDay: rows[j].d, exit: round(exit, 2), how, right: call ? exit > S0 : exit < S0,
    underPct: round((exit / S0 - 1) * 100, 2), optPct: p0 > 0.05 ? round(((p1 - p0) / p0 - cfg.cost) * 100, 1) : 0,
    // Paper dollars for one contract (100 shares), same estimate as optPct: Black-Scholes in and out, less the cost.
    estPremIn: round(p0, 2), estPremOut: round(p1, 2), usdPerContract: p0 > 0.05 ? Math.round(((p1 - p0) - cfg.cost * p0) * 100) : 0 });
  return true;
}

function summarize(picks) {
  const done = picks.filter(p => p.status === 'done');
  const n = done.length;
  let eq = 0, peak = 0, dd = 0, win = 0, loss = 0;
  done.forEach(p => { eq += p.optPct / 100; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak); if (p.optPct > 0) win += p.optPct; else loss -= p.optPct; });
  return { n, open: picks.length - n, hitRate: n ? round(done.filter(p => p.right).length / n, 3) : null,
    optWinRate: n ? round(done.filter(p => p.optPct > 0).length / n, 3) : null,
    avgOptPct: n ? round(done.reduce((a, p) => a + p.optPct, 0) / n, 1) : null,
    totalUnits: round(eq, 2), maxDrawdownUnits: round(dd, 2), profitFactor: loss > 0 ? round(win / loss, 2) : null,
    wins: done.filter(p => p.optPct > 0).length, losses: done.filter(p => !(p.optPct > 0)).length,
    totalUsd: done.every(p => p.usdPerContract != null) ? done.reduce((a, p) => a + p.usdPerContract, 0) : null,
    status: n < MIN_GRADED ? 'ACCRUING' : 'GRADED' };
}

// Returns { state, changed }.
// cfgs = { SPY: {...}, QQQ: {...} } (defaults to CFG).
function update(prev, file, nowMs, cfgs) {
  cfgs = cfgs || CFG;
  const s = prev ? JSON.parse(JSON.stringify(prev)) : { picks: [], latest: {}, lastDay: null, startedOn: null };
  s.plan = JSON.parse(JSON.stringify(cfgs));
  if (!file || !file.bars) return { state: s, changed: false };
  let changed = false, newest = s.lastDay;
  Object.keys(NAMES).forEach(sym => {
    const cfg = cfgs[sym];
    if (!cfg) return;
    const bars = finished(file.bars[sym], nowMs), vol = finished(file.bars[NAMES[sym]] || [], nowMs);
    if (bars.length < 201) return;
    const rows = indicators(bars);
    s.picks.filter(p => p.sym === sym && p.status === 'open').forEach(p => { if (grade(p, rows, vol, cfg)) changed = true; });
    const read = readFor(rows, vol, cfg);
    if (!read || (s.lastDay && read.day <= s.lastDay && s.latest[sym] && s.latest[sym].day === read.day)) return;
    const stillOpen = s.picks.some(p => p.sym === sym && p.status === 'open');
    read.openPick = stillOpen;
    s.latest[sym] = read; changed = true;
    if (read.side !== 'none' && !stillOpen && !s.picks.some(p => p.sym === sym && p.day === read.day)) {
      s.picks.push({ day: read.day, sym, side: read.side, status: 'open', atr: read.atrFull, vol: read.vol, closeAtSignal: read.close, reasons: read.reasons });
      const p = s.picks[s.picks.length - 1];
      grade(p, rows, vol, cfg);      // normally still open; grades at once only when replaying older days
    }
    if (!newest || read.day > newest) newest = read.day;
  });
  if (!changed) return { state: s, changed: false };
  if (s.picks.length > KEEP) s.picks.splice(0, s.picks.length - KEEP);
  s.lastDay = newest; if (!s.startedOn) s.startedOn = newest;
  s.updatedAt = nowMs;
  s.summary = { all: summarize(s.picks) };
  Object.keys(NAMES).forEach(sym => { s.summary[sym] = summarize(s.picks.filter(p => p.sym === sym)); });
  return { state: s, changed: true };
}

module.exports = { CFG, RULES, indicators, readFor, grade, summarize, update, finished, expiryFor, bs };

if (require.main === module) {
  const barsPath = process.argv[2] || '/tmp/ta-bars.json', statePath = process.argv[3] || 'data/snap/ta-pick.json';
  let file = null, prev = null;
  try { file = JSON.parse(fs.readFileSync(barsPath, 'utf8')); } catch (e) { console.log('no bars: ' + e.message); process.exit(0); }
  try { prev = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch (e) { prev = null; }
  const r = update(prev, file, Date.now());
  if (r.changed) { fs.writeFileSync(statePath, JSON.stringify(r.state)); console.log('wrote ' + statePath + ' lastDay ' + r.state.lastDay); }
  else console.log('no new session: ' + statePath + ' left as is');
}
