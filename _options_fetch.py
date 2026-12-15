"""Fetch ~15-min delayed option chains for the flow basket via yfinance (Yahoo).

Called by the snapshot chain before `node _options_snapshot.js --from FILE`.
Writes {"fetchedAt": ms, "source": "yahoo", "chains": [{sym, spot, contracts:[...]}]}.
Only fetches; all analytics live in _options_snapshot.js (unit-tested).
Usage: python -I _options_fetch.py OUT.json
"""
import json, math, sys, time

BASKET = ["SPY", "QQQ", "IWM", "NVDA", "TSLA", "AAPL", "META", "AMZN", "AMD",
          "MSFT", "GOOGL", "PLTR", "COIN", "NFLX", "AVGO"]
MAX_DTE = 60
MAX_EXPIRIES = 10
BUDGET_SEC = 360  # stay well inside the 15-minute chain


def num(x):
    try:
        f = float(x)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def main(out):
    import yfinance as yf  # imported here so the file can be read without it
    t0 = time.time()
    now = time.time()
    chains = []
    for sym in BASKET:
        if time.time() - t0 > BUDGET_SEC:
            print(f"[options-fetch] time budget used, stopping before {sym}")
            break
        try:
            tk = yf.Ticker(sym)
            exps = list(tk.options or [])
            def days(e):
                return (time.mktime(time.strptime(e, "%Y-%m-%d")) - now) / 86400 + 1
            near = [e for e in exps if days(e) <= MAX_DTE]
            pick = near[:MAX_EXPIRIES]
            if near:
                e30 = min(near, key=lambda e: abs(days(e) - 30))
                if e30 not in pick:
                    pick.append(e30)
            spot, contracts = None, []
            for e in pick:
                try:
                    ch = tk.option_chain(e)
                except Exception as err:  # one bad expiry should not drop the name
                    print(f"[options-fetch] {sym} {e}: {err}")
                    continue
                und = ch.underlying if isinstance(ch.underlying, dict) else {}
                spot = spot or num(und.get("regularMarketPrice"))
                for df, typ in ((ch.calls, "C"), (ch.puts, "P")):
                    for r in df.itertuples(index=False):
                        contracts.append({
                            "occ": r.contractSymbol, "type": typ, "strike": num(r.strike), "exp": e,
                            "bid": num(r.bid), "ask": num(r.ask), "last": num(r.lastPrice),
                            "iv": num(r.impliedVolatility),
                            "oi": num(r.openInterest) or 0, "volume": num(r.volume) or 0,
                        })
                time.sleep(0.1)
            if spot and contracts:
                chains.append({"sym": sym, "spot": spot, "contracts": contracts, "source": "yahoo"})
                print(f"[options-fetch] {sym}: {len(contracts)} contracts, {len(pick)} expiries, spot {spot}")
            else:
                print(f"[options-fetch] {sym}: no chain")
        except Exception as err:
            print(f"[options-fetch] {sym}: {err}")
    with open(out, "w") as f:
        json.dump({"fetchedAt": int(time.time() * 1000), "source": "yahoo", "chains": chains}, f)
    print(f"[options-fetch] {len(chains)} names in {time.time() - t0:.0f}s -> {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/chains.json")
