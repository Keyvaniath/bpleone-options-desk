/* Live read (12/21): where today's delayed price sits against yesterday's levels, for the Chart Tracker, the
   watchlist and the screener. Exact comparisons only (price vs a level); no indicator is recomputed on a partial day.
   TALive.read(read, quote, nowMs) -> { session, price, chgPct, fromClosePct, inNormalRange, lines:[...], flips:[...] }
   read = one name's read from data/snap/ta-tracker.json (needs close, atr, levels, watch); quote = { last, prevClose }. */
(function (root) {
  function etNow(ms) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
    const g = t => (p.find(x => x.type === t) || {}).value;
    return { wd: g('weekday'), hm: (Number(g('hour')) % 24) * 100 + Number(g('minute')) };
  }
  function session(ms) {
    const e = etNow(ms);
    if (e.wd === 'Sat' || e.wd === 'Sun') return 'closed';
    if (e.hm >= 930 && e.hm < 1600) return 'open';
    if (e.hm >= 400 && e.hm < 930) return 'pre';
    return 'after';
  }
  const m = x => '$' + Number(x).toFixed(2);
  const NAMES = { e20: 'the 20-day average', s50: 'the 50-day average', s200: 'the 200-day average', hi20: 'the 20-day high', lo20: 'the 20-day low', hi52: 'the 52-week high', lo52: 'the 52-week low' };

  function read(r, q, nowMs) {
    if (!r || !q || !r.levels || !r.atr) return null;
    const price = q.last || q.price, prev = q.prevClose;
    if (!(price > 0)) return null;
    const ses = session(nowMs || Date.now());
    const fromClose = (price / r.close - 1) * 100;
    const atrPct = r.atr ? r.atr / r.close * 100 : null;
    const inRange = atrPct == null ? null : Math.abs(fromClose) <= atrPct;
    const L = r.levels || {};
    const lines = [];
    const sideOf = k => (L[k] > 0 ? (price > L[k] ? 'above' : 'below') : null);
    lines.push('It is ' + (sideOf('s200') || '—') + ' ' + NAMES.s200 + ' (' + m(L.s200) + ') and ' + (sideOf('e20') || '—') + ' ' + NAMES.e20 + ' (' + m(L.e20) + ').');
    if (atrPct != null) lines.push(inRange
      ? 'The move from the last close (' + (fromClose >= 0 ? '+' : '') + fromClose.toFixed(2) + '%) is inside a normal day (±' + atrPct.toFixed(1) + '%): ordinary noise so far.'
      : 'The move from the last close (' + (fromClose >= 0 ? '+' : '') + fromClose.toFixed(2) + '%) is bigger than a normal day (±' + atrPct.toFixed(1) + '%): a real push ' + (fromClose > 0 ? 'up' : 'down') + '.');
    // Levels the price has crossed since the close: these would change the read if it closed here.
    const flips = [];
    Object.keys(NAMES).forEach(k => {
      const lv = L[k]; if (!(lv > 0)) return;
      if ((r.close <= lv && price > lv) || (r.close >= lv && price < lv)) flips.push({ kind: k, price: lv, up: price > lv,
        text: 'Now ' + (price > lv ? 'above' : 'below') + ' ' + NAMES[k] + ' (' + m(lv) + '). If it closes here, ' + (k === 'hi20' ? 'that is a breakout to a one-month high.' : k === 'lo20' ? 'that is a breakdown to a one-month low.' : k === 'hi52' ? 'that is a new 52-week high.' : k === 'lo52' ? 'that is a new 52-week low.' : 'the read changes: tomorrow it would say ' + (price > lv ? 'above' : 'below') + ' ' + NAMES[k] + '.') });
    });
    return { session: ses, price, chgPct: prev ? (price / prev - 1) * 100 : null, fromClosePct: fromClose, inNormalRange: inRange, lines, flips };
  }

  const api = { read, session };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TALive = api;
})(typeof window !== 'undefined' ? window : this);
