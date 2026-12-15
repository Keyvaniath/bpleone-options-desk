"""Fetch raw inputs for the earnings IV crush scanner via yfinance (Yahoo, ~15-min delayed).

Two passes so the run stays short:
  1. For every name in UNIVERSE, read its earnings dates (next one + the last 12).
  2. For names reporting within MAX_DAYS, read ~3 years of daily closes and the option
     strikes nearest the money for the first expiry after the report and one later expiry.
  3. For names that already reported and wait to be graded, read the last month of closes.
Writes {"fetchedAt": ms, "source": "yahoo", "names": [...]}. No analytics here; all of that
lives in _iv_crush.js, which is unit-tested (node _test_iv_crush.js).
Usage: python -I _iv_crush_fetch.py OUT.json
"""
import json, math, sys, time
from datetime import datetime, timedelta, timezone

# Liquid optionable names that report earnings (no ETFs: they have no earnings).
UNIVERSE = [
    "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "AVGO", "AMD", "NFLX",
    "ORCL", "CRM", "ADBE", "INTC", "MU", "QCOM", "TXN", "AMAT", "LRCX", "KLAC",
    "MRVL", "ARM", "SMCI", "DELL", "HPQ", "IBM", "CSCO", "ANET", "PLTR", "SNOW",
    "CRWD", "PANW", "ZS", "NET", "DDOG", "MDB", "SHOP", "UBER", "LYFT", "ABNB",
    "DASH", "COIN", "HOOD", "SOFI", "PYPL", "XYZ", "AFRM", "UPST", "RBLX", "U",
    "ROKU", "SPOT", "PINS", "SNAP", "DIS", "WBD", "CMCSA", "T", "VZ",
    "JPM", "BAC", "WFC", "C", "GS", "MS", "SCHW", "V", "MA", "AXP",
    "WMT", "COST", "TGT", "HD", "LOW", "NKE", "LULU", "SBUX", "MCD", "CMG",
    "KO", "PEP", "PG", "BA", "CAT", "DE", "GE", "F", "GM", "RIVN",
    "XOM", "CVX", "OXY", "UNH", "LLY", "PFE", "MRNA", "JNJ", "ABBV", "CVS",
    "FDX", "UPS", "DAL", "UAL", "CCL", "MARA", "RIOT", "MSTR", "AI", "PATH",
    "SOUN", "IONQ", "CVNA", "CHWY", "GME", "AMC", "BBY", "DG", "DLTR", "ADSK",
    "INTU", "NOW", "WDAY", "TEAM", "OKTA", "TWLO", "DOCU", "ZM", "ACN", "FIVE",
]
MAX_DAYS = 14          # report window the scanner covers
PAST_LIMIT = 12        # earnings rows to request (past + future)
STRIKES_EACH_SIDE = 3  # strikes kept on each side of spot per expiry
BUDGET_SEC = 600
HISTORY = "data/iv-crush-history.json"  # pending + graded reads, written by _iv_crush.js


def num(x):
    try:
        f = float(x)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def earnings_rows(tk):
    """[{date: 'YYYY-MM-DD', hour: 'HH:MM' or None}] from get_earnings_dates, newest first."""
    out = []
    try:
        df = tk.get_earnings_dates(limit=PAST_LIMIT)
    except Exception as err:
        print(f"  earnings dates failed: {err}")
        df = None
    if df is not None and len(df):
        for ts in df.index:
            try:
                ts = ts.tz_convert("America/New_York") if ts.tzinfo else ts
                out.append({"date": ts.strftime("%Y-%m-%d"), "hour": ts.strftime("%H:%M")})
            except Exception:
                continue
    if not any(r["date"] >= datetime.now(timezone.utc).strftime("%Y-%m-%d") for r in out):
        # fallback: the quote page calendar (date only, no time of day)
        try:
            cal = tk.calendar or {}
            for d in (cal.get("Earnings Date") or []):
                out.append({"date": d.strftime("%Y-%m-%d"), "hour": None})
        except Exception as err:
            print(f"  calendar failed: {err}")
    seen, uniq = set(), []
    for r in sorted(out, key=lambda r: r["date"], reverse=True):
        if r["date"] not in seen:
            seen.add(r["date"])
            uniq.append(r)
    return uniq


def strikes_near(df, spot):
    rows = []
    for r in df.itertuples(index=False):
        rows.append({"strike": num(r.strike), "bid": num(r.bid), "ask": num(r.ask),
                     "last": num(r.lastPrice), "iv": num(r.impliedVolatility),
                     "oi": num(r.openInterest) or 0, "volume": num(r.volume) or 0})
    rows = [r for r in rows if r["strike"]]
    rows.sort(key=lambda r: abs(r["strike"] - spot))
    return sorted(rows[: STRIKES_EACH_SIDE * 2], key=lambda r: r["strike"])


def main(out):
    import yfinance as yf  # imported here so the file can be read without it
    t0 = time.time()
    today = datetime.now(timezone.utc).date()
    horizon = (today + timedelta(days=MAX_DAYS)).strftime("%Y-%m-%d")
    names, checked = [], 0
    for sym in UNIVERSE:
        if time.time() - t0 > BUDGET_SEC:
            print(f"[iv-crush] time budget used, stopping before {sym}")
            break
        checked += 1
        try:
            tk = yf.Ticker(sym)
            er = earnings_rows(tk)
            upcoming = [r for r in er if today.strftime("%Y-%m-%d") <= r["date"] <= horizon]
            if not upcoming:
                continue
            nxt = min(upcoming, key=lambda r: r["date"])
            past = [r for r in er if r["date"] < today.strftime("%Y-%m-%d")][:8]
            hist = tk.history(period="3y", interval="1d", auto_adjust=False)
            closes = [{"d": ix.strftime("%Y-%m-%d"), "c": num(c)} for ix, c in zip(hist.index, hist["Close"]) if num(c)]
            spot = closes[-1]["c"] if closes else None
            exps = list(tk.options or [])
            # first expiry that covers the reaction: the report day itself for a before-open report,
            # otherwise the next day (after the close, or time not given)
            h = nxt.get("hour") or ""
            bmo = bool(h) and h != "00:00" and h < "09:30"
            rdate = datetime.strptime(nxt["date"], "%Y-%m-%d").date()
            after = (rdate if bmo else rdate + timedelta(days=1)).strftime("%Y-%m-%d")
            front = next((e for e in exps if e >= after), None)
            back = None
            if front:
                fdt = datetime.strptime(front, "%Y-%m-%d").date()
                back = next((e for e in exps if datetime.strptime(e, "%Y-%m-%d").date() >= fdt + timedelta(days=20)), None)
            chains = []
            for e in [x for x in (front, back) if x]:
                try:
                    ch = tk.option_chain(e)
                except Exception as err:
                    print(f"  {sym} {e}: {err}")
                    continue
                und = ch.underlying if isinstance(ch.underlying, dict) else {}
                spot = num(und.get("regularMarketPrice")) or spot
                chains.append({"exp": e, "calls": strikes_near(ch.calls, spot), "puts": strikes_near(ch.puts, spot)})
                time.sleep(0.1)
            names.append({"sym": sym, "spot": spot, "next": nxt, "past": past, "closes": closes, "chains": chains})
            print(f"[iv-crush] {sym}: reports {nxt['date']} {nxt['hour']}, {len(past)} past, {len(chains)} expiries")
        except Exception as err:
            print(f"[iv-crush] {sym}: {err}")
        time.sleep(0.05)
    # Closes for names that already reported and still wait to be graded (see _iv_crush.js updateHistory)
    grading = []
    try:
        with open(HISTORY) as f:
            pending = json.load(f).get("pending") or []
    except Exception:
        pending = []
    today_s = today.strftime("%Y-%m-%d")
    for sym in sorted({p["sym"] for p in pending if p.get("date", "9") < today_s}):
        try:
            hist = yf.Ticker(sym).history(period="1mo", interval="1d", auto_adjust=False)
            grading.append({"sym": sym, "closes": [{"d": ix.strftime("%Y-%m-%d"), "c": num(c)} for ix, c in zip(hist.index, hist["Close"]) if num(c)]})
            print(f"[iv-crush] grading closes for {sym}")
        except Exception as err:
            print(f"[iv-crush] grading {sym}: {err}")
    with open(out, "w") as f:
        json.dump({"fetchedAt": int(time.time() * 1000), "source": "yahoo", "checked": checked,
                   "universe": len(UNIVERSE), "windowDays": MAX_DAYS, "names": names, "grading": grading}, f)
    print(f"[iv-crush] {len(names)} reporting of {checked} checked in {time.time() - t0:.0f}s -> {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/iv-crush-raw.json")
