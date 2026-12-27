/* Weekly one-pager (12/15/26). One Monday-morning message that pulls the week together:
     EdgeStat's last full week (Mon-Sun, from betting.bpleone.com/data/weekly_scorecard.json, fetched by the workflow)
     the week's high-impact US economic releases   (data/econ-calendar-thisweek.json)
     earnings in the next 7 days with implied vs past moves (data/iv-crush.json) and how past reads held up
     House trade filings and SEC filings from the last 7 days (data/congress-alerts.json, data/sec-filings.json)
   Any input that is missing or unreadable becomes a line saying so, never a made-up number.
   Writes data/weekly-onepager.json and, with outMd, the message posted to the "🗞 Weekly one-pager" issue.
   Usage: node _weekly_onepager.js <edgestat.json|-> [outMd]      Tests: node _test_weekly_onepager.js */
const fs = require('fs');

const SITE = 'https://options.bpleone.com/';
const DAY = 86400000;

function readJson(p) { try { return p && p !== '-' && fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; } catch (e) { return null; } }
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2);
const pct = n => (n == null || isNaN(n) ? '?' : (Math.round(n * 10) / 10) + '%');

function etParts(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return null;
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  return { day: p.weekday + ' ' + p.month + ' ' + p.day, time: p.hour + ':' + p.minute + ' ' + p.dayPeriod };
}
function dayLabel(isoDate) { // 'YYYY-MM-DD' -> 'Wed Dec 17'
  const d = new Date(isoDate + 'T12:00:00Z');
  return isNaN(d) ? isoDate : d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
}

function edgestatSection(sc) {
  if (!sc || !sc.week || !sc.week_total) return { ok: false, lines: ['EdgeStat scorecard was not readable this morning.'] };
  const w = sc.week_total, a = sc.all_time_total || {};
  const rec = t => t.wins + '-' + t.losses + ', ' + sign(t.net_units || 0) + 'u' + (t.roi_pct != null ? ' (ROI ' + pct(t.roi_pct) + ')' : '');
  const clv = t => t.n_clv ? 'beat the close ' + Math.round(t.beat_close_pct) + '% of ' + t.n_clv + ' (avg ' + sign(t.avg_clv_pts || 0) + ' pts)' : 'no usable closes';
  const lines = ['Week of ' + sc.week.label + ': ' + rec(w) + ', ' + clv(w) + (w.n_clv_early_close ? ', ' + w.n_clv_early_close + ' closes taken too early' : '') + '.'];
  Object.entries(sc.week_by_sport || {}).forEach(([s, t]) => { if (t && t.n_settled) lines.push(s + ': ' + rec(t)); });
  if (a.n_settled) lines.push('All time: ' + rec(a) + ', ' + clv(a) + '.');
  return { ok: true, label: sc.week.label, lines };
}

function econSection(rows, nowMs) {
  if (!Array.isArray(rows)) return { ok: false, lines: ['Economic calendar was not readable.'] };
  const end = nowMs + 7 * DAY;
  const hi = rows.filter(r => r.country === 'USD' && r.impact === 'High')
    .filter(r => { const t = Date.parse(r.date); return t >= nowMs - 6 * 3600000 && t <= end; })
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (!hi.length) return { ok: true, lines: ['No high-impact US releases on the calendar this week.'] };
  return { ok: true, lines: hi.slice(0, 12).map(r => { const p = etParts(r.date) || { day: r.date, time: '' };
    return p.day + ' ' + p.time + ' ET: ' + r.title + (r.forecast ? ' (forecast ' + r.forecast + (r.previous ? ', prior ' + r.previous : '') + ')' : r.previous ? ' (prior ' + r.previous + ')' : ''); }) };
}

const TIMING = { amc: 'after the close', bmo: 'before the open', unknown: 'time not set' };
function earningsSection(iv, history, todayIso) {
  if (!iv || !Array.isArray(iv.rows)) return { ok: false, lines: ['Earnings scanner data was not readable.'] };
  const end = new Date(Date.parse(todayIso + 'T00:00:00Z') + 7 * DAY).toISOString().slice(0, 10);
  const rows = iv.rows.filter(r => r.date >= todayIso && r.date <= end).sort((a, b) => a.date.localeCompare(b.date) || (b.impliedPct || 0) - (a.impliedPct || 0));
  const lines = rows.length ? rows.slice(0, 15).map(r => r.sym + ' ' + dayLabel(r.date) + ' ' + (TIMING[r.timing] || TIMING.unknown) + ': ' +
      (r.impliedPct != null ? 'priced ±' + pct(r.impliedPct) : 'no option quote') + (r.medianMove != null ? ' vs median past move ' + pct(r.medianMove) : '') +
      (r.readLabel ? ' (' + r.readLabel.toLowerCase() + ')' : ''))
    : ['None of the ' + (iv.universe || 'scanned') + ' names report in the next 7 days.'];
  if (rows.length > 15) lines.push('and ' + (rows.length - 15) + ' more on the scanner page');
  const t = history && history.track && history.track.all;
  if (t && t.n) lines.push('Scanner track record: the real move stayed inside the implied move ' + Math.round(t.insidePct) + '% of ' + t.n + ' graded reports.');
  return { ok: true, n: rows.length, lines };
}

function congressSection(c, nowMs) {
  if (!c || !Array.isArray(c.alerts)) return { ok: false, lines: ['Congress filing data was not readable.'] };
  const recent = c.alerts.filter(a => Date.parse(a.detectedAt) >= nowMs - 7 * DAY);
  if (!recent.length) return { ok: true, lines: ['No new House trade filings in the last 7 days.'] };
  const lines = [recent.length + ' new House trade filing' + (recent.length === 1 ? '' : 's') + ':'];
  recent.slice(0, 8).forEach(a => {
    const tick = [...new Set((a.trades || []).map(t => (t.type || '') + ' ' + (t.ticker || '')).filter(s => s.trim().length > 2))].slice(0, 5);
    lines.push(a.name + ' (' + a.state + '): ' + ((a.trades || []).length ? (a.trades.length + ' trade' + (a.trades.length === 1 ? '' : 's') + (tick.length ? ', ' + tick.join(', ') : '')) : (a.note || 'no trades read')));
  });
  if (recent.length > 8) lines.push('and ' + (recent.length - 8) + ' more');
  return { ok: true, lines };
}

function secSection(s, nowMs) {
  if (!s || !Array.isArray(s.filings)) return { ok: false, lines: ['SEC filing data is not set up yet.'] };
  const since = new Date(nowMs - 7 * DAY).toISOString().slice(0, 10);
  const recent = s.filings.filter(f => f.filed >= since);
  if (!recent.length) return { ok: true, lines: ['No new filings on the coverage list in the last 7 days.'] };
  return { ok: true, lines: recent.slice(0, 10).map(f => f.sym + ' ' + f.form + ' ' + dayLabel(f.filed) + ': ' + f.label) };
}

function build(inputs, nowIso) {
  const nowMs = Date.parse(nowIso);
  const todayIso = new Date(nowMs - 5 * 3600000).toISOString().slice(0, 10); // ET-ish date for a morning run
  const sections = [
    { key: 'edgestat', title: 'EdgeStat last week', link: 'https://betting.bpleone.com/', ...edgestatSection(inputs.edgestat) },
    { key: 'econ', title: 'US data this week', link: SITE + 'economic-events.html', ...econSection(inputs.econ, nowMs) },
    { key: 'earnings', title: 'Earnings in the next 7 days', link: SITE + 'earnings-iv-scanner.html', ...earningsSection(inputs.iv, inputs.ivHistory, todayIso) },
    { key: 'congress', title: 'House trades filed last week', link: SITE + 'congress-trades.html', ...congressSection(inputs.congress, nowMs) },
    { key: 'sec', title: 'SEC filings last week', link: SITE + 'sec-filings.html', ...secSection(inputs.sec, nowMs) },
  ];
  const md = ['**Weekly one-pager, ' + dayLabel(todayIso) + '**', '']
    .concat(...sections.map(s => ['**' + s.title + '** ([page](' + s.link + '))', ...s.lines.map(l => '- ' + l), '']))
    .concat(['_Built by the options desk from its own data files and the EdgeStat scorecard. Not advice; check the source before acting._'])
    .join('\n');
  return { ok: true, builtAt: nowIso, sections, md };
}

function main() {
  const [edgestatPath, outMd] = process.argv.slice(2);
  const out = build({
    edgestat: readJson(edgestatPath),
    econ: readJson('data/econ-calendar-thisweek.json'),
    iv: readJson('data/iv-crush.json'),
    ivHistory: readJson('data/iv-crush-history.json'),
    congress: readJson('data/congress-alerts.json'),
    sec: readJson('data/sec-filings.json'),
  }, new Date().toISOString());
  fs.writeFileSync('data/weekly-onepager.json', JSON.stringify(out, null, 1) + '\n');
  if (outMd) fs.writeFileSync(outMd, out.md + '\n');
  console.log(out.md);
}

if (require.main === module) main();
module.exports = { build, edgestatSection, econSection, earningsSection, congressSection, secSection, dayLabel, etParts };
