// Regression guards for the 2026-11-03 honesty audit (batch 2). Static checks: each one pins a fix
// so a later pass cannot silently re-introduce a fabricated number. Run: node _test_audit_honesty.js
const fs = require('fs');
const vm = require('vm');
const read = f => fs.readFileSync(f, 'utf8');
let pass = 0, fail = 0;
function t(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL ' + name); } }

// 1. Synthetic insider trades never reach signals or training.
const icf = read('insider-congress-flow.html');
t('insider page has no syntheticTx generator', !/function\s+syntheticTx/.test(icf));
t('insider cache entries are stamped real', /real:\s*true/.test(icf));
t('confluence-scanner keeps only real insider entries', /\.real === true/.test(read('confluence-scanner.html')));
t('brain-loop keeps only real insider entries', /raw\[k\]\.real === true/.test(read('js/brain-loop.js')));
t('options-flow-live refuses to feed Learn from sample chains', /if \(!lastResultsReal\)/.test(read('options-flow-live.html')));

// 2. No placeholder quotes / fake indicators driving alerts or plans.
const ab = read('alerts-builder.html');
t('alerts-builder RSI is not 50 + 5 x change%', !/50 \+ \(q\.changePct/.test(ab));
t('alerts-builder getQ returns null without a real print', /return \(q && q\.last > 0\) \? q : null/.test(ab));
t('alerts-builder never evaluates a null value', /if \(val == null \|\| !isFinite\(val\)\) return;/.test(ab));
const tc = read('trade-coach.html');
t('trade-coach ATR comes from bars, fallback labeled', /atrFor\(sym\)/.test(tc) && /ATR ASSUMED 2\.5% of price/.test(tc));
const ep = read('earnings-playbook.html');
t('earnings-playbook has no 1.7 x ATR "implied move"', !/atrPct \* 1\.7/.test(ep));
t('earnings-playbook never fabricates a calendar', !/using synthetic/.test(ep) && !/Date\.now\(\) \+ 5 \* 86400000/.test(ep));
t('earnings-playbook implied move is a real straddle', /\/brain\/options-chain/.test(ep) && /call\.mid \+ put\.mid/.test(ep));
t('earnings-playbook cache key bumped past fabricated v1', /bpleone_earnings_playbook_v2/.test(ep));
const nl = read('notification-log.html');
t('notification test carries no random ticker or score', !/Math\.random\(\)\*4/.test(nl) && /TEST notification \(not a signal\)/.test(nl));
t('move notifications rank real-feed quotes only', /REAL\[q\.priceSource\]/.test(read('js/notify.js')));

// 3. Labels say what the page serves.
const sdb = read('js/sample-data-banner.js');
['iv-skew', 'options-flow-live', 'big-bets', 'dark-pool'].forEach(p =>
  t('sample banner lists ' + p, sdb.indexOf("'" + p + "'") >= 0));
// Pass 348: the reverse error. Pages on real Worker / SEC data must not carry "simulated for layout".
['live-watcher', 'algo-signals', 'breadth-pro', 'risk-radar', 'candlestick-scanner', 'insider-congress-flow'].forEach(p =>
  t('sample banner does NOT list real-data page ' + p, sdb.indexOf("'" + p + "':") < 0));
const live = read('js/live.js');
const lazyStart = live.indexOf('Lazy-load the auto-trainer');
const bannerLoad = live.indexOf("s.src = 'js/sample-data-banner.js?v=' + LV;");
t('sample banner loads before (outside) the 5s lazy batch', bannerLoad > 0 && bannerLoad < lazyStart);
const idx = read('all-tools.html') + read('jump-to.html') + read('js/command-palette.js');
t('no "Live >=$250k options prints" claim', idx.indexOf('Live ≥$250k') < 0);
t('no "sweeps, blocks" claim for options-flow', idx.indexOf('Unusual activity, sweeps, blocks') < 0);
t('no "Live skew" claim for iv-skew', idx.indexOf('Live skew + 3D surface') < 0);
const sl = read('setup-library.html');
t('setup-library claims no untested hit rates', !/<div class="v">\d+%<\/div><div class="l">Hit rate/.test(sl));
t('live-status classifies worker-yahoo as delayed', /DELAYED_SOURCES = \['worker-yahoo'/.test(read('live-status.html')));

// 4. System status page is wired and parses.
const ss = read('system-status.html');
t('system-status in sitemap', read('sitemap.xml').indexOf('system-status.html') >= 0);
t('system-status in tools nav group', /'system-status'/.test(read('js/app.js')));
const blocks = [...ss.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
let parses = true; blocks.forEach(b => { try { new vm.Script(b); } catch (e) { parses = false; } });
t('system-status inline scripts parse', parses && blocks.length >= 2);
t('system-status expected worker version matches worker', (ss.match(/EXPECTED_WORKER_VERSION = '([^']+)'/) || [])[1] === (read('worker/src/index.js').match(/WORKER_VERSION = '([^']+)'/) || [])[1]);
// Pass 361: the other two pages that name the expected Worker (the owner checklist still said pass-269 on 11/29/2026
// and told its reader to deploy that).
t('worker-setup and the owner checklist expect the same worker version', [(read('worker-setup.html').match(/EXPECTED_WORKER_VERSION = '([^']+)'/) || [])[1], (read('owner-checklist.html').match(/EXPECTED_VERSION = '([^']+)'/) || [])[1]].every(v => v === (read('worker/src/index.js').match(/WORKER_VERSION = '([^']+)'/) || [])[1]));

// 5. One cache-bust version across every page (a stale ?v= freezes fixes in returning browsers).
const versions = new Set();
fs.readdirSync('.').filter(f => f.endsWith('.html')).forEach(f => { for (const m of read(f).matchAll(/(?:src|href)="[^"]*\?v=(v\d+)/g)) versions.add(m[1]); });
t('single cache-bust version site-wide (' + [...versions].join(',') + ')', versions.size === 1);

// 6. Freshness sidecars are written by the daily jobs.
['congress-ptr.yml', 'econ-calendar.yml', 'edge-lab.yml'].forEach(w =>
  t(w + ' writes a data/meta sidecar', /node _write_meta\.js /.test(read('.github/workflows/' + w)) && /data\/meta\//.test(read('.github/workflows/' + w))));

// 6b. Pick pages that rank with the browser model show the worker's NO PLAY gate first.
const gate = read('js/no-play-gate.js');
t('no-play gate reads /brain/picks and handles closed + unreachable', /\/brain\/picks/.test(gate) && /No qualifying setups today/.test(gate) && /Could not confirm/.test(gate));
['trade-of-the-day', 'brain-bet', 'conviction-stack', 'morning-brief', 'plays'].forEach(p =>
  t(p + ' loads the NO PLAY gate', read(p + '.html').indexOf('js/no-play-gate.js') >= 0 && gate.indexOf("'" + p + "'") >= 0));

// 6c. Screenshot fixes (11/3 evening): crypto change vs Coinbase's 24h open, never the May seed; the nav pill
//     counts worker-yahoo as DELAYED and never resets to a hardcoded LIVE; Today leads with the live record.
const dp = read('js/data-provider.js');
t('crypto baseline is Coinbase open_24h (WS) and /stats open (REST)', /m\.open_24h/.test(dp) && /\/stats'/.test(dp) && /parseFloat\(data\.open\)/.test(dp) && !/preserve seed prevClose/.test(dp));
const appjs = read('js/app.js');
t('nav pill counts worker-yahoo as delayed', /s\.indexOf\('worker-yahoo'\) !== -1/.test(appjs));
t('nav pill never resets to a hardcoded LIVE after a brain cycle', !/setTimeout\(\(\) => \{ if \(text\) text\.textContent = 'LIVE'; \}/.test(appjs) && /nav-pulse-text">FEED</.test(appjs));
const today = read('today.html');
t('Today leads with the live record', /id="pf-live"/.test(today) && /live_resolved/.test(today) && /No edge in live trading/.test(today));
t('Today makes no "proof it works" or "Real $" claim', today.indexOf('the proof it works') < 0 && today.indexOf('Real $ track record') < 0);

// 6d. Third sweep (11/3 night): pick and P&L pages judge the brain by its LIVE record; the options chain is the
//     real CBOE chain with a labeled modeled fallback; implied moves come from the straddle; ATR-based option
//     levels use only verified bars; expired expirations are never offered; delayed data is never badged LIVE.
['pick-of-day', 'money-made'].forEach(p =>
  t(p + ' edge verdict checks the live record first', /liveBad/.test(read(p + '.html')) && /No edge in live trading/.test(read(p + '.html'))));
const chainPg = read('options-chain.html');
t('options-chain loads the real CBOE chain, modeled only as a labeled fallback', /\/brain\/options-chain/.test(chainPg) && /REAL = false; SPOT = null;\s*\n\s*CHAIN = buildChain\(sym\);/.test(chainPg) && /MODELED chain, not market data/.test(chainPg));
t('options-chain strip has no hardcoded IV rank / HV / earnings date', !/May 28 AMC/.test(chainPg) && !/>42<\/div>/.test(chainPg) && /id="kHv30"/.test(chainPg) && /\/brain\/earnings\?days=30/.test(chainPg));
t('options-chain covered call stock leg is one 100-share unit', /\{ type:'stock', side:'long', entry:S, qty:1 \}/.test(chainPg));
const epv = read('earnings-preview.html');
t('earnings-preview implied move is the CBOE straddle, no beta proxy or placeholder', /\/brain\/options-chain/.test(epv) && !/impliedPct = 5\.0/.test(epv) && !/0\.30 \+ \(m\.beta/.test(epv) && !/QUOTES\[sym\]\.last : 100\)/.test(epv));
['options-board', 'options-tranches'].forEach(p =>
  t(p + ' ATR uses only verified (fin) bars', /every\(b => b\.fin\)/.test(read(p + '.html'))));
t('expired expirations are skipped (tranches + chain)', /et\.hour >= 16\)\) continue/.test(read('options-tranches.html')) && /exp === today && closed\)\) continue/.test(chainPg));
['dashboard', 'pre-market', 'paper-trade', 'horizons', 'broadcast', 'pick-of-day', 'options-board', 'options-tranches'].forEach(p =>
  t(p + ' has no static LIVE badge', !/<span class="feat-badge feat-live"[^>]*>LIVE[^<]*<\/span>/.test(read(p + '.html'))));
t('data pill re-evaluates on pages without data-provider.js (no permanent MOCK)', /window\.addEventListener\('bpleone:quotes', \(\) => render\(fallbackStatus\(\)\)\)/.test(read('js/app.js')));
t('broadcast explains NO PLAY instead of blaming constraints', /picks && picks\.no_play\)\s*\n\s*\? 'NO PLAY today/.test(read('broadcast.html')));

// 6e. Pass 337 (11/11): GitHub started the snapshot job ~5 times a day, so the job chains itself. Each run starts
//     the next with GITHUB_TOKEN (needs actions: write) inside weekday 8:30-17:00 ET, behind an off switch, and the
//     checks judge it by runs that happened, never by a configured flag.
const snapWf = read('.github/workflows/snapshots.yml');
t('snapshot job can start its successor (actions: write + gh workflow run)', /actions: write/.test(snapWf) && /gh workflow run snapshots\.yml --ref main/.test(snapWf));
t('snapshot chain is bounded to weekdays before 17:00 ET and has an off switch', /"\$dow" -gt 5 \] \|\| \[ "\$hm" -ge 1700 \]; then/.test(snapWf) && !/"\$hm" -lt [0-9]+ \]/.test(snapWf) && /vars\.SNAPSHOT_CHAIN != 'off'/.test(snapWf) && /timeout-minutes: 30/.test(snapWf));
t('snapshot crons avoid the top of the hour', !/cron: '\*\/15|cron: '0 \*/.test(snapWf) && !/cron: '\*\/30/.test(read('.github/workflows/brain-health.yml')));
const acc = read('_acceptance.js');
t('acceptance judges the snapshot job by runs, not by a configured flag', /deskSlots\(now - 86400000, now\)/.test(acc) && !/sd && sd\.configured \? 'PASS'/.test(acc));
t('system-status counts chained runs against desk-hour slots', /deskSlots: true/.test(ss) && /j\.deskSlots \? deskSlots\(from, now\)/.test(ss) && /x\.conclusion !== 'cancelled'/.test(ss));

// 6f. Audit 2026-11-11 (Brandon's browser, production): Finnhub REST fired ~75 calls in parallel (111 of 149 came
//     back 429), the pill said LIVE with 12 of 72 symbols streaming, the home page called the CORS-dead Stooq poll
//     "LIVE DATA", and the no-data-provider fallback read a SAVED provider as connected. Behavior is pinned by
//     _test_data_provider.js; these guard the wording and wiring.
const dprov = read('js/data-provider.js');
t('browser Stooq poll is retired (no 12 s interval; stooqPollOnce is a no-op)', !/setInterval\(stooqPollOnce/.test(dprov) && /async function stooqPollOnce\(\) \{\s*\n(\s*\/\/[^\n]*\n)*\s*return;/.test(dprov));
t('Finnhub bootstrap needs a key, is paced and stops on 429', /config\.provider !== 'finnhub' \|\| !config\.apiKey\) return \[\]/.test(dprov) && /FH_PACE_MS = 1100/.test(dprov) && /r\.status === 429\) \{ fh429Until/.test(dprov) && !/await Promise\.all\(syms\.map\(async sym/.test(dprov));
t('refreshAll re-polls the worker feed first', /refreshAll: async \(\) => \{\s*\n\s*try \{ if \(typeof window !== 'undefined' && window\.WorkerQuotes/.test(dprov));
t('stale-refresh no longer fetches Stooq', !/await _refreshStooq\(/.test(read('js/stale-refresh.js')) && /_refreshEquitiesViaWorker\(staleEquities\)/.test(read('js/stale-refresh.js')));
t('pill says LIVE only for what streams (live share), never for demo-sim', /function liveShare\(\)/.test(appjs) && /ls\.live >= 0\.9 \* ls\.real/.test(appjs) && /NOT_REAL_SOURCES = \['stale-seed', 'mock', 'demo-sim'\]/.test(appjs));
t('no-data-provider fallback never reports a saved provider as connected', /return \{ status: 'mock', provider: c\.provider, enabled: false \};/.test(appjs) && !/status: c\.enabled && c\.provider !== 'mock' \? 'connected'/.test(appjs));
['index', 'connect-live-data', 'brain-health', 'trade-of-the-day', 'live-status', 'about', 'start-here'].forEach(p => {
  const h = read(p + '.html');
  t(p + ' makes no Stooq live-price claim', !/LIVE DATA — STOOQ|Stooq polls equities|Stooq polling not yet started|Stooq fallback is polling|with Stooq as a fallback|give Stooq a moment|Yahoo\/Stooq/.test(h));
});
t('start-here does not promise Finnhub streaming to every visitor', !/stream from a real market feed \(Finnhub\)/.test(read('start-here.html')));

// 6g. Pass 339 (2026-11-11): the browser trainers' history. Stooq's daily CSV is as CORS-dead as its quote poll,
//     and Finnhub's /stock/candle refuses a free key. Behavior is pinned by _test_history_sources.js.
const hbs = read('js/historical-bootstrap.js'), ats = read('js/auto-trainer.js'), wrs = read('js/weekly-refresh.js');
['js/historical-bootstrap.js', 'js/auto-trainer.js', 'js/stale-refresh.js', 'js/weekly-refresh.js'].forEach(f =>
  t(f + ' never fetches Stooq', !/fetch\([^)]*stooq|stooq\.com\/q\/d\/l|STOOQ_HOST \+/.test(read(f).replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')) ));
t('bootstrap reads the Worker bars in one request and parks a refused candle endpoint', /\/brain\/bars\?days=40&syms=' \+ syms\.join/.test(hbs) && /res\.status === 401 \|\| res\.status === 403\) \{ parkCandle/.test(hbs) && /lastCandleAt \+ FH_PACE_MS - Date\.now\(\)/.test(hbs));
t('bootstrap drops an unfinished bar and never fills a missing OHLC field', /etDay\(b\.ts\) === today && !b\.fin\) continue/.test(hbs) && !/open: j\.o\[i\] \|\| close/.test(hbs));
t('auto-trainer makes no request without candle access', /!HB\.candleAccess\(\)\) \{/.test(ats) && /return \{ skipped: 'no-history-source' \}/.test(ats) && !/fetchStooqHistory/.test(ats));
t('auto-trainer lock is released in a finally', /finally \{\s*\n\s*if \(claimed\) window\._autoTrainerRunning = false;/.test(ats));
t('trainers never overlap', /window\._autoTrainerRunning\) \{\s*\n\s*return \{ skipped: true, reason: 'auto-trainer-running'/.test(hbs) && /_historicalTrainerRunning\) return \{ skipped: 'bootstrap-running' \}/.test(ats));
t('weekly refresh respects the Worker-authoritative gate', /reason: 'worker-bridge-authoritative'/.test(wrs));
['historical-bootstrap', 'train-now', 'brain-debug'].forEach(p =>
  t(p + ' promises no Stooq history', !/bars from Stooq|Stooq bars|Stooq data|latest Stooq/.test(read(p + '.html'))));
t('train-now never reports a blanket "completed" for the auto-trainer', !/completed · main model \+ multi-horizon ensembles updated/.test(read('train-now.html')) && /if \(!n\) s\.err\(/.test(read('train-now.html')));

// 6h. Pass 340 (2026-11-11): data sources a US browser can actually read. Checked from Brandon's machine:
//     Binance futures + spot answer 451 ("restricted location"), Stooq sends no CORS headers, and a free Finnhub
//     key gets 403 on /calendar/economic, /stock/social-sentiment and /news-sentiment. Behavior is pinned by
//     _test_live_sources.js.
const fs6h = require('fs');
const allSrc = fs6h.readdirSync(__dirname).filter(f => f.endsWith('.html') && !f.startsWith('_')).map(f => [f, read(f)])
  .concat(fs6h.readdirSync(__dirname + '/js').filter(f => f.endsWith('.js')).map(f => ['js/' + f, read('js/' + f)]));
const strip = t => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const hits = re => allSrc.filter(([f, t]) => re.test(strip(t))).map(([f]) => f);
t('no page or module calls Binance (451 from the US)', hits(/fapi\.binance\.com|api\.binance\.com/).length === 0);
t('no page or module fetches Stooq (no CORS)', hits(/https:\/\/stooq\.com\/q/).length === 0);
t('no page calls Finnhub /calendar/economic (premium)', hits(/finnhub\.io\/api\/v1\/calendar\/economic/).length === 0);
t('crypto pages read OKX via okx-perps.js and poll only when visible', ['crypto-derivatives', 'crypto-basis'].every(p => {
  const h = read(p + '.html'); return /js\/okx-perps\.js\?v=/.test(h) && /if \(!document\.hidden\)/.test(h) && !/LIVE · BINANCE|live · Binance/.test(h); }));
t('SPY Radar and the options board read the calendar through EconFeed', ['spy-radar', 'options-board'].every(p => {
  const h = read(p + '.html'); return /EconFeed\.load\(\)/.test(h) && !/jget\('\/brain\/econ'\)/.test(h); }));
t('SPY Radar never calls the week clear from a feed that does not cover it', !/calendar risk is behind you/.test(read('spy-radar.html')) && /This is not an all-clear/.test(read('spy-radar.html')));
t('econ-feed refuses a calendar that does not cover today', /function covers\(cov, now\)/.test(read('js/econ-feed.js')) && /reason: tried\.length \? 'out-of-date' : 'unreachable'/.test(read('js/econ-feed.js')));
t('sentiment parks a refused premium endpoint and never bursts a batch', /res\.status === 401 \|\| res\.status === 403\) park\('social-sentiment'\)/.test(read('js/sentiment.js')) && !/await Promise\.all\(symbols\.map/.test(read('js/sentiment.js')));
t('the retired walk-forward page makes no edge claim', !/vMsg = '✓ REAL ALPHA'|runBacktest/.test(read('walk-forward-backtest.html')) && /href="proof\.html"/.test(read('walk-forward-backtest.html')));
t('no invented bid/ask: computeDerived sets none, real ones carry bidAskTs', (() => {
  const lv = read('js/live.js'); const cd = lv.slice(lv.indexOf('function computeDerived(q)'), lv.indexOf('function hasRealBidAsk'));
  return cd.length > 0 && !/q\.(bid|ask) =/.test(cd) && /q\.bidAskTs = Date\.now\(\)/.test(read('js/data-provider.js')); })());
t('the model spread feature uses only a real bid/ask', /spreadBps: \(isReal && q\.bid > 0 && q\.ask > 0 && q\.bidAskTs/.test(read('js/model.js')));
t('ticker and data-live show "—" for a seed, never its price', /<span class="ticker-price">—<\/span>/.test(appjs) && /priceEl\.textContent = seed \? '—'/.test(appjs) && /ps === 'stale-seed' \|\| ps === 'mock'\) \{\s*\n\s*el\.textContent = '—';/.test(read('js/live.js')));
t('the pill never says MOCK outside demo mode (first paint is LOADING)', /data-pill-label">LOADING<\/span>/.test(appjs) && !/data-pill-label">MOCK</.test(appjs) && /label = demo \? 'MOCK' : 'LOADING'/.test(appjs));
// Pass 341 (page smoke sweep 11/11): execution, portfolio-builder, position-sizing and vol-cone called charts.js
// helpers without loading charts.js (execution threw on load); dark-pool(-pro) prefilled 20-30 prints through an
// unguarded appendPrint(generatePrint()) although generatePrint() returns null by design (pass 308).
const chartFns = ['baseOptions', 'renderPriceChart', 'renderPriceWithMAChart', 'renderRSIChart', 'renderVolumeChart', 'renderSectorChart', 'renderFlowDonut', 'renderPerfChart', 'renderIVSmile', 'renderOIByStrike', 'renderMACD', 'generateSeries', 'timeLabels'];
const missCharts = allSrc.filter(([f]) => f.endsWith('.html') && !f.startsWith('_')).filter(([f, h]) => {
  const code = strip(h);
  const uses = chartFns.some(fn => new RegExp('\\b' + fn + '\\(').test(code) && !new RegExp('function ' + fn + '\\b').test(code));
  return uses && !/js\/charts\.js/.test(h);
}).map(([f]) => f);
t('every page that calls a charts.js helper loads charts.js' + (missCharts.length ? ' (missing: ' + missCharts.join(', ') + ')' : ''), missCharts.length === 0);
t('dark-pool pages ignore a null print', ['dark-pool', 'dark-pool-pro'].every(p => /function appendPrint\(p\) \{\s*\n\s*if \(!p\) return;/.test(read(p + '.html'))));
t('model-what-if writes no hand-labeled scenario into training rows', !/bpleone_train_v1/.test(strip(read('model-what-if.html'))) && !/id="saveBtn"/.test(read('model-what-if.html')));
t('model-what-if uses the model\'s real features and its own predict()', /ALL_FEATURES\.filter\(n => n !== 'bias'\)/.test(read('model-what-if.html')) && /m\.predict\(x\)/.test(read('model-what-if.html')) && !/'macd_hist','vol_z'/.test(read('model-what-if.html')));
t('potd-backtest logs picks from real prints only and never formats a null level', /\['stale-seed', 'mock', 'demo-sim'\]\.indexOf\(ps\) >= 0\) return null/.test(read('potd-backtest.html')) && /\$\{lv\(p\.entry\)\}/.test(read('potd-backtest.html')));
t('the retired historical trainer cannot overwrite the model', !/ModelStore\.save\(/.test(read('historical-trainer.html')) && /href="historical-bootstrap\.html"/.test(read('historical-trainer.html')));

// 6i. Pass 342 (Brandon's 11/13 screenshots, "A LOT OF THESE ARE BROKEN"): contradictions between pages.
t('no page says "trade with conviction" (the audit log may quote it)', hits(/trade with conviction/i).filter(f => f !== 'audit-log.html').length === 0);
t('the status bar reports the Worker brain, not the browser-local coach', /async function workerBrainStatus\(\)/.test(appjs) && /const st = await workerBrainStatus\(\);/.test(appjs) && !/BrainCoach\.summary\(\)/.test(appjs.slice(appjs.indexOf('function initBrainStatusBar'), appjs.indexOf('function initLivePulseTicker'))));
t('the home brain card reads the Worker status', /window\.workerBrainStatus\(\)/.test(read('index.html')) && !/BrainCoach\.summary\(\)/.test(read('index.html')));
t('the data pill re-renders when prices land (DataProvider path)', /window\.addEventListener\('bpleone:quotes', \(\) => \{ try \{ render\(DataProvider\.getStatus\(\)\)/.test(appjs));
t('the data banner names no retired Stooq feed and tags delayed equities DELAYED', !/Yahoo\/Stooq/.test(strip(read('js/data-mode-banner.js'))) && /mode: 'delayed', color: 'var\(--green\)'/.test(read('js/data-mode-banner.js')));
t('Alpha Scanner: no brain read or regime on NO PLAY days, no stale edge claim', /function brainHasNoRead\(sigs\)/.test(read('alpha-scanner.html')) && !/edge is real but marginal/.test(read('alpha-scanner.html')) && /sort\(\(a, b\) => \(b\.rvol \|\| 0\) - \(a\.rvol \|\| 0\)\)/.test(read('alpha-scanner.html')));
t('Confluence: no vote from a NO PLAY brain, live per-leg verdict, no stale insider claim', /const noRead = signals\.length > 0/.test(read('smart-money-confluence.html')) && /function paintVerdict\(sc\)/.test(read('smart-money-confluence.html')) && !/clears the drift null/.test(read('smart-money-confluence.html')) && !/carry comes from the insider leg/.test(read('smart-money-confluence.html')));
t('Horizons, Broadcast, Options Lab, Live Watcher honour NO PLAY', /const noPlay = !!\(picks && picks\.no_play\)/.test(read('horizons.html')) && /const noPlayH = !!\(picksH && picksH\.no_play\)/.test(read('broadcast.html')) && /const noPlay = !!\(picksR && picksR\.no_play\)/.test(read('options-lab.html')) && /const noRead = sg && \/\^no play\/i/.test(read('live-watcher.html')));
t('Broadcast pairs the brain with its OWN baseline and sample', /function brainRecord\(conf\)/.test(read('broadcast.html')) && !/\(v\.brain_hit_rate\*100\)\.toFixed\(1\) \+ '% vs a ' \+ \(v\.drift_base_rate/.test(read('broadcast.html')));
t('SPY Radar, Brain Coach, Algo Signals: no NO PLAY artifact read as a regime or bonus', /const noRead = \/\^no play\/i\.test\(spySig\.reason/.test(read('spy-radar.html')) && /function brainNoRead\(\)/.test(read('brain-coach.html')) && /if \(!brainNoRead\) sigList\.forEach/.test(read('algo-signals.html')));
t('Smart Money: the 13F cycle is computed, never hardcoded', !/filingDate > '20\d\d-\d\d-\d\d'/.test(read('smart-money-dashboard.html')) && /w\.latest\.filingDate > qeISO/.test(read('smart-money-dashboard.html')));
t('insider tiles count open-market trades only', /const om = data\.filter\(d => d\.openMarket\)/.test(read('insider-live.html')) && /const omAll = \(j\.transactions \|\| \[\]\)\.filter\(t => t\.openMarket\)/.test(read('smart-money-dashboard.html')) && /txns\.filter\(isOpenMarket\)\.forEach/.test(read('smart-money.html')));
t('keyless visitors get the Worker feed (smart-money insiders, dashboard headlines)', /\/brain\/insider\?symbol=/.test(read('smart-money.html')) && /fetch\(W \+ '\/brain\/news'/.test(read('dashboard.html')) && !/Connect Finnhub in <a href="settings\.html"/.test(read('dashboard.html')));
t('Brain P&L never shows a giant $0.00 for an empty browser session', !/<div class="big-number">\$0\.00<\/div><div class="subtitle">No resolved trades/.test(read('money-made.html')));
t('worker /brain/predict serves the live calibration and the NO PLAY flag', /const calibratedProb = calOn \? applyLiveCalibration\(adjProb, liveCal\) : modelProb;/.test(read('worker/src/index.js')) && /no_play: noPlay,/.test(read('worker/src/index.js')));
t('worker /brain/signals: no regime on NO PLAY days', /sigNoPlay \? 'no-read'/.test(read('worker/src/index.js')) && /no_play: !!sigNoPlay,/.test(read('worker/src/index.js')));

// 6j. Pass 343 (11/13): keyless visitors get the Worker's data, and nothing labels an estimate as the market's.
const visibleText = f => read(f).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');
const named = allSrc.filter(([f]) => f.endsWith('.html') && !f.startsWith('_') && f !== 'audit-log.html').filter(([f]) => /Brandon/.test(visibleText(f))).map(([f]) => f);
t('no page names Brandon in visible copy' + (named.length ? ' (' + named.join(', ') + ')' : ''), named.length === 0);
t('earnings pages read the Worker calendar, no key needed', /'\/brain\/earnings\?days=5'/.test(read('earnings-tonight.html')) && !/Need Finnhub key in Settings/.test(strip(read('earnings-tonight.html'))) && /'\/brain\/earnings\?days=6'/.test(read('tomorrow-playbook.html')) && /'\/brain\/earnings\?days=2'/.test(read('pre-market.html')));
t('pre-market headlines and earnings need no key', /PM_W \+ '\/brain\/news'/.test(read('pre-market.html')) && !/Connect Finnhub/.test(strip(read('pre-market.html'))) && /'\/brain\/news\?symbol='/.test(read('pre-market-scanner.html')) && !/need Finnhub key in Settings/.test(strip(read('pre-market-scanner.html'))));
t('an ATR estimate is never labeled implied or IV', !/high IV — consider IV crush/.test(read('tomorrow-playbook.html')) && !/High implied move — IV crush/.test(read('earnings-tonight.html')) && /Est\. move \(ATR\)/.test(read('earnings-tonight.html')));
t('earnings-playbook measures reactions at REAL report dates (never the fiscal period)', /'\/brain\/earnings-history\?src=edgar&symbol='/.test(read('earnings-playbook.html')) && !/new Date\(e\.period\)/.test(read('earnings-playbook.html')) && /if \(path === '\/brain\/earnings-history'\)/.test(read('worker/src/index.js')));
t('insider buy/sell typing is open-market only, and the scanner ignores old caches', /const sideOf = \(code, change\) => \(code === 'P' \|\| code === 'S'\)/.test(read('insider-congress-flow.html')) && /c\.tx\[k\]\.v === 2/.test(read('confluence-scanner.html')));
t('crypto page lists only crypto-exposed names, with the real source', !/BTC treasury/.test(strip(read('crypto.html'))) && !/BINANCE:BTCUSDT/.test(visibleText('crypto.html')));
t('replay never promises free intraday bars', !/free tier covers ~1 year intraday/.test(read('replay.html')) && /Needs an intraday data provider/.test(read('replay.html')));
t('feed headlines are escaped before innerHTML (pre-market-scanner)', /\$\{pmsEsc\(\(n\.headline \|\| ''\)\.slice\(0, 110\)\)\}/.test(read('pre-market-scanner.html')));

// 6k. Pass 344 (11/13): the whole-site content sweep (427 pages, text read after load) - keyless feeds, real
//     extended-hours trades, real quotes and daily indicators instead of tick buffers, no "undefined"/"NaN" in copy.
t('after-hours scanner: keyless feeds and REAL extended-hours trades (never the regular-session change)', /AH_W \+ '\/brain\/premarket\?syms='/.test(read('after-hours-scanner.html')) && /AH_W \+ '\/brain\/earnings\?days=1'/.test(read('after-hours-scanner.html')) && !/need Finnhub key/.test(strip(read('after-hours-scanner.html'))) && !/function getFinnhubKey/.test(read('after-hours-scanner.html')) && /x\.session === 'regular'/.test(read('after-hours-scanner.html')));
t('after-hours headlines are escaped and timed in ET', /\$\{esc\(\(n\.headline \|\| ''\)\.slice\(0, 110\)\)\}/.test(read('after-hours-scanner.html')) && /timeZone: 'America\/New_York', hour: '2-digit'/.test(read('after-hours-scanner.html')));
t('earnings-preview needs no key (Worker calendar, recs, financials, quote)', /wget\('\/brain\/earnings\?days=60'\)/.test(read('earnings-preview.html')) && !/connect Finnhub/.test(strip(read('earnings-preview.html'))));
t('brain-evolution uses the model\'s own feature names (FEATURES are strings)', /typeof f === 'string' \? f :/.test(read('brain-evolution.html')) && !/'rsi','macd_hist','vol_z'/.test(read('brain-evolution.html')));
t('brain-mobile leads with the Worker brain, local coach labeled local', /window\.workerBrainStatus\(\)/.test(read('brain-mobile.html')) && /local diagnostics, not the desk/.test(read('brain-mobile.html')));
t('global-markets + crypto-commodities: real quotes only, daily indicators from real closes', ['global-markets.html', 'crypto-commodities.html'].every(f => /function realQ\(sym\)/.test(read(f)) && (/\/brain\/history\?sym=/.test(read(f)) || (/DailyHistory\.closes\(sym\)/.test(read(f)) && /js\/daily-history\.js/.test(read(f)))) && !/TA\.snapshot\(asset\.sym\)/.test(read(f)) && !/feat-live">LIVE</.test(read(f))));
t('global-markets never claims US-listed country ETFs lead the US open', !/overnight sentiment 6-12 hours before US open/.test(read('global-markets.html')));
t('model-compare: only models that produce a number vote (no NaN, no phantom LOSS)', /\.filter\(v => v != null\)\.map\(v => v >= 0\.5\)/.test(read('model-compare.html')) && !/High confidence buys/.test(read('model-compare.html')));

t('technical-analysis: no formula RSI, daily Wilder RSI from real bars', !/rsi\(hist\) \|\| \(50 \+ q\.changePct \* 2\)/.test(read('technical-analysis.html')) && /\/brain\/bars\?days=40&syms=/.test(read('technical-analysis.html')));
t('no invented +/-1% day range around the prior close', !/q\.dayLow \|\| q\.prevClose \* 0\.99/.test(read('technical-analysis.html')) && !/q\.dayLow \|\| q\.prevClose \* 0\.99/.test(read('momentum.html')) && /cur\.dayHigh = v\.dayHigh; cur\.dayLow = v\.dayLow;/.test(read('js/worker-quotes.js')));
t('momentum and technical-analysis never rank seeds (keyless visitors are provider mock)', !/usingMock \|\| q\.fresh/.test(read('momentum.html')) && !/usingMock \|\| q\.fresh/.test(read('technical-analysis.html')));
const liveBadge = allSrc.filter(([f]) => f.endsWith('.html') && f !== 'brain-heartbeat.html').filter(([f, t]) => /class="feat-badge feat-live">LIVE</.test(t)).map(([f]) => f);
t('no static LIVE badge on a delayed-data page' + (liveBadge.length ? ' (' + liveBadge.join(', ') + ')' : ''), liveBadge.length === 0);
t('brain-proof writes no test or force-resolved entry into the real journal', !/function injectTest|function forceResolve/.test(read('brain-proof.html')));
t('market timestamps are ET (alpha, confluence, alerts, brain-proof)', /timeZone: 'America\/New_York', hour: 'numeric', minute: '2-digit' \}\) \+ ' ET · ' \+ _allSignals/.test(read('alpha-scanner.html')) && /' ET · insider feed cached hourly'/.test(read('smart-money-confluence.html')));
t('backtest skill is labeled backtest next to live accuracy', /stat\('Skill vs the bar \(backtest\)'/.test(read('money-made.html')));

t('earnings-playbook never re-shows a pre-EDGAR cached analysis, and analyzes on load', /const KEY = 'bpleone_earnings_playbook_v3';/.test(read('earnings-playbook.html')) && /localStorage\.removeItem\('bpleone_earnings_playbook_v2'\)/.test(read('earnings-playbook.html')) && /\} else \{\s*runAnalysis\(\);\s*\}/.test(read('earnings-playbook.html')));

// 6l. Pass 346 (11/16): the Edge Scorecard explains NO PLAY from the brain's own daily fit and lists every tested idea,
//     failures included; worker pass-327 keeps the daily fit as history and no longer carries a contact in its source.
t('edge-scorecard shows the daily self-check and every tested idea (failures stay listed)', /async function loadCalibration\(\)/.test(read('edge-scorecard.html')) && (read('edge-scorecard.html').match(/<tr><td>/g) || []).length >= 9 && /One-week reversal, measured against SPY/.test(read('edge-scorecard.html')) && /Drift after the earnings-day move/.test(read('edge-scorecard.html')));
t('worker source carries no personal contact (SEC agent comes from the SEC_UA secret)', !/@gmail\.com/.test(read('worker/src/index.js')) && /function secUA\(env\)/.test(read('worker/src/index.js')));

// 6m. Pass 347 (11/16): the reversed short-volume hypothesis is graded ONLY on weeks after its registration, from public
//     data, with no verdict before 26 weeks; Learn purges the synthetic seed; Brain Hub leads with the Worker brain.
t('short-volume out-of-sample test counts only weeks from its registration and gives no early verdict', /const FIRST_WEEK = '2026-11-20', NEED_WEEKS = 26/.test(read('_short_volume_oos.js')) && /if \(d0 < FIRST_WEEK\) continue;/.test(read('_short_volume_oos.js')) && /rows\.length < NEED_WEEKS \? 'NO VERDICT YET'/.test(read('_short_volume_oos.js')) && fs6h.existsSync(__dirname + '/.github/workflows/short-volume-oos.yml'));
t('Edge Scorecard lists the failed short-volume test and the running out-of-sample one', /Heavy short selling predicts losers/.test(read('edge-scorecard.html')) && /async function loadShortVolumeOOS\(\)/.test(read('edge-scorecard.html')));
t('Brain Hub leads with the desk brain (Worker), local panels labeled local', /id="deskBrain"/.test(read('brain-hub.html')) && /async function deskBrain\(first\)/.test(read('brain-hub.html')) && /deskBrain\(true\);/.test(read('brain-hub.html')) && /This browser&rsquo;s own model \(local/.test(read('brain-hub.html')));
t('learn.js has no seeding function and purges t_seed_ trades', !/function seedIfEmpty/.test(read('js/learn.js')) && /function purgeSyntheticSeed\(\)/.test(read('js/learn.js')));

// 6n. Pass 348 (11/16; worker pass-328): the brain's WHOLE live record is public (paged /brain/journal, oldest first;
//     graded 5-day calls keep their exit price and time) and downloadable from the Edge Scorecard; a 390px phone sweep
//     of every page found the nav's tools off-screen site-wide and clipped grids (fixed in css/style.css).
t('worker pages the full journal (offset, lite) and keeps each 5-day exit price', /const offRaw = url\.searchParams\.get\('offset'\);/.test(read('worker/src/index.js')) && /order: 'oldest first'/.test(read('worker/src/index.js')) && /entry\.exitPx5 = Math\.round\(cur\.last \* 10000\) \/ 10000; entry\.exitTs5 = Date\.now\(\);/.test(read('worker/src/index.js')));
t('Edge Scorecard downloads every graded call by paging the Worker, and says so when the Worker is too old', /async function downloadRecord\(\)/.test(read('edge-scorecard.html')) && /\/brain\/journal\?offset=' \+ off \+ '&n=2000&lite=1'/.test(read('edge-scorecard.html')) && /needs worker pass-328/.test(read('edge-scorecard.html')));
t('layout: grid children may shrink; the nav tools take their own row at every width and never wrap internally', /\.grid > \*, \.grid-2 > \*, \.grid-3 > \*, \.grid-4 > \*, \.grid-12 > \* \{ min-width: 0; \}/.test(read('css/style.css')) && /\n\.nav-container \{ flex-wrap: wrap; row-gap: 6px; height: auto; min-height: 64px; \}/.test(read('css/style.css')) && /\n\.nav-actions > \* \{ flex-shrink: 0; white-space: nowrap; \}/.test(read('css/style.css')) && /\n\.nav-actions \{ flex: 1 1 100%; justify-content: flex-end; padding-bottom: 8px; \}/.test(read('css/style.css')));
t('phone: the brain-status bar sits above the tab bar instead of covering it; the account pill lives in the nav, not over the ticker', /#brain-status-bar \{ bottom: 66px !important;/.test(read('css/style.css')) && /body\.has-bsb \{ padding-bottom: 100px; \}/.test(read('css/style.css')) && /document\.body\.classList\.add\('has-bsb'\)/.test(read('js/app.js')) && /na\.insertBefore\(slot, na\.querySelector\('a\.btn-primary'\)\)/.test(read('js/auth.js')));
t('setup wizard binds its symbol prices to the live feed (no months-old hardcoded quotes)', !/\$138\.27|\$587\.42|\$562\.18/.test(read('setup-wizard.html')) && /data-live="NVDA:last"/.test(read('setup-wizard.html')));

// 6o. Pass 349 (11/16; worker pass-329): the live record week by week, against calling UP every time (the fair,
//     ex-ante bar; a week's majority direction needs hindsight and is not shown). Partly graded weeks are marked and
//     left out of the tally. Unit tests: node _test_record.js.
t('Edge Scorecard charts the weekly record from /brain/record (journal fallback), fair bar only, partial weeks left out', /async function loadWeekly\(\)/.test(read('edge-scorecard.html')) && /WORKER \+ '\/brain\/record'/.test(read('edge-scorecard.html')) && /const full = rows\.filter\(r => !r\.partial\);/.test(read('edge-scorecard.html')) && !/beatMaj|majority direction in/.test(read('edge-scorecard.html')));
t('phone: Feedback button and first-visit card sit above the tab bar and status line', /body\.has-bsb #fb-btn, body\.has-bsb #sh-nudge \{ bottom: 124px; \}/.test(read('css/style.css')) && /body #fb-btn, body #sh-nudge \{ bottom: 76px; \}/.test(read('css/style.css')));
// Pass 349: 33 Chart.js canvases on 26 pages (Brain Hub, Ticker, auto-paper...) were fill-parent charts
// (responsive, maintainAspectRatio:false) in auto-height cards, so they grew without limit (9,000-13,000px after
// 6 s, seconds of CPU). Each now sits in a fixed-height position:relative box. Sweep: PROBE=_sweep/probes/runaway-canvas.js.
(function () {
  const files = fs6h.readdirSync(__dirname).filter(f => f.endsWith('.html'));
  let boxes = 0, bad = [];
  files.forEach(f => { const s = read(f); const m = s.match(/<div data-fix="pass349" style="position:relative;height:\d+px;"><canvas\b[^>]*><\/canvas><\/div>/g); boxes += m ? m.length : 0; if (/data-fix="pass349"[^>]*>\s*<canvas\b[^>]*\bheight="/.test(s)) bad.push(f); });
  t('runaway charts stay in fixed-height boxes (138 canvases, no height attribute inside the box)', boxes >= 138 && !bad.length);
})();
t('the TA warm-up batches Worker bars requests (one /brain/bars call, not one per symbol)', /function _flushBarsBatch\(\)/.test(read('js/data-provider.js')) && /setTimeout\(_flushBarsBatch, 50\)/.test(read('js/data-provider.js')));
t('dark theme muted text meets ~4.5:1 on cards; links without a class are never browser-default blue', /--text-muted: #7b8aa0;/.test(read('css/style.css')) && /a:not\(\[class\]\) \{ color: var\(--accent\); \}/.test(read('css/style.css')));
t('System Status checks that the brain logged a call for every name on the latest day', /add\('Daily captures'/.test(read('system-status.html')));
t('light theme: the NO PLAY box uses theme text colours (no fixed white on its light pink box)', !/color:#fff;/.test(read('js/no-play-gate.js')) && /color:var\(--text-secondary\)'/.test(read('js/no-play-gate.js')));
t('swa-tracker never prints 0/undefined (stats always carries minSnapshots)', /ready: false, minSnapshots: MIN_SNAPSHOTS/.test(read('js/swa.js')));

// 6p. Pass 350 (11/16; worker pass-331): the record is also graded against the brain's OWN up/down mix assigned at
//     random (chance_rate = c*u + (1-c)*(1-u)); beating "always up" alone can come from calling down more often in a
//     falling market. No hindsight "majority direction" bar anywhere on the scorecard. History pages batch their
//     /brain/history requests (one ?syms= call). Tests: node _test_record.js, node _test_history_batch.js.
t('Edge Scorecard grades the weekly record against its own up/down mix at random (skill bars)', /function withChance\(rows\)/.test(read('edge-scorecard.html')) && /r\.called_up \* r\.up_rate \+ \(1 - r\.called_up\) \* \(1 - r\.up_rate\)/.test(read('edge-scorecard.html')) && /skillChart\(rows, w\)/.test(read('edge-scorecard.html')));
t('no hindsight "majority direction" bar on the Edge Scorecard', !/majority direction/.test(strip(read('edge-scorecard.html'))) && !/Math\.max\(last\.up_rate, 1 - last\.up_rate\)/.test(read('edge-scorecard.html')));
t('record.js reports chance_rate and skill; the calibration log keeps called_up', /chance_rate: r4\(ch\)/.test(read('worker/src/record.js')) && /skill: r4\(h - ch\)/.test(read('worker/src/record.js')) && /called_up: \+\(calledUp \/ pairs\.length\)/.test(read('worker/src/index.js')));
t('DailyHistory batches closes() calls into one /brain/history?syms= request, with a ?sym= fallback', /'\/brain\/history\?syms='/.test(read('js/daily-history.js')) && /setTimeout\(flush, 30\)/.test(read('js/daily-history.js')) && /batchOk = false/.test(read('js/daily-history.js')));

// 6q. Pass 351 (11/16; worker pass-332): the record split by day into TIMING (does its daily up-share track the share
//     that rose?) and PICKING (within a day, do its higher-rated names rise more?), with errors across weeks because
//     neighbouring days overlap; one-sided days counted. Live inputs match the bootstrap's (VIX and time of day stay
//     neutral, as in training). Tests: node _test_record.js, node _test_feature_parity.js.
t('Edge Scorecard shows timing vs picking from /brain/record by_day, with a note until the Worker serves it', /function renderByDay\(bd\)/.test(read('edge-scorecard.html')) && /renderByDay\(rec && rec\.by_day\)/.test(read('edge-scorecard.html')) && /worker pass-332\); it appears here once that is deployed/.test(read('edge-scorecard.html')));
t('the by-day split takes its errors across WEEK averages (days overlap), never across days', /const byWeek = key =>/.test(read('worker/src/record.js')) && /const sel = meanSe\(byWeek\('skill'\)\), rc = meanSe\(byWeek\('rank_corr'\)\);/.test(read('worker/src/record.js')));
t('the live tick no longer feeds VIX or time of day into inputs the bootstrap holds at 0.5', !/f\[18\] = clamp\(\(marketSnap\.vix/.test(read('worker/src/index.js')) && !/f\[20\] = clamp\(\(etHour\(\)/.test(read('worker/src/index.js')));
t('/brain/record edge-cache key carries the Worker version (a deploy serves new fields at once)', /new Request\(url\.origin \+ '\/brain\/record\?v=' \+ WORKER_VERSION/.test(read('worker/src/index.js')));

// 6r. Pass 352 (11/16): whole-site contrast sweep (427 pages x dark + light at 1,280px, _sweep/probes/contrast.js).
//     Real defects it surfaced: Risk Gauge multiplied its 0-35% scale by 100 twice (any risk over 0.35% of bankroll
//     drew a full bar) and its 5/10/25% markers sat at 5/10/25% of the WIDTH; overflow:hidden clipped their labels.
t('risk gauge: the bar is pct / 35%, markers at X/35 of the width, labels not clipped', /const displayPct = Math\.min\(100, pct \/ 0\.35 \* 100\);/.test(read('risk-gauge.html')) && !/const displayPct = Math\.min\(100, \(pct \* 100\)/.test(read('risk-gauge.html')) && /left:14\.29%;"><div class="lbl">5%/.test(read('risk-gauge.html')) && /left:71\.43%;"><div class="lbl">25%/.test(read('risk-gauge.html')) && !/\.gauge-bar \{[^}]*overflow:hidden/.test(read('risk-gauge.html')));
t('correlation heatmap picks dark or light cell text by contrast (no fixed grey on coloured cells)', /function inkFor\(r, g, b, a\)/.test(read('correlations-live.html')) && !/intensity > 0\.6 \? '#fff' : '#9ca3af'/.test(read('correlations-live.html')));
t('dark-theme purple reads as text (#a78bfa)', /--purple: #a78bfa;/.test(read('css/style.css')));
t('the weekly record counts undated calls, so the page can reconcile it with /brain/metrics', /if \(!wk\) \{ undated\+\+; continue; \}/.test(read('worker/src/record.js')) && /logged before calls carried a date, so they cannot be placed in a week/.test(read('edge-scorecard.html')));
t('the SAMPLE banner uses theme colours (it was pale yellow text and white links on light yellow in the light theme)', /color:var\(--yellow\);/.test(read('js/sample-data-banner.js')) && !/color:#fbbf24/.test(read('js/sample-data-banner.js')) && !/style="color:#fff;text-decoration:underline;"/.test(read('js/sample-data-banner.js')));
(function () {
  const pages = fs6h.readdirSync(__dirname).filter(f => f.endsWith('.html'));
  const purple = pages.filter(f => /color:\s*#a78bfa/.test(read(f)));
  const inset = pages.filter(f => /background:\s*rgba\(0,\s*0,\s*0,\s*0\.2\)/.test(read(f)));
  t('no page hard-codes the dark-theme purple as text or a black-tint box (theme tokens --purple / --inset-bg)', !purple.length && !inset.length && /--inset-bg: rgba\(15, 23, 42, 0\.05\);/.test(read('css/style.css')));
  const heat = ['cross-asset-correlations', 'seasonality', 'heatmap', 'correlation', 'day-pnl-calendar', 'iv-skew', 'economic-events', 'insider-clusters', 'order-flow'];
  t('heatmap pages pick cell ink by contrast (CellInk, never window.Ink: Chromium already defines Ink)', heat.every(f => /js\/ink\.js/.test(read(f + '.html')) && /CellInk\.watch\(/.test(read(f + '.html'))) && /window\.CellInk = \{ fix, watch, inkFor, bgOf \};/.test(read('js/ink.js')) && !/window\.Ink\s*=|\|\|\s*window\.Ink\)/.test(read('js/ink.js')));
})();

// 6s. Pass 354 (11/16 evening): defects found by screenshotting the LIVE site (LIVE=1 sweep), not by local sweeps.
t('Live Correlations is a real correlation of daily returns (60 sessions, batched history), laid out as a grid', /class="corr-grid"/.test(read('correlations-live.html')) && /DailyHistory\.pearson\(ra, rb\)/.test(read('correlations-live.html')) && !/pseudo-correlation from co-direction/.test(read('correlations-live.html')) && /js\/daily-history\.js/.test(read('correlations-live.html')));
t('Worker-fed earnings / insider pages never say SYNTHETIC (body data-feed="worker")', ['earnings-calendar', 'earnings-playbook', 'earnings-tonight', 'insider-congress-flow'].every(f => /data-feed="worker"/.test(read(f + '.html'))) && /needs === 'earnings' && viaWorker/.test(read('js/data-mode-banner.js')));
t('no page claims "your live Finnhub feed" for data that comes from the Worker', !['heatmap.html', 'plays.html', 'dashboard.html'].some(f => /your live Finnhub feed|from your Finnhub feed/.test(read(f))));
t('Ticker shows REAL-TIME / DELAYED ~15 MIN / LAST CLOSE, never a static LIVE chip', /function paintLatency\(\)/.test(read('ticker.html')) && !/<span class="lat-dot"><\/span> LIVE<\/span>/.test(read('ticker.html')));
t('System Status: weekly jobs judged by their last success; House PTR freshness read from checkedAt', /weekly: true, firstDue: '2026-11-21'/.test(read('system-status.html')) && /congress\.checkedAt \|\| congress\.fetchedAt/.test(read('system-status.html')));

// 6t. Pass 355 (11/16; worker pass-333): the brain's market echo. Its daily up-share correlated +0.66 with the share
//     that rose in the batch graded just before (lag 6); the live update now uses errors against the batch mean, and
//     the echo is published (/brain/lean) and pre-registered to fall below +0.25. Tests: _test_live_update.js.
t('the live update is cross-sectional (batch-demeaned) and pre-registered', /trainStepErr\(model, it\.f, errs\[i\] - meanErr\)/.test(read('worker/src/index.js')) && fs6h.existsSync(__dirname + '/_research/PREREG-2026-11-16-live-update-echo.md') && /below \*\*\+0\.25\*\*/.test(read('_research/PREREG-2026-11-16-live-update-echo.md')));
t('live bar history is long enough for the 50-day inputs (60 bars, not 40)', /const LIVE_BARS = 60;/.test(read('worker/src/index.js')) && !/history\.length > 40\) history\.splice/.test(read('worker/src/index.js')));
// 6u. Pass 357 (11/16): whole-site LIVE screenshot review.
t('Brain Health / Pro: an empty new browser is not DEGRADED, and lazy modules are not CRITICAL while loading', /checks\.empty\+\+/.test(read('brain-health.html')) && /◌ NEW BROWSER/.test(read('brain-health.html')) && /const settling = \(Date\.now\(\) - PAGE_T0\) < 10000;/.test(read('brain-health-pro.html')));
t('the sample banner is not stamped on real-data pages (crypto-derivatives, daily-stats, sector-flow, sentiment-heat)', !/'(crypto-derivatives|daily-stats|sector-flow|sentiment-heat)':/.test(read('js/sample-data-banner.js')));
t('the risk guide never sizes or picks strikes from the brain’s confidence, and its options arithmetic is per 100 shares', !/Model probability ≥ <strong>65%/.test(read('how-to-make-money.html')) && !/buy <strong>65 contracts<\/strong>/.test(read('how-to-make-money.html')) && /\$120 a contract/.test(read('how-to-make-money.html')) && !/Conviction 75%\+ → can go further OTM/.test(read('how-to-make-money.html')) && !/auto-feeds the brain/.test(read('how-to-make-money.html')));
(function () {
  // Pass 357 (part 2): no page tells readers to size up on the model's confidence or a confidence tier.
  const sizeUp = /(size up on high-confidence|could size up|size up on conviction|amplify size 1\.10|Size up: 1\.5-2\.5%|Trade these with full size|Full conviction sizing|High-conviction\. Full size)/;
  const offenders = fs6h.readdirSync(__dirname).filter(f => f.endsWith('.html') && f !== 'audit-log.html' && sizeUp.test(read(f)));
  t('no page sizes up on model confidence (' + (offenders.join(', ') || 'none') + ')', !offenders.length && /if \(score >= 0\.85\) return 1\.00;/.test(read('js/ensemble-agreement.js')));
  t('ML Status: an untrained browser model is NEW, not NEEDS ATTENTION; accuracy graded against drift, not 50%', /◌ NEW BROWSER/.test(read('ml-status.html')) && !/above random baseline/.test(read('ml-status.html')));
})();
t('profit calculators open on NO edge (projector, risk of ruin) and say inputs must be measured', /id="wr" value="50"/.test(read('pnl-projector.html')) && /id="winR" value="1\.0"/.test(read('pnl-projector.html')) && /id="winRate" value="50"/.test(read('risk-of-ruin.html')) && /id="winR" value="1\.0"/.test(read('risk-of-ruin.html')));
t('self-test no longer expects confidence to size up, and measures risk by drawdown', /confidence never sizes past the 5% cap/.test(read('self-test.html')) && !/higher conviction -> more size/.test(read('self-test.html')) && /bigger risk -> deeper drawdowns/.test(read('self-test.html')));
// 6v. Pass 358 (11/29; worker pass-335): the retrain guard compares on the same window; a kept model's level resets.
t('a kept incumbent is re-anchored, and the echo pre-registration carries its dated amendment', /let reanchor = null;/.test(read('worker/src/index.js')) && /## Amendment, 2026-11-29/.test(read('_research/PREREG-2026-11-16-live-update-echo.md')));
// 6y. Pass 361 (11/29; worker pass-336). The pass-335 guard re-scored the incumbent with today's weights (in sample:
//     the live update trains on graded calls) and by raw accuracy (a constant DOWN call "hit" 59.8% of a falling
//     window), so it kept it over the new fit. Now: the incumbent's own journaled calls vs the candidate's
//     walk-forward predictions, same name-days, by AUC. Detail: node _test_retrain_guard.js.
t('retrain guard: live calls vs walk-forward on shared name-days by AUC; recovery arms on AUC; one re-run when live', /compareOnSharedCalls\(/.test(read('worker/src/index.js')) && /liveCallMap\(guardJournal, isNyseHolidayWeekday\)/.test(read('worker/src/index.js')) && /guard_version: 3,/.test(read('worker/src/index.js')) && /deployedAuc < RECOVERY_AUC/.test(read('worker/src/index.js')) && !/PROMOTE_TOL/.test(read('worker/src/index.js')) && /champs\.guard_version !== 3/.test(read('worker/src/index.js')) && /## Note, 2026-11-29 \(guard\)/.test(read('_research/PREREG-2026-11-16-live-update-echo.md')));
t('a retrain stores finished sessions’ bars final, and the last-retrain time is the last fit that ran', /if \(finalSrc && \(dayKey < bootTodayKey \|\| \(dayKey === bootTodayKey && bootAfterClose\)\)\) bar\.fin = 1;/.test(read('worker/src/index.js')) && /last_retrain: \(champsH && champsH\.fittedAt\)/.test(read('worker/src/index.js')) && /health\.last_retrain/.test(ss) && /health\.last_retrain/.test(read('brain-hub.html')));
t('the quotes route fetches names it has no quote for on every request (detail: _test_quotes_missing.js)', /const missing = req\.filter\(s => !q\[s\] && !\(now - \(QUOTE_MISS\.get\(s\) \|\| 0\) < QUOTE_MISS_MS\)\);/.test(read('worker/src/index.js')) && /: missing;/.test(read('worker/src/index.js')));
t('every page reads the backtest through wfRead; none calls its base rate the market’s up-drift', ['today.html', 'pick-of-day.html', 'proof.html', 'money-made.html', 'edge-scorecard.html', 'start-here.html', 'edge-lab.html', 'brain-proof.html', 'daily-post.html', 'brain-coach.html'].every(f => /window\.wfRead/.test(read(f))) && /window\.wfRead = wfRead;/.test(read('js/app.js')) && ['today.html', 'pick-of-day.html', 'proof.html', 'money-made.html', 'index.html', 'edge-scorecard.html', 'start-here.html', 'brain-proof.html', 'share.html', 'daily-post.html', 'brain-coach.html'].every(f => !/up-drift, not skill|upward drift \(base rate|market\'s ' \+ \(\(base|natural drift \(~|genuine signal/.test(read(f))));
t('wfRead shows no hindsight bar: without the own-mix fields there is no bar and no pass', /const bar = hasMix \? wf\.chance_rate : null;/.test(read('js/app.js')) && /beats: hasMix && wf\.beats_base_rate_95 === true/.test(read('js/app.js')));
t('the home page pairs the live hit rate with the live record’s own chance, not the backtest’s base rate', /fetch\(W \+ '\/brain\/record'/.test(read('index.html')) && /id="home-tr-read"/.test(read('index.html')) && !/wf\.base_rate/.test(read('index.html')));
t('/brain/metrics tests the backtest by week and keeps the row-count figures only as *_raw', /weeklySkill\(dated\.map/.test(read('worker/src/index.js')) && /z_score_raw:/.test(read('worker/src/index.js')) && /beats_base_rate_95: beats,/.test(read('worker/src/index.js')));
t('the level reset applies to whichever model is deployed; a one-sided day is explained as a level; a pinned echo test is not a pass', /reanchor = levelReset\(deployedModel, deployedPlatt, trainingExamples\);/.test(read('worker/src/index.js')) && /That is a level, not a signal/.test(read('brain-hub.html')) && /pinned \? 'not_testable'/.test(read('worker/src/lean.js')) && /not testable/.test(read('edge-scorecard.html')));
t('the proof page describes the retrain as new fit vs live model and shows the comparison', /id="champ-guard"/.test(read('brain-proof.html')) && /g\.incumbent_live\.auc/.test(read('brain-proof.html')) && !/promotes the winner as the live model/.test(read('brain-proof.html')) && !/genuine autonomous experimentation/.test(read('brain-proof.html')));
// 6w. Pass 359 (11/29): Macro is built from real quotes (it was a mid-2024 mock-up with a Math.random gold/oil chart).
t('Macro reads real quotes, history and the calendar; no random series, no frozen 2024 numbers', /'\/brain\/quotes\?syms='/.test(read('macro.html')) && /DailyHistory\.closes/.test(read('macro.html')) && /EconFeed\.load\(\)/.test(read('macro.html')) && !/Math\.random/.test(read('macro.html')) && !/5,621\.84|5\.25-5\.50%/.test(read('macro.html')) && !/'macro\.html'/.test(read('all-tools.html').split('SAMPLE_FILES')[1] ? read('all-tools.html').split('SAMPLE_FILES')[1].split(']);')[0] : ''));
t('trade quality gives no star for confidence (a stop + dollar risk instead)', /c\.definedRisk = /.test(read('js/trade-quality-scorer.js')) && !/c\.conviction = \(trade\.conviction/.test(read('js/trade-quality-scorer.js')));
t('Brain Hub explains the lean, shows the echo, and says when the inputs do not explain it', /function loadLean\(\)/.test(read('brain-hub.html')) && /the inputs barely explain today/.test(read('brain-hub.html')) && /'\/brain\/lean'/.test(read('brain-hub.html')) && /if \(path === '\/brain\/lean'\)/.test(read('worker/src/index.js')));

// 6x. Pass 360 (11/29; worker pass-335): NYSE holidays. The tick ran on closed days (6/19, 7/3, 9/7, 11/26/2026) and
//     copied the prior session's bars and calls; the gate now knows the calendar, a stale-session quote logs nothing,
//     the copied bar is removed, and the copied calls are disclosed, not scored. Tests: node _test_calendar.js,
//     node _test_holiday_tick.js, node _test_bars.js.
t('the minute tick, digests and snapshots skip NYSE holidays; a stale-session quote pushes no bar and logs no call', /if \(!isNyseTradingDay\(etDayKey\(Date\.now\(\)\)\)\) return false;/.test(read('worker/src/index.js')) && /if \(staleSession\) continue;/.test(read('worker/src/index.js')) && /isNyseTradingDay\(day\)/.test(read('worker/src/snapshots.js')));
t('the site calendar (window.MarketCalendar) drives the nav session and the next-session loops (detail: _test_market_calendar.js)', /window\.MarketCalendar = \(function \(\) \{/.test(read('js/app.js')) && /if \(!window\.MarketCalendar\.isTradingDate\(et\)\) return 'closed';/.test(read('js/app.js')) && ['after-hours-scanner.html', 'daily-debrief.html', 'earnings-tonight.html', 'pre-market-scanner.html', 'tomorrow-playbook.html'].every(f => /window\.MarketCalendar \? !MarketCalendar\.isTradingDate\(/.test(read(f))));
t('closed-day calls stay in the journal, are not trained on, and are disclosed beside the record (with the total if included)', /rec\.closed_day = closedDayCalls\(journal\);/.test(read('worker/src/index.js')) && /total_if_included/.test(read('worker/src/index.js')) && /!isNyseHolidayWeekday\(entry\.dayKey\)\) liveBatch\.push/.test(read('worker/src/index.js')) && /Also left out: /.test(read('edge-scorecard.html')));

// 7. Worker sources parse strictly. `node --check` passed an ES-module file with an unescaped quote in a
//    string (found 2026-11-03), so parse the bodies as scripts with imports/exports stripped.
['worker/src/index.js', 'worker/src/grading.js', 'worker/src/radar.js', 'worker/src/bars.js', 'worker/src/snapshots.js', 'worker/src/econ.js', 'worker/src/earnings.js', 'worker/src/calendar.js', 'worker/src/quote.js', 'worker/src/record.js', 'worker/src/lean.js', 'worker/src/guard.js'].forEach(f => {
  const body = read(f).replace(/^import .*$/mg, '').replace(/^export default /mg, 'const __d = ').replace(/^export /mg, '');
  let okParse = true; try { new vm.Script('(async () => {' + body + '\n})'); } catch (e) { okParse = false; console.log('  ' + f + ': ' + e.message); }
  t(f + ' parses strictly', okParse);
});

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
