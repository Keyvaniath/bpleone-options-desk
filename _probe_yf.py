import yfinance as yf, time
t=yf.Ticker("SPY")
ex=t.options
print("expiries", len(ex), ex[:3])
ch=t.option_chain(ex[0])
print("calls", len(ch.calls), "puts", len(ch.puts))
print(ch.calls[["contractSymbol","strike","bid","ask","volume","openInterest","impliedVolatility"]].head(3).to_string())
print("underlying", {k: ch.underlying.get(k) for k in ("regularMarketPrice","symbol")} if isinstance(ch.underlying, dict) else ch.underlying)
