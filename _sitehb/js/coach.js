/* Shared helpers for the coach look: the Tracker home (index.html) and the two design previews (design-a.html, design-b.html).
   Reads the same files as the Tracker: data/snap/ta-tracker.json (SPY, QQQ),
   data/snap/ta/SYM.json (watchlist names) and data/snap/quotes.json (today's price). */
(function () {
  const cache = {};
  async function getJson(url) {
    try {
      const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'b=' + Math.floor(Date.now() / 120000));
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  async function load(sym) {
    if (cache[sym]) return cache[sym];
    let d = null;
    if (sym === 'SPY' || sym === 'QQQ') {
      const all = await getJson('data/snap/ta-tracker.json');
      if (all && all.names) { cache.SPY = all.names.SPY; cache.QQQ = all.names.QQQ; d = all.names[sym]; }
    } else {
      d = await getJson('data/snap/ta/' + encodeURIComponent(sym) + '.json');
      if (d) cache[sym] = d;
    }
    return d;
  }
  let quotes = null;
  const WORKER = 'https://bpleone-brain-worker.brandonpleone.workers.dev';
  async function quote(sym) {
    // While the market is open, ask the live worker first (fresh within a few minutes); fall back to the snapshot.
    try {
      const et = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
      const m = et.getHours() * 60 + et.getMinutes(), wd = et.getDay() >= 1 && et.getDay() <= 5;
      if (wd && m >= 570 && m < 960) {
        const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 6000);
        const get = u => fetch(u, { cache: 'no-store', signal: ctrl.signal }).then(r => r.ok ? r.json() : null).catch(() => null);
        const [sg, qs] = await Promise.all([get(WORKER + '/brain/signals'), get(WORKER + '/brain/quotes?syms=' + encodeURIComponent(sym))]);
        clearTimeout(to);
        // Take whichever of the two worker feeds holds the newer quote for this name.
        const a = sg && Array.isArray(sg.signals) ? sg.signals.find(x => x.sym === sym) : null;
        const b = qs && qs.quotes && qs.quotes[sym];
        const best = [a, b].filter(v => v && v.last > 0).sort((x, y) => (y.ts || 0) - (x.ts || 0))[0];
        if (best) return { last: best.last, at: best.ts || Date.now() };
      }
    } catch (e) {}
    if (!quotes) quotes = await getJson('data/snap/quotes.json');
    const q = quotes && quotes.quotes && quotes.quotes[sym];
    if (!q || !(q.last > 0)) return null;
    return { last: q.last, at: q.ts || quotes.updatedAt };
  }
  function watchlist() {
    try { const w = JSON.parse(localStorage.getItem('tk_watch') || '[]'); return Array.isArray(w) ? w : []; } catch (e) { return []; }
  }
  function money(n) { return '$' + (+n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(n) { return (n >= 0 ? '+' : '') + (+n).toFixed(2) + '%'; }
  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    return h < 48 ? h + ' hr ago' : Math.round(h / 24) + ' days ago';
  }
  function niceDate(d) {
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(y, m - 1, dd).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  // Light: green only when the checks and the trend agree on up, red when they agree on down, amber otherwise
  // (an uptrend with 1 of 4 checks up is a dip, not "buyers in charge").
  function light(read) {
    const t = read.checklist && read.checklist.ticks;
    if (t === 4 || (t === 3 && read.tone === 'up')) return 'green';
    if (t === 0 || (t === 1 && read.tone === 'down')) return 'red';
    return 'amber';
  }
  // Simple smooth price chart: closing-price area plus the 50- and 200-day lines.
  function chart(svg, bars, opt) {
    opt = opt || {};
    const n = Math.min(bars.length, opt.days || 120);
    const b = bars.slice(-n);
    const W = 640, H = opt.h || 220, P = 8;
    const vals = [];
    b.forEach(x => { vals.push(x.c); if (x.s50) vals.push(x.s50); if (x.s200) vals.push(x.s200); });
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.08 || 1;
    const y = v => P + (H - 2 * P) * (1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad)));
    const x = i => P + (W - 2 * P) * (i / (n - 1));
    const line = k => b.map((p, i) => (p[k] ? (i && b[i - 1][k] ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[k]).toFixed(1) : '')).join(' ');
    const area = line('c') + ` L${x(n - 1).toFixed(1)} ${H - P} L${x(0).toFixed(1)} ${H - P} Z`;
    const up = b[n - 1].c >= b[0].c;
    const col = opt.color || (up ? 'var(--up)' : 'var(--down)');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML =
      `<defs><linearGradient id="pvg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>` +
      `<path d="${area}" fill="url(#pvg)"/>` +
      `<path d="${line('s200')}" fill="none" stroke="var(--line200)" stroke-width="2" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>` +
      `<path d="${line('s50')}" fill="none" stroke="var(--line50)" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
      `<path d="${line('c')}" fill="none" stroke="${col}" stroke-width="2.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
      `<circle cx="${x(n - 1)}" cy="${y(b[n - 1].c)}" r="5" fill="${col}"/>`;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  window.Coach = window.Preview = { load, quote, watchlist, money, pct, ago, niceDate, light, chart, esc };
})();
