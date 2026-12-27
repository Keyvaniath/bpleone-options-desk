"""Fetch daily bars for the Chart Tracker, the screener and the Daily Chart Pick (SPY, QQQ, 30 big names) plus VIX and VXN, via yfinance (Yahoo, ~15-min delayed).

Writes {"fetchedAt": ms, "source": "yahoo", "bars": {SYM: [{"d","o","h","l","c"}, ...]}} with about 400 sessions
per name, enough for a 200-day average. No analytics here; all of that lives in _ta_pick.js (node _test_ta_pick.js).
The last bar can be today's unfinished session; _ta_pick.js drops it before 16:15 ET.
Usage: python -I _ta_bars_fetch.py OUT.json
"""
import json, sys, time

SYMS = ["SPY", "QQQ", "^VIX", "^VXN"]
# Screener + watchlist names (12/21), read by _ta_tracker.js. Keep in step with SCREEN there.
SCREEN = ["IWM", "DIA", "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "AVGO", "AMD", "NFLX", "ORCL", "CRM",
          "MU", "PLTR", "COIN", "JPM", "BAC", "GS", "XOM", "CVX", "UNH", "LLY", "COST", "WMT", "HD", "DIS", "BA", "SMH",
          "VST", "BE", "ASML", "SMCI", "MSTR", "HOOD", "SOFI", "TSM", "ARM", "INTC", "UBER", "BABA"]


def main(out):
    import yfinance as yf
    bars = {}
    for s in SYMS + SCREEN:
        try:
            d = yf.Ticker(s).history(period="2y", interval="1d", auto_adjust=False)
        except Exception as e:  # one bad name never stops the others
            print("skip", s, e)
            continue
        rows = []
        for ts, r in d.iterrows():
            try:
                o, h, l, c = float(r["Open"]), float(r["High"]), float(r["Low"]), float(r["Close"])
            except Exception:
                continue
            if c > 0 and h >= l > 0:
                rows.append({"d": ts.strftime("%Y-%m-%d"), "o": round(o, 4), "h": round(h, 4), "l": round(l, 4), "c": round(c, 4)})
        if rows:
            bars[s.replace("^", "")] = rows
            print(s, len(rows), rows[-1]["d"])
    with open(out, "w") as f:
        json.dump({"fetchedAt": int(time.time() * 1000), "source": "yahoo", "bars": bars}, f)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ta-bars.json")
