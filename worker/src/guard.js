// guard.js — pure helpers for the weekly retrain's promotion guard (worker pass-336). Tested by _test_retrain_guard.js.
//
// The question the guard answers: deploy the fresh fit (the candidate) or keep the live model (the incumbent)?
// Both must be judged on calls made BEFORE the outcome was known, on the same names and days, on a measure that
// does not depend on how often a model happens to call UP.
//
// What was wrong before:
//   pass 260: the candidate's walk-forward accuracy on this run's window vs the incumbent's accuracy stored from
//             its own, older run. Different windows, different base rates: the incumbent could not lose.
//   pass-335: both on the same window, but the incumbent was RE-SCORED with today's weights. The live update trains
//             on every graded call, so the incumbent had already learned from that window's outcomes (in sample),
//             and raw accuracy rewarded a constant call: on 11/29/2026 it called DOWN on all 1,881 test rows in a
//             window where 59.8% of names fell, scored 59.8% and was kept over the candidate's 46.6%. The same
//             incumbent's calls as it actually made them, live, on those 1,881 name-days: AUC 0.447, under the
//             candidate's 0.478.
// Now: the incumbent is scored on its own journaled calls (logged before the outcome), the candidate on its
// walk-forward predictions, both on the name-days they share, by AUC (unchanged by any shift in a model's level).

export const GUARD_TOL_AUC = 0.01;     // promote unless the candidate ranks clearly worse than the live record
export const GUARD_MIN_MATCHED = 300;  // name-days both models must share before the live record is evidence
export const RECOVERY_AUC = 0.45;      // a deployed model ranking this far below chance gets a daily fresh attempt

// Area under the ROC curve: the chance that a name that rose was scored above one that did not (ties count half).
// 0.5 = no ranking skill. Adding a constant to every score does not change it. null when one class is missing.
export function auc(ps, ys) {
  const n = Math.min(ps.length, ys.length);
  let pos = 0;
  for (let i = 0; i < n; i++) if (ys[i] === 1) pos++;
  const neg = n - pos;
  if (!pos || !neg) return null;
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  order.sort((a, b) => ps[a] - ps[b]);
  let rankSum = 0;
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && ps[order[j + 1]] === ps[order[i]]) j++;
    const rank = (i + j) / 2 + 1;   // mid-rank for ties
    for (let k = i; k <= j; k++) if (ys[order[k]] === 1) rankSum += rank;
    i = j + 1;
  }
  return (rankSum - pos * (pos + 1) / 2) / (pos * neg);
}

// One model's calls against the outcomes: how often it called UP, its hit rate, what its own up/down mix would hit
// at random (pass 350), the difference (skill), and the AUC.
export function mixStats(ps, ys) {
  const n = Math.min(ps.length, ys.length);
  if (!n) return null;
  let up = 0, called = 0, hit = 0;
  for (let i = 0; i < n; i++) {
    const c = ps[i] >= 0.5 ? 1 : 0;
    if (ys[i] === 1) up++;
    if (c) called++;
    if (c === ys[i]) hit++;
  }
  const u = up / n, c = called / n, acc = hit / n, chance = c * u + (1 - c) * (1 - u);
  const a = auc(ps, ys);
  const r4 = x => +x.toFixed(4);
  return { n, up_rate: r4(u), called_up: r4(c), acc: r4(acc), chance: r4(chance), skill: r4(acc - chance), auc: a == null ? null : r4(a) };
}

// The live model's own calls, keyed "SYM|YYYYMMDD": the probability it published when it made the call. Calls
// logged on a closed day (copies of the prior session, pass-335) are left out. One call per name per session; a
// duplicate keeps the latest.
export function liveCallMap(journal, isClosedDay) {
  const m = new Map();
  for (const e of (Array.isArray(journal) ? journal : [])) {
    if (!e || !e.sym || !e.dayKey) continue;
    if (typeof isClosedDay === 'function' && isClosedDay(e.dayKey)) continue;
    const p = (typeof e.predProb === 'number' && isFinite(e.predProb)) ? e.predProb
      : ((typeof e.predProbRaw === 'number' && isFinite(e.predProbRaw)) ? e.predProbRaw : null);
    if (p == null) continue;
    m.set(e.sym + '|' + e.dayKey, p);
  }
  return m;
}

// rows: the walk-forward test window, [{ sym, dayKey, y, pc }] with pc = the candidate's prediction.
// live: liveCallMap(journal). Returns both models' stats on the name-days they share.
export function compareOnSharedCalls(rows, live) {
  const pc = [], pi = [], ys = [];
  let from = null, to = null;
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || (r.y !== 0 && r.y !== 1) || typeof r.pc !== 'number') continue;
    const p = live && live.get(r.sym + '|' + r.dayKey);
    if (typeof p !== 'number') continue;
    pc.push(r.pc); pi.push(p); ys.push(r.y);
    if (from == null || r.dayKey < from) from = r.dayKey;
    if (to == null || r.dayKey > to) to = r.dayKey;
  }
  return { matched_n: ys.length, from, to, candidate: mixStats(pc, ys), incumbent_live: mixStats(pi, ys) };
}

// The decision. cmp = compareOnSharedCalls(...). hasIncumbent = a trained live model exists.
export function guardDecision(cmp, hasIncumbent) {
  if (!hasIncumbent) return { promote: true, reason: 'no live model to compare with: deploying the new fit' };
  const c = cmp && cmp.candidate, i = cmp && cmp.incumbent_live;
  if (!cmp || cmp.matched_n < GUARD_MIN_MATCHED || !c || !i || c.auc == null || i.auc == null) {
    return { promote: true, reason: 'the live model has too few calls of its own on this window (' + (cmp ? cmp.matched_n : 0) +
      ' shared name-days, ' + GUARD_MIN_MATCHED + ' needed): deploying the new fit' };
  }
  const tail = ' on ' + cmp.matched_n + ' shared name-days, calls made before the outcome (AUC; 0.5 = no skill)';
  if (c.auc >= i.auc - GUARD_TOL_AUC) {
    return { promote: true, reason: 'PROMOTED: new fit ranks ' + c.auc.toFixed(4) + ' vs the live model’s own calls ' + i.auc.toFixed(4) + tail };
  }
  return { promote: false, reason: 'KEPT the live model: its own calls rank ' + i.auc.toFixed(4) + ' vs the new fit ' + c.auc.toFixed(4) + tail };
}

// ---- Significance for a backtest whose rows overlap (pass-336) ----
// A walk-forward test is ~24 sessions x ~80 names of 5-day outcomes. Neighbouring days share most of their outcome
// and names move together, so its ~1,900 rows are nowhere near 1,900 independent trials; a z-test on the row count
// calls luck "significant" (the pass-306 false positive). The unit here is the ET week: each week's hit rate minus
// what that week's own up/down mix would hit at random (pass 350), then a one-sample t-test across the weeks.

// Monday (YYYYMMDD) of the week a YYYYMMDD day falls in.
export function weekKey(dayKey) {
  const y = Math.floor(dayKey / 10000), m = Math.floor(dayKey / 100) % 100, d = dayKey % 100;
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
}

function lnGamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}
// Regularized incomplete beta I_x(a, b), continued fraction (Lentz).
function betaInc(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x > (a + 1) / (a + b + 2)) return 1 - betaInc(1 - x, b, a);
  const TINY = 1e-300;
  let f = 1, c = 1, d = 1 - (a + b) * x / (a + 1);
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d; f = d;
  for (let m = 1; m <= 200; m++) {
    let num = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 + num * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + num / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; f *= d * c;
    num = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + num * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + num / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d;
    const delta = d * c; f *= delta;
    if (Math.abs(delta - 1) < 1e-12) break;
  }
  return front * f / a;
}
// P(T > t) for Student's t with df degrees of freedom (one-sided).
export function tUpperP(t, df) {
  if (!(df > 0) || !isFinite(t)) return null;
  const tail = 0.5 * betaInc(df / (df + t * t), df / 2, 0.5);
  return t >= 0 ? tail : 1 - tail;
}

// rows: [{ dayKey, p, y }]. Weeks with fewer than half the median week's rows are partial and left out (pass 349).
export function weeklySkill(rows) {
  const by = new Map();
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.dayKey || typeof r.p !== 'number' || (r.y !== 0 && r.y !== 1)) continue;
    const k = weekKey(r.dayKey);
    let w = by.get(k);
    if (!w) { w = { week: k, n: 0, up: 0, called: 0, hit: 0 }; by.set(k, w); }
    const c = r.p >= 0.5 ? 1 : 0;
    w.n++; w.up += r.y; w.called += c; if (c === r.y) w.hit++;
  }
  const all = [...by.values()].sort((a, b) => a.week - b.week);
  if (!all.length) return null;
  const sizes = all.map(w => w.n).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  const weeks = all.map(w => {
    const u = w.up / w.n, c = w.called / w.n, hit = w.hit / w.n, chance = c * u + (1 - c) * (1 - u);
    return { week: w.week, n: w.n, hit_rate: +hit.toFixed(4), chance_rate: +chance.toFixed(4), skill: +(hit - chance).toFixed(4), partial: w.n < median / 2 };
  });
  const full = weeks.filter(w => !w.partial).map(w => w.skill);
  const k = full.length;
  const mean = k ? full.reduce((a, b) => a + b, 0) / k : null;
  let se = null, t = null, p = null;
  if (k >= 2) {
    const v = full.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (k - 1);
    se = Math.sqrt(v / k);
    if (se > 0) { t = mean / se; p = tUpperP(t, k - 1); }
  }
  return { weeks: k, weeks_partial: weeks.length - k, mean_weekly_skill: mean == null ? null : +mean.toFixed(4), mean_weekly_skill_se: se == null ? null : +se.toFixed(4),
    t: t == null ? null : +t.toFixed(3), df: k >= 2 ? k - 1 : null, p_one_sided: p == null ? null : +p.toFixed(4),
    beats_95: k >= 4 && mean > 0 && p != null && p < 0.05, by_week: weeks };
}
