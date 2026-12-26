/* Flow grade (flow desk, 12/15): does a day's lopsided options $-flow point the right way over the next week?
   Once a day, on the first snapshot run from 3:45 PM ET, this:
   1. saves every tracked name's spot price for the day (needed to grade later), and
   2. logs a call for each name whose $-flow leaned hard one way (net $-flow beyond +/-15% of the
      total: call-heavy = up, put-heavy = down) with that day's price as the entry.
   A call is graded 5 saved sessions later against that session's price.
   The bar is not 50%: each call is compared with how the OTHER tracked names moved over the same 5
   sessions (the share that moved the called way). Flow only has an edge if it beats picking a name
   from the same list at random, by more than chance allows. Until there are MIN_CALLS graded calls
   over MIN_DAYS days, the verdict is "accruing".
   A chain shows daily totals, not who bought or sold, so "call-heavy" is where money traded, not a
   proven bet. Usage: node _flow_grade.js [snapshot=data/snap/options-flow.json] [grade=data/snap/flow-grade.json] */
const fs = require('fs');
const { isSession } = require('./js/pick-plan.js');   // NYSE calendar (12/26 audit: Dec 25 was logged as a session)

const RULES = 'flow-gh-v1: net $-flow beyond +/-15% of total; graded 5 saved sessions later vs the same list';
const LEAN = 0.15;
const HORIZON = 5;
const MIN_CALLS = 100;
const MIN_DAYS = 10;
const KEEP_PX_DAYS = 40;
const KEEP_CALLS = 3000;
// Index ETFs are put-heavy nearly every day because funds hedge with them, so their lean says little about
// direction; they are priced (part of the bar) but never called.
const NO_CALL = new Set(['SPY', 'QQQ', 'IWM', 'DIA']);

function nearCloseET(ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
  const g = t => Number((p.find(x => x.type === t) || {}).value);
  return g('hour') * 100 + g('minute') >= 1545;
}

function empty() { return { rules: RULES, startedOn: null, lastDay: null, updatedAt: null, days: [], px: {}, calls: [] }; }

// Returns { grade, changed }. grade.days = saved sessions (oldest first); px[day] = { SYM: spot }.
function capture(prev, snap, nearClose) {
  const g = prev ? JSON.parse(JSON.stringify(prev)) : empty();
  // A market holiday is not a session. 12/25 was saved as one (prices = 12/24's), so the 12/18 calls were
  // graded after 4 sessions at 12/24's prices. Drop such days with their calls, and re-open any call that
  // was graded on one, so it is graded again on the right session.
  const pruned = prune(g);
  if (pruned) { resolve(g); g.summary = summarize(g); }
  if (!snap || !snap.ok || !snap.day || !nearClose || !Array.isArray(snap.flows) || !snap.detail || !isSession(snap.day)) return { grade: g, changed: pruned };
  if (g.lastDay && snap.day <= g.lastDay) return { grade: g, changed: pruned };   // one capture per day
  const px = {};
  Object.keys(snap.detail).forEach(s => { const v = snap.detail[s] && snap.detail[s].spot; if (v > 0) px[s] = v; });
  if (Object.keys(px).length < 5) return { grade: g, changed: false };          // too thin to be a session
  g.days.push(snap.day); g.px[snap.day] = px;
  snap.flows.forEach(f => {
    const net = f.netDollarPct;
    if (NO_CALL.has(f.sym) || typeof net !== 'number' || !(px[f.sym] > 0) || Math.abs(net) <= LEAN) return;
    g.calls.push({ day: snap.day, sym: f.sym, dir: net > 0 ? 1 : -1, net: Math.round(net * 1000) / 1000, entry: px[f.sym] });
  });
  g.lastDay = snap.day; g.updatedAt = snap.updatedAt; if (!g.startedOn) g.startedOn = snap.day;
  resolve(g);
  while (g.days.length > KEEP_PX_DAYS) {   // drop old prices only once nothing open still needs them
    const d = g.days[0];
    if (g.calls.some(c => c.day === d && c.ret == null)) break;
    g.days.shift(); delete g.px[d];
  }
  if (g.calls.length > KEEP_CALLS) g.calls.splice(0, g.calls.length - KEEP_CALLS);
  g.summary = summarize(g);
  return { grade: g, changed: true };
}

function prune(g) {
  const bad = g.days.filter(d => !isSession(d));
  let n = bad.length;
  if (n) {
    g.days = g.days.filter(d => isSession(d));
    bad.forEach(d => { delete g.px[d]; });
    g.calls = g.calls.filter(c => isSession(c.day));
    if (g.lastDay && !isSession(g.lastDay)) g.lastDay = g.days.length ? g.days[g.days.length - 1] : null;
  }
  g.calls.forEach(c => {
    if (c.exitDay && !isSession(c.exitDay)) { delete c.exitDay; delete c.exit; c.ret = null; delete c.hit; delete c.base; n++; }
  });
  return n > 0;
}

function resolve(g) {
  g.calls.forEach(c => {
    if (c.ret != null) return;
    const i = g.days.indexOf(c.day);
    if (i < 0 || i + HORIZON >= g.days.length) return;
    const exitDay = g.days[i + HORIZON];
    const exit = g.px[exitDay] && g.px[exitDay][c.sym];
    if (!(exit > 0)) return;
    // the bar: share of the other names with prices on both days that moved the called way
    const a = g.px[c.day], b = g.px[exitDay];
    const others = Object.keys(a).filter(s => s !== c.sym && b[s] > 0);
    const moved = others.filter(s => c.dir > 0 ? b[s] > a[s] : b[s] < a[s]).length;
    c.exitDay = exitDay; c.exit = exit;
    c.ret = Math.round((exit / c.entry - 1) * 10000) / 100;   // % move
    c.hit = c.dir > 0 ? exit > c.entry : exit < c.entry;
    c.base = others.length ? Math.round(moved / others.length * 1000) / 1000 : 0.5;
  });
}

function summarize(g) {
  const done = g.calls.filter(c => c.ret != null);
  const n = done.length, days = new Set(done.map(c => c.day)).size;
  const open = g.calls.length - n;
  if (!n) return { n, days, open, status: 'ACCRUING', hitRate: null, bar: null, edge: null, lo: null, hi: null, avgCallRet: null };
  const hits = done.filter(c => c.hit).length;
  const hitRate = hits / n, bar = done.reduce((a, c) => a + c.base, 0) / n;
  const edge = hitRate - bar, se = Math.sqrt(Math.max(hitRate * (1 - hitRate), 1e-6) / n);
  const lo = edge - 1.96 * se, hi = edge + 1.96 * se;
  const avgCallRet = done.reduce((a, c) => a + c.dir * c.ret, 0) / n;   // average % move in the called direction
  let status = 'ACCRUING';
  if (n >= MIN_CALLS && days >= MIN_DAYS) status = lo > 0 ? 'EDGE' : hi < 0 ? 'WORSE' : 'NO_EDGE_YET';
  const r = x => Math.round(x * 1000) / 1000;
  return { n, days, open, status, hitRate: r(hitRate), bar: r(bar), edge: r(edge), lo: r(lo), hi: r(hi), avgCallRet: Math.round(avgCallRet * 100) / 100, minCalls: MIN_CALLS, minDays: MIN_DAYS };
}

function main() {
  const [snapFile = 'data/snap/options-flow.json', gradeFile = 'data/snap/flow-grade.json'] = process.argv.slice(2);
  const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const snap = read(snapFile);
  const { grade, changed } = capture(read(gradeFile), snap, snap && snap.updatedAt ? nearCloseET(snap.updatedAt) : false);
  if (!changed) { console.log('[flow-grade] nothing to capture this run'); return; }
  fs.writeFileSync(gradeFile, JSON.stringify(grade));
  const s = grade.summary;
  console.log('[flow-grade] ' + grade.lastDay + ': ' + grade.calls.length + ' calls logged, ' + s.n + ' graded, ' + s.status);
}

if (require.main === module) main();
module.exports = { capture, resolve, summarize, nearCloseET, LEAN, HORIZON, MIN_CALLS, MIN_DAYS };
