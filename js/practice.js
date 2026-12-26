/* Practice trading (12/21): paper trades with practice money, kept in this browser. No real orders, no broker.
   Pure logic here (node _test_practice.js); practice.html draws it.
   Shares (long or short) and at-the-money calls/puts about a week out, priced with Black-Scholes.
   Every trade needs a plan: a stop and a target on the underlying's price, and a reason. On each refresh, open trades
   are marked to the latest ~15-min delayed price; one that has reached its stop or target is closed there (approximate). */
(function (root) {
  const DAY = 864e5;
  function ncdf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2); return 0.5 * (1 + (x >= 0 ? y : -y)); }
  function bs(S, K, T, iv, call) {
    if (T <= 1e-6 || !(iv > 0)) return Math.max(0, call ? S - K : K - S);
    const d1 = (Math.log(S / K) + 0.5 * iv * iv * T) / (iv * Math.sqrt(T)), d2 = d1 - iv * Math.sqrt(T);
    return call ? S * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - S * ncdf(-d1);
  }
  const r2 = x => Math.round(x * 100) / 100;
  // Volatility for pricing: VIX for SPY, VXN for QQQ (x 0.9, as in the back-test); for single names, the stock's own
  // swing. A normal day's high-to-low range averages about 1.6 daily standard deviations (2*sqrt(2/pi) for a
  // random walk), so ATR% / 1.6, annualized with sqrt(252). Checked Dec 22 against 44 names' real at-the-money IVs:
  // the median ratio was 1.02 with 1.6 and 1.35 with the old 1.2, which priced practice options a third too rich.
  function volFor(sym, x) {
    if (sym === 'SPY' && x.vix) return x.vix / 100 * 0.9;
    if (sym === 'QQQ' && x.vxn) return x.vxn / 100 * 0.9;
    if (x.atr && x.price) return Math.max(0.08, (x.atr / x.price) / 1.6 * Math.sqrt(252));
    return 0.25;
  }
  function strikeFor(p) { const step = p >= 200 ? 5 : p >= 50 ? 1 : 0.5; return Math.round(p / step) * step; }
  function newState(cash) { return { v: 1, start: cash || 10000, cash: cash || 10000, nextId: 1, open: [], closed: [] }; }
  // Default plan from the lessons: stop 1 ATR against, target 1.5 ATR in favor (on the underlying).
  function planDefaults(price, atr, bullish) {
    return { stop: r2(bullish ? price - atr : price + atr), target: r2(bullish ? price + 1.5 * atr : price - 1.5 * atr) };
  }
  function equity(s) { return s.cash + s.open.reduce((a, p) => a + (p.value || 0), 0); }
  function bullish(o) { return o.kind === 'call' || (o.kind === 'shares' && o.dir === 'long'); }
  // Shares from risk: money at risk / distance to the stop.
  function sizeShares(eq, riskPct, entry, stop) { const per = Math.abs(entry - stop); return per > 0 ? Math.max(0, Math.floor(eq * riskPct / 100 / per)) : 0; }

  // o: { sym, kind: 'shares'|'call'|'put', dir: 'long'|'short' (shares), qty, price, stop, target, reason, iv, nowMs }
  function open(s, o) {
    const err = check(s, o); if (err) return { ok: false, error: err };
    const t = { id: s.nextId++, sym: o.sym, kind: o.kind, dir: o.kind === 'shares' ? o.dir : 'long', qty: o.qty, entryAt: o.nowMs,
      under0: r2(o.price), last: r2(o.price), stop: o.stop, target: o.target, reason: (o.reason || '').slice(0, 200) };
    if (o.kind === 'shares') { t.cost = r2(o.price * o.qty); t.value = t.cost; }
    else { t.strike = strikeFor(o.price); t.expiry = o.nowMs + 7 * DAY; t.iv = o.iv; t.prem0 = r2(bs(o.price, t.strike, 7 / 365, o.iv, o.kind === 'call')); t.cost = r2(t.prem0 * 100 * o.qty); t.value = t.cost; }
    s.cash = r2(s.cash - t.cost);       // a short sale sets the same cash aside, so losses come out of it
    s.open.push(t);
    return { ok: true, trade: t };
  }
  function check(s, o) {
    if (!o.sym || !(o.price > 0)) return 'No price for this name right now.';
    if (!(o.qty >= 1) || Math.floor(o.qty) !== o.qty) return 'Pick a whole number of shares or contracts.';
    if (!(o.stop > 0) || !(o.target > 0)) return 'Set a stop and a target first: lesson 8.';
    const up = bullish(o);
    if (up && !(o.stop < o.price && o.target > o.price)) return 'For a bet on a rise, the stop goes below the price and the target above it.';
    if (!up && !(o.stop > o.price && o.target < o.price)) return 'For a bet on a fall, the stop goes above the price and the target below it.';
    if (o.kind !== 'shares' && !(o.iv > 0)) return 'No volatility to price the option.';
    const cost = o.kind === 'shares' ? o.price * o.qty : bs(o.price, strikeFor(o.price), 7 / 365, o.iv, o.kind === 'call') * 100 * o.qty;
    if (cost > s.cash) return 'Not enough practice cash: this needs $' + cost.toFixed(2) + ', you have $' + s.cash.toFixed(2) + '.';
    return null;
  }
  function valueAt(t, under, nowMs) {
    if (t.kind === 'shares') return r2(t.dir === 'long' ? under * t.qty : t.cost + (t.under0 - under) * t.qty);
    const T = Math.max(0, (t.expiry - nowMs) / (365 * DAY));
    return r2(bs(under, t.strike, T, t.iv, t.kind === 'call') * 100 * t.qty);
  }
  function close(s, id, under, nowMs, why) {
    const i = s.open.findIndex(t => t.id === id); if (i < 0) return null;
    const t = s.open.splice(i, 1)[0];
    t.value = Math.max(0, valueAt(t, under, nowMs));
    t.exitAt = nowMs; t.under1 = r2(under); t.why = why || 'closed by you';
    t.pnl = r2(t.value - t.cost); t.pnlPct = t.cost ? r2(t.pnl / t.cost * 100) : 0;
    s.cash = r2(s.cash + t.value); s.closed.push(t);
    return t;
  }
  // Mark open trades to the latest prices { SYM: price }; close those past their stop or target, and options at expiry.
  function mark(s, prices, nowMs) {
    const done = [];
    s.open.slice().forEach(t => {
      const p = prices[t.sym]; if (!(p > 0)) return;
      const up = bullish(t);
      if (up ? p <= t.stop : p >= t.stop) done.push(close(s, t.id, t.stop, nowMs, 'stop reached'));
      else if (up ? p >= t.target : p <= t.target) done.push(close(s, t.id, t.target, nowMs, 'target reached'));
      else if (t.kind !== 'shares' && nowMs >= t.expiry) done.push(close(s, t.id, p, nowMs, 'option expired'));
      else { t.value = valueAt(t, p, nowMs); t.last = r2(p); }
    });
    return done;
  }
  function stats(s) {
    const c = s.closed, n = c.length, wins = c.filter(t => t.pnl > 0), losses = c.filter(t => t.pnl <= 0);
    const sum = a => a.reduce((x, t) => x + t.pnl, 0);
    return { n, wins: wins.length, winRate: n ? wins.length / n : null, total: r2(sum(c)), avgWin: wins.length ? r2(sum(wins) / wins.length) : null,
      avgLoss: losses.length ? r2(sum(losses) / losses.length) : null, equity: r2(equity(s)), returnPct: r2((equity(s) / s.start - 1) * 100),
      byWhy: { stop: c.filter(t => t.why === 'stop reached').length, target: c.filter(t => t.why === 'target reached').length, you: c.filter(t => t.why === 'closed by you').length, expired: c.filter(t => t.why === 'option expired').length } };
  }
  const api = { newState, open, close, mark, stats, equity, planDefaults, sizeShares, volFor, strikeFor, bs, valueAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Practice = api;
})(typeof window !== 'undefined' ? window : this);
