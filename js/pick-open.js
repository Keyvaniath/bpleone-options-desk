/* Where an open Daily Chart Pick stands (12/21). Same rules as _ta_pick.js's grader: entry at the open of the first
   session after the signal day, stop and target measured in ATRs from that open, out at the close of the last allowed
   day. Reads the daily bars in data/snap/ta/SYM.json. Paper only and about 15 minutes delayed; the record is graded
   after the close, so this is a progress note, never a result. */
(function () {
  function r2(x) { return x == null ? null : Math.round(x * 100) / 100; }
  function openStatus(pick, bars, plan) {
    if (!pick || pick.status !== 'open' || !Array.isArray(bars)) return null;
    var i0 = -1;
    for (var i = 0; i < bars.length; i++) if (bars[i].d > pick.day) { i0 = i; break; }
    if (i0 < 0) return { started: false };
    var call = pick.side === 'call', e = bars[i0], S0 = e.o, atr = pick.atr, cfg = plan || {};
    var stop = cfg.stopAtr == null ? null : call ? S0 - cfg.stopAtr * atr : S0 + cfg.stopAtr * atr;
    var tgt = cfg.targetAtr == null ? null : call ? S0 + cfg.targetAtr * atr : S0 - cfg.targetAtr * atr;
    var held = bars.slice(i0, i0 + (cfg.maxHold || 1));
    var hit = null;
    held.forEach(function (b) {
      if (hit) return;
      if (stop != null && (call ? b.l <= stop : b.h >= stop)) hit = 'stop';
      else if (tgt != null && (call ? b.h >= tgt : b.l <= tgt)) hit = 'target';
    });
    var last = held[held.length - 1];
    var movePct = (last.c / S0 - 1) * 100;
    return { started: true, entryDay: e.d, entry: r2(S0), stop: r2(stop), target: r2(tgt), day: held.length, maxHold: cfg.maxHold || 1,
      lastDay: last.d, lastClose: r2(last.c), movePct: r2(movePct), right: call ? movePct > 0 : movePct < 0, hit: hit };
  }
  var api = { openStatus: openStatus };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PickOpen = api;
})();
