/* SEC filing alerts (12/15/26).
   Watches EDGAR's free submissions feed (data.sec.gov) for the research coverage list and keeps the
   filings a covering analyst acts on: earnings and other 8-K material events, 10-Q/10-K, foreign 6-K/20-F,
   offerings and shelf registrations, proxies, and 13D/13G stakes. Form 4s, 144s and S-8s are skipped.
   Writes:
     data/sec-filings.json        last 30 days of kept filings, newest first, each with its EDGAR link
     data/sec-filings-state.json  accession numbers already seen
     <outMd> (optional)           a short message for the alert issue comment, only when something new
   First run only records what is already there. A name whose feed fails is listed in `missing`, never guessed.
   Usage: node _sec_alerts.js [outMd]      Unit tests: node _test_sec_alerts.js */
const fs = require('fs');

// Coverage list: edit here. ASML files as a foreign issuer (6-K / 20-F).
const COVERAGE = [
  { sym: 'VST', cik: 1692819 }, { sym: 'MU', cik: 723125 }, { sym: 'NVDA', cik: 1045810 },
  { sym: 'BE', cik: 1664703 }, { sym: 'GOOGL', cik: 1652044 }, { sym: 'ASML', cik: 937966 },
];
const OUT = 'data/sec-filings.json';
const STATE = 'data/sec-filings-state.json';
const KEEP_DAYS = 30;
const UA = 'Mozilla/5.0 (compatible; bpleone-options-desk/1.0)';

const ALERT_FORMS = new Set([
  '8-K', '8-K/A', '10-Q', '10-Q/A', '10-K', '10-K/A', '6-K', '6-K/A', '20-F', '20-F/A',
  'S-1', 'S-3', 'S-3ASR', '424B2', '424B3', '424B5', 'DEF 14A', 'DEFA14A',
  'SC 13D', 'SC 13D/A', 'SC 13G', 'SC 13G/A', 'SCHEDULE 13D', 'SCHEDULE 13D/A', 'SCHEDULE 13G', 'SCHEDULE 13G/A',
]);
const FORM_LABELS = {
  '8-K': 'Material event', '10-Q': 'Quarterly report', '10-K': 'Annual report', '6-K': 'Foreign issuer report',
  '20-F': 'Foreign annual report', 'S-1': 'Registration', 'S-3': 'Shelf registration', 'S-3ASR': 'Shelf registration',
  '424B2': 'Offering prospectus', '424B3': 'Offering prospectus', '424B5': 'Offering prospectus',
  'DEF 14A': 'Proxy statement', 'DEFA14A': 'Proxy material',
};
const ITEM_LABELS = {
  '1.01': 'Material agreement', '1.02': 'Agreement ended', '1.05': 'Cybersecurity incident',
  '2.01': 'Acquisition or sale of assets', '2.02': 'Earnings results', '2.03': 'New debt or obligation',
  '2.05': 'Exit or restructuring costs', '2.06': 'Impairment', '3.01': 'Listing notice', '3.02': 'Unregistered share sale',
  '4.01': 'Auditor change', '4.02': 'Restatement warning', '5.02': 'Executive or director change',
  '5.03': 'Charter or bylaw change', '5.07': 'Shareholder vote results', '7.01': 'Reg FD disclosure', '8.01': 'Other events',
};
// What matters most first, for the alert message order.
const WEIGHT = f => /4\.02|1\.05|2\.06/.test(f.items.join()) ? 0 : /2\.02/.test(f.items.join()) ? 1
  : /13D/.test(f.form) ? 2 : /^(10-[KQ]|20-F)/.test(f.form) ? 3 : /5\.02|1\.01|2\.0[135]/.test(f.items.join()) ? 4 : 5;

function labelFor(form, items) {
  if (/^SC(HEDULE)? 13[DG]/.test(form)) return /13D/.test(form) ? 'Active 5%+ stake (13D)' : 'Passive 5%+ stake (13G)';
  const amended = /\/A$/.test(form) ? ' (amended)' : '';
  if (form.startsWith('8-K') && items.length) {
    const named = items.map(i => ITEM_LABELS[i]).filter(Boolean);
    if (named.length) return named.join('; ') + amended;
  }
  return (FORM_LABELS[form.replace(/\/A$/, '')] || form) + amended;
}

// EDGAR filings.recent (parallel arrays) -> kept filings on/after sinceIso, newest first.
function filingsFrom(recent, cik, sym, sinceIso) {
  if (!recent || !Array.isArray(recent.form)) return [];
  const col = k => recent[k] || [];
  const out = [];
  for (let i = 0; i < recent.form.length; i++) {
    const form = String(recent.form[i] || '');
    const filed = String(col('filingDate')[i] || '');
    const acc = String(col('accessionNumber')[i] || '');
    if (!ALERT_FORMS.has(form) || !filed || !acc || (sinceIso && filed < sinceIso)) continue;
    const doc = String(col('primaryDocument')[i] || '');
    const items = String(col('items')[i] || '').split(',').map(s => s.trim()).filter(s => s && s !== '9.01');
    out.push({
      sym, form, label: labelFor(form, items), items, filed,
      accepted: col('acceptanceDateTime')[i] || null, acc,
      url: 'https://www.sec.gov/Archives/edgar/data/' + cik + '/' + acc.replace(/-/g, '') + '/' + (doc || acc + '-index.htm'),
    });
  }
  return out.sort((a, b) => String(b.accepted || b.filed).localeCompare(String(a.accepted || a.filed)));
}

// Filings not seen before. A missing state means first run: nothing is new.
function diffNew(filings, state) {
  if (!state || !Array.isArray(state.seen)) return [];
  const seen = new Set(state.seen);
  return filings.filter(f => !seen.has(f.acc));
}

function nextState(filings, state, nowIso) {
  const seen = new Set((state && state.seen) || []);
  filings.forEach(f => seen.add(f.acc));
  return { seen: [...seen].slice(-2000), bootstrappedAt: (state && state.bootstrappedAt) || nowIso, updatedAt: nowIso };
}

function etTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
}

function alertMarkdown(fresh) {
  if (!fresh.length) return '';
  const rows = [...fresh].sort((a, b) => WEIGHT(a) - WEIGHT(b) || String(b.accepted).localeCompare(String(a.accepted)));
  const lines = rows.map(f => '- **' + f.sym + '** ' + f.form + ': ' + f.label + (etTime(f.accepted) ? ' (' + etTime(f.accepted) + ')' : '') + ' [filing](' + f.url + ')');
  return '**' + fresh.length + ' new SEC filing' + (fresh.length === 1 ? '' : 's') + '** on your coverage list\n\n' + lines.join('\n') + '\n';
}

async function main() {
  const outMd = process.argv[2];
  const now = new Date();
  const since = new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  const all = [], missing = [], warnings = [];
  for (const c of COVERAGE) {
    try {
      const r = await fetch('https://data.sec.gov/submissions/CIK' + String(c.cik).padStart(10, '0') + '.json', { headers: { 'User-Agent': UA } });
      if (!r.ok) { missing.push(c.sym); console.log(c.sym + ': HTTP ' + r.status); continue; }
      const j = await r.json();
      const tick = (j.tickers || []).map(t => String(t).toUpperCase());
      if (tick.length && !tick.includes(c.sym)) warnings.push(c.sym + ': CIK ' + c.cik + ' is ' + j.name + ' (' + tick.join(',') + ')');
      all.push(...filingsFrom(j.filings && j.filings.recent, c.cik, c.sym, since));
    } catch (e) { missing.push(c.sym); console.log(c.sym + ': ' + e.message); }
    await new Promise(res => setTimeout(res, 200)); // SEC asks for under 10 requests a second
  }
  if (missing.length === COVERAGE.length) { console.log('every feed failed; nothing written'); process.exit(1); }
  if (warnings.length) { console.log('CIK check: ' + warnings.join('; ')); process.exit(1); }
  all.sort((a, b) => String(b.accepted || b.filed).localeCompare(String(a.accepted || a.filed)));
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : null;
  const fresh = diffNew(all, state);
  const stamp = now.toISOString();
  // Only write when the kept set or the missing list changed, so quiet runs commit nothing.
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  const sig = (fl, mi) => (fl || []).map(x => x.acc).join(',') + '|' + (mi || []).join(',');
  if (prev && state && !fresh.length && sig(prev.filings, prev.missing) === sig(all, missing)) { console.log('no change (' + all.length + ' filings kept)'); return; }
  fs.writeFileSync(OUT, JSON.stringify({ ok: true, source: 'sec-edgar/submissions', updatedAt: stamp, days: KEEP_DAYS, coverage: COVERAGE.map(c => c.sym), missing, filings: all }, null, 1) + '\n');
  fs.writeFileSync(STATE, JSON.stringify(nextState(all, state, stamp)) + '\n');
  console.log('kept ' + all.length + ' filings over ' + KEEP_DAYS + ' days, ' + fresh.length + ' new' + (state ? '' : ' (first run: recorded only)') + (missing.length ? ', missing ' + missing.join(',') : ''));
  if (outMd && fresh.length) fs.writeFileSync(outMd, alertMarkdown(fresh));
}

if (require.main === module) main();
module.exports = { COVERAGE, ALERT_FORMS, labelFor, filingsFrom, diffNew, nextState, alertMarkdown, etTime };
