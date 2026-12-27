/* First-visit tour (12/27). For friends opening the site for the first time: a small card asks "I'm new to options" or
   "I trade options" and walks through five short steps on the real pages. The beginner path stays in plain words; the
   trader path goes straight to the numbers. It says on the first screen that the plays are paper practice. It can be
   skipped at once, never comes back once answered or skipped, and reopens from the footer (or ?tour=1). The only thing
   it stores is that one choice, in this browser (localStorage "bpl_tour": new, trader or skip). Replaces the old desk's
   onboarding tour, which pointed at settings and data keys this site no longer has. */
(function () {
  'use strict';
  var KEY = 'bpl_tour';
  var INTRO = 'This site reads the charts and option prices of 44 stocks and funds. The trades it shows are paper practice, scored on real prices: it never places a trade, and nothing here is advice.';
  var PATHS = {
    'new': [
      { t: 'Start on Today', b: 'Pick a name at the top and read one plain sentence: is the chart going up, down or sideways, and why. Tap any number to see what it means.', href: 'index.html', go: 'Open Today' },
      { t: 'Learn the words', b: 'Eight short lessons explain the chart words one at a time, and seven more explain how options work. The Daily drill gives you five real past charts to read in about two minutes.', href: 'learn.html', go: 'Open the lessons' },
      { t: 'Watch the paper plays', b: 'Each paper play has a stop (where it gets out) and a target (where it takes the win). Open plays shows where each one stands, and What if? lets you drag the price to see what the option would be worth.', href: 'open-plays.html', go: 'Open the paper plays' },
      { t: 'Keep your own list', b: 'Add the names you follow to My watchlist. Each gets one short card, saved only on this device, with no account.', href: 'my-watchlist.html', go: 'Open My watchlist' },
      { t: 'Practice on a past month', b: 'Replay of the day hides the name and dates of a real past month and lets you buy calls and puts one day at a time with pretend money; everyone gets the same month, so friends can compare. The rules behind the plays have no proven edge: use the site to learn how charts and options behave, not as tips.', href: 'month-replay.html?day', go: 'Play today\u2019s replay' }
    ],
    trader: [
      { t: 'What the numbers are', b: 'Option quotes are about 15 minutes delayed (Yahoo chains, Nasdaq open interest). Values away from the chain are Black-Scholes estimates with no rate or dividend. Plays are paper, from rules with no proven edge.', href: 'about.html', go: 'Read how it works' },
      { t: 'Volatility sheet', b: 'All 44 names: this week\u2019s at-the-money straddle move and range, week vs 30-day IV, 25-delta put skew, IV \u00f7 20-day realized, and wide-spread flags.', href: 'vol-sheet.html', go: 'Open the sheet' },
      { t: 'Pro options on any name', b: 'Switch a name to Pro options: the chain by expiry, the priced move and its graded history, and a planner with payout by date.', href: 'index.html?sym=SPY&view=pro', go: 'Open SPY in Pro' },
      { t: 'Open plays and What if?', b: 'Every paper play with distance to stop and target in ATRs. What if? reprices by price, day and volatility, with delta, gamma, theta and vega.', href: 'open-plays.html', go: 'Open the plays' },
      { t: 'Compare and Recap', b: 'Compare puts two names side by side, bid-ask gap included. Recap grades the week\u2019s moves against what options priced, and Working yet? scores each rule against a coin flip.', href: 'compare.html', go: 'Open Compare' }
    ]
  };

  function get(store) { try { return (store || localStorage).getItem(KEY); } catch (e) { return 'skip'; } }
  function set(v, store) { try { (store || localStorage).setItem(KEY, v); } catch (e) {} }
  // Show by itself only when nothing was chosen yet; ?tour=1 (the footer link) always opens it.
  function shouldShow(store, search) { return /(^|[?&])tour=1(&|$)/.test((search || '').replace(/^\?/, '')) || !get(store); }
  function steps(path) { return PATHS[path] || null; }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // HTML for one screen: the first (path null) or step i of a path.
  function screen(path, i) {
    if (!path) return '<div class="ft-title" id="ftT">Welcome. Where are you starting?</div><p class="ft-b">' + esc(INTRO) + '</p>'
      + '<div class="ft-choose"><button type="button" class="ft-btn ft-pri" data-pick="new">I\u2019m new to options</button><button type="button" class="ft-btn ft-pri" data-pick="trader">I trade options</button></div>'
      + '<div class="ft-row"><button type="button" class="ft-link" data-act="skip">Skip the tour</button><span class="ft-sub">About a minute. You can reopen it from the footer.</span></div>';
    var S = PATHS[path], s = S[i], last = i === S.length - 1;
    return '<div class="ft-dots" aria-hidden="true">' + S.map(function (_, k) { return '<i class="' + (k === i ? 'on' : '') + '"></i>'; }).join('') + '</div>'
      + '<div class="ft-step">Step ' + (i + 1) + ' of ' + S.length + (path === 'new' ? ' \u00b7 New to options' : ' \u00b7 Trader') + '</div>'
      + '<div class="ft-title" id="ftT">' + esc(s.t) + '</div><p class="ft-b">' + esc(s.b) + '</p>'
      + '<a class="ft-go" href="' + esc(s.href) + '">' + esc(s.go) + ' \u203a</a>'
      + '<div class="ft-row">' + (i > 0 ? '<button type="button" class="ft-link" data-act="back">Back</button>' : '<button type="button" class="ft-link" data-act="start">Change path</button>')
      + '<span style="flex:1"></span><button type="button" class="ft-link" data-act="close">Close</button>'
      + '<button type="button" class="ft-btn ft-pri" data-act="' + (last ? 'done' : 'next') + '">' + (last ? 'Done' : 'Next') + '</button></div>';
  }

  var CSS = '#ftWrap{position:fixed;inset:0;z-index:9000;display:flex;align-items:flex-end;justify-content:center;background:rgba(20,24,48,.38);padding:12px}'
    + '@media (min-width:700px){#ftWrap{align-items:center}}'
    + '.ft-card{background:#fff;color:#222844;border-radius:22px;max-width:460px;width:100%;padding:20px 20px 16px;box-shadow:0 18px 60px rgba(20,24,48,.25);font-family:inherit;max-height:calc(100vh - 24px);overflow:auto}'
    + '.ft-title{font-size:21px;font-weight:800;margin:2px 0 8px}.ft-b{font-size:15.5px;line-height:1.55;margin:0 0 14px}'
    + '.ft-choose{display:grid;gap:10px;margin:6px 0 12px}.ft-btn{font:inherit;font-weight:800;font-size:15px;border-radius:14px;padding:12px 16px;min-height:46px;cursor:pointer;border:1px solid #e4e7f7;background:#fff;color:#5b52f0}'
    + '.ft-pri{background:#5b52f0;color:#fff;border-color:#5b52f0}.ft-choose .ft-pri{font-size:16px}'
    + '.ft-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.ft-link{font:inherit;font-weight:700;font-size:14px;background:none;border:0;color:#5f6587;cursor:pointer;padding:8px 4px;min-height:40px}'
    + '.ft-sub{font-size:13px;color:#5f6587}.ft-step{font-size:12px;font-weight:800;color:#5f6587;letter-spacing:.02em}'
    + '.ft-dots{display:flex;gap:6px;margin-bottom:10px}.ft-dots i{width:8px;height:8px;border-radius:50%;background:#e4e7f7}.ft-dots i.on{background:#5b52f0}'
    + '.ft-go{display:inline-block;font-weight:800;color:#5b52f0;text-decoration:none;margin:0 0 12px;padding:6px 0}';

  var wrap = null, path = null, idx = 0;
  function draw() { if (wrap) { wrap.querySelector('.ft-card').innerHTML = screen(path, idx); var f = wrap.querySelector('.ft-pri'); if (f && f.focus) f.focus(); } }
  function close() { if (!wrap) return; wrap.remove(); wrap = null; document.removeEventListener('keydown', onKey); if (!get()) set('skip'); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function open() {
    if (wrap || typeof document === 'undefined') return;
    if (!document.getElementById('ftCss')) { var st = document.createElement('style'); st.id = 'ftCss'; st.textContent = CSS; document.head.appendChild(st); }
    path = null; idx = 0;
    wrap = document.createElement('div'); wrap.id = 'ftWrap';
    wrap.innerHTML = '<div class="ft-card" role="dialog" aria-modal="true" aria-labelledby="ftT"></div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) { close(); return; }
      var b = e.target.closest ? e.target.closest('[data-pick],[data-act]') : null; if (!b) return;
      var pick = b.getAttribute('data-pick'), act = b.getAttribute('data-act');
      if (pick) { path = pick; idx = 0; set(pick); draw(); return; }
      if (act === 'skip') { set('skip'); close(); }
      else if (act === 'close' || act === 'done') close();
      else if (act === 'next') { idx++; draw(); }
      else if (act === 'back') { idx = Math.max(0, idx - 1); draw(); }
      else if (act === 'start') { path = null; idx = 0; draw(); }
    });
    document.addEventListener('keydown', onKey);
    draw();
  }
  function auto() {
    try { if (shouldShow(null, location.search)) setTimeout(open, 500); } catch (e) {}
  }

  var api = { shouldShow: shouldShow, steps: steps, screen: screen, get: get, set: set, open: open, KEY: KEY, INTRO: INTRO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') { window.FirstTour = api; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto(); }
})();
