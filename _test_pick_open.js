// Open-pick progress note on Pick & Record (js/pick-open.js).
const fs = require('fs');
const O = require('./js/pick-open.js');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const bars = [
  { d: '2026-12-17', o: 100, h: 101, l: 99, c: 100 },
  { d: '2026-12-18', o: 100, h: 101, l: 99, c: 100 },
  { d: '2026-12-21', o: 100, h: 101, l: 98, c: 99 },
  { d: '2026-12-22', o: 99, h: 100, l: 96, c: 97 }];
const plan = { stopAtr: 1, targetAtr: 1.5, maxHold: 3 };
const put = { day: '2026-12-18', sym: 'X', side: 'put', status: 'open', atr: 2 };
const s = O.openStatus(put, bars, plan);
t('entry is the open after the signal day', s.started && s.entryDay === '2026-12-21' && s.entry === 100);
t('stop and target are ATRs from the open, the put way round', s.stop === 102 && s.target === 97);
t('day count and last close', s.day === 2 && s.maxHold === 3 && s.lastClose === 97 && s.movePct === -3 && s.right);
t('a touched target is reported', s.hit === 'target');
const call = Object.assign({}, put, { side: 'call' });
const c = O.openStatus(call, bars, plan);
t('a call touched by the low is reported at the stop', c.stop === 98 && c.hit === 'stop' && !c.right);
t('no session after the signal yet', O.openStatus(Object.assign({}, put, { day: '2026-12-22' }), bars, plan).started === false);
t('a finished pick gets no note', O.openStatus(Object.assign({}, put, { status: 'done' }), bars, plan) === null);
// Real files: matches the grader's entry for the open pick
const st = JSON.parse(fs.readFileSync(__dirname + '/data/snap/ta-pick.json', 'utf8'));
const op = (st.picks || []).filter(p => p.status === 'open')[0];
if (op) {
  const tb = JSON.parse(fs.readFileSync(__dirname + '/data/snap/ta/' + op.sym + '.json', 'utf8')).bars;
  const r = O.openStatus(op, tb, st.plan[op.sym]);
  const e = tb.find(b => b.d > op.day);
  t('the real open pick reads from the published bars', r && (!e ? r.started === false : r.entry === Math.round(e.o * 100) / 100));
}
const pg = fs.readFileSync(__dirname + '/ta-pick.html', 'utf8');
t('Pick & Record loads the helper and shows the note', pg.indexOf('js/pick-open.js') >= 0 && /openNote\(p, st\)/.test(pg) && /graded on paper when it ends/.test(pg));
console.log(`pick open: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
