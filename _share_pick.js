/* Share rule paper record (12/22): the second rule on the Pick page. Shares only, SPY and QQQ, never options and never a
   real trade. Fully separate from the Daily Chart Pick: it reads the same bars file but never touches ta-pick.json.

   Rule, fixed before the record started (back-test: _share_backtest.py, data/share-pick-backtest.json):
   - Close position = (close - low) / (high - low) of the finished day.
   - Not holding and close position under BUY_UNDER: buy at the next session's open.
   - Holding and close position over SELL_OVER: sell at the next session's open. No stop, no target.
   - Result = exit / entry - 1, less COST for the round trip. One position per name.
   The record starts with the first signal after the file is created. Past signals are never filled in. A missed run is
   caught up from the bars in order, and a signal first logged after its own buy time is marked late.
   Side note only: optPct is what an at-the-money one-week call bought at the same open would have made by estimate
   (out at the rule's exit or the third close, whichever is first; same pricing and 3% cost as the option record).
   Usage: node _share_pick.js [bars=/tmp/ta-bars.json] [state=data/snap/share-pick.json] */
const fs = require('fs');
const T = require('./_ta_pick.js');
const P = require('./js/pick-plan.js');

const RULE = { buyUnder: 0.2, sellOver: 0.8, costPct: 0.02, startUsd: 10000, minGraded: 30 };
const NAMES = { SPY: 'VIX', QQQ: 'VXN' };
const OPT = { dteCal: 7, ivMult: 0.9, cost: 0.03, maxHold: 3 };

const round = (x, n) => (x == null || !isFinite(x) ? null : Math.round(x * Math.pow(10, n)) / Math.pow(10, n));
function closePos(b) { return b.h > b.l ? (b.c - b.l) / (b.h - b.l) : 0.5; }
function volOn(vol, d) { let v = null; for (const b of vol || []) { if (b.d > d) break; v = b.c; } return v; }

function optionNote(tr, bars, vol) {
  const ei = bars.findIndex(b => b.d === tr.entryDay), xi = bars.findIndex(b => b.d === tr.exitDay);
  const v0 = volOn(vol, tr.signalDay);
  if (ei < 0 || xi < 0 || !v0) return null;
  const early = xi - ei < OPT.maxHold, j = early ? xi : ei + OPT.maxHold - 1;
  const px = early ? bars[j].o : bars[j].c, v1 = volOn(vol, bars[j].d) || v0;
  const S0 = bars[ei].o, K = Math.round(S0), T0 = OPT.dteCal / 365;
  const used = (Date.parse(bars[j].d) - Date.parse(bars[ei].d)) / 864e5 + (early ? 0 : 0.75);
  const p0 = T.bs(S0, K, T0, v0 / 100 * OPT.ivMult, true), p1 = T.bs(px, K, Math.max(T0 - used / 365, 0.5 / 365), v1 / 100 * OPT.ivMult, true);
  return p0 > 0.05 ? round(((p1 - p0) / p0 - OPT.cost) * 100, 1) : null;
}

const active = (s, sym) => s.trades.find(t => t.sym === sym && t.status !== 'done') || null;

// One finished day for one name.
function step(s, sym, b, bars, vol, nowMs) {
  const pos = closePos(b);
  let tr = active(s, sym);
  if (tr && tr.status === 'buying' && b.d > tr.signalDay) Object.assign(tr, { status: 'holding', entryDay: b.d, entry: round(b.o, 4) });
  else if (tr && tr.status === 'selling' && b.d > tr.sellSignalDay) {
    Object.assign(tr, { status: 'done', exitDay: b.d, exit: round(b.o, 4) });
    tr.retPct = round((tr.exit / tr.entry - 1) * 100 - RULE.costPct, 3);
    tr.optPct = optionNote(tr, bars, vol);
    tr = null;
  }
  let signal = 'none';
  if (tr && tr.status === 'holding' && pos > RULE.sellOver) { tr.status = 'selling'; tr.sellSignalDay = b.d; tr.sellPos = round(pos, 3); signal = 'sell'; }
  else if (!tr && pos < RULE.buyUnder) {
    const buyDay = P.nextSession(b.d), now = P.phase(nowMs);
    const late = now.today > buyDay || (now.today === buyDay && now.hm >= 930);
    s.trades.push({ sym, status: 'buying', signalDay: b.d, buyPos: round(pos, 3), signalClose: b.c, late });
    signal = 'buy';
  }
  s.names[sym] = { day: b.d, o: b.o, h: b.h, l: b.l, c: b.c, pos: round(pos, 3), signal };
}

function sumUp(s) {
  const all = {};
  Object.keys(NAMES).concat('ALL').forEach(sym => {
    const mine = s.trades.filter(t => sym === 'ALL' || t.sym === sym), done = mine.filter(t => t.status === 'done');
    const wins = done.filter(t => t.retPct > 0).length;
    const opts = done.filter(t => t.optPct != null);
    all[sym] = { graded: done.length, active: mine.length - done.length, wins, losses: done.length - wins,
      winRate: done.length ? Math.round(wins / done.length * 100) : null,
      avgPct: done.length ? round(done.reduce((a, t) => a + t.retPct, 0) / done.length, 2) : null,
      optAvgPct: opts.length ? round(opts.reduce((a, t) => a + t.optPct, 0) / opts.length, 1) : null, optN: opts.length };
  });
  // $10,000 in the rule against $10,000 bought at the same first open and held. Price only, dividends left out of both.
  let r = 0, h = 0, any = false;
  Object.keys(NAMES).forEach(sym => {
    const inn = s.trades.filter(t => t.sym === sym && t.entry), n = s.names[sym];
    if (!inn.length || !n) return;
    let usd = RULE.startUsd;
    inn.forEach(t => { usd *= t.status === 'done' ? 1 + t.retPct / 100 : n.c / t.entry; });
    Object.assign(all[sym], { since: inn[0].entryDay, asOf: n.day, ruleUsd: Math.round(usd), holdUsd: Math.round(RULE.startUsd * n.c / inn[0].entry) });
    r += all[sym].ruleUsd; h += all[sym].holdUsd; any = true;
  });
  if (any) Object.assign(all.ALL, { ruleUsd: r, holdUsd: h });
  return all;
}

function update(prev, file, nowMs) {
  const s = prev ? JSON.parse(JSON.stringify(prev)) : { startedOn: null, lastDay: null, names: {}, trades: [] };
  let changed = false;
  if (!file || !file.bars) return { state: s, changed };
  Object.keys(NAMES).forEach(sym => {
    const bars = T.finished(file.bars[sym], nowMs), vol = T.finished(file.bars[NAMES[sym]] || [], nowMs);
    if (!bars.length) return;
    const seen = s.names[sym] && s.names[sym].day;
    // First run: read the newest finished day only, so nothing from the past enters the record.
    const fresh = seen ? bars.filter(b => b.d > seen) : bars.slice(-1);
    fresh.forEach(b => { step(s, sym, b, bars, vol, nowMs); changed = true; });
  });
  if (!changed) return { state: s, changed };
  const days = Object.keys(s.names).map(k => s.names[k].day).sort();
  s.lastDay = Object.keys(s.names).length === Object.keys(NAMES).length ? days[0] : null;   // the name that is furthest behind
  if (!s.startedOn) s.startedOn = days[days.length - 1];
  s.rule = RULE; s.updatedAt = nowMs; s.summary = sumUp(s);
  return { state: s, changed };
}

module.exports = { RULE, closePos, update, sumUp };

if (require.main === module) {
  const barsPath = process.argv[2] || '/tmp/ta-bars.json', statePath = process.argv[3] || 'data/snap/share-pick.json';
  let file, prev = null;
  try { file = JSON.parse(fs.readFileSync(barsPath, 'utf8')); } catch (e) { console.log('no bars: ' + e.message); process.exit(0); }
  if (fs.existsSync(statePath)) {
    // A record that cannot be read is left alone, never started over.
    try { prev = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch (e) { console.log('share record unreadable, left as is: ' + e.message); process.exit(1); }
  }
  const r = update(prev, file, Date.now());
  if (r.changed) { fs.writeFileSync(statePath, JSON.stringify(r.state)); console.log('wrote ' + statePath + ' lastDay ' + r.state.lastDay); }
  else console.log('no new session: ' + statePath + ' left as is');
}
