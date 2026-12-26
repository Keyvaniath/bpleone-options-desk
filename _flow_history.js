/* Per-name daily options flow history (options desk, 12/15).
   Each snapshot run hands this the options snapshot. It keeps ONE row per name per trading day in
   data/snap/flow-history.json, written at most twice a day so main's history stays small: once on the
   day's first run (a placeholder) and once on the first run from 3:45 PM ET (near the close), which then
   stands for the day.
   A row is [day, call $ (thousands), put $ (thousands), unusual contracts, spot, follow-through, contracts].
   Follow-through is filled in one day late: the next session's snapshot compares each of the day's unusual
   contracts with the open interest after the overnight update (oiFollowThrough in the snapshot). It is the
   open interest added as a share of that volume, summed over the name's contracts and kept between -1 and 1.
   History starts the day this ships: nothing is back-filled.
   Usage: node _flow_history.js [snapshot=data/snap/options-flow.json] [history=data/snap/flow-history.json] */
const fs = require('fs');
const { isSession } = require('./js/pick-plan.js');   // NYSE calendar (12/26 audit: Dec 25 was logged as a session)

const KEEP_DAYS = 60;   // about three months of trading days
const COLS = ['day', 'callK', 'putK', 'unusual', 'spot', 'ft', 'ftN'];

const r2 = x => Math.round(x * 100) / 100;
const num = x => (typeof x === 'number' && isFinite(x) ? x : null);

// Share of the previous day's unusual volume that stayed open overnight, per name.
function followThroughByName(ft) {
  const out = {};
  if (!ft || !Array.isArray(ft.rows)) return out;
  const acc = {};
  ft.rows.forEach(u => {
    if (!u || !(u.vol > 0) || num(u.oiChange) == null) return;
    const a = acc[u.sym] || (acc[u.sym] = { chg: 0, vol: 0, n: 0 });
    a.chg += u.oiChange; a.vol += u.vol; a.n += 1;
  });
  Object.keys(acc).forEach(s => {
    const a = acc[s];
    out[s] = { ft: r2(Math.max(-1, Math.min(1, a.chg / a.vol))), n: a.n };
  });
  return out;
}

// hist: { startedOn, lastDay, final, updatedAt, cols, names: { SYM: [[...COLS], ...] } } (oldest first).
// nearClose: the snapshot was taken at or after 3:45 PM ET. Returns { hist, changed } with a new object.
function recordFlow(hist, snap, nearClose) {
  const out = { startedOn: hist && hist.startedOn || null, lastDay: hist && hist.lastDay || null,
    final: !!(hist && hist.final), updatedAt: hist && hist.updatedAt || null, keepDays: KEEP_DAYS, cols: COLS, names: {} };
  Object.keys((hist && hist.names) || {}).forEach(s => { out.names[s] = hist.names[s].map(r => r.slice()); });
  // A market holiday is not a trading day (12/25 stored a copy of 12/24 under 12/25, and the holiday run read
  // 12/24's follow-through off unchanged open interest). Drop such rows; the row before one loses the
  // follow-through the holiday wrote, so the next session fills it in.
  let pruned = false;
  Object.keys(out.names).forEach(s => {
    const rows = out.names[s];
    for (let i = rows.length - 1; i >= 0; i--) {
      if (isSession(rows[i][0])) continue;
      if (i > 0) { rows[i - 1][5] = null; rows[i - 1][6] = null; }
      rows.splice(i, 1); pruned = true;
    }
  });
  if (out.lastDay && !isSession(out.lastDay)) {
    pruned = true;
    out.lastDay = Object.keys(out.names).reduce((m, s) => { const r = out.names[s]; const d = r.length ? r[r.length - 1][0] : null; return d && (!m || d > m) ? d : m; }, null);
    out.final = true;
  }
  if (!snap || !snap.ok || !snap.day || !Array.isArray(snap.flows) || !isSession(snap.day)) return { hist: out, changed: pruned };
  if (out.lastDay && snap.day < out.lastDay) return { hist: out, changed: pruned };
  if (out.lastDay === snap.day && (out.final || !nearClose)) return { hist: out, changed: pruned };   // today already settled
  let wrote = pruned;
  const det = snap.detail || {};
  snap.flows.forEach(f => {
    if (!f || !f.sym) return;
    const c = num(f.callDollar), p = num(f.putDollar);
    if (c == null || p == null || c + p <= 0) return;   // no trading read for this name
    const spot = det[f.sym] && num(det[f.sym].spot);
    const row = [snap.day, Math.round(c / 1000), Math.round(p / 1000), num(f.unusual) == null ? null : f.unusual, spot, null, null];
    const rows = out.names[f.sym] || (out.names[f.sym] = []);
    const last = rows[rows.length - 1];
    if (last && last[0] === snap.day) { row[5] = last[5]; row[6] = last[6]; rows[rows.length - 1] = row; }
    else if (!last || last[0] < snap.day) rows.push(row);
    else return;
    if (rows.length > KEEP_DAYS) rows.splice(0, rows.length - KEEP_DAYS);
    wrote = true;
  });
  // Yesterday's follow-through lands on yesterday's row, once today's open interest is in.
  const ft = snap.oiFollowThrough;
  if (ft && ft.fromDay && !isSession(ft.fromDay)) {   // a holiday snapshot carried the last session's list unchanged
    let d = ft.fromDay;
    do { d = new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10); } while (!isSession(d));
    ft.fromDay = d;
  }
  if (ft && ft.fromDay && ft.fromDay < snap.day) {
    const by = followThroughByName(ft);
    Object.keys(by).forEach(s => {
      const rows = out.names[s];
      if (!rows) return;
      const row = rows.find(r => r[0] === ft.fromDay);
      if (!row) return;
      if (row[5] !== by[s].ft || row[6] !== by[s].n) { row[5] = by[s].ft; row[6] = by[s].n; wrote = true; }
    });
  }
  if (wrote) {
    out.updatedAt = snap.updatedAt; out.lastDay = snap.day; out.final = !!nearClose;
    if (!out.startedOn) out.startedOn = snap.day;
  }
  return { hist: out, changed: wrote };
}

function nearCloseET(ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
  const g = t => Number((p.find(x => x.type === t) || {}).value);
  return g('hour') * 100 + g('minute') >= 1545;
}

function main() {
  const [snapFile = 'data/snap/options-flow.json', histFile = 'data/snap/flow-history.json'] = process.argv.slice(2);
  const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const snap = read(snapFile);
  const { hist, changed } = recordFlow(read(histFile), snap, snap && snap.updatedAt ? nearCloseET(snap.updatedAt) : false);
  if (!changed) { console.log('[flow-history] nothing new to record'); return; }
  fs.writeFileSync(histFile, JSON.stringify(hist));
  console.log('[flow-history] ' + Object.keys(hist.names).length + ' names, ' + hist.lastDay + (hist.final ? ' (final)' : ''));
}

if (require.main === module) main();
module.exports = { recordFlow, followThroughByName, nearCloseET, KEEP_DAYS, COLS };
