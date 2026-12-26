#!/usr/bin/env node
/* ===========================================================================
   Options snapshot publisher (flow desk, 2026-12-15)

   WHY: the worker's free options chain (CBOE delayed JSON) has returned
   nothing since ~2026-11-19 (cdn.cboe.com now answers with a Cloudflare
   block), so every options-chain feature on the desk went dark. This script
   runs inside the 15-minute snapshot chain (GitHub Actions), pulls the chain
   for a basket of liquid names, and publishes SMALL derived JSON to /data/snap/
   that the pages read first (same CDN-offload pattern as quotes.json).

   SOURCES, in order: CBOE delayed JSON (one request per name, has greeks),
   then Yahoo's public options endpoint (cookie + crumb, no key, no account).
   Both are ~15-min delayed. No paid feed, no secret.

   HONESTY: everything is computed from the chain itself. What a delayed chain
   CANNOT show is never shown: no sweeps, no blocks, no dark-pool prints, no
   buy/sell side. "Unusual" = today's volume above open interest. GEX uses the
   usual dealer convention (long calls / short puts) and is an estimate.
   If no name returns data, nothing is written (the pages then fall back to
   the worker and say the feed is down).

   Usage: node _options_snapshot.js [outDir=data/snap] [--from chains.json] [--chain-dir DIR] [--dry]
   =========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const BASKET = ['SPY', 'QQQ', 'IWM', 'NVDA', 'TSLA', 'AAPL', 'META', 'AMZN', 'AMD', 'MSFT', 'GOOGL', 'PLTR', 'COIN', 'NFLX', 'AVGO',
  'MU', 'VST', 'BE', 'ASML', 'SMCI', 'MSTR', 'HOOD', 'SOFI', 'ORCL', 'TSM', 'ARM', 'INTC', 'JPM', 'UBER', 'BABA',
    'DIA', 'SMH', 'CRM', 'BAC', 'GS', 'XOM', 'CVX', 'UNH', 'LLY', 'COST', 'WMT', 'HD', 'DIS', 'BA'];
const RATE = 0.04;              // risk-free rate for Black-Scholes greeks (estimate)
const MAX_DTE = 60;             // expiries used for analytics
const UNUSUAL_MIN_VOL = 100;
const UNUSUAL_MIN_PREM = 50000; // $ premium at mid
const UNUSUAL_MAX_ROWS = 100;
const UNUSUAL_PER_NAME = 15;
const UNUSUAL_TOP_DETAIL = 8;    // per-name rows kept in detail[sym].unusualTop    // keep the list from being all SPY/QQQ
const ITM_MAX = 0.10;           // contracts >10% in the money are left out of flow (stock-replacement / stale-IV noise)
// Cleaner lean (12/15): the same $-flow without contracts expiring today and without contracts more than 1% in the
// money. Same-day and in-the-money trades are mostly hedges, closes and stock replacement, and they can swamp the
// lean (SPY on 12/15 read -85% with them). netDollarPct/dir stay as they were; the flow grade keeps grading those.
const CORE_ITM = 0.01;
const GEX_BAND = 0.25;          // strikes within +-25% of spot count toward GEX
function ivOk(iv) { return iv > 0.01 && iv < 3; }  // Yahoo's IV for deep ITM / stale quotes can be junk
const GEX_STRIKES = 41;         // strikes kept around spot for the chart
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// ---------- pure helpers (exported for _test_options_snapshot.js) ----------
function num(x) { const n = Number(x); return Number.isFinite(n) ? n : null; }

function parseOcc(occ) {
  const m = String(occ || '').match(/(\d{6})([CP])(\d{8})$/);
  if (!m) return null;
  return {
    exp: '20' + m[1].slice(0, 2) + '-' + m[1].slice(2, 4) + '-' + m[1].slice(4, 6),
    type: m[2],
    strike: parseInt(m[3], 10) / 1000
  };
}

// Expiry close = 16:00 New York. Good enough: EST (UTC-5) Nov-Mar, EDT (UTC-4) otherwise.
function expiryMs(exp) {
  const [y, mo, d] = exp.split('-').map(Number);
  const dst = mo > 3 && mo < 11;  // coarse; a 1h error is irrelevant for T in years
  return Date.UTC(y, mo - 1, d, dst ? 20 : 21, 0, 0);
}
function yearsTo(exp, nowMs) {
  return Math.max((expiryMs(exp) - nowMs) / (365 * 864e5), 1 / (365 * 24)); // floor 1 hour
}
function dte(exp, nowMs) { // calendar days from today's New York date to the expiry date
  return Math.max(0, Math.round((Date.parse(exp + 'T00:00:00Z') - Date.parse(nyDay(nowMs) + 'T00:00:00Z')) / 864e5));
}

function normPdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
function normCdf(x) { // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
function d1(S, K, T, iv) { return (Math.log(S / K) + (RATE + 0.5 * iv * iv) * T) / (iv * Math.sqrt(T)); }
function bsGamma(S, K, T, iv) {
  if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return 0;
  return normPdf(d1(S, K, T, iv)) / (S * iv * Math.sqrt(T));
}
// dDelta/dVol (same for calls and puts) and dDelta/dt per calendar day (q = 0; same for calls and puts up to r).
function bsVanna(S, K, T, iv) {
  if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return 0;
  const a = d1(S, K, T, iv), b = a - iv * Math.sqrt(T);
  return -normPdf(a) * b / iv;
}
function bsCharm(S, K, T, iv) {
  if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return 0;
  const a = d1(S, K, T, iv), b = a - iv * Math.sqrt(T);
  return -normPdf(a) * (2 * RATE * T - b * iv * Math.sqrt(T)) / (2 * T * iv * Math.sqrt(T)) / 365;
}
// Theta per calendar day (q = 0).
function bsTheta(type, S, K, T, iv) {
  if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return null;
  const a = d1(S, K, T, iv), b = a - iv * Math.sqrt(T);
  const decay = -S * normPdf(a) * iv / (2 * Math.sqrt(T));
  const carry = RATE * K * Math.exp(-RATE * T);
  return (type === 'C' ? decay - carry * normCdf(b) : decay + carry * normCdf(-b)) / 365;
}
// 12/22 audit: Yahoo's IV disagreed between the call and the put at the same strike (SPY 727 Dec 23: call 8.9%,
// put 12.7%) and deep in-the-money calls came back with no IV or 50%+, because Yahoo prices them off a stock quote
// that is not the one the option quotes were made at. Fix: per expiry, read the stock price the option quotes
// themselves imply (put-call parity on the strikes nearest the money), then solve each strike's IV from the mid of
// its out-of-the-money side and give the call and the put that same IV. The greeks then use that implied price.
function bsPrice(type, S, K, T, iv) {
  const a = d1(S, K, T, iv), b = a - iv * Math.sqrt(T), df = Math.exp(-RATE * T);
  return type === 'C' ? S * normCdf(a) - K * df * normCdf(b) : K * df * normCdf(-b) - S * normCdf(-a);
}
function solveIV(type, S, K, T, price) {
  if (!(S > 0 && K > 0 && T > 0 && price > 0)) return null;
  let lo = 0.005, hi = 4;
  const plo = bsPrice(type, S, K, T, lo), phi = bsPrice(type, S, K, T, hi);
  if (!(price > plo + 1e-6 && price < phi)) return null;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (bsPrice(type, S, K, T, m) > price) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
function twoSided(c) { return c && c.bid > 0 && c.ask >= c.bid; }
function impliedSpot(list, spot, T) {
  const byK = new Map();
  for (const c of list) { if (!twoSided(c)) continue; const e = byK.get(c.strike) || {}; e[c.type] = c; byK.set(c.strike, e); }
  const ks = [...byK.keys()].filter(k => byK.get(k).C && byK.get(k).P && Math.abs(k / spot - 1) <= 0.05)
    .sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot)).slice(0, 5);
  if (!ks.length) return null;
  const df = Math.exp(-RATE * T);
  const est = ks.map(k => { const e = byK.get(k); return (k * df + (mid(e.C) - mid(e.P))); }).sort((a, b) => a - b);
  const sx = est[Math.floor(est.length / 2)];
  return Math.abs(sx / spot - 1) <= 0.03 ? sx : null;   // a wild answer means bad quotes: keep the stock quote
}
// Rewrites c.iv in place (keeps Yahoo's as c.ivQuoted) and sets c.sx, the stock price the expiry's quotes imply.
// CBOE chains already come with consistent IVs and deltas, so they are left as they are.
function fixIVs(r, nowMs) {
  if (!r || r.source === 'cboe' || !(r.spot > 0) || !Array.isArray(r.contracts)) return r;
  const byExp = new Map();
  for (const c of r.contracts) { if (!c.exp || !(c.strike > 0)) continue; if (!byExp.has(c.exp)) byExp.set(c.exp, []); byExp.get(c.exp).push(c); }
  let fixed = 0;
  for (const [exp, list] of byExp) {
    if (expiryMs(exp) <= nowMs) continue;
    const T = yearsTo(exp, nowMs);
    const sx = impliedSpot(list, r.spot, T);
    if (!sx) continue;
    const byK = new Map();
    for (const c of list) { const e = byK.get(c.strike) || {}; e[c.type] = c; byK.set(c.strike, e); }
    const solved = [];   // [strike, iv]
    for (const [k, e] of byK) {
      const otm = k >= sx ? 'C' : 'P', itm = otm === 'C' ? 'P' : 'C';
      let iv = null;
      for (const t of [otm, itm]) {
        const c = e[t]; if (!twoSided(c)) continue;
        const m = mid(c); const intrinsic = t === 'C' ? Math.max(0, sx - k * Math.exp(-RATE * T)) : Math.max(0, k * Math.exp(-RATE * T) - sx);
        if (!(m > intrinsic + 0.005)) continue;
        // a spread wider than the price itself says nothing about IV
        if (c.ask - c.bid > Math.max(m, 0.10)) continue;
        iv = solveIV(t, sx, k, T, m);
        if (iv != null && ivOk(iv)) break; else iv = null;
      }
      for (const t of ['C', 'P']) {
        const c = e[t]; if (!c) continue;
        c.sx = sx;
        if (iv != null) { if (c.ivQuoted === undefined) c.ivQuoted = c.iv; c.iv = iv; c.delta = null; fixed++; }
      }
      if (iv != null) solved.push([k, iv]); else e.open = true;
    }
    // Strikes with no usable price on either side (deep in the money with a worthless out-of-the-money twin) take the
    // IV of the nearest solved strike on the same side of the money, instead of Yahoo's junk number.
    for (const [k, e] of byK) {
      if (!e.open) continue;
      const side = k >= sx;
      let best = null;
      for (const [k2, v] of solved) if ((k2 >= sx) === side && (best === null || Math.abs(k2 - k) < Math.abs(best[0] - k))) best = [k2, v];
      for (const t of ['C', 'P']) {
        const c = e[t]; if (!c) continue;
        if (c.ivQuoted === undefined) c.ivQuoted = c.iv;
        c.iv = best ? best[1] : (ivOk(c.iv) ? c.iv : null); c.delta = null;
      }
    }
  }
  r.ivFixed = fixed;
  return r;
}
function bsDelta(type, S, K, T, iv) {
  if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return null;
  const n = normCdf(d1(S, K, T, iv));
  return type === 'C' ? n : n - 1;
}

// Dealer gamma exposure in $ per 1% move: calls +, puts - (standard convention).
function gexAt(contracts, S, nowMs) {
  let tot = 0;
  for (const c of contracts) {
    if (!(c.oi > 0) || !ivOk(c.iv)) continue;
    const g = bsGamma(S, c.strike, yearsTo(c.exp, nowMs), c.iv);
    tot += (c.type === 'C' ? 1 : -1) * g * c.oi * 100 * S * S * 0.01;
  }
  return tot;
}

// Spot level where total GEX changes sign, searched on a +-12% grid; nearest to spot wins.
function gammaFlip(contracts, spot, nowMs) {
  const pts = [];
  for (let i = -24; i <= 24; i++) { const s = spot * (1 + i * 0.005); pts.push([s, gexAt(contracts, s, nowMs)]); }
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const [s0, g0] = pts[i - 1], [s1, g1] = pts[i];
    if (g0 === 0 || (g0 < 0) !== (g1 < 0)) {
      const x = g1 === g0 ? s0 : s0 + (0 - g0) * (s1 - s0) / (g1 - g0);
      if (best === null || Math.abs(x - spot) < Math.abs(best - spot)) best = x;
    }
  }
  return best;
}

// What holders of these contracts would be owed per share-unit at expiry if the stock closed at s (x100 for dollars).
function payAt(contracts, s) {
  let pay = 0;
  for (const c of contracts) { const oi = c.oi || 0; if (oi) pay += oi * (c.type === 'C' ? Math.max(0, s - c.strike) : Math.max(0, c.strike - s)); }
  return pay;
}
// The two grid points either side of the flip level: [price, dealer gamma] below and above.
function flipBracket(contracts, spot, nowMs) {
  const f = gammaFlip(contracts, spot, nowMs);
  if (f == null) return null;
  const step = spot * 0.005, i = Math.floor((f - spot * (1 - 24 * 0.005)) / step);
  const s0 = spot * (1 + (i - 24) * 0.005), s1 = s0 + step;
  return { below: [round(s0, 2), Math.round(gexAt(contracts, s0, nowMs))], above: [round(s1, 2), Math.round(gexAt(contracts, s1, nowMs))] };
}

// Strike that minimises the total in-the-money value paid to holders at expiry.
function maxPain(contracts) {
  const strikes = [...new Set(contracts.map(c => c.strike))].sort((a, b) => a - b);
  if (!strikes.length) return null;
  let best = null, bestPay = Infinity;
  for (const s of strikes) {
    let pay = 0;
    for (const c of contracts) {
      const oi = c.oi || 0; if (!oi) continue;
      pay += oi * (c.type === 'C' ? Math.max(0, s - c.strike) : Math.max(0, c.strike - s));
    }
    if (pay < bestPay) { bestPay = pay; best = s; }
  }
  return bestPay > 0 ? best : null;
}

function mid(c) {
  if (c.bid != null && c.ask != null && c.ask > 0 && c.ask >= c.bid) return (c.bid + c.ask) / 2;
  return c.last != null && c.last > 0 ? c.last : null;
}

function round(n, d) { if (n == null || !Number.isFinite(n)) return null; const f = Math.pow(10, d); return Math.round(n * f) / f; }

// Summarise one name's chain. `contracts` = [{type:'C'|'P', strike, exp, bid, ask, last, iv, oi, volume, delta?, gamma?}]
function summarize(sym, spot, contracts, nowMs) {
  const live = contracts.filter(c => c.exp && dte(c.exp, nowMs) >= 0 && expiryMs(c.exp) > nowMs - 6 * 3600e3);
  let callVol = 0, putVol = 0, callOI = 0, putOI = 0, callDol = 0, putDol = 0, unusual = 0, coreCall = 0, corePut = 0;
  const unusualRows = [];
  const itm = (c) => spot > 0 ? (c.type === 'C' ? (spot - c.strike) / spot : (c.strike - spot) / spot) : 0;
  for (const c of live) {
    if (itm(c) > ITM_MAX) continue;
    const v = c.volume || 0, oi = c.oi || 0, m = mid(c) || 0;
    const dol = v * m * 100;
    if (c.type === 'C') { callVol += v; callOI += oi; callDol += dol; } else { putVol += v; putOI += oi; putDol += dol; }
    if (dte(c.exp, nowMs) > 0 && itm(c) <= CORE_ITM) { if (c.type === 'C') coreCall += dol; else corePut += dol; }
    if (v > oi && v >= UNUSUAL_MIN_VOL) {
      unusual++;
      if (dol >= UNUSUAL_MIN_PREM) {
        const T = yearsTo(c.exp, nowMs);
        const delta = c.delta != null ? c.delta : (ivOk(c.iv) ? bsDelta(c.type, c.sx > 0 ? c.sx : spot, c.strike, T, c.iv) : null);
        unusualRows.push({
          sym, t: c.type, k: c.strike, exp: c.exp, dte: dte(c.exp, nowMs),
          vol: v, oi, volOi: oi > 0 ? round(v / oi, 1) : null,
          mid: round(m, 2), prem: Math.round(dol), iv: round(c.iv, 3),
          delta: round(delta, 2),
          otm: spot > 0 ? round((c.type === 'C' ? (c.strike - spot) : (spot - c.strike)) / spot * 100, 1) : null
        });
      }
    }
  }
  const tot = callDol + putDol;
  const net = tot > 0 ? (callDol - putDol) / tot : 0;
  const coreTot = coreCall + corePut;
  const coreNet = coreTot > 0 ? (coreCall - corePut) / coreTot : null;

  // analytics on expiries within MAX_DTE
  const near = live.filter(c => dte(c.exp, nowMs) <= MAX_DTE);
  const exps = [...new Set(near.map(c => c.exp))].sort();
  function atmStrike(list) {
    let k = null; for (const c of list) if (k === null || Math.abs(c.strike - spot) < Math.abs(k - spot)) k = c.strike; return k;
  }
  // 12/22 audit: some names list a few contracts on an expiry before it is fully open (META had Dec 23 calls with no
  // puts), which left the expected move blank. The front is the first expiry more than 12 hours out whose
  // nearest-the-money strike has both a call and a put price.
  function hasStraddle(e) {
    const fl = near.filter(c => c.exp === e); const k = atmStrike(fl);
    const call = fl.find(c => c.type === 'C' && c.strike === k), put = fl.find(c => c.type === 'P' && c.strike === k);
    return !!(call && put && mid(call) != null && mid(put) != null);
  }
  const later = exps.filter(e => expiryMs(e) - nowMs > 12 * 3600e3);
  const front = later.find(hasStraddle) || later[0] || exps[0] || null;
  let expMove = null, frontIV = null, maxPainFront = null;
  const work = {};   // 12/22: the exact inputs behind each headline number, so the page can show the working
  if (front && spot > 0) {
    const fl = near.filter(c => c.exp === front);
    const k = atmStrike(fl);
    const call = fl.find(c => c.type === 'C' && c.strike === k), put = fl.find(c => c.type === 'P' && c.strike === k);
    const cm = call && mid(call), pm = put && mid(put);
    if (cm != null && pm != null) expMove = cm + pm;
    const ivs = [call && call.iv, put && put.iv].filter(x => x > 0);
    if (ivs.length) frontIV = ivs.reduce((a, b) => a + b, 0) / ivs.length;
    maxPainFront = maxPain(fl);
    work.expMove = { front, k, callMid: round(cm, 4), putMid: round(pm, 4), callBid: call ? call.bid : null, callAsk: call ? call.ask : null, putBid: put ? put.bid : null, putAsk: put ? put.ask : null };
    work.frontIV = { k, callIV: call ? round(call.iv, 4) : null, putIV: put ? round(put.iv, 4) : null };
    if (maxPainFront != null) work.maxPain = { front, strike: maxPainFront, owedAtMaxPain: Math.round(payAt(fl, maxPainFront) * 100), atmStrike: k, owedAtAtm: Math.round(payAt(fl, k) * 100), contracts: fl.filter(c => c.oi > 0).length };
  }
  // ~30-day ATM IV
  let iv30 = null;
  if (exps.length && spot > 0) {
    const e30 = exps.reduce((b, e) => (b === null || Math.abs(dte(e, nowMs) - 30) < Math.abs(dte(b, nowMs) - 30)) ? e : b, null);
    const l = near.filter(c => c.exp === e30); const k = atmStrike(l);
    let ivs = l.filter(c => c.strike === k && c.iv > 0.01).map(c => c.iv);
    if (!ivs.length) {
      // The at-the-money strike can come back with no usable IV (Yahoo sometimes sends ~0): use the nearest
      // call and put within 5% of spot that do have one.
      ['C', 'P'].forEach(t => {
        const c = l.filter(x => x.type === t && x.iv > 0.01 && Math.abs(x.strike - spot) / spot <= 0.05)
          .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))[0];
        if (c) ivs.push(c.iv);
      });
    }
    if (ivs.length) iv30 = ivs.reduce((a, b) => a + b, 0) / ivs.length;
    if (ivs.length) work.iv30 = { exp: e30, dte: dte(e30, nowMs), k, ivs: ivs.map(x => round(x, 4)) };
  }

  // GEX by strike (current spot), walls, flip
  const gexSet = near.filter(c => expiryMs(c.exp) > nowMs && c.oi > 0 && ivOk(c.iv) && Math.abs(c.strike - spot) <= GEX_BAND * spot);
  let gex = null;
  if (spot > 0) {
    const byK = new Map();   // strike -> [gamma $ per 1% move, vanna $ per 1 vol point, charm $ of delta per day]
    let total = 0, vTot = 0, cTot = 0;
    for (const c of gexSet) {
      const sgn = c.type === 'C' ? 1 : -1, T = yearsTo(c.exp, nowMs), n = c.oi * 100;
      const g = sgn * bsGamma(spot, c.strike, T, c.iv) * n * spot * spot * 0.01;
      const v = sgn * bsVanna(spot, c.strike, T, c.iv) * n * spot * 0.01;
      const ch = sgn * bsCharm(spot, c.strike, T, c.iv) * n * spot;
      const cur = byK.get(c.strike) || [0, 0, 0];
      cur[0] += g; cur[1] += v; cur[2] += ch; byK.set(c.strike, cur);
      total += g; vTot += v; cTot += ch;
    }
    const ks = [...byK.keys()].sort((a, b) => a - b);
    if (ks.length) {
      let callWall = null, putWall = null, cw = 0, pw = 0;
      for (const k of ks) { const g = byK.get(k)[0]; if (g > cw) { cw = g; callWall = k; } if (g < pw) { pw = g; putWall = k; } }
      let i0 = 0; for (let i = 0; i < ks.length; i++) if (Math.abs(ks[i] - spot) < Math.abs(ks[i0] - spot)) i0 = i;
      const lo = Math.max(0, i0 - Math.floor(GEX_STRIKES / 2)), hi = Math.min(ks.length, lo + GEX_STRIKES);
      gex = {
        total: Math.round(total), vanna: Math.round(vTot), charm: Math.round(cTot), callWall, putWall,
        flip: round(gammaFlip(gexSet, spot, nowMs), 2),
        flipWork: flipBracket(gexSet, spot, nowMs), contracts: gexSet.length, band: GEX_BAND,
        byStrike: ks.slice(lo, hi).map(k => [k].concat(byK.get(k).map(Math.round)))  // [strike, gamma, vanna, charm]
      };
    }
  }

  unusualRows.sort((a, b) => b.prem - a.prem);
  const unusualBig = unusualRows.length;   // 12/22: flagged AND $50K+ premium, the same rule as the list below it
  unusualRows.length = Math.min(unusualRows.length, UNUSUAL_PER_NAME);
  return {
    flow: {
      sym, callVol, putVol, callOI, putOI,
      pcVol: callVol > 0 ? round(putVol / callVol, 2) : null,
      callDollar: Math.round(callDol), putDollar: Math.round(putDol), totalDollar: Math.round(tot),
      netDollarPct: round(net, 3),
      dir: net > 0.15 ? 1 : (net < -0.15 ? -1 : 0),
      coreCallDollar: Math.round(coreCall), corePutDollar: Math.round(corePut),
      coreNetDollarPct: round(coreNet, 3),
      coreDir: coreNet == null ? null : (coreNet > 0.15 ? 1 : (coreNet < -0.15 ? -1 : 0)),
      unusual, unusualBig
    },
    detail: {
      sym, spot: round(spot, 2), front, frontDte: front ? dte(front, nowMs) : null,
      expMove: round(expMove, 2), expMovePct: expMove != null && spot > 0 ? round(expMove / spot * 100, 2) : null,
      frontIV: round(frontIV, 3), iv30: round(iv30, 3), maxPain: maxPainFront,
      pcOI: callOI > 0 ? round(putOI / callOI, 2) : null,
      gex, contracts: live.length,
      // 12/22: each name keeps its own biggest unusual contracts, so the desk-wide top-100 list can never leave a name
      // with a count above and "None today" below.
      unusualTop: unusualRows.slice(0, UNUSUAL_TOP_DETAIL),
      work: Object.assign(work, { pcOI: { callOI, putOI }, rule: { itmMax: ITM_MAX, unusualMinVol: UNUSUAL_MIN_VOL, unusualMinPrem: UNUSUAL_MIN_PREM, maxDte: MAX_DTE, rate: RATE } })
    },
    unusualRows
  };
}

function buildSnapshot(results, nowMs, prev) {
  const flows = [], detail = {}; let unusual = [];
  let aggCall = 0, aggPut = 0, aggUnusual = 0, aggCoreCall = 0, aggCorePut = 0;
  const sources = new Set();
  for (const r of results) {
    if (!r || !r.contracts || !r.contracts.length || !(r.spot > 0)) continue;
    const s = summarize(r.sym, r.spot, r.contracts, nowMs);
    if (!s.flow.totalDollar && !s.flow.callOI) continue;
    sources.add(r.source);
    flows.push(s.flow); detail[r.sym] = Object.assign({ source: r.source, oiSource: r.oiSource || r.source }, s.detail);
    aggCall += s.flow.callDollar; aggPut += s.flow.putDollar; aggUnusual += s.flow.unusual;
    aggCoreCall += s.flow.coreCallDollar; aggCorePut += s.flow.corePutDollar;
    unusual = unusual.concat(s.unusualRows);
  }
  if (!flows.length) return null;
  flows.sort((a, b) => b.totalDollar - a.totalDollar);
  unusual.sort((a, b) => b.prem - a.prem);
  unusual = unusual.slice(0, UNUSUAL_MAX_ROWS);
  // volume added since the previous snapshot (same trading day only)
  const prevMap = new Map();
  if (prev && prev.day === nyDay(nowMs) && Array.isArray(prev.unusualContracts)) {
    for (const u of prev.unusualContracts) prevMap.set(u.sym + u.t + u.k + u.exp, u.vol);
  }
  for (const u of unusual) { const p = prevMap.get(u.sym + u.t + u.k + u.exp); u.newVol = p == null ? null : Math.max(0, u.vol - p); }
  // Next-day follow-through: did yesterday's unusual contracts turn into open interest overnight?
  // The previous session's list is carried through today unchanged; today's OI comes from the chains just fetched.
  const today = nyDay(nowMs);
  let prevDay = null;
  if (prev && prev.day === today && prev.prevDay) prevDay = prev.prevDay;
  else if (prev && prev.day && prev.day !== today && Array.isArray(prev.unusualContracts)) {
    prevDay = { day: prev.day, rows: prev.unusualContracts.map(u => ({ sym: u.sym, t: u.t, k: u.k, exp: u.exp, vol: u.vol, oi: u.oi, prem: u.prem })) };
  }
  let followThrough = null;
  if (prevDay && Array.isArray(prevDay.rows)) {
    const oiNow = new Map();
    for (const r of results) {
      if (!r || !r.contracts) continue;
      for (const c of r.contracts) oiNow.set(r.sym + c.type + c.strike + c.exp, c.oi || 0);
    }
    const rows = [];
    for (const u of prevDay.rows) {
      if (expiryMs(u.exp) <= nowMs) continue;                 // expired since: nothing to read
      const now = oiNow.get(u.sym + u.t + u.k + u.exp);
      if (now == null || !(u.vol > 0)) continue;
      const change = now - u.oi;
      rows.push({ sym: u.sym, t: u.t, k: u.k, exp: u.exp, vol: u.vol, prem: u.prem, oiBefore: u.oi, oiNow: now, oiChange: change, kept: round(change / u.vol, 2) });
    }
    rows.sort((a, b) => b.prem - a.prem);
    followThrough = { fromDay: prevDay.day, rows: rows.slice(0, 60) };
  }
  const tot = aggCall + aggPut;
  const src = [...sources];
  return {
    ok: true,
    updatedAt: nowMs,
    day: nyDay(nowMs),
    provider: src.length === 1 ? (src[0] === 'cboe' ? 'CBOE' : 'Yahoo') : 'CBOE+Yahoo',
    via: 'snapshot',
    delayedMin: 15,
    basket: BASKET,
    symbols_with_data: flows.length,
    agg_call_dollar: aggCall,
    agg_put_dollar: aggPut,
    agg_net_dollar_pct: tot > 0 ? round((aggCall - aggPut) / tot, 3) : 0,
    agg_core_net_dollar_pct: aggCoreCall + aggCorePut > 0 ? round((aggCoreCall - aggCorePut) / (aggCoreCall + aggCorePut), 3) : null,
    agg_unusual: aggUnusual,
    flows,
    detail,
    unusualContracts: unusual,
    prevDay,
    oiFollowThrough: followThrough,
    note: 'Daily options activity from free ~15-min delayed chains (CBOE or Yahoo), published every ~15 min in market hours. $-flow = volume x mid x 100. Unusual = volume above open interest (open interest from Nasdaq where it has the contract, else the chain). Contracts more than 10% in the money are left out. Not a trade tape: no sweeps, blocks, dark-pool prints or buy/sell side. GEX is an estimate (dealers long calls, short puts).'
  };
}

// Per-name chain file for the Options Chain / IV Skew / Strike Chaser pages.
// Compact rows (one per line) keep the file and its git deltas small.
const CHAIN_BAND = 0.16;        // strikes within +-16% of spot (IV Skew interpolates out to 12%)
const CHAIN_COLS = ['t', 'k', 'exp', 'bid', 'ask', 'last', 'iv', 'oi', 'vol', 'delta', 'gamma', 'theta'];
const CHAIN_EVERY_MIN = 25;     // rewrite a name's chain file at most this often
function buildChainFile(r, nowMs) {
  const S = r && r.spot;
  if (!(S > 0) || !Array.isArray(r.contracts)) return null;
  const rows = [];
  for (const c of r.contracts) {
    if (!(c.strike > 0) || !c.exp || expiryMs(c.exp) <= nowMs) continue;
    if (Math.abs(c.strike / S - 1) > CHAIN_BAND) continue;
    const T = yearsTo(c.exp, nowMs), iv = ivOk(c.iv) ? c.iv : null, Sx = c.sx > 0 ? c.sx : S;
    rows.push([c.type, c.strike, c.exp, round(c.bid, 2), round(c.ask, 2), round(c.last, 2), round(iv, 4),
      c.oi || 0, c.volume || 0,
      iv ? round(bsDelta(c.type, Sx, c.strike, T, iv), 3) : null,
      iv ? round(bsGamma(Sx, c.strike, T, iv), 5) : null,
      iv ? round(bsTheta(c.type, Sx, c.strike, T, iv), 3) : null]);
  }
  if (!rows.length) return null;
  rows.sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : a[1] - b[1] || (a[0] < b[0] ? -1 : 1)));
  return {
    ok: true, sym: r.sym, spot: S, updatedAt: nowMs, day: nyDay(nowMs),
    provider: r.source === 'cboe' ? 'CBOE' : 'Yahoo', oiSource: r.oiSource || r.source, delayedMin: 15,
    note: 'Free ~15-min delayed chain, strikes within 16% of spot. IV is solved from each strike’s bid-ask midpoint at the stock price the option quotes imply, so a call and a put at one strike share one IV; greeks are Black-Scholes estimates from it (r = 4%).',
    cols: CHAIN_COLS, rows
  };
}
function chainFileText(f) {
  const head = JSON.stringify(Object.assign({}, f, { rows: [] })).replace(/"rows":\[\]\}$/, '"rows":[');
  return head + '\n' + f.rows.map(r => JSON.stringify(r)).join(',\n') + '\n]}\n';
}
function chainDue(prev, nowMs) {
  return !prev || !prev.updatedAt || prev.day !== nyDay(nowMs) || nowMs - prev.updatedAt >= CHAIN_EVERY_MIN * 6e4;
}

function nyDay(ms) {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

// Intraday "tide": cumulative call vs put premium at each snapshot of the day.
function updateTide(prevTide, snap) {
  const day = snap.day;
  const t = prevTide && prevTide.day === day && Array.isArray(prevTide.points) ? prevTide : { day, points: [] };
  const last = t.points[t.points.length - 1];
  const pt = [snap.updatedAt, snap.agg_call_dollar, snap.agg_put_dollar];
  if (!last || last[1] !== pt[1] || last[2] !== pt[2]) t.points.push(pt);
  if (t.points.length > 120) t.points = t.points.slice(-120);
  return { day, updatedAt: snap.updatedAt, note: 'Cumulative call and put premium ($) across the basket at each snapshot today. [time ms, call $, put $]', points: t.points };
}

// ---------- network ----------
async function fetchText(url, opts, ms) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms || 15000);
  try { const r = await fetch(url, Object.assign({ signal: ctrl.signal }, opts || {})); return r; }
  finally { clearTimeout(to); }
}

async function cboeChain(sym) {
  const r = await fetchText('https://cdn.cboe.com/api/global/delayed_quotes/options/' + sym + '.json', { headers: { 'User-Agent': UA, Accept: 'application/json' } }, 12000);
  if (!r.ok) throw new Error('cboe ' + r.status);
  const ct = r.headers.get('content-type') || '';
  if (ct.indexOf('json') < 0) throw new Error('cboe non-json');
  const j = await r.json();
  const d = j && j.data; const rows = d && Array.isArray(d.options) ? d.options : [];
  const spot = num(d && (d.current_price != null ? d.current_price : d.close));
  const contracts = [];
  for (const o of rows) {
    const p = parseOcc(o.option); if (!p) continue;
    contracts.push({ type: p.type, strike: p.strike, exp: p.exp, bid: num(o.bid), ask: num(o.ask), last: num(o.last_trade_price), iv: num(o.iv), oi: num(o.open_interest) || 0, volume: num(o.volume) || 0, delta: num(o.delta) });
  }
  if (!contracts.length || !(spot > 0)) throw new Error('cboe empty');
  return { sym, spot, contracts, source: 'cboe' };
}

let yahooSession = null;
async function yahooAuth() {
  if (yahooSession) return yahooSession;
  let cookie = '';
  for (const u of ['https://fc.yahoo.com/', 'https://finance.yahoo.com/']) {
    try {
      const r = await fetchText(u, { headers: { 'User-Agent': UA }, redirect: 'manual' }, 12000);
      const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
      cookie = sc.filter(Boolean).map(c => c.split(';')[0]).join('; ');
      if (cookie) break;
    } catch (e) { /* try next */ }
  }
  const r = await fetchText('https://query2.finance.yahoo.com/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: cookie } }, 12000);
  const crumb = (await r.text()).trim();
  if (!r.ok || !crumb || crumb.length > 40 || /[<{ ]/.test(crumb)) throw new Error('yahoo crumb ' + r.status);
  yahooSession = { cookie, crumb };
  return yahooSession;
}
async function yahooJson(sym, dateSec) {
  const s = await yahooAuth();
  const u = 'https://query2.finance.yahoo.com/v7/finance/options/' + encodeURIComponent(sym) + '?crumb=' + encodeURIComponent(s.crumb) + (dateSec ? '&date=' + dateSec : '');
  const r = await fetchText(u, { headers: { 'User-Agent': UA, Cookie: s.cookie } }, 15000);
  if (!r.ok) throw new Error('yahoo ' + r.status);
  const j = await r.json();
  const res = j && j.optionChain && j.optionChain.result && j.optionChain.result[0];
  if (!res) throw new Error('yahoo empty');
  return res;
}
function ymd(sec) { return new Date(sec * 1000).toISOString().slice(0, 10); }
async function yahooChain(sym, nowMs) {
  const first = await yahooJson(sym, null);
  const spot = num(first.quote && (first.quote.regularMarketPrice));
  const all = (first.expirationDates || []).filter(e => (e * 1000 - nowMs) / 864e5 <= MAX_DTE);
  const pick = all.slice(0, 10);
  // add the expiry nearest 30 days if it was cut
  const e30 = all.reduce((b, e) => (b === null || Math.abs((e * 1000 - nowMs) / 864e5 - 30) < Math.abs((b * 1000 - nowMs) / 864e5 - 30)) ? e : b, null);
  if (e30 && pick.indexOf(e30) < 0) pick.push(e30);
  const contracts = [];
  const add = (res) => {
    for (const blk of (res.options || [])) {
      for (const [arr, type] of [[blk.calls || [], 'C'], [blk.puts || [], 'P']]) {
        for (const o of arr) {
          const p = parseOcc(o.contractSymbol);
          contracts.push({ type, strike: num(o.strike), exp: p ? p.exp : ymd(o.expiration), bid: num(o.bid), ask: num(o.ask), last: num(o.lastPrice), iv: num(o.impliedVolatility), oi: num(o.openInterest) || 0, volume: num(o.volume) || 0 });
        }
      }
    }
  };
  const firstExp = first.options && first.options[0] && first.options[0].expirationDate;
  for (const e of pick) {
    if (e === firstExp) { add(first); continue; }
    try { add(await yahooJson(sym, e)); } catch (err) { /* skip one expiry */ }
    await new Promise(r => setTimeout(r, 150));
  }
  if (!contracts.length || !(spot > 0)) throw new Error('yahoo no contracts');
  return { sym, spot, contracts, source: 'yahoo' };
}

async function fetchAll(nowMs, log) {
  const out = [];
  let cboeDown = false;
  for (const sym of BASKET) {
    let r = null;
    if (!cboeDown) {
      try { r = await cboeChain(sym); } catch (e) { log('cboe ' + sym + ': ' + e.message); cboeDown = true; } // one failure -> skip CBOE for the rest
    }
    if (!r) { try { r = await yahooChain(sym, nowMs); } catch (e) { log('yahoo ' + sym + ': ' + e.message); } }
    if (r) { log(sym + ': ' + r.source + ' ' + r.contracts.length + ' contracts, spot ' + r.spot); out.push(r); }
  }
  return out;
}

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }

function basketOnly(results) {
  const set = new Set(BASKET);
  return (results || []).filter(r => r && set.has(r.sym) && !r.earningsOnly);
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const outDir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--from' && args[i - 1] !== '--chain-dir') || 'data/snap';
  const now = Date.now();
  const log = (m) => console.log('[options-snapshot] ' + m);
  // --from FILE: chains already fetched by _options_fetch.py (yfinance). Otherwise fetch here (CBOE, then Yahoo).
  const fromIdx = args.indexOf('--from');
  let results = null;
  if (fromIdx >= 0) {
    const f = readJson(args[fromIdx + 1]);
    results = f && Array.isArray(f.chains) ? f.chains : [];
    log('read ' + results.length + ' chains from ' + args[fromIdx + 1]);
  }
  if (!results || !results.length) results = await fetchAll(now, log);
  // Earnings-only names (added by _options_fetch.py for _earnings_flow.js) stay out of the basket snapshot.
  results = basketOnly(results);
  results.forEach(r => fixIVs(r, now));
  log('IVs re-solved from option prices: ' + results.reduce((a, r) => a + (r.ivFixed || 0), 0) + ' contracts');
  const flowFile = path.join(outDir, 'options-flow.json');
  const tideFile = path.join(outDir, 'options-tide.json');
  const snap = buildSnapshot(results, now, readJson(flowFile));
  if (!snap) { log('no name returned a chain - nothing written'); return; }
  const tide = updateTide(readJson(tideFile), snap);
  log('names ' + snap.symbols_with_data + ', call $' + snap.agg_call_dollar + ', put $' + snap.agg_put_dollar + ', unusual rows ' + snap.unusualContracts.length);
  if (dry) { console.log(JSON.stringify(snap).slice(0, 1500)); return; }
  fs.mkdirSync(outDir, { recursive: true });
  // one name per line keeps git deltas small
  fs.writeFileSync(flowFile, JSON.stringify(snap, null, 0).replace(/},{"sym"/g, '},\n{"sym"') + '\n');
  fs.writeFileSync(tideFile, JSON.stringify(tide) + '\n');
  log('wrote ' + flowFile + ' (' + fs.statSync(flowFile).size + ' bytes) and ' + tideFile);
  // --chain-dir DIR: the workflow writes these outside the repo and force-pushes them to the snap-data branch
  // (one commit, no history), so ~1 MB of chains every 15 minutes never piles up in main's history.
  const cdIdx = args.indexOf('--chain-dir');
  const chainDir = cdIdx >= 0 ? args[cdIdx + 1] : path.join(outDir, 'chain');
  fs.mkdirSync(chainDir, { recursive: true });
  let wrote = 0, bytes = 0;
  for (const r of results) {
    const f = path.join(chainDir, r.sym + '.json');
    if (!chainDue(readJson(f), now)) continue;
    const cf = buildChainFile(r, now);
    if (!cf) continue;
    const txt = chainFileText(cf);
    fs.writeFileSync(f, txt); wrote++; bytes += txt.length;
  }
  log('chain files written: ' + wrote + ' (' + bytes + ' bytes)');
}

module.exports = { fixIVs, solveIV, bsPrice, impliedSpot, BASKET, basketOnly, buildChainFile, chainFileText, chainDue, bsTheta, parseOcc, bsGamma, bsDelta, bsVanna, bsCharm, normCdf, gexAt, gammaFlip, maxPain, summarize, buildSnapshot, updateTide, nyDay, expiryMs, dte };
if (require.main === module) main().catch(e => { console.log('[options-snapshot] failed: ' + (e && e.message)); process.exitCode = 0; });
