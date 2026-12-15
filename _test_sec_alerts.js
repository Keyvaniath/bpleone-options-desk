// _test_sec_alerts.js: SEC filing alerts parser. Run: node _test_sec_alerts.js (exits 1 on any failure)
const S = require('./_sec_alerts.js');
let fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('FAIL: ' + m); } }

const recent = {
  form:               ['8-K',                      '4',                        '10-Q',                     'SC 13G/A',                 '8-K',                      'S-8',                      '8-K',                      '6-K'],
  items:              ['2.02,9.01',                '',                         '',                         '',                         '5.02,9.01',                '',                         '4.02',                     ''],
  acceptanceDateTime: ['2026-12-10T21:05:00.000Z', '2026-12-10T22:00:00.000Z', '2026-12-09T20:30:00.000Z', '2026-12-08T15:00:00.000Z', '2026-12-05T13:00:00.000Z', '2026-12-04T13:00:00.000Z', '2026-12-03T12:00:00.000Z', '2026-10-01T12:00:00.000Z'],
  filingDate:         ['2026-12-10',               '2026-12-10',               '2026-12-09',               '2026-12-08',               '2026-12-05',               '2026-12-04',               '2026-12-03',               '2026-10-01'],
  accessionNumber:    ['0001-26-000010',           '0001-26-000009',           '0001-26-000008',           '0002-26-000001',           '0001-26-000007',           '0001-26-000006',           '0001-26-000005',           '0001-26-000004'],
  primaryDocument:    ['ex991.htm',                'f4.xml',                   'q3.htm',                   '',                         'k.htm',                    's8.htm',                   'r.htm',                    'six.htm'],
};
const f = S.filingsFrom(recent, 1045810, 'NVDA', '2026-11-15');
ok(f.length === 5, 'keeps 8-K, 10-Q, 13G/A; drops Form 4, S-8 and filings before the window (got ' + f.map(x => x.form).join(',') + ')');
ok(f[0].label === 'Earnings results' && f[0].items.join() === '2.02', 'item 9.01 (exhibits) is dropped, 2.02 reads as earnings');
ok(f[0].url === 'https://www.sec.gov/Archives/edgar/data/1045810/000126000010/ex991.htm', 'link uses CIK, accession without dashes and primary document');
ok(f.find(x => x.form === 'SC 13G/A').url.endsWith('/0002-26-000001-index.htm'), 'no primary document -> filing index page');
ok(f.find(x => x.form === 'SC 13G/A').label === 'Passive 5%+ stake (13G)', '13G label');
ok(f.find(x => x.acc === '0001-26-000005').label === 'Restatement warning', 'item 4.02 label');
ok(S.labelFor('8-K/A', ['5.02']) === 'Executive or director change (amended)', 'amended 8-K keeps its item label');
ok(S.labelFor('10-K/A', []) === 'Annual report (amended)', 'amended 10-K');
ok(S.filingsFrom(null, 1, 'X', '') .length === 0 && S.filingsFrom({}, 1, 'X', '').length === 0, 'empty feed -> no rows');

ok(S.diffNew(f, null).length === 0, 'first run: nothing is new');
const st = S.nextState(f.slice(1), null, '2026-12-10T00:00:00Z');
ok(st.seen.length === 4 && st.bootstrappedAt === '2026-12-10T00:00:00Z', 'state records accessions and when it started');
const fresh = S.diffNew(f, st);
ok(fresh.length === 1 && fresh[0].acc === '0001-26-000010', 'only the unseen filing is new');
ok(S.nextState(f, st, '2026-12-11T00:00:00Z').bootstrappedAt === '2026-12-10T00:00:00Z', 'bootstrap time kept');

const md = S.alertMarkdown([f.find(x => x.form === '10-Q'), f.find(x => x.acc === '0001-26-000005'), f[0]]);
const order = md.split('\n').filter(l => l.startsWith('- ')).map(l => l.match(/: ([^(\[]+)/)[1].trim());
ok(/^\*\*3 new SEC filings\*\*/.test(md), 'message counts filings');
ok(order[0] === 'Restatement warning' && order[1] === 'Earnings results' && order[2] === 'Quarterly report', 'red flags first, then earnings, then reports (got ' + order.join(' | ') + ')');
ok(md.includes('(Dec 10, 4:05 PM ET)'), 'acceptance time shown in Eastern time');
ok(S.alertMarkdown([]) === '', 'nothing new -> no message');
ok(S.COVERAGE.every(c => Number.isInteger(c.cik) && /^[A-Z]+$/.test(c.sym)), 'coverage list well formed');

if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
console.log('sec alerts: all checks pass');
