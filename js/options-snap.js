/* ===========================================
   BPLEONE — Options flow snapshot reader (flow desk, 2026-12-15)
   ---
   The snapshot chain (GitHub Actions, every ~15 min in market hours) publishes
   /data/snap/options-flow.json in the SAME shape as the worker's
   /brain/options-flow, plus unusual contracts, levels and GEX per name, and
   /data/snap/options-tide.json (the day's running call vs put premium) and
   each name's chain (snap-data branch, refreshed about every 15 min).
   Pages read the snapshot first and fall back to the worker. NEVER fabricates:
   missing or stale files come back as null and the page says so.
   =========================================== */
(function () {
  var MAX_AGE_MS = 4 * 864e5;   // the last session stays readable over a weekend; pages show "as of"
  function bucket() { return Math.floor(Date.now() / 300000); }
  async function getJson(path) {
    try {
      var ctrl = new AbortController();
      var to = setTimeout(function () { ctrl.abort(); }, 7000);
      var r = await fetch(path + '?b=' + bucket(), { signal: ctrl.signal });
      clearTimeout(to);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
  }
  function withAge(j) {
    if (!j || !j.updatedAt) return null;
    var age = Date.now() - j.updatedAt;
    if (age > MAX_AGE_MS) return null;
    j.ageMin = Math.max(0, Math.round(age / 60000));
    return j;
  }
  // 12/22 audit: the site's own copy lags each snapshot by a few minutes while GitHub Pages rebuilds, while the
  // chains come straight from the repo, so one page could show tiles from one snapshot and a chain from the next.
  // Read the flow file straight from the repo too (same ~5 min cache as the chains); the site copy is the fallback.
  var MAIN_RAW = 'https://raw.githubusercontent.com/Keyvaniath/bpleone-options-desk/main';
  async function fresh(path) {
    var a = await getJson(MAIN_RAW + path);
    if (a && a.updatedAt) return a;
    return await getJson(path);
  }
  async function flow() {
    var j = await fresh('/data/snap/options-flow.json');
    return (j && j.ok && Array.isArray(j.flows) && j.flows.length) ? withAge(j) : null;
  }
  // Daily IV30 history and IV rank per name (written by _iv_history.js once per run; history starts 12/15/2026).
  async function ivHistory() {
    var j = await getJson('/data/snap/iv-history.json');
    return (j && j.ranks && j.updatedAt) ? j : null;
  }
  async function tide() { return withAge(await fresh('/data/snap/options-tide.json')); }
  // Per-name chain (/data/snap/chain/SYM.json, compact rows) expanded to the worker's
  // /brain/options-chain contract shape: {type:'call'|'put', strike, expiration, bid, ask, mid, iv, delta, gamma, theta, oi, volume}.
  function expandChain(j) {
    if (!j || !j.ok || !Array.isArray(j.rows) || !Array.isArray(j.cols)) return null;
    var ix = {}; j.cols.forEach(function (c, i) { ix[c] = i; });
    var contracts = j.rows.map(function (r) {
      var bid = r[ix.bid], ask = r[ix.ask], last = r[ix.last];
      var mid = (bid != null && ask != null && ask > 0 && ask >= bid) ? (bid + ask) / 2 : (last > 0 ? last : null);
      return { type: r[ix.t] === 'C' ? 'call' : 'put', strike: r[ix.k], expiration: r[ix.exp], bid: bid, ask: ask, last: last, mid: mid,
        iv: r[ix.iv], oi: r[ix.oi] || 0, volume: r[ix.vol] || 0, delta: r[ix.delta], gamma: r[ix.gamma], theta: r[ix.theta] };
    });
    var expirations = [];
    contracts.forEach(function (c) { if (c.expiration && expirations.indexOf(c.expiration) < 0) expirations.push(c.expiration); });
    expirations.sort();
    return { ok: true, sym: j.sym, spot: j.spot, updatedAt: j.updatedAt, provider: j.provider, oiSource: j.oiSource,
      delayedMin: j.delayedMin || 15, via: 'snapshot', expirations: expirations, contracts: contracts };
  }
  // Chains live on the repo's snap-data branch (force-pushed each run, no history) and are read through
  // raw.githubusercontent.com (CORS open, ~5 min cache). /data/snap/chain/ is the local fallback for tests.
  // Names whose chains snapshots.yml publishes. Keep in step with _options_fetch.py / _options_snapshot.js (a test checks).
  var BASKET = ['SPY', 'QQQ', 'IWM', 'NVDA', 'TSLA', 'AAPL', 'META', 'AMZN', 'AMD', 'MSFT', 'GOOGL', 'PLTR', 'COIN', 'NFLX', 'AVGO',
    'MU', 'VST', 'BE', 'ASML', 'SMCI', 'MSTR', 'HOOD', 'SOFI', 'ORCL', 'TSM', 'ARM', 'INTC', 'JPM', 'UBER', 'BABA',
    'DIA', 'SMH', 'CRM', 'BAC', 'GS', 'XOM', 'CVX', 'UNH', 'LLY', 'COST', 'WMT', 'HD', 'DIS', 'BA'];
  var CHAIN_BASE = 'https://raw.githubusercontent.com/Keyvaniath/bpleone-options-desk/snap-data/chain/';
  async function chain(sym) {
    if (!/^[A-Z]{1,6}$/.test(String(sym || ''))) return null;
    var j = withAge(expandChain(await getJson(CHAIN_BASE + sym + '.json')));
    return j || withAge(expandChain(await getJson('/data/snap/chain/' + sym + '.json')));
  }
  // 12/15: the worker's /brain/options-chain (CBOE) answers ok:false with no contracts, which left SPY Radar,
  // Options Board, the ladder page and the play journal with no chain. Pages pass the worker's answer here:
  // a working worker chain is kept as is, otherwise the published snapshot chain stands in, in the same shape.
  // With an expiration, only that expiry's contracts come back (null when the snapshot does not list it).
  async function chainOr(w, sym, expiration) {
    if (w && w.ok && Array.isArray(w.contracts) && w.contracts.length) return w;
    var s = await chain(String(sym || '').toUpperCase());
    if (!s) return w || null;
    if (expiration) {
      var only = s.contracts.filter(function (c) { return c.expiration === expiration; });
      if (!only.length) return w || null;
      s.contracts = only; s.expirations = [expiration];
    }
    return s;
  }
  // Short source line for a chain: the worker's provider, or the snapshot's time.
  function sourceText(ch) {
    if (!ch) return '';
    if (ch.via === 'snapshot') return 'Yahoo chain snapshot' + (ch.oiSource === 'nasdaq' ? ' + Nasdaq OI' : '') + ' · as of ' + asOf(ch);
    return (ch.provider || 'live chain') + (ch.delayedMin ? ' ~' + ch.delayedMin + '-min delayed' : '');
  }
  function asOf(j) {
    if (!j || !j.updatedAt) return '';
    try {
      return new Date(j.updatedAt).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ' ET';
    } catch (e) { return ''; }
  }
  window.OptionsSnap = { BASKET: BASKET, flow: flow, tide: tide, ivHistory: ivHistory, chain: chain, chainOr: chainOr, sourceText: sourceText, expandChain: expandChain, asOf: asOf };
})();
