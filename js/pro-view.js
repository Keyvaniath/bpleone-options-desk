/* Pro options view on the Today page (12/21): the plain read stays on top; this layer adds what options traders
   look at, in the same light "coach" look. Numbers come from js/pro-options.js over the desk's own free snapshots:
   data/snap/options-flow.json, iv-history.json, flow-history.json, data/iv-crush.json and the per-name chain
   (OptionsSnap.chain). Everything is ~15-min delayed; greeks and gamma are Black-Scholes estimates, and the page says so.
   ProView.render(hostEl, sym, focus) draws it. focus (12/22) is { contract: { t, k, exp } } to open one contract from an
   unusual-contracts list, or { level, levelName } to start the trade planner as a what-if at a price to watch. */
(function () {
  const P = window.ProOptions;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f2 = x => x == null || !isFinite(x) ? '—' : Number(x).toFixed(2);
  const pct = (x, d) => x == null || !isFinite(x) ? '—' : (x * 100).toFixed(d == null ? 1 : d) + '%';
  const int = x => x == null || !isFinite(x) ? '—' : Math.round(x).toLocaleString('en-US');
  const shortDay = d => { try { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } };
  const asOf = ms => { try { return new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return ''; } };
  async function getJson(p) { try { const r = await fetch(p + (p.includes('?') ? '&' : '?') + 'b=' + Math.floor(Date.now() / 300000)); return r.ok ? await r.json() : null; } catch (e) { return null; } }

  let FILES = null, filesAt = 0;
  async function files() {
    if (FILES && Date.now() - filesAt < 5 * 60e3) return FILES;
    const [flow, ivh, fh, crush, em] = await Promise.all([(window.OptionsSnap ? OptionsSnap.flow() : getJson('data/snap/options-flow.json')), getJson('data/snap/iv-history.json'), getJson('data/snap/flow-history.json'), getJson('data/iv-crush.json'), getJson('data/snap/em-grade.json')]);
    FILES = { flow, ivh, fh, crush, em }; filesAt = Date.now();
    return FILES;
  }
  const CHAINS = {};
  async function chain(sym) {
    if (CHAINS[sym] && Date.now() - CHAINS[sym].at < 5 * 60e3) return CHAINS[sym].ch;
    const ch = window.OptionsSnap ? await OptionsSnap.chain(sym) : null;
    CHAINS[sym] = { ch, at: Date.now() };
    return ch;
  }

  // ---- small SVG charts ----
  const NS = 'http://www.w3.org/2000/svg';
  function svgEl(w, h) { return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" class="pv-svg" style="width:100%;height:' + h + 'px">'; }
  // Mirrored bars per strike: top series up (calls), bottom series down (puts). marks: [{x, label, color}]
  function mirrorBars(rows, topKey, botKey, marks, opt) {
    opt = opt || {};
    const W = 640, H = opt.h || 200, P = 6, mid = H / 2;
    if (!rows.length) return '<div class="pv-empty">No data for this expiry.</div>';
    const max = Math.max(1, ...rows.map(r => Math.max(Math.abs(r[topKey] || 0), Math.abs(r[botKey] || 0))));
    const k0 = rows[0].k, k1 = rows[rows.length - 1].k, span = Math.max(1e-9, k1 - k0);
    const x = k => P + (W - 2 * P) * ((k - k0) / span);
    const bw = Math.max(1.5, (W - 2 * P) / rows.length * 0.7);
    let s = svgEl(W, H) + '<line x1="0" x2="' + W + '" y1="' + mid + '" y2="' + mid + '" stroke="var(--border)"/>';
    (opt.band ? [opt.band] : []).forEach(b => { if (b.lo != null && b.hi != null) s += '<rect x="' + x(Math.max(k0, b.lo)) + '" y="0" width="' + Math.max(0, x(Math.min(k1, b.hi)) - x(Math.max(k0, b.lo))) + '" height="' + H + '" fill="var(--accent)" opacity=".07"/>'; });
    rows.forEach(r => {
      const t = Math.abs(r[topKey] || 0) / max * (mid - P), b = Math.abs(r[botKey] || 0) / max * (mid - P);
      const tip = '<title>$' + r.k + ': ' + (opt.topLabel || 'calls') + ' ' + int(r[topKey]) + ', ' + (opt.botLabel || 'puts') + ' ' + int(r[botKey]) + '</title>';
      s += '<g>' + tip + '<rect x="' + (x(r.k) - bw / 2) + '" y="' + (mid - t) + '" width="' + bw + '" height="' + t + '" fill="var(--up)" rx="1"/>'
        + '<rect x="' + (x(r.k) - bw / 2) + '" y="' + mid + '" width="' + bw + '" height="' + b + '" fill="var(--down)" rx="1"/></g>';
    });
    (marks || []).forEach(m => { if (m.x == null || m.x < k0 || m.x > k1) return; s += '<line x1="' + x(m.x) + '" x2="' + x(m.x) + '" y1="0" y2="' + H + '" stroke="' + m.color + '" stroke-width="1.5" stroke-dasharray="' + (m.dash || '0') + '"><title>' + esc(m.label) + '</title></line>'; });
    return s + '</svg><div class="pv-axis"><span>$' + k0 + '</span><span>$' + k1 + '</span></div>';
  }
  // Signed bars (gamma by strike): positive up, negative down.
  function signedBars(rows, marks) {
    const W = 640, H = 170, P = 6, mid = H / 2;
    if (!rows.length) return '<div class="pv-empty">No gamma data.</div>';
    const max = Math.max(1, ...rows.map(r => Math.abs(r.v)));
    const k0 = rows[0].k, k1 = rows[rows.length - 1].k, span = Math.max(1e-9, k1 - k0);
    const x = k => P + (W - 2 * P) * ((k - k0) / span), bw = Math.max(1.5, (W - 2 * P) / rows.length * 0.7);
    let s = svgEl(W, H) + '<line x1="0" x2="' + W + '" y1="' + mid + '" y2="' + mid + '" stroke="var(--border)"/>';
    rows.forEach(r => { const h = Math.abs(r.v) / max * (mid - P); s += '<rect x="' + (x(r.k) - bw / 2) + '" y="' + (r.v >= 0 ? mid - h : mid) + '" width="' + bw + '" height="' + h + '" fill="' + (r.v >= 0 ? 'var(--up)' : 'var(--down)') + '" rx="1"><title>$' + r.k + ': ' + P_money(r.v) + ' per 1% move</title></rect>'; });
    (marks || []).forEach(m => { if (m.x == null || m.x < k0 || m.x > k1) return; s += '<line x1="' + x(m.x) + '" x2="' + x(m.x) + '" y1="0" y2="' + H + '" stroke="' + m.color + '" stroke-width="1.5" stroke-dasharray="' + (m.dash || '0') + '"><title>' + esc(m.label) + '</title></line>'; });
    return s + '</svg><div class="pv-axis"><span>$' + k0 + '</span><span>$' + k1 + '</span></div>';
  }
  function P_money(n) { return P.money(n); }
  // Line chart: points [{x, y, label}]
  function lineChart(pts, opt) {
    opt = opt || {};
    const W = 320, H = opt.h || 150, P = 8;
    if (pts.length < 2) return '<div class="pv-empty">Not enough points.</div>';
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), yp = (y1 - y0) * 0.1 || 0.01;
    const X = v => P + (W - 2 * P) * ((v - x0) / Math.max(1e-9, x1 - x0)), Y = v => P + (H - 2 * P) * (1 - (v - (y0 - yp)) / ((y1 + yp) - (y0 - yp)));
    let s = svgEl(W, H);
    if (opt.vline != null && opt.vline >= x0 && opt.vline <= x1) s += '<line x1="' + X(opt.vline) + '" x2="' + X(opt.vline) + '" y1="0" y2="' + H + '" stroke="var(--text-muted)" stroke-dasharray="4 4"/>';
    s += '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ') + '" fill="none" stroke="var(--accent)" stroke-width="2.2" vector-effect="non-scaling-stroke"/>';
    pts.forEach(p => { s += '<circle cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="2.6" fill="var(--accent)"><title>' + esc(p.label) + '</title></circle>'; });
    return s + '</svg><div class="pv-axis"><span>' + esc(opt.left || '') + '</span><span>' + esc(opt.right || '') + '</span></div>';
  }

  // ---- render ----
  let state = { exp: null, wide: false };
  const FOCUS = {};   // per name: the contract or what-if level asked for, kept across re-renders until closed
  const fullDay = d => { try { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } };
  // A link that opens one contract in this view (same page or from the Screener).
  function contractHref(u) { return 'index.html?sym=' + encodeURIComponent(u.sym) + '&view=pro&c=' + encodeURIComponent(u.t + '|' + u.k + '|' + u.exp) + '#pvContract'; }
  function parseContract(c) { const m = String(c || '').match(/^([CP])\|([\d.]+)\|(\d{4}-\d{2}-\d{2})$/); return m ? { t: m[1], k: Number(m[2]), exp: m[3] } : null; }
  // The card for one unusual contract: what the numbers are and what they cannot tell you.
  function contractCard(sym, c, u, flow, exps) {
    const kind = c.t === 'C' ? 'call' : 'put';
    const live = exps.indexOf(c.exp) >= 0;
    const today = new Date(flow.updatedAt).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const sameDay = c.exp === today;
    let h = '<div class="card pv-card pv-focus" id="pvContract" tabindex="-1"><div class="pv-head"><div class="card-title">' + esc(sym) + ' $' + c.k + ' ' + kind + ', expiring ' + fullDay(c.exp) + '</div><button class="pv-more" id="pvFocusClose">Close</button></div>';
    if (!u) {
      h += '<div class="tk-body">This contract is not in the latest unusual-contracts list (as of ' + esc(asOf(flow.updatedAt)) + '), so its day\u2019s numbers are not shown here.' + (live ? ' Its row is highlighted in the chain below.' : '') + '</div></div>';
      return h;
    }
    const midX = u.vol > 0 ? (u.prem / (u.vol * 100)).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.00') : f2(u.mid);   // the unrounded mid behind the stored premium
    h += '<ul class="pv-lines">'
      + '<li><b>' + (sameDay ? 'A same-day contract' : u.dte === 0 ? 'Expired at that day\u2019s close' : u.dte + ' day' + (u.dte === 1 ? '' : 's') + ' to expiry') + '.</b> ' + (sameDay ? 'It expired at that day\u2019s 4 PM ET close, so anything still open then was settled; nothing in it carries into tomorrow.' : 'Tomorrow morning\u2019s open interest shows how much of today\u2019s volume stayed open.') + '</li>'
      + '<li><b>Why it\u2019s flagged:</b> ' + int(u.vol) + ' contracts traded that day against ' + int(u.oi) + ' open coming in' + (u.volOi ? ' (' + u.volOi + '× as many)' : '') + '. The desk flags a contract when volume is above open interest and at least 100.</li>'
      + '<li><b>Premium ' + P.money(u.prem) + ':</b> ' + int(u.vol) + ' × $' + midX + ' × 100 = ' + P.money(u.prem) + '. $' + midX + ' is the middle of the bid and ask (or the last trade when there was no quote) at the desk\u2019s ' + esc(asOf(flow.updatedAt)) + ' snapshot. It is an estimate of the day\u2019s money, not what was actually paid.</li>'
      + (u.otm != null ? '<li><b>Strike vs price:</b> $' + u.k + ' was ' + Math.abs(u.otm) + '% ' + (u.otm > 0 ? 'out of' : 'in') + ' the money' + (u.delta != null ? ', delta ' + f2(u.delta) : '') + '.</li>' : '')
      + '<li><b>What it can\u2019t tell you:</b> it is one day\u2019s total across everyone, not one trader. The chain does not show whether people were buying or selling, or whether they closed the same day. Delayed Yahoo data, about 15 minutes.</li>'
      + '</ul>';
    h += '<div class="pv-sub">' + (live ? 'Its row is highlighted in the chain below.' : 'It has expired, so it is no longer in the chain; the chain below shows the nearest open expiry.') + '</div></div>';
    return h;
  }
  async function render(host, sym, focus) {
    if (focus && focus.play) { host.dataset.want = 'play'; focus = null; }   // from the Simple read's "See the play"
    if (focus) FOCUS[sym] = focus;
    host.innerHTML = '<div class="card pv-card">Loading the options data for ' + esc(sym) + '…</div>';
    const F = await files();
    const v = P.snapshot(sym, F.flow, F.ivh);
    if (!v.ok) {
      host.innerHTML = '<div class="card pv-card"><div class="card-title">Pro options view</div><div class="tk-body" style="margin-top:8px">'
        + (F.flow ? 'The desk reads full option chains for these names today: ' + esc(v.covered.join(', ')) + '. ' + esc(sym) + ' is not one of them yet, so there are no options numbers to show rather than made-up ones.' : 'The options snapshot is not available right now. Nothing is shown rather than something made up.')
        + '</div></div>';
      return;
    }
    const [ch, ta, stp, prec, pbt, pq] = await Promise.all([chain(sym), getJson('data/snap/ta/' + encodeURIComponent(sym) + '.json'),
      window.PickPlan ? getJson('data/snap/ta-pick.json') : null, window.PlayCard ? getJson('data/snap/play-record.json') : null, window.PlayCard ? getJson('data/play-backtest.json') : null, window.PlayCard ? getJson('data/snap/play-quotes.json') : null]);
    // Daily Chart Pick plan for SPY and QQQ (the play card and the planner both use it, so they agree with the Pick page).
    let pickOut = null;
    try { if (stp && ta && Array.isArray(ta.bars) && (sym === 'SPY' || sym === 'QQQ')) pickOut = PickPlan.plan(stp, sym, ta.bars, {}, Date.now()); } catch (e) { pickOut = null; }
    const rv = ta && Array.isArray(ta.bars) ? P.realizedVol(ta.bars.map(b => b.c), 20) : null;
    const vr = P.volRead(v.iv30, rv);
    const exps = P.expiries(ch);
    if (!state.exp || exps.indexOf(state.exp) < 0) state.exp = (v.move && exps.indexOf(v.move.front) >= 0) ? v.move.front : exps[0] || null;
    const spot = (ch && ch.spot) || v.spot;
    const fc = FOCUS[sym] && FOCUS[sym].contract ? FOCUS[sym].contract : null;
    if (fc && exps.indexOf(fc.exp) >= 0 && !FOCUS[sym].used) { state.exp = fc.exp; FOCUS[sym].used = true; }
    const tiles = [
      ['Expected move', v.move ? '±' + v.move.pct.toFixed(2) + '%' : '—', v.move ? '±$' + f2(v.move.dollars) + ' by ' + shortDay(v.move.front) : ''],
      ['IV (30-day)', pct(v.iv30), 'front expiry ' + pct(v.frontIV)],
      ['IV vs real moves', vr ? vr.ratio.toFixed(2) + '×' : '—', vr ? 'IV ' + pct(v.iv30) + ' vs 20-day ' + pct(rv) + ': ' + vr.word : 'needs the chart read'],
      ['IV rank', v.ivRank != null ? Math.round(v.ivRank) : 'building', v.ivRank != null ? 'percentile ' + Math.round(v.ivPct) : v.ivDays + ' of 20 days'],
      ['Max pain', v.maxPain != null ? '$' + v.maxPain : '—', 'front expiry'],
      ['Put/call OI', f2(v.pcOI), 'open interest'],
      ['Put/call volume', v.flow ? f2(v.flow.pcVol) : '—', 'today'],
      ['Net premium', v.flow ? (v.flow.net >= 0 ? '+' : '') + Math.round(v.flow.net * 100) + '%' : '—', v.flow ? (v.flow.lean === 'balanced' ? 'balanced' : 'leaning ' + v.flow.lean) : ''],
      ['Dealer gamma', v.gex ? P.money(v.gex.total) : '—', v.gex ? (v.gex.total >= 0 ? 'positive: damps moves' : 'negative: adds to moves') : ''],
      ['Call wall', v.gex && v.gex.callWall != null ? '$' + v.gex.callWall : '—', 'biggest call gamma'],
      ['Put wall', v.gex && v.gex.putWall != null ? '$' + v.gex.putWall : '—', 'biggest put gamma'],
      ['Gamma flip', v.gex && v.gex.flip != null ? '$' + f2(v.gex.flip) : '—', v.gex && v.gex.flip == null ? 'no sign change near the price' : 'where dealer gamma changes sign'],
      ['Unusual contracts', v.flow ? int(v.flow.unusual) : '—', v.flow && v.flow.unusualBigRule ? 'volume above open interest, $50K+ premium' : 'volume above open interest']
    ];
    // Tap-to-explain: each tile opens its panel (js/explain.js), built from the same options-flow numbers as the tile.
    const XD = window.Explain ? Explain.proData(sym, F.flow, F.ivh, rv) : null;
    const XK = ['pxMove', 'pxIv30', 'pxIvRv', 'pxIvRank', 'pxMaxPain', 'pxPcOI', 'pxPcVol', 'pxNet', 'pxGamma', 'pxCallWall', 'pxPutWall', 'pxFlip', 'pxUnusual'];
    const xa = (k, id) => XD && t1(k) ? Explain.attr(k, XD, 'pv-' + id) : '';
    function t1(k) { const g = XD.det.gex || {}; return k === 'pxGamma' ? g.total != null : k === 'pxCallWall' ? g.callWall != null : k === 'pxPutWall' ? g.putWall != null : k === 'pxFlip' ? g.flip != null : k === 'pxMove' ? XD.det.expMove != null : true; }
    const TH = { Bid: ['Bid', 'The highest price a buyer is offering right now. Selling at the market gets about this.'], Ask: ['Ask', 'The lowest price a seller is asking. Buying at the market pays about this.'],
      IV: ['Implied volatility (IV)', 'The yearly swing the option\u2019s price implies, worked back from the middle of its bid and ask with Black-Scholes by the desk, using the stock price the option prices themselves imply, so the call and the put at one strike show the same IV.'], 'Δ': ['Delta (Δ)', 'About how much the option moves for a $1 move in the stock, and roughly the chance it ends in the money.'],
      'Γ': ['Gamma (Γ)', 'How much delta changes for a $1 move in the stock.'], 'Θ': ['Theta (Θ)', 'About how much value the option loses per day from time passing, other things equal.'],
      OI: ['Open interest (OI)', 'Contracts still open at the start of the day.'], Vol: ['Volume', 'Contracts traded today.'] };
    const thx = (h, side) => window.Explain ? Explain.attr('col', { title: TH[h][0], value: '', kind: h === 'Bid' || h === 'Ask' || h === 'OI' || h === 'Vol' ? 'quote' : 'model', meaning: TH[h][1],
      formula: h === 'Δ' || h === 'Γ' || h === 'Θ' ? 'Model estimate: Black-Scholes with the contract\u2019s IV and a 4% rate, at the stock price the expiry\u2019s option prices imply.' : h === 'IV' ? 'Solved by the desk: the IV that makes Black-Scholes match the middle of the bid and ask on the out-of-the-money side of the strike. Strikes with no usable price take the IV of the nearest strike that has one.' : 'Quoted with the option chain.',
      sources: [Explain.SRC.chain(sym, state.exp)], asOfMs: ch ? (ch.updatedAt || ch.ts) : null }, 'th-' + side + '-' + h.charCodeAt(0)) : '';
    const er = F.crush && Array.isArray(F.crush.rows) ? F.crush.rows.filter(r => r.sym === sym)[0] : null;
    const src = (ch ? OptionsSnap.sourceText(ch) : 'Yahoo chain snapshot · as of ' + asOf(v.updatedAt)) + ' · ~15 min delayed. Greeks and gamma are Black-Scholes estimates; gamma uses the usual convention that dealers own the calls and are short the puts.';
    // The play (12/22): one call, put or "wait" a beginner can follow, at the top of Pro.
    let play = null;
    try { if (window.PlayCard) play = PlayCard.model(sym, ta, ch, pickOut, prec, spot, Date.now(), pbt, F.crush, pq); } catch (e) { play = null; }
    let html = (play ? PlayCard.html(play) : '') + '<div class="card pv-card"><div class="pv-head"><div class="card-title">Pro options view</div><span class="pv-src">' + esc(src) + '</span></div>'
      + '<ul class="pv-lines">' + v.lines.map(l => '<li>' + esc(l) + '</li>').join('') + (vr ? '<li>' + esc('Implied volatility is ' + vr.ratio.toFixed(2) + '× the last 20 days\' actual moves (' + pct(rv) + '): ' + vr.text + '.') + '</li>' : '') + (er ? '<li>Earnings ' + esc(er.date) + ' (' + esc(er.timing || '') + '): options price about a ±' + f2(er.impliedPct) + '% move for the report.</li>' : '') + '</ul>'
      + '<div class="pv-tiles">' + tiles.map((t, i) => '<div class="pv-tile xp-b"' + xa(XK[i], i) + '><div class="k">' + t[0] + '</div><div class="v">' + t[1] + '</div><div class="s">' + esc(t[2]) + '</div></div>').join('') + '</div></div>';
    if (fc) html += contractCard(sym, fc, ((F.flow && F.flow.unusualContracts) || []).filter(u => u.sym === sym && u.t === fc.t && u.k === fc.k && u.exp === fc.exp)[0] || null, F.flow, exps);
    if (ch && window.TradePlanUI) html += '<div id="pvPlanner"></div>';

    if (ch && exps.length) {
      const e = state.exp, st = P.straddle(ch, e, spot), mp = P.maxPain(ch, e);
      html += '<div class="card pv-card"><div class="card-title">Pick an expiry</div><div class="pv-exps">'
        + exps.map(x => '<button class="pv-exp' + (x === e ? ' on' : '') + '" data-e="' + x + '">' + shortDay(x) + ' <span>' + P.dteOf(x) + 'd</span></button>').join('') + '</div>'
        + '<div class="tk-body" style="margin-top:10px">' + shortDay(e) + ': ' + (st ? 'the $' + st.k + ' straddle prices a move of ±$' + f2(st.dollars) + ' (±' + f2(st.pct) + '%), so $' + f2(st.lo) + ' to $' + f2(st.hi) + '. ' : '') + (mp != null ? 'Max pain $' + mp + '.' : '') + '</div></div>';
      const oi = P.oiByStrike(ch, e, spot, 0.08);
      const marks = [{ x: spot, label: 'Price $' + f2(spot), color: 'var(--text-primary)' }, { x: mp, label: 'Max pain $' + mp, color: 'var(--accent)', dash: '5 4' }];
      html += '<div class="pv-grid2"><div class="card pv-card"><div class="card-title">Open interest by strike</div><div class="pv-sub">' + shortDay(e) + ' · calls up, puts down · solid line is the price, dashed is max pain, shaded is the expected move</div>'
        + mirrorBars(oi, 'callOI', 'putOI', marks, { band: st, h: 200 })
        + '</div><div class="card pv-card"><div class="card-title">Volume by strike today</div><div class="pv-sub">' + shortDay(e) + ' · where today\'s trading went</div>'
        + mirrorBars(oi, 'callVol', 'putVol', marks, { band: st, h: 200, topLabel: 'call volume', botLabel: 'put volume' }) + '</div></div>';
      const sk = P.skew(ch, e, spot, 0.1), tm = P.term(ch, spot);
      html += '<div class="pv-grid2"><div class="card pv-card"><div class="card-title">Skew</div><div class="pv-sub">' + shortDay(e) + ' · implied volatility by strike (puts below the price, calls above). Higher on the left means downside protection costs more. Options with no bid are left out.</div>'
        + lineChart(sk.map(p => ({ x: p.k, y: p.iv * 100, label: '$' + p.k + ' ' + p.type + ': IV ' + (p.iv * 100).toFixed(1) + '%' })), { vline: spot, left: sk.length ? '$' + sk[0].k : '', right: sk.length ? '$' + sk[sk.length - 1].k : '' })
        + '</div><div class="card pv-card"><div class="card-title">Term structure</div><div class="pv-sub">At-the-money IV by expiry. Rising to the right is normal; a hump marks an event the market is pricing.</div>'
        + lineChart(tm.map(t => ({ x: t.dte, y: t.iv * 100, label: shortDay(t.exp) + ': ' + (t.iv * 100).toFixed(1) + '%' })), { left: tm.length ? tm[0].dte + 'd' : '', right: tm.length ? tm[tm.length - 1].dte + 'd' : '' }) + '</div></div>';
      // Wide enough to include a focused contract's strike.
      let nRows = state.wide ? 20 : 8;
      if (fc && fc.exp === e) { const ks = [...new Set(ch.contracts.filter(c => c.expiration === e).map(c => c.strike))].sort((a, b) => a - b); let i0 = 0; ks.forEach((k, i) => { if (Math.abs(k - spot) < Math.abs(ks[i0] - spot)) i0 = i; }); const iK = ks.indexOf(fc.k); if (iK >= 0) nRows = Math.max(nRows, Math.abs(iK - i0)); }
      const rows = P.chainRows(ch, e, spot, nRows);
      const cell = (o, k, fmt) => o ? fmt(o[k]) : '—';
      html += '<div class="card pv-card"><div class="pv-head"><div class="card-title">Option chain · ' + shortDay(e) + '</div><button class="pv-more" id="pvWide">' + (state.wide ? 'Fewer strikes' : 'More strikes') + '</button></div>'
        + '<div class="pv-sub">Bid, ask, implied volatility, delta, gamma, theta (per day), open interest and today\'s volume. Shaded rows are in the money; the bold strike is nearest the price.</div>'
        + '<div class="pv-tablewrap"><table class="pv-chain"><thead><tr><th colspan="8" style="text-align:center;color:var(--green)">Calls</th><th></th><th colspan="8" style="text-align:center;color:var(--red)">Puts</th></tr><tr>'
        + ['Bid', 'Ask', 'IV', 'Δ', 'Γ', 'Θ', 'OI', 'Vol'].map(h => '<th' + thx(h, 'c') + '>' + h + '</th>').join('') + '<th>Strike</th>' + ['Bid', 'Ask', 'IV', 'Δ', 'Γ', 'Θ', 'OI', 'Vol'].map(h => '<th' + thx(h, 'p') + '>' + h + '</th>').join('') + '</tr></thead><tbody>'
        + rows.map(r => {
          const side = (o, itm) => ['bid', 'ask'].map(k => '<td class="' + (itm ? 'itm' : '') + '">' + cell(o, k, f2) + '</td>').join('')
            + '<td class="' + (itm ? 'itm' : '') + '">' + cell(o, 'iv', x => pct(x)) + '</td>'
            + '<td class="' + (itm ? 'itm' : '') + '">' + cell(o, 'delta', x => x == null ? '—' : x.toFixed(2)) + '</td>'
            + '<td class="' + (itm ? 'itm' : '') + '">' + cell(o, 'gamma', x => x == null ? '—' : x.toFixed(3)) + '</td>'
            + '<td class="' + (itm ? 'itm' : '') + '">' + cell(o, 'theta', x => x == null ? '—' : x.toFixed(2)) + '</td>'
            + '<td class="' + (itm ? 'itm' : '') + '">' + cell(o, 'oi', int) + '</td><td class="' + (itm ? 'itm' : '') + '">' + cell(o, 'vol', int) + '</td>';
          const foc = fc && fc.exp === e && fc.k === r.k;
          return '<tr class="' + (r.atm ? 'atm' : '') + (foc ? ' focus focus-' + fc.t : '') + '"' + (foc ? ' id="pvFocusRow"' : '') + '>' + side(r.call, r.k < spot) + '<td class="k">' + r.k + '</td>' + side(r.put, r.k > spot) + '</tr>';
        }).join('') + '</tbody></table></div></div>';
    } else {
      html += '<div class="card pv-card"><div class="tk-empty">The full chain for ' + esc(sym) + ' is not published right now, so the strike charts and chain table are left out.</div></div>';
    }

    const gx = v.gex && v.gex.byStrike ? v.gex.byStrike.map(r => ({ k: r[0], v: r[1] })) : [];
    const un = P.unusualFor(F.flow, sym, 8);
    html += '<div class="pv-grid2"><div class="card pv-card"><div class="card-title">Dealer gamma by strike</div><div class="pv-sub">All expiries out to about two months, estimated. Green damps moves near that price, red adds to them. Solid line is the price, dashed is the gamma flip.</div>'
      + signedBars(gx, [{ x: spot, label: 'Price', color: 'var(--text-primary)' }, { x: v.gex && v.gex.flip, label: 'Gamma flip', color: 'var(--accent)', dash: '5 4' }])
      + '</div><div class="card pv-card"><div class="card-title"><span' + xa('pxUnusual', 'un2') + '>Unusual contracts today</span></div><div class="pv-sub">Volume above open interest, biggest premium first' + (v.flow && v.flow.unusualBigRule && v.flow.unusual > un.length ? ' (the ' + un.length + ' biggest of ' + int(v.flow.unusual) + ')' : '') + '. A daily total from the chain, not a trade tape: it cannot tell buyers from sellers.</div>'
      + (un.length ? '<div class="pv-list">' + un.map(u => '<a class="pv-row pv-rowlink" href="' + contractHref(u) + '" data-c="' + esc(u.t + '|' + u.k + '|' + u.exp) + '" aria-label="Open the ' + esc(sym) + ' $' + u.k + ' ' + (u.t === 'C' ? 'call' : 'put') + ' expiring ' + esc(shortDay(u.exp)) + '"><span class="pv-tag ' + (u.t === 'C' ? 'c' : 'p') + '">' + (u.t === 'C' ? 'Call' : 'Put') + '</span><b>$' + u.k + '</b> ' + shortDay(u.exp) + ' <span class="pv-dim">' + u.dte + 'd</span><span class="pv-right"><b>' + P.money(u.prem) + '</b> <span class="pv-dim">vol ' + int(u.vol) + ' vs OI ' + int(u.oi) + (u.volOi ? ' (' + u.volOi + '×)' : '') + '</span></span></a>').join('') + '</div>' : '<div class="tk-empty">None today.</div>')
      + '</div></div>';

    const hist = F.fh && F.fh.names ? F.fh.names[sym] : null;
    if (hist && hist.length) {
      const cols = F.fh.cols, ix = {}; cols.forEach((c, i) => ix[c] = i);
      const max = Math.max(1, ...hist.map(r => Math.max(r[ix.callK] || 0, r[ix.putK] || 0)));
      const fs_ = window.FlowHistory ? FlowHistory.summarize(F.fh, sym, 5) : null;
      const leanLine = fs_ && fs_.days ? 'Over ' + fs_.days + ' day' + (fs_.days === 1 ? '' : 's') + ' it leaned calls ' + fs_.count.calls + ', puts ' + fs_.count.puts + ' and mixed ' + fs_.count.mixed + ' time' + (fs_.count.mixed === 1 ? '' : 's')
        + (fs_.streak && fs_.streak.days >= 2 ? ', and the last ' + fs_.streak.days + ' days in a row leaned ' + fs_.streak.lean : '') + '.' : '';
      const ftLine = fs_ && fs_.ftAvg != null ? 'Of the unusual volume, ' + Math.round(fs_.ftAvg * 100) + '% on average showed up as new open interest the next morning (' + fs_.ftDays + ' day' + (fs_.ftDays === 1 ? '' : 's') + ' measured), a sign the trades were opened and held rather than closed the same day.' : '';
      html += '<div class="card pv-card"><div class="card-title">Call vs put premium by day</div><div class="pv-sub">Premium traded each day (volume × mid × 100), from the desk\'s own record since ' + esc(F.fh.startedOn) + '. A day leans calls or puts when calls minus puts is more than 15% of that day\'s premium, either way.</div>'
        + (leanLine || ftLine ? '<ul class="pv-lines" style="margin:0 0 10px;">' + (leanLine ? '<li>' + esc(leanLine) + '</li>' : '') + (ftLine ? '<li>' + esc(ftLine) + '</li>' : '') + '</ul>' : '')
        + '<div class="pv-days">'
        + hist.map(r => '<div class="pv-day"><div class="pv-bars"><div style="height:' + Math.round((r[ix.callK] || 0) / max * 90) + 'px;background:var(--up)" title="Calls $' + int((r[ix.callK] || 0) * 1000) + '"></div><div style="height:' + Math.round((r[ix.putK] || 0) / max * 90) + 'px;background:var(--down)" title="Puts $' + int((r[ix.putK] || 0) * 1000) + '"></div></div><div class="pv-dim">' + shortDay(r[ix.day]) + '</div></div>').join('')
        + '</div></div>';
    }
    const em = P.emFor(F.em, sym, 5);
    if (em) {
      const sm = em.summary;
      html += '<div class="card pv-card"><div class="card-title">Did the priced move hold?</div><div class="pv-sub">Each day after the close the desk saves the range the front-expiry straddle prices, then checks the close on that expiry. '
        + 'The range is saved before the sessions it covers. If options were priced fairly, a straddle range holds a bit more than half the time (about 58%).</div>'
        + '<ul class="pv-lines">'
        + '<li>' + (sm.n ? esc('Graded ' + sm.n + ' time' + (sm.n === 1 ? '' : 's') + ' since ' + em.startedOn + ': the close stayed inside ' + sm.inside + ' time' + (sm.inside === 1 ? '' : 's') + (sm.avgUsed != null ? ', and moved ' + Math.round(sm.avgUsed * 100) + '% of the priced move on average' : '') + '.') + (sm.ready ? '' : ' ' + esc('That is too few to judge; a rate shows once there are ' + em.minN + '.')) : 'Nothing graded yet. The first ranges are graded on their expiry day.') + '</li>'
        + em.open.map(o => '<li>' + esc('Open: priced ±$' + f2(o.move) + ' from $' + f2(o.spot) + ' to the ' + shortDay(o.exp) + ' close, so $' + f2(o.lo) + ' to $' + f2(o.hi) + '.') + '</li>').join('')
        + '</ul>'
        + (em.recent.length ? '<div class="pv-list" style="margin-top:10px;">' + em.recent.map(g => '<div class="pv-row"><span class="pv-tag ' + (g.inside ? 'c' : 'p') + '">' + (g.inside ? 'Held' : 'Broke') + '</span>' + esc(shortDay(g.exp)) + ' <span class="pv-dim">range $' + f2(g.lo) + '–$' + f2(g.hi) + '</span><span class="pv-right">close <b>$' + f2(g.close) + '</b> <span class="pv-dim">' + (g.used != null ? Math.round(g.used * 100) + '% of the move' : '') + '</span></span></div>').join('') + '</div>' : '')
        + '</div>';
    }
    host.innerHTML = html;
    // Trade planner (12/22): starts from the open Daily Chart Pick or the next one for this name.
    const pl = host.querySelector('#pvPlanner');
    if (pl && ch && window.TradePlanUI) {
      let pick = null;
      try {
        const t = pickOut ? pickOut.trade : null;
        if (t && !t.done) pick = Object.assign({}, t, { holdDays: Math.max(1, TradePlan.sessionsLeft(t.lastDay, Date.now())) });
        else if (play && (play.kind === 'play' || play.kind === 'hold') && play.planner) pick = play.planner;   // other names: the play card's contract (or the open paper play)
      } catch (e) { pick = null; }
      const wf = FOCUS[sym] && FOCUS[sym].level ? FOCUS[sym] : null;
      try { TradePlanUI.render(pl, { sym: sym, ch: ch, spot: spot, pick: wf ? null : pick, what: wf ? { level: wf.level, name: wf.levelName, fresh: !wf.used } : null, onClearWhat: () => { delete FOCUS[sym]; render(host, sym); } }); if (wf) wf.used = true; } catch (e) { pl.innerHTML = ''; }
    }
    // "Open this play in the planner": start the planner over from the play and bring it into view.
    const po = host.querySelector('#pcOpen');
    if (po && play && play.planner && window.TradePlanUI) po.onclick = () => {
      const pl2 = host.querySelector('#pvPlanner'); if (!pl2) return;
      delete TradePlanUI._state[sym]; delete FOCUS[sym];
      TradePlanUI.render(pl2, { sym: sym, ch: ch, spot: spot, pick: play.planner, what: null });
      pl2.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    // Open a contract from this page's own list without a reload; close the contract card.
    host.querySelectorAll('.pv-rowlink').forEach(a => a.onclick = ev => { const c = parseContract(a.dataset.c); if (!c) return; ev.preventDefault(); FOCUS[sym] = { contract: c }; render(host, sym).then(() => scrollFocus(host)); });
    const fx = host.querySelector('#pvFocusClose'); if (fx) fx.onclick = () => { delete FOCUS[sym]; render(host, sym); };
    host.querySelectorAll('.pv-exp').forEach(b => b.onclick = () => { state.exp = b.dataset.e; render(host, sym); });
    const w = host.querySelector('#pvWide'); if (w) w.onclick = () => { state.wide = !state.wide; render(host, sym); };
  }
  function scrollFocus(host) {
    const el = host.querySelector('#pvContract') || (host.dataset.want === 'play' && host.querySelector('#pvPlay')) || host.querySelector('#pvPlanner');
    delete host.dataset.want;
    if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); try { el.focus({ preventScroll: true }); } catch (e) {} }
  }
  async function covered() { const F = await files(); return F.flow && F.flow.detail ? Object.keys(F.flow.detail) : []; }
  window.ProView = { render, contractHref, parseContract, scrollFocus, covered };
})();
