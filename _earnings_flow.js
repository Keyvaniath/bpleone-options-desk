/* Earnings week flow: option activity into each upcoming report on the earnings scanner.

   Reads the chains _options_fetch.py just fetched (the 30-name basket plus up to 8 names
   reporting soon) and the scanner's list (data/iv-crush.json), and writes
   data/snap/earnings-flow.json: for each reporting name, the call and put premium traded
   today in the contracts that live through the report (first expiry after it, out to
   about three weeks), and the biggest contracts whose volume is above open interest.

   Same rules as the Options Flow page (summarize() in _options_snapshot.js):
   $ = volume x mid x 100, unusual = volume above open interest with at least 100 contracts
   and $50K premium, contracts more than 10% in the money left out. A daily total from
   ~15-min delayed chains, not a trade tape: it cannot tell a buyer from a seller.

   Usage: node _earnings_flow.js CHAINS.json IV_CRUSH.json OUT.json
*/
const fs = require('fs');
const { summarize, nyDay, dte } = require('./_options_snapshot.js');

const WINDOW_DAYS = 21;   // contracts expiring up to this many days after the first post-report expiry
const TOP_ROWS = 6;       // unusual contracts kept per name
const LEAN = 0.15;        // same bar as the Options Flow page's call/put lean

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }

// The first expiry that lives through the report: the scanner's straddle expiry when it has one,
// else the report date (after-close reports move the next day, so a same-day expiry misses it).
function windowStart(row) {
  if (row.expiry) return row.expiry;
  if (row.timing === 'amc') {
    const d = new Date(row.date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  return row.date;
}

function leanOf(net) { return net == null ? null : (net > LEAN ? 'calls' : (net < -LEAN ? 'puts' : 'mixed')); }

function buildName(row, chain, nowMs) {
  const base = { sym: row.sym, date: row.date, timing: row.timing || null, impliedPct: row.impliedPct == null ? null : row.impliedPct, read: row.read || null };
  if (!chain || !(chain.spot > 0) || !Array.isArray(chain.contracts) || !chain.contracts.length) return Object.assign(base, { status: 'no-chain' });
  const start = windowStart(row);
  const startDte = dte(start, nowMs);
  const inWin = chain.contracts.filter(c => c.exp && c.exp >= start && dte(c.exp, nowMs) <= startDte + WINDOW_DAYS);
  const all = summarize(row.sym, chain.spot, chain.contracts, nowMs);
  if (!inWin.length) return Object.assign(base, { status: 'no-window', spot: chain.spot, window: { from: start, days: WINDOW_DAYS } });
  const s = summarize(row.sym, chain.spot, inWin, nowMs);
  const f = s.flow, tot = f.callDollar + f.putDollar;
  const allTot = all.flow.callDollar + all.flow.putDollar;
  return Object.assign(base, {
    status: 'ok',
    spot: chain.spot,
    inBasket: !chain.earningsOnly,
    window: { from: start, to: inWin.reduce((m, c) => c.exp > m ? c.exp : m, start), days: WINDOW_DAYS },
    callDollar: f.callDollar, putDollar: f.putDollar, totalDollar: tot,
    netDollarPct: f.netDollarPct, lean: tot > 0 ? leanOf(f.netDollarPct) : null,
    shareOfDay: allTot > 0 ? Math.round(tot / allTot * 100) : null,   // % of the name's whole-chain premium today
    callVol: f.callVol, putVol: f.putVol, unusual: f.unusual,
    unusualRows: s.unusualRows.slice(0, TOP_ROWS).map(u => ({ t: u.t, k: u.k, exp: u.exp, vol: u.vol, oi: u.oi, prem: u.prem, mid: u.mid, otm: u.otm, iv: u.iv }))
  });
}

function build(chainsFile, crush, nowMs) {
  const chains = (chainsFile && Array.isArray(chainsFile.chains)) ? chainsFile.chains : [];
  const bySym = new Map(chains.map(c => [c.sym, c]));
  const today = nyDay(nowMs);
  const rows = ((crush && crush.rows) || []).filter(r => r && r.sym && r.date && r.date >= today);
  const names = rows.map(r => buildName(r, bySym.get(r.sym), nowMs));
  names.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (b.totalDollar || 0) - (a.totalDollar || 0)));
  return {
    ok: true,
    updatedAt: nowMs,
    day: today,
    chainsAt: (chainsFile && chainsFile.fetchedAt) || null,
    scannerAt: (crush && crush.fetchedAt) || null,
    windowDays: WINDOW_DAYS,
    names,
    note: 'Premium traded today in contracts that expire after each report (first expiry after it, out to ' + WINDOW_DAYS + ' days). $ = volume x mid x 100 from free ~15-min delayed chains (Yahoo, open interest from Nasdaq). Unusual = volume above open interest, 100+ contracts, $50K+ premium. A daily total, not a trade tape: it cannot tell whether a buyer or a seller started each trade.'
  };
}

function main() {
  const [chainsPath, crushPath, outPath] = process.argv.slice(2);
  if (!chainsPath || !crushPath || !outPath) { console.log('usage: node _earnings_flow.js CHAINS.json IV_CRUSH.json OUT.json'); return; }
  const out = build(readJson(chainsPath), readJson(crushPath), Date.now());
  const ok = out.names.filter(n => n.status === 'ok').length;
  fs.writeFileSync(outPath, JSON.stringify(out).replace(/},{"sym"/g, '},\n{"sym"') + '\n');
  console.log('[earnings-flow] ' + out.names.length + ' reporting names, ' + ok + ' with chains -> ' + outPath);
}

module.exports = { build, buildName, windowStart, leanOf, WINDOW_DAYS, TOP_ROWS };
if (require.main === module) { try { main(); } catch (e) { console.log('[earnings-flow] failed: ' + (e && e.message)); } }
