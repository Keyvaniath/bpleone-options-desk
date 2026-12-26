/* Trade planner card for the Pro options view (12/22). Uses js/trade-plan.js for the math. Bought calls and puts only.
   Starts from the open Daily Chart Pick (or the next one) when this name has one. Paper planning only. */
(function () {
  var STATE = {};
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f2(x) { return x == null || !isFinite(x) ? '—' : Number(x).toFixed(2); }
  function usd(x) { return x == null || !isFinite(x) ? '—' : (x > 0 ? '+$' : x < 0 ? '−$' : '$') + Math.abs(Math.round(x)).toLocaleString('en-US'); }
  function usd0(x) { return x == null || !isFinite(x) ? '—' : '$' + Math.round(x).toLocaleString('en-US'); }
  function day(d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return d; } }

  function strikesFor(ch, exp, type, spot) {
    var ks = (ch.contracts || []).filter(function (c) { return c.expiration === exp && c.type === type; }).map(function (c) { return c.strike; });
    ks = ks.filter(function (k, i) { return ks.indexOf(k) === i; }).sort(function (a, b) { return a - b; });
    var i0 = 0; ks.forEach(function (k, i) { if (Math.abs(k - spot) < Math.abs(ks[i0] - spot)) i0 = i; });
    return ks.slice(Math.max(0, i0 - 15), i0 + 16);
  }
  function nearest(list, x) { var b = null; list.forEach(function (v) { if (b == null || Math.abs(v - x) < Math.abs(b - x)) b = v; }); return b; }

  function initState(ctx, nowMs) {
    var T = window.TradePlan, ch = ctx.ch;
    var exps = (ch.expirations || []).filter(function (e) { return T.stillOpen(e, nowMs); });
    var pk = ctx.pick, st = { type: 'call', contracts: 1, hold: 3, ivDrop: 0, fromPick: false };
    var wf = ctx.what;
    if (wf && wf.level > 0) {
      // What-if from a price to watch (12/22): above today's price starts as a call, below as a put; he can switch.
      st.type = wf.level >= ctx.spot ? 'call' : 'put'; st.what = wf.level; st.whatName = wf.name || '';
      st.exp = exps.filter(function (e) { return T.calDays(e, nowMs) >= 5; })[0] || exps[0];
      st.strike = nearest(strikesFor(ch, st.exp, st.type, ctx.spot), ctx.spot);
    } else if (pk) {
      st.type = pk.side; st.fromPick = true; st.hold = pk.holdDays || 3; st.fromPlay = !!pk.label;
      st.exp = exps.filter(function (e) { return e >= pk.expiry; })[0] || exps[exps.length - 1];
      st.strike = nearest(strikesFor(ch, st.exp, st.type, ctx.spot), pk.strike);
      st.check = pk.lastDay;
    } else {
      // 12/22: no side picked for him when there is no pick or play: a preselected Call read like a suggestion.
      st.type = null;
      st.exp = exps.filter(function (e) { return T.calDays(e, nowMs) >= 5; })[0] || exps[0];
    }
    return st;
  }

  function chart(spot, pts, ev, marks) {
    var W = 640, H = 236, L = 46, R = 10, Tp = 10, B = 42;
    var ys = []; pts.forEach(function (s) { ys.push(ev.atExpiry(s)); if (ev.atDate) ys.push(ev.atDate(s)); });
    var lo = Math.min.apply(null, ys.concat([0])), hi = Math.max.apply(null, ys.concat([0])); if (hi === lo) hi = lo + 1;
    var x0 = pts[0], x1 = pts[pts.length - 1];
    var X = function (s) { return L + (s - x0) / (x1 - x0) * (W - L - R); }, Y = function (v) { return Tp + (hi - v) / (hi - lo) * (H - Tp - B); };
    var path = function (fn) { return pts.map(function (s, i) { return (i ? 'L' : 'M') + X(s).toFixed(1) + ' ' + Y(fn(s)).toFixed(1); }).join(' '); };
    var h = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="tp2-svg" role="img" aria-label="Profit or loss by price">';
    h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--border)" stroke-width="1"/>';
    h += '<text x="4" y="' + (Y(hi) + 4) + '" class="tp2-ax">' + usd(hi) + '</text><text x="4" y="' + (Y(lo)) + '" class="tp2-ax">' + usd(lo) + '</text><text x="4" y="' + (Y(0) + 4) + '" class="tp2-ax">$0</text>';
    // 12/22: labels that would run into each other drop to a second or third row (now $458.22 and break-even overlapped).
    var rowsEnd = { top: [], bot: [] };
    marks.filter(function (m) { return m.x != null && m.x >= x0 && m.x <= x1; }).sort(function (a, b) { return a.x - b.x; }).forEach(function (m) {
      var w = String(m.label).length * 6.2, lx = Math.max(2, Math.min(W - w - 2, X(m.x) + 3)), key = m.top ? 'top' : 'bot', row = 0;
      while (rowsEnd[key][row] != null && rowsEnd[key][row] > lx - 4) row++;
      rowsEnd[key][row] = lx + w;
      h += '<line x1="' + X(m.x) + '" x2="' + X(m.x) + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + m.color + '" stroke-dasharray="' + (m.dash || '') + '" stroke-width="1"/>'
        + '<text x="' + lx + '" y="' + (m.top ? Tp + 10 + row * 12 : H - B + 13 + row * 12) + '" class="tp2-ax" fill="' + m.color + '">' + esc(m.label) + '</text>';
    });
    if (ev.atDate) h += '<path d="' + path(ev.atDate) + '" fill="none" stroke="#7c3aed" stroke-width="2" stroke-dasharray="6 4"/>';
    h += '<path d="' + path(ev.atExpiry) + '" fill="none" stroke="var(--text-primary, #111)" stroke-width="2"/>';
    return h + '</svg>';
  }

  function render(el, ctx) {
    var T = window.TradePlan, ch = ctx.ch, spot = ctx.spot, now = Date.now();
    if (ctx.what && ctx.what.fresh) { STATE[ctx.sym] = initState(ctx, now); ctx.what.fresh = false; }
    if (!ctx.what && STATE[ctx.sym] && STATE[ctx.sym].what) delete STATE[ctx.sym];
    var st = STATE[ctx.sym] || (STATE[ctx.sym] = initState(ctx, now));
    var exps = (ch.expirations || []).filter(function (e) { return T.stillOpen(e, now); });
    if (!exps.length) { el.innerHTML = '<div class="card pv-card"><div class="card-title">🧮 Trade planner</div><div class="tk-empty">No open expiries in the snapshot.</div></div>'; return; }
    if (exps.indexOf(st.exp) < 0) st.exp = exps[0];
    var ks = st.type ? strikesFor(ch, st.exp, st.type, spot) : [];
    if (st.type && ks.indexOf(st.strike) < 0) st.strike = nearest(ks, st.strike || spot);
    var checks = T.sessionsUntil(st.exp, now);
    if (!st.check || checks.indexOf(st.check) < 0) st.check = st.check && st.check > st.exp ? st.exp : (checks[Math.min(checks.length - 1, Math.max(0, st.hold - 1))] || st.exp);
    var q = st.type ? T.quoteFor(ch, st.exp, st.strike, st.type, now) : null;
    var a = T.atm(ch, st.exp, spot);
    var movePct = a && a.move ? a.move / spot * 100 : null;
    var evalMs = T.closeMs(st.check);
    var ev = q && q.price ? T.evaluate({ type: st.type, strike: st.strike, premium: q.price, contracts: st.contracts, spot: spot, iv: q.iv, exp: st.exp, evalMs: evalMs, nowMs: now, ivDrop: st.ivDrop }) : null;
    var pk = ctx.pick;
    var usePk = !!(pk && st.fromPick && st.type === pk.side);   // the pick's stop and target only make sense for its own side

    var h = '<div class="card pv-card tp2"><div class="pv-head"><div class="card-title">🧮 Trade planner</div><span class="pv-src">Bought calls and puts only · paper planning · estimates from the ~15-min delayed chain</span></div>';
    var lv = st.what > 0 ? st.what : null;
    if (lv) h += '<div class="tp2-pick tp2-what"><b>What if ' + esc(ctx.sym) + ' gets to $' + f2(lv) + (st.whatName ? ' (' + esc(st.whatName) + ')' : '') + '?</b> A what-if to explore, not a signal: prices to watch are levels to notice, not predictions. It starts as a ' + st.type + ' because $' + f2(lv) + ' is ' + (lv >= spot ? 'above' : 'below') + ' today\u2019s $' + f2(spot) + '; switch to a ' + (st.type === 'call' ? 'put' : 'call') + ' if you like. Pick an expiry and a day to see what the option would be worth if ' + esc(ctx.sym) + ' were at $' + f2(lv) + ' on that day. <button class="pv-more" id="tp2WhatClear">Clear the what-if</button></div>';
    if (st.fromPick && pk) h += '<div class="tp2-pick">Filled in from ' + (pk.label ? esc(pk.label) : (pk.inTrade ? 'the open ' : 'the next ') + esc(ctx.sym) + ' ' + esc(pk.side) + ' (' + day(pk.signalDay) + ' signal)') + ': stop ' + f2(pk.stop) + ', target ' + f2(pk.target) + ', last day ' + day(pk.lastDay) + '. Change anything below.</div>';
    if (!st.type) {
      h += '<div class="tp2-ctl"><div class="tp2-f"><label>Type</label><div class="tp2-seg"><button data-k="type" data-v="call">Call</button><button data-k="type" data-v="put">Put</button></div></div></div>'
        + '<div class="tk-empty" style="text-align:left">Pick Call (a bet that ' + esc(ctx.sym) + ' rises) or Put (a bet that it falls) to price a contract. Nothing is picked for you here: the play card above says whether the chart points to a trade.</div></div>';
      el.innerHTML = h;
      el.querySelectorAll('[data-k="type"]').forEach(function (n) { n.onclick = function () { st.type = n.getAttribute('data-v'); st.strike = nearest(strikesFor(ch, st.exp, st.type, spot), spot); render(el, ctx); }; });
      return;
    }
    // Controls
    h += '<div class="tp2-ctl">'
      + '<div class="tp2-f"><label>Type</label><div class="tp2-seg"><button data-k="type" data-v="call" class="' + (st.type === 'call' ? 'on' : '') + '">Call</button><button data-k="type" data-v="put" class="' + (st.type === 'put' ? 'on' : '') + '">Put</button></div></div>'
      + '<div class="tp2-f"><label>Expiry</label><select data-k="exp">' + exps.slice(0, 40).map(function (e) { return '<option value="' + e + '"' + (e === st.exp ? ' selected' : '') + '>' + day(e) + ' · ' + T.sessionsLeft(e, now) + ' trading day' + (T.sessionsLeft(e, now) === 1 ? '' : 's') + ' left</option>'; }).join('') + '</select></div>'
      + '<div class="tp2-f"><label>Strike</label><select data-k="strike">' + ks.map(function (k) { return '<option value="' + k + '"' + (k === st.strike ? ' selected' : '') + '>$' + k + (Math.abs(k - spot) === Math.min.apply(null, ks.map(function (x) { return Math.abs(x - spot); })) ? ' · at the money' : '') + '</option>'; }).join('') + '</select></div>'
      + '<div class="tp2-f"><label>Contracts</label><input data-k="contracts" type="number" min="1" max="100" value="' + st.contracts + '"></div>'
      + '<div class="tp2-f"><label>Plan to hold</label><select data-k="hold">' + [1, 2, 3, 5, 10, 20].map(function (d) { return '<option value="' + d + '"' + (d === st.hold ? ' selected' : '') + '>' + d + ' trading day' + (d === 1 ? '' : 's') + '</option>'; }).join('') + '</select></div>'
      + '<div class="tp2-f"><label>Value it on</label><select data-k="check">' + checks.map(function (d) { return '<option value="' + d + '"' + (d === st.check ? ' selected' : '') + '>' + day(d) + ' close' + (T.HALF_DAYS.indexOf(d) >= 0 ? ' (1 PM)' : '') + (d === st.exp ? ' (expiry)' : '') + '</option>'; }).join('') + '</select></div>'
      + '<div class="tp2-f"><label>If IV drops</label><select data-k="ivDrop">' + [[0, 'no change'], [0.1, '10% lower'], [0.25, '25% lower']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === st.ivDrop ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>'
      + '</div>';
    if (!q || !ev) {
      h += '<div class="tk-empty">' + esc(q && q.flags.length ? q.flags.join(' ') : 'No price for this contract in the snapshot. Nothing is estimated in its place.') + '</div>';
    } else {
      var basisWord = q.basis === 'ask' ? 'the ask' : q.basis === 'mid' ? 'the mid (no ask)' : 'the last trade (no bid or ask)';
      h += '<div class="pv-tiles tp2-tiles">'
        + tile('Cost', usd0(ev.cost), st.contracts + ' × $' + f2(q.price) + ' × 100, at ' + basisWord)
        + tile('Most you can lose', usd0(ev.maxLoss), 'what you pay, if it expires worthless')
        + tile('Break-even at expiry', '$' + f2(ev.breakeven), (ev.bePct >= 0 ? '+' : '') + f2(ev.bePct) + '% from $' + f2(spot))
        + tile('Chance past break-even', ev.chanceBE == null ? '—' : ev.chanceBE + '%', 'what option prices imply, not a forecast')
        + (lv && ev.atDate ? tile('If it\u2019s at $' + f2(lv), usd(ev.atDate(lv)), 'valued at the ' + day(st.check) + ' close, after ' + (T.sessionsUntil(st.check, now).length) + ' trading day' + (T.sessionsUntil(st.check, now).length === 1 ? '' : 's') + ' of time decay') : '')
        + (usePk && ev.atDate ? tile('If it hits the stop', usd(ev.atDate(pk.stop)), 'at ' + f2(pk.stop) + ', valued ' + day(st.check)) + tile('If it hits the target', usd(ev.atDate(pk.target)), 'at ' + f2(pk.target) + ', valued ' + day(st.check)) : '')
        + '</div>';
      if (q.flags.length) h += '<ul class="tp2-flags">' + q.flags.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      var pts = T.grid(spot, lv ? Math.max(movePct || 0, Math.abs(lv / spot - 1) * 100 / 2.2) : movePct, 41);   // wide enough to show the what-if level
      var marks = [{ x: spot, label: 'now $' + f2(spot), color: 'var(--text-muted, #666)' }, { x: ev.breakeven, label: 'break-even', color: '#b45309', dash: '4 3' }];
      if (lv) marks.push({ x: lv, label: 'what-if $' + f2(lv), color: 'var(--accent, #5b52f0)', dash: '3 3', top: true });
      if (usePk) { marks.push({ x: pk.stop, label: 'stop', color: 'var(--red, #dc2626)', dash: '2 3' }); marks.push({ x: pk.target, label: 'target', color: 'var(--green, #059669)', dash: '2 3' }); }
      h += '<div class="tp2-legend"><span class="l1"></span> at expiry (' + day(st.exp) + ') <span class="l2"></span> valued at the ' + day(st.check) + ' close' + (st.ivDrop ? ', IV ' + Math.round(st.ivDrop * 100) + '% lower' : '') + '</div>' + chart(spot, pts, ev, marks);
      // Table
      var rows = [];
      if (lv) rows.push(['At your what-if', lv]);
      if (usePk) { rows.push(['At the stop', pk.stop]); rows.push(['At the target', pk.target]); }
      if (movePct) [-2, -1, 0, 1, 2].forEach(function (m) { rows.push([m === 0 ? 'Unchanged' : (m > 0 ? '+' : '−') + Math.abs(m) + '× priced move', spot * (1 + m * movePct / 100)]); });
      else [-5, -2, 0, 2, 5].forEach(function (m) { rows.push([(m > 0 ? '+' : '') + m + '%', spot * (1 + m / 100)]); });
      h += '<div class="pv-tablewrap"><table class="pv-chain tp2-table"><thead><tr><th>' + esc(ctx.sym) + ' at</th><th>Price</th><th>Value ' + day(st.check) + '</th><th>At expiry</th></tr></thead><tbody>'
        + rows.map(function (r) { var d = ev.atDate ? ev.atDate(r[1]) : null, e = ev.atExpiry(r[1]); return '<tr><td>' + esc(r[0]) + '</td><td>$' + f2(r[1]) + '</td><td class="' + (d > 0 ? 'up' : d < 0 ? 'dn' : '') + '">' + usd(d) + '</td><td class="' + (e > 0 ? 'up' : e < 0 ? 'dn' : '') + '">' + usd(e) + '</td></tr>'; }).join('')
        + '</tbody></table></div>';
      // Side by side: this expiry against one nearer and one later, same type and closest strike.
      var i = exps.indexOf(st.exp), alt = [exps[i - 1] ? exps[Math.max(0, i - 2)] : null, st.exp, exps[i + 3] || exps[exps.length - 1]].filter(function (e, j, arr) { return e && arr.indexOf(e) === j; });
      if (alt.length > 1) {
        var cmp = alt.map(function (e) {
          var k = nearest(strikesFor(ch, e, st.type, spot), st.strike), qq = T.quoteFor(ch, e, k, st.type, now);
          var cm = T.sessionsUntil(e, now), chk = st.check <= e ? st.check : cm[cm.length - 1];
          var vv = qq && qq.price ? T.evaluate({ type: st.type, strike: k, premium: qq.price, contracts: st.contracts, spot: spot, iv: qq.iv, exp: e, evalMs: T.closeMs(chk), nowMs: now, ivDrop: st.ivDrop }) : null;
          var aa = T.atm(ch, e, spot), mv = aa && aa.move ? spot * (1 + (st.type === 'call' ? 1 : -1) * aa.move / spot) : null;
          var one = movePct ? spot * (1 + (st.type === 'call' ? 1 : -1) * movePct / 100) : null;
          return { e: e, k: k, q: qq, v: vv, one: one, chk: chk };
        });
        h += '<div class="tp2-sub">Side by side, same direction and size. "Good move" is a move the size this page\u2019s chosen expiry prices, your way, valued on each column\u2019s check date.</div>'
          + '<div class="pv-tablewrap"><table class="pv-chain tp2-table"><thead><tr><th></th>' + cmp.map(function (c) { return '<th' + (c.e === st.exp ? ' class="on"' : '') + '>' + day(c.e) + ' $' + c.k + '</th>'; }).join('') + '</tr></thead><tbody>'
          + '<tr><td>Cost</td>' + cmp.map(function (c) { return '<td>' + (c.v ? usd0(c.v.cost) : '—') + '</td>'; }).join('') + '</tr>'
          + '<tr><td>Break-even</td>' + cmp.map(function (c) { return '<td>' + (c.v ? '$' + f2(c.v.breakeven) + ' (' + (c.v.bePct >= 0 ? '+' : '') + f2(c.v.bePct) + '%)' : '—') + '</td>'; }).join('') + '</tr>'
          + '<tr><td>Time decay a day</td>' + cmp.map(function (c) { var d = c.q && c.q.iv > 0 ? T.decayPerDay(spot, c.k, c.q.iv, c.e, now, st.type === 'call') : null; return '<td>' + (d != null ? '−$' + Math.abs(Math.round(d * st.contracts)) : '—') + '</td>'; }).join('') + '</tr>'
          + '<tr><td>Chance past break-even</td>' + cmp.map(function (c) { return '<td>' + (c.v && c.v.chanceBE != null ? c.v.chanceBE + '%' : '—') + '</td>'; }).join('') + '</tr>'
          + '<tr><td>Good move, by ' + day(st.check) + '</td>' + cmp.map(function (c) { return '<td>' + (c.v && c.v.atDate && c.one ? usd(c.v.atDate(c.one)) : '—') + '</td>'; }).join('') + '</tr>'
          + '</tbody></table></div>';
      }
    }
    // Expiry table
    var er = T.expiryRows(ch, spot, st.hold, now, 70).slice(0, 14);
    h += '<div class="tp2-sub" style="margin-top:12px"><b>Which expiry?</b> Nearer expiries cost less but lose value faster each day and leave less time to be right; later ones cost more but give the move room. With a ' + st.hold + '-day hold, an expiry with a few trading days to spare avoids the fastest decay at the very end. How the trade-off works, not advice.</div>'
      + '<div class="pv-tablewrap"><table class="pv-chain tp2-table tp2-exptab"><thead><tr><th>Expiry</th><th>Days away</th><th>Trading days left (today counts until the close)</th><th>Priced move</th><th>At-the-money decay a day</th><th>For your hold</th></tr></thead><tbody>'
      + er.map(function (r) { return '<tr class="tp2-er' + (r.exp === st.exp ? ' on' : '') + '" data-exp="' + r.exp + '"><td>' + day(r.exp) + (r.today ? ' (today, ' + (r.halfDay ? '1 PM' : '4 PM') + ')' : r.halfDay ? ' (half day)' : '') + '</td><td>' + r.calDays + '</td><td>' + r.tradingDays + '</td><td>' + (r.movePct != null ? '±' + f2(r.movePct) + '%' : '—') + '</td><td>' + (r.decayUsd != null ? '−$' + Math.abs(r.decayUsd) + ' a contract' : '—') + '</td><td class="' + (r.fit === 'short' ? 'dn' : r.fit === 'tight' || r.fit === 'exact' ? 'warn' : 'up') + '">' + esc(T.fitWords(r, st.hold)) + '</td></tr>'; }).join('')
      + '</tbody></table></div>';
    h += '<div class="tp2-foot">Paper planning only; nothing here places a trade. Values before expiry are Black-Scholes estimates from each contract\u2019s own implied volatility (no interest or dividends). Real fills, early exercise and spreads can differ. The daily pick rule and its record do not change.</div></div>';
    el.innerHTML = h;
    // Handlers
    el.querySelectorAll('[data-k]').forEach(function (n) {
      var k = n.getAttribute('data-k');
      var on = function () {
        var v = n.tagName === 'BUTTON' ? n.getAttribute('data-v') : n.value;
        if (k === 'contracts') v = Math.max(1, Math.min(100, Math.round(+v || 1)));
        else if (k === 'strike' || k === 'hold' || k === 'ivDrop') v = +v;
        st[k] = v;
        if (k === 'type' || k === 'exp') st.strike = nearest(strikesFor(ch, st.exp, st.type, spot), st.strike || spot);
        if (k === 'hold') { var c2 = T.sessionsUntil(st.exp, Date.now()); st.check = c2[Math.min(c2.length - 1, v - 1)]; }
        render(el, ctx);
      };
      if (n.tagName === 'BUTTON') n.onclick = on; else n.onchange = on;
    });
    var wc = el.querySelector('#tp2WhatClear'); if (wc) wc.onclick = function () { delete STATE[ctx.sym]; if (ctx.onClearWhat) ctx.onClearWhat(); };
    el.querySelectorAll('.tp2-er').forEach(function (n) { n.onclick = function () { st.exp = n.getAttribute('data-exp'); st.strike = nearest(strikesFor(ch, st.exp, st.type, spot), st.strike); render(el, ctx); }; });
  }
  function tile(k, v, s) { return '<div class="pv-tile"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + esc(s) + '</div></div>'; }

  var api = { render: render, _state: STATE };
  if (typeof window !== 'undefined') window.TradePlanUI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
