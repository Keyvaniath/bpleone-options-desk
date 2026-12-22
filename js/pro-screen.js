/* Pro layer for the Chart Screener (12/21). Reads the same free snapshots as the Pro view on Today:
   data/snap/options-flow.json, iv-history.json and data/iv-crush.json. About 15 minutes delayed; dealer gamma
   is an estimate, and the page says both. ProScreen.render(hostEl) draws three cards: every covered name side
   by side, the biggest unusual contracts across the desk, and earnings ahead. */
(function () {
  const P = window.ProOptions;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f2 = x => x == null || !isFinite(x) ? '—' : Number(x).toFixed(2);
  const pct = (x, d) => x == null || !isFinite(x) ? '—' : (x * 100).toFixed(d == null ? 1 : d) + '%';
  const int = x => x == null || !isFinite(x) ? '—' : Math.round(x).toLocaleString('en-US');
  const signed = x => x == null || !isFinite(x) ? '—' : (x >= 0 ? '+' : '') + Math.round(x * 100) + '%';
  const shortDay = d => { try { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } };
  const asOf = ms => { try { return new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return ''; } };
  async function getJson(p) { try { const r = await fetch(p + '?b=' + Math.floor(Date.now() / 300000)); return r.ok ? await r.json() : null; } catch (e) { return null; } }

  const SORT_NAMES = { prem: 'Most premium', calls: 'Leaning calls', puts: 'Leaning puts', move: 'Biggest expected move', iv: 'Highest IV', unusual: 'Most unusual', gamma: 'Most negative gamma', rich: 'IV richest vs moves', cheap: 'IV cheapest vs moves' };
  let sortKey = (typeof localStorage !== 'undefined' && localStorage.getItem('ps_sort')) || 'prem';
  let F = null, at = 0, HOST = null;

  async function load() {
    if (F && Date.now() - at < 5 * 60e3) return F;
    const [flow, ivh, crush, screen, em] = await Promise.all([getJson('data/snap/options-flow.json'), getJson('data/snap/iv-history.json'), getJson('data/iv-crush.json'), getJson('data/snap/ta-screen.json'), getJson('data/snap/em-grade.json')]);
    const rv = {};
    ((screen && screen.rows) || []).forEach(r => { if (r.rv20 > 0) rv[r.sym] = r.rv20; });
    F = { flow, ivh, crush, rv, em }; at = Date.now();
    return F;
  }

  // Tap-to-explain: a cell opens the same panel as the Pro view tile for that name (js/explain.js).
  const XD = {};
  function xa(sym, k, ok) {
    if (!window.Explain || !ok) return '';
    if (!XD[sym]) XD[sym] = Explain.proData(sym, F.flow, F.ivh, F.rv[sym] || null);
    return XD[sym] ? Explain.attr(k, XD[sym], 'ps-' + sym + '-' + k) : '';
  }
  function leanCell(r) {
    if (r.net == null) return '<td>—</td>';
    const cls = r.lean === 'calls' ? 'tk-up' : r.lean === 'puts' ? 'tk-down' : '';
    return '<td class="' + cls + '"' + xa(r.sym, 'pxNet', true) + '>' + signed(r.net) + ' ' + (r.lean === 'balanced' ? 'even' : r.lean) + '</td>';
  }

  function paint() {
    const flow = F && F.flow;
    if (!flow || !flow.detail || !Object.keys(flow.detail).length) { HOST.innerHTML = '<div class="card pv-card"><div class="tk-empty">The options snapshot is not published yet. It updates about every 15 minutes in market hours.</div></div>'; return; }
    Object.keys(XD).forEach(k => delete XD[k]);
    const rows = P.sortBoard(P.board(flow, F.ivh, F.rv, F.em && F.em.summary), sortKey);
    const net = flow.agg_net_dollar_pct;
    const lean = P.leanOf(net);
    let html = '<div class="card pv-card"><div class="pv-head"><div class="card-title">Options across the desk</div><span class="pv-src">' + esc('As of ' + asOf(flow.updatedAt) + ' · ~15 min delayed. Dealer gamma is an estimate.') + '</span></div>'
      + '<ul class="pv-lines"><li>' + rows.length + ' names covered. Today ' + P.money(flow.agg_call_dollar || 0) + ' traded in calls and ' + P.money(flow.agg_put_dollar || 0) + ' in puts: '
      + (lean === 'balanced' ? 'balanced' : 'leaning ' + lean) + ' (' + signed(net) + ' net).</li>'
      + '<li>' + int(flow.agg_unusual) + ' contracts traded more than their open interest. That is a daily total from the chain, not a trade tape, so it cannot tell buyers from sellers.</li></ul>'
      + '<div class="pv-exps" style="margin-top:14px;">' + Object.keys(SORT_NAMES).map(k => '<button class="pv-exp' + (k === sortKey ? ' on' : '') + '" data-ps="' + k + '">' + SORT_NAMES[k] + '</button>').join('') + '</div>'
      + '<div class="pv-tablewrap" style="margin-top:10px;"><table class="pv-chain ps-table"><thead><tr><th>Name</th><th>Price</th><th>Exp. move</th><th>IV 30d</th><th>IV ÷ real</th><th>IV rank</th><th>P/C OI</th><th>Premium</th><th>Net lean</th><th>Dealer gamma</th><th>Unusual</th><th>Move held</th></tr></thead><tbody>'
      + rows.map(r => '<tr><td class="ps-sym"><a href="index.html?sym=' + encodeURIComponent(r.sym) + '">' + esc(r.sym) + '</a></td>'
        + '<td>' + f2(r.spot) + '</td>'
        + '<td' + xa(r.sym, 'pxMove', r.movePct != null) + '>' + (r.movePct == null ? '—' : '±' + f2(r.movePct) + '%') + '</td>'
        + '<td' + xa(r.sym, 'pxIv30', r.iv30 != null) + '>' + pct(r.iv30) + '</td>'
        + '<td class="' + (r.ivRv == null ? '' : r.ivRv >= 1.25 ? 'tk-down' : r.ivRv <= 0.85 ? 'tk-up' : '') + '"' + xa(r.sym, 'pxIvRv', r.ivRv != null) + '>' + (r.ivRv == null ? '—' : r.ivRv.toFixed(2) + '×') + '</td>'
        + '<td' + xa(r.sym, 'pxIvRank', true) + '>' + (r.ivRank == null ? '<span class="pv-dim">' + r.ivDays + '/20 d</span>' : Math.round(r.ivRank)) + '</td>'
        + '<td' + xa(r.sym, 'pxPcOI', r.pcOI != null) + '>' + f2(r.pcOI) + '</td>'
        + '<td>' + (r.prem == null ? '—' : P.money(r.prem)) + '</td>'
        + leanCell(r)
        + '<td class="' + (r.gex == null ? '' : r.gex >= 0 ? 'tk-up' : 'tk-down') + '"' + xa(r.sym, 'pxGamma', r.gex != null) + '>' + (r.gex == null ? '—' : P.money(r.gex)) + '</td>'
        + '<td' + xa(r.sym, 'pxUnusual', r.unusual != null) + '>' + int(r.unusual) + '</td>'
        + '<td class="pv-dim">' + P.emText(r.em, F.em && F.em.minN) + '</td></tr>').join('')
      + '</tbody></table></div>'
      + '<div class="pv-sub" style="margin-top:10px;">Exp. move is the front-expiry straddle. IV ÷ real is 30-day implied volatility over the actual moves of the last 20 days: above 1.25 options price bigger swings than recent ones (red), below 0.85 smaller (green); it fills in for the chart-read names after each close. IV rank needs 20 days of history. Premium is volume × mid × 100. Dealer gamma is $ per 1% move: green tends to damp moves, red tends to add to them. Move held counts how often the close stayed inside the range the straddle priced, saved before the sessions it covers; it shows a count until there are 20, then a rate. Tap a name for its chain, skew and gamma levels.</div></div>';

    const un = P.topUnusual(flow, 15);
    html += '<div class="card pv-card"><div class="card-title">Biggest unusual contracts today</div><div class="pv-sub">Every covered name, volume above open interest, biggest premium first. Same-day expiries often top this list; their IV is left out because it is noise on the last day.</div>'
      + (un.length ? '<div class="pv-list">' + un.map(u => '<div class="pv-row"><a class="ps-sym" href="index.html?sym=' + encodeURIComponent(u.sym) + '">' + esc(u.sym) + '</a><span class="pv-tag ' + (u.t === 'C' ? 'c' : 'p') + '">' + (u.t === 'C' ? 'Call' : 'Put') + '</span><b>$' + esc(u.k) + '</b> ' + esc(shortDay(u.exp)) + ' <span class="pv-dim">' + int(u.dte) + 'd</span><span class="pv-right"><b>' + P.money(u.prem || 0) + '</b> <span class="pv-dim">vol ' + int(u.vol) + ' vs OI ' + int(u.oi) + (u.iv && u.dte >= 1 ? ' · IV ' + pct(u.iv) : '') + '</span></span></div>').join('') + '</div>' : '<div class="tk-empty">None today.</div>')
      + '</div>';

    const er = P.earningsAhead(F.crush, Date.now(), 12);
    html += '<div class="card pv-card"><div class="card-title">Earnings ahead</div><div class="pv-sub">The move options price for the report, next to the average report-day move of past quarters. Checked twice a day.</div>'
      + (er.length ? '<div class="pv-list">' + er.map(e => '<div class="pv-row"><a class="ps-sym" href="index.html?sym=' + encodeURIComponent(e.sym) + '">' + esc(e.sym) + '</a> ' + esc(shortDay(e.date)) + ' <span class="pv-dim">' + esc(e.timing === 'bmo' ? 'before the open' : e.timing === 'amc' ? 'after the close' : e.timing) + '</span><span class="pv-right">priced ±' + f2(e.impliedPct) + '%' + (e.avgPastPct != null ? ' <span class="pv-dim">vs ±' + f2(e.avgPastPct) + '% average over ' + e.pastN + '</span>' : '') + '</span></div>').join('') + '</div>' : '<div class="tk-empty">No reports in the next two weeks among the names the desk checks.</div>')
      + '</div>';

    HOST.innerHTML = html;
    HOST.querySelectorAll('[data-ps]').forEach(b => b.onclick = () => { sortKey = b.dataset.ps; try { localStorage.setItem('ps_sort', sortKey); } catch (e) {} paint(); });
  }

  async function render(host) {
    HOST = host;
    if (!F) host.innerHTML = '<div class="card pv-card"><div class="tk-empty">Loading the options data…</div></div>';
    await load();
    paint();
  }
  window.ProScreen = { render };
})();
