"""Fetch ~15-min delayed option chains for the flow basket via yfinance (Yahoo).

Called by the snapshot chain before `node _options_snapshot.js --from FILE`.
Writes {"fetchedAt": ms, "source": "yahoo", "chains": [{sym, spot, contracts:[...]}]}.
Open interest comes from Nasdaq's free chain where it has the contract (Yahoo's
OI can lag a session); Yahoo's value stays otherwise. Only fetches; all analytics live in _options_snapshot.js (unit-tested).
Usage: python -I _options_fetch.py OUT.json
"""
import json, math, re, sys, time, urllib.request

BASKET = ["SPY", "QQQ", "IWM", "NVDA", "TSLA", "AAPL", "META", "AMZN", "AMD",
          "MSFT", "GOOGL", "PLTR", "COIN", "NFLX", "AVGO",
          "MU", "VST", "BE", "ASML",
          "SMCI", "MSTR", "HOOD", "SOFI", "ORCL", "TSM", "ARM", "INTC", "JPM", "UBER", "BABA",
          "DIA", "SMH", "CRM", "BAC", "GS", "XOM", "CVX", "UNH", "LLY", "COST", "WMT", "HD", "DIS", "BA"]
# 12/21: the last 14 are the Chart Screener names that had no chain. They take fewer expiries (the front weeks
# plus the one nearest 30 days) to keep the run's Yahoo requests modest.
SCREENER_ADDED = {"DIA", "SMH", "CRM", "BAC", "GS", "XOM", "CVX", "UNH", "LLY", "COST", "WMT", "HD", "DIS", "BA"}
MAX_DTE = 60
MAX_EXPIRIES = 10
MAX_EXPIRIES_ADDED = 6
BUDGET_SEC = 360  # stay well inside the 15-minute chain
# 12/21: Nasdaq's chain stopped answering the runners and every call waited out its timeout (20 s a name), which
# used the whole time budget after 17 names. Shorter timeout, and two misses in a row skip Nasdaq for the run.
NASDAQ_TIMEOUT = 8
NASDAQ_MAX_MISSES = 2
EARNINGS_FILE = "data/iv-crush.json"  # the earnings scanner's list (iv-crush.yml)
MAX_EARNINGS_EXTRA = 8   # names reporting soon that are not in BASKET, fetched after it
EARNINGS_MAX_DAYS = 10


def num(x):
    try:
        f = float(x)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


ETFS = {"SPY", "QQQ", "IWM", "DIA", "SMH"}
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
OCC_TAIL = re.compile(r"(\d{6})([cp])(\d{8})$")


def parse_nasdaq_oi(rows):
    """Nasdaq option-chain rows -> {(exp 'YYYY-MM-DD', 'C'|'P', strike): open interest}.

    Each strike row carries both sides (c_Openinterest, p_Openinterest); the expiry
    and strike come from the OCC tail of drillDownURL (e.g. spy---261216c00690000).
    Rows with "--" open interest are skipped so Yahoo's value stays.
    """
    out = {}
    for r in rows or []:
        m = OCC_TAIL.search((r.get("drillDownURL") or "").lower())
        if not m:
            continue
        ymd, _, k = m.groups()
        exp = "20%s-%s-%s" % (ymd[:2], ymd[2:4], ymd[4:])
        strike = int(k) / 1000
        for side, key in (("C", "c_Openinterest"), ("P", "p_Openinterest")):
            v = num(str(r.get(key) or "").replace(",", ""))
            if v is not None:
                out[(exp, side, strike)] = v
    return out


def nasdaq_oi(sym, first_exp, last_exp):
    """Open interest by contract from Nasdaq's free chain (second source; Yahoo's OI can lag a day)."""
    url = ("https://api.nasdaq.com/api/quote/%s/option-chain?assetclass=%s&limit=6000&fromdate=%s&todate=%s"
           "&excode=oprac&callput=callput&money=all&type=all") % (sym, "etf" if sym in ETFS else "stocks", first_exp, last_exp)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=NASDAQ_TIMEOUT) as r:
        j = json.load(r)
    return parse_nasdaq_oi((((j or {}).get("data") or {}).get("table") or {}).get("rows"))


def overlay_oi(contracts, oi_map):
    """Use Nasdaq's open interest where it has the contract; returns how many were replaced."""
    hit = 0
    for c in contracts:
        v = oi_map.get((c["exp"], c["type"], c["strike"]))
        if v is not None:
            c["oiYahoo"] = c["oi"]
            c["oi"] = v
            hit += 1
    return hit


def earnings_names(rows, basket=BASKET, limit=MAX_EARNINGS_EXTRA, max_days=EARNINGS_MAX_DAYS):
    """Names from the earnings scanner that report within max_days and are not already in the basket.

    Soonest first, at most `limit`. Their chains feed only data/snap/earnings-flow.json
    (_earnings_flow.js); the main flow snapshot stays on the basket.
    """
    seen, out = set(basket), []
    ok = [r for r in rows or [] if isinstance(r, dict) and r.get("sym") and isinstance(r.get("days"), (int, float))
          and 0 <= r["days"] <= max_days]
    for r in sorted(ok, key=lambda r: (r["days"], r["sym"])):
        sym = str(r["sym"]).upper()
        if sym in seen or not re.fullmatch(r"[A-Z][A-Z.\-]{0,9}", sym):
            continue
        seen.add(sym)
        out.append(sym)
        if len(out) >= limit:
            break
    return out


def read_earnings_names(path=EARNINGS_FILE):
    try:
        with open(path) as f:
            return earnings_names((json.load(f) or {}).get("rows"))
    except Exception as err:  # no scanner file: basket only
        print(f"[options-fetch] earnings list skipped ({err})")
        return []


class NasdaqGate:
    """Stops asking Nasdaq for open interest after NASDAQ_MAX_MISSES failures in a row (it times out when it blocks us)."""
    def __init__(self, max_misses=NASDAQ_MAX_MISSES):
        self.max_misses, self.misses = max_misses, 0

    @property
    def open(self):
        return self.misses < self.max_misses

    def hit(self):
        self.misses = 0

    def miss(self):
        self.misses += 1


def expiry_cap(sym):
    return MAX_EXPIRIES_ADDED if sym in SCREENER_ADDED else MAX_EXPIRIES


def main(out):
    import yfinance as yf  # imported here so the file can be read without it
    t0 = time.time()
    now = time.time()
    chains = []
    gate = NasdaqGate()
    extra = read_earnings_names()
    if extra:
        print(f"[options-fetch] earnings names added: {' '.join(extra)}")
    for sym in BASKET + extra:
        if time.time() - t0 > BUDGET_SEC:
            print(f"[options-fetch] time budget used, stopping before {sym}")
            break
        try:
            tk = yf.Ticker(sym)
            exps = list(tk.options or [])
            def days(e):
                return (time.mktime(time.strptime(e, "%Y-%m-%d")) - now) / 86400 + 1
            near = [e for e in exps if days(e) <= MAX_DTE]
            pick = near[:expiry_cap(sym)]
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
            oi_src = "yahoo"
            if spot and contracts:
                if gate.open:
                    try:
                        hit = overlay_oi(contracts, nasdaq_oi(sym, min(pick), max(pick)))
                        gate.hit()
                        if hit >= len(contracts) * 0.5:
                            oi_src = "nasdaq"
                        print(f"[options-fetch] {sym}: Nasdaq open interest for {hit}/{len(contracts)} contracts")
                    except Exception as err:  # Yahoo's OI stays if Nasdaq is down
                        gate.miss()
                        print(f"[options-fetch] {sym}: Nasdaq OI skipped ({err})"
                              + ("" if gate.open else "; skipping Nasdaq for the rest of this run"))
                chains.append({"sym": sym, "spot": spot, "contracts": contracts, "source": "yahoo", "oiSource": oi_src,
                               "earningsOnly": sym not in BASKET})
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
