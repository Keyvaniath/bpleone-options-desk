// Earnings IV crush scanner: turns the raw yfinance pull (_iv_crush_fetch.py) into data/iv-crush.json.
// For each name reporting soon:
//   implied move  = at-the-money straddle (call mid + put mid) for the first expiry after the report, / spot
//   past moves    = the stock's real close-to-close reaction on each of its last 8 report dates
//                   (before the open: prior close -> report-day close; after the close: report-day close -> next close;
//                    time unknown: prior close -> next close, flagged)
//   IV now/after  = ATM IV of that expiry vs a later expiry (>= 20 days on); the later one is the rough
//                   "after earnings" level, so 1 - back/front is the estimated crush
//   read          = how the implied move compares with what the stock actually did before
//   grading       = after each report, the real move is checked against the last pre-report implied move
//                   (data/iv-crush-history.json), so the page can show how the reads held up
// Usage: node _iv_crush.js RAW.json OUT.json [HISTORY.json]      Tests: node _test_iv_crush.js
'use strict';
const fs = require('fs');

const num = x => (typeof x === 'number' && isFinite(x)) ? x : null;

function timingOf(hour) {
  if (!hour || !/^\d{2}:\d{2}$/.test(hour)) return 'unknown';
  const h = +hour.slice(0, 2), m = +hour.slice(3, 5);
  const mins = h * 60 + m;
  if (mins === 0) return 'unknown'; // midnight = date only, no time given
  if (mins < 9 * 60 + 30) return 'bmo';
  if (mins >= 16 * 60) return 'amc';
  return 'unknown'; // mid-session stamps are usually placeholders (Yahoo uses 00:00 / 12:00-ish defaults)
}

// closes: [{d:'YYYY-MM-DD', c}], ascending. Returns signed % move for one report, or null.
function reactionMove(closes, date, timing) {
  const i = closes.findIndex(x => x.d >= date);
  if (i < 0) return null;
  const onDay = closes[i].d === date;
  let a, b;
  if (timing === 'bmo') {            // prior close -> first close on/after report day
    if (i < 1) return null;
    a = closes[i - 1]; b = closes[i];
  } else if (timing === 'amc') {     // report-day close -> next close
    if (!onDay || i + 1 >= closes.length) return null;
    a = closes[i]; b = closes[i + 1];
  } else {                           // unknown: prior close -> next close, spans both possibilities
    if (i < 1) return null;
    const j = onDay ? i + 1 : i;
    if (j >= closes.length) return null;
    a = closes[i - 1]; b = closes[j];
  }
  if (!a.c || !b.c) return null;
  return (b.c / a.c - 1) * 100;
}

function mid(o) {
  if (!o) return null;
  const bid = num(o.bid), ask = num(o.ask);
  if (bid != null && ask != null && bid > 0 && ask >= bid) return { px: (bid + ask) / 2, quoted: true };
  const last = num(o.last);
  return last != null && last > 0 ? { px: last, quoted: false } : null;
}

// Strike nearest spot that has both a call and a put price.
function atm(chain, spot) {
  if (!chain || !spot) return null;
  const puts = new Map((chain.puts || []).map(p => [p.strike, p]));
  const pairs = (chain.calls || [])
    .filter(c => puts.has(c.strike) && mid(c) && mid(puts.get(c.strike)))
    .map(c => ({ strike: c.strike, call: c, put: puts.get(c.strike) }))
    .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot));
  if (!pairs.length) return null;
  const p = pairs[0];
  const cm = mid(p.call), pm = mid(p.put);
  const ivs = [num(p.call.iv), num(p.put.iv)].filter(v => v != null && v > 0.01 && v < 10);
  return {
    strike: p.strike,
    straddle: cm.px + pm.px,
    quoted: cm.quoted && pm.quoted,
    iv: ivs.length ? ivs.reduce((s, v) => s + v, 0) / ivs.length : null,
  };
}

function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function verdict(implied, absMoves) {
  if (implied == null) return { read: 'no-quote', label: 'No option quote' };
  if (absMoves.length < 4) return { read: 'thin', label: 'Not enough history' };
  const med = median(absMoves);
  const hit = absMoves.filter(m => m > implied).length / absMoves.length;
  const ratio = med > 0 ? implied / med : null;
  if (ratio != null && ratio >= 1.25 && hit <= 0.25) return { read: 'rich', label: 'Priced above its history', ratio, hit };
  if (ratio != null && ratio <= 0.8 && hit >= 0.5) return { read: 'cheap', label: 'Priced below its history', ratio, hit };
  return { read: 'inline', label: 'In line with its history', ratio, hit };
}

function analyzeName(n, todayIso) {
  const closes = (n.closes || []).filter(x => x && x.d && num(x.c)).sort((a, b) => a.d < b.d ? -1 : 1);
  const spot = num(n.spot) || (closes.length ? closes[closes.length - 1].c : null);
  const front = (n.chains || [])[0] || null, back = (n.chains || [])[1] || null;
  const f = atm(front, spot), b = atm(back, spot);
  const implied = f && spot ? f.straddle / spot * 100 : null;
  const past = (n.past || []).map(p => {
    const timing = timingOf(p.hour);
    const mv = reactionMove(closes, p.date, timing);
    return mv == null ? null : { date: p.date, timing, move: +mv.toFixed(2) };
  }).filter(Boolean);
  const absMoves = past.map(p => Math.abs(p.move));
  const v = verdict(implied, absMoves);
  const crush = f && b && f.iv && b.iv && f.iv > b.iv ? (1 - b.iv / f.iv) * 100 : null;
  const days = todayIso ? Math.round((Date.parse(n.next.date) - Date.parse(todayIso)) / 86400000) : null;
  return {
    sym: n.sym,
    date: n.next.date,
    timing: timingOf(n.next.hour),
    days,
    spot: spot != null ? +spot.toFixed(2) : null,
    expiry: front ? front.exp : null,
    strike: f ? f.strike : null,
    straddle: f ? +f.straddle.toFixed(2) : null,
    quoted: f ? f.quoted : false,
    impliedPct: implied != null ? +implied.toFixed(2) : null,
    ivNow: f && f.iv ? +(f.iv * 100).toFixed(1) : null,
    ivAfter: b && b.iv ? +(b.iv * 100).toFixed(1) : null,
    backExpiry: back ? back.exp : null,
    crushPct: crush != null ? +crush.toFixed(1) : null,
    pastMoves: past,
    medianMove: absMoves.length ? +median(absMoves).toFixed(2) : null,
    maxMove: absMoves.length ? +Math.max(...absMoves).toFixed(2) : null,
    hitRate: v.hit != null ? +(v.hit * 100).toFixed(0) : null,
    ratio: v.ratio != null ? +v.ratio.toFixed(2) : null,
    read: v.read,
    readLabel: v.label,
  };
}

function build(raw, todayIso) {
  const rows = (raw.names || []).filter(n => n && n.sym && n.next && n.next.date).map(n => analyzeName(n, todayIso));
  rows.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (b.impliedPct || 0) - (a.impliedPct || 0));
  return {
    ok: true,
    source: 'Yahoo Finance via yfinance (option quotes about 15 minutes delayed at fetch time)',
    fetchedAt: raw.fetchedAt ? new Date(raw.fetchedAt).toISOString() : null,
    checked: raw.checked || null,
    universe: raw.universe || null,
    windowDays: raw.windowDays || null,
    rows,
  };
}

// ---- Grading: did the reads hold up? ----
// history = { pending: [snapshot per sym+report], graded: [...] }. Each run:
//   - a row still before its report refreshes its pending snapshot (the last pre-report read is the one graded;
//     a before-open report is already out by the morning run on report day, so that day's rows don't count)
//   - a pending name whose reaction close now exists gets graded and moves to `graded`
//   - pending names with no data 10+ days after the report are dropped
const KEEP_GRADED = 400;
function preReport(row, todayIso) {
  if (todayIso < row.date) return true;
  return todayIso === row.date && row.timing === 'amc';
}
function updateHistory(history, rows, grading, todayIso, stampIso) {
  const pending = new Map(((history && history.pending) || []).map(p => [p.sym + '|' + p.date, p]));
  const graded = ((history && history.graded) || []).slice();
  const done = new Set(graded.map(g => g.sym + '|' + g.date));
  for (const r of rows || []) {
    if (r.impliedPct == null || !preReport(r, todayIso)) continue;
    const key = r.sym + '|' + r.date;
    if (done.has(key)) continue;
    pending.set(key, {
      sym: r.sym, date: r.date, timing: r.timing, snapAt: stampIso || null, spot: r.spot,
      impliedPct: r.impliedPct, straddle: r.straddle, medianMove: r.medianMove, hitRate: r.hitRate,
      ratio: r.ratio, read: r.read, readLabel: r.readLabel, ivNow: r.ivNow, ivAfter: r.ivAfter, crushPct: r.crushPct,
    });
  }
  // today's bar is still trading at fetch time (the runs are before the close), so only finished sessions count
  const closesBy = new Map((grading || []).map(g => [g.sym, (g.closes || []).filter(x => x && x.d && num(x.c) && x.d < todayIso).sort((a, b) => a.d < b.d ? -1 : 1)]));
  for (const [key, p] of pending) {
    if (p.date >= todayIso) continue;
    const closes = closesBy.get(p.sym);
    const mv = closes ? reactionMove(closes, p.date, p.timing) : null;
    // an after-close (or unknown-time) report needs the next session's close too
    const needNext = p.timing !== 'bmo';
    const lastDay = closes && closes.length ? closes[closes.length - 1].d : '';
    const settled = mv != null && (!needNext || lastDay > p.date);
    if (settled) {
      const abs = Math.abs(mv);
      graded.push({ ...p, actualPct: +mv.toFixed(2), absActual: +abs.toFixed(2), inside: abs < p.impliedPct,
        moveVsImplied: p.impliedPct > 0 ? +(abs / p.impliedPct).toFixed(2) : null });
      pending.delete(key);
    } else if ((Date.parse(todayIso) - Date.parse(p.date)) / 86400000 >= 10) {
      pending.delete(key);
    }
  }
  graded.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  return { pending: [...pending.values()].sort((a, b) => a.date < b.date ? -1 : 1), graded: graded.slice(0, KEEP_GRADED) };
}
function trackRecord(graded) {
  const g = (graded || []).filter(x => x.absActual != null && x.impliedPct != null);
  const line = arr => arr.length ? {
    n: arr.length,
    insidePct: Math.round(arr.filter(x => x.inside).length / arr.length * 100),
    medianMoveVsImplied: +median(arr.map(x => x.moveVsImplied).filter(v => v != null)).toFixed(2),
  } : { n: 0, insidePct: null, medianMoveVsImplied: null };
  const by = {};
  ['rich', 'inline', 'cheap', 'thin'].forEach(k => { by[k] = line(g.filter(x => x.read === k)); });
  return { all: line(g), byRead: by };
}

module.exports = { timingOf, reactionMove, mid, atm, median, verdict, analyzeName, build, preReport, updateHistory, trackRecord };

if (require.main === module) {
  const [inFile, outFile, histFile] = process.argv.slice(2);
  if (!inFile || !outFile) { console.error('usage: node _iv_crush.js RAW.json OUT.json [HISTORY.json]'); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const out = build(raw, today);
  if (!out.rows.length && (raw.checked || 0) < 20) { console.error('too few names checked (' + raw.checked + '); keeping the old file'); process.exit(1); }
  if (histFile) {
    let hist = { pending: [], graded: [] };
    try { hist = JSON.parse(fs.readFileSync(histFile, 'utf8')); } catch (e) {}
    const next = updateHistory(hist, out.rows, raw.grading, today, out.fetchedAt);
    const track = trackRecord(next.graded);
    fs.writeFileSync(histFile, JSON.stringify({ ok: true, updatedAt: out.fetchedAt, track, pending: next.pending, graded: next.graded }, null, 1));
    out.track = track;
    console.log('graded ' + next.graded.length + ', pending ' + next.pending.length + ', inside implied ' + track.all.insidePct + '%');
  }
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  console.log(out.rows.length + ' reporting names written to ' + outFile);
  out.rows.forEach(r => console.log(' ', r.sym, r.date, r.timing, 'implied', r.impliedPct, 'median past', r.medianMove, 'crush', r.crushPct, r.read));
}
