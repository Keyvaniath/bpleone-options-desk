// Phone alerts (worker/src/pickalert.js): same signal as the Pick page, one alert per change, no sell from a stale
// price, no live price in the text, nothing before the secret is set, and the owner's test route.
const fs = require('fs'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');
let pass = 0, fail = 0;
function t(msg, cond) { if (cond) pass++; else { fail++; console.log('FAIL: ' + msg); } }

(async () => {
  t('worker/src/pickshared.js is built from the current js/pick-open.js and js/pick-plan.js (run node _build_pickshared.js)',
    fs.readFileSync(__dirname + '/worker/src/pickshared.js', 'utf8') === require('./_build_pickshared.js').build());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-'));
  const wsrc = path.join(__dirname, 'worker', 'src');
  for (const f of fs.readdirSync(wsrc)) if (f.endsWith('.js')) fs.writeFileSync(path.join(tmp, f.replace(/\.js$/, '.mjs')), fs.readFileSync(path.join(wsrc, f), 'utf8').replace(/from '\.\/(\w+)\.js'/g, "from './$1.mjs'"));
  const A = await import(pathToFileURL(path.join(tmp, 'pickalert.mjs')).href);
  const PagePlan = require('./js/pick-plan.js');
  global.PickOpen = require('./js/pick-open.js');

  const st = JSON.parse(fs.readFileSync(__dirname + '/data/test/ta-pick-1222.json', 'utf8'));   // frozen Dec 22: SPY paper put open
  const tr = JSON.parse(fs.readFileSync(__dirname + '/data/test/ta-tracker-1222.json', 'utf8'));
  const open = st.picks.find(p => p.sym === 'SPY' && p.status === 'open');
  t('fixture: an open SPY paper put', open && open.side === 'put');

  const at = s => Date.parse(s);
  let Q = {}, ntfy = [], ntfyOk = true, alpacaCalls = 0;
  const fetcher = async (url, init) => {
    const ok = j => ({ ok: true, status: 200, json: async () => j });
    if (url === A.SITE + '/data/snap/ta-pick.json') return ok(st);
    if (url === A.SITE + '/data/snap/ta-tracker.json') return ok(tr);
    if (url.startsWith('https://data.alpaca.markets/')) {
      alpacaCalls++;
      const j = {}; Object.keys(Q).forEach(s => { const q = Q[s]; j[s] = { latestTrade: { p: q.last, t: new Date(q.ts).toISOString() }, dailyBar: { o: q.open, h: q.high, l: q.low } }; });
      return ok(j);
    }
    if (url.startsWith('https://ntfy.sh/')) { ntfy.push({ url, init }); return { ok: ntfyOk, status: ntfyOk ? 200 : 429 }; }
    return { ok: false, status: 404 };
  };
  const store = {}; let writes = 0;
  const kv = { get: async k => store[k] || null, put: async (k, v) => { writes++; store[k] = v; } };
  const env = { PICK_ALERT_TOPIC: 'test-topic-abcdefghijklmnopqrstuvwxyz', ALPACA_KEY_ID: 'k', ALPACA_SECRET_KEY: 's', PICK_LIVE_KEY: 'owner-key' };
  const run = now => A.maybePickAlerts(env, now, { fetch: fetcher, kv });
  const quote = (now, last, hi, lo, ageMs) => { Q = { SPY: { last, ts: now - (ageMs || 1000), open: 731.34, high: hi, low: lo }, QQQ: { last: 680, ts: now - 1000, open: 678, high: 682, low: 676 } }; };

  // Off until the secret is set, and outside market hours.
  let n0 = at('2026-12-22T17:00:00Z');
  quote(n0, 734, 736, 730);
  t('nothing happens without PICK_ALERT_TOPIC', (await A.maybePickAlerts(Object.assign({}, env, { PICK_ALERT_TOPIC: '' }), n0, { fetch: fetcher, kv })).skipped === 'not set up' && !ntfy.length && !alpacaCalls);
  t('nothing happens after the close', (await run(at('2026-12-22T22:00:00Z'))).skipped === 'market not open' && !ntfy.length && !alpacaCalls);
  t('nothing happens on Christmas', (await run(at('2026-12-25T17:00:00Z'))).skipped === 'market not open');

  // Same signal as the page for the same inputs.
  const L = { last: 734, lastTs: n0 - 1000, realtime: true, high: 736, low: 730, open: 731.34 };
  const pageSt = PagePlan.plan(st, 'SPY', tr.names.SPY.bars, L, n0).status;
  const toQ = q => ({ last: q.last, ts: q.ts, dayHigh: q.high, dayLow: q.low, open: q.open });   // fromSnapshots shape
  t('worker live object matches what the page builds from the private feed', JSON.stringify(A.liveFrom(toQ(Q.SPY), n0)) === JSON.stringify({ last: 734, lastTs: n0 - 1000, realtime: true, high: 736, low: 730, open: 731.34 }));
  t('page says HOLD for these prices', pageSt.state === 'hold');

  let r = await run(n0);
  t('first check: one "paper pick in" alert', r.sent.length === 1 && /Paper pick in: SPY paper put, HOLD/.test(r.sent[0]));
  const m0 = ntfy[0];
  t('alert goes to ntfy.sh with the secret topic', m0.url === 'https://ntfy.sh/' + env.PICK_ALERT_TOPIC && m0.init.method === 'POST');
  t('alert names the stop and target and says paper', /Stop 745\.00, target 710\.85/.test(m0.init.body) && /Paper practice only/.test(m0.init.body));
  t('alert never carries the live price', !/734/.test(m0.init.body + m0.init.headers.Title));
  t('alert opens the Pick page when tapped', m0.init.headers.Click === 'https://options.bpleone.com/ta-pick.html');

  r = await run(n0 + 60e3); quote(n0 + 60e3, 735, 737, 730);
  r = await run(n0 + 120e3);
  t('same signal next minutes: no repeat', ntfy.length === 1 && r.sent.length === 0);
  const w1 = writes;

  // Stop touched: SELL NOW, once.
  let n1 = n0 + 600e3; quote(n1, 744.9, 745.2, 730);
  t('page agrees the stop is hit', PagePlan.plan(st, 'SPY', tr.names.SPY.bars, A.liveFrom(toQ(Q.SPY), n1), n1).status.state === 'sell_stop');
  r = await run(n1);
  t('stop touched: one SELL NOW alert, urgent', r.sent.length === 1 && /SELL NOW: SPY paper put hit its stop/.test(r.sent[0]) && ntfy[1].init.headers.Priority === 'urgent');
  t('sell alert has the level, not the price', /745\.00/.test(ntfy[1].init.body) && !/744\.9|745\.2/.test(ntfy[1].init.body));
  quote(n1 + 60e3, 740, 745.2, 730);
  r = await run(n1 + 60e3);
  t('a stop stays hit: no second alert when the price comes back', ntfy.length === 2 && r.sent.length === 0);
  t('KV is written only when something changed', writes === w1 + 1);

  // Stale feed: one can't-tell a day, then one "back", and flicker stays quiet.
  for (const k of Object.keys(store)) delete store[k];
  ntfy = [];
  let n2 = at('2026-12-22T18:00:00Z');
  quote(n2, 734, 736, 730); await run(n2);
  quote(n2 + 60e3, 734, 736, 730, 5 * 60e3);
  r = await run(n2 + 60e3);
  t('stale price: CAN\u2019T TELL, never a sell', r.sent.length === 1 && /CAN'T TELL/.test(r.sent[0]));
  quote(n2 + 120e3, 734, 736, 730, 6 * 60e3); r = await run(n2 + 120e3);
  t('still stale: no repeat', r.sent.length === 0);
  quote(n2 + 180e3, 734, 736, 730); r = await run(n2 + 180e3);
  t('feed back: one "live check back" alert', r.sent.length === 1 && /Live check back/.test(r.sent[0]));
  quote(n2 + 240e3, 734, 736, 730, 5 * 60e3); r = await run(n2 + 240e3);
  quote(n2 + 300e3, 734, 736, 730); const r2 = await run(n2 + 300e3);
  t('a second stall and recovery the same day stay quiet', r.sent.length === 0 && r2.sent.length === 0 && ntfy.length === 3);

  // ntfy refuses: nothing stored, so it tries again next minute.
  for (const k of Object.keys(store)) delete store[k];
  ntfyOk = false; ntfy = [];
  quote(n2, 734, 736, 730); r = await run(n2);
  t('ntfy refuses: nothing recorded', r.sent.length === 0 && !store[A.ALERT_KEY]);
  ntfyOk = true; r = await run(n2 + 60e3);
  t('next minute it sends', r.sent.length === 1);

  // Last day: SELL TODAY.
  const n3 = at('2026-12-23T15:00:00Z'); quote(n3, 734, 736, 730);
  r = await run(n3);
  t('last day: one SELL TODAY alert', r.sent.length === 1 && /SELL TODAY: SPY paper put, last day/.test(r.sent[0]));

  // Owner's test route.
  const req = (method, key) => ({ method, headers: { get: h => h === 'Authorization' ? (key ? 'Bearer ' + key : '') : null } });
  ntfy = [];
  t('test route: wrong key refused', (await A.pickAlertTest(req('POST', 'nope'), env, fetcher)).status === 401 && !ntfy.length);
  t('test route: POST only', (await A.pickAlertTest(req('GET', 'owner-key'), env, fetcher)).status === 405);
  t('test route: says the topic secret is missing', /PICK_ALERT_TOPIC/.test((await A.pickAlertTest(req('POST', 'owner-key'), Object.assign({}, env, { PICK_ALERT_TOPIC: '' }), fetcher)).body.why));
  const ok = await A.pickAlertTest(req('POST', 'owner-key'), env, fetcher);
  t('test route: sends one test push', ok.status === 200 && ntfy.length === 1 && /Test alert/.test(ntfy[0].init.headers.Title));

  // Wiring and secrets.
  const idx = fs.readFileSync(wsrc + '/index.js', 'utf8');
  t('the minute tick runs the alert check', /ctx\.waitUntil\(maybePickAlerts\(env/.test(idx));
  t('the test route is wired', /'\/brain\/pick-alert-test'/.test(idx));
  t('no topic name in the code or the wrangler file', !/ntfy\.sh\/[A-Za-z0-9_-]{6,}/.test(fs.readFileSync(wsrc + '/pickalert.js', 'utf8')) && !/PICK_ALERT_TOPIC\s*=/.test(fs.readFileSync(__dirname + '/worker/wrangler.toml', 'utf8')));
  const page = fs.readFileSync(__dirname + '/ta-pick.html', 'utf8');
  t('Pick page has the test button, and the key box listeners are added once', /id="alertTestBtn"/.test(page) && (page.match(/getElementById\('liveKeySave'\)\.addEventListener/g) || []).length === 1);

  console.log('pick alert: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
