// _test_quotes_missing.js — worker pass-336: GET /brain/quotes fetches a requested symbol it has no quote for on
// EVERY request, not only on the one in four that takes the refresh.
//
// Found 11/29/2026 on the live site: Macro's Treasury yields (IRX/FVX/TNX/TYX) and country funds sat on a dash. The
// route is stale-while-revalidate: while its cache is 1-15 minutes old only ~25% of requests refresh, and the other
// 75% fetched NOTHING, including names with no cached quote at all (there is nothing stale to serve for those).
// Drives the real handler with a stubbed KV and Yahoo. Run: node _test_quotes_missing.js   (exits 1 on any failure)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('FAIL: ' + msg); } }

const RealDate = Date;
let NOW = RealDate.UTC(2026, 10, 30, 16, 0);   // Mon 11/30/2026, 11:00 AM ET
class FakeDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(NOW); else super(...a); }
  static now() { return NOW; }
}
globalThis.Date = FakeDate;

const asked = [];
const PX = { SPY: 730, '^TNX': 4.9, '^IRX': 4.1, EWH: 21.5, QQQ: 650 };
globalThis.fetch = async (u) => {
  const m = /\/v8\/finance\/chart\/([^?]+)\?range=(\w+)&interval=1d/.exec(String(u));
  if (!m) return new Response('{}', { status: 404 });
  const sym = decodeURIComponent(m[1]);
  asked.push(sym);
  const px = PX[sym];
  if (!px) return new Response(JSON.stringify({ chart: { result: null, error: { code: 'Not Found' } } }), { status: 404 });
  const t0 = Math.floor(NOW / 1000);
  const ts = [t0 - 4 * 86400, t0 - 3 * 86400, t0 - 86400, t0 - 5400];
  const c = [px * 0.98, px * 0.99, px * 0.995, px];
  return new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: px, regularMarketTime: t0 - 900, regularMarketDayHigh: px * 1.01, regularMarketDayLow: px * 0.99, regularMarketVolume: 1e6, chartPreviousClose: c[0] },
    timestamp: ts, indicators: { quote: [{ open: c, high: c.map(x => x * 1.01), low: c.map(x => x * 0.99), close: c, volume: [1e6, 1e6, 1e6, 5e5] }] } }] } }), { status: 200 });
};
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-quotes-'));
  const wsrc = path.join(__dirname, 'worker', 'src');
  for (const f of fs.readdirSync(wsrc)) if (f.endsWith('.js')) fs.copyFileSync(path.join(wsrc, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
  const kv = new Map();
  let puts = 0;
  const env = { BRAIN_KV: {
    get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); if (k === 'live_quotes_cache_v1') puts++; },
    delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [] }) } };
  const W = (await import(pathToFileURL(path.join(tmp, 'index.js')).href)).default;
  let ipN = 0;
  const get = async syms => {
    asked.length = 0;
    const r = await W.fetch(new Request('https://w.test/brain/quotes?syms=' + syms, { headers: { 'CF-Connecting-IP': '10.0.0.' + (++ipN % 250) } }), env, { waitUntil: () => {} });
    return { status: r.status, body: await r.json() };
  };
  const cacheStamp = () => JSON.parse(kv.get('live_quotes_cache_v1')).updatedAt;
  const realRandom = Math.random;

  // A cache written 5 minutes ago that holds only SPY: "stale but recent".
  const fiveMinAgo = NOW - 5 * 60000;
  kv.set('live_quotes_cache_v1', JSON.stringify({ updatedAt: fiveMinAgo, quotes: { SPY: { last: 729, prevClose: 720, changePct: 1.25, volume: 1, dayHigh: 730, dayLow: 719, ts: fiveMinAgo } } }));

  // 1) The request that does NOT take the refresh (3 in 4) still fetches the names it has nothing for.
  Math.random = () => 0.9;
  const r1 = await get('SPY,TNX,IRX,EWH');
  ok(r1.status === 200 && r1.body.quotes.TNX && r1.body.quotes.TNX.last === 4.9 && r1.body.quotes.IRX && r1.body.quotes.EWH, 'uncached names are priced on a non-refresh request (TNX ' + JSON.stringify(r1.body.quotes.TNX && r1.body.quotes.TNX.last) + ')');
  ok(asked.includes('^TNX') && asked.includes('^IRX') && asked.includes('EWH') && !asked.includes('SPY'), 'only the missing names went to Yahoo (' + asked.join(',') + '); the cached SPY was served as is');
  ok(r1.body.quotes.SPY.last === 729, 'the stale-but-recent SPY quote is still served, untouched');
  ok(cacheStamp() === fiveMinAgo, 'filling in missing names does not restamp the cache (the older quotes are still 5 min old)');

  // 2) They are cached: the next request asks Yahoo for nothing.
  const r2 = await get('SPY,TNX,IRX,EWH');
  ok(asked.length === 0 && r2.body.quotes.TNX.last === 4.9, 'second request: no Yahoo call, served from the cache');

  // 3) A symbol Yahoo cannot price is asked once, then left alone for 5 minutes, and never costs a KV write.
  const putsBefore = puts;
  const r3 = await get('SPY,ZZZZQ');
  ok(asked.join(',') === 'ZZZZQ' && !r3.body.quotes.ZZZZQ, 'an unknown ticker is tried once and returned absent');
  const r4 = await get('SPY,ZZZZQ');
  ok(asked.length === 0, 'and not tried again on the next request');
  ok(puts === putsBefore, 'a failed lookup writes nothing to KV');
  NOW += 6 * 60000;
  await get('SPY,ZZZZQ');
  ok(asked.includes('ZZZZQ'), 'after 5 minutes it is tried again');
  NOW -= 6 * 60000;

  // 4) The request that DOES take the refresh re-prices everything, stalest first, and restamps the cache.
  Math.random = () => 0.1;
  const r5 = await get('SPY,TNX,QQQ');
  ok(asked.includes('SPY') && asked.includes('^TNX') && asked.includes('QQQ') && r5.body.quotes.SPY.last === 730, 'a refresh re-prices cached and missing names together (SPY now ' + r5.body.quotes.SPY.last + ')');
  ok(cacheStamp() === NOW, 'and restamps the cache');

  // 5) An empty cache (first visitor after a quiet spell): everything is fetched and the clock starts now.
  kv.delete('live_quotes_cache_v1');
  Math.random = () => 0.9;
  const r6 = await get('SPY,TNX');
  ok(r6.body.quotes.SPY && r6.body.quotes.TNX && cacheStamp() === NOW, 'an empty cache fills on the first request');

  Math.random = realRandom;
  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
  console.log('quotes missing-symbol fetch: all checks pass');
})().catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
