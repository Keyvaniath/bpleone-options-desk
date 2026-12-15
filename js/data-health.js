/* ===========================================
   BPLEONE — Data health (12/15/2026)
   ---
   Says when a published data file has stopped updating. Each file has a kind:
     intraday  written about every 15 min in market hours (snapshot chain)
     daily     written by the snapshot runs, at least once a session
     twice     written twice a session by its own schedule (earnings IV scanner)
   A file is stale when its timestamp is older than the latest time it should
   have been written, with room for GitHub's late scheduled runs. It knows NYSE
   holidays and 1:00 PM early closes through a calendar passed in (window.MarketCalendar
   in the browser; the same function from js/app.js in Node), so a weekend, a holiday or
   Christmas Eve's early close never reads as stale.
   Used by _stale_check.js (the 30-minute health workflow fails, and GitHub emails, when
   a file is stale) and by pages, which show a warning line instead of quietly old numbers.
   =========================================== */
(function (root) {
  var OPEN = 570, CLOSE = 960;          // 9:30 AM and 4:00 PM ET, minutes after midnight
  var GRACE_MIN = 60;                   // in market hours: about four missed 15-minute runs
  var WARMUP_MIN = 60;                  // the first hour after the open still accepts the last session's data
  var AFTER_CLOSE_MIN = 30;             // the last run lands up to ~45 min after the close

  var FILES = [
    { file: 'data/snap/options-flow.json', label: 'Options flow', kind: 'intraday', field: 'updatedAt' },
    { file: 'data/snap/options-tide.json', label: 'Call vs put tide', kind: 'intraday', field: 'updatedAt' },
    { file: 'data/snap/earnings-flow.json', label: 'Earnings week flow', kind: 'intraday', field: 'updatedAt' },
    { file: 'data/snap/quotes.json', label: 'Quotes', kind: 'intraday', field: 'updatedAt' },
    { file: 'data/snap/iv-history.json', label: 'IV history', kind: 'daily', field: 'updatedAt' },
    { file: 'data/snap/flow-grade.json', label: 'Flow grade', kind: 'daily', field: 'updatedAt' },
    { file: 'data/iv-crush.json', label: 'Earnings IV scanner', kind: 'twice', field: 'fetchedAt' }
  ];
  var EVERY = { intraday: 'about every 15 minutes in market hours', daily: 'every market day', twice: 'twice every market day' };

  var fmtParts = null;
  function etParts(ms) {
    if (!fmtParts) fmtParts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    var o = {}; fmtParts.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    var y = +o.year, m = +o.month, d = +o.day;
    return { key: y * 10000 + m * 100 + d, min: (+o.hour % 24) * 60 + (+o.minute), y: y, m: m, d: d };
  }
  // The UTC ms of an ET wall time (dayKey YYYYMMDD, minutes after midnight).
  function etMs(key, min) {
    var y = Math.floor(key / 10000), m = Math.floor(key / 100) % 100, d = key % 100;
    var guess = Date.UTC(y, m - 1, d, 0, min) + 5 * 3600e3;
    for (var i = 0; i < 2; i++) {
      var p = etParts(guess);
      var diff = (p.key === key ? 0 : (p.key > key ? 1440 : -1440)) + p.min - min;
      if (!diff) break;
      guess -= diff * 60000;
    }
    return guess;
  }
  function prevDay(key) {
    var y = Math.floor(key / 10000), m = Math.floor(key / 100) % 100, d = key % 100;
    var t = new Date(Date.UTC(y, m - 1, d) - 864e5);
    return t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
  }
  function closeOf(cal, key) { return (cal.earlyCloseMin && cal.earlyCloseMin(key)) || CLOSE; }
  // The latest session whose close (+ afterMin) is at or before now.
  function lastSession(cal, nowMs, afterMin) {
    var now = etParts(nowMs), k = now.key;
    for (var i = 0; i < 15; i++) {
      if (cal.isTradingDay(k) && (k < now.key || now.min >= closeOf(cal, k) + afterMin)) return k;
      k = prevDay(k);
    }
    return null;
  }

  // The time by which the file should have been written, in UTC ms.
  function expectedBy(kind, nowMs, cal) {
    if (kind === 'intraday') {
      var now = etParts(nowMs);
      if (cal.isTradingDay(now.key) && now.min >= OPEN + WARMUP_MIN && now.min < closeOf(cal, now.key) + AFTER_CLOSE_MIN) return nowMs - GRACE_MIN * 60000;
      var k = lastSession(cal, nowMs, AFTER_CLOSE_MIN);
      return k == null ? null : etMs(k, closeOf(cal, k) - AFTER_CLOSE_MIN);
    }
    // daily and twice: written at least once during the last finished session (a missed run is forgiven)
    var s = lastSession(cal, nowMs, 60);
    return s == null ? null : etMs(s, OPEN);
  }

  function stampOf(json, field) {
    if (!json) return null;
    var v = json[field];
    if (typeof v === 'string') v = Date.parse(v);
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  // One file: { file, label, kind, updatedAt, ageMin, expectedBy, stale, missing, every }
  function status(spec, json, nowMs, cal) {
    var at = stampOf(json, spec.field || 'updatedAt'), exp = expectedBy(spec.kind, nowMs, cal);
    return { file: spec.file, label: spec.label, kind: spec.kind, every: EVERY[spec.kind], updatedAt: at,
      ageMin: at == null ? null : Math.max(0, Math.round((nowMs - at) / 60000)), expectedBy: exp,
      missing: at == null, stale: at == null || (exp != null && at < exp) };
  }
  function check(jsonByFile, nowMs, cal) {
    var files = FILES.map(function (s) { return status(s, jsonByFile[s.file], nowMs, cal); });
    return { checkedAt: nowMs, ok: files.every(function (f) { return !f.stale; }), files: files };
  }
  function specFor(file) { for (var i = 0; i < FILES.length; i++) if (FILES[i].file === file) return FILES[i]; return null; }
  function whenText(ms) {
    try { return new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return ''; }
  }
  // A page's warning line for one file it shows, or null when it is fresh.
  function warning(file, json, nowMs, cal) {
    var spec = specFor(file);
    if (!spec || !cal) return null;
    var s = status(spec, json, nowMs || Date.now(), cal);
    if (!s.stale) return null;
    return s.missing
      ? '⚠ ' + s.label + ' data is missing right now. It normally updates ' + s.every + '.'
      : '⚠ ' + s.label + ' data has not updated since ' + whenText(s.updatedAt) + '. It normally updates ' + s.every + ', so these numbers may be out of date.';
  }

  // Browser: show or clear a warning line at the top of the page for one file. Safe to call on every refresh.
  function banner(file, json) {
    if (typeof document === 'undefined') return null;
    var id = 'dh-' + file.replace(/[^a-z0-9]+/gi, '-');
    var msg = warning(file, json, Date.now(), root.MarketCalendar);
    var el = document.getElementById(id);
    if (!msg) { if (el) el.remove(); return null; }
    if (!el) {
      el = document.createElement('div');
      el.id = id; el.className = 'card mb-12'; el.setAttribute('role', 'status');
      el.style.cssText = 'padding:10px 14px;border-left:3px solid var(--yellow);font-size:12.5px;line-height:1.5;';
      var host = document.querySelector('.container');
      if (host) host.insertBefore(el, host.firstChild); else document.body.insertBefore(el, document.body.firstChild);
    }
    el.textContent = msg;
    return msg;
  }

  var api = { banner: banner, FILES: FILES, GRACE_MIN: GRACE_MIN, etParts: etParts, etMs: etMs, expectedBy: expectedBy, status: status, check: check, warning: warning, whenText: whenText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DataHealth = api;
})(this);
