/* TA chart (12/21): a plain SVG daily chart for the Chart Tracker and the Learn page. No library.
   TAChart.draw(el, bars, opts) where bars = [{d,o,h,l,c,e20,s50,s200,rsi,macd,sig,hist}] (data/snap/ta-tracker.json)
   opts: { days: 126, show: { e20, s50, s200, levels, rsi, macd }, levels: { lo20, hi20, lo52, hi52 }, height }
   Candles: green = closed above its open, red = closed below. Hover or tap shows that day's numbers. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const COL = { up: '#10b981', down: '#ef4444', e20: '#38bdf8', s50: '#f59e0b', s200: '#a78bfa', grid: 'rgba(148,163,184,0.12)', text: '#7b8aa0', lvl: 'rgba(226,232,240,0.45)' };
  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function fmt(x, d) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(d == null ? 2 : d); }

  function draw(host, allBars, opts) {
    opts = opts || {};
    const show = Object.assign({ e20: true, s50: true, s200: true, levels: true, rsi: true, macd: true }, opts.show || {});
    const bars = allBars.slice(-(opts.days || 126));
    host.innerHTML = '';
    const css = getComputedStyle(document.documentElement), ink = (css.getPropertyValue('--text-primary') || '').trim() || '#e2e8f0';
    const lvl = ink.startsWith('#') && ink.length === 7 ? 'rgba(' + parseInt(ink.slice(1, 3), 16) + ',' + parseInt(ink.slice(3, 5), 16) + ',' + parseInt(ink.slice(5, 7), 16) + ',0.5)' : COL.lvl;
    if (!bars.length) { host.textContent = 'No chart data.'; return; }
    const W = Math.max(320, host.clientWidth || 700);
    const priceH = opts.height || (W < 500 ? 230 : 320), subH = W < 500 ? 70 : 90, gap = 18;
    const H = priceH + (show.rsi ? subH + gap : 0) + (show.macd ? subH + gap : 0) + 20;
    const L = 6, R = W < 500 ? 46 : 58, plotW = W - L - R;
    const svg = el('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Daily price chart' }, host);
    svg.style.display = 'block'; svg.style.touchAction = 'pan-y';
    const step = plotW / bars.length, bw = Math.max(1, Math.min(9, step * 0.65));
    const xAt = i => L + step * i + step / 2;

    // price pane
    const vals = [];
    bars.forEach(b => { vals.push(b.h, b.l); if (show.e20 && b.e20) vals.push(b.e20); if (show.s50 && b.s50) vals.push(b.s50); if (show.s200 && b.s200) vals.push(b.s200); });
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const yP = v => 6 + (hi - v) / (hi - lo) * (priceH - 12);
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4, y = yP(v);
      el('line', { x1: L, x2: L + plotW, y1: y, y2: y, stroke: COL.grid }, svg);
      el('text', { x: L + plotW + 4, y: y + 4, fill: COL.text, 'font-size': 10, 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = v.toFixed(0);
    }
    // month ticks
    let lastM = '';
    bars.forEach((b, i) => { const m = b.d.slice(0, 7); if (m !== lastM && i > 2) { el('text', { x: xAt(i), y: H - 4, fill: COL.text, 'font-size': 9, 'text-anchor': 'middle', 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+b.d.slice(5, 7) - 1]; } lastM = m; });
    if (show.levels && opts.levels) {
      [['hi20', '20-day high'], ['lo20', '20-day low']].forEach(([k, name]) => {
        const v = opts.levels[k]; if (v == null || v < lo || v > hi) return;
        el('line', { x1: L, x2: L + plotW, y1: yP(v), y2: yP(v), stroke: lvl, 'stroke-dasharray': '4 4' }, svg);
        el('text', { x: L + 4, y: yP(v) - 3, fill: lvl, 'font-size': 9, 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = name + ' ' + v.toFixed(2);
      });
    }
    bars.forEach((b, i) => {
      const up = b.c >= b.o, col = up ? COL.up : COL.down, x = xAt(i);
      el('line', { x1: x, x2: x, y1: yP(b.h), y2: yP(b.l), stroke: col, 'stroke-width': 1 }, svg);
      const top = yP(Math.max(b.o, b.c)), h = Math.max(1, Math.abs(yP(b.o) - yP(b.c)));
      el('rect', { x: x - bw / 2, y: top, width: bw, height: h, fill: col }, svg);
    });
    const line = (key, color, y, data, width) => {
      let d = ''; data.forEach((b, i) => { if (b[key] == null) return; d += (d ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + y(b[key]).toFixed(1); });
      if (d) el('path', { d, fill: 'none', stroke: color, 'stroke-width': width || 1.6 }, svg);
    };
    if (show.e20) line('e20', COL.e20, yP, bars);
    if (show.s50) line('s50', COL.s50, yP, bars);
    if (show.s200) line('s200', COL.s200, yP, bars, 2);

    let top = priceH + gap;
    let yR = null, yM = null, rsiTop = 0, macdTop = 0;
    if (show.rsi) {
      rsiTop = top; yR = v => rsiTop + (100 - v) / 100 * subH;
      el('rect', { x: L, y: yR(70), width: plotW, height: yR(30) - yR(70), fill: 'rgba(148,163,184,0.06)' }, svg);
      [30, 50, 70].forEach(v => { el('line', { x1: L, x2: L + plotW, y1: yR(v), y2: yR(v), stroke: COL.grid, 'stroke-dasharray': v === 50 ? '2 3' : '' }, svg); el('text', { x: L + plotW + 4, y: yR(v) + 3, fill: COL.text, 'font-size': 9, 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = v; });
      el('text', { x: L + 2, y: rsiTop - 4, fill: COL.text, 'font-size': 10 }, svg).textContent = 'RSI(14)  above 70 stretched up · below 30 stretched down';
      line('rsi', ink, yR, bars, 1.4);
      top += subH + gap;
    }
    if (show.macd) {
      macdTop = top;
      const mv = []; bars.forEach(b => { [b.macd, b.sig, b.hist].forEach(v => { if (v != null) mv.push(v); }); });
      const mx = Math.max(Math.abs(Math.min(...mv)), Math.abs(Math.max(...mv))) || 1;
      yM = v => macdTop + subH / 2 - v / mx * (subH / 2 - 2);
      el('line', { x1: L, x2: L + plotW, y1: yM(0), y2: yM(0), stroke: COL.grid }, svg);
      el('text', { x: L + plotW + 4, y: yM(0) + 3, fill: COL.text, 'font-size': 9, 'font-family': 'JetBrains Mono, monospace' }, svg).textContent = '0';
      el('text', { x: L + 2, y: macdTop - 4, fill: COL.text, 'font-size': 10 }, svg).textContent = 'MACD  line (solid) vs signal (amber), bars = the gap';
      bars.forEach((b, i) => { if (b.hist == null) return; const y0 = yM(0), y1 = yM(b.hist); el('rect', { x: xAt(i) - bw / 2, y: Math.min(y0, y1), width: bw, height: Math.max(1, Math.abs(y1 - y0)), fill: b.hist >= 0 ? 'rgba(16,185,129,0.55)' : 'rgba(239,68,68,0.55)' }, svg); });
      line('macd', ink, yM, bars, 1.3); line('sig', COL.s50, yM, bars, 1.3);
    }

    // hover / tap read-out
    const cross = el('line', { x1: 0, x2: 0, y1: 0, y2: H - 14, stroke: lvl, visibility: 'hidden' }, svg);
    const tip = document.createElement('div');
    tip.style.cssText = 'position:absolute;pointer-events:none;display:none;background:rgba(15,23,42,0.95);border:1px solid rgba(148,163,184,0.3);border-radius:6px;padding:6px 8px;font:11px/1.5 JetBrains Mono,monospace;color:#e2e8f0;white-space:nowrap;z-index:5;';
    host.style.position = 'relative'; host.appendChild(tip);
    function at(evt) {
      const rect = svg.getBoundingClientRect(), px = (evt.touches ? evt.touches[0].clientX : evt.clientX) - rect.left;
      const i = Math.max(0, Math.min(bars.length - 1, Math.floor((px - L) / step)));
      const b = bars[i], x = xAt(i);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
      tip.innerHTML = '<b>' + b.d + '</b><br>Open ' + fmt(b.o) + ' · High ' + fmt(b.h) + '<br>Low ' + fmt(b.l) + ' · Close ' + fmt(b.c)
        + '<br><span style="color:' + COL.e20 + '">20d ' + fmt(b.e20) + '</span> <span style="color:' + COL.s50 + '">50d ' + fmt(b.s50) + '</span> <span style="color:' + COL.s200 + '">200d ' + fmt(b.s200) + '</span>'
        + '<br>RSI ' + fmt(b.rsi, 1) + ' · MACD ' + fmt(b.macd) + ' / ' + fmt(b.sig);
      tip.style.display = 'block';
      tip.style.left = Math.min(Math.max(0, x + 10), W - tip.offsetWidth - 4) + 'px'; tip.style.top = '4px';
    }
    svg.addEventListener('mousemove', at); svg.addEventListener('touchstart', at, { passive: true }); svg.addEventListener('touchmove', at, { passive: true });
    svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); });
  }

  const legend = '<span style="color:' + COL.e20 + '">━ 20-day</span> <span style="color:' + COL.s50 + '">━ 50-day</span> <span style="color:' + COL.s200 + '">━ 200-day</span> <span style="color:' + COL.up + '">▮ up day</span> <span style="color:' + COL.down + '">▮ down day</span>';
  window.TAChart = { draw, legend, COL };
})();
