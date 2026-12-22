// One plain call per name on Pick & Record (js/pick-plan.js): hold / enter / skip / out / none, premarket check.
global.PickOpen = require('./js/pick-open.js');
const P = require('./js/pick-plan.js');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const at = s => Date.parse(s);
const plan = {
  SPY: { rule: 'rsi2_pullback', stopAtr: 1, targetAtr: 1.5, maxHold: 3, dteCal: 7 },
  QQQ: { rule: 'macd_cross', stopAtr: null, targetAtr: null, maxHold: 1, dteCal: 7 }
};
const bars = [
  { d: '2026-12-17', o: 728, h: 731, l: 725, c: 729 },
  { d: '2026-12-18', o: 729, h: 730, l: 726, c: 727.39 },
  { d: '2026-12-21', o: 731.34, h: 733, l: 729, c: 731.48 }];

// 1. The real situation on Mon Dec 21 evening: the Dec 18 put is open, the Dec 21 put signal is not a new trade.
const real = {
  plan,
  picks: [{ day: '2026-12-18', sym: 'SPY', side: 'put', status: 'open', atr: 13.657796539778296, closeAtSignal: 727.39 }],
  latest: {
    SPY: { day: '2026-12-21', side: 'put', close: 731.48, atr: 13.11, strike: 731, expiry: '2026-12-29', estPremium: 5.95, entryDay: '2026-12-22', openPick: true },
    QQQ: { day: '2026-12-21', side: 'none', openPick: false }
  }
};
let r = P.plan(real, 'SPY', bars, {}, at('2026-12-22T01:30:00Z'));
t('evening: hold, not buy', r.kind === 'hold' && /^Nothing new to buy/.test(r.headline));
t('evening: names the next session as day 2 of 3', r.lines.some(l => /next session \(Tue, Dec 22\) is day 2 of 3/.test(l)));
t('evening: last day is the Wed Dec 23 close', r.lines.some(l => /Wed, Dec 23 close/.test(l)));
const stop = r.steps.find(s => s.k === 'Sell for a loss if'), win = r.steps.find(s => s.k === 'Sell for the win if');
t('evening: levels from the actual open, the put way round', /rises to 745\.00/.test(stop.v) && /falls to 710\.85/.test(win.v));
t('evening: the new signal is flagged as NOT a new trade', /NOT a new trade/.test(r.note || ''));
t('levels are said to be SPY, not the option', r.steps.some(s => /not the option/.test(s.v)));

// 2. Tue Dec 22 premarket, still holding.
r = P.plan(real, 'SPY', bars, { pm: { session: 'pre', ext: 740, extTs: at('2026-12-22T12:58:00Z') } }, at('2026-12-22T13:00:00Z'));
t('premarket while holding: today is day 2', r.kind === 'hold' && r.lines.some(l => /^Today is day 2 of 3/.test(l)));
t('premarket inside the levels changes nothing', r.lines.some(l => /Premarket 740\.00: between the stop and the target/.test(l)));
r = P.plan(real, 'SPY', bars, { pm: { session: 'pre', ext: 750, extTs: at('2026-12-22T12:58:00Z') } }, at('2026-12-22T13:00:00Z'));
t('premarket past the stop says sell at the open', r.lines.some(l => /already past the stop/.test(l)));

// 3. During the session, the live price crosses the stop.
r = P.plan(real, 'SPY', bars, { last: 746 }, at('2026-12-22T16:00:00Z'));
t('live price past the stop: out', r.kind === 'out' && /reached the stop \(745\)/.test(r.lines[0]));

// 4. After the last day: out.
r = P.plan(real, 'SPY', bars.concat([{ d: '2026-12-22', o: 731, h: 735, l: 725, c: 728 }, { d: '2026-12-23', o: 728, h: 732, l: 724, c: 727 }]), {}, at('2026-12-24T15:00:00Z'));
t('after the last day: out', r.kind === 'out' && /last day \(Wed, Dec 23\) has closed/.test(r.lines[0]));

// 5. QQQ: no setup.
r = P.plan(real, 'QQQ', bars, {}, at('2026-12-22T01:30:00Z'));
t('QQQ none', r.kind === 'none' && r.headline === 'No trade for QQQ');

// 6. An entry day: the Dec 21 put is the open pick, not started yet.
const fresh = JSON.parse(JSON.stringify(real));
fresh.picks = [{ day: '2026-12-21', sym: 'SPY', side: 'put', status: 'open', atr: 13.11, closeAtSignal: 731.48 }];
const pmAt = (px, ts) => ({ pm: { session: 'pre', ext: px, extTs: at(ts) } });
r = P.plan(fresh, 'SPY', bars, {}, at('2026-12-22T01:30:00Z'));
t('night before: buy at the Tue open, premarket read in the morning', r.kind === 'enter' && /Tue, Dec 22 open/.test(r.headline) && r.lines.some(l => /Premarket is read on Tue/.test(l)));
t('night before: contract, cost and most you can lose', r.steps[0].v.indexOf('SPY 731 put, expiring Tue, Dec 29') === 0 && /\$595 per contract/.test(r.steps.find(s => s.k === 'Cost').v) && /most you can lose/.test(r.steps.find(s => s.k === 'Cost').v));
t('buy at 9:30, not premarket', /9:30 AM ET/.test(r.steps.find(s => s.k === 'When to buy').v));
r = P.plan(fresh, 'SPY', bars, pmAt(733, '2026-12-22T12:59:00Z'), at('2026-12-22T13:00:00Z'));
t('premarket small gap: keep, levels from premarket', r.kind === 'enter' && r.pmCall.action === 'keep'
  && /746\.11/.test(r.steps.find(s => s.k === 'Sell for a loss if').v) && /713\.34/.test(r.steps.find(s => s.k === 'Sell for the win if').v));
r = P.plan(fresh, 'SPY', bars, pmAt(722, '2026-12-22T12:59:00Z'), at('2026-12-22T13:00:00Z'));
t('premarket big drop: skip', r.kind === 'skip' && /down 1\.3% \(0\.72 ATR\)/.test(r.lines[0]) && /already happened before the open/.test(r.lines[0]));
r = P.plan(fresh, 'SPY', bars, pmAt(741, '2026-12-22T12:59:00Z'), at('2026-12-22T13:00:00Z'));
t('premarket big rise against a put: skip', r.kind === 'skip' && /moved against the pick/.test(r.lines[0]));
r = P.plan(fresh, 'SPY', bars, pmAt(722, '2026-12-22T12:20:00Z'), at('2026-12-22T13:00:00Z'));
t('stale premarket: no call, levels from the close', r.kind === 'enter' && r.pmCall === null && r.lines.some(l => /more than 20 minutes old/.test(l))
  && /744\.59/.test(r.steps.find(s => s.k === 'Sell for a loss if').v));
r = P.plan(fresh, 'SPY', bars, {}, at('2026-12-22T14:35:00Z'));
t('just after the bell, no opening price yet: estimate', r.kind === 'enter' && r.lines.some(l => /opening price is not in yet/.test(l)));
r = P.plan(fresh, 'SPY', bars, { open: 732.5 }, at('2026-12-22T14:50:00Z'));
t('after the open: hold day 1 with levels from the real open', r.kind === 'hold' && /bought the SPY put at today/.test(r.headline)
  && r.lines.some(l => /Today is day 1 of 3/.test(l)) && /745\.61/.test(r.steps.find(s => s.k === 'Sell for a loss if').v));

r = P.plan(fresh, 'SPY', bars.concat([{ d: '2026-12-22', o: 732.5, h: 734, l: 727, c: 728 }]), {}, at('2026-12-23T00:30:00Z'));
t('entry-day evening: hold, the next session is day 2', r.kind === 'hold' && /^Nothing new to buy/.test(r.headline) && r.lines.some(l => /next session \(Wed, Dec 23\) is day 2 of 3/.test(l)));

r = P.plan(fresh, 'SPY', bars, {}, at('2026-12-22T01:30:00Z'));
t('a half day is called out', /Thu, Dec 24 close \(an early close, 1:00 PM ET\)/.test(r.steps.find(s => s.k === 'Last day to be out').v));
t('half day: after 1 PM ET is after the close', P.phase(at('2026-12-24T18:30:00Z')).phase === 'after');

// 8. Live sell signal while the market is open (real Dec 18 put: stop 745.00, target 710.85, last day Wed Dec 23).
const live = (last, ts, high, low) => ({ last, lastTs: at(ts), high, low });
r = P.plan(real, 'SPY', bars, live(735, '2026-12-22T16:00:00Z', 737, 730), at('2026-12-22T16:05:00Z'));
t('live: hold between the levels, with distances and price age', r.status.state === 'hold' && r.status.label === 'HOLD' && Math.round(r.status.toStop) === 10 && r.status.ageMin === 5);
r = P.plan(real, 'SPY', bars, live(740, '2026-12-22T17:00:00Z', 745.2, 730), at('2026-12-22T17:02:00Z'));
t('live: a stop touched earlier today stays a sell after the price comes back', r.status.state === 'sell_stop' && r.kind === 'out');
r = P.plan(real, 'SPY', bars, live(715, '2026-12-22T17:00:00Z', 736, 710.5), at('2026-12-22T17:02:00Z'));
t('live: target touched', r.status.state === 'sell_target' && /SELL NOW: target/.test(r.status.label));
r = P.plan(real, 'SPY', bars, live(746, '2026-12-22T17:00:00Z', 746, 709), at('2026-12-22T17:02:00Z'));
t('live: both touched counts as the stop, like the grader', r.status.state === 'sell_stop');
r = P.plan(real, 'SPY', bars, live(735, '2026-12-22T15:00:00Z', 737, 730), at('2026-12-22T15:45:00Z'));
t('live: a stale price never says hold', r.status.state === 'unknown');
r = P.plan(real, 'SPY', bars, {}, at('2026-12-22T15:45:00Z'));
t('live: no price at all never says hold', r.status.state === 'unknown');
r = P.plan(real, 'SPY', bars.concat([{ d: '2026-12-22', o: 731, h: 735, l: 725, c: 728 }]), live(729, '2026-12-23T15:00:00Z', 731, 727), at('2026-12-23T15:05:00Z'));
t('live: last day says sell today before the close', r.status.state === 'sell_today' && /before 4:00 PM ET/.test(r.status.label));
r = P.plan(real, 'SPY', bars, {}, at('2026-12-22T01:30:00Z'));
t('live: market closed', r.status.state === 'closed');
const qqqOpen = JSON.parse(JSON.stringify(real)); qqqOpen.picks = [{ day: '2026-12-21', sym: 'QQQ', side: 'call', status: 'open', atr: 17.13, closeAtSignal: 677.99 }];
r = P.plan(qqqOpen, 'QQQ', [], { open: 679, last: 681, lastTs: at('2026-12-22T16:00:00Z') }, at('2026-12-22T16:03:00Z'));
t('live: QQQ (no stop or target) sells by the close on its one day', r.status.state === 'sell_today');

// Private live feed: a stall of more than 90 seconds never says hold.
r = P.plan(real, 'SPY', bars, { last: 735, lastTs: at('2026-12-22T16:00:00Z'), high: 737, low: 730, realtime: true }, at('2026-12-22T16:01:00Z'));
t('live feed fresh: hold, age in seconds', r.status.state === 'hold' && r.status.ageSec === 60 && r.status.realtime === true);
r = P.plan(real, 'SPY', bars, { last: 735, lastTs: at('2026-12-22T16:00:00Z'), high: 737, low: 730, realtime: true }, at('2026-12-22T16:01:31Z'));
t('live feed stalled over 90 s: can\u2019t tell', r.status.state === 'unknown' && r.status.stale === true && /91 seconds/.test(r.status.say));
r = P.plan(real, 'SPY', bars, { last: 740, lastTs: at('2026-12-22T16:00:00Z'), high: 745.5, low: 730, realtime: true }, at('2026-12-22T16:05:00Z'));
t('a stop touched today still says sell even if the feed then stalls', r.status.state === 'sell_stop');

// 7. Helpers.
t('premarket only counts in premarket hours', P.pmQuote({ session: 'post', ext: 731, extTs: Date.now() }, Date.now()).ok === false);
t('0.5 ATR limit', P.PM_MAX_GAP_ATR === 0.5 && P.pmCheck('call', 100, 10, 104.9).action === 'keep' && P.pmCheck('call', 100, 10, 105.1).action === 'skip');
t('Christmas is not a session', P.isSession('2026-12-25') === false && P.nextSession('2026-12-24') === '2026-12-28');
t('expiry matches the grader', P.expiryFor('2026-12-21', { dteCal: 7 }) === '2026-12-28' && P.expiryFor('2026-12-22', { dteCal: 7 }) === '2026-12-29');
t('phase in ET', P.phase(at('2026-12-22T13:00:00Z')).phase === 'pre' && P.phase(at('2026-12-22T15:00:00Z')).phase === 'open'
  && P.phase(at('2026-12-22T22:00:00Z')).phase === 'after' && P.phase(at('2026-12-26T15:00:00Z')).phase === 'closed');

console.log('pick plan: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
