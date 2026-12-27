/* Loader for the one-page-per-name pages (12/27): fetches the published files once, then hands them to TickerPage.
   The heavy options-flow file (trader detail only) loads after the plain-words block has been drawn. */
(function () {
  'use strict';
  var el = document.getElementById('tp'); if (!el) return;
  var sym = el.getAttribute('data-sym');
  try { buildNav('chart-screener'); } catch (e) {}
  var b = Math.floor(Date.now() / 300000);
  function get(u) { return fetch(u + '?b=' + b).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  Promise.all(['data/snap/ta-screen.json', 'data/snap/play-record.json', 'data/snap/quotes.json', 'data/snap/play-quotes.json', 'data/iv-crush.json', 'data/snap/iv-history.json'].map(get)).then(function (a) {
    var screen = a[0], rec = a[1], quotes = a[2], pq = a[3], crush = a[4], ivh = a[5];
    if (!screen || !screen.rows) { el.innerHTML = '<p class="tp-note">The data did not load. Try again in a minute.</p>'; return; }
    var board = null; try { if (rec) board = OpenBoard.model(rec, screen, quotes, pq, Date.now(), { PP: window.PickPlan, TP: window.TradePlan }); } catch (e) {}
    var rv = (screen.rows.filter(function (r) { return r.sym === sym; })[0] || {}).rv20;
    var draw = function (vol, flow) { TickerPage.render(el, TickerPage.model({ sym: sym, screen: screen, vol: vol, rec: rec, board: board, crush: crush, ivh: ivh, flow: flow, PP: window.PickPlan })); };
    draw(undefined, null);   // the plain lines that need no option quotes show at once
    (window.OptionsSnap ? OptionsSnap.chain(sym).catch(function () { return null; }) : Promise.resolve(null)).then(function (ch) {
      var vol = null; try { vol = ch ? VolSheet.one(sym, ch, rv, window.PickPlan) : null; } catch (e) {}
      draw(vol, null);
      get('data/snap/options-flow.json').then(function (flow) { if (flow) draw(vol, flow); });
    });
  });
})();
