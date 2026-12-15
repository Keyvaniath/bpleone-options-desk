// node _test_data_health.js - the stale data alert flags a desk file that stopped updating, and never a weekend,
// a holiday or an early close.
const fs = require('fs');
const H = require('./js/data-health.js');
const { loadCalendar, run } = require('./_stale_check.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const cal = loadCalendar(__dirname);
const et = (key, hh, mm) => H.etMs(key, hh * 60 + (mm || 0));
const flowSpec = H.FILES.find(f => f.file === 'data/snap/options-flow.json');
const ivSpec = H.FILES.find(f => f.file === 'data/snap/iv-history.json');
const crushSpec = H.FILES.find(f => f.file === 'data/iv-crush.json');
const st = (spec, at, now) => H.status(spec, at == null ? null : { updatedAt: at, fetchedAt: typeof at === 'number' ? new Date(at).toISOString() : at }, now, cal);

// Time zone helpers
ok(H.etMs(20261215, 570) === Date.parse('2026-12-15T14:30:00Z') && H.etMs(20260701, 570) === Date.parse('2026-07-01T13:30:00Z'), 'ET wall times in winter and summer');
ok(H.etParts(Date.parse('2026-12-16T03:30:00Z')).key === 20261215, 'late evening ET is still the same ET day');

// Market hours
ok(!st(flowSpec, et(20261215, 10, 30), et(20261215, 11)).stale, 'Tue 11:00 AM: 30-minute-old flow is fresh');
ok(st(flowSpec, et(20261215, 9, 50), et(20261215, 11)).stale, 'Tue 11:00 AM: flow last written 9:50 AM is stale');
ok(!st(flowSpec, et(20261214, 16, 5), et(20261215, 9, 45)).stale, 'first hour after the open still accepts the last close');
ok(st(flowSpec, et(20261214, 13), et(20261215, 9, 45)).stale, 'but not data from the middle of the last session');
ok(!st(flowSpec, et(20261215, 16, 10), et(20261215, 20)).stale, 'evening: data from the close is fresh');
// Weekends, holidays, early closes
ok(!st(flowSpec, et(20261218, 16), et(20261219, 12)).stale && !st(flowSpec, et(20261218, 16), et(20261221, 9, 40)).stale, 'Friday close data is fresh all weekend and in Monday\'s first hour');
ok(st(flowSpec, et(20261217, 16), et(20261219, 12)).stale, 'Saturday with Thursday data is stale');
ok(!st(flowSpec, et(20261224, 12, 45), et(20261224, 14)).stale, 'Christmas Eve 1:00 PM early close: 12:45 PM data is fresh at 2 PM');
ok(!st(flowSpec, et(20261224, 12, 45), et(20261225, 12)).stale && !st(flowSpec, et(20261224, 12, 45), et(20261228, 10)).stale, 'Christmas Day and the next Monday morning');
ok(st(flowSpec, et(20261224, 12, 45), et(20261228, 11, 30)).stale, 'Monday 11:30 AM after Christmas wants new data');
// Daily and twice-a-day files forgive one missed run
ok(!st(ivSpec, et(20261215, 15, 57), et(20261216, 16, 30)).stale, 'IV history from yesterday is fresh until today\'s session is done');
ok(st(ivSpec, et(20261215, 15, 57), et(20261216, 17, 30)).stale, 'a whole session without IV history is stale');
ok(!st(crushSpec, et(20261215, 14, 23), et(20261216, 12)).stale, 'IV scanner fetchedAt (an ISO string) is read');
ok(st(crushSpec, et(20261214, 10, 40), et(20261216, 12)).stale, 'IV scanner that missed all of yesterday is stale');
ok(st(flowSpec, null, et(20261215, 11)).stale && st(flowSpec, null, et(20261215, 11)).missing, 'a missing file is stale');

// Page warning lines
ok(H.warning('data/snap/options-flow.json', { updatedAt: et(20261215, 10, 30) }, et(20261215, 11), cal) === null, 'no warning when fresh');
const w = H.warning('data/snap/options-flow.json', { updatedAt: et(20261215, 9, 50) }, et(20261215, 11), cal);
ok(/Options flow data has not updated since Tue, 12\/15, 9:50 AM ET/.test(w) && /about every 15 minutes in market hours/.test(w), 'warning says since when and how often it should update: ' + w);
ok(/missing right now/.test(H.warning('data/iv-crush.json', null, et(20261215, 11), cal)), 'warning for a missing file');
ok(H.warning('data/unknown.json', null, et(20261215, 11), cal) === null, 'unknown files are not judged');

// Whole check
const all = {}; H.FILES.forEach(f => { all[f.file] = { updatedAt: et(20261215, 10, 45), fetchedAt: new Date(et(20261215, 10, 45)).toISOString() }; });
ok(H.check(all, et(20261215, 11), cal).ok === true, 'all fresh: ok');
all['data/snap/quotes.json'] = { updatedAt: et(20261215, 9, 40) };
const c = H.check(all, et(20261215, 11), cal);
ok(c.ok === false && c.files.filter(f => f.stale).map(f => f.label).join() === 'Quotes', 'one stale file fails the check and is named');
ok(typeof run(__dirname, Date.now()).ok === 'boolean', 'the command line check runs on the repo files');
ok(!cal.isTradingDay(20261225) && cal.earlyCloseMin(20261224) === 780, 'the site calendar loads in Node with holidays and early closes');

// Wiring: no new schedule, the 30-minute health run fails on stale data, the snapshot run only warns
const bh = fs.readFileSync(__dirname + '/.github/workflows/brain-health.yml', 'utf8');
ok((bh.match(/- cron:/g) || []).length === 1 && /'13,43 \* \* \* \*'/.test(bh), 'brain health keeps its one schedule');
ok(/if: always\(\)\n\s+run: node _stale_check\.js \./.test(bh), 'brain health runs the check even when the brain step fails');
const sn = fs.readFileSync(__dirname + '/.github/workflows/snapshots.yml', 'utf8');
ok(/node _stale_check\.js \. \|\| echo "::warning/.test(sn), 'snapshot runs only warn');
['options-flow.html', 'big-bets.html', 'earnings-iv-scanner.html', 'options-today.html'].forEach(p => {
  const s = fs.readFileSync(__dirname + '/' + p, 'utf8');
  ok(/js\/data-health\.js\?v=v248/.test(s) && /DataHealth\.banner\(/.test(s) && s.indexOf('js/app.js') < s.indexOf('js/data-health.js'), p + ' shows the stale warning');
});
ok(!/Math\.random/.test(fs.readFileSync(__dirname + '/js/data-health.js', 'utf8')), 'no made-up numbers');
console.log('data health: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
