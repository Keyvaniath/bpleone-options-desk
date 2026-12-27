"""Back-test simple chart-signal option picks on SPY and QQQ with free Yahoo data.

Run on a GitHub runner (Yahoo answers there):  python -I _ta_backtest.py out.json
Honest rules: the signal uses day t's close only, the trade opens at day t+1's open,
the option is priced with Black-Scholes using the prior close's VIX (SPY) or VXN (QQQ)
times 0.9 as the at-the-money IV, and every trade pays a 3% round-trip cost on premium.
"""
import json, math, sys
import numpy as np
import pandas as pd
import yfinance as yf

COST = 0.03          # round trip, fraction of premium
IV_MULT = 0.9        # VIX overstates short-dated ATM IV a little
DTE_CAL = 7          # calendar days to expiry at entry
MAX_HOLD = 2         # trading days
STOP_ATR = 0.5
TGT_ATR = 1.0
SPLIT = "2019-01-01"
# exit plans: (stop in ATRs, target in ATRs, max trading days held)
EXITS = {"tight": (0.5, 1.0, 2), "wide": (1.0, 1.5, 3), "hold1": (99, 99, 1)}


def ncdf(x):
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def bs(S, K, T, iv, call):
    if T <= 1e-6 or iv <= 0:
        return max(0.0, (S - K) if call else (K - S))
    d1 = (math.log(S / K) + 0.5 * iv * iv * T) / (iv * math.sqrt(T))
    d2 = d1 - iv * math.sqrt(T)
    if call:
        return S * ncdf(d1) - K * ncdf(d2)
    return K * ncdf(-d2) - S * ncdf(-d1)


def load(sym, vol_sym):
    d = yf.download(sym, start="2004-01-01", interval="1d", auto_adjust=False, progress=False)
    v = yf.download(vol_sym, start="2004-01-01", interval="1d", auto_adjust=False, progress=False)
    if isinstance(d.columns, pd.MultiIndex):
        d.columns = d.columns.get_level_values(0)
    if isinstance(v.columns, pd.MultiIndex):
        v.columns = v.columns.get_level_values(0)
    d = d[["Open", "High", "Low", "Close"]].copy()
    d["VOL"] = v["Close"].reindex(d.index).ffill()
    return d.dropna()


def indicators(d):
    c = d["Close"]
    d["ema20"] = c.ewm(span=20, adjust=False).mean()
    d["sma50"] = c.rolling(50).mean()
    d["sma200"] = c.rolling(200).mean()
    m = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
    d["macdh"] = m - m.ewm(span=9, adjust=False).mean()

    def rsi(n):
        ch = c.diff()
        up = ch.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
        dn = (-ch.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
        return 100 - 100 / (1 + up / dn.replace(0, np.nan))
    d["rsi14"] = rsi(14)
    d["rsi2"] = rsi(2)
    tr = pd.concat([d["High"] - d["Low"], (d["High"] - c.shift()).abs(), (d["Low"] - c.shift()).abs()], axis=1).max(axis=1)
    d["atr14"] = tr.ewm(alpha=1 / 14, adjust=False).mean()
    return d.dropna()


# Each rule returns +1 (call), -1 (put) or 0 (no trade) from one day's row (that day's close only).
def r_trend(r, p):
    if r.Close > r.ema20 > r.sma50 and r.macdh > 0 and 50 <= r.rsi14 <= 70:
        return 1
    if r.Close < r.ema20 < r.sma50 and r.macdh < 0 and 30 <= r.rsi14 <= 50:
        return -1
    return 0


def r_pullback(r, p):
    if r.Close > r.sma200 and r.rsi2 < 10:
        return 1
    if r.Close < r.sma200 and r.rsi2 > 90:
        return -1
    return 0


def r_pullback_calls(r, p):
    return 1 if (r.Close > r.sma200 and r.rsi2 < 10) else 0


def r_macd_cross(r, p):
    if p is None:
        return 0
    if p.macdh <= 0 < r.macdh and r.Close > r.sma50:
        return 1
    if p.macdh >= 0 > r.macdh and r.Close < r.sma50:
        return -1
    return 0


def r_always_call(r, p):
    return 1


RULES = {"trend_stack": r_trend, "rsi2_pullback": r_pullback, "rsi2_pullback_calls_only": r_pullback_calls,
         "macd_cross": r_macd_cross, "baseline_call_every_day": r_always_call}


def simulate(d, rule, stop_atr=STOP_ATR, tgt_atr=TGT_ATR, max_hold=MAX_HOLD):
    rows = list(d.itertuples())
    trades = []
    i = 1
    while i < len(rows) - 1:
        r, p = rows[i], rows[i - 1]
        side = rule(r, p)
        if side == 0:
            i += 1
            continue
        call = side > 0
        e = rows[i + 1]
        S0 = e.Open
        K = round(S0)
        iv0 = r.VOL / 100 * IV_MULT
        T0 = DTE_CAL / 365
        prem0 = bs(S0, K, T0, iv0, call)
        atr = r.atr14
        stop = S0 - stop_atr * atr if call else S0 + stop_atr * atr
        tgt = S0 + tgt_atr * atr if call else S0 - tgt_atr * atr
        exit_px, how, j = None, "time", i + 1
        for k in range(max_hold):
            j = i + 1 + k
            if j >= len(rows):                 # history ends before the pick does: leave it out
                exit_px = None
                break
            b = rows[j]
            hit_stop = (b.Low <= stop) if call else (b.High >= stop)
            hit_tgt = (b.High >= tgt) if call else (b.Low <= tgt)
            if hit_stop:                       # both in one bar: assume the stop came first
                exit_px, how = stop, "stop"
                break
            if hit_tgt:
                exit_px, how = tgt, "target"
                break
            exit_px = b.Close
        if exit_px is None:
            break
        days_used = (rows[j].Index - e.Index).days + (0.5 if how != "time" else 0.75)
        T1 = max(T0 - days_used / 365, 0.5 / 365)
        iv1 = rows[j].VOL / 100 * IV_MULT
        prem1 = bs(exit_px, K, T1, iv1, call)
        ret = (prem1 - prem0) / prem0 - COST if prem0 > 0.05 else 0.0
        right = (exit_px > S0) if call else (exit_px < S0)
        trades.append({"date": str(e.Index.date()), "side": "call" if call else "put", "how": how,
                       "under_move_pct": (exit_px / S0 - 1) * 100, "right": bool(right), "opt_ret": ret})
        i = j                                  # one position at a time; the exit day's close can signal the next
    return trades


def summarize(trades):
    if not trades:
        return {"n": 0}
    df = pd.DataFrame(trades)
    eq = df["opt_ret"].cumsum()
    dd = (eq - eq.cummax()).min()
    wins = df[df.opt_ret > 0].opt_ret.sum()
    losses = -df[df.opt_ret < 0].opt_ret.sum()
    return {"n": int(len(df)), "calls": int((df.side == "call").sum()), "puts": int((df.side == "put").sum()),
            "dir_hit_pct": round(df.right.mean() * 100, 1),
            "opt_win_pct": round((df.opt_ret > 0).mean() * 100, 1),
            "avg_opt_ret_pct": round(df.opt_ret.mean() * 100, 2),
            "median_opt_ret_pct": round(df.opt_ret.median() * 100, 2),
            "profit_factor": round(wins / losses, 2) if losses > 0 else None,
            "total_units": round(eq.iloc[-1], 2), "max_dd_units": round(dd, 2),
            "targets": int((df.how == "target").sum()), "stops": int((df.how == "stop").sum()),
            "per_year": round(len(df) / max(1, (pd.Timestamp(df.date.iloc[-1]) - pd.Timestamp(df.date.iloc[0])).days / 365.25), 1)}


def intraday_orb(sym):
    """Opening range (first 30 min) breakout, 5-minute bars, last ~60 days: direction of the first break
    vs the price at 15:55. Small sample, info only."""
    try:
        d = yf.download(sym, period="60d", interval="5m", progress=False)
        if isinstance(d.columns, pd.MultiIndex):
            d.columns = d.columns.get_level_values(0)
        d.index = d.index.tz_convert("America/New_York")
    except Exception as e:
        return {"error": str(e)}
    out = []
    for day, g in d.groupby(d.index.date):
        g = g.between_time("09:30", "15:55")
        if len(g) < 70:
            continue
        orh, orl = g.iloc[:6].High.max(), g.iloc[:6].Low.min()
        rest = g.iloc[6:]
        side, px = 0, None
        for t, b in rest.iterrows():
            if t.strftime("%H:%M") > "12:00":
                break
            if b.High > orh:
                side, px = 1, orh
                break
            if b.Low < orl:
                side, px = -1, orl
                break
        if side == 0:
            continue
        end = g.iloc[-1].Close
        out.append(side * (end - px) / px * 100)
    if not out:
        return {"n": 0}
    a = np.array(out)
    return {"n": int(len(a)), "hit_pct": round((a > 0).mean() * 100, 1), "avg_move_pct": round(a.mean(), 3)}


def main():
    res = {"settings": {"cost": COST, "iv_mult": IV_MULT, "dte_cal": DTE_CAL, "max_hold": MAX_HOLD,
                        "stop_atr": STOP_ATR, "target_atr": TGT_ATR, "split": SPLIT}, "daily": {}, "intraday_orb": {}}
    for sym, vs in (("SPY", "^VIX"), ("QQQ", "^VXN")):
        d = indicators(load(sym, vs))
        res["daily"][sym] = {"first": str(d.index[0].date()), "last": str(d.index[-1].date())}
        for plan, (sa, ta, mh) in EXITS.items():
            for name, rule in RULES.items():
                tr = simulate(d, rule, sa, ta, mh)
                tr_in = [t for t in tr if t["date"] < SPLIT]
                tr_out = [t for t in tr if t["date"] >= SPLIT]
                res["daily"][sym][plan + "/" + name] = {"train": summarize(tr_in), "test": summarize(tr_out),
                                                        "last_2y": summarize([t for t in tr if t["date"] >= "2024-12-01"])}
        res["intraday_orb"][sym] = intraday_orb(sym)
    out = sys.argv[1] if len(sys.argv) > 1 else "bt.json"
    with open(out, "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
