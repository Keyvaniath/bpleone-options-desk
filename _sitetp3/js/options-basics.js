/* How options work (12/27). Seven short lessons before the options stage of Your path: calls and puts, strike and
   expiry, premium and the most a buyer can lose, why time costs you, implied volatility, the bid-ask gap, and how to
   read one of the site's paper plays line by line. Every worked number is a PAST EXAMPLE copied from the site's own
   delayed options snapshot taken Dec 25, 2026 (a market holiday, so it shows prices from the Dec 24 close) and from the
   paper record's CVX play. They are fixed on purpose so the explanations stay true; they are not today's prices.
   Each definition was checked against the Options Industry Council (OIC) and the Options Clearing Corporation (OCC);
   the sources are listed on the page. Quick checks answered right are kept in this browser only (ob_done). Selling
   options is described as a risk only, never taught. Paper practice only; never advice. */
(function () {
  'use strict';

  // Past example data (site snapshot taken Dec 25, 2026; prices from the Dec 24 close).
  var EX = {
    snap: 'Dec 25, 2026', priced: 'Dec 24, 2026',
    spy: 740.23, exp: 'Jan 15, 2027', days: 21,
    c740: { bid: 8.90, ask: 9.13, iv: 0.1183, oi: 24071, theta: -0.241 },
    p740: { bid: 7.66, ask: 7.75, iv: 0.1183 },
    c735: { bid: 12.22, ask: 12.44 },
    c745: { bid: 6.21, ask: 6.31 },
    byExp: [   // the same $740 SPY call at three expiries
      { exp: 'Dec 31, 2026', days: 6, bid: 3.86, ask: 3.93, theta: -0.366 },
      { exp: 'Jan 8, 2027', days: 14, bid: 6.64, ask: 6.76, theta: -0.270 },
      { exp: 'Jan 15, 2027', days: 21, bid: 8.90, ask: 9.13, theta: -0.241 }
    ],
    p770: { bid: 29.68, ask: 31.14, oi: 657 },
    tsla: { px: 393.52, strike: 395, bid: 13.00, ask: 13.20, iv: 0.3525 },
    cvx: { signalDay: 'Dec 22, 2026', signalClose: 208.29, entryDay: 'Dec 23, 2026', entry: 206.79, atr: 4.53, stop: 202.26, target: 213.58,
      strike: 207.5, iv: 0.236, lastDay: 'Dec 30, 2026', expiry: 'Jan 6, 2027', est: 3.47, paid: 3.58, ifTarget: 334, ifStop: -197 }
  };
  function r2(x) { return Math.round(x * 100) / 100; }
  function mid(o) { return r2((o.bid + o.ask) / 2); }
  function m(x) { return '$' + Number(x).toFixed(2); }
  function usd(x) { return '$' + Math.round(x).toLocaleString('en-US'); }
  function p1(x) { return (Math.round(x * 10) / 10).toFixed(1) + '%'; }

  // Every worked number, computed from EX so the page and the tests agree.
  function numbers() {
    var c = EX.c740, p = EX.p740;
    var N = {
      callCost: r2(c.ask * 100), putCost: r2(p.ask * 100),
      callBE: r2(740 + c.ask), putBE: r2(740 - p.ask),
      i735: r2(EX.spy - 735), m735: mid(EX.c735), m745: mid(EX.c745),
      gapC: r2(c.ask - c.bid), midC: mid(c), gapP: r2(EX.p770.ask - EX.p770.bid), midP: mid(EX.p770),
      daily16: r2(c.iv * 100 / 16), daily16usd: r2(EX.spy * c.iv / 16),
      tDaily16: r2(EX.tsla.iv * 100 / 16), tDaily16usd: r2(EX.tsla.px * EX.tsla.iv / 16),
      spyPremPct: r2(mid(c) / EX.spy * 100), tslaPremPct: r2(mid(EX.tsla) / EX.tsla.px * 100),
      putSellerMax: r2((740 - p.bid) * 100)
    };
    N.t735 = r2(N.m735 - N.i735);
    N.gapCusd = r2(N.gapC * 100); N.gapCpct = r2(N.gapC / N.midC * 100);
    N.gapPusd = r2(N.gapP * 100); N.gapPpct = r2(N.gapP / N.midP * 100);
    N.decay = EX.byExp.map(function (e) { var mm = mid(e); return { exp: e.exp, days: e.days, mid: mm, theta: e.theta, pct: r2(-e.theta / mm * 100) }; });
    N.cvxStop1 = r2(EX.cvx.entry - EX.cvx.atr); N.cvxTarget15 = r2(EX.cvx.entry + 1.5 * EX.cvx.atr); N.cvxPaid = r2(EX.cvx.est * 1.03);
    return N;
  }

  var SRC = [
    ['OIC: Options Basics', 'https://www.optionseducation.org/optionsoverview/options-basics', 'calls, puts, strike, expiry, premium per share, 100 shares a contract, a holder can lose only the premium'],
    ['OIC: Options Pricing', 'https://prd-web.optionseducation.org/optionsoverview/options-pricing', 'in the money, intrinsic value, time value, volatility raises premiums'],
    ['OIC: Long Call', 'https://www.optionseducation.org/strategies/all-strategies/long-call', 'breakeven = strike + premium; time hurts, higher implied volatility helps'],
    ['OIC: Long Put', 'https://www.optionseducation.org/strategies/all-strategies/long-put', 'breakeven = strike \u2212 premium; the loss is the price paid'],
    ['OIC: April Office Hours FAQs (time decay)', 'https://www.optionseducation.org/news/april-office-hours-faqs-options-strategy-time-decay-and-market-mechanics', 'decay steepens near expiry; short-dated at-the-money options are hit hardest'],
    ['OIC: Volatility & the Greeks', 'https://www.optionseducation.org/advancedconcepts/volatility-the-greeks', 'implied volatility is how much the market expects the price to move'],
    ['OIC: Understanding the Rule of 16', 'https://www.optionseducation.org/news/understanding-the-rule-of-16-in-plain-terms', 'implied volatility divided by 16 is a rough average daily move'],
    ['OIC: General Information FAQ', 'https://www.optionseducation.org/referencelibrary/faq/general-information', 'liquidity, tight bid-ask spreads, open interest'],
    ['OIC: Weighing the Trade-Offs of Buying and Selling Options', 'https://www.optionseducation.org/news/september-2026-webinar-key-takeaways', 'the spread matters in percentage terms; orders can go between the bid and the ask'],
    ['OIC: Naked Call', 'https://www.optionseducation.org/strategies/all-strategies/naked-call-uncovered-call-short-call', 'the maximum loss is unlimited'],
    ['OIC: Naked Put', 'https://www.optionseducation.org/strategies/all-strategies/naked-put-uncovered-put-short-put', 'the loss is limited but very substantial; assignment risk'],
    ['OCC: Key Information Document, equity option short put', 'https://www.theocc.com/getcontentasset/c13c2795-3532-40f5-ab1b-01dd484befd9/dfc3d011-8f63-43f6-9ed8-4b444333a1d0/eo-short-put.pdf', 'a put writer can lose the strike less zero'],
    ['OCC: Characteristics and Risks of Standardized Options', 'https://www.theocc.com/company-information/documents-and-archives/options-disclosure-document', 'the official risk booklet every options account gets']
  ];

  // Small pictures. Colours come from the page's CSS variables; text uses currentColor.
  var ACC = 'var(--accent, #5b52f0)', GRN = 'var(--green, #0e7a55)', RED = 'var(--red, #d64545)', MUT = '#9aa0c0';
  function svg(w, h, body, label) { return '<svg class="ob-pic" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + label + '" xmlns="http://www.w3.org/2000/svg" font-family="Inter, system-ui, sans-serif" font-size="12">' + body + '</svg>'; }
  function t(x, y, s, o) { o = o || {}; return '<text x="' + x + '" y="' + y + '" fill="' + (o.fill || 'currentColor') + '" text-anchor="' + (o.a || 'middle') + '"' + (o.b ? ' font-weight="700"' : '') + '>' + s + '</text>'; }
  function pics(N) {
    var P = {};
    // 1: which side gains
    P[1] = svg(320, 90, '<line x1="20" y1="45" x2="300" y2="45" stroke="' + MUT + '" stroke-width="2"/><line x1="160" y1="30" x2="160" y2="60" stroke="' + ACC + '" stroke-width="3"/>'
      + t(160, 22, 'Strike $740', { b: 1 }) + t(160, 78, 'SPY was $740.23')
      + '<path d="M175 45 L285 45" stroke="' + GRN + '" stroke-width="5" marker-end="url(#a1)"/><path d="M145 45 L35 45" stroke="' + RED + '" stroke-width="5" marker-end="url(#a2)"/>'
      + '<defs><marker id="a1" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="' + GRN + '"/></marker><marker id="a2" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="' + RED + '"/></marker></defs>'
      + t(250, 36, 'call gains', { fill: GRN, b: 1 }) + t(70, 36, 'put gains', { fill: RED, b: 1 }), 'A call gains as SPY rises above the strike; a put gains as it falls below');
    // 2: intrinsic vs time value
    var sc = 14, iw = N.i735 * sc, tw = N.t735 * sc, w5 = N.m745 * sc;
    P[2] = svg(320, 96, t(4, 16, '$735 call (in the money)', { a: 'start', b: 1 })
      + '<rect x="4" y="22" width="' + iw + '" height="20" rx="4" fill="' + GRN + '"/><rect x="' + (4 + iw) + '" y="22" width="' + tw + '" height="20" rx="4" fill="' + ACC + '" opacity=".55"/>'
      + t(4 + iw + tw + 6, 37, m(N.m735), { a: 'start', b: 1 })
      + t(4, 64, '$745 call (out of the money)', { a: 'start', b: 1 })
      + '<rect x="4" y="70" width="' + w5 + '" height="20" rx="4" fill="' + ACC + '" opacity=".55"/>' + t(4 + w5 + 6, 85, m(N.m745), { a: 'start', b: 1 }),
      'Green is intrinsic value, light purple is time value');
    // 3: payoff at expiry of the $740 call
    var x = function (px) { return 20 + (px - 720) * 7; }, y = function (pl) { return 70 - pl / 25; };
    P[3] = svg(320, 130, '<line x1="20" y1="' + y(0) + '" x2="300" y2="' + y(0) + '" stroke="' + MUT + '"/>'
      + '<polyline fill="none" stroke="' + ACC + '" stroke-width="3" points="' + x(720) + ',' + y(-N.callCost) + ' ' + x(740) + ',' + y(-N.callCost) + ' ' + x(760) + ',' + y((760 - 740) * 100 - N.callCost) + '"/>'
      + '<circle cx="' + x(N.callBE) + '" cy="' + y(0) + '" r="4" fill="' + GRN + '"/>'
      + t(x(N.callBE), y(0) - 8, 'breakeven ' + m(N.callBE), { fill: GRN, b: 1 }) + t(x(721), y(-N.callCost) - 8, 'most you lose: ' + usd(N.callCost), { a: 'start', fill: RED, b: 1 })
      + t(x(720), 126, '$720', { a: 'start' }) + t(x(740), 126, '$740') + t(x(760), 126, '$760', { a: 'end' }),
      'Profit or loss at expiry for one $740 call bought at $9.13');
    // 4: same call, three expiries
    var bw = 26;
    P[4] = svg(320, 134, N.decay.map(function (d, i) {
      var h = d.mid * 8, xx = 30 + i * 100;
      return '<rect x="' + xx + '" y="' + (100 - h) + '" width="' + bw * 2 + '" height="' + h + '" rx="5" fill="' + ACC + '" opacity="' + (0.4 + i * 0.25) + '"/>'
        + t(xx + bw, 95 - h, m(d.mid), { b: 1 }) + t(xx + bw, 115, d.days + ' days') + t(xx + bw, 129, '\u2212' + p1(d.pct) + ' a day', { fill: RED });
    }).join(''), 'The same $740 call costs less with fewer days left, and loses a bigger share of its value each day');
    // 5: premium as a share of the stock price
    P[5] = svg(320, 80, t(4, 16, 'SPY $740 call, implied volatility ' + p1(EX.c740.iv * 100), { a: 'start', b: 1 })
      + '<rect x="4" y="22" width="' + N.spyPremPct * 60 + '" height="16" rx="4" fill="' + ACC + '"/>' + t(10 + N.spyPremPct * 60, 35, p1(N.spyPremPct) + ' of the price', { a: 'start' })
      + t(4, 58, 'TSLA $395 call, implied volatility ' + p1(EX.tsla.iv * 100), { a: 'start', b: 1 })
      + '<rect x="4" y="62" width="' + N.tslaPremPct * 60 + '" height="16" rx="4" fill="' + RED + '" opacity=".8"/>' + t(10 + N.tslaPremPct * 60, 75, p1(N.tslaPremPct) + ' of the price', { a: 'start' }),
      'The higher the implied volatility, the more the option costs as a share of the stock price');
    // 6: bid, mid, ask
    var row = function (yy, lbl, o, gap, pct) {
      return t(4, yy - 10, lbl, { a: 'start', b: 1 }) + '<line x1="40" y1="' + yy + '" x2="280" y2="' + yy + '" stroke="' + MUT + '"/>'
        + '<rect x="' + (160 - pct * 18) + '" y="' + (yy - 6) + '" width="' + pct * 36 + '" height="12" rx="3" fill="' + RED + '" opacity=".35"/>'
        + '<circle cx="' + (160 - pct * 18) + '" cy="' + yy + '" r="4" fill="' + GRN + '"/><circle cx="' + (160 + pct * 18) + '" cy="' + yy + '" r="4" fill="' + RED + '"/>'
        + t(160 - pct * 18, yy + 18, 'bid ' + m(o.bid), { a: 'end' }) + t(160 + pct * 18, yy + 18, 'ask ' + m(o.ask), { a: 'start' }) + t(300, yy + 4, p1(pct), { a: 'end', b: 1, fill: RED });
    };
    P[6] = svg(320, 130, row(30, '$740 call, Jan 15', EX.c740, N.gapC, N.gapCpct) + row(92, '$770 put, Jan 15', EX.p770, N.gapP, N.gapPpct), 'The gap between bid and ask, as a share of the middle price');
    // 7: the CVX play on the stock price
    var cv = EX.cvx, yy = function (px) { return 112 - (px - 200) * 7.2; };
    P[7] = svg(320, 124, '<line x1="120" y1="' + yy(200) + '" x2="120" y2="' + yy(215) + '" stroke="' + MUT + '" stroke-width="2"/>'
      + [['Target', cv.target, GRN, 0], ['Strike', cv.strike, ACC, -6], ['Entry', cv.entry, 'currentColor', 9], ['Stop', cv.stop, RED, 0]].map(function (q) {
        return '<line x1="110" y1="' + yy(q[1]) + '" x2="130" y2="' + yy(q[1]) + '" stroke="' + q[2] + '" stroke-width="3"/>' + t(104, yy(q[1]) + 4 + q[3], q[0], { a: 'end', b: 1, fill: q[2] }) + t(138, yy(q[1]) + 4 + q[3], m(q[1]), { a: 'start' });
      }).join('') + t(230, yy(210.5), '+1.5 ATR', { fill: GRN }) + t(230, yy(204.5), '\u22121 ATR', { fill: RED }), 'The CVX play: stop, entry, strike and target on the stock price');
    return P;
  }

  // The lessons. Each: one idea, plain words, a picture or worked example, a quick check.
  function lessons() {
    var N = numbers(), P = pics(N), c = EX.c740, cv = EX.cvx;
    var past = function (s) { return '<div class="ln-today ob-past"><b>Past example (' + EX.snap + ' snapshot, prices from the ' + EX.priced + ' close):</b> ' + s + '</div>'; };
    return [
      { id: 1, title: 'Calls and puts', sub: 'A right, not a promise',
        body: '<p>An option is a contract. A <span class="ln-term">call</span> gives its owner the right to <b>buy</b> 100 shares at a set price, until a set date. A <span class="ln-term">put</span> gives the right to <b>sell</b> 100 shares at a set price, until a set date. The owner never has to use the right.</p>'
          + '<p>So a call gains when the stock rises, and a put gains when it falls.</p>' + P[1]
          + past('SPY closed at ' + m(EX.spy) + '. A $740 SPY call expiring ' + EX.exp + ' was the right to buy 100 shares of SPY at $740 until then. The $740 put was the right to sell 100 shares at $740.'),
        quiz: { q: 'You think SPY will fall. Which one gains if you are right?', opts: ['A call', 'A put'], a: 1, why: 'A put is the right to sell at the strike, so it gains as the price falls below it.' } },
      { id: 2, title: 'Strike and expiry', sub: 'The price it is built around, and the day it ends',
        body: '<p>The <span class="ln-term">strike</span> is the price in the contract. The <span class="ln-term">expiry</span> is the last day the right exists.</p>'
          + '<ul><li>A call is <span class="ln-term">in the money</span> when the stock is above the strike; a put when it is below. Near the strike is <span class="ln-term">at the money</span>.</li>'
          + '<li><span class="ln-term">Intrinsic value</span> is what the option would be worth if used right now. Only in-the-money options have it.</li>'
          + '<li><span class="ln-term">Time value</span> is everything you pay above that: the price of the chance that it gets better before expiry.</li></ul>' + P[2]
          + past('With SPY at ' + m(EX.spy) + ', the $735 call cost about ' + m(N.m735) + ' (the middle of its bid and ask): ' + m(N.i735) + ' of intrinsic value (' + m(EX.spy) + ' \u2212 $735) plus ' + m(N.t735) + ' of time value. The $745 call cost about ' + m(N.m745) + ', and all of it was time value, because SPY was below $745.'),
        quiz: { q: 'SPY is at $740.23. Is the $745 call in the money?', opts: ['Yes', 'No'], a: 1, why: 'A call is in the money only when the stock is above the strike. $740.23 is below $745, so all of its price is time value.' } },
      { id: 3, title: 'Premium and the most you can lose', sub: 'What you pay, and where you break even',
        body: '<p>The <span class="ln-term">premium</span> is the option\u2019s price, quoted per share. One contract covers 100 shares, so multiply by 100.</p>'
          + '<p>When you <b>buy</b> an option, the most you can lose is the premium you paid. At expiry, a call breaks even at <b>strike + premium</b> and a put at <b>strike \u2212 premium</b>.</p>' + P[3]
          + past('Buying one $740 SPY call at the ask of ' + m(c.ask) + ' cost ' + usd(N.callCost) + '. That ' + usd(N.callCost) + ' was the most it could lose. To break even at expiry, SPY needed to be above ' + m(N.callBE) + ' on ' + EX.exp + '. The $740 put at ' + m(EX.p740.ask) + ' cost ' + usd(N.putCost) + ' and broke even below ' + m(N.putBE) + '.')
          + '<div class="ob-warn"><b>Selling options is a different risk, and this site does not teach it.</b> The seller collects the premium and takes on the duty to buy or sell the shares if the owner uses the right, which can happen before expiry. Selling a call without owning the shares has no limit on the loss: the OIC says \u201cthe maximum loss is unlimited.\u201d Selling a put can lose almost the whole strike: on the $740 SPY put above, if SPY went to zero the seller would owe up to about ' + usd(N.putSellerMax) + ' per contract after the ' + usd(EX.p740.bid * 100) + ' collected. Every play on this site is a bought call or put.</div>',
        quiz: { q: 'You buy one call at $9.13. What is the most you can lose?', opts: ['$9.13', '$913', 'No limit'], a: 1, why: 'The premium is per share and one contract covers 100 shares: $9.13 \u00d7 100 = $913. A buyer cannot lose more than that.' } },
      { id: 4, title: 'Why time costs you', sub: 'Time value melts, faster near the end',
        body: '<p>Time value shrinks every day, even when the stock does not move. Traders call that daily loss <span class="ln-term">theta</span>. It is not steady: the decay gets steeper as expiry gets close, and it hits short-dated, at-the-money options hardest.</p>' + P[4]
          + past('The same $740 SPY call cost about ' + N.decay.map(function (d) { return m(d.mid) + ' with ' + d.days + ' days left'; }).join(', ') + '. The site\u2019s estimate of what one more day would cost (theta) was ' + N.decay.map(function (d) { return m(-d.theta); }).join(', ') + ' a share. As a share of the price, that is ' + N.decay.map(function (d) { return p1(d.pct); }).join(', ') + ' a day: the shortest one lost a share of its value more than three times as fast as the longest.'),
        quiz: { q: 'Which $740 call lost the biggest share of its value per day?', opts: ['6 days left', '14 days left', '21 days left'], a: 0, why: 'About ' + p1(N.decay[0].pct) + ' a day with 6 days left, against ' + p1(N.decay[2].pct) + ' with 21 days left. Decay speeds up near expiry.' } },
      { id: 5, title: 'Implied volatility', sub: 'The size of move an option\u2019s price expects',
        body: '<p><span class="ln-term">Implied volatility</span> (IV) is the size of move the market expects, worked backwards from the option\u2019s price. It says how big, not which way. Higher IV means a higher premium.</p>'
          + '<p>A rough rule, the <b>Rule of 16</b>: IV divided by 16 is about the average daily move it implies.</p>' + P[5]
          + past('The $740 SPY call\u2019s IV was ' + p1(c.iv * 100) + '. Divided by 16 that is about ' + N.daily16.toFixed(2) + '% a day, or about ' + m(N.daily16usd) + ' on SPY. TSLA\u2019s $395 call had an IV of ' + p1(EX.tsla.iv * 100) + ', about ' + N.tDaily16.toFixed(2) + '% a day. That is the main reason the TSLA call cost ' + p1(N.tslaPremPct) + ' of TSLA\u2019s price while the SPY call cost ' + p1(N.spyPremPct) + '.')
          + '<p>IV can drop fast after a big event like earnings. A bought option can then lose value even when the stock moves the way you hoped.</p>',
        quiz: { q: 'SPY\u2019s IV is 11.8%. About how much does that say SPY moves on an average day?', opts: ['0.07%', '0.7%', '7%'], a: 1, why: '11.8 \u00f7 16 is about 0.74%.' } },
      { id: 6, title: 'The bid-ask gap', sub: 'A cost you pay the moment you trade',
        body: '<p>The <span class="ln-term">bid</span> is the highest price someone will pay right now; the <span class="ln-term">ask</span> is the lowest price someone will sell for. Buy at the ask and sell at the bid, and you lose the gap straight away.</p>'
          + '<p>Look at the gap as a share of the price, not only in dollars. Busy options with a lot of <span class="ln-term">open interest</span> (contracts still open) usually have tight gaps. You can also place an order between the bid and the ask.</p>' + P[6]
          + past('The $740 SPY call was ' + m(c.bid) + ' bid, ' + m(c.ask) + ' ask: a ' + m(N.gapC) + ' gap, ' + usd(N.gapCusd) + ' per contract, ' + p1(N.gapCpct) + ' of the middle price. It had ' + c.oi.toLocaleString('en-US') + ' contracts open. The $770 put was ' + m(EX.p770.bid) + ' bid, ' + m(EX.p770.ask) + ' ask: a ' + m(N.gapP) + ' gap, ' + usd(N.gapPusd) + ' per contract, ' + p1(N.gapPpct) + ', with ' + EX.p770.oi + ' open.'),
        quiz: { q: 'You buy the $740 call at $9.13 and sell it right away at the $8.90 bid. What did that cost per contract?', opts: ['$0.23', '$23', '$230'], a: 1, why: 'The gap is $0.23 a share, times 100 shares: $23.' } },
      { id: 7, title: 'Reading a paper play', sub: 'The CVX call, line by line',
        body: '<p>Every play on the <a href="open-plays.html">Open plays</a> page has the same lines. Here is the CVX call from the paper record.</p>' + P[7]
          + '<ol class="ob-lines">'
          + '<li><b>Signal:</b> on ' + cv.signalDay + ' CVX closed at ' + m(cv.signalClose) + ' with all four chart checks leaning up, so the rule calls a <b>call</b>.</li>'
          + '<li><b>Entry:</b> the play goes in at the next open, ' + cv.entryDay + ', at ' + m(cv.entry) + '. That is the <b>stock</b> price.</li>'
          + '<li><b>Strike:</b> ' + m(cv.strike) + ', a listed strike next to the price (at the money).</li>'
          + '<li><b>Stop:</b> ' + m(cv.stop) + ' = entry \u2212 one ATR (' + m(cv.atr) + ', CVX\u2019s average daily range). The stop is on the stock, not the option.</li>'
          + '<li><b>Target:</b> ' + m(cv.target) + ' = entry + 1.5 ATR.</li>'
          + '<li><b>Time limit:</b> out within 5 sessions, so ' + cv.lastDay + ' at the latest.</li>'
          + '<li><b>Option price:</b> an <b>estimate</b>, not a quote: about ' + m(cv.est) + ' a share using the ' + p1(cv.iv * 100) + ' implied volatility, an expiry 14 days out (' + cv.expiry + '), plus a 3% cost: ' + m(cv.paid) + ', or ' + usd(cv.paid * 100) + ' for one contract.</li>'
          + '<li><b>What it could do:</b> at the target the estimate is about +' + usd(cv.ifTarget) + '; at the stop about \u2212' + usd(-cv.ifStop) + '. The <a href="open-plays.html">What if?</a> panel on each play shows any price and day.</li></ol>'
          + '<p class="ob-note">These numbers were taken while the play was still running. It ended on Dec 29, 2026 at its target, +$334 on paper; the <a href="play-lessons.html">Play lessons</a> page explains how, and real results can differ from these estimates. The rules have no proven edge; the plays are paper practice only.</p>',
        quiz: { q: 'The CVX play\u2019s stop at $202.26 is measured on what?', opts: ['CVX\u2019s stock price', 'The option\u2019s price'], a: 0, why: 'The stop and target are on the stock price: entry $206.79 minus one ATR of $4.53.' } }
    ];
  }

  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function html() {
    var L = lessons();
    return L.map(function (l) {
      return '<section class="card ln-lesson mb-16 ob-lesson" id="o' + l.id + '" data-n="' + l.id + '"><h2>' + l.id + ' \u00b7 ' + esc(l.title) + '</h2><div class="tk-sub">' + esc(l.sub) + '</div>' + l.body + '<div class="ln-quiz" data-oquiz="' + l.id + '"></div></section>';
    }).join('') + '<section class="card ln-lesson mb-16" id="sources"><h2>Sources</h2><p>Each definition and rule above was checked against these pages from the Options Industry Council (OIC) and the Options Clearing Corporation (OCC), the industry\u2019s education group and clearing house. The worked numbers are past examples from this site\u2019s own delayed snapshot.</p><ul class="ob-src">'
      + SRC.map(function (s) { return '<li><a href="' + esc(s[1]) + '" target="_blank" rel="noopener">' + esc(s[0]) + '</a>: ' + esc(s[2]) + '</li>'; }).join('') + '</ul></section>';
  }

  function toc(done) { return lessons().map(function (l) { return '<a href="#o' + l.id + '" class="' + (done[l.id] ? 'done' : '') + '">' + l.id + '. ' + esc(l.title) + '</a>'; }).join('') + '<a href="#sources">Sources</a><a href="path.html" style="color:var(--accent);">\u2190 Your path</a>'; }

  // Wire the quick checks. store: { get(), set(obj) } so tests can run without a browser.
  function wire(root, store, onChange) {
    var L = lessons(), done = store.get();
    L.forEach(function (l) {
      var e = root.querySelector('[data-oquiz="' + l.id + '"]'); if (!e) return; var q = l.quiz;
      e.innerHTML = '<b>Quick check:</b> ' + esc(q.q) + '<div>' + q.opts.map(function (o, i) { return '<button data-i="' + i + '">' + esc(o) + '</button>'; }).join('') + '</div><div class="ln-ans"></div>';
      Array.prototype.forEach.call(e.querySelectorAll('button'), function (b) {
        b.onclick = function () {
          var i = +b.dataset.i, right = i === q.a; b.classList.add(right ? 'right' : 'wrong');
          e.querySelector('.ln-ans').innerHTML = (right ? '<span class="tk-up">Right.</span> ' : '<span class="tk-down">Not quite.</span> The answer is ' + esc(q.opts[q.a]) + '. ') + esc(q.why);
          if (right) { done[l.id] = 1; store.set(done); if (onChange) onChange(done); }
        };
      });
    });
  }

  var TITLES = lessons().map(function (l) { return l.title; });
  var api = { EX: EX, SRC: SRC, numbers: numbers, lessons: lessons, html: html, toc: toc, wire: wire, TITLES: TITLES, KEY: 'ob_done' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.OptionsBasics = api;
})();
