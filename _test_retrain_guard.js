// _test_retrain_guard.js — the weekly retrain's promotion guard (worker pass-336) and the level reset (pass-335).
//
// History of the guard:
//   pass 260  candidate's walk-forward accuracy on this run's window vs the incumbent's accuracy stored from its own
//             older run (0.6019 then, when ~60% of names rose). The incumbent could not lose; its intercept stayed
//             wherever the pre-pass-333 live updates left it (~98% of calls DOWN, 11/17-11/27/2026).
//   pass-335  same window for both, but the incumbent was RE-SCORED with today's weights: in sample (the live update
//             trains on every graded call) and by raw accuracy, which rewards a constant call. On 11/29/2026 it called
//             DOWN on all 1,881 test rows of a window where 59.8% fell, scored 0.5976 and was kept over the candidate's
//             0.4662, while its calls as actually made live on those name-days ranked at AUC 0.447 (candidate 0.478).
//   pass-336  the incumbent is judged on its own journaled calls, the candidate on its walk-forward predictions, on
//             the name-days they share, by AUC (worker/src/guard.js).
//
// 1) guard.js on its own. 2) The kept-incumbent level reset, pulled out of the source. 3) Three full retrains through
// the Worker's real POST /brain/bootstrap on synthetic prices whose last 40 sessions fall: no live record (new fit
// deploys), a live record that ranked badly (new fit deploys although the re-scored incumbent "wins" on accuracy: the
// 11/29 case), a live record that ranked well (incumbent kept, level reset). The same runs check that a retrain
// stores finished sessions' bars as final.
// Run: node _test_retrain_guard.js   (exits 1 on any failure)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log('FAIL: ' + msg); } }
const src = fs.readFileSync(path.join(__dirname, 'worker', 'src', 'index.js'), 'utf8');
function grab(header, from) {
  const i = src.indexOf(header, from || 0);
  if (i < 0) throw new Error('not found: ' + header);
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') { depth--; if (depth === 0) break; } }
  return src.slice(i, j + 1);
}

// A fixed clock: Wed 2026-10-28, 3:00 PM ET (EDT = UTC-4), an NYSE session in progress.
const RealDate = Date;
let NOW = RealDate.UTC(2026, 9, 28, 19, 0);
class FakeDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(NOW); else super(...a); }
  static now() { return NOW; }
}
globalThis.Date = FakeDate;

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-guard-'));
  const wsrc = path.join(__dirname, 'worker', 'src');
  for (const f of fs.readdirSync(wsrc)) if (f.endsWith('.js')) fs.copyFileSync(path.join(wsrc, f), path.join(tmp, f.replace(/\.js$/, '.mjs')));
  for (const f of fs.readdirSync(tmp)) fs.writeFileSync(path.join(tmp, f), fs.readFileSync(path.join(tmp, f), 'utf8').replace(/from '\.\/(\w+)\.js'/g, "from './$1.mjs'"));

  // ---------- 1) guard.js ----------
  const G = await import(pathToFileURL(path.join(tmp, 'guard.mjs')).href);
  {
    ok(G.auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1]) === 1 && G.auc([0.9, 0.8, 0.2, 0.1], [0, 0, 1, 1]) === 0, 'AUC: perfect ranking is 1, reversed is 0');
    ok(G.auc([0.5, 0.5, 0.5, 0.5], [0, 1, 0, 1]) === 0.5, 'AUC: a constant score is 0.5 (ties count half)');
    ok(Math.abs(G.auc([0.1, 0.4, 0.35, 0.8], [0, 0, 1, 1]) - 0.75) < 1e-12, 'AUC: the textbook 4-point case is 0.75');
    ok(G.auc([0.2, 0.3], [1, 1]) === null && G.auc([], []) === null, 'AUC: undefined when one class is missing');
    let seed = 5;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const ys = [], z = [];
    for (let i = 0; i < 800; i++) { const y = rnd() < 0.4 ? 1 : 0; ys.push(y); z.push((y ? 0.3 : 0) + 2 * (rnd() - 0.5)); }
    const sg = (x, d) => 1 / (1 + Math.exp(-(x + d)));
    const a0 = G.auc(z.map(x => sg(x, 0)), ys), aDown = G.auc(z.map(x => sg(x, -3)), ys), aUp = G.auc(z.map(x => sg(x, 2)), ys);
    ok(Math.abs(a0 - aDown) < 1e-12 && Math.abs(a0 - aUp) < 1e-12 && a0 > 0.52, 'AUC does not move when the whole model is shifted down or up (' + a0.toFixed(4) + ')');
    // ...while raw accuracy does: the all-DOWN version "hits" the share that fell.
    const mDown = G.mixStats(z.map(x => sg(x, -6)), ys);
    ok(mDown.called_up === 0 && Math.abs(mDown.acc - (1 - mDown.up_rate)) < 1e-9 && mDown.skill === 0, 'a constant DOWN call scores the share that fell (' + mDown.acc + ') and zero skill against its own mix');
    const m = G.mixStats([0.6, 0.4, 0.7, 0.2], [1, 0, 0, 0]);
    ok(m.n === 4 && m.up_rate === 0.25 && m.called_up === 0.5 && m.acc === 0.75 && m.chance === 0.5 && m.skill === 0.25, 'mixStats: hit rate, own-mix chance and skill');
    const live = G.liveCallMap([
      { sym: 'A', dayKey: 20261020, predProb: 0.3, predProbRaw: 0.6 }, { sym: 'A', dayKey: 20261126, predProb: 0.9 },
      { sym: 'B', dayKey: 20261020, predProbRaw: 0.7 }, { sym: 'C', predProb: 0.5 }, null, { sym: 'A', dayKey: 20261020, predProb: 0.35 }],
      k => k === 20261126);
    ok(live.size === 2 && live.get('A|20261020') === 0.35 && live.get('B|20261020') === 0.7 && !live.has('A|20261126'), 'live calls: the published probability, latest per name-day, closed-day copies and undated calls left out');
    const rows = [], jr = [];
    for (let i = 0; i < 400; i++) { const y = i % 2; rows.push({ sym: 'S' + i, dayKey: 20261020, y, pc: y ? 0.6 : 0.4 }); if (i < 350) jr.push({ sym: 'S' + i, dayKey: 20261020, predProb: y ? 0.4 : 0.6 }); }
    const cmp = G.compareOnSharedCalls(rows, G.liveCallMap(jr));
    ok(cmp.matched_n === 350 && cmp.candidate.auc === 1 && cmp.incumbent_live.auc === 0 && cmp.from === 20261020, 'both models are scored on the name-days they share (' + cmp.matched_n + ')');
    ok(G.guardDecision(cmp, true).promote === true && /PROMOTED/.test(G.guardDecision(cmp, true).reason), 'a better-ranking new fit is promoted');
    const flip = { matched_n: 350, candidate: { auc: 0.48 }, incumbent_live: { auc: 0.52 } };
    ok(G.guardDecision(flip, true).promote === false && /KEPT/.test(G.guardDecision(flip, true).reason), 'a live record ranking clearly better (0.52 vs 0.48) keeps the incumbent');
    ok(G.guardDecision({ matched_n: 350, candidate: { auc: 0.495 }, incumbent_live: { auc: 0.50 } }, true).promote === true, 'inside the tolerance the new fit deploys');
    ok(G.guardDecision({ matched_n: 120, candidate: { auc: 0.2 }, incumbent_live: { auc: 0.9 } }, true).promote === true, 'under ' + G.GUARD_MIN_MATCHED + ' shared name-days the live record is not evidence: the new fit deploys');
    ok(G.guardDecision(cmp, false).promote === true && /no live model/.test(G.guardDecision(cmp, false).reason), 'no live model: the new fit deploys');

    // significance by week (the unit that is roughly independent), not by row
    ok(Math.abs(G.tUpperP(2.132, 4) - 0.05) < 5e-4 && Math.abs(G.tUpperP(6.314, 1) - 0.05) < 5e-4 && Math.abs(G.tUpperP(1.645, 1e5) - 0.05) < 5e-4 && Math.abs(G.tUpperP(-2.132, 4) - 0.95) < 5e-4,
      'Student t upper tail matches the table (df 1, 4, large)');
    ok(G.weekKey(20261129) === 20261123 && G.weekKey(20261130) === 20261130 && G.weekKey(20270101) === 20261228, 'a day maps to its Monday (across month and year ends)');
    const days = [20261019, 20261020, 20261021, 20261022, 20261023, 20261026, 20261027, 20261028, 20261029, 20261030, 20261102, 20261103, 20261104, 20261105, 20261106,
      20261109, 20261110, 20261111, 20261112, 20261113, 20261116, 20261117, 20261118, 20261119, 20261120];
    // (a) the 11/29 shape: DOWN on everything in a falling market. ~60% "accuracy", a huge row-count z, zero skill.
    const allDown = [];
    for (const d of days) for (let i = 0; i < 80; i++) allDown.push({ dayKey: d, p: 0.2 + 0.001 * i, y: rnd() < 0.4 ? 1 : 0 });
    const wa = G.weeklySkill(allDown);
    const accA = allDown.filter(r => r.y === 0).length / allDown.length, zRawA = (accA - 0.5) / Math.sqrt(0.25 / allDown.length);
    ok(zRawA > 5 && wa.weeks === 5 && wa.mean_weekly_skill === 0 && wa.beats_95 === false, 'a constant DOWN call in a falling window: row-count z ' + zRawA.toFixed(1) + ' against 50%, but weekly skill against its own mix is exactly 0');
    // (b) one lucky week out of five does not make skill
    const lucky = [];
    for (const d of days) for (let i = 0; i < 80; i++) { const y = rnd() < 0.5 ? 1 : 0; const good = d >= 20261102 && d <= 20261106; lucky.push({ dayKey: d, p: (good ? (y ? 0.7 : 0.3) : (rnd() < 0.5 ? 0.7 : 0.3)), y }); }
    const wb = G.weeklySkill(lucky);
    const accB = lucky.filter(r => (r.p >= 0.5 ? 1 : 0) === r.y).length / lucky.length, zRawB = (accB - 0.5) / Math.sqrt(0.25 / lucky.length);
    ok(zRawB > 5 && wb.beats_95 === false && wb.p_one_sided > 0.05, 'one perfect week in five: row-count z ' + zRawB.toFixed(1) + ' ("significant"), weekly t ' + wb.t + ' (p ' + wb.p_one_sided + '): not skill');
    // (c) a modest edge present in every one of 8 weeks is
    const steady = [];
    const days8 = days.concat([20261123, 20261124, 20261125, 20261127, 20261130, 20261201, 20261202, 20261203, 20261204, 20261207, 20261208, 20261209, 20261210, 20261211]);
    for (const d of days8) for (let i = 0; i < 80; i++) { const y = rnd() < 0.5 ? 1 : 0; steady.push({ dayKey: d, p: rnd() < 0.58 ? (y ? 0.7 : 0.3) : (y ? 0.3 : 0.7), y }); }
    const wc = G.weeklySkill(steady);
    ok(wc.weeks === 8 && wc.beats_95 === true && wc.mean_weekly_skill > 0.04, 'the same edge every week for 8 weeks passes (mean weekly skill ' + wc.mean_weekly_skill + ', t ' + wc.t + ')');
    // (d) a thin week is partial and left out; under 4 full weeks nothing passes
    const thin = steady.filter(r => r.dayKey < 20261109).concat([{ dayKey: 20261109, p: 0.7, y: 1 }]);
    const wd = G.weeklySkill(thin);
    ok(wd.weeks === 3 && wd.weeks_partial === 1 && wd.beats_95 === false, 'a week with a handful of rows is partial; three full weeks cannot pass');
  }

  // ---------- 2) the kept-incumbent reset, in isolation ----------
  {
    const helpers = ['function sigmoid(x) {', 'function plattLogit(p) {', 'function applyPlatt(rawProb, platt) {', 'function applySymBias(p, sym, model) {', 'function levelReset(model, platt, examples) {'].map(h => grab(h)).join('\n');
    const levelReset = new Function(helpers + '\nreturn levelReset;')();
    const run = (promote, m, pl, ex) => levelReset(m, pl, ex);
    let seed = 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const ex = [];
    for (let i = 0; i < 4000; i++) {
      const f = Array.from({ length: 22 }, (_, k) => (k === 21 ? 1 : k >= 15 && k !== 19 ? 0.5 : rnd()));
      ex.push({ features: f, label: rnd() < 0.47 ? 1 : 0, sym: 'S' + (i % 40) });
    }
    const stuck = { weights: Array.from({ length: 22 }, (_, k) => (k === 21 ? -0.16 : (rnd() - 0.5) * 0.4)), bias: -1.6, symBias: {} };
    const platt = { a: 0.9, b: 0.25 };
    const r = run(false, stuck, platt, ex);
    ok(r && Math.abs(r.mean_published_after - 0.47) < 0.002, 'kept incumbent: the published chain now averages the window up-rate (' + (r && r.mean_published_after) + ' vs 0.47)');
    ok(r && r.mean_published_before < 0.3 && r.delta > 0.5, 'it was stuck low before (' + (r && r.mean_published_before) + ') and the intercept rose by ' + (r && r.delta));
    ok(Math.abs(stuck.bias - r.bias_after) < 1e-3 && r.bias_after > r.bias_before, 'the model object carries the new intercept');
    // a new fit whose calibration step dragged its level down (b = -0.40, the 11/29/2026 case) is reset the same way
    const fresh = { weights: Array.from({ length: 22 }, () => 0.01), bias: -0.08, symBias: {} };
    const r2 = run(true, fresh, { a: 0.86, b: -0.4 }, ex);
    ok(r2 && r2.mean_published_before < 0.42 && Math.abs(r2.mean_published_after - 0.47) < 0.002 && r2.delta > 0.2, 'a new fit pulled low by its calibration fit is reset too (' + (r2 && r2.mean_published_before) + ' -> ' + (r2 && r2.mean_published_after) + ')');
    ok(run(false, null, platt, ex) === null && run(false, stuck, platt, []) === null, 'nothing to reset without a model or without examples');
  }

  // ---------- 3) end to end through the real route ----------
  // 260 sessions ending "today" (Wed 10/28/2026): prices drift up for 220 sessions, then fall for the last 40, so the
  // test window is mostly DOWN and a model that calls DOWN on everything "hits" most of it.
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const stamps = [];
  for (let t = RealDate.UTC(2026, 9, 28, 13, 30); stamps.length < 260; t -= 86400000) { const d = new RealDate(t).getUTCDay(); if (d !== 0 && d !== 6) stamps.unshift(t / 1000); }
  const series = {};
  globalThis.fetch = async (u) => {
    const m = /\/v8\/finance\/chart\/([^?]+)\?range=(\w+)&interval=1d/.exec(String(u));
    if (!m) return new Response('{}', { status: 404 });
    const sym = decodeURIComponent(m[1]);
    if (!series[sym]) {
      const o = [], h = [], l = [], c = [], v = [];
      let px = 50 + rnd() * 150;
      for (let k = 0; k < stamps.length; k++) {
        const drift = k < 220 ? 0.001 : -0.004;
        const op = px, cl = px * (1 + drift + 0.016 * gauss());
        o.push(op); c.push(cl); h.push(Math.max(op, cl) * (1 + 0.006 * rnd())); l.push(Math.min(op, cl) * (1 - 0.006 * rnd())); v.push(Math.round(1e6 * (0.5 + rnd())));
        px = cl;
      }
      series[sym] = { ts: stamps, o, h, l, c, v };
    }
    const s = series[sym];
    return new Response(JSON.stringify({ chart: { result: [{ meta: {}, timestamp: s.ts, indicators: { quote: [{ open: s.o, high: s.h, low: s.l, close: s.c, volume: s.v }] } }] } }), { status: 200 });
  };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const kv = new Map();
  const env = { ADMIN_TOKEN: 'abc123', BRAIN_KV: {
    get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); },
    delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [] }) } };
  const W = (await import(pathToFileURL(path.join(tmp, 'index.mjs')).href)).default;
  const dayKeyOf = t => { const d = new RealDate(t * 1000); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
  // The live model's journal: one call per name per session over the last 70 sessions. good=true ranks the names
  // that went on to rise above the ones that fell (probabilities all under 0.5: it still calls DOWN on everything).
  const journalFor = good => {
    const out = [];
    for (const sym of Object.keys(series)) {
      const s = series[sym];
      for (let i = s.ts.length - 70; i + 5 < s.ts.length; i++) {
        const rose = s.c[i + 5] > s.c[i];
        const p = (rose === good ? 0.42 : 0.22) + 0.04 * rnd();
        out.push({ id: 'w-' + sym + '-' + i, ts: s.ts[i] * 1000 + 6.5 * 3600e3, sym, entryPx: s.c[i], predProb: p, predProbRaw: p, dayKey: dayKeyOf(s.ts[i]) });
      }
    }
    return out;
  };
  const seedKV = journal => {
    kv.clear();
    // the stuck incumbent: no signal in its weights, intercept far too low, so today it calls DOWN on everything
    kv.set('model_v1', JSON.stringify({ weights: Array.from({ length: 22 }, (_, k) => (k === 21 ? -0.16 : 0)), bias: -1.7, n_trained: 18000, lr: 0.05, l2: 0.01, version: 1, symBias: {} }));
    kv.set('platt_v1', JSON.stringify({ a: 0.9, b: 0.2, fittedAt: 1 }));
    kv.set('champions_v1', JSON.stringify({ champion: 'A_balanced', champion_wf_acc: 0.6019, promoted: true }));
    if (journal) kv.set('journal_v1', JSON.stringify(journal));
  };
  const retrain = async () => {
    const waits = [];
    const r = await W.fetch(new Request('https://w.test/brain/bootstrap', { method: 'POST', headers: { Authorization: 'Bearer abc123', 'CF-Connecting-IP': '9.9.9.9' } }), env, { waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    const body = await r.json().catch(() => null);
    return { status: r.status, body, champs: JSON.parse(kv.get('champions_v1')), model: JSON.parse(kv.get('model_v1')), bars: JSON.parse(kv.get('bars_history_v1')) };
  };
  const todayKey = 20261028;
  let ipN = 0;

  // Run A: no live record at all.
  seedKV(null);
  const A = await retrain();
  ok(A.status === 200 && A.body && A.body.ok, 'A: retrain ran (' + A.status + ')');
  ok(Object.keys(series).length >= 60, 'synthetic history served for ' + Object.keys(series).length + ' symbols');
  ok(A.champs.guard_version === 3 && A.champs.promoted === true && /too few calls of its own/.test(A.champs.promote_reason), 'A: no journal -> the new fit deploys: ' + A.champs.promote_reason);
  ok(A.champs.guard && A.champs.guard.matched_n === 0 && A.champs.guard.metric === 'auc', 'A: the record says nothing was matched');
  ok(A.model.bias !== -1.7, 'A: the stuck model is gone (intercept ' + A.model.bias.toFixed(3) + ')');
  ok(typeof A.champs.champion_wf_auc === 'number' && A.champs.candidate_wf && typeof A.champs.candidate_wf.called_up === 'number', 'A: the new fit’s own mix and AUC are on the record (AUC ' + A.champs.champion_wf_auc + ', called UP ' + (A.champs.candidate_wf && A.champs.candidate_wf.called_up) + ')');
  // bars: a retrain stores finished sessions final; today's bar (3 PM ET, session open) is not final yet
  const spyA = A.bars.SPY || A.bars[Object.keys(A.bars)[0]];
  const pastA = spyA.filter(b => b.dayKey < todayKey), todayA = spyA.filter(b => b.dayKey === todayKey);
  ok(pastA.length >= 50 && pastA.every(b => b.fin === 1), 'A: every finished session’s bar is stored final after a retrain (' + pastA.filter(b => b.fin === 1).length + '/' + pastA.length + ')');
  ok(todayA.length === 1 && !todayA[0].fin, 'A: today’s bar is not final at 3 PM ET');
  ok(Object.keys(A.bars).every(s => A.bars[s].filter(b => b.dayKey < todayKey).every(b => b.fin === 1)), 'A: ...for every symbol');

  // Run B: the 11/29 case. The incumbent calls DOWN on everything in a falling window, so RE-SCORED it beats the new
  // fit on raw accuracy; but the calls it actually made live ranked the names backwards. The new fit must deploy.
  seedKV(journalFor(false));
  const B = await retrain();
  const gB = B.champs.guard || {};
  ok(gB.matched_n >= 300 && gB.incumbent_live && gB.candidate, 'B: both models scored on ' + gB.matched_n + ' shared name-days (' + gB.from + ' to ' + gB.to + ')');
  ok(gB.incumbent_recomputed && gB.incumbent_recomputed.called_up === 0 && gB.incumbent_recomputed.acc > B.champs.candidate_wf_acc + 0.015,
    'B: re-scored today, the all-DOWN incumbent "beats" the new fit on accuracy (' + (gB.incumbent_recomputed && gB.incumbent_recomputed.acc) + ' vs ' + B.champs.candidate_wf_acc + '): the old rule kept it');
  ok(gB.incumbent_live && gB.incumbent_live.auc < 0.2, 'B: its own live calls ranked the names backwards (AUC ' + (gB.incumbent_live && gB.incumbent_live.auc) + ')');
  ok(B.champs.promoted === true && /PROMOTED/.test(B.champs.promote_reason), 'B: the new fit deploys: ' + B.champs.promote_reason);
  ok(B.champs.reanchor && B.champs.reanchor.model === 'new fit' && Math.abs(B.champs.reanchor.mean_published_after - B.champs.reanchor.window_up_rate) < 0.005 && Math.abs(B.model.bias - B.champs.reanchor.bias_after) < 1e-3,
    'B: the deployed new fit is reset to the window level too (' + (B.champs.reanchor && B.champs.reanchor.mean_published_before) + ' -> ' + (B.champs.reanchor && B.champs.reanchor.mean_published_after) + ')');
  ok(B.champs.champion_wf_acc === B.champs.candidate_wf_acc && B.model.bias !== -1.7, 'B: the deployed record is the new fit’s walk-forward test');
  // what the pages read: the walk-forward test is dated and graded against the model's own mix; health names the last fit
  const getJson = async p => (await W.fetch(new Request('https://w.test' + p, { headers: { 'CF-Connecting-IP': '9.9.9.' + (++ipN) } }), env, { waitUntil: () => {} })).json();
  const mB = (await getJson('/brain/metrics')).walk_forward_test || {};
  ok(mB.window_from === gB.from && mB.window_to === gB.to && mB.fitted_at === NOW, '/brain/metrics dates its walk-forward test (' + mB.window_from + ' to ' + mB.window_to + ')');
  ok(typeof mB.chance_rate === 'number' && typeof mB.auc === 'number' && Math.abs(mB.skill_vs_own_mix - (mB.accuracy - mB.chance_rate)) < 2e-4 && mB.called_up === B.champs.candidate_wf.called_up,
    '...and grades it against the model’s own up/down mix (hit ' + mB.accuracy + ', chance ' + mB.chance_rate + ', AUC ' + mB.auc + ')');
  ok(mB.weeks >= 4 && /ET weeks/.test(mB.significance_basis) && typeof mB.z_score_raw === 'number' && mB.significant === mB.beats_base_rate_95 && (mB.p_value == null || (mB.p_value >= 0 && mB.p_value <= 1)),
    '...and tests it by week (' + mB.weeks + ' weeks, weekly t ' + mB.skill_t + ', one-sided p ' + mB.p_value + '; the row-count z ' + mB.z_score_raw + ' is kept only as *_raw)');
  const hoB = (await getJson('/brain/metrics')).heldout_test || {};
  ok(typeof hoB.weeks === 'number' && hoB.weeks >= 8 && typeof hoB.chance_rate === 'number', 'the random-split test is dated and grouped by week too (' + hoB.weeks + ' weeks)');
  const hB = await getJson('/brain/health');
  ok(hB.last_retrain && hB.last_retrain.ts === B.champs.fittedAt && hB.last_retrain.promoted === true && hB.last_retrain.guard_version === 3 && hB.worker_version === 'pass-336', '/brain/health names the last fit that ran and what it decided');

  // Run C: the live record ranked well. The incumbent is kept (even though it calls DOWN on everything) and its
  // level is reset. Clock: 5:00 PM ET, so today's bar is final too.
  NOW = RealDate.UTC(2026, 9, 28, 21, 0);
  seedKV(journalFor(true));
  const C = await retrain();
  const gC = C.champs.guard || {};
  ok(gC.incumbent_live && gC.incumbent_live.auc > 0.8 && gC.candidate && gC.candidate.auc < gC.incumbent_live.auc - 0.01, 'C: the live calls rank far better than the new fit (' + (gC.incumbent_live && gC.incumbent_live.auc) + ' vs ' + (gC.candidate && gC.candidate.auc) + ')');
  ok(C.champs.promoted === false && /KEPT/.test(C.champs.promote_reason), 'C: the incumbent is kept: ' + C.champs.promote_reason);
  ok(C.champs.champion_wf_auc === gC.incumbent_live.auc && C.champs.champion_wf_acc === gC.incumbent_live.acc, 'C: the deployed record is the incumbent’s LIVE calls, not today’s weights re-scored');
  ok(C.champs.reanchor && C.champs.reanchor.model === 'kept live model' && Math.abs(C.champs.reanchor.mean_published_after - C.champs.reanchor.window_up_rate) < 0.005 && C.model.bias > -1.7,
    'C: its level is reset to the window (' + (C.champs.reanchor && C.champs.reanchor.mean_published_before) + ' -> ' + (C.champs.reanchor && C.champs.reanchor.mean_published_after) + '; intercept ' + C.model.bias.toFixed(3) + ')');
  ok(C.model.weights[21] === -0.16, 'C: the kept model keeps its weights');
  const spyC = C.bars.SPY || C.bars[Object.keys(C.bars)[0]];
  ok(spyC.every(b => b.fin === 1) && spyC.some(b => b.dayKey === todayKey), 'C: after 4:45 PM ET today’s bar is final as well');
  console.log('  A: ' + A.champs.promote_reason);
  console.log('  B: ' + B.champs.promote_reason);
  console.log('  C: ' + C.champs.promote_reason);
  fs.rmSync(tmp, { recursive: true, force: true });

  // ---------- static wiring ----------
  ok(/if \(champs && champs\.guard_version !== 3\) \{/.test(src) && /'guard_v3_ts_v1'/.test(src), 'one re-run under the pass-336 guard as soon as the version is live');
  ok(!/PROMOTE_TOL/.test(src) && !/newWf >= incumbentWf/.test(src), 'the raw-accuracy comparison is gone');
  ok(/if \(deployedAuc != null && deployedAuc < RECOVERY_AUC\) \{/.test(src) && !/deployedWf < 0\.50/.test(src), 'the daily fresh attempt arms on out-of-sample AUC, not on accuracy under 50%');
  ok(/liveCallMap\(guardJournal, isNyseHolidayWeekday\)/.test(src), 'closed-day copies are not part of the live record the guard reads');
  ok(/guard_v2_day: \(prevChamps && prevChamps\.guard_v2_day\) \|\| etDayKeyNow\(\)/.test(src), 'the echo test’s start day is carried forward');
  ok(/const deployedModel = promote \? model : incumbentModel;/.test(src) && /reanchor = levelReset\(deployedModel, deployedPlatt, trainingExamples\);/.test(src), 'the level reset applies to whichever model is deployed');
  if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
  console.log('retrain guard: all checks pass');
})().catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
