// node _stale_check.js [repoDir]
// Stale data alert (12/15/2026): reads the desk's published data files and exits 1 when one has stopped updating,
// so the brain health workflow (already every 30 minutes) fails and GitHub emails the repo owner. No new schedule.
// The rules (which files, how fresh, market hours, NYSE holidays and early closes) live in js/data-health.js.
const fs = require('fs');
const path = require('path');
const H = require('./js/data-health.js');

// The site's NYSE calendar (window.MarketCalendar in js/app.js), run in Node so pages and this check agree.
function loadCalendar(dir) {
  const app = fs.readFileSync(path.join(dir || __dirname, 'js', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const head = '(function () {\n  const SPECIAL', i = app.indexOf(head);
  if (i < 0) throw new Error('MarketCalendar not found in js/app.js');
  let depth = 0, j = app.indexOf('{', i);
  for (; j < app.length; j++) { if (app[j] === '{') depth++; else if (app[j] === '}') { depth--; if (depth === 0) break; } }
  const win = {};
  new Function('window', 'window.MarketCalendar = ' + app.slice(i, j + 1) + ')();')(win);
  return win.MarketCalendar;
}

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } }

function run(dir, nowMs) {
  const cal = loadCalendar(dir);
  const byFile = {};
  H.FILES.forEach(s => { byFile[s.file] = readJson(path.join(dir, s.file)); });
  return H.check(byFile, nowMs, cal);
}

if (require.main === module) {
  const dir = path.resolve(process.argv[2] || __dirname);
  const r = run(dir, Date.now());
  r.files.forEach(f => console.log((f.stale ? 'STALE ' : 'ok    ') + f.label.padEnd(22) + (f.missing ? 'missing' : 'updated ' + H.whenText(f.updatedAt) + ' (' + f.ageMin + ' min ago)')
    + (f.expectedBy ? ', due by ' + H.whenText(f.expectedBy) : '')));
  if (!r.ok) {
    const bad = r.files.filter(f => f.stale).map(f => f.label + (f.missing ? ' (missing)' : ' (last ' + H.whenText(f.updatedAt) + ')'));
    console.log('::error title=Options desk data stopped updating::' + bad.join('; ') + '. Check the Actions tab for the snapshot and IV crush runs.');
    process.exit(1);
  }
  console.log('All options desk data is fresh.');
}

module.exports = { loadCalendar, run };
