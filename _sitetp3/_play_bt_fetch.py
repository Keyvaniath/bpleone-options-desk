import json, sys, yfinance as yf
SYMS = ["IWM","DIA","AAPL","MSFT","NVDA","AMZN","GOOGL","META","TSLA","AVGO","AMD","NFLX","ORCL","CRM","MU","PLTR","COIN","JPM","BAC","GS","XOM","CVX","UNH","LLY","COST","WMT","HD","DIS","BA","SMH","VST","BE","ASML","SMCI","MSTR","HOOD","SOFI","TSM","ARM","INTC","UBER","BABA","SPY","QQQ"]
out = {}
for s in SYMS:
    try:
        d = yf.Ticker(s).history(period="max", interval="1d", auto_adjust=True)
    except Exception as e:
        print("skip", s, e); continue
    rows = []
    for ts, r in d.iterrows():
        try: o, h, l, c = float(r["Open"]), float(r["High"]), float(r["Low"]), float(r["Close"])
        except Exception: continue
        if c > 0 and h >= l > 0 and o > 0: rows.append({"d": ts.strftime("%Y-%m-%d"), "o": o, "h": h, "l": l, "c": c})
    rows = [x for x in rows if x["d"] >= "2004-01-01"]
    out[s] = rows; print(s, len(rows), rows[0]["d"] if rows else "")
json.dump(out, open(sys.argv[1], "w"))
