/* Back-test of the Pro play card's four-check rule (12/22), graded exactly like the paper record (_play_record.js):
   signal at a close -> in at the next open -> stop 1 ATR, target 1.5 ATR on the share price (both in one day = stop)
   -> out at the 5th session's close at the latest; one play at a time per name. The option result is an estimate:
   Black-Scholes on the strike nearest the entry open, 14 days to expiry, less a 3% trading cost. Past implied
   volatility is not available for single names, so it uses the name's 20-day realized volatility times 1.15
   (options usually price a little more movement than the past 20 days had), at least 15%. The strike is the exact entry
   open (12/26): rounding split-adjusted prices of a few dollars to listed strikes made fake +1,000% plays before 2010.
   A baseline runs the same grading with a random side (2 calls in 3, seeded) on the same names and days, to show
   whether the four checks pick direction better than chance.
   Usage: node _play_backtest.js bars.json [out=data/play-backtest.json]   (bars.json: { SYM: [{d,o,h,l,c}] }) */
const fs = require('fs');
const P = require('./_ta_pick.js');
const Y = require('./_play.js');
const R = require('./_play_record.js');

const IV_MULT = 1.15, IV_MIN = 0.15, SPLIT = '2019-01-01';

function rv20(rows, i) {
  if (i < 21) return null;
  const r = []; for (let k = i - 19; k <= i; k++) r.push(Math.log(rows[k].c / rows[k - 1].c));
  const m = r.reduce((a, x) => a + x, 0) / r.length;
  return Math.sqrt(r.reduce((a, x) => a + (x - m) * (x - m), 0) / (r.length - 1) * 252);
}
function run(sym, bars, sideFn) {
  const rows = P.indicators(bars), out = [];
  let busyUntil = null;
  for (let i = 200; i < rows.length - 1; i++) {
    if (busyUntil && rows[i].d < busyUntil) continue;
    const side = sideFn ? sideFn(rows[i]) : (Y.fourChecks(rows[i]) || {}).side;
    if (!side || !(rows[i].atr14 > 0)) continue;
    const iv = Math.max(IV_MIN, (rv20(rows, i) || 0.3) * IV_MULT);
    const g = R.grade({ sym, side, exactStrike: true, signalDay: rows[i].d, signalClose: rows[i].c, atr: rows[i].atr14, iv }, bars.slice(i, i + 8));
    if (g.status !== 'done') break;   // the newest one is still running
    out.push({ d: g.signalDay, side: g.side, how: g.how, move: g.movePct, opt: g.optPct });
    busyUntil = g.exitDay;
  }
  return out;
}
function stats(list) {
  if (!list.length) return { plays: 0 };
  let cum = 0, peak = 0, worst = 0;
  list.forEach(t => { cum += t.opt / 100; peak = Math.max(peak, cum); worst = Math.min(worst, cum - peak); });
  const r = x => Math.round(x * 100) / 100;
  return { plays: list.length, dirRight: r(list.filter(t => t.move > 0).length / list.length * 100), optUp: r(list.filter(t => t.opt > 0).length / list.length * 100),
    avgOpt: r(list.reduce((a, t) => a + t.opt, 0) / list.length), total: r(cum), worstRun: r(worst),
    calls: list.filter(t => t.side === 'call').length, puts: list.filter(t => t.side === 'put').length,
    stops: list.filter(t => t.how === 'stop').length, targets: list.filter(t => t.how === 'target').length };
}
function seeded(seed) {   // mulberry32: full-period 32-bit generator (the old multiply lost precision past 2^53 and cycled)
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function backtest(file, nowMs) {
  const names = {}, all = { early: [], late: [], last2: [] }, rnd = { early: [], late: [] }, coin = seeded(7);
  const cut2 = new Date(nowMs - 730 * 864e5).toISOString().slice(0, 10);
  Object.keys(file).sort().forEach(sym => {
    const bars = file[sym];
    if (!Array.isArray(bars) || bars.length < 260) return;
    const t = run(sym, bars);
    const early = t.filter(x => x.d < SPLIT), late = t.filter(x => x.d >= SPLIT), last2 = t.filter(x => x.d >= cut2);
    names[sym] = { from: bars[0].d, early: stats(early), late: stats(late), last2: stats(last2) };
    if (sym !== 'SPY' && sym !== 'QQQ') {
      all.early.push(...early); all.late.push(...late); all.last2.push(...last2);
      const r = run(sym, bars, row => (row.sma200 == null ? null : coin() < 2 / 3 ? 'call' : 'put'));
      rnd.early.push(...r.filter(x => x.d < SPLIT)); rnd.late.push(...r.filter(x => x.d >= SPLIT));
    }
  });
  return { updatedAt: nowMs, rule: 'four_checks', exit: 'stop 1 ATR, target 1.5 ATR, up to 5 sessions', ivProxy: '20-day realized volatility x ' + IV_MULT + ', at least ' + IV_MIN,
    strike: 'exact entry open', split: SPLIT, pooled: { early: stats(all.early), late: stats(all.late), last2: stats(all.last2) },
    random: { note: 'same grading, random side (2 calls in 3), every day a name is free', early: stats(rnd.early), late: stats(rnd.late) }, names };
}
module.exports = { run, stats, backtest, seeded };

if (require.main === module) {
  const file = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const out = backtest(file, Date.now());
  fs.writeFileSync(process.argv[3] || 'data/play-backtest.json', JSON.stringify(out, null, 1) + '\n');
  console.log('POOLED', JSON.stringify(out.pooled));
  console.log('RANDOM', JSON.stringify(out.random));
  Object.keys(out.names).forEach(s => console.log('NAME', s, out.names[s].from, JSON.stringify(out.names[s].late), JSON.stringify(out.names[s].early)));
}
