// _test_weekly_onepager.js: weekly one-pager builder. Run: node _test_weekly_onepager.js (exits 1 on any failure)
const W = require('./_weekly_onepager.js');
let fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('FAIL: ' + m); } }
const NOW = '2026-12-21T16:30:00Z'; // Monday 11:30 AM ET

const edgestat = { week: { label: 'Dec 14 to Dec 20, 2026' },
  week_total: { n_settled: 10, wins: 6, losses: 4, net_units: 1.234, roi_pct: 12.3, n_clv: 4, beat_close_pct: 75, avg_clv_pts: 0.5, n_clv_early_close: 2 },
  week_by_sport: { NHL: { n_settled: 10, wins: 6, losses: 4, net_units: 1.234, roi_pct: 12.3 }, NBA: { n_settled: 0, wins: 0, losses: 0 } },
  all_time_total: { n_settled: 100, wins: 50, losses: 50, net_units: -5, roi_pct: -5, n_clv: 0 } };
const econ = [
  { title: 'CPI m/m', country: 'USD', date: '2026-12-22T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.2%' },
  { title: 'GDP', country: 'EUR', date: '2026-12-22T05:00:00-05:00', impact: 'High' },
  { title: 'Jobless Claims', country: 'USD', date: '2026-12-24T08:30:00-05:00', impact: 'Medium' },
  { title: 'Old', country: 'USD', date: '2026-12-14T08:30:00-05:00', impact: 'High' },
];
const iv = { universe: 129, rows: [
  { sym: 'AAA', date: '2026-12-23', timing: 'amc', impliedPct: 6.04, medianMove: 4, readLabel: 'Priced above its history' },
  { sym: 'BBB', date: '2026-12-22', timing: 'bmo', impliedPct: null, medianMove: 3 },
  { sym: 'OLD', date: '2026-12-18', timing: 'amc', impliedPct: 5 },
  { sym: 'FAR', date: '2027-01-10', timing: 'amc', impliedPct: 5 },
] };
const congress = { alerts: [
  { name: 'Hon. A B', state: 'CA12', detectedAt: '2026-12-19T15:00:00Z', trades: [{ type: 'P', ticker: 'NVDA' }, { type: 'S', ticker: 'MSFT' }] },
  { name: 'Hon. C D', state: 'TX01', detectedAt: '2026-12-01T15:00:00Z', trades: [] },
] };
const sec = { filings: [{ sym: 'MU', form: '8-K', filed: '2026-12-17', label: 'Earnings results' }, { sym: 'VST', form: '10-Q', filed: '2026-11-01', label: 'Quarterly report' }] };

const o = W.build({ edgestat, econ, iv, ivHistory: { track: { all: { n: 8, insidePct: 62.5 } } }, congress, sec }, NOW);
const sec_ = k => o.sections.find(s => s.key === k);
ok(o.md.startsWith('**Weekly one-pager, Mon, Dec 21**'), 'title uses the ET date (got ' + o.md.split('\n')[0] + ')');
ok(sec_('edgestat').lines[0] === 'Week of Dec 14 to Dec 20, 2026: 6-4, +1.23u (ROI 12.3%), beat the close 75% of 4 (avg +0.50 pts), 2 closes taken too early.', 'EdgeStat week line: ' + sec_('edgestat').lines[0]);
ok(sec_('edgestat').lines.some(l => l.startsWith('NHL: 6-4')) && !sec_('edgestat').lines.some(l => l.startsWith('NBA')), 'sports with no settled bets are left out');
ok(sec_('edgestat').lines.some(l => l === 'All time: 50-50, −5.00u (ROI -5%), no usable closes.'), 'all-time line');
ok(sec_('econ').lines.length === 1 && sec_('econ').lines[0] === 'Tue Dec 22 8:30 AM ET: CPI m/m (forecast 0.3%, prior 0.2%)', 'econ keeps US high impact this week only: ' + sec_('econ').lines.join(' | '));
const e = sec_('earnings').lines;
ok(e[0].startsWith('BBB Tue, Dec 22 before the open: no option quote') && e[1].startsWith('AAA Wed, Dec 23 after the close: priced ±6% vs median past move 4%'), 'earnings in date order, next 7 days only: ' + e.join(' | '));
ok(e.some(l => l.includes('62% of 8 graded')) || e.some(l => l.includes('63% of 8 graded')), 'scanner track record line');
ok(sec_('congress').lines[0] === '1 new House trade filing:' && sec_('congress').lines[1] === 'Hon. A B (CA12): 2 trades, P NVDA, S MSFT', 'congress last 7 days: ' + sec_('congress').lines.join(' | '));
ok(sec_('sec').lines.length === 1 && sec_('sec').lines[0] === 'MU 8-K Thu, Dec 17: Earnings results', 'SEC last 7 days');

const empty = W.build({}, NOW);
ok(empty.sections.every(s => s.ok === false && s.lines.length === 1), 'missing inputs say so instead of inventing numbers');
ok(W.build({ econ: [], iv: { rows: [], universe: 129 }, congress: { alerts: [] }, sec: { filings: [] } }, NOW).sections.filter(s => s.ok).length === 4, 'empty but readable inputs are fine');
ok(!/undefined|NaN/.test(o.md + empty.md), 'no undefined or NaN in the message');

if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
console.log('weekly one-pager: all checks pass');
