// _test_holiday_tick.js — worker pass-335: the minute tick does nothing on an NYSE holiday, and a quote from an earlier
// session pushes no day-bar and logs no call. Drives the real POST /brain/tick with a mocked clock and Yahoo.
//
// Found 11/29/2026: the tick's gate was "weekday, 8 AM-5 PM ET", so on Thanksgiving (Thu 11/26) it ran on Wednesday's
// quotes: every name got a Thursday bar copying Wednesday's OHLC and 82 calls were logged at Wednesday's close (also
// 75 each on 6/19, 7/3 and 9/7/2026).
// Run: node _test_holiday_tick.js   (exits 1 on any failure)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('FAIL: ' + msg); } }

const RealDate = Date;
let NOW = RealDate.UTC(2026, 10, 25, 20, 30);
class FakeDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(NOW); else super(...a); }
  static now() { return NOW; }
}
globalThis.Date = FakeDate;

// Yahoo: daily bars for every weekday trading session up to `LAST` (ET YYYYMMDD), quote time = `QUOTE_TS`.
const CLOSED = new Set([20261126]);
let LAST = 20261125, QUOTE_TS = NOW;
const px0 = {};
function chart(sym, range) {
  if (!px0[sym]) px0[sym] = 50 + (Object.keys(px0).length * 7) % 150;
  const ts = [], o = [], h = [], l = [], c = [], v = [];
  const days = range === '5d' ? 8 : 90;
  let px = px0[sym];
  const lastY = Math.floor(LAST / 10000), lastM = Math.floor(LAST / 100) % 100, lastD = LAST % 100;
  const end = RealDate.UTC(lastY, lastM - 1, lastD, 14, 30);
  const stamps = [];
  for (let t = end; stamps.length < days; t -= 86400000) {
    const d = new RealDate(t), k = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6 || CLOSED.has(k)) continue;
    stamps.unshift(t);
  }
  for (const t of stamps) {
    const op = px, cl = px * (1 + 0.003 * Math.sin(t / 8.64e7));
    ts.push(t / 1000); o.push(op); c.push(cl); h.push(Math.max(op, cl) * 1.004); l.push(Math.min(op, cl) * 0.996); v.push(1e6);
    px = cl;
  }
  return { chart: { result: [{ meta: { regularMarketPrice: c[c.length - 1], regularMarketTime: Math.floor(QUOTE_TS / 1000),
    regularMarketDayHigh: h[h.length - 1], regularMarketDayLow: l[l.length - 1], regularMarketVolume: 1e6, chartPreviousClose: c[0] },
    timestamp: ts, indicators: { quote: [{ open: o, high: h, low: l, close: c, volume: v }] } }] } };
}
globalThis.fetch = async (u) => {
  const m = /\/v8\/finance\/chart\/([^?]+)\?range=(\w+)&interval=1d/.exec(String(u));
  if (!m) return new Response('{}', { status: 404 });
  return new Response(JSON.stringify(chart(decodeURIComponent(m[1]), m[2])), { status: 200 });
};
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-hol-'));
  const wsrc = path.join(__dirname, 'worker', 'src');
  for (const f of fs.readdirSync(wsrc)) if (f.endsWith('.js')) fs.copyFileSync(path.join(wsrc, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
  const W = (await import(pathToFileURL(path.join(tmp, 'index.js')).href)).default;
  const kv = new Map();
  const env = { ADMIN_TOKEN: 'abc123', BRAIN_KV: {
    get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); },
    delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [] }) } };
  const tickAt = async (utcMs) => {
    NOW = utcMs;
    const r = await W.fetch(new Request('https://w.test/brain/tick', { method: 'POST', headers: { Authorization: 'Bearer abc123', 'CF-Connecting-IP': '9.9.9.9' } }), env, { waitUntil: () => {} });
    return r.json();
  };
  const journal = () => JSON.parse(kv.get('journal_v1') || '[]');
  const bars = () => JSON.parse(kv.get('bars_history_v1') || '{}');
  const barDays = () => new Set(Object.values(bars()).flatMap(a => a.map(b => b.dayKey)));

  // 1) Control: Wed 11/25/2026 3:30 PM ET, quotes from today's session -> calls are logged.
  LAST = 20261125; QUOTE_TS = RealDate.UTC(2026, 10, 25, 20, 29);
  const r1 = await tickAt(RealDate.UTC(2026, 10, 25, 20, 30));
  const n1 = journal().filter(e => e.dayKey === 20261125).length;
  ok(!r1.skipped && n1 > 0, 'a normal session logs calls (' + n1 + ', ' + JSON.stringify(r1).slice(0, 120) + ')');

  // 2) Thanksgiving, Thu 11/26/2026 3:30 PM ET: Yahoo still serves Wednesday. The tick must do nothing.
  QUOTE_TS = RealDate.UTC(2026, 10, 25, 21, 0);
  const before = kv.get('journal_v1'), beforeBars = kv.get('bars_history_v1');
  const r2 = await tickAt(RealDate.UTC(2026, 10, 26, 20, 30));
  ok(r2.skipped === 'market-closed', 'Thanksgiving: the tick is skipped (' + JSON.stringify(r2) + ')');
  ok(kv.get('journal_v1') === before && journal().every(e => e.dayKey !== 20261126), 'Thanksgiving: no call is logged');
  ok(kv.get('bars_history_v1') === beforeBars && !barDays().has(20261126), 'Thanksgiving: no day-bar is pushed');
  const r2b = await tickAt(RealDate.UTC(2026, 10, 26, 15, 0));   // 10:00 AM ET as well
  ok(r2b.skipped === 'market-closed', 'Thanksgiving morning: skipped too');

  // 3) An unscheduled closure the calendar does not know: Tue 12/1/2026 3:30 PM ET, Yahoo's quotes are from Mon 11/30.
  LAST = 20261130; QUOTE_TS = RealDate.UTC(2026, 10, 30, 21, 0);
  const r3 = await tickAt(RealDate.UTC(2026, 11, 1, 20, 30));
  ok(!r3.skipped, 'a calendar trading day is not skipped by the gate');
  ok(journal().every(e => e.dayKey !== 20261201), 'stale-session quotes log no call (' + journal().filter(e => e.dayKey === 20261201).length + ')');
  ok(!barDays().has(20261201), 'stale-session quotes push no day-bar');

  // 4) The same Tuesday once the names trade: calls and a bar for 12/1.
  LAST = 20261201; QUOTE_TS = RealDate.UTC(2026, 11, 1, 20, 40);
  await tickAt(RealDate.UTC(2026, 11, 1, 20, 41));
  ok(journal().some(e => e.dayKey === 20261201) && barDays().has(20261201), 'fresh quotes on the same day log calls and push the bar');

  // 5) The scored record leaves closed-day calls out and discloses them (/brain/record closed_day).
  const mk = (dayKey, i, up, correct) => ({ id: 'x' + dayKey + i, ts: 1, sym: 'S' + (i % 30), entryPx: 10, predProb: up ? 0.6 : 0.4,
    dayKey, resolved: { short: 'correct', mid: correct ? 'correct' : 'wrong', long: false } });
  const J = [];
  for (const d of [20261116, 20261117, 20261118, 20261119, 20261120, 20261123, 20261124, 20261125]) for (let i = 0; i < 30; i++) J.push(mk(d, i, i % 2 === 0, i % 3 !== 0));
  for (let i = 0; i < 30; i++) J.push(mk(20261126, i, true, false));   // the holiday copies: all wrong
  kv.set('journal_v1', JSON.stringify(J));
  NOW = RealDate.UTC(2026, 10, 29, 18, 0);
  const rec = await (await W.fetch(new Request('https://w.test/brain/record'), env, { waitUntil: () => {} })).json();
  ok(rec.closed_day && rec.closed_day.n === 30 && rec.closed_day.days['20261126'] && rec.closed_day.days['20261126'].reason === 'Thanksgiving Day',
    'record: the 30 Thanksgiving calls are disclosed by day and reason (' + JSON.stringify(rec.closed_day && rec.closed_day.days) + ')');
  ok(rec.total && rec.total.n === 240, 'record: only the 240 trading-day calls are scored (' + (rec.total && rec.total.n) + ')');
  ok(rec.closed_day.graded === 30 && rec.closed_day.hit_rate === 0 && rec.closed_day.total_if_included.n === 270 && rec.closed_day.total_if_included.hit_rate < rec.total.hit_rate,
    'record: their own hit rate and the total with them in are published (' + JSON.stringify(rec.closed_day.total_if_included) + ')');
  ok(!(rec.by_day && rec.by_day.rows || []).some(r => r.day === '20261126'), 'record by day: no row for the holiday');
  ok(/NYSE holidays/.test(rec.note), 'record note names the rule');
  const lean = await (await W.fetch(new Request('https://w.test/brain/lean'), env, { waitUntil: () => {} })).json();
  ok(lean && lean.echo && !lean.error, 'lean still serves (' + Object.keys(lean || {}).slice(0, 6).join(',') + ')');

  globalThis.Date = RealDate;
  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
  console.log('holiday tick: all checks pass');
})().catch(e => { globalThis.Date = RealDate; console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
