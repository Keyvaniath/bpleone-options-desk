// _research/replay-retrain.js — replay the Worker's weekly retrain locally on REAL Yahoo daily history and dump what
// the promotion guard saw: the candidate's and the incumbent's predictions on the same walk-forward test window.
// Research only: it runs the Worker's own POST /brain/bootstrap code against an in-memory KV, writes nothing to
// production, and needs no token. Yahoo responses are cached on disk (CACHE dir) so reruns see identical data.
//
// Usage: node _research/replay-retrain.js <incumbent-model.json> <cacheDir> <out.json> [biasOverride] [journal.json ...]
//   incumbent-model.json = GET /brain/model (public). biasOverride replaces its intercept (e.g. the pre-reset one;
//   pass "-" to keep the file's). journal.json = pages of GET /brain/journal?offset=&n=2000&lite=1 (public): the live
//   model's own calls, which the pass-336 guard reads.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const [modelFile, cacheDir, outFile, biasOverride, ...journalFiles] = process.argv.slice(2);
if (!modelFile || !cacheDir || !outFile) { console.log('usage: node _research/replay-retrain.js <model.json> <cacheDir> <out.json> [bias]'); process.exit(2); }
fs.mkdirSync(cacheDir, { recursive: true });
const repo = path.join(__dirname, '..');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-replay-'));
  const wsrc = path.join(repo, 'worker', 'src');
  for (const f of fs.readdirSync(wsrc)) if (f.endsWith('.js')) fs.copyFileSync(path.join(wsrc, f), path.join(tmp, f));
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
  // Instrument the copy: after the guard has scored both models, keep every test-window row.
  let idx = fs.readFileSync(path.join(tmp, 'index.js'), 'utf8');
  const anchor = '  const wfWindowUpRate = wfTestSet.length';
  if (!idx.includes(anchor)) throw new Error('anchor not found: the guard code moved');
  idx = idx.replace(anchor, `  globalThis.__replay = { train_n: trainingExamples.length, wf_train_n: wfTrainSet.length, rows: wfTestSet.map((ex, i) => ({ sym: ex.sym, ts: ex.ts, y: ex.label,
    pc: walkForward[i].p, pcRaw: wfRows[i].p,
    zi: incumbentModel ? (() => { let z = incumbentModel.bias; for (let k = 0; k < 22; k++) z += (incumbentModel.weights[k] || 0) * (ex.features[k] || 0); return z; })() : null,
    pi: incumbentModel ? applySymBias(predict(incumbentModel, ex.features), ex.sym, incumbentModel) : null })) };
` + anchor);
  fs.writeFileSync(path.join(tmp, 'index.js'), idx);

  const realFetch = globalThis.fetch;
  let hits = 0, misses = 0, fails = 0;
  globalThis.fetch = async (u, opts) => {
    const url = String(u && u.url ? u.url : u);
    if (!/query1\.finance\.yahoo\.com\/v8\/finance\/chart\//.test(url)) return new Response('{}', { status: 404 });
    const key = url.replace(/^.*\/chart\//, '').replace(/[^A-Za-z0-9._-]/g, '_');
    const file = path.join(cacheDir, key + '.json');
    if (fs.existsSync(file)) { hits++; return new Response(fs.readFileSync(file, 'utf8'), { status: 200 }); }
    await new Promise(r => setTimeout(r, 180));
    const r = await realFetch(url, opts);
    const body = await r.text();
    if (r.ok) { misses++; fs.writeFileSync(file, body); } else fails++;
    return new Response(body, { status: r.status });
  };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  const kv = new Map();
  const env = { ADMIN_TOKEN: 'local-replay', BRAIN_KV: {
    get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); },
    delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [] }) } };
  const model = JSON.parse(fs.readFileSync(modelFile, 'utf8'));
  if (biasOverride != null && biasOverride !== '-') model.bias = +biasOverride;
  if (journalFiles.length) {
    let journal = [];
    for (const f of journalFiles) { const j = JSON.parse(fs.readFileSync(f, 'utf8')); journal = journal.concat(Array.isArray(j) ? j : (j.journal || [])); }
    kv.set('journal_v1', JSON.stringify(journal));
    console.log('journal: ' + journal.length + ' live calls loaded');
  }
  kv.set('model_v1', JSON.stringify(model));
  kv.set('champions_v1', JSON.stringify({ champion: 'A_balanced', champion_wf_acc: 0.6019, promoted: true }));
  const W = (await import(pathToFileURL(path.join(tmp, 'index.js')).href)).default;
  const waits = [];
  const r = await W.fetch(new Request('https://w.local/brain/bootstrap', { method: 'POST', headers: { Authorization: 'Bearer local-replay', 'CF-Connecting-IP': '127.0.0.1' } }), env, { waitUntil: p => waits.push(p) });
  await Promise.all(waits);
  const body = await r.json().catch(() => null);
  const champs = kv.has('champions_v1') ? JSON.parse(kv.get('champions_v1')) : null;
  const routes = {};
  for (const rt of ['/brain/metrics', '/brain/champions', '/brain/health']) {
    try { routes[rt] = await (await W.fetch(new Request('https://w.local' + rt, { headers: { 'CF-Connecting-IP': '127.0.0.2' } }), env, { waitUntil: () => {} })).json(); } catch (e) { routes[rt] = { error: String(e) }; }
  }
  const bars = kv.has('bars_history_v1') ? JSON.parse(kv.get('bars_history_v1')) : null;
  fs.writeFileSync(outFile, JSON.stringify({ routes, status: r.status, ok: body && body.ok, symbolsFetched: body && body.symbolsFetched, champs, replay: globalThis.__replay,
    kvKeys: [...kv.keys()], barsSample: bars && bars.SPY ? bars.SPY.slice(-4) : null, modelAfter: JSON.parse(kv.get('model_v1')).bias, deployedModel: JSON.parse(kv.get('model_v1')), deployedPlatt: kv.has('platt_v1') ? JSON.parse(kv.get('platt_v1')) : null }));
  console.log('status ' + r.status + ' ok=' + (body && body.ok) + ' symbols=' + (body && body.symbolsFetched) + ' yahoo cache hits=' + hits + ' fetched=' + misses + ' failed=' + fails);
  console.log('guard: ' + (champs && champs.promote_reason));
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
