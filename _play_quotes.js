/* Real option quotes for the play card's paper plays (12/22).
   The paper record (_play_record.js) prices each play with Black-Scholes. This keeps, beside it, what the actual
   contract was quoted at in the free ~15-min delayed chain: the ask at the first snapshot from 10:00 AM ET on the entry
   day (Yahoo runs about 15 minutes behind, so that is roughly the 9:45 price, after the opening rush) (the contract the card would pick then), the latest bid while the play runs, and each day's last bid before the
   close. When the record marks a play done, the result uses the bid at the exit day's last snapshot. For a stop or a
   target hit during the day that is the closing bid, not the bid at the moment the level was hit; the page says so.
   Delayed quotes, not fills. Paper only.
   Usage: node _play_quotes.js data/snap/play-record.json CHAIN_DIR data/snap/play-quotes.json */
'use strict';
const fs = require('fs');
const path = require('path');
global.window = undefined;
const TP = require('./js/trade-plan.js');
const PP = require('./js/pick-plan.js');
globalThis.TradePlan = TP; globalThis.PickPlan = PP;
const C = require('./js/play-card.js');

const ENTRY_HM = 1000, CLOSE_HM = 1600;
const closeHm = d => (TP.HALF_DAYS && TP.HALF_DAYS.indexOf(d) >= 0 ? 1300 : CLOSE_HM);   // 1:00 PM ET on NYSE half days
function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
function keyOf(p) { return p.sym + '|' + p.signalDay; }

function expand(j) {
  if (!j || !j.ok || !Array.isArray(j.rows) || !Array.isArray(j.cols)) return null;
  const ix = {}; j.cols.forEach((c, i) => { ix[c] = i; });
  const contracts = j.rows.map(r => {
    const bid = r[ix.bid], ask = r[ix.ask];
    return { type: r[ix.t] === 'C' ? 'call' : 'put', strike: r[ix.k], expiration: r[ix.exp], bid, ask, mid: bid != null && ask > 0 && ask >= bid ? (bid + ask) / 2 : null, iv: r[ix.iv], oi: r[ix.oi] || 0, volume: r[ix.vol] || 0 };
  });
  const expirations = [...new Set(contracts.map(c => c.expiration))].sort();
  return { spot: j.spot, updatedAt: j.updatedAt, expirations, contracts };
}
function quoteOf(ch, side, strike, exp) {
  const c = ch && ch.contracts.find(x => x.type === side && x.strike === strike && x.expiration === exp);
  return c ? { bid: c.bid, ask: c.ask } : null;
}

// Pure step for the tests: prev quotes file + play record + { SYM: expanded chain } + now -> new quotes file.
function step(prev, rec, chains, nowMs) {
  const out = { updatedAt: nowMs, note: 'Free ~15-min delayed quotes for each play-card paper play: the ask at the first snapshot from 10:00 AM ET on the entry day (about the 9:45 price), the latest bid, and each day\u2019s last bid before the close. Not fills.', plays: {} };
  const old = (prev && prev.plays) || {};
  const t = PP.et(nowMs);
  const inHours = PP.isSession ? PP.isSession(t.date) : true;
  for (const p of (rec && rec.plays) || []) {
    const k = keyOf(p);
    const q = old[k] ? JSON.parse(JSON.stringify(old[k])) : { sym: p.sym, side: p.side, signalDay: p.signalDay };
    out.plays[k] = q;
    if (q.final) continue;
    const entryDay = p.entryDay || PP.nextSession(p.signalDay);
    const lastDay = PP.nthSession(entryDay, C.HOLD);
    const ch = chains[p.sym];
    const fresh = ch && ch.updatedAt && Math.abs(nowMs - ch.updatedAt) < 45 * 60e3;
    if (fresh && inHours && t.date >= entryDay && t.hm >= ENTRY_HM && t.hm <= closeHm(t.date) + 15) {
      if (!q.contract && t.date === entryDay && t.hm <= closeHm(t.date)) {
        const pc = C.pickContract(ch, p.side, ch.spot, lastDay, nowMs);
        if (pc.contract && pc.contract.ask > 0) {
          q.contract = { strike: pc.contract.strike, exp: pc.contract.exp };
          q.entryAsk = r2(pc.contract.ask); q.entryAt = ch.updatedAt; q.entrySpot = r2(ch.spot);
        } else if (!q.noContract) q.noContract = 'No contract liquid enough at ' + new Date(ch.updatedAt).toISOString();
      }
      if (q.contract) {
        const x = quoteOf(ch, p.side, q.contract.strike, q.contract.exp);
        if (x && x.bid > 0) {   // a 0 bid is a missing quote, not a worthless option
          q.last = { bid: r2(x.bid), ask: r2(x.ask), at: ch.updatedAt };
          const qd = PP.et(ch.updatedAt);
          if (qd.hm <= closeHm(qd.date)) { q.closes = q.closes || {}; q.closes[qd.date] = r2(x.bid); }
        }
      }
    }
    // Done in the record: settle on the exit day's last bid (once that day has passed its close).
    if (p.status === 'done' && q.contract && q.entryAsk > 0 && p.exitDay && q.closes && q.closes[p.exitDay] != null
        && (t.date > p.exitDay || t.hm > closeHm(t.date))) {
      const bid = q.closes[p.exitDay];
      q.final = { day: p.exitDay, bid, how: p.how, pct: r2((bid / q.entryAsk - 1) * 100), usd: Math.round((bid - q.entryAsk) * 100) };
    }
  }
  return out;
}

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
if (require.main === module) {
  const [recF, chainDir, outF] = process.argv.slice(2);
  const rec = readJson(recF);
  if (!rec || !Array.isArray(rec.plays)) { console.log('play-quotes: no play record'); process.exit(0); }
  const chains = {};
  [...new Set(rec.plays.map(p => p.sym))].forEach(s => { const e = expand(readJson(path.join(chainDir, s + '.json'))); if (e) chains[s] = e; });
  const prev = readJson(outF);
  const next = step(prev, rec, chains, Date.now());
  const a = JSON.stringify(prev && prev.plays), b = JSON.stringify(next.plays);
  if (a === b) { console.log('play-quotes: unchanged'); process.exit(0); }
  fs.writeFileSync(outF, JSON.stringify(next) + '\n');
  console.log('play-quotes: ' + Object.keys(next.plays).length + ' plays, ' + Object.values(next.plays).filter(q => q.contract).length + ' with a contract');
}
module.exports = { step, expand };
