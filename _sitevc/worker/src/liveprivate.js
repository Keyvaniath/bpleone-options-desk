/* Private live prices for the Daily Chart Pick (12/22). NOT switched on until the owner adds three worker secrets.
   Alpaca's free market data (IEX feed) is licensed for the account holder's personal, non-commercial use and may not
   be redistributed, including by display on a website (Alpaca Market Data Master Services Agreement, sections 1, 6(b),
   9(a)). So this route serves only someone who sends the owner's own access key, never the public page, and its
   responses are marked private and never cached at the edge.
   Secrets (set by the owner in Cloudflare, never in code or the repo): ALPACA_KEY_ID, ALPACA_SECRET_KEY, PICK_LIVE_KEY. */
export const LIVE_SYMS = ['SPY', 'QQQ'];

function eq(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// Alpaca snapshot -> the page's quote shape: { SYM: { last, ts, dayHigh, dayLow, open, source } }.
export function fromSnapshots(j) {
  const out = {};
  LIVE_SYMS.forEach(sym => {
    const s = j && j[sym];
    const t = s && s.latestTrade, d = s && s.dailyBar;
    if (!t || !(t.p > 0) || !t.t) return;
    out[sym] = { last: t.p, ts: Date.parse(t.t), dayHigh: d && d.h > 0 ? d.h : null, dayLow: d && d.l > 0 ? d.l : null,
      open: d && d.o > 0 ? d.o : null, source: 'alpaca-iex' };
  });
  return out;
}

export async function livePrivate(request, env, fetcher) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  if (!env.ALPACA_KEY_ID || !env.ALPACA_SECRET_KEY || !env.PICK_LIVE_KEY) {
    return { status: 503, headers, body: { ok: false, why: 'not set up: the owner has not added the Alpaca keys yet' } };
  }
  const auth = request.headers.get('Authorization') || '';
  if (!eq(auth, 'Bearer ' + env.PICK_LIVE_KEY)) return { status: 401, headers, body: { ok: false, why: 'private: wrong or missing access key' } };
  const r = await (fetcher || fetch)('https://data.alpaca.markets/v2/stocks/snapshots?symbols=' + LIVE_SYMS.join(',') + '&feed=iex', {
    headers: { 'APCA-API-KEY-ID': env.ALPACA_KEY_ID, 'APCA-API-SECRET-KEY': env.ALPACA_SECRET_KEY, Accept: 'application/json' }
  });
  if (!r.ok) return { status: 502, headers, body: { ok: false, why: 'Alpaca answered ' + r.status } };
  return { status: 200, headers, body: { ok: true, feed: 'iex', note: 'IEX trades only: real time, but one exchange, so a price can differ a little from the full market.', quotes: fromSnapshots(await r.json()) } };
}
