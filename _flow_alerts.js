/* Options flow alerts (flow desk, 12/15).
   Reads the options snapshot the chain just wrote (data/snap/options-flow.json) and picks out
   unusual contracts (volume above open interest) worth $1M+ in premium that were not alerted
   earlier the same day. Same-day expiries are left out: 0DTE index puts and calls clear $1M
   all day and would drown everything else.
   Writes the day's alert state to data/flow-alerts-state.json and, when there is something
   new, ONE digest note per run to OUT_MD (every new trade in one message, biggest first; nothing
   when there is nothing new). The workflow posts that note as an issue comment (GitHub emails it)
   only when the repo variable FLOW_ALERTS is "on".
   Usage: node _flow_alerts.js [snapshot=data/snap/options-flow.json] [state=data/flow-alerts-state.json] [out=/tmp/flow-alert.md]
   Not investment advice; no sweeps, blocks or buy/sell side (a daily chain can't tell). */
const fs = require('fs');

// Repo variable FLOW_ALERT_MIN (dollars) can raise the bar without a code change; $1M by default.
const MIN_PREM = Number(process.env.FLOW_ALERT_MIN) >= 1e5 ? Number(process.env.FLOW_ALERT_MIN) : 1e6;
const MAX_LINES = 40; // one digest per run; past 40 lines the rest is counted, not listed

function key(u) { return u.sym + ' ' + u.t + ' ' + u.k + ' ' + u.exp; }
function money(n) { return n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : '$' + Math.round(n / 1e3) + 'k'; }
function nyTime(ms) {
  return new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
}

// Returns { state, alerts } - alerts are the new qualifying rows, biggest premium first.
function pickAlerts(snap, prevState) {
  if (!snap || !snap.ok || !Array.isArray(snap.unusualContracts)) return { state: prevState || null, alerts: [] };
  const sameDay = prevState && prevState.day === snap.day;
  const seen = new Set(sameDay ? prevState.seen || [] : []);
  const alerts = snap.unusualContracts
    .filter(u => u.prem >= MIN_PREM && u.dte >= 1 && !seen.has(key(u)))
    .sort((a, b) => b.prem - a.prem);
  alerts.forEach(u => seen.add(key(u)));
  return { state: { day: snap.day, updatedAt: snap.updatedAt, seen: [...seen] }, alerts };
}

function formatAlert(snap, alerts) {
  if (!alerts.length) return '';
  const lines = alerts.slice(0, MAX_LINES).map(u => {
    const side = u.t === 'C' ? 'call' : 'put';
    const where = u.otm == null ? '' : u.otm >= 0 ? ', ' + u.otm.toFixed(1) + '% out of the money' : ', ' + (-u.otm).toFixed(1) + '% in the money';
    return '- **' + u.sym + ' ' + u.k + ' ' + side + '** exp ' + u.exp + ' (' + u.dte + 'd): ' + money(u.prem) + ' premium, '
      + Number(u.vol).toLocaleString('en-US') + ' contracts vs ' + Number(u.oi).toLocaleString('en-US') + ' open interest (' + u.volOi + 'x)' + where;
  });
  const more = alerts.length > MAX_LINES ? '\n\n…and ' + (alerts.length - MAX_LINES) + ' more on the Options Flow page.' : '';
  const sum = (t) => alerts.filter(u => u.t === t).reduce((a, u) => a + u.prem, 0);
  const n = alerts.length;
  return '**Flow digest: ' + n + ' new ' + money(MIN_PREM).replace('.00', '') + '+ unusual trade' + (n === 1 ? '' : 's') + '** · as of ' + nyTime(snap.updatedAt) + ' (~15 min delayed, ' + (snap.provider || 'free') + ' chain)\n\n'
    + 'Calls ' + money(sum('C')) + ' · puts ' + money(sum('P')) + ' in premium across these ' + n + '.\n\n'
    + lines.join('\n') + more
    + '\n\nUnusual = volume above open interest. A chain cannot tell buyers from sellers, so this is where money traded, not which way it bet. '
    + 'Details: https://options.bpleone.com/options-flow.html · Not investment advice.';
}

function main() {
  const [snapFile = 'data/snap/options-flow.json', stateFile = 'data/flow-alerts-state.json', outMd = '/tmp/flow-alert.md'] = process.argv.slice(2);
  const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const snap = read(snapFile);
  const { state, alerts } = pickAlerts(snap, read(stateFile));
  if (!state) { console.log('[flow-alerts] no snapshot'); return; }
  fs.writeFileSync(stateFile, JSON.stringify(state) + '\n');
  const md = formatAlert(snap, alerts);
  if (md) fs.writeFileSync(outMd, md + '\n'); else try { fs.unlinkSync(outMd); } catch (e) { /* none */ }
  console.log('[flow-alerts] ' + alerts.length + ' new $1M+ unusual contracts');
}

if (require.main === module) main();
module.exports = { pickAlerts, formatAlert, key, MIN_PREM };
