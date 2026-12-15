/* ===========================================
   BPLEONE — Options flow snapshot reader (flow desk, 2026-12-15)
   ---
   The snapshot chain (GitHub Actions, every ~15 min in market hours) publishes
   /data/snap/options-flow.json in the SAME shape as the worker's
   /brain/options-flow, plus unusual contracts, levels and GEX per name, and
   /data/snap/options-tide.json (the day's running call vs put premium).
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
  async function flow() {
    var j = await getJson('/data/snap/options-flow.json');
    return (j && j.ok && Array.isArray(j.flows) && j.flows.length) ? withAge(j) : null;
  }
  async function tide() { return withAge(await getJson('/data/snap/options-tide.json')); }
  function asOf(j) {
    if (!j || !j.updatedAt) return '';
    try {
      return new Date(j.updatedAt).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ' ET';
    } catch (e) { return ''; }
  }
  window.OptionsSnap = { flow: flow, tide: tide, asOf: asOf };
})();
