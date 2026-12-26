/* Daily implied-volatility history for IV rank (flow desk, 12/15).
   Each snapshot run hands this the options snapshot; it keeps ONE 30-day ATM IV reading per name per
   trading day in data/snap/iv-history.json, written at most twice a day so main's history stays small:
   once on the day's first run (a placeholder) and once on the first run from 3:45 PM ET (near the close),
   which then stands for the day. History starts the day this ships: there is no free source of past IV,
   so nothing is back-filled and IV rank stays blank until a name has MIN_DAYS readings.
   Usage: node _iv_history.js [snapshot=data/snap/options-flow.json] [history=data/snap/iv-history.json] */
const fs = require('fs');
const { isSession } = require('./js/pick-plan.js');   // NYSE calendar (12/26 audit: Dec 25 was logged as a session)

const KEEP_DAYS = 400;   // a bit over a year of trading days
const WINDOW = 252;      // IV rank / percentile look back one trading year
const MIN_DAYS = 20;     // fewer readings than this and the rank means little

// hist: { updatedAt, startedOn, names: { SYM: [[day, iv], ...] } } (oldest first). Returns a new object.
// nearClose: the snapshot was taken at or after 3:45 PM ET. Returns { hist, changed }.
function recordIv(hist, snap, nearClose) {
  const out = { updatedAt: hist && hist.updatedAt || null, startedOn: hist && hist.startedOn || null,
    lastDay: hist && hist.lastDay || null, final: !!(hist && hist.final), names: {} };
  Object.keys((hist && hist.names) || {}).forEach(s => { out.names[s] = hist.names[s].slice(); });
  // A market holiday is not a trading day: Yahoo still serves the last session's chains, and on 12/25 that
  // stored a second reading of 12/24 under 12/25. Drop any such day already stored, and record none.
  let pruned = false;
  Object.keys(out.names).forEach(s => {
    const keep = out.names[s].filter(r => isSession(r[0]));
    if (keep.length !== out.names[s].length) { out.names[s] = keep; pruned = true; }
  });
  if (out.lastDay && !isSession(out.lastDay)) {
    pruned = true;
    out.lastDay = Object.keys(out.names).reduce((m, s) => { const r = out.names[s]; const d = r.length ? r[r.length - 1][0] : null; return d && (!m || d > m) ? d : m; }, null);
    out.final = true;
  }
  if (!snap || !snap.ok || !snap.day || !snap.detail || !isSession(snap.day)) return { hist: out, changed: pruned };
  if (out.lastDay === snap.day && (out.final || !nearClose)) return { hist: out, changed: pruned };   // today already settled
  if (out.lastDay && snap.day < out.lastDay) return { hist: out, changed: pruned };
  let wrote = false;
  Object.keys(snap.detail).forEach(sym => {
    const iv = snap.detail[sym] && snap.detail[sym].iv30;
    if (!(typeof iv === 'number' && isFinite(iv) && iv > 0.01 && iv < 5)) return;   // skip missing or absurd readings
    const rows = out.names[sym] || (out.names[sym] = []);
    const v = Math.round(iv * 10000) / 10000;
    if (rows.length && rows[rows.length - 1][0] === snap.day) rows[rows.length - 1][1] = v;
    else if (!rows.length || rows[rows.length - 1][0] < snap.day) rows.push([snap.day, v]);
    else return;   // an older snapshot than what is stored: ignore
    if (rows.length > KEEP_DAYS) rows.splice(0, rows.length - KEEP_DAYS);
    wrote = true;
  });
  if (wrote) {
    out.updatedAt = snap.updatedAt; out.lastDay = snap.day; out.final = !!nearClose;
    if (!out.startedOn) out.startedOn = snap.day;
  }
  return { hist: out, changed: wrote || pruned };
}

function nearCloseET(ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
  const g = t => Number((p.find(x => x.type === t) || {}).value);
  return g('hour') * 100 + g('minute') >= 1545;
}

// IV rank = where today's IV sits between the window's low (0) and high (100).
// IV percentile = share of earlier days in the window with lower IV.
function ivRank(rows) {
  if (!rows || !rows.length) return null;
  const win = rows.slice(-WINDOW);
  const cur = win[win.length - 1][1];
  const vals = win.map(r => r[1]);
  const lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
  const prior = vals.slice(0, -1);
  const res = { iv: cur, day: win[win.length - 1][0], days: win.length, lo, hi, ready: win.length >= MIN_DAYS, rank: null, pct: null };
  if (res.ready) {
    res.rank = hi > lo ? Math.round((cur - lo) / (hi - lo) * 100) : 50;
    res.pct = Math.round(prior.filter(v => v < cur).length / prior.length * 100);
  }
  return res;
}

function main() {
  const [snapFile = 'data/snap/options-flow.json', histFile = 'data/snap/iv-history.json'] = process.argv.slice(2);
  const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const before = read(histFile);
  const snap = read(snapFile);
  const { hist: after, changed } = recordIv(before, snap, snap && snap.updatedAt ? nearCloseET(snap.updatedAt) : false);
  if (!changed) { console.log('[iv-history] nothing new to record'); return; }
  // Ranks are worked out here so the page shows exactly what this tested code computes.
  after.window = WINDOW; after.minDays = MIN_DAYS; after.ranks = {};
  Object.keys(after.names).forEach(s => { after.ranks[s] = ivRank(after.names[s]); });
  fs.writeFileSync(histFile, JSON.stringify(after));
  console.log('[iv-history] ' + Object.keys(after.names).length + ' names, ' + after.updatedAt);
}

if (require.main === module) main();
module.exports = { recordIv, ivRank, nearCloseET, WINDOW, MIN_DAYS, KEEP_DAYS };
