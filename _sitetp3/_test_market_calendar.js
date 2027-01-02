// _test_market_calendar.js — pass 360: the site's NYSE calendar (window.MarketCalendar in js/app.js) agrees with the
// Worker's (worker/src/calendar.js) on every day of 2021-2028, knows the 1:00 PM early closes, and the nav session
// (detectSession) reads CLOSED on a holiday and closes at 1 PM on an early-close day.
// Before pass 360 the nav said OPEN on Thanksgiving and every weekday holiday, and the scanner / debrief / playbook
// pages counted the next session over weekends only. Run: node _test_market_calendar.js   (exits 1 on any failure)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('FAIL: ' + msg); } }
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

const app = read('js/app.js').replace(/\r\n/g, '\n');
function grab(header) {
  const i = app.indexOf(header);
  if (i < 0) throw new Error('not found: ' + header);
  let depth = 0, j = app.indexOf('{', i);
  for (; j < app.length; j++) { if (app[j] === '{') depth++; else if (app[j] === '}') { depth--; if (depth === 0) break; } }
  return app.slice(i, j + 1);
}
// window.MarketCalendar = (function () { ... })();  and detectSession, run against a settable clock.
const mcSrc = 'window.MarketCalendar = ' + grab('(function () {\n  const SPECIAL') + ')();';
const dsSrc = grab('function detectSession() {');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-mc-'));
  fs.copyFileSync(path.join(__dirname, 'worker', 'src', 'calendar.js'), path.join(tmp, 'calendar.mjs'));
  const C = await import(pathToFileURL(path.join(tmp, 'calendar.mjs')).href);

  const RealDate = Date;
  let NOW = RealDate.UTC(2026, 10, 26, 15, 0);
  class FakeDate extends RealDate { constructor(...a) { if (a.length === 0) super(NOW); else super(...a); } static now() { return NOW; } }
  const window = {};
  const env = new Function('window', 'Date', mcSrc + '\n' + dsSrc + '\nreturn { MC: window.MarketCalendar, detectSession };');
  const { MC, detectSession } = env(Object.assign(window, { MarketCalendar: null }), FakeDate);
  window.MarketCalendar = MC;

  // 1) Same answer as the Worker on every day of 2021-2028.
  let days = 0, diff = [];
  for (let t = RealDate.UTC(2021, 0, 1); t < RealDate.UTC(2029, 0, 1); t += 86400000) {
    const d = new RealDate(t), k = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    days++;
    if (MC.closedReason(k) !== C.nyseClosedReason(k) || MC.isTradingDay(k) !== C.isNyseTradingDay(k)) diff.push(k);
  }
  ok(days > 2900 && !diff.length, 'site and Worker calendars agree on all ' + days + ' days (differ on: ' + diff.slice(0, 5).join(',') + ')');

  // 2) Early closes (1:00 PM ET), NYSE published: 2023-2027, and none on other days.
  const EARLY = [20230703, 20231124, 20240703, 20241129, 20241224, 20250703, 20251128, 20251224, 20261127, 20261224, 20271126];
  const got = [];
  for (let t = RealDate.UTC(2023, 0, 1); t < RealDate.UTC(2028, 0, 1); t += 86400000) {
    const d = new RealDate(t), k = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    if (MC.earlyCloseMin(k) === 780) got.push(k); else if (MC.earlyCloseMin(k) !== null) got.push('bad' + k);
  }
  ok(JSON.stringify(got) === JSON.stringify(EARLY), 'early closes 2023-2027: ' + got.join(',') + ' vs published ' + EARLY.join(','));
  ok(MC.isTradingDate(new RealDate(2026, 10, 27, 12, 0)) && !MC.isTradingDate(new RealDate(2026, 10, 26, 12, 0)), 'Date objects are read by their local (ET) fields');
  const nx = MC.nextTradingDate(new RealDate(2026, 10, 25, 16, 15));
  ok(nx.getDate() === 27 && nx.getMonth() === 10 && nx.getHours() === 16 && nx.getMinutes() === 15, 'the session after Wed 11/25 is Fri 11/27 (time kept)');
  ok(MC.nextTradingDate(new RealDate(2026, 11, 24, 8, 0)).getDate() === 28, 'after Thu 12/24/2026 comes Mon 12/28 (Christmas Friday, weekend)');

  // 3) The nav session on the clock (ET = UTC-5 in November/December).
  const at = (y, mo, d, hEt, mEt) => { NOW = RealDate.UTC(y, mo - 1, d, hEt + 5, mEt); return detectSession(); };
  ok(at(2026, 11, 26, 10, 0) === 'closed' && at(2026, 11, 26, 8, 0) === 'closed' && at(2026, 11, 26, 17, 0) === 'closed', 'Thanksgiving: closed all day (was OPEN 9:30-4)');
  ok(at(2026, 11, 25, 10, 0) === 'open' && at(2026, 11, 25, 16, 30) === 'after-hours' && at(2026, 11, 25, 9, 0) === 'pre-market', 'a normal session: pre-market, open, after-hours');
  ok(at(2026, 11, 27, 12, 59) === 'open' && at(2026, 11, 27, 13, 0) === 'after-hours' && at(2026, 11, 27, 16, 59) === 'after-hours' && at(2026, 11, 27, 17, 0) === 'closed', 'the Friday after: open until 1 PM, after-hours until 5 PM');
  ok(at(2026, 12, 25, 11, 0) === 'closed' && at(2026, 12, 24, 14, 0) === 'after-hours', 'Christmas closed; Christmas Eve closes at 1 PM');

  // 4) Wiring: every weekday-only loop on the pages now asks the calendar.
  const pages = ['after-hours-scanner.html', 'daily-debrief.html', 'earnings-tonight.html', 'pre-market-scanner.html', 'tomorrow-playbook.html'];
  for (const p of pages) {
    const s = read(p);
    const bare = (s.match(/(\w+)\.getDay\(\) === 0 \|\| \1\.getDay\(\) === 6/g) || []).length;
    const guarded = (s.match(/window\.MarketCalendar \? !MarketCalendar\.isTradingDate\(\w+\) : \(\w+\.getDay\(\) === 0 \|\| \w+\.getDay\(\) === 6\)/g) || []).length;
    ok(bare === guarded && guarded > 0, p + ': every weekend-only check also skips holidays (' + guarded + '/' + bare + ')');
  }
  ok(/MarketCalendar\.isTradingDate\(et\)\) return 'closed';/.test(read('after-hours-scanner.html')) && /earlyCloseMin\(et\)\) next\.setHours\(13, 0, 0, 0\)/.test(read('after-hours-scanner.html')), 'after-hours scanner: holiday closed, 1 PM close counted down');
  ok(/MC\.earlyCloseMin\(MC\.etToday\(\)\)/.test(read('js/data-reliability.js')), 'data-reliability RTH knows holidays and early closes');
  ok(/hol \+ ' — markets closed'/.test(read('js/trade-selectivity.js')), 'trade selectivity: a holiday is a closed day');
  ok(/Market CLOSED — ' \+ holiday/.test(read('money-made.html')) && !/Brain captures resume at 9:30 AM ET/.test(read('money-made.html')), 'Brain P&L banner names the holiday and the real capture time');
  ok(/'CLOSED · ' \+ why/.test(app) && /OPEN · closes 1:00 PM/.test(app), 'the market clock names the holiday and the early close');

  fs.rmSync(tmp, { recursive: true, force: true });
  if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
  console.log('market calendar: all checks pass');
})().catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
