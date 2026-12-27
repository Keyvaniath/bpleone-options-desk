/* "Share this" (12/26). Turns one view into a clean image plus a link that opens that exact view on the site:
   a chart read (Today page), a paper play (Open plays board) or a row of the Morning volatility sheet.
   Every image carries the date of the data, "about 15 minutes delayed" and "Practice only, not advice", and nothing
   about the person sharing. Nothing is posted anywhere: on a phone the browser's own share sheet opens and the person
   picks where it goes; elsewhere a small panel offers the image to download and the link to copy.
   spec builders and the canvas drawing are plain functions; open() does the sharing. */
(function () {
  'use strict';
  var SITE = 'https://options.bpleone.com/', W = 1200, H = 675;
  var C = { bg: '#f3f5ff', card: '#ffffff', ink: '#222844', soft: '#5f6587', acc: '#5b52f0', up: '#138a60', dn: '#c62f37', line: '#e4e7f7', e20: '#2f9e44', s50: '#e8890c', s200: '#6c63ff' };
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }
  function m(x) { return '$' + Number(x).toFixed(2); }
  function sgn(x, d) { return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(d == null ? 1 : d); }

  // ---- what each kind of view says ----
  function chartRead(n) {
    var r = n.read, b = (n.bars || []).slice(-90);
    var c = r.checklist || {};
    return { kind: 'read', sym: n.sym, title: n.sym + ': ' + r.headline, tone: r.tone,
      lines: [(c.ticks != null ? c.ticks + ' of 4 chart checks say up' : '') + (r.close ? ' \u00b7 close ' + m(r.close) : ''),
        b.length && b[b.length - 1].rsi != null ? 'RSI(14) ' + b[b.length - 1].rsi.toFixed(1) + ' \u00b7 20-day ' + m(b[b.length - 1].e20) + ' \u00b7 50-day ' + m(b[b.length - 1].s50) : ''].filter(Boolean),
      bars: b, asOf: 'Data: the ' + day(r.day) + ' close', url: SITE + 'index.html?sym=' + encodeURIComponent(n.sym),
      text: n.sym + ' chart read: ' + r.headline + ' (' + day(r.day) + ' close, practice only, not advice)' };
  }
  function play(x, closeDay) {
    return { kind: 'play', sym: x.sym, title: x.sym + ' ' + (x.call ? 'call' : 'put') + ' (paper play): ' + sgn(x.movePct) + '% the play\u2019s way', tone: x.movePct >= 0 ? 'up' : 'down',
      lines: ['In ' + m(x.entry) + ' \u00b7 now ' + m(x.px) + ' \u00b7 day ' + x.dayN + ' of 5, out by ' + day(x.lastDay).replace(/, \d{4}$/, ''),
        (x.call ? 'Needs +' : 'Needs \u2212') + x.toTgt.toFixed(1) + '% to the target, ' + (x.call ? '\u2212' : '+') + x.toStop.toFixed(1) + '% hits the stop'],
      bar: { stop: x.stop, target: x.target, entry: x.entry, px: x.px, pos: x.pos, posEntry: x.posEntry, good: x.movePct >= 0 },
      asOf: 'Data: the ' + day(x.pxDay || closeDay) + (x.live ? ' session' : ' close'), url: SITE + 'open-plays.html#play-' + encodeURIComponent(x.sym),
      text: x.sym + ' paper ' + (x.call ? 'call' : 'put') + ': ' + sgn(x.movePct) + '% so far, stop ' + m(x.stop) + ', target ' + m(x.target) + ' (practice only, not advice)' };
  }
  function volRow(x) {
    return { kind: 'vol', sym: x.sym, title: x.sym + ': options price \u00b1' + x.movePct.toFixed(2) + '% by ' + day(x.weekExp).replace(/, \d{4}$/, ''), tone: 'flat',
      lines: ['Range ' + m(x.lo) + ' to ' + m(x.hi) + ' \u00b7 ' + m(x.straddle) + ' at-the-money straddle',
        [x.iv30 != null ? '30-day IV ' + x.iv30.toFixed(1) + '%' : '', x.term != null ? 'week vs month ' + sgn(x.term) + ' pts' : '', x.skew != null ? 'put skew ' + sgn(x.skew) + ' pts' : '', x.ivRv != null ? 'IV \u00f7 real ' + x.ivRv.toFixed(2) + '\u00d7' : ''].filter(Boolean).join(' \u00b7 ')],
      range: { lo: x.lo, hi: x.hi, spot: x.spot }, asOf: 'Option quotes: the ' + day(x.day) + ' session', url: SITE + 'vol-sheet.html#' + encodeURIComponent(x.sym),
      text: x.sym + ': options price \u00b1' + x.movePct.toFixed(2) + '% by ' + day(x.weekExp) + ' (' + m(x.lo) + ' to ' + m(x.hi) + '). Practice only, not advice.' };
  }

  // ---- drawing (1200 x 675) ----
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function fit(g, text, maxW, size, weight) { var s = size; do { g.font = weight + ' ' + s + 'px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'; s -= 2; } while (g.measureText(text).width > maxW && s > 18); return s + 2; }
  function draw(spec, canvas) {
    var cv = canvas || document.createElement('canvas'); cv.width = W; cv.height = H; var g = cv.getContext('2d');
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    rr(g, 40, 40, W - 80, H - 80, 36); g.fillStyle = C.card; g.fill();
    // brand
    rr(g, 80, 78, 44, 44, 12); g.fillStyle = C.acc; g.fill();
    g.fillStyle = '#fff'; g.font = '800 26px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('\u2197', 102, 110); g.textAlign = 'left';
    g.fillStyle = C.ink; g.font = '800 26px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.fillText('bpleone trade', 138, 110);
    g.fillStyle = C.soft; g.font = '600 22px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.textAlign = 'right'; g.fillText(spec.asOf, W - 80, 108); g.textAlign = 'left';
    // title and lines
    var tc = spec.tone === 'up' ? C.up : spec.tone === 'down' ? C.dn : C.ink;
    fit(g, spec.title, W - 160, 46, '800'); g.fillStyle = tc; g.fillText(spec.title, 80, 186);
    g.fillStyle = C.ink; spec.lines.forEach(function (l, i) { fit(g, l, W - 160, 28, '500'); g.fillText(l, 80, 236 + i * 40); });
    // picture
    var top = 330, bot = 520, L = 80, R = W - 80;
    if (spec.bars && spec.bars.length) {
      var bs = spec.bars, hi = -1e9, lo = 1e9; bs.forEach(function (b) { hi = Math.max(hi, b.h, b.e20 || -1e9, b.s50 || -1e9); lo = Math.min(lo, b.l, b.e20 || 1e9, b.s50 || 1e9); });
      var y = function (v) { return top + (hi - v) / (hi - lo || 1) * (bot - top); }, cw = (R - L) / bs.length, x = function (i) { return L + i * cw + cw / 2; };
      bs.forEach(function (b, i) { var up = b.c >= b.o; g.strokeStyle = g.fillStyle = up ? C.up : C.dn; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x(i), y(b.h)); g.lineTo(x(i), y(b.l)); g.stroke(); g.fillRect(x(i) - cw * 0.35, Math.min(y(b.o), y(b.c)), Math.max(1.5, cw * 0.7), Math.max(1.5, Math.abs(y(b.o) - y(b.c)))); });
      [['e20', C.e20], ['s50', C.s50]].forEach(function (k) { g.strokeStyle = k[1]; g.lineWidth = 3; g.beginPath(); var st = false; bs.forEach(function (b, i) { if (b[k[0]] == null) return; if (!st) { g.moveTo(x(i), y(b[k[0]])); st = true; } else g.lineTo(x(i), y(b[k[0]])); }); g.stroke(); });
      g.fillStyle = C.soft; g.font = '500 20px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.fillText('Last ' + bs.length + ' trading days \u00b7 green line 20-day average, orange 50-day', L, bot + 32);
    } else if (spec.bar) {
      var bb = spec.bar, yb = 420, gx = function (p) { return L + p * (R - L); };
      var gr = g.createLinearGradient(L, 0, R, 0); gr.addColorStop(0, '#fbd5d1'); gr.addColorStop(0.45, '#eef0f8'); gr.addColorStop(0.55, '#eef0f8'); gr.addColorStop(1, '#cdeedd');
      rr(g, L, yb - 14, R - L, 28, 14); g.fillStyle = gr; g.fill();
      g.fillStyle = bb.good ? C.up : C.dn; g.globalAlpha = 0.5; g.fillRect(gx(Math.min(bb.pos, bb.posEntry)), yb - 5, Math.abs(bb.pos - bb.posEntry) * (R - L), 10); g.globalAlpha = 1;
      g.fillStyle = C.ink; g.fillRect(gx(bb.posEntry) - 2, yb - 26, 4, 52);
      g.beginPath(); g.arc(gx(bb.pos), yb, 20, 0, Math.PI * 2); g.fillStyle = bb.good ? C.up : C.dn; g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
      g.font = '600 24px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.fillStyle = C.soft;
      g.fillText('Get out ' + m(bb.stop), L, yb + 66); g.textAlign = 'right'; g.fillText('Take the win ' + m(bb.target), R, yb + 66); g.textAlign = 'center'; g.fillText('in ' + m(bb.entry) + ' \u00b7 now ' + m(bb.px), (L + R) / 2, yb + 66); g.textAlign = 'left';
    } else if (spec.strip) {   // Replay of the day: which days were spent in a call, a put or out, nothing about prices
      var cells = String(spec.strip).split(''), cwd = (R - L) / Math.max(1, cells.length), sq = Math.min(46, cwd - 6), ys = 360;
      var col = { c: C.up, p: C.dn, '-': '#dfe2f2' };
      cells.forEach(function (k, i) { rr(g, L + i * cwd + (cwd - sq) / 2, ys, sq, sq, 8); g.fillStyle = col[k] || col['-']; g.fill(); });
      g.font = '600 22px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.fillStyle = C.soft;
      g.fillText('Day 1', L, ys + sq + 34); g.textAlign = 'right'; g.fillText('Day ' + cells.length, R, ys + sq + 34); g.textAlign = 'left';
      var lx = L; [['c', 'in a call'], ['p', 'in a put'], ['-', 'out']].forEach(function (k) { rr(g, lx, ys + sq + 62, 22, 22, 5); g.fillStyle = col[k[0]]; g.fill(); g.fillStyle = C.soft; g.fillText(k[1], lx + 32, ys + sq + 81); lx += 64 + g.measureText(k[1]).width; });
    } else if (spec.range) {
      var rg = spec.range, span = (rg.hi - rg.lo) * 1.6, lo2 = rg.spot - span / 2, px = function (v) { return L + (v - lo2) / span * (R - L); }, yr = 420;
      g.fillStyle = C.line; rr(g, L, yr - 6, R - L, 12, 6); g.fill();
      g.fillStyle = '#ecebff'; rr(g, px(rg.lo), yr - 30, px(rg.hi) - px(rg.lo), 60, 14); g.fill();
      g.fillStyle = C.acc; g.fillRect(px(rg.spot) - 2, yr - 40, 4, 80);
      g.font = '600 24px -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.fillStyle = C.soft; g.textAlign = 'center';
      g.fillText(m(rg.lo), px(rg.lo), yr + 68); g.fillText(m(rg.hi), px(rg.hi), yr + 68); g.fillStyle = C.acc; g.fillText('price ' + m(rg.spot), px(rg.spot), yr - 52); g.textAlign = 'left';
    }
    // footer: the same facts on every image (a replay says pretend money instead of the delay)
    g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(80, 566); g.lineTo(W - 80, 566); g.stroke();
    g.fillStyle = C.soft; g.font = '600 22px -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    g.fillText(spec.foot || 'options.bpleone.com \u00b7 prices about 15 minutes delayed \u00b7 Practice only, not advice', 80, 604);
    return cv;
  }

  // ---- sharing ----
  function toBlob(cv) { return new Promise(function (res) { if (cv.toBlob) cv.toBlob(function (b) { res(b); }, 'image/png'); else res(null); }); }
  function panel(spec, cv, url) {
    var old = document.getElementById('shPanel'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'shPanel'; d.className = 'sh-back'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Share ' + spec.sym);
    d.innerHTML = '<div class="sh-box"><div class="sh-head"><b>Share ' + spec.sym + '</b><button class="sh-x" aria-label="Close">\u00d7</button></div>'
      + '<img class="sh-img" alt="' + spec.text.replace(/"/g, '&quot;') + '" src="' + cv.toDataURL('image/png') + '">'
      + '<div class="sh-acts"><a class="sh-btn" id="shDl" download="' + spec.sym + '-' + spec.kind + '.png" href="' + (url || cv.toDataURL('image/png')) + '">Download image</a>'
      + '<button class="sh-btn sh-2" id="shCopy">Copy link</button><button class="sh-btn sh-2" id="shCopyT">Copy text and link</button></div>'
      + '<div class="sh-link">' + spec.url + '</div><div class="sh-note">Nothing is posted: you pick where it goes. On a phone, press and hold the image to save it.</div></div>';
    document.body.appendChild(d);
    var close = function () { d.remove(); document.removeEventListener('keydown', esc); }, esc = function (e) { if (e.key === 'Escape') close(); };
    d.querySelector('.sh-x').onclick = close; d.onclick = function (e) { if (e.target === d) close(); }; document.addEventListener('keydown', esc);
    function copy(btn, t) { var done = function () { btn.textContent = 'Copied'; }; try { navigator.clipboard.writeText(t).then(done, function () { btn.textContent = 'Copy failed: select the link below'; }); } catch (e) { btn.textContent = 'Copy failed: select the link below'; } }
    d.querySelector('#shCopy').onclick = function () { copy(this, spec.url); };
    d.querySelector('#shCopyT').onclick = function () { copy(this, spec.text + ' ' + spec.url); };
    d.querySelector('.sh-x').focus();
    return d;
  }
  // Phone: the browser's share sheet with the image file. Computer (or no file sharing): the panel.
  async function open(spec, opts) {
    opts = opts || {};
    var cv = draw(spec), blob = await toBlob(cv);
    var file = null; try { if (blob && typeof File === 'function') file = new File([blob], spec.sym + '-' + spec.kind + '.png', { type: 'image/png' }); } catch (e) {}
    var data = { title: spec.title, text: spec.text, url: spec.url };
    if (!opts.noNative && navigator.share && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share(Object.assign({ files: [file] }, data)); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    }
    panel(spec, cv, blob && window.URL && URL.createObjectURL ? URL.createObjectURL(blob) : null);
    return 'panel';
  }
  function button(label) { return '<button class="sh-open" type="button" aria-label="' + (label || 'Share this') + '">\u2197 Share</button>'; }

  var api = { chartRead: chartRead, play: play, volRow: volRow, draw: draw, open: open, button: button, SITE: SITE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Share = api;
})();
