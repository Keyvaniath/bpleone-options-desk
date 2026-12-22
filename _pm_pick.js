#!/usr/bin/env node
/* Premarket check record for the Daily Chart Pick (12/22). NOT back-tested; its own paper record.
   Usage: node _pm_pick.js data/snap/ta-pick.json data/snap/pm-pick.json [--quotes file.json] [--now ISO]
   - Weekdays 4:00 to 9:29 AM ET, on an entry day (a new pick from the last close that starts at today's open), it reads
     the free premarket price (worker /brain/premarket, Yahoo extended hours) and logs keep or skip by the page's rule
     (js/pick-plan.js pmCheck: skip when premarket is more than 0.5 ATR from the signal close). Each run overwrites
     that morning's entry, so the last check before 9:30 stands. A missing or stale price never overwrites a good one.
   - Backstop: a scheduled run can start late. If no good check was saved before 9:30, any later run within 5 days reads
     that morning's last premarket minute (9:10 to 9:29 ET) from Yahoo's free 1-minute bars and logs the same decision,
     marked as read after the open.
   - Every run, it copies the result of each logged pick from the after-close record once that pick is graded there.
     A kept pick scores its option result; a skipped pick shows what it would have made. The after-close record and
     its rule are never changed by this script. Information only; nothing here places a trade. */
const fs = require('fs');
const PP = require('./js/pick-plan.js');
const WORKER = 'https://bpleone-brain-worker.brandonpleone.workers.dev';

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }
function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }

function summarize(recs) {
  const s = { n: recs.length, kept: 0, skipped: 0, noCall: 0, graded: 0, keptGraded: 0, keptUnits: 0, skippedGraded: 0, skippedUnits: 0,
    keptUsd: 0, skippedUsd: 0, keptWins: 0, skippedWins: 0 };
  recs.forEach(r => {
    if (r.action === 'keep') s.kept++; else if (r.action === 'skip') s.skipped++; else s.noCall++;
    if (r.optPct == null) return;
    s.graded++;
    const usd = r.usdPerContract == null ? 0 : r.usdPerContract;
    if (r.action === 'keep') { s.keptGraded++; s.keptUnits += r.optPct / 100; s.keptUsd += usd; if (r.optPct > 0) s.keptWins++; }
    if (r.action === 'skip') { s.skippedGraded++; s.skippedUnits += r.optPct / 100; s.skippedUsd += usd; if (r.optPct > 0) s.skippedWins++; }
  });
  s.keptUnits = r2(s.keptUnits); s.skippedUnits = r2(s.skippedUnits);
  // Following premarket = trade only the kept picks. Ignoring it = trade every checked pick. Paper estimates.
  s.followUsd = s.keptUsd; s.ignoreUsd = s.keptUsd + s.skippedUsd;
  s.verdict = s.skippedGraded === 0 ? 'no skipped pick graded yet'
    : s.skippedUsd < 0 ? 'following premarket helped: the skipped picks would have lost money'
      : s.skippedUsd > 0 ? 'following premarket hurt: the skipped picks would have made money' : 'no difference so far';
  return s;
}

// Picks whose entry morning has passed (from the record's start, within 5 days) with no good check saved.
function backfillDue(st, out, nowMs) {
  const ph = PP.phase(nowMs);
  const recent = PP.et(nowMs - 5 * 864e5).date;
  return ((st && st.picks) || []).filter(p => {
    const d = PP.nextSession(p.day);
    if (d < (out.startedOn || '') || d < recent || d > ph.today) return false;
    if (d === ph.today && (ph.phase === 'pre' || ph.phase === 'closed')) return false;
    const rec = out.records.find(r => r.sym === p.sym && r.signalDay === p.day);
    return !rec || !rec.action;
  });
}

// From Yahoo 1-minute bars (with extended hours): the last premarket minute of each day, kept only from 9:10 to 9:29 ET.
function lastPremarketMinute(chart) {
  const res = chart && chart.chart && chart.chart.result && chart.chart.result[0];
  if (!res) return {};
  const ts = res.timestamp || [], cl = (res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || [];
  const out = {};
  for (let i = 0; i < ts.length; i++) {
    if (cl[i] == null) continue;
    const e = PP.et(ts[i] * 1000);
    if (e.hm < 910 || e.hm >= 930) continue;
    if (!out[e.date] || out[e.date].ts < ts[i] * 1000) out[e.date] = { price: cl[i], ts: ts[i] * 1000 };
  }
  return out;
}

// Pure step, for the test: returns the new record file (or the old one unchanged).
function step(st, prev, quotes, nowMs, backfill) {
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
        Object.assign(rec, { pmPrice: r2(pq.price), pmTs: pq.ts, gapPct: c.gapPct, gapAtr: c.gapAtr, action: c.action, why: c.why, source: 'live check before the open' });
      } else {
        Object.assign(rec, { action: null, why: 'No premarket call: ' + pq.why + '.' });
      }
      rec.checkedAt = nowMs;
    });
  }
  // Backstop for a late or missed morning run: the last premarket minute, read after the open.
  backfillDue(st, out, nowMs).forEach(p => {
    const entryDay = PP.nextSession(p.day);
    const b = backfill && backfill[p.sym] ? backfill[p.sym][entryDay] : null;
    if (!b) return;
    let rec = out.records.find(r => r.sym === p.sym && r.signalDay === p.day);
    if (!rec) { rec = { sym: p.sym, signalDay: p.day, entryDay, side: p.side, close: p.closeAtSignal, atr: r2(p.atr) }; out.records.push(rec); }
    const c = PP.pmCheck(p.side, p.closeAtSignal, p.atr, b.price);
    Object.assign(rec, { pmPrice: r2(b.price), pmTs: b.ts, gapPct: c.gapPct, gapAtr: c.gapAtr, action: c.action, why: c.why,
      source: 'last premarket minute, read after the open', checkedAt: nowMs });
  });
  out.records.sort((a, b) => (a.entryDay + a.sym < b.entryDay + b.sym ? -1 : 1));
  // Results from the after-close record.
  out.records.forEach(r => {
    if (r.optPct != null) return;
    const g = picks.find(p => p.sym === r.sym && p.day === r.signalDay && p.status === 'done');
    if (g) Object.assign(r, { optPct: g.optPct == null ? null : r2(g.optPct), underPct: g.underPct == null ? null : r2(g.underPct), how: g.how || null,
      usdPerContract: g.usdPerContract == null ? null : g.usdPerContract });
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
  let backfill = null;
  const base = prev && Array.isArray(prev.records) ? prev : { startedOn: PP.et(nowMs).date, records: [] };
  const need = [...new Set(backfillDue(st, base, nowMs).map(p => p.sym))];
  if (opt('--backfill')) backfill = readJson(opt('--backfill'));
  else if (need.length) {
    backfill = {};
    for (const sym of need) {
      try {
        const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 15000);
        const r = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + sym + '?interval=1m&range=5d&includePrePost=true',
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctrl.signal });
        if (r.ok) backfill[sym] = lastPremarketMinute(await r.json());
      } catch (e) { /* leave the hole; a later run tries again */ }
    }
  }
  if (!due && !prev && !need.length) { console.log('pm-pick: no entry day this morning and no record yet'); return; }
  const next = step(st, prev, quotes, nowMs, backfill);
  const was = prev ? JSON.stringify(prev) : '';
  const now = JSON.stringify(next, null, 1);
  if (was && JSON.stringify(JSON.parse(was)) === JSON.stringify(next)) { console.log('pm-pick: unchanged'); return; }
  fs.writeFileSync(outPath, now + '\n');
  console.log('pm-pick: wrote ' + next.records.length + ' records');
}

if (require.main === module) main().catch(e => { console.error('pm-pick failed: ' + e.message); process.exit(0); });
module.exports = { step, summarize, backfillDue, lastPremarketMinute };
