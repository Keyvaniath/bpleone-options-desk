/* Pro play paper record (12/22). After each close, for every name with a chart read except SPY and QQQ (those are
   graded by the Daily Chart Pick, _ta_pick.js), keeps one paper play at a time from the four-check rule (_play.js):
     - a call or put signal at a close opens a play that starts at the next session's open,
     - stop 1 ATR and target 1.5 ATR from that open on the share price (a day that touches both counts as the stop),
     - out at the close of the 5th session at the latest.
   The option result is an estimate: Black-Scholes on a strike nearest the entry open, about two weeks to expiry, with the
   name's 30-day implied volatility saved on the signal day, less a 3% trading cost. Not a fill, and the rule is untested.
   Nothing is ever removed or rewritten. Usage: node _play_record.js [snapDir=data/snap] [out=data/snap/play-record.json] */
const fs = require('fs');
const path = require('path');
const P = require('./_ta_pick.js');
const Play = require('./_play.js');

const COST = 0.03, DAYS_TO_EXP = 14;
const r2 = x => (x == null || !isFinite(x) ? null : Math.round(x * 100) / 100);
const r4 = x => (x == null || !isFinite(x) ? null : Math.round(x * 10000) / 10000);
function strikeFor(px) { const st = px < 25 ? 0.5 : px < 200 ? 1 : px < 500 ? 2.5 : 5; return Math.round(px / st) * st; }
function calDays(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }

// Grade one open play against daily bars. Returns the play updated (still open if its days have not all closed).
function grade(pl, bars) {
  const i0 = bars.findIndex(b => b.d > pl.signalDay);
  if (i0 < 0) return pl;
  const e = bars[i0], call = pl.side === 'call';
  const out = Object.assign({}, pl, { entryDay: e.d, entry: r2(e.o) });
  out.stop = r2(call ? e.o - Play.STOP_ATR * pl.atr : e.o + Play.STOP_ATR * pl.atr);
  out.target = r2(call ? e.o + Play.TARGET_ATR * pl.atr : e.o - Play.TARGET_ATR * pl.atr);
  out.strike = pl.exactStrike ? e.o : strikeFor(e.o);   // back-test: exact at-the-money (split-adjusted old prices of a few dollars made the listed-strike grid land far from the money)
  let exit = null;
  for (let k = 0; k < Play.HOLD && i0 + k < bars.length; k++) {
    const b = bars[i0 + k];
    const hitStop = call ? b.l <= out.stop : b.h >= out.stop, hitTgt = call ? b.h >= out.target : b.l <= out.target;
    if (hitStop) { exit = { day: b.d, px: out.stop, how: 'stop' }; break; }
    if (hitTgt) { exit = { day: b.d, px: out.target, how: 'target' }; break; }
    if (k === Play.HOLD - 1) exit = { day: b.d, px: b.c, how: 'time' };
  }
  if (!exit) { out.status = 'open'; out.daysDone = Math.min(Play.HOLD, bars.length - i0); return out; }
  const iv = pl.iv > 0 ? pl.iv : 0.3, T0 = DAYS_TO_EXP / 365, T1 = Math.max(0, DAYS_TO_EXP - calDays(e.d, exit.day)) / 365;
  const v0 = P.bs(e.o, out.strike, T0, iv, call), v1 = P.bs(exit.px, out.strike, T1, iv, call);
  Object.assign(out, { status: 'done', exitDay: exit.day, exitPx: r2(exit.px), how: exit.how,
    movePct: r2((exit.px / e.o - 1) * 100 * (call ? 1 : -1)), optIn: r2(v0), optOut: r2(v1),
    optPct: v0 > 0 ? r2((v1 / v0 - 1 - COST) * 100) : null, paper: v0 > 0 ? Math.round((v1 - v0 - COST * v0) * 100) : null });
  out.win = out.optPct != null ? out.optPct > 0 : null;
  delete out.daysDone;
  return out;
}

function summarize(plays) {
  const one = list => {
    const done = list.filter(p => p.status === 'done' && p.win != null);
    const wins = done.filter(p => p.win).length;
    return { graded: done.length, wins, losses: done.length - wins, winRate: done.length ? r4(wins / done.length) : null,
      paper: done.length ? done.reduce((a, p) => a + (p.paper || 0), 0) : null, open: list.filter(p => p.status === 'open').length };
  };
  const by = {}; [...new Set(plays.map(p => p.sym))].sort().forEach(s => { by[s] = one(plays.filter(p => p.sym === s)); });
  return { all: one(plays), bySym: by };
}

// Pure step for the test: prev record + { SYM: { bars, play } } + { SYM: iv30 } -> new record.
function step(prev, names, ivs, nowMs) {
  const rec = prev && Array.isArray(prev.plays) ? JSON.parse(JSON.stringify(prev)) : { startedOn: null, plays: [] };
  rec.rule = 'Four checks: call when all four lean up, put when all four lean down; in at the next open, stop 1 ATR, target 1.5 ATR, out within 5 sessions.';
  rec.label = 'not back-tested';
  Object.keys(names).sort().forEach(sym => {
    if (sym === 'SPY' || sym === 'QQQ') return;
    const n = names[sym]; if (!n || !Array.isArray(n.bars) || !n.play) return;
    rec.plays = rec.plays.map(p => (p.sym === sym && p.status !== 'done' ? grade(p, n.bars) : p));
    const pl = n.play;
    const busy = rec.plays.some(p => p.sym === sym && p.status !== 'done');
    const seen = rec.plays.some(p => p.sym === sym && p.signalDay >= pl.day);
    if (pl.side && !busy && !seen && pl.atr > 0) {
      if (!rec.startedOn) rec.startedOn = pl.day;
      rec.plays.push({ sym, side: pl.side, signalDay: pl.day, signalClose: pl.close, atr: pl.atr, iv: ivs[sym] || null, status: 'waiting' });
    }
  });
  rec.plays.sort((a, b) => (a.signalDay === b.signalDay ? a.sym.localeCompare(b.sym) : a.signalDay < b.signalDay ? 1 : -1));
  rec.summary = summarize(rec.plays);
  rec.updatedAt = nowMs;
  return rec;
}

module.exports = { grade, step, summarize, strikeFor };

if (require.main === module) {
  const dir = process.argv[2] || 'data/snap', outPath = process.argv[3] || path.join(dir, 'play-record.json');
  let prev = null; try { prev = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch (e) { prev = null; }
  let flow = null; try { flow = JSON.parse(fs.readFileSync(path.join(dir, 'options-flow.json'), 'utf8')); } catch (e) { flow = null; }
  const ivs = {}; if (flow && flow.detail) Object.keys(flow.detail).forEach(s => { ivs[s] = flow.detail[s].iv30 || null; });
  const names = {};
  let files = []; try { files = fs.readdirSync(path.join(dir, 'ta')).filter(f => f.endsWith('.json')); } catch (e) { files = []; }
  files.forEach(f => { try { const j = JSON.parse(fs.readFileSync(path.join(dir, 'ta', f), 'utf8')); names[j.sym] = { bars: j.bars, play: j.read && j.read.play }; } catch (e) { /* skip a bad file */ } });
  if (!Object.keys(names).length) { console.log('play-record: no name files, nothing to do'); process.exit(0); }
  const next = step(prev, names, ivs, Date.now());
  const strip = x => JSON.stringify(Object.assign({}, x, { updatedAt: 0 }));
  if (prev && strip(prev) === strip(next)) { console.log('play-record: unchanged'); process.exit(0); }
  fs.writeFileSync(outPath, JSON.stringify(next, null, 1) + '\n');
  console.log('play-record: ' + next.plays.length + ' plays, ' + next.summary.all.graded + ' graded, ' + next.summary.all.open + ' open');
}
