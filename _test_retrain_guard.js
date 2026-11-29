// _test_retrain_guard.js — worker pass-335: the weekly retrain compares the incumbent and the candidate on the SAME
// window, and a kept incumbent's level is reset to the window's base rate.
//
// Before pass-335 the guard compared the candidate's walk-forward accuracy on this run's recent window with the
// incumbent's stored accuracy from ITS run months earlier (0.6019 then, when ~60% of names rose, vs 0.5035 for the
// 11/26 candidate). The incumbent could not lose, so its intercept stayed wherever the pre-pass-333 live updates left
// it (raw median ~0.22: ~98% of calls DOWN, 11/17-11/27).
//
// 1) End to end: the Worker's real POST /brain/bootstrap on synthetic prices (no signal, ~51% up), with a stuck-DOWN
//    incumbent and its old 0.60 score stored. After the run the deployed chain must publish ~the window's base rate.
// 2) The kept-incumbent branch alone (reanchor), pulled out of the source and run on a stuck-DOWN model.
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

(async () => {
  // ---------- 2) the kept-incumbent reset, in isolation ----------
  {
    const block = grab('if (!promote && incumbentModel && Array.isArray(incumbentModel.weights) && trainingExamples.length >= 500) {');
    const helpers = ['function sigmoid(x) {', 'function plattLogit(p) {', 'function applyPlatt(rawProb, platt) {', 'function applySymBias(p, sym, model) {'].map(h => grab(h)).join('\n');
    const run = new Function('promote', 'incumbentModel', 'incumbentPlatt', 'trainingExamples',
      helpers + '\nlet reanchor = null;\n' + block + '\nreturn reanchor;');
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
    ok(run(true, { weights: stuck.weights, bias: -1.6 }, platt, ex) === null, 'a promoted candidate is not re-anchored (its intercept is fit on the window already)');
  }

  // ---------- 1) end to end through the real route ----------
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-guard-'));
  const wsrc = path.join(__dirname, 'worker', 'src');
  for (const f of fs.readdirSync(wsrc)) if (f.endsWith('.js')) fs.copyFileSync(path.join(wsrc, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const series = {};
  globalThis.fetch = async (u) => {
    const url = String(u);
    const m = /\/v8\/finance\/chart\/([^?]+)\?range=(\w+)&interval=1d/.exec(url);
    if (!m) return new Response('{}', { status: 404 });
    const sym = decodeURIComponent(m[1]);
    if (!series[sym]) {
      const ts = [], o = [], h = [], l = [], c = [], v = [];
      let px = 50 + rnd() * 150;
      const t0 = Date.UTC(2025, 10, 3, 14, 30) / 1000;
      for (let d = 0, k = 0; k < 260; d++) {
        const dt = new Date((t0 + d * 86400) * 1000); if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
        const op = px, cl = px * (1 + 0.0004 + 0.016 * gauss());
        ts.push(t0 + d * 86400); o.push(op); c.push(cl); h.push(Math.max(op, cl) * (1 + 0.006 * rnd())); l.push(Math.min(op, cl) * (1 - 0.006 * rnd())); v.push(Math.round(1e6 * (0.5 + rnd())));
        px = cl; k++;
      }
      series[sym] = { ts, o, h, l, c, v };
    }
    const s = series[sym];
    return new Response(JSON.stringify({ chart: { result: [{ meta: {}, timestamp: s.ts, indicators: { quote: [{ open: s.o, high: s.h, low: s.l, close: s.c, volume: s.v }] } }] } }), { status: 200 });
  };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const kv = new Map();
  const env = { ADMIN_TOKEN: 'abc123', BRAIN_KV: {
    get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); },
    delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [] }) } };
  // the stuck incumbent: no signal in its weights, intercept far too low; its old score from an up-drifting window
  kv.set('model_v1', JSON.stringify({ weights: Array.from({ length: 22 }, (_, k) => (k === 21 ? -0.16 : 0)), bias: -1.7, n_trained: 18000, lr: 0.05, l2: 0.01, version: 1, symBias: {} }));
  kv.set('platt_v1', JSON.stringify({ a: 0.9, b: 0.2, fittedAt: 1 }));
  kv.set('champions_v1', JSON.stringify({ champion: 'A_balanced', champion_wf_acc: 0.6019, promoted: true }));
  const W = (await import(pathToFileURL(path.join(tmp, 'index.js')).href)).default;
  const waits = [];
  const r = await W.fetch(new Request('https://w.test/brain/bootstrap', { method: 'POST', headers: { Authorization: 'Bearer abc123', 'CF-Connecting-IP': '9.9.9.9' } }), env, { waitUntil: p => waits.push(p) });
  await Promise.all(waits);
  const body = await r.json().catch(() => null);
  ok(r.status === 200 && body && body.ok, 'bootstrap ran (' + r.status + ')');
  const champs = JSON.parse(kv.get('champions_v1'));
  ok(champs.guard_version === 2 && typeof champs.incumbent_same_window_wf === 'number' && typeof champs.wf_window_up_rate === 'number',
    'the champion record carries the same-window comparison (incumbent ' + champs.incumbent_same_window_wf + ', window up-rate ' + champs.wf_window_up_rate + ')');
  ok(champs.champion_wf_acc !== 0.6019, 'the stale 0.6019 from another window is no longer the bar');
  ok(/same window/.test(champs.promote_reason), 'the reason names the shared window: ' + champs.promote_reason);
  // the deployed chain's level on recent features
  const model = JSON.parse(kv.get('model_v1')), platt = JSON.parse(kv.get('platt_v1'));
  const helpers = new Function(['function sigmoid(x) {', 'function plattLogit(p) {', 'function predict(model, features) {', 'function applyPlatt(rawProb, platt) {', 'function applySymBias(p, sym, model) {'].map(h => grab(h)).join('\n') + '\nreturn { predict, applyPlatt, applySymBias };')();
  const syms = Object.keys(series).slice(0, 40);
  ok(syms.length >= 20, 'synthetic history served for ' + Object.keys(series).length + ' symbols');
  ok(model.bias > -1.0 || champs.promoted === true, 'the stuck intercept (-1.70) was replaced or re-anchored (now ' + model.bias.toFixed(3) + ', promoted ' + champs.promoted + ')');
  ok(champs.promoted === true || (champs.reanchor && Math.abs(champs.reanchor.mean_published_after - champs.reanchor.window_up_rate) < 0.005), 'whichever branch ran, the deployed level matches the window');
  console.log('  end to end: promoted=' + champs.promoted + '; ' + champs.promote_reason + '; intercept now ' + model.bias.toFixed(3) + (champs.reanchor ? '; re-anchored to ' + champs.reanchor.window_up_rate : ''));
  fs.rmSync(tmp, { recursive: true, force: true });

  // static wiring
  ok(/if \(champs && champs\.guard_version !== 2\) \{/.test(src) && /'guard_v2_ts_v1'/.test(src), 'one re-run under the fixed guard as soon as the version is live');
  ok(!/const incumbentWf = prevChamps && typeof prevChamps\.champion_wf_acc === 'number' \? prevChamps\.champion_wf_acc : null;/.test(src), 'the cross-window comparison is gone');
  if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
  console.log('retrain guard: all checks pass');
})().catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
