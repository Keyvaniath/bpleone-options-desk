/* Market holidays in the options files (12/26). On Christmas 2026 (Fri Dec 25, NYSE closed) the options step ran on its
   weekday-only gate and saved a "2026-12-25" session copied from Dec 24's chains: iv-history and flow-history got a
   Dec 25 row, the expected-move scorecard queued 44 copies of Dec 24's ranges, the flow scorecard logged 32 calls on the closed day and graded the Dec 18 calls one session early.
   The workflow now skips the options step on NYSE closed days (same calendar as the site, js/app.js). This script
   takes any closed-day session back out, and un-grades calls whose exit landed on one so they are graded again at the
   right session. Idempotent; run before the options step's history updates.
   Usage: node _closed_days.js [snapDir=data/snap]  |  node _closed_days.js --today  (prints "closed" or "open") */
const fs = require('fs');
const path = require('path');
const { loadCalendar } = require('./_stale_check.js');

const cal = loadCalendar(__dirname);
const isOpen = d => cal.isTradingDay(Number(String(d).replace(/-/g, '')));

function cleanHist(h, IV) {   // iv-history / flow-history: { lastDay, names: { SYM: [[day, ...], ...] } }
  if (!h || !h.names) return { h, removed: 0 };
  let removed = 0;
  Object.keys(h.names).forEach(s => {
    const rows = h.names[s]; if (!Array.isArray(rows)) return;
    const keep = rows.filter(r => isOpen(r[0])); removed += rows.length - keep.length; h.names[s] = keep;
  });
  if (removed && h.lastDay && !isOpen(h.lastDay)) {
    const days = [].concat(...Object.values(h.names).map(r => r.map(x => x[0]))).sort();
    h.lastDay = days.length ? days[days.length - 1] : null; h.final = true;
  }
  if (removed && h.ranks && IV) { h.ranks = {}; Object.keys(h.names).forEach(s => { h.ranks[s] = IV.ivRank(h.names[s]); }); }   // IV rank summaries
  return { h, removed };
}
function cleanHistIv(h) { return cleanHist(h, require('./_iv_history.js')); }
function cleanEm(e, E) {   // em-grade: { pending: [{ day }], done: { SYM: [{ day }] }, summary }
  if (!e || !Array.isArray(e.pending)) return { e, removed: 0 };
  let removed = 0;
  const p0 = e.pending.length; e.pending = e.pending.filter(p => isOpen(p.day)); removed += p0 - e.pending.length;
  Object.keys(e.done || {}).forEach(s => { const a = e.done[s]; const k = a.filter(g => isOpen(g.day)); removed += a.length - k.length; e.done[s] = k; });
  if (removed && E) { e.summary = {}; const all = []; Object.keys(e.done).forEach(s => { e.summary[s] = E.summarize(e.done[s]); all.push(...e.done[s]); }); e.summary._all = E.summarize(all); }
  return { e, removed };
}
function cleanGrade(g, G) {   // flow-grade: { days, px, calls, lastDay, summary }
  if (!g || !Array.isArray(g.days)) return { g, removed: 0 };
  const bad = g.days.filter(d => !isOpen(d));
  if (!bad.length && !(g.lastDay && !isOpen(g.lastDay))) return { g, removed: 0 };
  g.days = g.days.filter(isOpen); bad.forEach(d => { delete g.px[d]; });
  const before = g.calls.length;
  g.calls = g.calls.filter(c => isOpen(c.day));
  let regrade = 0;
  g.calls.forEach(c => { if (c.exitDay && !isOpen(c.exitDay)) { delete c.exitDay; delete c.exit; delete c.ret; delete c.hit; delete c.base; regrade++; } });
  if (g.lastDay && !isOpen(g.lastDay)) g.lastDay = g.days[g.days.length - 1] || null;
  if (G) { G.resolve(g); g.summary = G.summarize(g); }
  return { g, removed: bad.length, calls: before - g.calls.length, regrade };
}
module.exports = { isOpen, cleanHist, cleanGrade, cleanEm };

if (require.main === module) {
  if (process.argv[2] === '--today') {
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    console.log(isOpen(day) ? 'open' : 'closed'); process.exit(0);
  }
  const dir = process.argv[2] || 'data/snap';
  const rw = (f, fn) => { const p = path.join(dir, f); if (!fs.existsSync(p)) return; const j = JSON.parse(fs.readFileSync(p, 'utf8')); const r = fn(j); if (r.removed) { fs.writeFileSync(p, JSON.stringify(r.h || r.g || r.e) + '\n'); console.log('[closed-days] ' + f + ': ' + JSON.stringify(Object.assign({}, r, { h: undefined, g: undefined, e: undefined }))); } };
  rw('iv-history.json', cleanHistIv);
  rw('flow-history.json', cleanHist);
  rw('flow-grade.json', g => cleanGrade(g, require('./_flow_grade.js')));
  rw('em-grade.json', e => cleanEm(e, require('./_em_grade.js')));
}
