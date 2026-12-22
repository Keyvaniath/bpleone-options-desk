// Trade planner math (js/trade-plan.js) against hand-worked cases and a real SPY chain snapshot (Dec 21 close).
const T = require('./js/trade-plan.js');
const fs = require('fs');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name); } };
const at = s => Date.parse(s);
const now = at('2026-12-22T02:00:00Z');   // Mon Dec 21, 9 PM ET

// Hand-worked: a bought call. $100 strike, $2.00 premium, 1 contract.
let e = T.evaluate({ type: 'call', strike: 100, premium: 2, contracts: 1, spot: 100, iv: 0.2, exp: '2026-12-28', evalMs: T.closeMs('2026-12-28'), nowMs: now });
t('call: cost and most you can lose are the premium', e.cost === 200 && e.maxLoss === 200);
t('call: break-even is strike plus premium', e.breakeven === 102 && e.bePct === 2);
t('call: at expiry, 105 makes $300 and 95 loses the $200', e.atExpiry(105) === 300 && e.atExpiry(95) === -200 && e.atExpiry(102) === 0);
t('call: valued on its expiry day equals the expiry payoff', e.atDate(105) === 300 && e.atDate(95) === -200);
// Hand-worked: two bought puts. $100 strike, $3.00 premium.
e = T.evaluate({ type: 'put', strike: 100, premium: 3, contracts: 2, spot: 100, iv: 0.2, exp: '2026-12-28', evalMs: T.closeMs('2026-12-28'), nowMs: now });
t('put: cost $600, break-even $97', e.cost === 600 && e.breakeven === 97 && e.bePct === -3);
t('put: at expiry 90 makes $1,400, 110 loses $600', e.atExpiry(90) === 1400 && e.atExpiry(110) === -600);
// Before expiry: worth more than the payoff (time value), and an IV drop lowers it.
const early = T.evaluate({ type: 'call', strike: 100, premium: 2, contracts: 1, spot: 100, iv: 0.3, exp: '2027-01-15', evalMs: now, nowMs: now });
const drop = T.evaluate({ type: 'call', strike: 100, premium: 2, contracts: 1, spot: 100, iv: 0.3, exp: '2027-01-15', evalMs: now, nowMs: now, ivDrop: 0.25 });
t('before expiry an at-the-money call keeps time value', early.atDate(100) > early.atExpiry(100));
t('an IV drop lowers the value before expiry', drop.atDate(100) < early.atDate(100));
t('Black-Scholes check: 3-month 20% at-the-money is about 3.99', Math.abs(T.bs(100, 100, 0.25, 0.2, true) - 3.9878) < 0.001 && Math.abs(T.bs(100, 100, 0.25, 0.2, false) - 3.9878) < 0.001);
t('implied chance past break-even: below 50% for an at-the-money buyer', early.chanceBE > 20 && early.chanceBE < 50);

// Dates: half day, holiday, same-day expiry.
t('Dec 24 closes at 1 PM ET', new Date(T.closeMs('2026-12-24')).toISOString() === '2026-12-24T18:00:00.000Z');
t('summer close is 4 PM EDT', new Date(T.closeMs('2027-07-01')).toISOString() === '2027-07-01T20:00:00.000Z');
t('trading days left skip Christmas and the weekend', T.sessionsLeft('2026-12-28', now) === 4 && T.sessionsLeft('2026-12-22', now) === 1);
t('a same-day expiry is gone after its close', T.stillOpen('2026-12-22', at('2026-12-22T20:30:00Z')) && !T.stillOpen('2026-12-22', at('2026-12-22T21:01:00Z')));
t('on the half day it is gone after 1 PM', !T.stillOpen('2026-12-24', at('2026-12-24T18:30:00Z')));
t('the check dates skip Christmas', JSON.stringify(T.sessionsUntil('2026-12-28', now)) === '["2026-12-22","2026-12-23","2026-12-24","2026-12-28"]');
const e0 = T.evaluate({ type: 'put', strike: 731, premium: 1.5, contracts: 1, spot: 731.48, iv: 0.15, exp: '2026-12-22', evalMs: T.closeMs('2026-12-22'), nowMs: at('2026-12-22T15:00:00Z') });
t('expiry-day contract: value at the close is the payoff', e0.atDate(725) === e0.atExpiry(725) && e0.atExpiry(725) === 450);

// Quotes: ask first, flagged fallbacks, nothing filled in silently.
const fake = { updatedAt: now, contracts: [
  { type: 'call', strike: 100, expiration: '2026-12-28', bid: 1.95, ask: 2.05, mid: 2.0, last: 2, iv: 0.2, oi: 500, volume: 50 },
  { type: 'call', strike: 101, expiration: '2026-12-28', bid: 1.5, ask: 0, mid: 1.5, last: 1.4, iv: 0.2, oi: 500, volume: 50 },
  { type: 'call', strike: 102, expiration: '2026-12-28', bid: 0, ask: 0, mid: null, last: 0, iv: 0, oi: 3, volume: 0 },
  { type: 'call', strike: 103, expiration: '2026-12-28', bid: 0.5, ask: 1.0, mid: 0.75, last: 0.7, iv: 0.2, oi: 500, volume: 50 }] };
let q = T.quoteFor(fake, '2026-12-28', 100, 'call', now);
t('uses the ask', q.price === 2.05 && q.basis === 'ask' && q.flags.length === 0);
q = T.quoteFor(fake, '2026-12-28', 101, 'call', now);
t('no ask: uses the mid and says so', q.price === 1.5 && q.basis === 'mid' && /mid/.test(q.flags[0]));
q = T.quoteFor(fake, '2026-12-28', 102, 'call', now);
t('no price at all: nothing estimated, flagged thin and no IV', q.price === null && q.flags.some(f => /Nothing is estimated/.test(f)) && q.flags.some(f => /Thin/.test(f)));
q = T.quoteFor(fake, '2026-12-28', 103, 'call', now);
t('wide spread flagged', q.flags.some(f => /Wide spread/.test(f)));
t('stale snapshot flagged during the session', T.quoteFor(fake, '2026-12-28', 100, 'call', at('2026-12-22T17:00:00Z')).flags.some(f => /minutes old/.test(f)));
t('an evaluation without a price is refused', T.evaluate({ type: 'call', strike: 100, premium: null, spot: 100 }) === null);

// Real SPY chain from the Dec 21 snapshot.
const raw = JSON.parse(fs.readFileSync(__dirname + '/data/test/chain-spy-1221.json', 'utf8'));
const ix = {}; raw.cols.forEach((c, i) => ix[c] = i);
const ch = { updatedAt: raw.updatedAt, spot: raw.spot, contracts: raw.rows.map(r => ({ type: r[ix.t] === 'C' ? 'call' : 'put', strike: r[ix.k], expiration: r[ix.exp], bid: r[ix.bid], ask: r[ix.ask], last: r[ix.last], mid: r[ix.bid] != null && r[ix.ask] > 0 ? (r[ix.bid] + r[ix.ask]) / 2 : r[ix.last], iv: r[ix.iv], oi: r[ix.oi], volume: r[ix.vol] })) };
ch.expirations = [...new Set(ch.contracts.map(c => c.expiration))].sort();
const rows = T.expiryRows(ch, ch.spot, 3, now, 70);
t('expiry table: today\u2019s expiry is too short for a 3-day hold', rows[0].exp === '2026-12-22' && rows[0].tradingDays === 1 && rows[0].fit === 'short');
const ex = rows.find(r => r.tradingDays === 3);
t('expiry table: an expiry with exactly the hold\u2019s trading days is "exact", not "short"', ex && ex.spare === 0 && ex.fit === 'exact');
t('exact label says it ends on the last day of the hold, not before', /last day of your 3-day hold/.test(T.fitWords(ex, 3)) && !/before/.test(T.fitWords(ex, 3)));
t('fewer trading days than the hold is still "short"', rows.filter(r => r.tradingDays < 3).every(r => r.fit === 'short'));
t('expiry table: Dec 24 is marked as a half day', rows.find(r => r.exp === '2026-12-24').halfDay === true);
t('expiry table: priced move grows with time', rows[rows.length - 1].movePct > rows[0].movePct);
q = T.quoteFor(ch, '2026-12-28', 731, 'put', now);
t('real SPY 731 put for Dec 28 has an ask', q && q.price > 0 && q.basis === 'ask');
e = T.evaluate({ type: 'put', strike: 731, premium: q.price, contracts: 1, spot: ch.spot, iv: q.iv, exp: '2026-12-28', evalMs: T.closeMs('2026-12-23'), nowMs: now });
t('real put: the target pays more than the stop', e.atDate(710.85) > 0 && e.atDate(745) < 0 && e.atDate(745) > -e.cost - 1);

console.log('trade plan: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
