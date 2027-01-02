// _test_calendar.js — worker pass-335: the NYSE closure calendar (worker/src/calendar.js) and where the Worker uses it.
// Every weekday closure of 2021-2028 must match NYSE's published calendars exactly (no extra, none missing).
// Run: node _test_calendar.js   (exits 1 on any failure)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('FAIL: ' + msg); } }

// NYSE published full-day closures (weekdays). 2021-2025 from NYSE's past calendars; 2026-2028 from the
// ICE release "NYSE Group Announces 2026, 2027 and 2028 Holiday and Early Closings Calendar".
const PUBLISHED = {
  2021: [20210101, 20210118, 20210215, 20210402, 20210531, 20210705, 20210906, 20211125, 20211224],
  2022: [20220117, 20220221, 20220415, 20220530, 20220620, 20220704, 20220905, 20221124, 20221226],
  2023: [20230102, 20230116, 20230220, 20230407, 20230529, 20230619, 20230704, 20230904, 20231123, 20231225],
  2024: [20240101, 20240115, 20240219, 20240329, 20240527, 20240619, 20240704, 20240902, 20241128, 20241225],
  2025: [20250101, 20250109, 20250120, 20250217, 20250418, 20250526, 20250619, 20250704, 20250901, 20251127, 20251225],
  2026: [20260101, 20260119, 20260216, 20260403, 20260525, 20260619, 20260703, 20260907, 20261126, 20261225],
  2027: [20270101, 20270118, 20270215, 20270326, 20270531, 20270618, 20270705, 20270906, 20271125, 20271224],
  2028: [20280117, 20280221, 20280414, 20280529, 20280619, 20280704, 20280904, 20281123, 20281225]
};

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-cal-'));
  fs.copyFileSync(path.join(__dirname, 'worker', 'src', 'calendar.js'), path.join(tmp, 'calendar.mjs'));
  const C = await import(pathToFileURL(path.join(tmp, 'calendar.mjs')).href);

  for (const [yr, want] of Object.entries(PUBLISHED)) {
    const y = +yr, got = [];
    for (let t = Date.UTC(y, 0, 1); new Date(t).getUTCFullYear() === y; t += 86400000) {
      const d = new Date(t), k = y * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
      if (C.isNyseHolidayWeekday(k)) got.push(k);
    }
    ok(JSON.stringify(got) === JSON.stringify(want), y + ': closures ' + got.join(',') + ' vs published ' + want.join(','));
  }
  ok(C.nyseClosedReason(20261126) === 'Thanksgiving Day', 'Thanksgiving 2026 is named');
  ok(C.nyseClosedReason(20261127) === null && C.isNyseTradingDay(20261127), 'the day after Thanksgiving trades (early close)');
  ok(C.nyseClosedReason(20261128) === 'Weekend' && !C.isNyseHolidayWeekday(20261128) && !C.isNyseTradingDay(20261128), 'a Saturday is a weekend, not a holiday');
  ok(C.isNyseTradingDay(20261125) && C.isNyseTradingDay(20261130), 'the sessions either side trade');
  ok(C.nyseClosedReason(20271231) === null, 'New Year 2028 falls on a Saturday: Fri 12/31/2027 trades');
  ok(!C.isNyseTradingDay(0) && !C.isNyseTradingDay(null) && C.nyseClosedReason('x') === null, 'bad keys are not trading days and have no reason');
  ok(JSON.stringify(C.easter(2026)) === '[4,5]' && JSON.stringify(C.easter(2027)) === '[3,28]' && JSON.stringify(C.easter(2028)) === '[4,16]', 'Easter dates');

  // ---------- wiring in the Worker ----------
  const src = fs.readFileSync(path.join(__dirname, 'worker', 'src', 'index.js'), 'utf8');
  const gate = src.slice(src.indexOf('function isMarketLikelyOpen() {'), src.indexOf('function isMarketLikelyOpen() {') + 1400);
  ok(/isNyseTradingDay\(/.test(gate), 'the minute tick gate skips NYSE holidays');
  ok(/q\.session/.test(src.slice(src.indexOf('// Pass 230: update bar history EVERY tick'), src.indexOf('// Resolve: any entry where'))),
    'a quote from an earlier session (an unscheduled closure) pushes no bar and no call');
  for (const fn of ['async function maybeFlowScorecard(env) {', 'async function maybeConfluenceScorecard(env) {', 'async function maybeDailyDigest(env) {']) {
    const body = src.slice(src.indexOf(fn), src.indexOf(fn) + 900);
    ok(/isNyseTradingDay\(/.test(body), fn.replace(/async function |\(env\) \{/g, '') + ' skips NYSE holidays');
  }
  ok(/isNyseHolidayWeekday\(entry\.dayKey\)/.test(src), 'calls made on a closed day are graded but never trained on');
  const bars = fs.readFileSync(path.join(__dirname, 'worker', 'src', 'bars.js'), 'utf8');
  ok(/closedDay/.test(bars) && /reconcileBars\(barsHistory\[sym\], hist, todayKey, true, isNyseHolidayWeekday\)/.test(src), 'the finalizer drops a stored bar for a closed day');
  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
  console.log('calendar: all checks pass');
})().catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
