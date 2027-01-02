// Jan 2, 2027 audit fixes on the options site
const fs = require('fs'); let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
global.window = {}; const PL = require('./js/play-lessons.js');
// Play lessons counts the two rules apart when both have results
const M = PL.model({ pick: J('data/snap/ta-pick.json'), rec: J('data/snap/play-record.json') });
const el = { innerHTML: '' }; PL.render(el, M);
const nPick = M.done.filter(x => x.src === 'pick').length, nPlay = M.done.length - nPick;
ok(new RegExp('<b>' + M.done.length + '</b> finished paper trades?' + (nPick && nPlay ? ': ' + nPlay + ' paper plays? and ' + nPick + ' daily picks?' : '')).test(el.innerHTML), 'Play lessons headline says what its total adds up');
const onlyPlays = PL.model({ pick: { picks: [] }, rec: J('data/snap/play-record.json') }); const el2 = { innerHTML: '' }; PL.render(el2, onlyPlays);
ok(!/daily pick/.test(el2.innerHTML.split('</div>')[0]), 'no split when only one rule has results');
// the record numbers the pages read still add up
const rec = J('data/snap/play-record.json'), done = rec.plays.filter(p => p.status === 'done');
ok(rec.summary.all.graded === done.length && rec.summary.all.wins === done.filter(p => p.win).length && rec.summary.all.paper === done.reduce((a, p) => a + p.paper, 0), 'play summary equals its own rows');
const tp = J('data/snap/ta-pick.json'), pd = tp.picks.filter(p => p.status === 'done');
ok(tp.summary.all.n === pd.length && tp.summary.all.totalUsd === pd.reduce((a, p) => a + (p.usdPerContract || 0), 0), 'daily pick summary equals its own rows');
// Pick page: no "first grade" line once a pick is graded
const tpH = fs.readFileSync('ta-pick.html', 'utf8');
ok(/sc\.all && sc\.all\.graded \? 'No pick is open now/.test(tpH), 'Pick page says the next grade comes after the next pick once one is graded');
// How options work: the CVX play's real ending
const ob = fs.readFileSync('js/options-basics.js', 'utf8');
ok(!/This play was still running when/.test(ob) && /ended on Dec 29, 2026 at its target, \+\$334/.test(ob) && /options-basics\.js\?v=2/.test(fs.readFileSync('options-basics.html', 'utf8')), 'CVX lesson gives the finished result');
const cvx = done.find(p => p.sym === 'CVX' && p.signalDay === '2026-12-22'); ok(cvx && cvx.how === 'target' && cvx.paper === 334 && cvx.exitDay === '2026-12-29', 'CVX lesson matches the record');
// Edge Scorecard: no "real skill" claim from a backtest
const es = fs.readFileSync('edge-scorecard.html', 'utf8'); ok(!/real skill\)/.test(es) && /not a track record; the live record decides/.test(es), 'backtest pill makes no skill claim');
// Footer year follows the clock
const app = fs.readFileSync('js/app.js', 'utf8'); ok(!/© 2026 bpleone/.test(app) && /new Date\(\)\.getFullYear\(\) \+ ' bpleone/.test(app), 'footer year is not fixed');
console.log(bad ? bad + ' of ' + n + ' failed' : 'audit: all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
