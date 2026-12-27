// Screener headings (js/table-tools.js): sort high to low, low to high, off; blanks last; filters in the column's units.
const T = require('./js/table-tools.js');
let pass = 0, fail = 0;
function t(m, c) { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } }
const cols = [{ key: 'sym', label: 'Name', text: true, val: r => r.sym, tip: 'x' }, { key: 'iv', label: 'IV 30d', val: r => r.iv == null ? null : r.iv * 100, unit: '%', unitShort: '%', tip: 'y' }];
const rows = [{ sym: 'B', iv: 0.3 }, { sym: 'A', iv: null }, { sym: 'C', iv: 0.5 }, { sym: 'D', iv: 0.1 }];
let st = { sort: null, filters: [] };
t('no sort keeps the page order', T.apply(rows, cols, st).rows.map(r => r.sym).join('') === 'BACD');
T.cycle(st, 'iv', cols);
t('first click: high to low, blank last', st.sort.dir === 'desc' && T.apply(rows, cols, st).rows.map(r => r.sym).join('') === 'CBDA');
T.cycle(st, 'iv', cols);
t('second click: low to high, blank still last', st.sort.dir === 'asc' && T.apply(rows, cols, st).rows.map(r => r.sym).join('') === 'DBCA');
T.cycle(st, 'iv', cols);
t('third click: back to the page order', st.sort === null);
T.cycle(st, 'sym', cols);
t('a text column starts A to Z', st.sort.dir === 'asc' && T.apply(rows, cols, st).rows.map(r => r.sym).join('') === 'ABCD');
st = { sort: null, filters: [{ key: 'iv', min: 20, max: null }] };
let r = T.apply(rows, cols, st);
t('filter at least 20% keeps B and C, in the units shown', r.rows.map(x => x.sym).join('') === 'BC');
t('filter counts hidden rows, blank included', r.hidden === 2);
st.filters = [{ key: 'iv', min: null, max: 30 }];
t('at most 30% keeps B and D', T.apply(rows, cols, st).rows.map(x => x.sym).join('') === 'BD');
const h = T.head(cols, { sort: { key: 'iv', dir: 'desc' }, filters: [] }, 'x');
t('heading is a button with a tooltip tied to it', /<button type="button" class="tt-h" data-tt="iv" aria-describedby="x-tip-1">/.test(h) && /role="tooltip" id="x-tip-1"/.test(h));
t('sorted heading says so for screen readers and shows the arrow', /aria-sort="descending"/.test(h) && /▼/.test(h));
const b = T.bar(cols, { sort: { key: 'iv', dir: 'desc' }, filters: [{ key: 'iv', min: 20, max: null }] }, 'x', 2, 4);
t('bar shows the sort and filter with a way to clear each and all', /Sorted by IV 30d, high to low/.test(b) && /IV 30d at least 20%/.test(b) && /data-tt-clear="all"/.test(b) && /2 of 4 hidden/.test(b));
t('text columns are not offered as filters', !/<option value="sym"/.test(b));
// Pages use it, and the headings cover every column of the Pro table.
const fs = require('fs');
const ps = fs.readFileSync(__dirname + '/js/pro-screen.js', 'utf8');
['Name', 'Price', 'Exp. move', 'IV 30d', 'IV ÷ real', 'IV rank', 'P/C OI', 'Premium', 'Net lean', 'Dealer gamma', 'Unusual', 'Move held'].forEach(l => t('Pro table heading "' + l + '" has a summary', new RegExp("label: '" + l.replace(/[.÷/]/g, m => '\\' + m) + "'[^\\n]*tip: '").test(ps)));
t('unusual contracts open that contract in Pro', /&view=pro&c=' \+ encodeURIComponent\(u\.t \+ '\|' \+ u\.k \+ '\|' \+ u\.exp\)/.test(ps));
const sc = fs.readFileSync(__dirname + '/chart-screener.html', 'utf8');
t('Screener loads the table tools before the Pro table', sc.indexOf('js/table-tools.js') > 0 && sc.indexOf('js/table-tools.js') < sc.indexOf('js/pro-screen.js'));
console.log('table tools: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
