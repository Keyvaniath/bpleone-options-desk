#!/usr/bin/env node
/* Premarket check record for the Daily Chart Pick (12/22). NOT back-tested; its own paper record.
   Usage: node _pm_pick.js data/snap/ta-pick.json data/snap/pm-pick.json [--quotes file.json] [--now ISO]
   - Weekdays 4:00 to 9:29 AM ET, on an entry day (a new pick from the last close that starts at today's open), it reads
     the free premarket price (worker /brain/premarket, Yahoo extended hours) and logs keep or skip by the page's rule
     (js/pick-plan.js pmCheck: skip when premarket is more than 0.5 ATR from the signal close). Each run overwrites
     that morning's entry, so the last check before 9:30 stands. A missing or stale price never overwrites a good one.
   - Every run, it copies the result of each logged pick from the after-close record once that pick is graded there.
     A kept pick scores its option result; a skipped pick shows what it would have made. The after-close record and
     its rule are never changed by this script. Information only; nothing here places a trade. */
const fs = require('fs');
const PP = require('./js/pick-plan.js');
const WORKER = 'https://bpleone-brain-worker.brandonpleone.workers.dev';

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }
function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }

function summarize(recs) {
  const s = { n: recs.length, kept: 0, skipped: 0, noCall: 0, graded: 0, keptGraded: 0, keptUnits: 0, skippedGraded: 0, skippedUnits: 0 };
  recs.forEach(r => {
    if (r.action === 'keep') s.kept++; else if (r.action === 'skip') s.skipped++; else s.noCall++;
    if (r.optPct == null) return;
    s.graded++;
    if (r.action === 'keep') { s.keptGraded++; s.keptUnits += r.optPct / 100; }
    if (r.action === 'skip') { s.skippedGraded++; s.skippedUnits += r.optPct / 100; }
  });
  s.keptUnits = r2(s.keptUnits); s.skippedUnits = r2(s.skippedUnits);
  return s;
}

// Pure step, for the test: returns the new record file (or the old one unchanged).
function step(st, prev, quotes, nowMs) {
  const out = prev && Array.isArray(prev.records) ? JSON.parse(JSON.stringify(prev)) : { startedOn: PP.et(nowMs).date, records: [] };
  out.label = 'not back-tested';
  out.rule = 'Skip a new pick when the premarket price is more than ' + PP.PM_MAX_GAP_ATR + ' ATR from the signal close; otherwise keep it. Last check before 9:30 AM ET stands.';
  const ph = PP.phase(nowMs);
  const picks = (st && st.picks) || [];
  if (ph.phase === 'pre' && ph.hm >= 400) {
    picks.filter(p => p.status === 'open' && PP.nextSession(p.day) === ph.today).forEach(p => {
      const q = quotes ? quotes[p.sym] : null;
      const pq = PP.pmQuote(q, nowMs);
      let rec = out.records.find(r => r.sym === p.sym && r.signalDay === p.day);
      if (!pq.ok && rec && rec.action) return;          // keep the last good check
      if (!rec) { rec = { sym: p.sym, signalDay: p.day, entryDay: ph.today, side: p.side, close: p.closeAtSignal, atr: r2(p.atr) }; out.records.push(rec); }
      if (pq.ok) {
        const c = PP.pmCheck(p.side, p.closeAtSignal, p.atr, pq.price);
        Object.assign(rec, { pmPrice: r2(pq.price), pmTs: pq.ts, gapPct: c.gapPct, gapAtr: c.gapAtr, action: c.action, why: c.why });
      } else {
        Object.assign(rec, { action: null, why: 'No premarket call: ' + pq.why + '.' });
      }
      rec.checkedAt = nowMs;
    });
  }
  // Results from the after-close record.
  out.records.forEach(r => {
    if (r.optPct != null) return;
    const g = picks.find(p => p.sym === r.sym && p.day === r.signalDay && p.status === 'done');
    if (g) Object.assign(r, { optPct: g.optPct == null ? null : r2(g.optPct), underPct: g.underPct == null ? null : r2(g.underPct), how: g.how || null });
  });
  out.summary = summarize(out.records);
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const [pickPath, outPath] = args;
  const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const nowMs = opt('--now') ? Date.parse(opt('--now')) : Date.now();
  const st = readJson(pickPath);
  if (!st) { console.log('pm-pick: no pick file, nothing to do'); return; }
  const prev = readJson(outPath);
  let quotes = null;
  const ph = PP.phase(nowMs);
  const due = ph.phase === 'pre' && ph.hm >= 400 && (st.picks || []).some(p => p.status === 'open' && PP.nextSession(p.day) === ph.today);
  if (opt('--quotes')) quotes = (readJson(opt('--quotes')) || {}).quotes || null;
  else if (due) {
    try {
      const syms = [...new Set(st.picks.filter(p => p.status === 'open').map(p => p.sym))].join(',');
      const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 15000);
      const r = await fetch(WORKER + '/brain/premarket?syms=' + syms, { signal: ctrl.signal });
      quotes = r.ok ? ((await r.json()) || {}).quotes || null : null;
    } catch (e) { quotes = null; }
  }
  if (!due && !prev) { console.log('pm-pick: no entry day this morning and no record yet'); return; }
  const next = step(st, prev, quotes, nowMs);
  const was = prev ? JSON.stringify(prev) : '';
  const now = JSON.stringify(next, null, 1);
  if (was && JSON.stringify(JSON.parse(was)) === JSON.stringify(next)) { console.log('pm-pick: unchanged'); return; }
  fs.writeFileSync(outPath, now + '\n');
  console.log('pm-pick: wrote ' + next.records.length + ' records');
}

if (require.main === module) main().catch(e => { console.error('pm-pick failed: ' + e.message); process.exit(0); });
module.exports = { step, summarize };
