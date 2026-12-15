/* Congress filing alerts (12/15/26).
   Watches the House Clerk PTR index for filings not seen before, reads each new
   electronically filed PTR PDF (pdftotext -layout) for its trades, and writes:
     data/congress-alerts.json        newest alerts first (max 200), each with its source PDF
     data/congress-alerts-state.json  DocIDs already seen
     <outMd> (optional)               a short message for the alert issue comment
   First run only records what is already there (no flood of old filings).
   Trades come from the filing text; scanned paper filings are flagged, never guessed.
   Usage: node _congress_alerts.js <YYYYFD.txt> <year> [outMd]
   Unit tests: node _test_congress_alerts.js */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ALERTS = 'data/congress-alerts.json';
const STATE = 'data/congress-alerts-state.json';
const MAX_KEEP = 200;
const MAX_NEW_PER_RUN = 25;
const UA = 'Mozilla/5.0 (compatible; bpleone-options-desk/1.0)';

function parseIndex(raw) {
  // header: Prefix Last First Suffix FilingType StateDst Year FilingDate DocID
  return raw.split(/\r?\n/).slice(1).map(l => l.split('\t'))
    .filter(c => c.length >= 9 && c[4] === 'P' && (c[8] || '').trim())
    .map(c => ({
      docId: c[8].trim(),
      name: [c[0], c[2], c[1], c[3]].map(s => (s || '').trim()).filter(Boolean).join(' '),
      state: (c[5] || '').trim(),
      year: (c[6] || '').trim(),
      filed: (c[7] || '').trim(),
    }));
}

const TYPE_RE = /^(P|S \(partial\)|S|E)$/;
const DATE_RE = /\b\d{2}\/\d{2}\/\d{4}\b/g;
const MONEY_RE = /\$[\d,]+/g;

// One trade per block. A block starts at a line holding the type letter and two dates,
// and runs until the next such line or a "Filing Status"/"Subholding" marker line.
function parseTrades(text) {
  const lines = (text || '').split(/\r?\n/);
  const starts = [];
  lines.forEach((l, i) => {
    const dates = l.match(DATE_RE) || [];
    if (dates.length >= 2 && /\s(P|S|E|S \(partial\))\s+\d{2}\/\d{2}\/\d{4}/.test(l)) starts.push(i);
  });
  const trades = [];
  starts.forEach((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : Math.min(lines.length, s + 6);
    const block = [];
    // the asset name can start a line above the type line in some layouts
    if (s > 0 && /\S/.test(lines[s - 1]) && !/Type|Owner|Gains|\$200\?/.test(lines[s - 1]) && !(lines[s - 1].match(DATE_RE) || []).length) block.push(lines[s - 1]);
    for (let i = s; i < end; i++) {
      if (i > s && (/:\s*(New|Amended)|O\s*:|Description|Comments/.test(lines[i]) || /^\s*ID\s+Owner\s+Asset/.test(lines[i]))) break;
      block.push(lines[i]);
    }
    const head = lines[s];
    const m = head.match(/\s(S \(partial\)|P|S|E)\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/);
    if (!m) return;
    const assetPart = block.join(' ').replace(/\s+/g, ' ');
    const assetType = (assetPart.match(/\[([A-Z]{2})\]/) || [])[1] || null;
    const money = assetPart.match(MONEY_RE) || [];
    const owner = (head.match(/^\s*(SP|JT|DC)\s/) || [])[1] || 'self';
    let asset = head.slice(0, head.indexOf(m[0])).replace(/^\s*(SP|JT|DC)\s+/, '').trim();
    const cont = block.slice(block.indexOf(head) + 1).map(x => x.replace(/\$[\d,]+.*$/, '').trim()).filter(Boolean).join(' ');
    asset = (asset + ' ' + cont).replace(/\[[A-Z]{2}\]/, '').replace(/(\s[a-z]){3,}(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();
    // small-caps PDFs print tickers in mixed case (gOOgl); exchange-style names print "NYSEARCA: DIA"
    const tick = asset.match(/\(([A-Z][A-Z0-9.\-]{0,7})\)/) || asset.match(/\((?=[a-z]*[A-Z])([A-Za-z]{2,5}(?:\.[A-Za-z])?)\)/)
      || asset.match(/\b(?:NYSE|NASDAQ|NYSEARCA|NYSEAMERICAN|CBOE)\s*:\s*([A-Z][A-Z0-9.\-]{0,7})\b/);
    trades.push({
      ticker: tick ? tick[1].toUpperCase() : null,
      asset: asset.slice(0, 120),
      assetType,
      type: { P: 'buy', S: 'sell', 'S (partial)': 'partial sell', E: 'exchange' }[m[1]],
      tradeDate: m[2],
      notified: m[3],
      amount: money.length >= 2 ? money[0] + ' - ' + money[1] : (money[0] ? money[0] + '+' : null),
      owner,
    });
  });
  return trades;
}

function pdfUrl(f) { return 'https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/' + f.year + '/' + f.docId + '.pdf'; }

async function readPdfTrades(f, tmp) {
  // DocIDs starting with 8 or 9 are scanned paper filings: no text layer to read.
  if (/^[89]/.test(f.docId)) return { trades: [], note: 'scanned paper filing, open the PDF' };
  const res = await fetch(pdfUrl(f), { headers: { 'User-Agent': UA } });
  if (!res.ok) return { trades: [], note: 'PDF not posted yet (HTTP ' + res.status + ')' };
  const file = path.join(tmp, f.docId + '.pdf');
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  let text = '';
  try { text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }); } catch (e) { return { trades: [], note: 'could not read the PDF' }; }
  const trades = parseTrades(text);
  return { trades, note: trades.length ? null : 'no trades read, open the PDF' };
}

function fmtMessage(alerts) {
  const lines = ['**' + alerts.length + ' new House trade filing' + (alerts.length === 1 ? '' : 's') + '**', ''];
  alerts.forEach(a => {
    lines.push('- **' + a.name + '** (' + a.state + '), filed ' + a.filed + ' · [PDF](' + a.pdf + ')');
    a.trades.slice(0, 8).forEach(t => lines.push('  - ' + t.type + ' ' + (t.ticker || t.asset) + ' ' + (t.amount || '') + ' on ' + t.tradeDate + (t.owner !== 'self' ? ' (' + t.owner + ')' : '')));
    if (a.trades.length > 8) lines.push('  - and ' + (a.trades.length - 8) + ' more');
    if (a.note) lines.push('  - ' + a.note);
  });
  lines.push('', '_Read from the filing text by the options desk. Check the PDF before acting._');
  return lines.join('\n');
}

async function main() {
  const [indexFile, year, outMd] = process.argv.slice(2);
  const rows = parseIndex(fs.readFileSync(indexFile, 'utf8'));
  if (!rows.length) { console.error('index has no PTR rows'); process.exit(1); }
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { seen: [] };
  const seen = new Set(state.seen);
  const prior = fs.existsSync(ALERTS) ? JSON.parse(fs.readFileSync(ALERTS, 'utf8')) : { alerts: [] };
  const now = new Date().toISOString();
  if (!state.seen.length) {
    rows.forEach(r => seen.add(r.docId));
    fs.writeFileSync(STATE, JSON.stringify({ year: String(year), bootstrappedAt: now, seen: [...seen] }));
    fs.writeFileSync(ALERTS, JSON.stringify({ ok: true, source: 'house-clerk-ptr-index', updatedAt: now, alerts: prior.alerts }, null, 1));
    console.log('bootstrapped with', seen.size, 'existing filings; no alerts on the first run');
    return;
  }
  const fresh = rows.filter(r => !seen.has(r.docId)).slice(0, MAX_NEW_PER_RUN);
  if (!fresh.length) { console.log('no new filings'); return; }
  const tmp = fs.mkdtempSync('/tmp/ptr-');
  const out = [];
  for (const f of fresh) {
    const r = await readPdfTrades(f, tmp);
    // a PDF not posted yet stays unseen so the next run tries again
    if (/not posted yet/.test(r.note || '')) { console.log('waiting on PDF for', f.docId); continue; }
    seen.add(f.docId);
    out.push({ ...f, pdf: pdfUrl(f), detectedAt: now, trades: r.trades, note: r.note });
  }
  fs.writeFileSync(STATE, JSON.stringify({ ...state, seen: [...seen] }));
  if (!out.length) return;
  const alerts = out.concat(prior.alerts || []).slice(0, MAX_KEEP);
  fs.writeFileSync(ALERTS, JSON.stringify({ ok: true, source: 'house-clerk-ptr-index', updatedAt: now, alerts }, null, 1));
  if (outMd) fs.writeFileSync(outMd, fmtMessage(out));
  console.log('new filings:', out.length);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { parseIndex, parseTrades, fmtMessage };
