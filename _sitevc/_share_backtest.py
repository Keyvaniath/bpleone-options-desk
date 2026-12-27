"""Back-test for the share rule on the Pick page (weak close, shares only). Writes data/share-pick-backtest.json.

Rule: close position = (close - low) / (high - low). Under 0.2 at a close: buy shares at the next open.
Hold until a close over 0.8, then sell at the next open. No stop, one position per name, 0.02% cost per round trip.
Dividends are included on both sides (Adj Close); idle cash earns nothing. The live paper record is separate and is
never filled from here.
Usage: python -I _share_backtest.py [csv_dir]   CSV files SPY.csv, QQQ.csv with date,O,H,L,C,A; without csv_dir it uses yfinance.
"""
import json, sys
import numpy as np
import pandas as pd

BUY, SELL, COST, START, SPLIT = 0.2, 0.8, 0.0002, "2004-10-18", "2019-01-01"


def load(sym, folder):
    if folder:
        return pd.read_csv(folder.rstrip("/") + "/" + sym + ".csv", index_col=0, parse_dates=True)[list("OHLCA")].dropna()
    import yfinance as yf
    d = yf.Ticker(sym).history(period="max", interval="1d", auto_adjust=False)
    d.index = d.index.tz_localize(None).normalize()
    return d.rename(columns={"Open": "O", "High": "H", "Low": "L", "Close": "C", "Adj Close": "A"})[list("OHLCA")].dropna()


def trades(d):
    O, pos = d.O.values, ((d.C - d.L) / (d.H - d.L)).where(d.H > d.L, 0.5).values
    out, t, n = [], d.index.searchsorted(pd.Timestamp(START)), len(d)
    while t < n - 1:
        if pos[t] >= BUY:
            t += 1
            continue
        j = t + 1
        while j < n and pos[j] <= SELL:
            j += 1
        if j + 1 >= n:                         # still open when the history ends
            break
        out.append((t + 1, j + 1, O[j + 1] / O[t + 1] - 1 - COST))
        t = j
    return out


def stats(d, tr, a, b):
    m = (d.index >= a) & (d.index < b)
    tot = (d.A / d.A.shift() - 1).fillna(0).values
    day = (d.C / d.O - 1).values
    night = (1 + tot) / (1 + day) - 1
    on, inn, cost = (np.zeros(len(d)) for _ in range(3))
    for i, j, _ in tr:
        inn[i:j] = 1
        on[i + 1:j + 1] = 1
        cost[i] += COST / 2
        cost[j] += COST / 2
    r = ((1 + on * night) * (1 + inn * day) * (1 - cost) - 1)[m]

    def curve(x):
        e = np.cumprod(1 + x)
        return {"per_year": round((e[-1] ** (252 / len(x)) - 1) * 100, 1),
                "worst_drop": round((e / np.maximum(np.maximum.accumulate(e), 1) - 1).min() * 100, 1),
                "grew_10k_to": int(round(10000 * e[-1], -2))}
    mine = [(x, d.index[i], d.index[j]) for i, j, x in tr if a <= d.index[i] < b]
    x = np.array([q[0] for q in mine])
    w = min(mine)
    return {"trades": len(x), "win_pct": round((x > 0).mean() * 100, 1), "avg_pct": round(x.mean() * 100, 2),
            "worst_trade": {"pct": round(w[0] * 100, 1), "bought": str(w[1].date()), "sold": str(w[2].date())},
            "in_market_pct": int(round((on[m].mean() + inn[m].mean()) * 50)), "rule": curve(r), "hold": curve(tot[m])}


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else None
    out = {"rule": {"buyUnder": BUY, "sellOver": SELL, "costPct": COST * 100}, "names": {}}
    for sym in ("SPY", "QQQ"):
        d = load(sym, folder)
        tr = trades(d)
        end = d.index[-1] + pd.Timedelta(days=1)
        s, k = pd.Timestamp(START), pd.Timestamp(SPLIT)
        out["names"][sym] = {"first": START, "last": str(d.index[-1].date()), "avg_days_held": round(float(np.mean([j - i for i, j, _ in tr])), 1),
                             "all": stats(d, tr, s, end), "early": stats(d, tr, s, k), "since2019": stats(d, tr, k, end)}
    # From the write-up's option test (Dec 21, 2026): the same signal through a one-week call, 3 days at most, less 3%.
    out["optionTest"] = {"SPY": {"avg_pct": -1.8, "lo": -8.5, "hi": 4.9, "n": 284}, "QQQ": {"avg_pct": 2.9, "lo": -5.1, "hi": 10.7, "n": 284}}
    with open("data/share-pick-backtest.json", "w") as f:
        json.dump(out, f, indent=1)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
