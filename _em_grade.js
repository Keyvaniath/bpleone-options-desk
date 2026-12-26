/* Expected-move grading (options desk, 12/21).
   Each snapshot run hands this the options snapshot (data/snap/options-flow.json). After the close (from 4 PM ET)
   it does two things, in this order:
   1. Grades: every saved range whose expiry is today gets today's close (the spot in the first snapshot from 4 PM ET)
      and is marked inside or outside the range.
   2. Records: for each covered name, once per day, it saves the range the front-expiry at-the-money straddle priced
      (spot +/- expected move) and the expiry it runs to. The range is saved after today's close and before the
      session(s) it grades, so no result can be known when it is written.
   A range whose expiry day passes with no after-close snapshot is counted as missed and never graded.
   History starts the day this ships: nothing is back-filled.
   Usage: node _em_grade.js [snapshot=data/snap/options-flow.json] [state=data/snap/em-grade.json] */
'use strict';
const fs = require('fs');
const { isSession } = require('./js/pick-plan.js');   // NYSE calendar (12/26 audit: Dec 25 was logged as a session)

const AFTER_HM = 1600;      // grade and record only from 4:00 PM ET
const KEEP_PER_NAME = 60;   // graded rows kept per name
const MIN_N = 20;           // below this a hit rate is not shown as meaningful

const r2 = x => Math.round(x * 100) / 100;
const num = x => (typeof x === 'number' && isFinite(x) ? x : null);

function hmET(ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
  const g = t => Number((p.find(x => x.type === t) || {}).value);
  return (g('hour') % 24) * 100 + g('minute');
}

function summarize(done) {
  const n = done.length, inside = done.filter(d => d.inside).length;
  const used = done.map(d => d.used).filter(x => x != null);
  return { n, inside, rate: n >= MIN_N ? r2(inside / n) : null,
    avgUsed: used.length ? r2(used.reduce((a, x) => a + x, 0) / used.length) : null, ready: n >= MIN_N };
}

// Pure: (previous state, snapshot, hm override for tests) -> { state, changed }.
function update(prev, snap, hm) {
  const s = prev ? JSON.parse(JSON.stringify(prev)) : { startedOn: null, pending: [], done: {}, missed: 0 };
  // A market holiday is not a session: 12/25's after-close pass saved a second set of ranges off 12/24's
  // prices. Drop ranges saved on such a day, and neither grade nor save on one.
  const before = s.pending.length;
  s.pending = s.pending.filter(p => isSession(p.day));
  const pruned = s.pending.length !== before;
  if (!snap || !snap.detail || !snap.day || !snap.updatedAt || !isSession(snap.day)) return { state: s, changed: pruned };
  const t = hm == null ? hmET(snap.updatedAt) : hm;
  if (t < AFTER_HM) return { state: s, changed: pruned };
  const day = snap.day;
  let changed = pruned;
  // 1. grade
  const keep = [];
  s.pending.forEach(p => {
    if (p.exp < day) { s.missed = (s.missed || 0) + 1; changed = true; return; }          // its day passed unseen
    if (p.exp !== day) { keep.push(p); return; }
    const d = snap.detail[p.sym], close = d ? num(d.spot) : null;
    if (close == null) { keep.push(p); return; }                                         // try again on a later run today
    const g = Object.assign({}, p, { close: r2(close), gradedAt: snap.updatedAt, inside: close >= p.lo && close <= p.hi,
      used: p.move > 0 ? r2(Math.abs(close - p.spot) / p.move) : null });
    (s.done[p.sym] = s.done[p.sym] || []).push(g);
    if (s.done[p.sym].length > KEEP_PER_NAME) s.done[p.sym].splice(0, s.done[p.sym].length - KEEP_PER_NAME);
    changed = true;
  });
  s.pending = keep;
  // 2. record
  Object.keys(snap.detail).sort().forEach(sym => {
    const d = snap.detail[sym];
    const spot = num(d.spot), move = num(d.expMove);
    if (!(spot > 0) || !(move > 0) || !d.front || !(d.front > day)) return;
    if (s.pending.some(p => p.sym === sym && p.day === day) || (s.done[sym] || []).some(g => g.day === day)) return;
    s.pending.push({ sym, day, at: snap.updatedAt, exp: d.front, spot: r2(spot), move: r2(move), lo: r2(spot - move), hi: r2(spot + move) });
    changed = true;
  });
  if (!changed) return { state: s, changed: false };
  if (!s.startedOn) s.startedOn = day;
  s.updatedAt = snap.updatedAt;
  s.minN = MIN_N;
  s.summary = {};
  const all = [];
  Object.keys(s.done).forEach(sym => { s.summary[sym] = summarize(s.done[sym]); all.push(...s.done[sym]); });
  s.summary._all = summarize(all);
  return { state: s, changed: true };
}

function main() {
  const [snapFile = 'data/snap/options-flow.json', stateFile = 'data/snap/em-grade.json'] = process.argv.slice(2);
  const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const { state, changed } = update(read(stateFile), read(snapFile));
  if (!changed) { console.log('[em-grade] nothing new'); return; }
  fs.writeFileSync(stateFile, JSON.stringify(state));
  console.log('[em-grade] pending ' + state.pending.length + ', graded ' + state.summary._all.n + ', missed ' + (state.missed || 0));
}

if (require.main === module) main();
module.exports = { update, summarize, hmET, MIN_N, AFTER_HM };
